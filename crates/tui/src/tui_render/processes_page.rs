//! Paints a Ports & Processes page in its Panel: its two categories and the filter on one row, then
//! the list, and below it what is worth saying about a machine, so that no row moves for it. The
//! parts of a port's row follow each other in columns; the figures of a process stand at the list's
//! end. A narrow Panel gives up the lightest of them first and never what a row is found by.

use super::controls::{
    ActionKind, ActionSpec, Availability, CheckedState, ControlSurface, CurrentState, FocusState,
    InteractionState, KeyHint, NavigationState, OperationState, PointerPresentation, QueryField,
    RowContentBand, RowFocusCue, RowTracks, action_rect, paint_row_interaction, render_action,
    render_key_hints, render_query_field,
};
use super::machine_marks::Mark;
use super::{ClientView, HitLayer, HitMapBuilder, Locale, Role, Theme};
use crate::machine_change::Facts;
use crate::machine_settings::{Action, State};
use crate::processes_page::values::{
    Act, Body, HintLabel, NoteKind, Other, Outcome, Process, Row, RowKey, Running, Service, Sort,
    Terminal,
};
use crate::processes_page::{Connect, Drawn, Page, hints};
use crate::terminal_scrollbar::ScrollbarRange;
use crate::terminal_text::{display_width, sanitize_terminal_text, truncate_display, wrap_text};
use crate::tui_hit_map::{
    DrawnContentTarget, HitTarget, InteractionSpec, InteractionTarget, PrimaryContract,
    ProcessesPageTarget, ProcessesPart, ProjectedPointer,
};
use crate::workbench_projection::ClientProcesses;
use orchbee_workbench_protocol::{
    PortHolderKind, ProcessesView, TerminalRuntimeMachineState, WorkbenchPanelId,
    WorkbenchPlacement, WorkbenchTabId, WorkbenchTerminalContextId,
};
use ratatui::{
    Frame,
    layout::Rect,
    style::Modifier,
    text::{Line, Text},
    widgets::Block,
};
use std::borrow::Cow;
use std::num::NonZeroU16;

/// The blank column before a row's marker and before the text above the list.
const MARGIN: u16 = 1;

/// The cursor's marker and the blank after it.
const MARKER: u16 = 2;

/// The blanks between two columns.
const GAP: u16 = 2;

/// A row keeps its ends within one glance of each other: a wider Panel leaves its right side blank.
const WIDEST: u16 = 120;

/// The fewest rows of a page that names its keys.
const KEYS_FROM: u16 = 10;

/// The cells of the longest port.
const PORT: u16 = 5;

/// A fold's glyph and the blank after it, which is also how far what it holds stands in.
const DISCLOSURE: u16 = 2;

/// The pages a frame painted so far, each with the cells it took.
#[derive(Default)]
pub(super) struct Painted(Vec<(Rect, Drawn)>);

impl Painted {
    /// Leaves out the pages that a box painted over them covers whole, which nobody sees.
    pub(super) fn cover(&mut self, over: Rect) {
        self.0.retain(|(area, _)| over.intersection(*area) != *area);
    }

    pub(super) fn into_drawn(self) -> Vec<Drawn> {
        self.0.into_iter().map(|(_, drawn)| drawn).collect()
    }
}

/// What a page is painted with.
pub(super) struct Shows<'a> {
    pub(super) page: &'a ClientProcesses,
    /// The category this window shows.
    pub(super) view: ProcessesView,
    /// This window's part of the page; none before it was first listed.
    pub(super) own: Option<&'a Page>,
    /// The row whose menu is open.
    pub(super) held: Option<&'a RowKey>,
    pub(super) tab: &'a WorkbenchTabId,
    pub(super) panel: &'a WorkbenchPanelId,
    /// The Area of Tabs that holds it, while this window draws that Area without the focus.
    pub(super) area: Option<&'a WorkbenchTerminalContextId>,
    /// Whether its Panel is the one its Area works in.
    pub(super) active: bool,
    /// Whether its Panel holds the keyboard.
    pub(super) focused: bool,
    /// Whether the next key reaches it.
    pub(super) input: bool,
    /// How the saved machines stand, once the machine manager said it.
    pub(super) machines: Option<&'a Facts>,
    pub(super) client: &'a ClientView,
    pub(super) locale: Locale,
}

impl Shows<'_> {
    fn target(&self, part: ProcessesPart) -> InteractionTarget {
        InteractionTarget::ProcessesPage(self.place(part))
    }

    fn place(&self, part: ProcessesPart) -> ProcessesPageTarget {
        ProcessesPageTarget {
            page: DrawnContentTarget {
                tab: self.tab.clone(),
                panel: self.panel.clone(),
                content: self.page.content_id().as_str().to_owned(),
            },
            area: self.area.cloned(),
            part,
        }
    }

    fn mark(&self, machine: &WorkbenchPlacement) -> Mark {
        Mark::of(self.client, machine)
    }

    /// The cells the mark of `machine` takes, its leading blank included.
    fn mark_cells(&self, machine: Option<&WorkbenchPlacement>) -> u16 {
        machine.map_or(0, |machine| {
            u16::try_from(self.mark(machine).width()).unwrap_or(u16::MAX)
        })
    }

    /// What the sidebar says of a Workspace on `machine`, which cannot be reached.
    fn away_word(&self, machine: &WorkbenchPlacement) -> &'static str {
        let blocked = machine
            .machine()
            .is_some_and(|machine| self.client.machines.machine_hub_elevated(machine));
        self.locale.machine_picker_text(if blocked {
            "hub-elevated"
        } else {
            "disconnected"
        })
    }

    /// The name of `machine` in a sentence; `None` for this computer.
    fn machine_name(&self, machine: &WorkbenchPlacement) -> Option<String> {
        machine
            .machine()
            .map(|_| sanitize_terminal_text(self.mark(machine).name()).into_owned())
    }
}

const PRESS: InteractionSpec = InteractionSpec::enabled(PrimaryContract::ActivateOnRelease);

/// Paints the page over `area`, whose last column is its scrollbar's.
pub(super) fn render(
    frame: &mut Frame<'_>,
    area: Rect,
    shows: &Shows<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
    painted: &mut Painted,
) {
    if !shows.active {
        frame.render_widget(Block::new().style(theme.style(Role::SurfaceInactive)), area);
    }
    let mut rest = Rect::new(area.x, area.y, area.width.saturating_sub(1), area.height);
    let text = Rect::new(rest.x, rest.y, rest.width.min(WIDEST), rest.height);
    let header = take(&mut rest, 1);
    if !header.is_empty() {
        header_row(frame, header.intersection(text), shows, theme, hits);
    }
    if area.height >= 8 {
        take(&mut rest, 1);
    }
    let keys = if area.height >= KEYS_FROM {
        take_last(&mut rest, 1)
    } else {
        Rect::ZERO
    };
    if area.height >= KEYS_FROM + 4 {
        take_last(&mut rest, 1);
    }
    let mut connect = None;
    if let Some(page) = shows.own {
        if shows.input {
            key_hints(frame, keys.intersection(text), page, shows.locale, theme);
        }
        let notices = notices(page, shows, text.width.saturating_sub(2 * MARGIN), theme);
        let lines: usize = notices.iter().map(|notice| notice.lines.len()).sum();
        let listed = page.listed();
        let place = if listed.rows.is_empty() && listed.statement.is_none() {
            // Nothing else is there to say.
            take(&mut rest, u16::try_from(lines).unwrap_or(u16::MAX))
        } else {
            // They never take more than half of what the list has.
            let height = u16::try_from(lines)
                .unwrap_or(u16::MAX)
                .min(rest.height / 2);
            let place = take_last(&mut rest, height);
            if height > 0 && rest.height > 2 {
                take_last(&mut rest, 1);
            }
            place
        };
        connect = paint_notices(
            frame,
            place.intersection(text),
            &notices,
            shows,
            theme,
            hits,
        );
        statement(frame, &mut rest, text.width, page, shows, theme);
        list(frame, &mut rest, area, shows, page, theme, hits);
    }
    // Recorded last: every part above keeps its cells.
    hits.record(
        HitLayer::Foreground,
        area,
        HitTarget::ProcessesPage(shows.place(ProcessesPart::Body)),
    );
    let drawn = Drawn {
        content: shows.page.content_id().clone(),
        list: rest,
        connect,
    };
    painted.0.push((area, drawn));
}

/// The keys worth naming now, on the page's last row. The row stays the page's own while the
/// keyboard is elsewhere, so the list keeps its size as the focus comes and goes.
fn key_hints(frame: &mut Frame<'_>, row: Rect, page: &Page, locale: Locale, theme: &Theme) {
    let labels = theme.glyphs.key_labels();
    let hints: Vec<_> = hints(page)
        .into_iter()
        .map(|hint| {
            (
                labels.label(&hint.binding),
                locale.processes_hint(hint.label),
            )
        })
        .collect();
    let hints: Vec<_> = hints
        .iter()
        .map(|(key, label)| KeyHint::new(key, label))
        .collect();
    let width = row.width.saturating_sub(2 * MARGIN);
    // As many of them as fit whole.
    let _painted = render_key_hints(
        frame,
        Rect::new(row.x + MARGIN, row.y, width, row.height),
        &hints,
        theme,
    );
}

/// Takes the last `height` rows of `area`.
fn take_last(area: &mut Rect, height: u16) -> Rect {
    let height = height.min(area.height);
    area.height -= height;
    Rect::new(area.x, area.bottom(), area.width, height)
}

/// Takes the first `height` rows of `area`.
fn take(area: &mut Rect, height: u16) -> Rect {
    let height = height.min(area.height);
    let taken = Rect::new(area.x, area.y, area.width, height);
    area.y += height;
    area.height -= height;
    taken
}

fn cells(text: &str) -> u16 {
    u16::try_from(display_width(text)).unwrap_or(u16::MAX)
}

/// The cells a part of `width` takes with the blanks beside it; none for one that is left out.
const fn with_gap(width: u16) -> u16 {
    if width == 0 { 0 } else { width + GAP }
}

fn pointer_presentation(pointer: ProjectedPointer) -> PointerPresentation {
    match pointer {
        ProjectedPointer::Rest => PointerPresentation::Rest,
        ProjectedPointer::Hovered => PointerPresentation::Hovered,
        ProjectedPointer::Pressed => PointerPresentation::Pressed,
    }
}

/// The two categories, then the filter at the row's end. A filter that is typed or stands keeps one
/// place; where the row has no room for both, it stands in for the categories.
fn header_row(
    frame: &mut Frame<'_>,
    row: Rect,
    shows: &Shows<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    /// The fewest cells a filter is typed in, and the most it takes.
    const FIELD: (u16, u16) = (16, 34);
    let names: u16 = [ProcessesView::Ports, ProcessesView::Processes]
        .into_iter()
        .map(|view| cells(shows.locale.processes_category(view)) + 2)
        .sum();
    let end = row.right().saturating_sub(MARGIN);
    let room = end.saturating_sub(row.x + names + GAP);
    let key = theme
        .glyphs
        .key_labels()
        .label(&crate::processes_page::filter_key());
    let label = shows.locale.processes_hint(HintLabel::Filter);
    let field = shows.own.and_then(|page| {
        if page.draft().is_none() && page.filter().is_empty() {
            let width = |prompt: &str| cells(&key) + 1 + cells(prompt);
            let prompt = shows
                .locale
                .processes_filter_prompts(shows.view)
                .into_iter()
                .find(|prompt| width(prompt) <= room)?;
            let rect = Rect::new(end - width(prompt), row.y, width(prompt), 1);
            return Some((rect, QueryField::Rest { key: &key, prompt }));
        }
        let rect = if room >= FIELD.0 {
            let width = room.min(FIELD.1);
            Rect::new(end - width, row.y, width, 1)
        } else {
            let width = row.width.saturating_sub(2 * MARGIN);
            Rect::new(row.x + MARGIN, row.y, width, 1)
        };
        let field = match page.draft().filter(|_| shows.input) {
            Some(draft) => QueryField::Editing {
                label,
                query: draft.text(),
                cursor: draft.cursor(),
                placeholder: None,
            },
            None => QueryField::Retained {
                label,
                query: page.filter(),
            },
        };
        Some((rect, field))
    });
    let covers = field
        .as_ref()
        .is_some_and(|(rect, _)| rect.x < row.x + names);
    if !covers {
        categories(frame, row, shows, theme, hits);
    }
    let Some((rect, field)) = field else {
        return;
    };
    let resting = matches!(field, QueryField::Rest { .. });
    if render_query_field(frame, rect, field, theme).is_none() {
        return;
    }
    let target = shows.target(ProcessesPart::Filter);
    let pointer = pointer_presentation(hits.projected_pointer(
        HitLayer::Foreground,
        rect,
        rect,
        &target,
        PRESS,
    ));
    // The caret already shows where a typed filter is; only a resting one answers the pointer.
    if resting && pointer != PointerPresentation::Rest {
        frame
            .buffer_mut()
            .set_style(rect, theme.style(Role::TextPrimary));
    }
    hits.record_interaction(HitLayer::Foreground, rect, rect, target, PRESS);
}

fn categories(
    frame: &mut Frame<'_>,
    row: Rect,
    shows: &Shows<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let mut x = row.x;
    for view in [ProcessesView::Ports, ProcessesView::Processes] {
        let name = shows.locale.processes_category(view);
        let rect = Rect::new(x, row.y, cells(name) + 2, 1);
        if rect.right() > row.right() {
            return;
        }
        x = rect.right();
        let current = view == shows.view;
        let target = shows.target(ProcessesPart::Category(view));
        let pointer = if current {
            PointerPresentation::Rest
        } else {
            pointer_presentation(hits.projected_pointer(
                HitLayer::Foreground,
                rect,
                rect,
                &target,
                PRESS,
            ))
        };
        let role = if current || pointer != PointerPresentation::Rest {
            Role::TextPrimary
        } else {
            Role::TextSecondary
        };
        let label = Rect::new(rect.x + 1, rect.y, rect.width - 2, 1);
        frame
            .buffer_mut()
            .set_string(label.x, label.y, name, theme.style(role));
        let state = InteractionState::new(
            FocusState::Unfocused,
            pointer,
            NavigationState::None,
            if current {
                CurrentState::Current
            } else {
                CurrentState::NotCurrent
            },
            CheckedState::Unchecked,
            Availability::Enabled,
            OperationState::Idle,
        );
        if paint_row_interaction(
            frame,
            rect,
            RowTracks::new(RowFocusCue::EnclosingFrame, label).with_primary_role(role),
            &[],
            ControlSurface::Canvas,
            state,
            theme,
        )
        .is_some()
        {
            hits.record_interaction(HitLayer::Foreground, rect, rect, target, PRESS);
        }
    }
}

/// `text` in `role`, wrapped to `width`.
fn wrapped(text: String, role: Role, width: u16, theme: &Theme) -> Vec<Line<'static>> {
    let style = theme.style(role);
    wrap_text(&Text::styled(text, style), width)
        .lines
        .into_iter()
        .map(|line| line.style(style))
        .collect()
}

/// What an empty list says, in the rows' place.
fn statement(
    frame: &mut Frame<'_>,
    area: &mut Rect,
    width: u16,
    page: &Page,
    shows: &Shows<'_>,
    theme: &Theme,
) {
    let Some(statement) = page.listed().statement else {
        return;
    };
    let width = width.saturating_sub(2 * MARGIN);
    let filter = sanitize_terminal_text(page.filter().trim());
    let (says, more) = shows.locale.processes_statement(statement, &filter);
    let mut lines = wrapped(says.into_owned(), Role::TextSecondary, width, theme);
    if let Some(more) = more {
        lines.extend(wrapped(more.to_owned(), Role::TextMuted, width, theme));
    }
    let place = take(area, u16::try_from(lines.len()).unwrap_or(u16::MAX));
    for (y, line) in (place.y..place.bottom()).zip(&lines) {
        frame
            .buffer_mut()
            .set_line(place.x + MARGIN, y, line, width);
    }
    if !page.listed().rows.is_empty() && area.height > 2 {
        take(area, 1);
    }
}

/// What is worth saying about one machine.
struct Notice {
    lines: Vec<Line<'static>>,
    button: Option<Button>,
}

/// What connects a machine again, as its button in Settings › Machines does.
struct Button {
    connect: Connect,
    label: &'static str,
    /// Its machine is not being connected already.
    enabled: bool,
}

impl Button {
    fn spec<'a>(&self, shortcut: Option<&'a str>, pointer: PointerPresentation) -> ActionSpec<'a> {
        let state = InteractionState::new(
            FocusState::Unfocused,
            pointer,
            NavigationState::None,
            CurrentState::NotCurrent,
            CheckedState::Unchecked,
            if self.enabled {
                Availability::Enabled
            } else {
                Availability::Disabled
            },
            OperationState::Idle,
        );
        let spec = ActionSpec::new(
            self.label,
            ActionKind::Secondary,
            ControlSurface::Canvas,
            state,
        );
        match shortcut {
            Some(shortcut) => spec.with_shortcut(shortcut),
            None => spec,
        }
    }
}

/// The key that connects a machine, as a button names it.
fn connect_key(theme: &Theme) -> String {
    let key = crate::processes_page::connect_key();
    theme.glyphs.key_labels().label(&key)
}

/// The notices of `page`, each wrapped to `width` beside its button.
fn notices(page: &Page, shows: &Shows<'_>, width: u16, theme: &Theme) -> Vec<Notice> {
    let locale = shows.locale;
    let key = connect_key(theme);
    page.listed()
        .notes
        .iter()
        .map(|note| {
            let name = shows.machine_name(&note.machine);
            let (reason, button) = match note.kind {
                NoteKind::Unreachable { reason, .. } => away(shows, &note.machine, reason),
                _ => (None, None),
            };
            let beside = button.as_ref().map_or(0, |button| {
                let spec = button.spec(Some(&key), PointerPresentation::Rest);
                let row = Rect::new(0, 0, width, 1);
                action_rect(row, row, spec, theme).map_or(0, |rect| rect.width + GAP)
            });
            let width = width.saturating_sub(beside);
            let says = locale.processes_note(note.kind, name.as_deref());
            let mut lines = wrapped(says, Role::TextSecondary, width, theme);
            if let Some(reason) = reason {
                lines.extend(wrapped(reason, Role::TextMuted, width, theme));
            }
            Notice { lines, button }
        })
        .collect()
}

/// Why `machine` cannot be reached and what connects it again: what its page in Settings › Machines
/// says and offers, else what its terminals show for `state`.
fn away(
    shows: &Shows<'_>,
    machine: &WorkbenchPlacement,
    state: TerminalRuntimeMachineState,
) -> (Option<String>, Option<Button>) {
    let locale = shows.locale;
    let saved = machine.machine().and_then(|id| {
        let mut machines = shows.machines?.machines.iter();
        Some((id, machines.find(|saved| saved.id == id.as_str())?))
    });
    let Some((id, saved)) = saved else {
        return (locale.machine_away_reason(state), None);
    };
    let here = shows.client.machines.manage().here();
    let connecting = saved.state == State::Connecting;
    let action = if connecting {
        Some(Action::Connect)
    } else {
        // This computer's own update is not the page's to start.
        saved
            .reconnecting_action(here.release)
            .filter(|action| *action != Action::UpdateThisComputer)
    };
    let button = action.map(|action| Button {
        connect: Connect {
            machine: id.clone(),
            action,
        },
        label: locale.machine_action(match action {
            Action::Install | Action::Update => action,
            _ => Action::Connect,
        }),
        enabled: !connecting,
    });
    // One a person disconnected has no more to say than that.
    let reason = (!matches!(saved.state, State::Online | State::Disabled))
        .then(|| locale.machine_status(saved, here));
    (reason, button)
}

/// Paints `notices` into `area`, as far as they fit, and returns what the first button to press
/// connects, which the page's key does as well.
fn paint_notices(
    frame: &mut Frame<'_>,
    area: Rect,
    notices: &[Notice],
    shows: &Shows<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Connect> {
    let key = connect_key(theme);
    let mut first = None;
    let width = area.width.saturating_sub(2 * MARGIN);
    let lines = notices
        .iter()
        .flat_map(|notice| notice.lines.iter().enumerate().map(move |at| (notice, at)));
    for (y, (notice, (at, line))) in (area.y..area.bottom()).zip(lines) {
        let row = Rect::new(area.x + MARGIN, y, width, 1);
        frame.buffer_mut().set_line(row.x, y, line, width);
        let Some(button) = notice.button.as_ref().filter(|_| at == 0) else {
            continue;
        };
        let offered = button.enabled && first.is_none();
        let shortcut = (offered && shows.input).then_some(key.as_str());
        paint_button(frame, row, button, shortcut, shows, theme, hits);
        if offered {
            first = Some(button.connect.clone());
        }
    }
    first
}

/// Paints `button` at the end of `row`.
fn paint_button(
    frame: &mut Frame<'_>,
    row: Rect,
    button: &Button,
    shortcut: Option<&str>,
    shows: &Shows<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let rest = button.spec(shortcut, PointerPresentation::Rest);
    let Some(size) = action_rect(frame.area(), row, rest, theme) else {
        return;
    };
    let rect = Rect::new(row.right() - size.width, row.y, size.width, 1);
    let target = shows.target(ProcessesPart::Connect(button.connect.clone()));
    let pointer = if button.enabled {
        pointer_presentation(hits.projected_pointer(
            HitLayer::Foreground,
            rect,
            rect,
            &target,
            PRESS,
        ))
    } else {
        PointerPresentation::Rest
    };
    if render_action(frame, rect, button.spec(shortcut, pointer), theme).is_some() && button.enabled
    {
        hits.record_interaction(HitLayer::Foreground, rect, rect, target, PRESS);
    }
}

/// Paints the rows from the page's offset into `area`, under the columns' heads where the category
/// has them, and the scrollbar beside them. `area` is left with the rows alone.
fn list(
    frame: &mut Frame<'_>,
    area: &mut Rect,
    panel: Rect,
    shows: &Shows<'_>,
    page: &Page,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let rows = &page.listed().rows;
    let list = List {
        shows,
        page,
        columns: Columns::of(page, area.width.min(WIDEST), shows, theme),
        theme,
    };
    if page.view() == ProcessesView::Processes && !rows.is_empty() && area.height > 1 {
        list.heads(frame, take(area, 1), hits);
    }
    let height = usize::from(area.height);
    // The offset is the last frame's: a list that got shorter, or a Panel that got taller, shows
    // its end instead of blank rows.
    let offset = page.offset().min(rows.len().saturating_sub(height));
    let shown = &rows[offset..rows.len().min(offset + height)];
    let mut y = area.y;
    for lines in shown.chunk_by(|one, two| one.key.owner() == two.key.owner()) {
        let height = u16::try_from(lines.len()).unwrap_or(u16::MAX);
        list.row(frame, Rect::new(area.x, y, area.width, height), lines, hits);
        y += height;
    }
    let track = Rect::new(panel.right() - 1, area.y, 1, area.height);
    let range = u32::try_from(rows.len().saturating_sub(height))
        .ok()
        .and_then(|maximum| {
            ScrollbarRange::new(u32::from(area.height), maximum, u32::try_from(offset).ok()?)
        });
    if !track.is_empty() {
        super::scrollbar::paint(
            frame,
            track,
            Role::SurfaceCanvas,
            range,
            shows.focused,
            theme,
        );
    }
}

/// A part of a row: its first cell and its width; no width leaves it out.
#[derive(Clone, Copy, Debug, Default)]
struct Column {
    x: u16,
    width: u16,
}

impl Column {
    /// From `x` up to `end`.
    const fn between(x: u16, end: u16) -> Self {
        Self {
            x,
            width: end.saturating_sub(x),
        }
    }

    const fn right(self) -> u16 {
        self.x + self.width
    }
}

/// The cells the parts of one row about a port need after the port.
#[derive(Clone, Copy, Debug, Default)]
struct PortParts {
    program: u16,
    terminal: u16,
    command: u16,
    last: u16,
}

/// Where the parts of a row about a port stand.
#[derive(Clone, Copy, Debug, Default)]
struct PortColumns {
    program: Column,
    /// The terminal it runs in, or why it holds the port.
    terminal: Column,
    /// What was typed there. A row that does not say it leaves these cells to the terminal.
    command: Column,
    /// How long it runs, or its process.
    last: Column,
}

impl PortColumns {
    /// Gives each part of `rows` the cells its widest one needs, one right after the other, so
    /// that what belongs to a port reads as one line. With less room between `start` and `end` the
    /// command goes first, then the last part, and the terminal is cut before the program is.
    fn fit(rows: impl Iterator<Item = PortParts> + Clone, start: u16, end: u16) -> Self {
        /// The most a program takes, and a terminal beside a command.
        const PROGRAM: u16 = 24;
        const BESIDE: u16 = 36;
        /// What is left of a command, and of a terminal before the last part, still says something.
        const COMMAND: u16 = 12;
        const TERMINAL: u16 = 10;
        const TITLE: u16 = 6;
        let widest =
            |of: fn(&PortParts) -> u16| rows.clone().map(|row| of(&row)).max().unwrap_or(0);
        let program = Column {
            x: start,
            width: widest(|row| row.program)
                .min(PROGRAM)
                .min(end.saturating_sub(start)),
        };
        let start = program.right() + GAP;
        let mut last = widest(|row| row.last);
        let alone = widest(|row| if row.command == 0 { row.terminal } else { 0 });
        let beside = widest(|row| if row.command == 0 { 0 } else { row.terminal });
        let command = widest(|row| row.command);
        let mut room = end.saturating_sub(start);
        if room < with_gap(alone.max(beside).min(TERMINAL)) + last {
            last = 0;
        }
        room = room.saturating_sub(with_gap(last));
        let beside_command = beside.min(BESIDE);
        let command = command.min(room.saturating_sub(beside_command + GAP));
        let command = if command < widest(|row| row.command).min(COMMAND) {
            0
        } else {
            command
        };
        let (terminal, middle) = if command == 0 {
            let whole = alone.max(beside);
            // The first letters of a title name nothing.
            let terminal = Some(whole.min(room))
                .filter(|width| *width >= whole.min(TITLE))
                .unwrap_or(0);
            (terminal, terminal)
        } else {
            let both = beside_command + GAP + command;
            (beside_command, both.max(alone.min(room)))
        };
        Self {
            program,
            terminal: Column {
                x: start,
                width: terminal,
            },
            command: Column {
                x: start + with_gap(terminal),
                width: middle.saturating_sub(with_gap(terminal)),
            },
            last: Column {
                x: start + with_gap(middle),
                width: last,
            },
        }
    }

    /// The cells of a terminal beside no command.
    const fn alone(&self) -> Column {
        let end = self.command.right();
        if self.command.width == 0 {
            self.terminal
        } else {
            Column::between(self.terminal.x, end)
        }
    }
}

/// Where each part of a row stands, from the row's first cell.
#[derive(Clone, Copy, Debug, Default)]
struct Columns {
    /// Where a row begins after the cursor's marker: with its port, or its terminal.
    start: u16,
    /// Where the last column ends.
    end: u16,
    services: PortColumns,
    others: PortColumns,
    processor: Column,
    memory: Column,
    running: Column,
}

impl Columns {
    fn of(page: &Page, width: u16, shows: &Shows<'_>, theme: &Theme) -> Self {
        let columns = Self {
            start: MARGIN + MARKER,
            end: width.saturating_sub(MARGIN),
            ..Self::default()
        };
        match shows.view {
            ProcessesView::Ports => columns.ports(page.listed().measured(), shows),
            ProcessesView::Processes => columns.figures(page, shows, theme),
        }
    }

    fn ports(self, rows: &[Row], shows: &Shows<'_>) -> Self {
        let start = self.start + PORT + GAP;
        let services = rows.iter().filter_map(|row| match &row.body {
            Body::Service(service) => Some(PortParts {
                program: cells(&service.program) + shows.mark_cells(service.mark.as_ref()),
                terminal: cells(&sanitize_terminal_text(&service.title)),
                command: cells(&service.typed),
                last: service
                    .running
                    .map_or(0, |running| cells(&shows.locale.running_time(running))),
            }),
            _ => None,
        });
        let others = rows.iter().filter_map(|row| match &row.body {
            Body::Other(other) => {
                let said = cells(holder_says(other, shows.locale));
                let (terminal, command) =
                    other.terminal.as_ref().map_or((said, 0), |(_, title)| {
                        (cells(&sanitize_terminal_text(title)), said)
                    });
                Some(PortParts {
                    program: cells(program_name(other, shows.locale))
                        + shows.mark_cells(other.mark.as_ref()),
                    terminal,
                    command,
                    last: other.pid.map_or(0, |pid| cells(&identifier(pid))),
                })
            }
            _ => None,
        });
        Self {
            services: PortColumns::fit(services, start, self.end),
            others: PortColumns::fit(others, start, self.end),
            ..self
        }
    }

    /// The figures of the processes stand at the list's end, the lightest given up first where the
    /// names would have too little room. The one the list is ordered by stays.
    fn figures(self, page: &Page, shows: &Shows<'_>, theme: &Theme) -> Self {
        /// What the names keep.
        const NAMES: u16 = 24;
        let rows = &page.listed().rows;
        let widest = |sort: Sort| {
            rows.iter()
                .filter_map(|row| Figures::of(&row.body))
                .map(|figures| cells(&figures.text(sort, shows.locale)))
                .chain([cells(&head(sort, page, shows.locale, theme))])
                .max()
                .unwrap_or(0)
        };
        let order = page.sort();
        let mut widths =
            [Sort::Running, Sort::Processor, Sort::Memory].map(|sort| (sort, widest(sort)));
        let room = self.end.saturating_sub(self.start + NAMES);
        for at in 0..widths.len() {
            let total: u16 = widths
                .iter()
                .filter(|(_, width)| *width > 0)
                .map(|(_, width)| width + GAP)
                .sum();
            if total > room && widths[at].0 != order {
                widths[at].1 = 0;
            }
        }
        let [(_, running), (_, processor), (_, memory)] = widths;
        let mut end = self.end;
        let mut place = |width: u16| {
            let column = Column {
                x: end.saturating_sub(width),
                width,
            };
            if width > 0 {
                end = column.x.saturating_sub(GAP);
            }
            column
        };
        let running = place(running);
        let memory = place(memory);
        let processor = place(processor);
        Self {
            running,
            memory,
            processor,
            ..self
        }
    }

    /// Where the names of the processes end.
    fn names_end(&self) -> u16 {
        [self.processor, self.memory, self.running]
            .into_iter()
            .filter(|column| column.width > 0)
            .map(|column| column.x.saturating_sub(GAP))
            .min()
            .unwrap_or(self.end)
    }
}

/// What a terminal or a process uses, as its columns say it.
#[derive(Clone, Copy)]
struct Figures {
    processor: Option<u32>,
    memory: u64,
    running: Option<Running>,
}

impl Figures {
    const fn of(body: &Body) -> Option<Self> {
        match body {
            Body::Terminal(terminal) => Some(Self {
                processor: terminal.processor,
                memory: terminal.memory,
                running: terminal.running,
            }),
            Body::Process(process) => Some(Self {
                processor: process.processor,
                memory: process.memory,
                running: process.running,
            }),
            _ => None,
        }
    }

    fn text(self, sort: Sort, locale: Locale) -> Cow<'static, str> {
        match sort {
            Sort::Name => "".into(),
            Sort::Processor => share(self.processor).into(),
            Sort::Memory => crate::machine_capacity::held(self.memory).into(),
            Sort::Running => self
                .running
                .map_or("".into(), |running| locale.running_time(running)),
        }
    }
}

/// The head of the column `sort` orders by, with the way it goes on the one that does.
fn head(sort: Sort, page: &Page, locale: Locale, theme: &Theme) -> Cow<'static, str> {
    let name = locale.processes_column(sort);
    if sort != page.sort() {
        return name.into();
    }
    let glyphs = &theme.glyphs;
    let way = if page.descends() {
        glyphs.descending
    } else {
        glyphs.ascending
    };
    format!("{name} {way}").into()
}

/// A share of one processor core, given in tenths of a percent; a dash before it is known.
fn share(tenths: Option<u32>) -> String {
    match tenths {
        None => "–".to_owned(),
        Some(0) => "0%".to_owned(),
        Some(tenths) if tenths < 100 => format!("{}.{}%", tenths / 10, tenths % 10),
        Some(tenths) => format!("{}%", (tenths + 5) / 10),
    }
}

fn program_name(other: &Other, locale: Locale) -> &str {
    other
        .program
        .as_deref()
        .unwrap_or_else(|| locale.unknown_program())
}

/// What a row says of a program after its name: what it runs outside the terminals, or why it holds
/// the port.
fn holder_says(other: &Other, locale: Locale) -> &str {
    if other.kind == PortHolderKind::Outside {
        &other.typed
    } else {
        locale.port_holder_kind(other.kind)
    }
}

fn identifier(pid: u32) -> String {
    format!("PID {pid}")
}

/// One line while its cells are written, with the ink each part keeps under the pointer and the
/// cursor.
struct Cells<'a, 'f> {
    frame: &'a mut Frame<'f>,
    row: Rect,
    /// The surface the line will lie on, which a machine's color has to stand out from.
    surface: Option<Role>,
    /// Where the parts end, short of what stands at the line's end.
    end: u16,
    bands: Vec<RowContentBand>,
    /// The first part, which the row is found by.
    primary: Option<(Rect, Role)>,
    theme: &'a Theme,
}

impl Cells<'_, '_> {
    /// Writes `text` within `column` and returns the cell after it.
    fn write(&mut self, column: Column, text: &str, role: Role) -> u16 {
        let width = column.width.min(self.end.saturating_sub(column.x));
        let shown = truncate_display(text, usize::from(width), self.theme.glyphs.ellipsis);
        let rect = Rect::new(self.row.x + column.x, self.row.y, cells(&shown), 1);
        if rect.width == 0 || self.row.intersection(rect) != rect {
            return column.x;
        }
        self.frame
            .buffer_mut()
            .set_string(rect.x, rect.y, shown, self.theme.style(role));
        if self.primary.is_none() {
            self.primary = Some((rect, role));
        } else {
            self.bands.push(RowContentBand::semantic(rect, role));
        }
        column.x + rect.width
    }

    /// Writes `text` whole at the column's end, or not at all.
    fn write_right(&mut self, column: Column, text: &str, role: Role) {
        let width = cells(text);
        if width <= column.width && column.right() <= self.end {
            let x = column.right() - width;
            self.write(Column { x, width }, text, role);
        }
    }

    /// Writes a machine's mark within `column`, its leading blank included, and returns the cell
    /// after it.
    fn mark(&mut self, column: Column, mark: &Mark, base: Role) -> u16 {
        let width = column.width.min(self.end.saturating_sub(column.x));
        let line = Line::from(mark.spans(
            usize::from(width),
            self.theme.style(base),
            self.surface,
            self.theme,
        ));
        let taken = u16::try_from(line.width()).unwrap_or(u16::MAX);
        let rect = Rect::new(self.row.x + column.x, self.row.y, taken, 1);
        if taken == 0 || self.row.intersection(rect) != rect {
            return column.x;
        }
        self.frame
            .buffer_mut()
            .set_line(rect.x, rect.y, &line, rect.width);
        self.bands.push(RowContentBand::explicit(rect));
        column.x + taken
    }

    /// Writes `name` and `mark` within `column`, the name cut before the mark is, and returns the
    /// cell after them.
    fn marked(&mut self, column: Column, name: &str, mark: Option<&Mark>, role: Role) -> u16 {
        let width = column.width.min(self.end.saturating_sub(column.x));
        let Some(mark) = mark else {
            return self.write(column, name, role);
        };
        let (named, _) = mark.split(display_width(name), usize::from(width));
        let x = self.write(
            Column {
                x: column.x,
                width: u16::try_from(named).unwrap_or(u16::MAX),
            },
            name,
            role,
        );
        let base = if role == Role::TextMuted {
            role
        } else {
            Role::TextSecondary
        };
        self.mark(Column::between(x, column.x + width), mark, base)
    }
}

/// The list of one frame.
struct List<'a> {
    shows: &'a Shows<'a>,
    page: &'a Page,
    columns: Columns,
    theme: &'a Theme,
}

impl List<'_> {
    /// The columns' names; a press on one orders the list by it, and on the one it is ordered by
    /// turns the order round. That one stands out.
    fn heads(&self, frame: &mut Frame<'_>, row: Rect, hits: &mut HitMapBuilder) {
        let names = Column::between(self.columns.start, self.columns.names_end());
        let heads = [
            (Sort::Name, names),
            (Sort::Processor, self.columns.processor),
            (Sort::Memory, self.columns.memory),
            (Sort::Running, self.columns.running),
        ];
        for (sort, column) in heads {
            let current = sort == self.page.sort();
            let name = self.head(sort);
            let width = cells(&name);
            if width > column.width {
                continue;
            }
            let x = if sort == Sort::Name {
                column.x
            } else {
                column.right() - width
            };
            let rect = Rect::new(row.x + x, row.y, width, 1);
            let target = self.shows.target(ProcessesPart::Sort(sort));
            let pointer = hits.projected_pointer(HitLayer::Foreground, rect, rect, &target, PRESS);
            let hovered = pointer != ProjectedPointer::Rest;
            let mut style = self.theme.style(if current || hovered {
                Role::TextPrimary
            } else {
                Role::TextMuted
            });
            if current {
                style = style.add_modifier(Modifier::BOLD);
            }
            frame.buffer_mut().set_string(rect.x, rect.y, &name, style);
            hits.record_interaction(HitLayer::Foreground, rect, rect, target, PRESS);
        }
    }

    fn head(&self, sort: Sort) -> Cow<'static, str> {
        head(sort, self.page, self.shows.locale, self.theme)
    }

    /// Paints one row with the lines below it, which all belong to its press.
    fn row(&self, frame: &mut Frame<'_>, rect: Rect, lines: &[Row], hits: &mut HitMapBuilder) {
        let Some(key) = lines.first().map(|line| line.key.owner()) else {
            return;
        };
        let target = self.shows.target(ProcessesPart::Row(key.clone()));
        let presses = self.page.row(key).is_some_and(Row::presses);
        let pointer = if presses {
            pointer_presentation(hits.projected_pointer(
                HitLayer::Foreground,
                rect,
                rect,
                &target,
                PRESS,
            ))
        } else {
            PointerPresentation::Rest
        };
        // The row an open menu is about stays marked as the pointer marked it.
        let held = self.shows.held == Some(key) && pointer == PointerPresentation::Rest;
        let pointer = if held {
            PointerPresentation::Hovered
        } else {
            pointer
        };
        // While the filter is typed, the keyboard is there.
        let cursor =
            self.shows.focused && self.page.draft().is_none() && self.page.cursor() == Some(key);
        let surface = match (cursor, pointer) {
            (_, PointerPresentation::Pressed) => Some(Role::SurfacePressed),
            (true, _) => Some(Role::SurfaceSelection),
            (false, PointerPresentation::Hovered) => Some(Role::SurfaceHover),
            (false, PointerPresentation::Rest) => None,
        };
        for (line, y) in lines.iter().zip(rect.y..) {
            let row = Rect::new(rect.x, y, rect.width, 1);
            let mut written = Cells {
                frame,
                row,
                surface,
                end: self.columns.end,
                bands: Vec::new(),
                primary: None,
                theme: self.theme,
            };
            self.write(&mut written, line);
            let Cells { bands, primary, .. } = written;
            let Some((primary, role)) = primary.filter(|_| key.selectable()) else {
                continue;
            };
            let state = InteractionState::new(
                FocusState::Unfocused,
                pointer,
                match (cursor, line.key == *key) {
                    (false, _) => NavigationState::None,
                    (true, true) => NavigationState::Provisional,
                    // The surface goes on below the row; its marker stands beside the row alone.
                    (true, false) => NavigationState::Open,
                },
                CurrentState::NotCurrent,
                CheckedState::Unchecked,
                if line.stale {
                    Availability::Disabled
                } else {
                    Availability::Enabled
                },
                OperationState::Idle,
            );
            paint_row_interaction(
                frame,
                row,
                RowTracks::new(RowFocusCue::EnclosingFrame, primary)
                    .with_primary_role(role)
                    .with_provisional(Rect::new(row.x + MARGIN, y, MARKER, 1)),
                &bands,
                ControlSurface::Canvas,
                state,
                self.theme,
            );
        }
        if presses {
            hits.record_interaction(HitLayer::Foreground, rect, rect, target, PRESS);
        } else if key.selectable() {
            // A press only puts the cursor on a row that has nothing to do, or whose machine
            // cannot be reached.
            let place = self.shows.place(ProcessesPart::Row(key.clone()));
            hits.record(HitLayer::Foreground, rect, HitTarget::ProcessesPage(place));
        }
    }

    fn write(&self, line: &mut Cells<'_, '_>, row: &Row) {
        let locale = self.shows.locale;
        let columns = &self.columns;
        let whole = Column::between(MARGIN, columns.end);
        match &row.body {
            Body::Gap => {}
            Body::Workspace { name, mark, away } => {
                let machine = mark.as_ref();
                let word = machine
                    .filter(|_| *away)
                    .map_or("", |machine| self.shows.away_word(machine));
                let name = sanitize_terminal_text(name);
                let mark = machine.map(|machine| self.shows.mark(machine));
                let names = Column {
                    width: whole.width.saturating_sub(with_gap(cells(word))),
                    ..whole
                };
                let x = line.marked(names, &name, mark.as_ref(), Role::TextMuted);
                line.write(
                    Column::between(x + GAP, columns.end),
                    word,
                    Role::StatusWarning,
                );
            }
            Body::Forwards => {
                line.write(whole, locale.forwarded_ports(), Role::TextMuted);
            }
            Body::Others { open } => {
                self.disclosure(line, *open);
                let x = columns.start + DISCLOSURE;
                line.write(
                    Column::between(x, columns.end),
                    locale.other_programs(),
                    Role::TextSecondary,
                );
            }
            Body::NoOthers => {
                line.write(
                    Column::between(columns.start + DISCLOSURE, columns.end),
                    locale.no_other_programs(),
                    Role::TextSecondary,
                );
            }
            Body::Service(service) => self.service(line, row, service),
            Body::Forward {
                machine,
                port,
                local,
            } => {
                let x = line.write(self.port(), &port.to_string(), Role::TextPrimary);
                let mark = self.shows.mark(machine);
                // The mark brings a blank of its own, which stands in the gap before it.
                let start = columns.start + PORT + GAP - 1;
                let x = line.mark(
                    Column::between(start.max(x), columns.end),
                    &mark,
                    Role::TextSecondary,
                );
                self.forwarded(line, x + GAP, *port, *local);
            }
            Body::Other(other) => self.other(line, other),
            Body::Terminal(terminal) => self.terminal(line, row, terminal),
            Body::Process(process) => self.process(line, row, process),
            Body::Forwarded { port, local } => {
                self.forwarded(line, columns.services.program.x, *port, *local);
            }
            Body::Outcome { outcome, machine } => {
                let x = match self.page.view() {
                    ProcessesView::Ports => columns.start + PORT + GAP,
                    ProcessesView::Processes => columns.start + 2 * DISCLOSURE,
                };
                let role = match outcome {
                    Outcome::StillRunning => Role::StatusWarning,
                    Outcome::Failed(..) => Role::StatusError,
                };
                let x = line.write(
                    Column::between(x, columns.end),
                    self.theme.glyphs.status_bullet,
                    role,
                );
                let column = Column::between(x + 1, columns.end);
                let machine = self.shows.machine_name(machine);
                let whole = locale.processes_outcome(*outcome, machine.as_deref());
                let text = locale
                    .processes_outcome_short(*outcome)
                    .filter(|_| cells(&whole) > column.width)
                    .map_or(whole, Cow::Borrowed);
                line.write(column, &text, Role::TextPrimary);
            }
        }
    }

    const fn port(&self) -> Column {
        Column {
            x: self.columns.start,
            width: PORT,
        }
    }

    fn disclosure(&self, line: &mut Cells<'_, '_>, open: bool) {
        let glyphs = &self.theme.glyphs;
        let glyph = if open {
            glyphs.disclosure_open
        } else {
            glyphs.disclosure_closed
        };
        let column = Column {
            x: self.columns.start,
            width: 1,
        };
        line.write(column, glyph, Role::TextSecondary);
    }

    /// Where this computer reaches `port`, from `x` on: with why at another number, else without
    /// it, else the address alone, as far as there is room.
    fn forwarded(&self, line: &mut Cells<'_, '_>, x: u16, port: NonZeroU16, local: NonZeroU16) {
        let locale = self.shows.locale;
        let column = Column::between(x, self.columns.end);
        let text = [
            locale.forwarded_to(port, local),
            locale.forwarded_to(local, local),
        ]
        .into_iter()
        .find(|text| cells(text) <= column.width)
        .unwrap_or_else(|| format!("localhost:{local}"));
        line.write(column, &text, Role::TextSecondary);
    }

    /// What a row says while `act` ends it, from `x` on or as far before it as that takes. The
    /// other parts of the line end before it.
    fn ending(&self, line: &mut Cells<'_, '_>, act: Option<Act>, x: u16) -> Option<(Column, Act)> {
        let act = act?;
        let width = cells(self.shows.locale.processes_ending(act));
        let x = x.min(self.columns.end.saturating_sub(width));
        line.end = x.saturating_sub(GAP);
        Some((Column { x, width }, act))
    }

    fn write_ending(&self, line: &mut Cells<'_, '_>, ending: Option<(Column, Act)>) {
        if let Some((column, act)) = ending {
            line.end = self.columns.end;
            let text = self.shows.locale.processes_ending(act);
            line.write(column, text, Role::StatusPending);
        }
    }

    fn service(&self, line: &mut Cells<'_, '_>, row: &Row, service: &Service) {
        let columns = &self.columns.services;
        let ending = self.ending(line, row.ending, columns.last.x);
        line.write(self.port(), &service.port.to_string(), Role::TextPrimary);
        let mark = service
            .mark
            .as_ref()
            .map(|machine| self.shows.mark(machine));
        line.marked(
            columns.program,
            &service.program,
            mark.as_ref(),
            Role::TextPrimary,
        );
        let title = sanitize_terminal_text(&service.title);
        if service.typed.is_empty() {
            line.write(columns.alone(), &title, Role::TextSecondary);
        } else {
            line.write(columns.terminal, &title, Role::TextSecondary);
            line.write(columns.command, &service.typed, Role::TextSecondary);
        }
        if ending.is_none()
            && let Some(running) = service.running
        {
            let running = self.shows.locale.running_time(running);
            line.write_right(columns.last, &running, Role::TextSecondary);
        }
        self.write_ending(line, ending);
    }

    fn other(&self, line: &mut Cells<'_, '_>, other: &Other) {
        let columns = &self.columns.others;
        line.write(self.port(), &other.port.to_string(), Role::TextPrimary);
        let mark = other.mark.as_ref().map(|machine| self.shows.mark(machine));
        let program = program_name(other, self.shows.locale);
        line.marked(columns.program, program, mark.as_ref(), Role::TextPrimary);
        let said = holder_says(other, self.shows.locale);
        if let Some((_, title)) = &other.terminal {
            let title = sanitize_terminal_text(title);
            line.write(columns.terminal, &title, Role::TextSecondary);
            line.write(columns.command, said, Role::TextSecondary);
        } else {
            line.write(columns.alone(), said, Role::TextSecondary);
        }
        if let Some(pid) = other.pid {
            line.write(columns.last, &identifier(pid), Role::TextSecondary);
        }
    }

    fn figures(&self, line: &mut Cells<'_, '_>, body: &Body) {
        let Some(figures) = Figures::of(body) else {
            return;
        };
        for (sort, column) in [
            (Sort::Processor, self.columns.processor),
            (Sort::Memory, self.columns.memory),
            (Sort::Running, self.columns.running),
        ] {
            // The figure the list is ordered by leads.
            let role = if sort == self.page.sort() {
                Role::TextPrimary
            } else {
                Role::TextSecondary
            };
            line.write_right(column, &figures.text(sort, self.shows.locale), role);
        }
    }

    /// A terminal: its name, then the Agent's product before the Workspace while there is room, the
    /// Workspace with its machine, and what its shell runs in what is left. A long name gives way
    /// before the Workspace's does, and has the line to itself where that would leave too little.
    fn terminal(&self, line: &mut Cells<'_, '_>, row: &Row, terminal: &Terminal) {
        /// What is left of a name, and the start of a command, that still say something.
        const NAME: u16 = 10;
        const LEAST: u16 = 6;
        let dot = self.theme.glyphs.middle_dot;
        let names = Column::between(self.columns.start + DISCLOSURE, self.columns.names_end());
        let name = sanitize_terminal_text(&terminal.name);
        let workspace = sanitize_terminal_text(&terminal.workspace);
        let marked = self.shows.mark_cells(terminal.mark.as_ref());
        let agent = terminal.agent.as_ref().filter(|agent| **agent != name);
        let place = agent
            .map(|agent| format!("{} {dot} {workspace}", sanitize_terminal_text(agent)))
            .filter(|place| cells(&name) + GAP + cells(place) + marked <= names.width)
            .unwrap_or_else(|| workspace.into_owned());
        let kept = with_gap(cells(&place) + marked).min(names.width / 2);
        let both = names.width - kept >= NAME.min(cells(&name));
        let named = Column {
            width: names.width - if both { kept } else { 0 },
            ..names
        };
        let x = line.write(named, &name, Role::TextPrimary) + GAP;
        self.disclosure(line, terminal.open);
        self.figures(line, &row.body);
        if !both {
            return;
        }
        let mark = terminal
            .mark
            .as_ref()
            .map(|machine| self.shows.mark(machine));
        let x = line.marked(
            Column::between(x, names.right()),
            &place,
            mark.as_ref(),
            Role::TextSecondary,
        );
        let runs = Column::between(x, names.right());
        if !terminal.runs.is_empty() && runs.width >= 3 + LEAST.min(cells(&terminal.runs)) {
            let runs_there = format!(" {dot} {}", terminal.runs);
            line.write(runs, &runs_there, Role::TextSecondary);
        }
    }

    /// A process one step in from its terminal's name: the program, the ports it listens on, and
    /// what was typed after it.
    fn process(&self, line: &mut Cells<'_, '_>, row: &Row, process: &Process) {
        /// The start of a command still says something.
        const LEAST: u16 = 4;
        let ending = self.ending(line, row.ending, u16::MAX);
        let end = self.columns.names_end();
        let mut x = self.columns.start + 2 * DISCLOSURE;
        x = line.write(Column::between(x, end), &process.program, Role::TextPrimary) + GAP;
        let ports: Vec<String> = process
            .ports
            .iter()
            .map(|port| format!(":{port}"))
            .collect();
        for part in [ports.join(" "), process.typed.clone()] {
            if !part.is_empty() && x + LEAST.min(cells(&part)) <= end {
                x = line.write(Column::between(x, end), &part, Role::TextSecondary) + GAP;
            }
        }
        self.figures(line, &row.body);
        self.write_ending(line, ending);
    }
}
