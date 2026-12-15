//! Framed panes title themselves on the frame or divider line above them, so a title never takes a
//! terminal row. Titles paint after the focus outline, keeping a neighbor's title in its own color.
//! Where drops land, a drag of a title's name, or of its cells beside the name or tabs that no
//! divider takes, moves the whole Panel.
use super::{
    ClientTabView, Frame, HitMapBuilder, Locale, Rect, Role, ShellText, Theme, WorkbenchClientView,
    controls::ControlSurface, presentation_selector::PresentationSelector,
};

use crate::{
    terminal_text::{display_width, line_display_width, truncate_display},
    tui_hit_map::{DrawnPanelTitle, TooltipContent},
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
    pub(super) client_view: &'a crate::client_view::ClientView,
}

/// What a title line holds for drags: the tabs painted for its Panel's contents, and the cells
/// beside its name or tabs that drag the whole Panel unless a divider takes them, which the caller
/// records once the dividers are.
#[derive(Default)]
pub(super) struct TitleCells {
    pub(super) tabs: Vec<(usize, Rect)>,
    pub(super) free: Option<(Rect, DrawnPanelTitle)>,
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
) -> TitleCells {
    let (text, locale) = (title.text, title.locale);
    let area = leaf.leaf;
    if area.y == 0 || area.width < MINIMUM_LEAF_WIDTH {
        return TitleCells::default();
    }
    let line = Rect::new(area.x + 1, area.y - 1, area.width - 2, 1);
    let panel = title.tab.panel(leaf.panel_index);
    let selector = panel.and_then(|panel| PresentationSelector::new(line, panel, native));
    let grip = panel
        .filter(|_| native.content_drags())
        .map(|panel| DrawnPanelTitle {
            tab: title.tab.tab_id().clone(),
            panel: panel.panel_id().clone(),
        });
    // The cells from `start` up to the selector or badge that ends the line.
    let free = |start: u16, right: usize| {
        let end = line
            .right()
            .saturating_sub(u16::try_from(right).unwrap_or(u16::MAX));
        grip.clone()
            .filter(|_| end > start)
            .map(|grip| (Rect::new(start, line.y, end - start, 1), grip))
    };
    let flat = |role: Role| theme.style(role).remove_modifier(Modifier::BOLD);
    // A Panel holding several contents names each on its tabs instead of naming itself.
    if let Some(tabs) = panel.and_then(|panel| {
        super::content_tabs_of(
            &title.tab,
            panel,
            (title.focused, true),
            native,
            title.client_view,
            locale,
        )
    }) {
        let badge =
            (title.zoomed && selector.is_none()).then(|| format!(" {} ", locale.zoomed_panes()));
        let right = selector.as_ref().map_or_else(
            || badge.as_deref().map_or(0, display_width),
            |selector| usize::from(selector.area.width),
        );
        let room = u16::try_from(usize::from(line.width).saturating_sub(right + 1)).unwrap_or(0);
        let painted = super::content_tabs::paint(
            frame,
            Rect::new(line.x, line.y, room, 1),
            &tabs,
            theme,
            hits,
        );
        paint_end(frame, line, selector.as_ref(), badge, locale, theme, hits);
        return TitleCells {
            free: free(line.x.saturating_add(painted.width), right),
            tabs: painted.tabs,
        };
    }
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
    let state = match (ended, panel) {
        (None, Some(panel)) => {
            super::panel_reports::agent_state(native.panel_report(panel)).filter(|_| main_shown)
        }
        _ => None,
    };
    let glyph = state.map(|state| {
        (
            super::sidebar_text::state_glyph(state, theme, title.working_frame),
            theme
                .agent_style(state, title.working_frame)
                .remove_modifier(Modifier::BOLD),
        )
    });
    let fixed = 2 + glyph.map_or(0, |(glyph, _)| display_width(glyph) + 1);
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
    let cut = (shown != name || mark_cut).then(|| TooltipContent::Describe {
        text: format!(
            "{name}{}",
            mark.map(super::machine_marks::Mark::text)
                .unwrap_or_default()
        ),
    });
    spans.push(Span::styled(shown, name_style));
    spans.extend(mark_spans);
    spans.push(Span::styled(" ", name_style));
    let left = Line::from(spans);
    frame
        .buffer_mut()
        .set_line(line.x, line.y, &left, line.width);
    let width = u16::try_from(line_display_width(&left))
        .unwrap_or(u16::MAX)
        .min(line.width);
    // The name drags its Panel ahead of the divider it sits on.
    if let Some(grip) = &grip {
        hits.record_panel_title(Rect::new(line.x, line.y, width, 1), grip.clone());
    }
    // The title gives only a cut name, in full; its state glyph names nothing. The tooltip records
    // no target of its own.
    if let Some(content) = cut
        && let Some(pane) = panel.and_then(|panel| native.pane_ref_for_panel(panel.panel_id()))
    {
        hits.record_pane_title_tooltip(Rect::new(line.x, line.y, width, 1), pane, content);
    }
    let right = right(&badge);
    paint_end(frame, line, selector.as_ref(), badge, locale, theme, hits);
    TitleCells {
        tabs: Vec::new(),
        free: free(line.x.saturating_add(width), right),
    }
}

/// The title line's end: the member selector, else the zoom badge.
fn paint_end(
    frame: &mut Frame<'_>,
    line: Rect,
    selector: Option<&PresentationSelector>,
    badge: Option<String>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    if let Some(selector) = selector {
        selector.paint(frame, ControlSurface::Canvas, locale, theme, hits);
    } else if let Some(badge) = badge {
        let badge_width = u16::try_from(display_width(&badge)).unwrap_or(u16::MAX);
        frame.buffer_mut().set_stringn(
            line.right().saturating_sub(badge_width),
            line.y,
            &badge,
            usize::from(badge_width),
            theme
                .style(Role::TextSecondary)
                .remove_modifier(Modifier::BOLD),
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
