//! A Panel's child terminal drawer. While a Panel shows one of its child terminals, the drawer's
//! frame rises over the main terminal, open where it meets the pane's bottom, and the child
//! terminal paints inside it as any shown terminal does. A pane attaches one terminal at a time, so
//! the main terminal's first rows above the frame show it as this Client last drew it, on the
//! inactive surface; blank columns on the same surface keep the frame's sides off the pane's
//! boundary. The frame names the child on its top edge and ends with a control that collapses the
//! drawer, as a press on the main terminal's rows or the blank columns does; a drag on the rest of
//! the top edge moves the drawer up or down.

use orchbee_terminal_protocol::TerminalTextFrame;
use orchbee_workbench_protocol::MetadataState;
use ratatui::{
    style::Modifier,
    text::{Line, Span},
    widgets::{Block, Borders, Clear},
};

use super::{
    Frame, HitLayer, HitMapBuilder, InteractionSpec, InteractionTarget, Locale, PrimaryContract,
    Rect, Role, Theme,
    controls::{
        Availability, ControlSurface, IconActionGlyph, IconActionSpec, frame_close_rect,
        render_frame_icon_action,
    },
    machine_marks::Mark,
    sidebar_text,
    tabs::pointer_presentation,
    terminal_cells, tooltip,
};
use crate::child_drawer::Drawer;
use crate::localization::TooltipLabel;
use crate::terminal_text::{display_width, truncate_display};
use crate::tui_hit_map::{DrawnPresentationTarget, ProjectedPointer, TooltipContent, TooltipText};
use crate::tui_layout::DrawnDrawerEdge;
use crate::workbench_state::PaneRef;

/// Everything of a drawer but the child terminal inside it.
pub(super) struct DrawerChrome<'a> {
    pub(super) drawer: Drawer,
    /// The drawer's top edge, which a drag moves.
    pub(super) edge: Option<DrawnDrawerEdge>,
    /// The main terminal as this Client last drew it.
    pub(super) main: Option<&'a TerminalTextFrame>,
    /// What collapsing the drawer selects, the Panel's main terminal, while a member choice can
    /// start.
    pub(super) collapse: Option<DrawnPresentationTarget>,
    pub(super) title: DrawerTitle,
    pub(super) locale: Locale,
}

/// What the drawer's top edge says of its child terminal.
pub(super) struct DrawerTitle {
    /// The child terminal's name, or how it ended once it did.
    pub(super) name: String,
    pub(super) ended: bool,
    /// The state of the Agent the child terminal runs.
    pub(super) state: Option<MetadataState>,
    /// The machine the child terminal runs on, where that differs from its main terminal's.
    pub(super) mark: Option<Mark>,
    /// The pane whose title tooltips the drawer's title shares.
    pub(super) pane: Option<PaneRef>,
    pub(super) working_frame: usize,
}

/// Paints the drawer but the child terminal inside it, and records the presses that collapse it and
/// the drag that moves its top edge.
pub(super) fn paint(
    frame: &mut Frame<'_>,
    chrome: &DrawerChrome<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let drawer = chrome.drawer;
    let [left, right] = drawer.margins();
    let behind = [drawer.gap, left, right];
    for area in behind {
        frame.render_widget(Clear, area);
        frame.render_widget(Block::new().style(theme.style(Role::SurfaceInactive)), area);
    }
    if let Some(main) = chrome.main {
        paint_main_rows(frame, drawer.gap, main, theme);
    }
    frame.render_widget(
        Block::new()
            .borders(Borders::TOP | Borders::LEFT | Borders::RIGHT)
            .border_type(theme.corners)
            .border_style(theme.style(Role::FrameUnfocused))
            .style(theme.style(Role::SurfaceCanvas)),
        drawer.frame,
    );
    let edge = Rect::new(drawer.frame.x, drawer.frame.y, drawer.frame.width, 1);
    let close = paint_collapse(
        frame,
        edge,
        chrome.collapse.as_ref(),
        chrome.locale,
        theme,
        hits,
    );
    paint_title(
        frame,
        &chrome.title,
        edge,
        close,
        chrome.locale,
        theme,
        hits,
    );
    // The collapse control keeps its cells, and the rest of the top edge moves the drawer while
    // that control is available.
    if let Some(edge) = chrome.edge.as_ref().filter(|_| chrome.collapse.is_some()) {
        hits.record_child_drawer_edge(edge.clone());
    }
    if let Some(target) = &chrome.collapse {
        let spec = InteractionSpec::enabled(PrimaryContract::ActivateOnRelease);
        for area in behind {
            hits.record_interaction(
                HitLayer::Foreground,
                area,
                area,
                InteractionTarget::Presentation(target.clone()),
                spec,
            );
        }
    }
}

/// The main terminal's first rows in `gap`, short of the scrollbar column. Where the program left
/// the terminal's own background, the inactive surface takes its place, so the rows read as a
/// layer under the drawer; colors the program chose stay.
fn paint_main_rows(frame: &mut Frame<'_>, gap: Rect, main: &TerminalTextFrame, theme: &Theme) {
    let rows = Rect::new(gap.x, gap.y, gap.width.saturating_sub(1), gap.height);
    terminal_cells::render(frame, rows, main, false, theme);
    let (_, background) = theme
        .with_host_terminal_colors(main.foreground, main.background)
        .terminal_defaults();
    let inactive = theme.color(Role::SurfaceInactive);
    let rows = frame.area().intersection(rows);
    for y in rows.y..rows.bottom() {
        for x in rows.x..rows.right() {
            let cell = &mut frame.buffer_mut()[(x, y)];
            if cell.bg == background {
                cell.set_bg(inactive);
            }
        }
    }
}

/// The collapse control as `─ [x] ─╮` at the end of the drawer's top `edge`, unavailable while
/// no member choice can start; `None` where the edge has no room for it.
fn paint_collapse(
    frame: &mut Frame<'_>,
    edge: Rect,
    target: Option<&DrawnPresentationTarget>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let rect = frame_close_rect(frame.area(), edge)?;
    let Some(target) = target else {
        return render_frame_icon_action(
            frame,
            rect,
            IconActionSpec::new(
                IconActionGlyph::Close,
                ControlSurface::Canvas,
                Availability::Disabled,
                pointer_presentation(ProjectedPointer::Rest),
            ),
            theme,
        );
    };
    let interaction = InteractionTarget::Presentation(target.clone());
    let spec = InteractionSpec::enabled(PrimaryContract::ActivateOnRelease);
    let pointer = pointer_presentation(hits.projected_pointer(
        HitLayer::Foreground,
        rect,
        rect,
        &interaction,
        spec,
    ));
    let painted = render_frame_icon_action(
        frame,
        rect,
        IconActionSpec::new(
            IconActionGlyph::Close,
            ControlSurface::Canvas,
            Availability::Enabled,
            pointer,
        ),
        theme,
    )?;
    hits.record_interaction_tooltip(
        HitLayer::Foreground,
        painted,
        &interaction,
        TooltipContent::Action {
            label: locale
                .tooltip_label(TooltipLabel::CollapseChildTerminal)
                .to_owned(),
            key: None,
        },
    );
    hits.record_interaction(HitLayer::Foreground, painted, painted, interaction, spec);
    Some(painted)
}

/// The child terminal's name on the drawer's top `edge`, after its corner and before the collapse
/// control: its Agent's state glyph, its name, and its machine's mark, as a pane title says them.
fn paint_title(
    frame: &mut Frame<'_>,
    title: &DrawerTitle,
    edge: Rect,
    close: Option<Rect>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    // The corner and a rule cell, then the title, as a pane title starts; a rule cell stays before
    // the control's own blank.
    let end = close.map_or(edge.right().saturating_sub(1), |close| {
        close.x.saturating_sub(2)
    });
    let line = Rect::new(edge.x + 2, edge.y, end.saturating_sub(edge.x + 2), 1);
    if line.width < 3 {
        return;
    }
    let flat = |role: Role| theme.style(role).remove_modifier(Modifier::BOLD);
    let name_style = flat(if title.ended {
        Role::StatusWarning
    } else {
        Role::TextSecondary
    });
    let state = title.state.filter(|_| !title.ended);
    let glyph = state.map(|state| {
        (
            sidebar_text::state_glyph(state, theme, title.working_frame),
            theme
                .agent_style(state, title.working_frame)
                .remove_modifier(Modifier::BOLD),
        )
    });
    let fixed = 2 + glyph.map_or(0, |(glyph, _)| display_width(glyph) + 1);
    let room = usize::from(line.width).saturating_sub(fixed);
    let mark = title.mark.as_ref().filter(|_| !title.ended);
    let (room, mark_cells) = mark.map_or((room, 0), |mark| {
        mark.split(display_width(&title.name), room)
    });
    let shown = truncate_display(&title.name, room, theme.glyphs.ellipsis);
    let mark_spans = mark.map_or_else(Vec::new, |mark| {
        mark.spans(mark_cells, name_style, None, theme)
    });
    let mut spans = vec![Span::styled(" ", name_style)];
    let glyph_cells = glyph.map(|(glyph, _)| {
        Rect::new(
            line.x + 1,
            line.y,
            u16::try_from(display_width(glyph)).unwrap_or(0),
            1,
        )
    });
    if let Some((glyph, style)) = glyph {
        spans.push(Span::styled(glyph, style));
        spans.push(Span::styled(" ", name_style));
    }
    let mark_cut =
        mark.is_some_and(|mark| !mark_spans.iter().any(|span| span.content == mark.name()));
    let cut = (shown != title.name || mark_cut).then(|| TooltipText {
        text: format!("{}{}", title.name, mark.map(Mark::text).unwrap_or_default()),
        middle: false,
    });
    spans.push(Span::styled(shown, name_style));
    spans.extend(mark_spans);
    spans.push(Span::styled(" ", name_style));
    let painted = frame
        .buffer_mut()
        .set_line(line.x, line.y, &Line::from(spans), line.width)
        .0;
    // The state glyph names its state from its own cells, and the rest of the title gives a cut
    // name in full, as a pane title does.
    let Some(pane) = &title.pane else {
        return;
    };
    let text = Rect::new(line.x, line.y, painted.saturating_sub(line.x), 1);
    if let Some(rect) = glyph_cells.filter(|rect| text.intersection(*rect) == *rect)
        && let Some(content) = tooltip::describe(
            None,
            tooltip::legend(state, false, title.working_frame, locale, theme),
        )
    {
        hits.record_pane_title_tooltip(rect, pane.clone(), content);
    }
    if let Some(content) = tooltip::describe(cut, Vec::new()) {
        hits.record_pane_title_tooltip(text, pane.clone(), content);
    }
}
