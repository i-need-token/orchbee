//! Workspace token rows over complete canonical checkpoints and attention-projected Agent states.
use super::controls::{
    ActionKind, ActionSpec, Availability, CheckedState, ControlSurface, CurrentState, FocusState,
    IconActionGlyph, IconActionSpec, InteractionState, NavigationState, OperationState,
    PointerPresentation, RowContentBand, RowFocusCue, RowTracks, action_rect, icon_action_rect,
    paint_pointer_target, paint_row_interaction, render_action, render_icon_action,
};
use super::{
    Block, ClientView, Frame, HitLayer, HitMapBuilder, Line, Locale, Paragraph, Rect, Role, Span,
    Theme, display_width, sidebar_text, tooltip, truncate_display,
};
use crate::terminal_text::{line_display_width, sanitize_terminal_text};
use crate::{
    action_menu::MenuAction,
    client_view::ClientAction,
    machine_overview::display_label,
    machine_picker::{Row, SidebarPart, SidebarRow, SidebarSource, SidebarTarget, folder_name},
    tui_hit_map::{
        InteractionSpec, InteractionTarget, PrimaryContract, ProjectedPointer, TooltipContent,
    },
};
use orchbee_user_settings::{
    sidebar_tokens::SidebarTokenStyle,
    space_sidebar::{SpaceSidebarToken, SpaceSidebarTokenKind as Kind},
};
use ratatui::style::{Modifier, Style};
use sidebar_text::{fit, marker_cells, state_role, truncate_machine_name};
mod agent_status;
pub(super) mod agent_tokens;
mod layout;

/// The fixed `[x]` icon-action extent revealed flush with a closeable row's trailing edge.
const CLOSE_WIDTH: u16 = 3;
/// Cells a closeable identity always leaves free: the close extent and one blank cell before it,
/// so the name truncates the same at rest and while close shows.
const CLOSE_RESERVE: usize = 4;

pub(in crate::tui_render) struct ProjectedSidebarLines {
    lines: Vec<Line<'static>>,
    /// Right-aligned metadata per line; an empty line has none.
    trailing: Vec<Line<'static>>,
    /// Each name a line shows, whole, by line index: what its pointer tooltip gives in full once
    /// the painted line cuts it.
    names: Vec<(usize, String)>,
    /// A quiet Workspace name's span on the first line and the primary style the pointer raises it
    /// to.
    raise_name: Option<(usize, Style)>,
}

impl ProjectedSidebarLines {
    /// Paints every cell muted, glyphs included: a row of a machine that is not connected shows
    /// what it was when last seen.
    fn mute(&mut self, theme: &Theme) {
        for line in self.lines.iter_mut().chain(&mut self.trailing) {
            mute(line, theme);
        }
    }

    pub(in crate::tui_render) fn new(lines: Vec<Line<'static>>) -> Self {
        Self {
            lines,
            trailing: Vec::new(),
            names: Vec::new(),
            raise_name: None,
        }
    }

    /// The first line ends in `end`, flush with the row's trailing edge.
    fn with_end(mut self, end: Option<Line<'static>>) -> Self {
        self.trailing = end.into_iter().collect();
        self
    }

    /// Lines that show these names, whole, by line index.
    pub(in crate::tui_render) fn with_names(mut self, names: Vec<(usize, String)>) -> Self {
        self.names = names;
        self
    }

    pub(in crate::tui_render) fn into_parts(self) -> (Vec<Line<'static>>, Vec<Line<'static>>) {
        (self.lines, self.trailing)
    }

    /// Each line's first name that its painted line no longer shows whole, by line index.
    fn cut_names(names: Vec<(usize, String)>, painted: &[Line<'_>]) -> Vec<(usize, String)> {
        let mut cut: Vec<(usize, String)> = Vec::new();
        for (line, name) in names {
            let Some(painted) = painted.get(line) else {
                continue;
            };
            let text: String = painted
                .spans
                .iter()
                .map(|span| span.content.as_ref())
                .collect();
            if !text.contains(&name) && cut.iter().all(|(other, _)| *other != line) {
                cut.push((line, name));
            }
        }
        cut
    }
}

/// How a Workspace's projected lines leave room for trailing cells and a folded status line.
#[derive(Clone, Copy, Default)]
struct LineShape {
    /// Cells only the identity line keeps for the disclosure that follows the name; continuation
    /// lines use the whole width.
    disclosure: usize,
    /// Cells the identity line keeps free at rest, so a revealed close never re-truncates it.
    reserve: usize,
    /// The status lines a folded Workspace's Agents take after its configured lines; zero while
    /// its Agent rows show.
    status: u16,
    /// A Workspace that is neither current, nor above its current Agent, nor navigated names itself
    /// in secondary text, as the GUI's does, until the pointer raises it.
    quiet: bool,
}

/// Another machine than this computer that a Workspace's primary Directory is on: its row leads with
/// that machine's glyph and ends its first line with the machine's mark.
struct OtherMachine {
    mark: super::machine_marks::Mark,
    disconnected: bool,
    /// An Orchbee running as administrator keeps the machine connections, which the row says in
    /// place of Disconnected.
    blocked: bool,
}

impl OtherMachine {
    /// None for this computer's Workspace, and for a row whose metadata has not arrived yet.
    fn of(view: &ClientView, row: &Row) -> Option<Self> {
        let machine = view
            .machines
            .space_checkpoint_row(row)?
            .directory
            .as_ref()?
            .machine
            .as_ref()?;
        Some(Self {
            mark: view.machines.remote_mark(machine),
            disconnected: view.machines.machine_disconnected(machine),
            blocked: view.machines.machine_hub_elevated(machine),
        })
    }
}

struct Context<'a> {
    observed: Option<&'a crate::machine_spaces::Row>,
    state: Option<&'static str>,
    role: Role,
    no_workspace: &'static str,
    unnamed: &'static str,
    /// The name the row shows, before the words for an unnamed row and a row without a Workspace.
    name: Option<&'a str>,
    /// The Git facts the row shows, which a held row keeps until those of its new directory are
    /// known.
    git: Option<&'a crate::machine_spaces::Git>,
    /// The repositories whose worktrees the Workspace's folder holds, in place of the branch.
    repositories: Option<String>,
    /// The folder `location` names when no branch is observed: that of the first terminal's current
    /// directory, else of the Workspace's own directory, never the whole path.
    folder: Option<String>,
    /// The machine the Workspace runs on, where that is not this computer.
    other: Option<OtherMachine>,
    /// The word that stands in for the changes while that machine is disconnected, or blocked by an
    /// Orchbee running as administrator.
    disconnected: &'static str,
}
impl<'a> Context<'a> {
    fn new(view: &'a ClientView, row: &'a Row, locale: Locale) -> Self {
        let glyph_state = view.machines.workspace_state(row);
        let (key, role) =
            state_role(glyph_state.unwrap_or(orchbee_workbench_protocol::MetadataState::Unknown));
        let home = (row.choice == crate::machine_picker::Choice::Local)
            .then(|| view.home_folder())
            .flatten();
        let other = OtherMachine::of(view, row);
        let disconnected =
            locale.machine_picker_text(if other.as_ref().is_some_and(|other| other.blocked) {
                "hub-elevated"
            } else {
                "disconnected"
            });
        Self {
            observed: view.machines.space_checkpoint_row(row),
            state: glyph_state.map(|_| locale.machine_picker_text(key)),
            role,
            no_workspace: locale.shell().no_workspace,
            unnamed: locale.unnamed_workspace(),
            name: view.machines.workspace_name(row),
            git: view.machines.workspace_git(row),
            repositories: view
                .machines
                .workspace_git(row)
                .and_then(|git| git.repositories_line(view.machines.workspace_name(row))),
            folder: view
                .machines
                .workspace_directory(row)
                .map(|path| folder_name(path, home)),
            other,
            disconnected,
        }
    }
    const fn git(&self) -> Option<&'a crate::machine_spaces::Git> {
        self.git
    }
    /// The branch, or what stands for it where the Workspace has worktrees of several repositories.
    fn branch(&self) -> Option<&str> {
        self.repositories
            .as_deref()
            .or(self.git()?.branch.as_deref())
    }
    /// Whether the Workspace's machine is disconnected, which leaves its changes unknown.
    fn disconnected(&self) -> bool {
        self.other.as_ref().is_some_and(|other| other.disconnected)
    }
    fn value(&self, kind: Kind<'_>) -> Option<&str> {
        match kind {
            Kind::StateIcon | Kind::GitStatus => None,
            Kind::StateText => self.state,
            Kind::Workspace => Some(
                self.name
                    .map(|label| {
                        if label.trim().is_empty() {
                            self.unnamed
                        } else {
                            label
                        }
                    })
                    .unwrap_or(self.no_workspace),
            ),
            Kind::Branch => self.branch(),
            // The branch, even where it repeats the Workspace's name, else the folder.
            Kind::Location => self.branch().or(self.folder.as_deref()),
            Kind::Custom(key) => self
                .observed?
                .tokens
                .as_map()
                .iter()
                .find(|(k, _)| k.as_str() == key)
                .map(|(_, v)| v.as_str()),
        }
    }
    fn visible(&self, kind: Kind<'_>, style: Option<SidebarTokenStyle>) -> bool {
        if style.is_none() {
            return false;
        }
        match kind {
            Kind::StateIcon => true,
            Kind::GitStatus => {
                self.disconnected()
                    || self
                        .git()
                        .and_then(|git| git.changes.as_ref())
                        .is_some_and(|counts| counts.added > 0 || counts.removed > 0)
            }
            _ => self
                .value(kind)
                .is_some_and(|v| !display_label(v).is_empty()),
        }
    }
}
/// Nonzero line counts from uncommitted changes, right-aligned on their configured line. The signs
/// distinguish additions and deletions on monochrome hosts. A disconnected machine's row shows a
/// warning word in place of the counts.
fn git_spans(context: &Context<'_>, theme: &Theme, style: SidebarTokenStyle) -> Vec<Span<'static>> {
    let styled = |role| theme.workspace_token_style(role, style, false, false);
    if context.disconnected() {
        return vec![Span::styled(
            display_label(context.disconnected),
            styled(Role::StatusWarning),
        )];
    }
    let Some(changes) = context.git().and_then(|git| git.changes.as_ref()) else {
        return Vec::new();
    };
    let mut spans = Vec::new();
    for (count, sign, role) in [
        (changes.added, "+", Role::StatusSuccess),
        (changes.removed, theme.glyphs.git_removed, Role::StatusError),
    ] {
        if count == 0 {
            continue;
        }
        if !spans.is_empty() {
            spans.push(Span::raw(" "));
        }
        spans.push(Span::styled(format!("{sign}{count}"), styled(role)));
    }
    spans
}

/// Every cell of `line` muted: the parts of a disconnected machine's row that show what it was when
/// last seen.
fn mute(line: &mut Line<'static>, theme: &Theme) {
    let muted = theme.style(Role::TextMuted);
    line.style = line.style.patch(muted);
    for span in &mut line.spans {
        span.style = span.style.patch(muted);
    }
}

/// Every configured line keeps its place whether or not its values are known yet, so a row never
/// changes height as its metadata arrives. Another machine's mark ends the first line; the identity
/// line keeps `shape.reserve` cells free even without it, so it truncates identically at rest and
/// while a close control is revealed. Every token truncates at its end, and only a Workspace name the
/// first line cuts gives itself in full under the pointer.
fn lines(
    view: &ClientView,
    row: &Row,
    locale: Locale,
    theme: &Theme,
    width: usize,
    shape: LineShape,
) -> ProjectedSidebarLines {
    let context = Context::new(view, row, locale);
    let identity_width = width.saturating_sub(shape.disclosure);
    let text_style = |role| theme.workspace_token_style(role, Default::default(), false, false);
    // Metadata keeps one blank cell before it.
    let slot = |metadata: usize| match metadata {
        0 => 0,
        cells => cells + 1,
    };
    let mut lines = Vec::new();
    let mut trailing = Vec::new();
    let mut slots = Vec::new();
    let mut names = Vec::new();
    let mut raise_name = None;
    let name_role = if shape.quiet {
        Role::TextSecondary
    } else {
        Role::TextPrimary
    };
    let mut configured: Vec<&[SpaceSidebarToken]> = view
        .machines
        .space_settings()
        .rows()
        .iter()
        .filter(|tokens| !tokens.is_empty())
        .map(Vec::as_slice)
        .collect();
    if configured.is_empty() {
        configured.push(&[]);
    }
    for tokens in configured {
        let first = lines.is_empty();
        // A Workspace row has no state column, so a configured state icon paints nothing; the
        // changes move to the trailing slot.
        let (git, resolved): (Vec<_>, Vec<_>) = tokens
            .iter()
            .filter_map(|token| {
                let kind = token.kind();
                if kind == Kind::StateIcon {
                    return None;
                }
                let style = token.style_for_value(context.value(kind));
                if !context.visible(kind, style) {
                    return None;
                }
                let text = match kind {
                    Kind::StateIcon | Kind::GitStatus => String::new(),
                    _ => display_label(context.value(kind).expect("visible value")),
                };
                Some((kind, style.expect("visible style"), text))
            })
            .partition(|(kind, _, _)| *kind == Kind::GitStatus);
        let mut right = Vec::new();
        for (_, style, _) in &git {
            let spans = git_spans(&context, theme, *style);
            if !spans.is_empty() && !right.is_empty() {
                right.push(Span::raw(" "));
            }
            right.extend(spans);
        }
        let desired: Vec<_> = resolved
            .iter()
            .map(|(_, _, text)| display_width(text))
            .collect();
        let separators = resolved.len().saturating_sub(1) * 3;
        let line_width = if first { identity_width } else { width };
        // Another machine's mark ends the first line, after any changes configured there. Short
        // of room it gives way first, then the text.
        if first && let Some(other) = context.other.as_ref() {
            let changes: usize = right.iter().map(|span| display_width(&span.content)).sum();
            let text: usize = desired.iter().sum();
            // The cells the text and the machine's name share: the blank cells before the slot
            // and between its parts, and `@`, take the rest.
            let available = line_width.saturating_sub(separators + slot(changes) + 2);
            let cells = marker_cells(
                display_width(other.mark.name()),
                text,
                text.min(4),
                available,
            );
            if !right.is_empty() {
                right.push(Span::raw(" "));
            }
            // Regular weight, so the name alone reads bold on the current row; the machine's
            // name takes its color, and `@` stays plain.
            let plain = text_style(name_role).remove_modifier(Modifier::BOLD);
            right.push(Span::styled("@", plain));
            right.push(Span::styled(
                truncate_machine_name(other.mark.name(), cells, theme.glyphs.ellipsis),
                other
                    .mark
                    .color()
                    .map_or(plain, |color| theme.machine_name_style(color, None, plain)),
            ));
        }
        let right = Line::from(right);
        let line_slot = if first {
            slot(line_display_width(&right)).max(shape.reserve)
        } else {
            slot(line_display_width(&right))
        };
        let mut remaining = line_width.saturating_sub(separators + line_slot);
        let mut budgets = vec![0; resolved.len()];
        // Distribute bounded text cells fairly after the trailing slot is reserved.
        loop {
            let mut assigned = false;
            for i in 0..resolved.len() {
                if remaining > 0 && budgets[i] < desired[i] {
                    budgets[i] += 1;
                    remaining -= 1;
                    assigned = true;
                }
            }
            if !assigned {
                break;
            }
        }
        let mut spans = Vec::new();
        for (i, (kind, style, text)) in resolved.into_iter().enumerate() {
            if first && kind == Kind::Workspace {
                names.push((lines.len(), text.clone()));
            }
            let text = truncate_display(&text, budgets[i], theme.glyphs.ellipsis);
            if text.is_empty() {
                continue;
            }
            if !spans.is_empty() {
                spans.push(Span::styled(
                    format!(" {} ", theme.glyphs.middle_dot),
                    text_style(if first {
                        Role::TextSecondary
                    } else {
                        Role::TextMuted
                    }),
                ));
            }
            // A location or branch, and every later line, are quiet supporting text under the name.
            let role = match kind {
                Kind::StateIcon | Kind::StateText => context.role,
                Kind::Branch | Kind::Location => Role::TextMuted,
                _ if !first => Role::TextMuted,
                Kind::Workspace => name_role,
                _ => Role::TextPrimary,
            };
            if kind == Kind::Workspace && first && shape.quiet && !context.disconnected() {
                raise_name = Some((
                    spans.len(),
                    theme.workspace_token_style(Role::TextPrimary, style, false, false),
                ));
            }
            spans.push(Span::styled(
                text,
                theme.workspace_token_style(role, style, false, false),
            ));
        }
        lines.push(Line::from(spans));
        trailing.push(right);
        slots.push(line_slot);
    }
    // The renderer paints the folded Agents over these reserved lines after the configured ones:
    // one line, and one more for each line their glyphs wrap onto.
    for _ in 0..shape.status {
        lines.push(Line::default());
        trailing.push(Line::default());
        slots.push(0);
    }
    if context.disconnected() {
        // The row shows what it was when last seen; its trailing cells, the machine's mark and the
        // word that says why, keep their color.
        for line in &mut lines {
            mute(line, theme);
        }
    }
    lines[0] = fit(
        std::mem::take(&mut lines[0]),
        identity_width.saturating_sub(slots[0]),
        theme.glyphs.ellipsis,
    );
    for (line, slot) in lines.iter_mut().zip(&slots).skip(1) {
        *line = fit(
            std::mem::take(line),
            width.saturating_sub(*slot),
            theme.glyphs.ellipsis,
        );
    }
    ProjectedSidebarLines {
        lines,
        trailing,
        names,
        raise_name,
    }
}

/// The lines every Workspace row takes before its folded Agents: one per configured line, so none
/// waits for a value.
fn configured_height(view: &ClientView) -> u16 {
    view.machines
        .space_settings()
        .rows()
        .iter()
        .filter(|tokens| !tokens.is_empty())
        .count()
        .max(1) as u16
}

fn label(row: &SidebarRow<'_>, locale: Locale) -> String {
    display_label(match row {
        SidebarRow::Project { label, .. } => {
            if label.is_empty() {
                locale.shell().projects
            } else {
                label
            }
        }
        SidebarRow::Recents { .. } => locale.machine_picker_text("sidebar-recents"),
        SidebarRow::FirstWorkspace { .. } => MenuAction::QuickWorkspace.title(locale),
        SidebarRow::Context { row, .. } => {
            row.workspace_label().unwrap_or(locale.shell().no_workspace)
        }
        SidebarRow::Agent { agent, .. } => agent.title(),
        SidebarRow::MainTerminal { .. } => return terminal_identity(row, locale),
    })
}

/// The mark of an Agent row or a main terminal's row: the machine its terminal runs on where that
/// differs from the row it sits under.
fn agent_mark(
    view: &ClientView,
    mark: Option<&orchbee_workbench_protocol::WorkbenchPlacement>,
) -> Option<super::machine_marks::Mark> {
    mark.map(|placement| super::machine_marks::Mark::of(view, placement))
}

/// A main terminal's row without an Agent: its name, then its mark, within `width`.
fn main_line(
    view: &ClientView,
    row: &SidebarRow<'_>,
    width: usize,
    locale: Locale,
    theme: &Theme,
) -> Line<'static> {
    let name = terminal_identity(row, locale);
    let style = theme.style(Role::TextPrimary);
    let Some(mark) = agent_mark(view, row.plain_main().and_then(|main| main.mark.as_ref())) else {
        return Line::styled(name, style);
    };
    let (cells, mark_cells) = mark.split(display_width(&name), width);
    let mut spans = vec![Span::styled(
        truncate_display(&name, cells, theme.glyphs.ellipsis),
        style,
    )];
    spans.extend(mark.spans(mark_cells, style, None, theme));
    Line::from(spans)
}

/// A folded Workspace's lone main row on the Workspace's last line, as its own row would name it:
/// its state glyph, then its name and the mark its row writes, within `width`, and what the row shows
/// at its end.
fn named_main_line(
    view: &ClientView,
    main: &SidebarRow<'_>,
    width: usize,
    locale: Locale,
    theme: &Theme,
) -> (Line<'static>, Line<'static>) {
    let working_frame = view.machines.working_frame();
    let (glyph, style) = main
        .agent()
        .map(crate::machine_agents::Row::display_state)
        .map_or(
            (theme.glyphs.terminal_mark, theme.style(Role::TextSecondary)),
            |state| {
                (
                    sidebar_text::state_glyph(state, theme, working_frame),
                    theme.agent_style(state, working_frame),
                )
            },
        );
    let name_width = width.saturating_sub(display_width(glyph) + 1);
    let (mut line, end) = if let SidebarRow::Agent { machine, agent } = main {
        let mark = agent_mark(view, agent.mark.as_ref());
        let selected = view.machines.sidebar_current_terminal(&main.target());
        let end = agent_end(view, machine, agent);
        let (mut lines, mut ends) =
            agent_tokens::default_row(agent, mark.as_ref(), &end, name_width, theme, selected)
                .into_parts();
        (lines.remove(0), ends.pop().unwrap_or_default())
    } else {
        (
            main_line(view, main, name_width, locale, theme),
            Line::default(),
        )
    };
    line.spans
        .splice(0..0, [Span::styled(glyph, style), Span::raw(" ")]);
    (fit(line, width, theme.glyphs.ellipsis), end)
}

/// What an Agent's row can show at its end, as its machine last said.
fn agent_end(
    view: &ClientView,
    machine: &crate::machines::Choice,
    agent: &crate::machine_agents::Row,
) -> agent_tokens::End {
    let connected = view.machines.unconnected_state(machine).is_none();
    agent_tokens::End::of(&view.sidebar_rows, agent, connected)
}

fn terminal_identity(row: &SidebarRow<'_>, locale: Locale) -> String {
    row.plain_main()
        .map(|main| display_label(&crate::machine_picker::main_label(main, locale)))
        .unwrap_or_default()
}

fn row_kind(view: &ClientView, row: &SidebarRow<'_>) -> layout::RowKind {
    let target = row.target();
    if row.is_terminal()
        && view
            .machines
            .sidebar_parent(&target)
            .is_some_and(|parent| parent.terminal_context().is_some())
    {
        layout::RowKind::SubAgent
    } else {
        layout::RowKind::for_target(&target)
    }
}

fn auxiliary_actions(source: &SidebarSource, target: &SidebarTarget) -> layout::AuxiliaryActions {
    layout::AuxiliaryActions::new(source.has_part(target, SidebarPart::Create))
}

/// Names repeat as they are: no row grows a line, or an ID, to tell same-named peers apart. A folded
/// Workspace grows by its `status` lines.
fn entry_height(view: &ClientView, row: &SidebarRow<'_>, status: u16) -> u16 {
    match row {
        SidebarRow::Project { .. }
        | SidebarRow::Recents { .. }
        | SidebarRow::FirstWorkspace { .. } => 1,
        SidebarRow::Context { .. } => configured_height(view) + status,
        SidebarRow::Agent { .. } | SidebarRow::MainTerminal { .. } => 1 + status,
    }
}

pub(super) struct RenderContext<'a> {
    pub(super) view: &'a ClientView,
    pub(super) locale: Locale,
    pub(super) theme: &'a Theme,
    pub(super) layer: HitLayer,
    /// The complete painted Sidebar surface, before frame and padding are removed.
    pub(super) sidebar_width: u16,
    /// Padding cells after `area` that row surfaces continue through, up to the divider.
    pub(super) trailing_padding: u16,
    pub(super) owns_keyboard: bool,
    pub(super) source: &'a SidebarSource,
    pub(super) creation:
        Option<crate::workbench_state::workspace_setup::WorkspaceCreationPreview<'a>>,
    /// The row whose pointer-opened menu is open keeps its hover presentation.
    pub(super) held: Option<&'a SidebarTarget>,
}

fn creation_target_matches(
    view: &ClientView,
    row: &SidebarRow<'_>,
    preview: crate::workbench_state::workspace_setup::WorkspaceCreationPreview<'_>,
) -> bool {
    let target = row.target();
    target.machine() == &view.machines.current
        && target.session_id() == preview.session
        && match target {
            SidebarTarget::Context { target, .. } => matches!(&target.location,
                crate::workbench_projection::ClientContextLocation::Workspace { workspace_id, .. }
                    if preview.committed.is_some_and(|(workspace, _)| workspace_id == workspace)),
            // A folded destination heading stands in for the hidden provisional row.
            SidebarTarget::Project { .. } | SidebarTarget::Recents { .. } => {
                let project_id = match &target {
                    SidebarTarget::Project { project_id, .. } => Some(project_id),
                    _ => None,
                };
                preview.project_id == project_id
                    && preview.committed.is_none_or(|(workspace, revision)| {
                        !view
                            .machines
                            .workspace_checkpoint_covers(preview.session, revision)
                            || view
                                .machines
                                .workspace_checkpoint_group(preview.session, workspace)
                                == Some(project_id)
                    })
                    && !view.machines.sidebar_group_expanded(&target)
            }
            SidebarTarget::FirstWorkspace { .. }
            | SidebarTarget::Agent { .. }
            | SidebarTarget::MainTerminal { .. } => false,
        }
}

/// The sidebar's rows for one frame. A Workspace on its way into a Project without one takes the
/// place of the row that offers to make it.
pub(super) fn painted_rows<'a>(
    view: &'a ClientView,
    creation: Option<crate::workbench_state::workspace_setup::WorkspaceCreationPreview<'_>>,
) -> Vec<SidebarRow<'a>> {
    let mut rows = view.machines.sidebar_navigation_rows();
    if let Some(destination) = creation.and_then(|preview| preview.project_id) {
        rows.retain(|row| {
            !matches!(row, SidebarRow::FirstWorkspace { project_id, .. }
                if *project_id == destination)
        });
    }
    rows
}

fn creation_insertion(
    view: &ClientView,
    rows: &[SidebarRow<'_>],
    preview: crate::workbench_state::workspace_setup::WorkspaceCreationPreview<'_>,
) -> usize {
    let belongs = |row: &SidebarRow<'_>| {
        let target = row.target();
        target.machine() == &view.machines.current && target.session_id() == preview.session
    };
    if let Some(project) = preview.project_id
        && let Some(parent) = rows.iter().position(|row| {
            belongs(row)
                && matches!(row, SidebarRow::Project { project_id, .. } if *project_id == project)
        })
    {
        return rows
            .iter()
            .enumerate()
            .skip(parent + 1)
            .find_map(|(index, row)| (!belongs(row) || starts_group(rows, index)).then_some(index))
            .unwrap_or(rows.len());
    }
    if let Some(index) = rows
        .iter()
        .rposition(|row| row.target().machine() == &view.machines.current)
    {
        return index + 1;
    }
    let machine_index = view
        .machines
        .rows
        .iter()
        .position(|machine| machine.choice == view.machines.current);
    rows.iter()
        .position(|row| {
            view.machines
                .rows
                .iter()
                .position(|machine| &machine.choice == row.target().machine())
                .zip(machine_index)
                .is_some_and(|(candidate, current)| candidate > current)
        })
        .unwrap_or(rows.len())
}

fn render_creation(
    frame: &mut Frame<'_>,
    row: Rect,
    sidebar_width: u16,
    preview: crate::workbench_state::workspace_setup::WorkspaceCreationPreview<'_>,
    locale: Locale,
    theme: &Theme,
) {
    let Some(tracks) = layout::Tracks::resolve_for_width(
        row,
        0,
        sidebar_width,
        layout::AuxiliaryActions::default(),
        layout::RowKind::Owner,
    ) else {
        return;
    };
    // The row names the Workspace alone; the content region carries creation progress.
    let name = super::workspace_creation::label(preview, locale);
    let mut lines = vec![fit(
        Line::from(Span::styled(
            display_label(name),
            theme.style(Role::TextPrimary),
        )),
        usize::from(tracks.primary.width),
        theme.glyphs.ellipsis,
    )];
    let state = InteractionState::new(
        FocusState::Unfocused,
        PointerPresentation::Rest,
        NavigationState::None,
        if preview.current {
            CurrentState::Current
        } else {
            CurrentState::NotCurrent
        },
        CheckedState::Unchecked,
        Availability::Enabled,
        OperationState::Idle,
    );
    let _ = paint_row_interaction(
        frame,
        row,
        RowTracks::new(RowFocusCue::EnclosingFrame, tracks.primary).with_plain_current(),
        &[],
        ControlSurface::Chrome,
        state,
        theme,
    );
    let interaction = winning_surface(PointerPresentation::Rest, false, preview.current);
    sidebar_text::compose_lines(&mut lines, interaction, false, theme);
    frame.render_widget(Paragraph::new(lines), tracks.primary);
    paint_workspace_mark(
        frame,
        tracks.first_line(tracks.disclosure),
        preview.current,
        Role::TextSecondary,
        interaction,
        theme,
    );
}

/// The glyph another machine's Workspace leads its name with in its disclosure's place: the globe,
/// without the machine's color, primary while the Workspace is current and otherwise in `role`, as
/// this computer's Workspace's mark is, or the warning glyph while the machine is disconnected.
fn paint_machine_glyph(
    frame: &mut Frame<'_>,
    rect: Rect,
    disconnected: bool,
    current: bool,
    role: Role,
    interaction: Option<Role>,
    theme: &Theme,
) {
    let (glyph, role) = if disconnected {
        (theme.glyphs.workspace_disconnected, Role::StatusWarning)
    } else if current {
        (theme.glyphs.workspace_remote, Role::TextPrimary)
    } else {
        (theme.glyphs.workspace_remote, role)
    };
    frame.render_widget(
        Paragraph::new(glyph).style(theme.content_on_surface(
            Role::SurfaceChrome,
            interaction,
            Some(role),
            theme.style(role),
        )),
        rect,
    );
}

/// The mark a Workspace without Agents leads its name with in its disclosure's place, solid and
/// primary while it is current, otherwise in `role`.
fn paint_workspace_mark(
    frame: &mut Frame<'_>,
    rect: Rect,
    current: bool,
    role: Role,
    interaction: Option<Role>,
    theme: &Theme,
) {
    let (glyph, role) = if current {
        (theme.glyphs.workspace_mark_current, Role::TextPrimary)
    } else {
        (theme.glyphs.workspace_mark, role)
    };
    frame.render_widget(
        Paragraph::new(glyph).style(theme.content_on_surface(
            Role::SurfaceChrome,
            interaction,
            Some(role),
            theme.style(role),
        )),
        rect,
    );
}

fn pointer_presentation(pointer: ProjectedPointer) -> PointerPresentation {
    match pointer {
        ProjectedPointer::Rest => PointerPresentation::Rest,
        ProjectedPointer::Hovered => PointerPresentation::Hovered,
        ProjectedPointer::Pressed => PointerPresentation::Pressed,
    }
}

fn interaction_spec(contract: PrimaryContract, enabled: bool) -> InteractionSpec {
    if enabled {
        InteractionSpec::enabled(contract)
    } else {
        InteractionSpec::disabled(contract)
    }
}

fn winning_surface(pointer: PointerPresentation, focused: bool, current: bool) -> Option<Role> {
    match pointer {
        PointerPresentation::Pressed => Some(Role::SurfacePressed),
        PointerPresentation::Rest | PointerPresentation::Hovered if focused => {
            Some(Role::SurfaceSelection)
        }
        PointerPresentation::Hovered => Some(Role::SurfaceHover),
        PointerPresentation::Rest if current => Some(Role::SurfaceCurrent),
        PointerPresentation::Rest => None,
    }
}

/// Continues a row's interaction surface through the trailing padding cells after it.
fn extend_surface(
    frame: &mut Frame<'_>,
    surface: Rect,
    padding: u16,
    interaction: Option<Role>,
    theme: &Theme,
) {
    let Some(interaction) = interaction else {
        return;
    };
    let padding =
        Rect::new(surface.right(), surface.y, padding, surface.height).intersection(frame.area());
    let style = theme.content_on_surface(
        Role::SurfaceChrome,
        Some(interaction),
        None,
        theme.style(Role::SurfaceChrome),
    );
    for y in padding.y..padding.bottom() {
        for x in padding.x..padding.right() {
            frame.buffer_mut()[(x, y)].set_style(style);
        }
    }
}

fn restore_interaction_background(
    frame: &mut Frame<'_>,
    rect: Rect,
    interaction: Option<Role>,
    theme: &Theme,
) {
    let Some(background) = interaction
        .and_then(|role| theme.style(role).bg)
        .or_else(|| theme.style(Role::SurfaceChrome).bg)
    else {
        return;
    };
    // Ratatui clears a wide glyph's hidden continuation cells while painting its Paragraph.
    // Restore the row surface after content, then let an active child pointer surface win below.
    // A reverse band leaves hue glyphs on their contrast pair; only cleared blanks rejoin it.
    let band = interaction
        .map(|role| theme.style(role))
        .filter(|style| style.add_modifier.contains(Modifier::REVERSED));
    for y in rect.y..rect.bottom() {
        for x in rect.x..rect.right() {
            let cell = &mut frame.buffer_mut()[(x, y)];
            match band {
                Some(band) => {
                    if !cell.modifier.contains(Modifier::REVERSED)
                        && cell.symbol().trim().is_empty()
                    {
                        cell.set_style(band);
                    }
                }
                None => {
                    cell.set_bg(background);
                }
            }
        }
    }
}

fn row_state(
    sidebar_focused: bool,
    focused: bool,
    current: bool,
    pointer: PointerPresentation,
) -> InteractionState {
    InteractionState::new(
        if sidebar_focused {
            FocusState::Focused
        } else {
            FocusState::Unfocused
        },
        pointer,
        if focused {
            NavigationState::Provisional
        } else {
            NavigationState::None
        },
        if current {
            CurrentState::Current
        } else {
            CurrentState::NotCurrent
        },
        CheckedState::Unchecked,
        Availability::Enabled,
        OperationState::Idle,
    )
}

struct AuxiliaryAction<'a> {
    rect: Rect,
    density: layout::Density,
    label: &'a str,
    glyph: IconActionGlyph,
}

impl<'a> AuxiliaryAction<'a> {
    fn resolve(
        bounds: Rect,
        area: Rect,
        density: layout::Density,
        label: &'a str,
        glyph: IconActionGlyph,
        theme: &Theme,
    ) -> Option<Self> {
        let mut rect = if density == layout::Density::Comfortable {
            action_rect(
                bounds,
                area,
                Self::spec(label, PointerPresentation::Rest),
                theme,
            )
        } else {
            icon_action_rect(bounds, area)
        }?;
        rect.x = area.right().checked_sub(rect.width)?;
        if bounds.intersection(rect) != rect {
            return None;
        }
        Some(Self {
            rect,
            density,
            label,
            glyph,
        })
    }

    fn spec(label: &str, pointer: PointerPresentation) -> ActionSpec<'_> {
        ActionSpec::new(
            label,
            ActionKind::Auxiliary,
            ControlSurface::Chrome,
            InteractionState::new(
                FocusState::Unfocused,
                pointer,
                NavigationState::None,
                CurrentState::NotCurrent,
                CheckedState::Unchecked,
                Availability::Enabled,
                OperationState::Idle,
            ),
        )
    }

    /// Whether this action paints its own fill or band, which no row surface may replace.
    fn filled(&self, theme: &Theme) -> bool {
        self.density == layout::Density::Comfortable && theme.filled_actions()
    }

    fn render(
        &self,
        frame: &mut Frame<'_>,
        pointer: PointerPresentation,
        parent_surface: Option<Role>,
        theme: &Theme,
    ) {
        let painted = if self.density == layout::Density::Comfortable {
            render_action(frame, self.rect, Self::spec(self.label, pointer), theme)
        } else {
            render_icon_action(
                frame,
                self.rect,
                IconActionSpec::new(
                    self.glyph,
                    ControlSurface::Chrome,
                    Availability::Enabled,
                    pointer,
                ),
                theme,
            )
        };
        debug_assert_eq!(painted, Some(self.rect));
        if pointer == PointerPresentation::Rest && parent_surface.is_some() && !self.filled(theme) {
            for x in self.rect.x..self.rect.right() {
                let cell = &mut frame.buffer_mut()[(x, self.rect.y)];
                cell.set_style(theme.content_on_surface(
                    Role::SurfaceChrome,
                    parent_surface,
                    Some(Role::TextSecondary),
                    cell.style(),
                ));
            }
        }
    }
}

/// Group headings only fold: they are never current, even around the current Workspace.
fn current_row(view: &ClientView, row: &SidebarRow<'_>) -> bool {
    match row {
        SidebarRow::Context { row, .. } => view.machines.current_workspace(row),
        SidebarRow::Agent { .. } | SidebarRow::MainTerminal { .. } => {
            view.machines.sidebar_current_terminal(&row.target())
        }
        SidebarRow::Project { .. }
        | SidebarRow::Recents { .. }
        | SidebarRow::FirstWorkspace { .. } => false,
    }
}

/// The row filled as current: the displayed Workspace, or in its place the Workspace a drag holds
/// and then the one a finished drag is still switching to.
fn shown_current(view: &ClientView, row: &SidebarRow<'_>) -> bool {
    match view.machines.sidebar_current_override() {
        Some(held) => matches!(row, SidebarRow::Context { .. }) && row.target() == *held,
        None => current_row(view, row),
    }
}

/// Project and Recents headings open the groups every Workspace belongs to.
fn starts_group(rows: &[SidebarRow<'_>], index: usize) -> bool {
    matches!(
        rows[index],
        SidebarRow::Project { .. } | SidebarRow::Recents { .. }
    )
}

/// Blank rows above `index`: an Agent row sits directly under the row above it, groups and the
/// entry after an Agent list are always separated, and a group's first Workspace sits directly
/// under its heading.
fn gap_before(view: &ClientView, rows: &[SidebarRow<'_>], index: usize, space_gap: u16) -> u16 {
    let row = &rows[index];
    if row.is_terminal() {
        0
    } else if starts_group(rows, index) || index > 0 && rows[index - 1].is_terminal() {
        // A blank line also closes a Workspace's Agent list before the next entry.
        space_gap.max(1)
    } else if index > 0
        && starts_group(rows, index - 1)
        && view.machines.sidebar_parent(&row.target()).as_ref() == Some(&rows[index - 1].target())
    {
        0
    } else {
        space_gap
    }
}

/// The muted guide spans every child line and intervening gap without horizontal branches.
/// `stretch` gives the lines and style of the guide's heavier stretch beside the current Agent's
/// content lines, in the selection accent, `accent-focus`, which the GUI's `border-selected`
/// matches. The guide sits on the row's `interaction` surface.
fn paint_tree_guide(
    frame: &mut Frame<'_>,
    band: Rect,
    tracks: layout::Tracks,
    follows_sibling: bool,
    stretch: Option<(u16, Style)>,
    interaction: Option<Role>,
    theme: &Theme,
) {
    let on_chrome = |role, content| {
        theme.content_on_surface(Role::SurfaceChrome, interaction, Some(role), content)
    };
    let (stretch_height, stretch_style) = stretch.unwrap_or_default();
    let stretch_lines = tracks.content_y..tracks.content_y.saturating_add(stretch_height);
    for y in band.y..band.bottom() {
        if y >= tracks.content_y || follows_sibling {
            let (glyph, style) = if stretch_lines.contains(&y) {
                (
                    theme.glyphs.tree_guide_current,
                    on_chrome(Role::AccentFocus, stretch_style),
                )
            } else {
                (
                    theme.glyphs.tree_guide,
                    on_chrome(Role::FrameGuide, theme.style(Role::FrameGuide)),
                )
            };
            frame.render_widget(
                Paragraph::new(glyph).style(style),
                Rect::new(tracks.guide.x, y, tracks.guide.width, 1),
            );
        }
    }
}

/// A group heading uses muted text for its name, with no member count: it only groups the rows
/// under it, so it stays quieter than their supporting lines.
fn group_heading(name: &str, width: usize, theme: &Theme) -> Line<'static> {
    Line::from(Span::styled(
        truncate_display(name, width, theme.glyphs.ellipsis),
        theme.style(Role::TextMuted),
    ))
}

/// The row in the place of an empty Project's Workspaces: what it makes, in `role`, which the pointer
/// raises to primary.
fn first_workspace_line(name: String, role: Role, theme: &Theme) -> ProjectedSidebarLines {
    ProjectedSidebarLines {
        raise_name: Some((0, theme.style(Role::TextPrimary))),
        ..ProjectedSidebarLines::new(vec![Line::styled(name.clone(), theme.style(role))])
            .with_names(vec![(0, name)])
    }
}

/// A Project or Recents heading's label; a heading groups every machine's Workspaces.
fn group_label(row: &SidebarRow<'_>, locale: Locale) -> String {
    display_label(&label(row, locale))
}

/// Paints the list into `area`. With `halos`, the list is spaced for touch: each entry owns one
/// blank line after its text, a tap there counts for it, and its fill keeps to its text lines
/// while `halos` collects them for the halves the blank lines show.
pub(super) fn render(
    frame: &mut Frame<'_>,
    area: Rect,
    context: RenderContext<'_>,
    rows: &[SidebarRow<'_>],
    mut halos: Option<&mut super::sidebar_touch::Halos>,
    mut hits: Option<&mut HitMapBuilder>,
) {
    let RenderContext {
        view,
        locale,
        theme,
        layer,
        sidebar_width,
        trailing_padding,
        owns_keyboard,
        source,
        creation,
        held,
    } = context;
    if area.is_empty() {
        return;
    }
    if rows.is_empty() && creation.is_none() {
        return;
    }
    // The fill alone marks the current row; where it collapses onto chrome, rows underline.
    let theme = &theme
        .paired_pointer_surfaces()
        .underline_collapsed_current();
    let extra_creation = creation.filter(|preview| {
        !rows
            .iter()
            .any(|row| creation_target_matches(view, row, *preview))
            && preview.committed.is_none_or(|(_, revision)| {
                !view
                    .machines
                    .workspace_checkpoint_covers(preview.session, revision)
            })
    });
    // A committed receipt may outlive observer handoff and member switches inside its Workspace.
    // It supplies current context only until a canonical current row is available. Unfinished
    // foreground creation still owns current feedback even while the prior member remains admitted.
    let current_creation = creation.filter(|preview| {
        preview.current
            && (preview.replaces_content() || !rows.iter().any(|row| current_row(view, row)))
    });
    // A folded destination heading reveals the hidden creation without taking its current fill.
    let projected_current: Vec<_> = rows
        .iter()
        .map(|row| match current_creation {
            Some(preview) => {
                extra_creation.is_none()
                    && !row.target().is_group()
                    && creation_target_matches(view, row, preview)
            }
            None => shown_current(view, row),
        })
        .collect();
    if area.height < 2 {
        return;
    }
    // The list opens directly under the fixed actions; Project and Recents headings name groups.
    let insertion = extra_creation.map(|preview| creation_insertion(view, rows, preview));
    // Touch spacing gives every entry its own trailing blank line, which replaces the configured
    // gaps; only groups keep one more line between them.
    let touch = u16::from(halos.is_some());
    // A folded Workspace's glyphs wrap at its continuation width, which every line but its first
    // uses whole.
    let status: Vec<_> = rows
        .iter()
        .map(|row| {
            let target = row.target();
            let width = layout::Tracks::resolve_for_width(
                Rect::new(area.x, area.y, area.width, 1),
                0,
                sidebar_width,
                auxiliary_actions(source, &target),
                row_kind(view, row),
            )
            .map_or(0, |tracks| tracks.text_width(false));
            agent_status::layout(
                view.machines.sidebar_status_groups(row),
                matches!(row, SidebarRow::Context { .. }),
                width,
            )
        })
        .collect();
    let mut heights: Vec<_> = rows
        .iter()
        .zip(&status)
        .map(|(row, status)| entry_height(view, row, status.rows) + touch)
        .collect();
    let space_gap = if touch > 0 {
        0
    } else {
        view.machines.space_settings().row_gap()
    };
    let mut gaps: Vec<_> = (0..rows.len())
        .map(|index| {
            if index + 1 < rows.len() {
                gap_before(view, rows, index + 1, space_gap)
            } else {
                space_gap
            }
        })
        .collect();
    if let Some(index) = insertion {
        heights.insert(index, configured_height(view) + touch);
        let following_gap = if index < rows.len() && starts_group(rows, index) {
            space_gap.max(1)
        } else {
            space_gap
        };
        gaps.insert(index, following_gap);
        if let Some(previous) = index.checked_sub(1) {
            // The first Workspace outside any Project leaves the preceding Project's group.
            let leaves_project = extra_creation.is_some_and(|preview| preview.project_id.is_none())
                && rows[..index]
                    .iter()
                    .rev()
                    .find(|row| !row.is_terminal())
                    .is_some_and(|row| {
                        matches!(row, SidebarRow::Project { .. })
                            || matches!(
                                view.machines.sidebar_parent(&row.target()),
                                Some(SidebarTarget::Project { .. })
                            )
                    });
            gaps[previous] = if leaves_project {
                space_gap.max(1)
            } else {
                space_gap
            };
        }
    }
    let creation_index = current_creation.and_then(|preview| {
        insertion.or_else(|| {
            rows.iter()
                .position(|row| creation_target_matches(view, row, preview))
        })
    });
    let window_in = |cells| {
        view.machines.space_window_with_creation(
            rows,
            &heights,
            &gaps,
            cells,
            insertion,
            creation_index,
        )
    };
    // The list runs down to Settings whether or not it fits; an overflowing list shows where it is
    // with the scrollbar in the trailing padding column, never with a row of its own.
    let body = area;
    let (window, header) = sticky_window(rows, &heights, &gaps, insertion, area.height, window_in);
    let mut y = body.y;

    let first = header.unwrap_or(window.top);
    for index in header.into_iter().chain(window.top..window.end()) {
        let leading_gap = if index == first {
            0
        } else {
            gaps[index - 1].min(body.bottom().saturating_sub(y))
        };
        let room = body.bottom().saturating_sub(y).saturating_sub(leading_gap);
        let content_height = (heights[index] - touch).min(room);
        if content_height == 0 {
            break;
        }
        // The blank line a touch-spaced entry owns after its text.
        let touch_line = touch.min(room - content_height);
        if insertion == Some(index) {
            if let Some(preview) = extra_creation {
                let row = Rect::new(body.x, y + leading_gap, body.width, content_height);
                let current = current_creation.is_some();
                render_creation(
                    frame,
                    row,
                    sidebar_width,
                    crate::workbench_state::workspace_setup::WorkspaceCreationPreview {
                        current,
                        ..preview
                    },
                    locale,
                    theme,
                );
                let interaction = winning_surface(PointerPresentation::Rest, false, current);
                extend_surface(frame, row, trailing_padding, interaction, theme);
                if let Some(halos) = halos.as_deref_mut() {
                    halos.fill(
                        theme,
                        Rect::new(row.x, row.y, row.width + trailing_padding, row.height),
                        interaction,
                    );
                }
            }
            y += leading_gap + content_height + touch_line;
            continue;
        }
        let row_index = index - usize::from(insertion.is_some_and(|slot| index > slot));
        let row = &rows[row_index];
        // Group separation is outside its row: it never paints or activates as that heading.
        let group_gap = if starts_group(rows, row_index) {
            leading_gap
        } else {
            0
        };
        if group_gap > 0 {
            let gap = Rect::new(body.x, y, body.width, group_gap);
            frame.render_widget(Block::new().style(theme.style(Role::SurfaceChrome)), gap);
            if let Some(hits) = hits.as_deref_mut() {
                hits.record(
                    layer,
                    gap,
                    crate::tui_hit_map::HitTarget::MachineWorkspaceSurface(window),
                );
            }
        }
        // Spacing between Workspaces is an inert list separator, so current and hovered surfaces
        // cover only the entry itself. Agent spacing stays inside its row: the tree trunk
        // continues through it.
        let separator = if row.is_terminal() {
            0
        } else {
            leading_gap - group_gap
        };
        if separator > 0 {
            let gap = Rect::new(body.x, y + group_gap, body.width, separator);
            frame.render_widget(Block::new().style(theme.style(Role::SurfaceChrome)), gap);
            if let Some(hits) = hits.as_deref_mut() {
                hits.record(
                    layer,
                    gap,
                    crate::tui_hit_map::HitTarget::MachineWorkspaceSurface(window),
                );
            }
        }
        let band = Rect::new(
            body.x,
            y + group_gap + separator,
            body.width,
            leading_gap - group_gap - separator + content_height,
        );
        // The row's target: its band and the blank line it owns after its text.
        let hit_band = Rect::new(band.x, band.y, band.width, band.height + touch_line);
        let target = row.target();
        let actions = auxiliary_actions(source, &target);
        let Some(tracks) = layout::Tracks::resolve_for_width(
            band,
            leading_gap - group_gap - separator,
            sidebar_width,
            actions,
            row_kind(view, row),
        ) else {
            break;
        };
        let focused = owns_keyboard && view.machines.sidebar_focused_target() == Some(&target);
        let hidden_current = status[row_index]
            .glyphs
            .iter()
            .any(|(_, _, terminal)| view.machines.sidebar_current_terminal(&terminal.target()));
        let current = projected_current[row_index] || hidden_current;
        // The current row takes the current fill. While the current Agent's row shows beneath its
        // Workspace, the Workspace leaves the fill to it, since a second fill right above would join
        // the two into one block. A noncurrent Workspace takes the quieter related surface while
        // one of its Agents holds keyboard navigation, so that tint never reads as current.
        let current_agent_below = matches!(row, SidebarRow::Context { .. })
            && rows[row_index + 1..]
                .iter()
                .zip(&projected_current[row_index + 1..])
                .zip(&status[row_index + 1..])
                .take_while(|((next, _), _)| next.is_terminal())
                .any(|((_, current), status)| {
                    *current
                        || status.glyphs.iter().any(|(_, _, terminal)| {
                            view.machines.sidebar_current_terminal(&terminal.target())
                        })
                });
        let current_surface = current && !current_agent_below;
        let related = !current
            && matches!(row, SidebarRow::Context { .. })
            && owns_keyboard
            && view
                .machines
                .sidebar_focused_target()
                .filter(|focused| matches!(focused, SidebarTarget::Agent { .. }))
                .and_then(|focused| view.machines.sidebar_parent(focused))
                .as_ref()
                == Some(&target);
        frame.render_widget(
            Block::new().style(theme.style(Role::SurfaceChrome)),
            hit_band,
        );

        let expanded = match row {
            SidebarRow::Project { .. } | SidebarRow::Recents { .. } => {
                Some(view.machines.sidebar_group_expanded(&target))
            }
            SidebarRow::Context {
                has_agents: true, ..
            } => Some(view.machines.sidebar_context_agents_expanded(&target)),
            SidebarRow::Context {
                has_agents: false, ..
            }
            | SidebarRow::FirstWorkspace { .. } => None,
            SidebarRow::Agent { .. } | SidebarRow::MainTerminal { .. } => {
                view.machines.sidebar_main_expanded(&target)
            }
        };
        let closeable = source.has_part(&target, SidebarPart::Close);
        let has_disclosure = source.has_part(&target, SidebarPart::Disclosure);
        // Another machine's Workspace leads with that machine's glyph where this computer's shows
        // its disclosure or its mark, and everything but that glyph, its mark and the word that
        // says so reads muted while that machine is disconnected.
        let elsewhere = match row {
            SidebarRow::Context { row: context, .. } => OtherMachine::of(view, context),
            SidebarRow::Project { .. }
            | SidebarRow::Recents { .. }
            | SidebarRow::FirstWorkspace { .. }
            | SidebarRow::Agent { .. }
            | SidebarRow::MainTerminal { .. } => None,
        };
        let disconnected = elsewhere.as_ref().is_some_and(|other| other.disconnected);
        // Only the identity line leaves room for the disclosure after the name.
        let text_width = usize::from(tracks.text_width(has_disclosure));
        let continuation_width = usize::from(tracks.text_width(false));
        let mut projected_lines = match row {
            SidebarRow::Project { .. } | SidebarRow::Recents { .. } => {
                let label = group_label(row, locale);
                ProjectedSidebarLines::new(vec![group_heading(&label, text_width, theme)])
                    .with_names(vec![(0, sanitize_terminal_text(&label).into_owned())])
            }
            SidebarRow::FirstWorkspace { .. } => first_workspace_line(
                label(row, locale),
                if focused {
                    Role::TextPrimary
                } else {
                    Role::TextMuted
                },
                theme,
            ),
            SidebarRow::Context { row: context, .. } => lines(
                view,
                context,
                locale,
                theme,
                continuation_width,
                LineShape {
                    disclosure: continuation_width - text_width,
                    reserve: if closeable { CLOSE_RESERVE } else { 0 },
                    status: status[row_index].rows,
                    quiet: !current && !current_agent_below && !focused,
                },
            ),
            SidebarRow::Agent { machine, agent } => {
                let mark = agent_mark(view, agent.mark.as_ref());
                let end = agent_end(view, machine, agent);
                let mut projected = agent_tokens::default_row(
                    agent,
                    mark.as_ref(),
                    &end,
                    text_width,
                    theme,
                    current,
                );
                if view.machines.unconnected_state(machine).is_some() {
                    projected.mute(theme);
                }
                projected
            }
            SidebarRow::MainTerminal { .. } => {
                ProjectedSidebarLines::new(vec![main_line(view, row, text_width, locale, theme)])
            }
        };
        if row.is_terminal() && status[row_index].rows > 0 {
            projected_lines
                .lines
                .resize(1 + usize::from(status[row_index].rows), Line::default());
        }
        // The folded Agents take the row's last lines, after its own.
        let status_start = projected_lines
            .lines
            .len()
            .saturating_sub(usize::from(status[row_index].rows));
        if status[row_index].named
            && let Some((_, _, main)) = status[row_index].glyphs.first()
            && let Some(slot) = projected_lines.lines.get_mut(status_start)
        {
            let (mut line, mut end) =
                named_main_line(view, main, continuation_width, locale, theme);
            if disconnected {
                mute(&mut line, theme);
                mute(&mut end, theme);
            }
            *slot = line;
            if !end.spans.is_empty() {
                projected_lines
                    .trailing
                    .resize(status_start + 1, Line::default());
                projected_lines.trailing[status_start] = end;
            }
        }
        let names = std::mem::take(&mut projected_lines.names);
        let raise_name = projected_lines.raise_name.take();
        let (mut row_lines, mut trailing) = projected_lines.into_parts();
        for (index, line) in row_lines.iter_mut().enumerate() {
            let width = if index == 0 {
                text_width
            } else {
                continuation_width
            };
            *line = fit(std::mem::take(line), width, theme.glyphs.ellipsis);
        }
        // A cut name gives itself in full where its line's text shows, never from a glyph or a
        // mark beside it, and the folded Agents' lines under it offer nothing.
        let line_names: Vec<_> = ProjectedSidebarLines::cut_names(names, &row_lines)
            .into_iter()
            .filter_map(|(index, name)| {
                let line = u16::try_from(index)
                    .ok()
                    .filter(|line| *line < content_height)?;
                let cells = u16::try_from(line_display_width(row_lines.get(index)?))
                    .unwrap_or(u16::MAX)
                    .min(tracks.primary.width);
                Some((
                    Rect::new(tracks.primary.x, tracks.content_y + line, cells, 1),
                    name,
                ))
            })
            .collect();
        let tracks = if has_disclosure && row.is_terminal() {
            tracks.with_agent_disclosure()
        } else if has_disclosure {
            tracks.with_disclosure_after(row_lines.first().map_or(0, line_display_width))
        } else {
            tracks
        };

        let disclosure_drawn = (!tracks.disclosure.is_empty())
            .then(|| source.drawn(target.clone(), SidebarPart::Disclosure, window))
            .flatten();
        let create_drawn = source.drawn(target.clone(), SidebarPart::Create, window);

        let disclosure_target = disclosure_drawn.map(InteractionTarget::Sidebar);
        let create_target = create_drawn.map(InteractionTarget::Sidebar);
        let create_action = tracks.create.and_then(|rect| {
            AuxiliaryAction::resolve(
                frame.area(),
                tracks.first_line(rect),
                tracks.density(),
                locale.machine_picker_text("sidebar-create"),
                IconActionGlyph::Add,
                theme,
            )
        });
        let disclosure_spec = interaction_spec(PrimaryContract::ActivateOnRelease, true);
        let auxiliary_spec = interaction_spec(PrimaryContract::Specialized, true);
        // The folded Agents' glyphs, which belong to the row: a press there is a press on it.
        let status_line = u16::try_from(status_start).unwrap_or(u16::MAX);
        let status_glyphs: Vec<_> = status[row_index]
            .glyphs
            .iter()
            .filter(|_| !status[row_index].named)
            .filter(|(_, line, _)| status_line.saturating_add(*line) < content_height)
            .map(|(column, line, terminal)| {
                let cell = Rect::new(
                    tracks.primary.x + column,
                    tracks.content_y + status_line + line,
                    1,
                    1,
                );
                (cell, terminal)
            })
            .collect();

        // Close sits flush with the row's trailing edge, over the first line's trailing metadata,
        // which it hides while revealed.
        let close_spec = interaction_spec(PrimaryContract::ActivateOnRelease, true);
        let close_target = source
            .drawn(target.clone(), SidebarPart::Close, window)
            .and_then(|drawn| {
                let offered = Rect::new(
                    tracks.primary.right().checked_sub(CLOSE_WIDTH)?,
                    tracks.content_y,
                    CLOSE_WIDTH,
                    1,
                );
                let rect = icon_action_rect(frame.area(), offered)?;
                (rect.x >= tracks.primary.x).then_some((rect, InteractionTarget::Sidebar(drawn)))
            });
        // Only a Project or Recents heading's disclosure folds it. The heading takes no fill that
        // would join the Workspace surfaces directly beneath it, and an open group shows its
        // disclosure only under pointer presence or keyboard focus, so the heading reads as plain
        // text above its Workspaces' leading disclosures. Another machine's Workspace shows its
        // machine's glyph there at rest, and its disclosure, like an open group's, only then.
        let heading = matches!(row, SidebarRow::Project { .. } | SidebarRow::Recents { .. });
        let disclosure_rests =
            !row.is_terminal() && (!heading || expanded == Some(false)) && elsewhere.is_none();
        // Disclosure, Create and close are children recorded in this order before the row. A frame
        // publishes a child only when it also paints it, so every pointer is projected against the
        // exposure its reveal frame published: the pointer-revealed set, then the set shown without
        // a pointer (keyboard focus, or a disclosure that rests shown). Projecting without them
        // would orphan hover or press after a reveal.
        let revealed_children: Vec<_> = [
            disclosure_target
                .as_ref()
                .map(|target| (tracks.disclosure, target, disclosure_spec)),
            create_target
                .as_ref()
                .zip(create_action.as_ref())
                .map(|(target, action)| (action.rect, target, auxiliary_spec)),
            close_target
                .as_ref()
                .map(|(rect, target)| (*rect, target, close_spec)),
        ]
        .into_iter()
        .flatten()
        .collect();
        // The resting set is always a prefix of the revealed order; close is pointer-only.
        let resting = if focused {
            revealed_children.len() - usize::from(close_target.is_some())
        } else {
            usize::from(disclosure_target.is_some() && disclosure_rests)
        };
        let project =
            |hits: &mut HitMapBuilder,
             children: &[(Rect, &InteractionTarget, InteractionSpec)],
             (rect, target, spec): (Rect, &InteractionTarget, InteractionSpec)| {
                [children, &revealed_children[..resting.min(children.len())]]
                    .into_iter()
                    .map(|beneath| {
                        pointer_presentation(
                            hits.projected_pointer_beneath(
                                layer, beneath, rect, rect, target, spec,
                            ),
                        )
                    })
                    .find(|pointer| *pointer != PointerPresentation::Rest)
                    .unwrap_or(PointerPresentation::Rest)
            };
        let child_pointer = |hits: &mut Option<&mut HitMapBuilder>,
                             target: Option<&InteractionTarget>| {
            let hits = hits.as_deref_mut()?;
            let index = revealed_children
                .iter()
                .position(|(_, child, _)| Some(*child) == target)?;
            Some(project(
                hits,
                &revealed_children[..index],
                revealed_children[index],
            ))
        };
        let disclosure_pointer = child_pointer(&mut hits, disclosure_target.as_ref())
            .unwrap_or(PointerPresentation::Rest);
        let create_pointer =
            child_pointer(&mut hits, create_target.as_ref()).unwrap_or(PointerPresentation::Rest);
        let close_pointer = child_pointer(&mut hits, close_target.as_ref().map(|(_, close)| close))
            .unwrap_or(PointerPresentation::Rest);
        let row_target = source
            .drawn(target.clone(), SidebarPart::Primary, window)
            .map(InteractionTarget::Sidebar);
        let row_spec = interaction_spec(PrimaryContract::ActivateOnRelease, true);
        let row_pointer = match (hits.as_deref_mut(), row_target.as_ref()) {
            (Some(hits), Some(target)) => {
                project(hits, &revealed_children, (hit_band, target, row_spec))
            }
            _ => PointerPresentation::Rest,
        };
        let held = held == Some(&target);
        let row_paint_pointer = if held
            || row_pointer == PointerPresentation::Rest
                && (disclosure_pointer != PointerPresentation::Rest
                    || create_pointer != PointerPresentation::Rest
                    || close_pointer != PointerPresentation::Rest)
        {
            PointerPresentation::Hovered
        } else {
            row_pointer
        };
        // While the pointer is on an Agent's card, the row it belongs to keeps its hover fill, and
        // its end stays in sight: an eye on the card changes what stands there.
        let carded = row_paint_pointer == PointerPresentation::Rest
            && hits
                .as_deref()
                .is_some_and(|hits| hits.agent_card_open(layer, hit_band, &target));
        let surface_pointer = match row {
            SidebarRow::Project { .. } | SidebarRow::Recents { .. } => PointerPresentation::Rest,
            SidebarRow::Agent { .. } if carded => PointerPresentation::Hovered,
            SidebarRow::Agent { .. }
            | SidebarRow::MainTerminal { .. }
            | SidebarRow::FirstWorkspace { .. }
            | SidebarRow::Context { .. } => row_paint_pointer,
        };
        // Pointer presence anywhere on a foldable row, the glyph included, lights its disclosure
        // glyph, which never takes a fill of its own.
        let disclosure_role = if row_paint_pointer == PointerPresentation::Rest {
            Role::TextSecondary
        } else {
            Role::TextPrimary
        };
        // Revealed only by pointer presence on the row or the control itself; at rest the
        // trailing metadata owns the slot and no close target is published.
        let close = close_target.filter(|_| row_paint_pointer != PointerPresentation::Rest);
        let disclosure_glyph = |expanded| {
            if expanded {
                theme.glyphs.disclosure_open
            } else {
                theme.glyphs.disclosure_closed
            }
        };
        // Pointer presence or keyboard focus reveals Create, and an open group's disclosure; a
        // Workspace's disclosure always shows, so every foldable Workspace reads as one at rest.
        let revealed = row_paint_pointer != PointerPresentation::Rest || focused;
        let create_target = create_target.filter(|_| revealed);
        let disclosure_target = disclosure_target.filter(|_| disclosure_rests || revealed);
        // Only Agent rows carry a state glyph. All Agent Working glyphs share the Client's
        // animation phase with the Tab strip and pane titles.
        let agent_state = row.agent().map(crate::machine_agents::Row::display_state);
        // Only Agents have state and connector tracks; only occupied tracks become bands.
        let bands: Vec<_> = [tracks.state, tracks.guide, tracks.auxiliary]
            .into_iter()
            .filter(|rect| !rect.is_empty())
            .map(RowContentBand::explicit)
            .collect();
        let painted = paint_row_interaction(
            frame,
            band,
            RowTracks::new(RowFocusCue::EnclosingFrame, tracks.primary)
                .with_provisional(tracks.navigation)
                .with_plain_current(),
            &bands,
            ControlSurface::Chrome,
            row_state(owns_keyboard, focused, current_surface, surface_pointer),
            theme,
        );
        let interaction = winning_surface(surface_pointer, focused, current_surface)
            .or(related.then_some(Role::SurfaceRelated));
        let surface = tracks.surface();
        // A pointed noncurrent Agent's muted title rises to primary over its hover fill.
        let pointed_agent = matches!(row, SidebarRow::Agent { machine, .. }
            if !current
                && surface_pointer != PointerPresentation::Rest
                && view.machines.unconnected_state(machine).is_none());
        if pointed_agent {
            agent_tokens::raise_title(&mut row_lines, theme);
        }
        // The pointer raises a quiet Workspace name to primary, as it does an Agent's title.
        if let Some((index, style)) = raise_name
            && row_paint_pointer != PointerPresentation::Rest
            && let Some(name) = row_lines
                .first_mut()
                .and_then(|line| line.spans.get_mut(index))
        {
            name.style = style;
        }
        sidebar_text::compose_lines(
            &mut row_lines,
            interaction,
            row_paint_pointer == PointerPresentation::Pressed,
            theme,
        );
        frame.render_widget(
            Paragraph::new(row_lines),
            Rect::new(
                tracks.primary.x,
                tracks.content_y,
                tracks.primary.width,
                content_height,
            ),
        );
        // First-line metadata sits flush with the row's trailing edge, where close appears.
        let first_metadata_right = tracks.primary.right();
        sidebar_text::compose_lines(&mut trailing, interaction, false, theme);
        for (index, metadata) in trailing.into_iter().enumerate() {
            let Ok(offset) = u16::try_from(index) else {
                break;
            };
            if offset >= content_height {
                break;
            }
            let width = u16::try_from(line_display_width(&metadata)).unwrap_or(u16::MAX);
            // A revealed close control replaces first-line metadata in the same slot.
            if width == 0 || index == 0 && close.is_some() {
                continue;
            }
            let right = if index == 0 {
                first_metadata_right
            } else {
                tracks.primary.right()
            };
            let x = right.saturating_sub(width).max(tracks.primary.x);
            frame.render_widget(
                Paragraph::new(metadata),
                Rect::new(x, tracks.content_y + offset, right - x, 1),
            );
        }

        let disclosure = expanded
            .filter(|_| disclosure_rests || revealed)
            .map(disclosure_glyph);
        if let Some(disclosure) = disclosure {
            frame.render_widget(
                Paragraph::new(disclosure).style(theme.content_on_surface(
                    Role::SurfaceChrome,
                    interaction,
                    Some(disclosure_role),
                    theme.style(disclosure_role),
                )),
                tracks.first_line(tracks.disclosure),
            );
        }

        if let Some(other) = elsewhere.as_ref().filter(|_| disclosure.is_none()) {
            paint_machine_glyph(
                frame,
                tracks.first_line(tracks.disclosure),
                other.disconnected,
                current,
                disclosure_role,
                interaction,
                theme,
            );
        } else if matches!(
            row,
            SidebarRow::Context {
                has_agents: false,
                ..
            }
        ) {
            paint_workspace_mark(
                frame,
                tracks.first_line(tracks.disclosure),
                current,
                disclosure_role,
                interaction,
                theme,
            );
        } else if matches!(row, SidebarRow::FirstWorkspace { .. }) {
            let role = if revealed {
                Role::TextPrimary
            } else {
                Role::TextMuted
            };
            frame.render_widget(
                Paragraph::new("+").style(theme.content_on_surface(
                    Role::SurfaceChrome,
                    interaction,
                    Some(role),
                    theme.style(role),
                )),
                tracks.first_line(tracks.disclosure),
            );
        }

        if disclosure.is_none() && row.plain_main().is_some() {
            frame.render_widget(
                Paragraph::new(theme.glyphs.terminal_mark).style(theme.content_on_surface(
                    Role::SurfaceChrome,
                    interaction,
                    Some(Role::TextSecondary),
                    theme.style(Role::TextSecondary),
                )),
                tracks.first_line(tracks.state),
            );
        }
        if let Some(state) = agent_state.filter(|_| disclosure.is_none()) {
            frame.render_widget(
                Paragraph::new(super::sidebar_text::state_glyph(
                    state,
                    theme,
                    view.machines.working_frame(),
                ))
                .style(theme.content_on_surface(
                    Role::SurfaceChrome,
                    interaction,
                    Some(Theme::agent_role(state)),
                    theme.agent_style(state, view.machines.working_frame()),
                )),
                tracks.first_line(tracks.state),
            );
        }

        // A bracketed Create inherits the row surface here; a filled one paints last, below.
        if create_target.is_some()
            && let Some(action) = create_action.as_ref()
            && !action.filled(theme)
        {
            action.render(frame, create_pointer, interaction, theme);
        }
        if let Some((rect, _)) = close.as_ref() {
            // Rest content inherits the row surface; hover and press turn it destructive below.
            let painted = render_icon_action(
                frame,
                *rect,
                IconActionSpec::new(
                    IconActionGlyph::Close,
                    ControlSurface::Chrome,
                    Availability::Enabled,
                    PointerPresentation::Rest,
                ),
                theme,
            );
            debug_assert_eq!(painted, Some(*rect));
            for x in rect.x..rect.right() {
                let cell = &mut frame.buffer_mut()[(x, rect.y)];
                cell.set_style(theme.content_on_surface(
                    Role::SurfaceChrome,
                    interaction,
                    Some(Role::TextSecondary),
                    cell.style(),
                ));
            }
        }
        if row.is_terminal() && !tracks.guide.is_empty() {
            // The accent's color alone: a host-relative theme marks focus with emphasis that a
            // guide glyph never takes.
            let guide_accent = Style::new().fg(theme.color(Role::AccentFocus));
            paint_tree_guide(
                frame,
                band,
                tracks,
                row_index
                    .checked_sub(1)
                    .is_some_and(|previous| rows[previous].is_terminal()),
                current.then_some((content_height, guide_accent)),
                interaction,
                theme,
            );
            // The guide runs on through the blank line before a sibling Agent.
            if touch_line > 0
                && rows
                    .get(row_index + 1)
                    .is_some_and(|next| next.is_terminal())
            {
                paint_tree_guide(
                    frame,
                    Rect::new(band.x, band.bottom(), band.width, touch_line),
                    tracks,
                    true,
                    None,
                    None,
                    theme,
                );
            }
        }
        restore_interaction_background(frame, surface, interaction, theme);
        extend_surface(frame, surface, trailing_padding, interaction, theme);
        if let Some(halos) = halos.as_deref_mut() {
            halos.fill(
                theme,
                Rect::new(
                    surface.x,
                    surface.y,
                    surface.width + trailing_padding,
                    surface.height,
                ),
                interaction,
            );
            halos.text(band);
        }
        if let Some(target) = disclosure_target
            && paint_pointer_target(
                frame,
                tracks.disclosure,
                ControlSurface::Chrome,
                PointerPresentation::Rest,
                disclosure_role,
                Availability::Enabled,
                theme,
            )
            .is_some()
            && let Some(hits) = hits.as_deref_mut()
        {
            // The glyph says what it does, so it has no tooltip.
            hits.record_interaction(
                layer,
                tracks.disclosure,
                tracks.disclosure,
                target,
                disclosure_spec,
            );
        }
        if let Some(target) = create_target
            && let Some(action) = create_action.as_ref()
        {
            // A filled Create keeps its own fill and its hover and pressed steps over the restored
            // row surface; a bracketed one takes the row's pointer surface on its extent.
            let painted = if action.filled(theme) {
                action.render(frame, create_pointer, interaction, theme);
                true
            } else {
                paint_pointer_target(
                    frame,
                    action.rect,
                    ControlSurface::Chrome,
                    create_pointer,
                    Role::TextSecondary,
                    Availability::Enabled,
                    theme,
                )
                .is_some()
            };
            if painted && let Some(hits) = hits.as_deref_mut() {
                hits.record_interaction(layer, action.rect, action.rect, target, auxiliary_spec);
            }
        }
        if let Some((rect, target)) = close
            && paint_pointer_target(
                frame,
                rect,
                ControlSurface::Chrome,
                close_pointer,
                Role::AccentDestructive,
                Availability::Enabled,
                theme,
            )
            .is_some()
            && let Some(hits) = hits.as_deref_mut()
        {
            // The binding closes only the current Workspace, so only its close shows the key.
            hits.record_interaction_tooltip(
                layer,
                rect,
                &target,
                TooltipContent::Action {
                    label: MenuAction::CloseWorkspace.title(locale).to_owned(),
                    key: current_row(view, row)
                        .then(|| {
                            tooltip::action_key(view, ClientAction::RequestWorkspaceClose, theme)
                        })
                        .flatten(),
                },
            );
            hits.record_interaction(layer, rect, rect, target, close_spec);
        }
        let working_frame = view.machines.working_frame();
        for (column, line) in &status[row_index].dividers {
            if status_line.saturating_add(*line) < content_height {
                frame.render_widget(
                    Paragraph::new("│").style(theme.content_on_surface(
                        Role::SurfaceChrome,
                        interaction,
                        Some(Role::TextMuted),
                        theme.style(Role::TextMuted),
                    )),
                    Rect::new(
                        tracks.primary.x + column,
                        tracks.content_y + status_line + line,
                        1,
                        1,
                    ),
                );
            }
        }
        for (cell, terminal) in &status_glyphs {
            let state = terminal
                .agent()
                .map(crate::machine_agents::Row::display_state);
            let (glyph, role, style) = state.map_or(
                (
                    theme.glyphs.terminal_mark,
                    Role::TextSecondary,
                    theme.style(Role::TextSecondary),
                ),
                |state| {
                    (
                        sidebar_text::state_glyph(state, theme, working_frame),
                        Theme::agent_role(state),
                        theme.agent_style(state, working_frame),
                    )
                },
            );
            // A disconnected machine's Agents show their shapes as last seen, without color.
            let (role, style) = if disconnected {
                (Role::TextMuted, theme.style(Role::TextMuted))
            } else {
                (role, style)
            };
            let mut style =
                theme.content_on_surface(Role::SurfaceChrome, interaction, Some(role), style);
            if view.machines.sidebar_current_terminal(&terminal.target()) {
                style = style.add_modifier(Modifier::UNDERLINED);
            }
            frame.render_widget(Paragraph::new(glyph).style(style), *cell);
        }
        if painted.is_some()
            && let (Some(hits), Some(target)) = (hits.as_deref_mut(), row_target)
        {
            // A row gives only the name it cuts, in full; its glyphs name nothing. An Agent's gives
            // its card instead, from anywhere on the row.
            for (rect, text) in line_names {
                let content = TooltipContent::Describe { text };
                hits.record_part_tooltip(layer, rect, hit_band, &target, content);
            }
            if let SidebarRow::Agent { machine, agent } = row {
                let mark = agent_mark(view, agent.mark.as_ref());
                let end = agent_end(view, machine, agent);
                let card = agent_tokens::card(agent, mark.as_ref(), end, locale);
                hits.record_agent_card(layer, hit_band, row.target(), card);
            }
            hits.record_interaction(layer, hit_band, hit_band, target, row_spec);
        }
        y = hit_band.bottom();
    }

    if let Some(hits) = hits.as_deref_mut() {
        hits.record(
            layer,
            Rect::new(body.x, y, body.width, body.bottom().saturating_sub(y)),
            crate::tui_hit_map::HitTarget::MachineWorkspaceSurface(window),
        );
    }
    // A Project dropped below the last row moves to the end: the free rows under the list, which
    // only a window that reaches its last row has. A Workspace has no destination there.
    let footer = if window.end() >= window.total {
        Rect::new(area.x, y, area.width, area.bottom().saturating_sub(y))
    } else {
        Rect::new(area.x, area.bottom(), area.width, 0)
    };
    if insertion.is_none()
        && let Some(hits) = hits.as_deref_mut()
    {
        hits.record_sidebar_reorder_paint(crate::tui_hit_map::SidebarReorderPaint {
            viewport: frame.area(),
            layer,
            body,
            footer,
            window,
            source: source.clone(),
        });
    }
    render_scrollbar(
        frame,
        Rect::new(area.right(), area.y, trailing_padding.min(1), area.height),
        window,
        owns_keyboard,
        theme,
        layer,
        hits,
    );
}

/// The Workspace whose Agent row opens `window`, as an index into the measured entries.
fn sidebar_header(
    rows: &[SidebarRow<'_>],
    insertion: Option<usize>,
    window: crate::machine_picker::SidebarWindow,
) -> Option<usize> {
    let top = window.top;
    if insertion == Some(top) || top >= window.total {
        return None;
    }
    let row = top - usize::from(insertion.is_some_and(|slot| top > slot));
    if !rows.get(row)?.is_terminal() {
        return None;
    }
    let owner = rows[..row].iter().rposition(|row| !row.is_terminal())?;
    matches!(rows[owner], SidebarRow::Context { .. })
        .then(|| owner + usize::from(insertion.is_some_and(|slot| owner >= slot)))
}

/// The window the list paints, and the entry pinned above it: while the window opens inside a
/// Workspace's Agent rows, that Workspace's row stays at the top of the list, as the GUI's sticky
/// heading does, so the list always names whose Agents it shows. The header's lines, with the gap
/// before the first shown Agent, come out of the window, which is measured again in the lines left;
/// a list too low to keep more than half its lines for the window pins nothing.
fn sticky_window(
    rows: &[SidebarRow<'_>],
    heights: &[u16],
    gaps: &[u16],
    insertion: Option<usize>,
    cells: u16,
    window_in: impl Fn(u16) -> crate::machine_picker::SidebarWindow,
) -> (crate::machine_picker::SidebarWindow, Option<usize>) {
    let full = window_in(cells);
    let mut window = full;
    // A window measured under one Workspace's header can open on another's Agents, which measures
    // once more under that one's.
    for _ in 0..3 {
        let Some(header) = sidebar_header(rows, insertion, window) else {
            break;
        };
        let taken = heights[header].saturating_add(gaps[window.top - 1]);
        if taken.saturating_mul(2) >= cells {
            break;
        }
        let under = window_in(cells - taken);
        if sidebar_header(rows, insertion, under) == Some(header)
            && heights[header].saturating_add(gaps[under.top - 1]) == taken
        {
            return (under, Some(header));
        }
        window = under;
    }
    (full, None)
}

/// While the list overflows, the first trailing padding cell of each list line carries the
/// Client's scrollbar, the same one a pane shows: its thumb places the window among the list's
/// rows, and a press or drag there scrolls the list. A list that fits leaves the column to the row
/// surfaces and publishes no scrollbar target.
fn render_scrollbar(
    frame: &mut Frame<'_>,
    track: Rect,
    window: crate::machine_picker::SidebarWindow,
    owns_keyboard: bool,
    theme: &Theme,
    layer: HitLayer,
    hits: Option<&mut HitMapBuilder>,
) {
    let Some(range) = (|| {
        crate::terminal_scrollbar::ScrollbarRange::new(
            u32::try_from(window.total.saturating_sub(window.maximum)).ok()?,
            u32::try_from(window.maximum).ok()?,
            u32::try_from(window.top.min(window.maximum)).ok()?,
        )
    })() else {
        return;
    };
    if frame.area().intersection(track) != track || range.thumb(track).is_none() {
        return;
    }
    let _ = super::scrollbar::paint(
        frame,
        track,
        Role::SurfaceChrome,
        Some(range),
        owns_keyboard,
        theme,
    );
    if let Some(hits) = hits {
        hits.record(
            layer,
            track,
            crate::tui_hit_map::HitTarget::SidebarScrollbar {
                track,
                range,
                window,
            },
        );
    }
}
#[cfg(test)]
mod tests;
