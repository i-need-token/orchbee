//! Framed panes title themselves on the frame or divider line above them, so a title never takes a
//! terminal row. Titles paint after the focus outline, keeping a neighbor's title in its own color.
use super::{
    ClientTabView, Frame, HitMapBuilder, Locale, Rect, Role, ShellText, Theme, WorkbenchClientView,
    controls::ControlSurface, presentation_selector::PresentationSelector,
};

use crate::{
    terminal_text::{display_width, line_display_width, truncate_display},
    tui_hit_map::TooltipText,
    tui_layout::LeafArea,
};
use ratatui::{
    style::Modifier,
    text::{Line, Span},
};

pub(super) struct PaneTitle<'a> {
    pub(super) tab: ClientTabView<'a>,
    /// The pane owns input, so its title carries focus emphasis and its Agent's glyph is solid.
    pub(super) focused: bool,
    /// A maximized pane says so in its title.
    pub(super) zoomed: bool,
    pub(super) working_frame: usize,
    pub(super) text: ShellText<'a>,
    pub(super) locale: Locale,
    /// The machine the Panel's main terminal runs on, where that differs from its Tab's.
    pub(super) mark: Option<super::machine_marks::Mark>,
}

/// Where a Panel names its main terminal's machine on `surface`: its `@` and name.
pub(super) struct MainMark<'a> {
    pub(super) cells: Rect,
    pub(super) surface: Role,
    pub(super) panel: &'a crate::workbench_projection::ClientPanel,
}

impl MainMark<'_> {
    /// A press on the mark opens the Panel's Change machine list, which moves its main terminal,
    /// and the secondary button its Pane menu, whichever terminal the Panel shows.
    pub(super) fn record(
        self,
        frame: &mut Frame<'_>,
        native: &WorkbenchClientView<'_>,
        locale: Locale,
        theme: &Theme,
        hits: &mut HitMapBuilder,
    ) {
        use crate::tui_hit_map::{
            DrawnPresentationTarget, HitLayer, InteractionSpec, InteractionTarget, PanelMenuKind,
            PrimaryContract, TooltipContent,
        };
        let Self {
            cells,
            surface,
            panel,
        } = self;
        if !native.machine_marks() {
            return;
        }
        let Some(pane) = native.pane_ref_for_panel(panel.panel_id()) else {
            return;
        };
        let interaction = InteractionTarget::PanelMenu(
            DrawnPresentationTarget::Attached {
                pane,
                presentation: panel.presentation_id().clone(),
            },
            PanelMenuKind::Machine,
        );
        let spec = InteractionSpec::enabled(PrimaryContract::Specialized);
        let pointer =
            hits.projected_pointer(HitLayer::Foreground, cells, cells, &interaction, spec);
        super::machine_marks::paint_pointer(frame, cells, surface, pointer, theme);
        hits.record_interaction_tooltip(
            HitLayer::Foreground,
            cells,
            &interaction,
            TooltipContent::Action {
                label: crate::action_menu::MenuAction::ChangeMachine
                    .title(locale)
                    .to_owned(),
                key: None,
            },
        );
        hits.record_interaction(HitLayer::Foreground, cells, cells, interaction, spec);
    }
}

/// A title needs its rule corner and one rule cell on each side.
const MINIMUM_LEAF_WIDTH: u16 = 4;
/// Narrower names drop the zoom badge before truncating further.
const MINIMUM_NAME_WIDTH: usize = 4;

pub(super) fn paint(
    frame: &mut Frame<'_>,
    leaf: &LeafArea,
    title: &PaneTitle<'_>,
    native: &WorkbenchClientView<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let (text, locale) = (title.text, title.locale);
    let area = leaf.leaf;
    if area.y == 0 || area.width < MINIMUM_LEAF_WIDTH {
        return;
    }
    let line = Rect::new(area.x + 1, area.y - 1, area.width - 2, 1);
    let panel = title.tab.panel(leaf.panel_index);
    let selector = panel.and_then(|panel| PresentationSelector::new(line, panel, native));
    let flat = |role: Role| theme.style(role).remove_modifier(Modifier::BOLD);
    let name_style = if title.focused {
        theme.style(Role::AccentFocus).add_modifier(Modifier::BOLD)
    } else {
        flat(Role::TextSecondary)
    };
    // A shown child terminal names itself on its drawer, so the title stays the main terminal's;
    // what this Client reads of a Panel's terminal, its report and its end, is the shown one's.
    let main_shown = panel.is_some_and(|panel| !native.shows_child(panel.panel_id()));
    let ended = panel
        .filter(|_| main_shown)
        .and_then(|panel| native.terminal_end(panel.panel_id()));
    let name = match (ended, panel) {
        (Some(end), _) => locale.terminal_end(end),
        (None, Some(panel)) => name(
            panel,
            native,
            &title.tab,
            locale,
            main_shown.then_some(theme.glyphs.middle_dot),
            selector.is_some(),
        ),
        (None, None) => format!("{} {}", text.panel_title, leaf.panel_index + 1),
    };
    let name_style = if ended.is_some() {
        flat(Role::StatusWarning)
    } else {
        name_style
    };
    let (state, unread) = match (ended, panel) {
        (None, Some(panel)) => (
            super::panel_reports::agent_state(native.panel_report(panel)).filter(|_| main_shown),
            native.panel_unseen_count(panel.panel_id()) > 0,
        ),
        _ => (None, false),
    };
    let glyph = state.map(|state| {
        (
            super::sidebar_text::state_glyph(state, theme, title.working_frame),
            theme
                .agent_style(state, title.working_frame)
                .remove_modifier(Modifier::BOLD),
        )
    });
    let unread = unread.then(|| format!(" {}", theme.glyphs.status_bullet));
    let fixed = 2
        + glyph.map_or(0, |(glyph, _)| display_width(glyph) + 1)
        + unread.as_deref().map_or(0, display_width);
    let mut badge =
        (title.zoomed && selector.is_none()).then(|| format!(" {} ", locale.zoomed_panes()));
    let width = usize::from(line.width);
    let right = |badge: &Option<String>| {
        selector.as_ref().map_or_else(
            || badge.as_deref().map_or(0, display_width),
            |selector| usize::from(selector.area.width),
        )
    };
    if width.saturating_sub(fixed + right(&badge)) < MINIMUM_NAME_WIDTH {
        badge = None;
    }
    let room = width.saturating_sub(fixed + right(&badge));
    let mut spans = vec![Span::styled(" ", name_style)];
    // Where the state glyph and unread dot land, the only cells that name them.
    let cells = |offset: usize, text: &str| {
        let x = line.x.saturating_add(u16::try_from(offset).ok()?);
        let width = u16::try_from(display_width(text)).ok()?;
        Some(Rect::new(x, line.y, width, 1)).filter(|rect| line.intersection(*rect) == *rect)
    };
    let glyph_cells = glyph.and_then(|(glyph, _)| cells(1, glyph));
    if let Some((glyph, style)) = glyph {
        spans.push(Span::styled(glyph, style));
        spans.push(Span::styled(" ", name_style));
    }
    // The machine mark follows the name and gives way first.
    let mark = title.mark.as_ref().filter(|_| ended.is_none());
    let (room, mark_cells) = mark.map_or((room, 0), |mark| mark.split(display_width(&name), room));
    let shown = truncate_display(&name, room, theme.glyphs.ellipsis);
    let mark_spans = mark.map_or_else(Vec::new, |mark| {
        mark.spans(mark_cells, name_style, None, theme)
    });
    let mark_cut =
        mark.is_some_and(|mark| !mark_spans.iter().any(|span| span.content == mark.name()));
    let cut = (shown != name || mark_cut).then(|| TooltipText {
        text: format!(
            "{name}{}",
            mark.map(super::machine_marks::Mark::text)
                .unwrap_or_default()
        ),
        middle: false,
    });
    let dot_cells = unread.as_ref().and_then(|_| {
        let lead: usize = spans.iter().map(|span| display_width(&span.content)).sum();
        let marked: usize = mark_spans
            .iter()
            .map(|span| display_width(&span.content))
            .sum();
        cells(
            lead + display_width(&shown) + marked + 1,
            theme.glyphs.status_bullet,
        )
    });
    let mark_x = spans
        .iter()
        .map(|span| display_width(&span.content))
        .sum::<usize>()
        + display_width(&shown);
    let mark_cells = u16::try_from(mark_x).ok().and_then(|offset| {
        super::machine_marks::clickable(line.x.saturating_add(offset), line.y, &mark_spans)
            .map(|cells| cells.intersection(line))
            .filter(|cells| !cells.is_empty())
    });
    spans.push(Span::styled(shown, name_style));
    spans.extend(mark_spans);
    if let Some(unread) = unread {
        spans.push(Span::styled(unread, flat(Role::StatusUnread)));
    }
    spans.push(Span::styled(" ", name_style));
    let left = Line::from(spans);
    frame
        .buffer_mut()
        .set_line(line.x, line.y, &left, line.width);
    // The state glyph names its state and the unread dot unread activity, each from its own
    // cells; the rest of the title gives only a cut name, in full. Neither records a target, so a
    // press there still reaches the divider beneath.
    if let Some(pane) = panel.and_then(|panel| native.pane_ref_for_panel(panel.panel_id())) {
        let width = u16::try_from(line_display_width(&left))
            .unwrap_or(u16::MAX)
            .min(line.width);
        let text = Rect::new(line.x, line.y, width, 1);
        let legends = [
            glyph_cells.map(|rect| {
                (
                    rect,
                    super::tooltip::legend(state, false, title.working_frame, locale, theme),
                )
            }),
            dot_cells.map(|rect| {
                (
                    rect,
                    super::tooltip::legend(None, true, title.working_frame, locale, theme),
                )
            }),
        ];
        // The glyphs record first, so they win within their own cells.
        for (rect, legend) in legends.into_iter().flatten() {
            if text.intersection(rect) == rect
                && let Some(content) = super::tooltip::describe(None, legend)
            {
                hits.record_pane_title_tooltip(rect, pane.clone(), content);
            }
        }
        if let Some(content) = super::tooltip::describe(cut, Vec::new()) {
            hits.record_pane_title_tooltip(text, pane, content);
        }
    }
    if let (Some(cells), Some(panel)) = (mark_cells, panel) {
        MainMark {
            cells,
            surface: ControlSurface::Canvas.role(),
            panel,
        }
        .record(frame, native, locale, theme, hits);
    }
    if let Some(selector) = &selector {
        selector.paint(frame, ControlSurface::Canvas, locale, theme, hits);
    } else if let Some(badge) = badge {
        let badge_width = u16::try_from(display_width(&badge)).unwrap_or(u16::MAX);
        frame.buffer_mut().set_stringn(
            line.right().saturating_sub(badge_width),
            line.y,
            &badge,
            usize::from(badge_width),
            flat(Role::TextSecondary),
        );
    }
}

/// A Panel names its main terminal by the Tab rule, whichever terminal it shows, and adds the
/// main terminal's report tokens after a `separator` while it shows it. Without room for the
/// selector, the selector's count still follows that name.
fn name(
    panel: &crate::workbench_projection::ClientPanel,
    native: &WorkbenchClientView<'_>,
    tab: &ClientTabView<'_>,
    locale: Locale,
    separator: Option<&str>,
    selector: bool,
) -> String {
    let label = native.panel_label(tab, panel, locale);
    let name = match separator {
        Some(separator) => {
            super::panel_reports::title(&label, native.panel_report(panel), separator)
        }
        None => crate::terminal_text::sanitize_terminal_text(&label).into_owned(),
    };

    match super::presentation_selector::count(panel, native).filter(|_| !selector) {
        Some(count) => format!("{name} {count}"),
        None => name,
    }
}
