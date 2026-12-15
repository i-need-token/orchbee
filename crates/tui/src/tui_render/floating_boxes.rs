//! The Areas of Tabs of the current Workspace that this window shows at Full but does not focus:
//! the boxes of floating windows over the layout, and the layout beneath the box it focuses. Each
//! shows the cells it drew the last time it held the focus, its panes' terminals as their
//! read-only views read them, or, where those cells no longer fit, a card naming the Tab it shows.
//! A press anywhere on one focuses it. The focused box's own chrome, its strip row and the frame a
//! bare pane lacks, is painted here too; its Tabs and Panels draw live.

use ratatui::{
    Frame,
    layout::Rect,
    text::Line,
    widgets::{Block, Borders, Clear},
};

use crate::area_snapshot::AreaSnapshot;
use crate::localization::Locale;
use crate::read_only_view::ReadOnlyTarget;
use crate::terminal_live_view::LiveView;
use crate::terminal_text::{sanitize_terminal_text, truncate_display};
use crate::tui_hit_map::{
    FloatingAreaControl, HitLayer, HitMapBuilder, InteractionSpec, InteractionTarget,
    PrimaryContract,
};
use crate::tui_theme::{Role, Theme};
use crate::workbench_state::AreaSummary;
use orchbee_terminal_protocol::TerminalTextFrame;

/// An Area of Tabs this window does not focus, where it stands: the layout's strip and Panel, or
/// a floating window's box.
pub(super) struct Frozen<'a> {
    pub(super) summary: &'a AreaSummary,
    pub(super) snapshot: Option<&'a AreaSnapshot>,
    pub(super) place: FrozenPlace,
}

#[derive(Clone, Copy)]
pub(super) enum FrozenPlace {
    Layout { strip: Rect, panel: Rect },
    Box(Rect),
}

impl FrozenPlace {
    fn rects(self) -> Vec<Rect> {
        match self {
            Self::Layout { strip, panel } => vec![strip, panel],
            Self::Box(area) => vec![area],
        }
    }
}

/// Paints `frozen` over what lies beneath it, and makes a press on it focus it. A box hides the
/// presses on what it covers. Over its last cells, each pane that showed a terminal shows it as
/// `view` reads it; the terminals of those panes return, in their order, for their views to follow.
pub(super) fn paint_frozen<'v>(
    frame: &mut Frame<'_>,
    frozen: &Frozen<'_>,
    view: &dyn Fn(&ReadOnlyTarget) -> Option<&'v TerminalTextFrame>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Vec<ReadOnlyTarget> {
    let rects = frozen.place.rects();
    if let FrozenPlace::Box(area) = frozen.place {
        hits.occlude(area);
    }
    for rect in &rects {
        super::clear_crossing_wide_cells(frame, *rect);
        frame.render_widget(Clear, *rect);
    }
    let painted = frozen
        .snapshot
        .filter(|snapshot| snapshot.paint(frame.buffer_mut(), &rects));
    let mut panes = Vec::new();
    match painted {
        Some(snapshot) => {
            for (pane, target) in snapshot.panes(&rects) {
                if let Some(terminal) = view(target) {
                    paint_view(frame, pane, terminal, locale, theme);
                }
                panes.push(target.clone());
            }
        }
        None => paint_card(frame, frozen.summary, frozen.place, theme),
    }
    let target = InteractionTarget::FloatingArea(FloatingAreaControl::Restore(
        frozen.summary.terminal_context_id.clone(),
    ));
    for rect in rects {
        hits.record_interaction(
            HitLayer::Foreground,
            rect,
            rect,
            target.clone(),
            InteractionSpec::enabled(PrimaryContract::ActivateOnRelease),
        );
    }
    panes
}

/// Paints a pane's terminal as its read-only view last read it: cropped to the pane as a live
/// pane crops a larger terminal, or padded with blank cells, never stretched, and with no cursor.
fn paint_view(
    frame: &mut Frame<'_>,
    pane: Rect,
    terminal: &TerminalTextFrame,
    locale: Locale,
    theme: &Theme,
) {
    super::clear_crossing_wide_cells(frame, pane);
    frame.render_widget(Clear, pane);
    let view = LiveView::new(terminal, pane.width, pane.height);
    super::viewport::render_live(frame, pane, terminal, view, false, None, locale, theme);
}

/// The card that stands for an Area of Tabs whose last cells no longer fit where it stands: its
/// strip names the Tab it shows, over an empty Panel, framed in a box.
fn paint_card(frame: &mut Frame<'_>, summary: &AreaSummary, place: FrozenPlace, theme: &Theme) {
    let (strip, panel) = match place {
        FrozenPlace::Layout { strip, panel } => (strip, panel),
        FrozenPlace::Box(area) => {
            let (strip, body) = box_rows(area);
            frame.render_widget(frame_block(theme, Role::FrameUnfocused), body);
            (strip, Rect::default())
        }
    };
    let buffer = frame.buffer_mut();
    buffer.set_style(panel, theme.style(Role::SurfaceCanvas));
    buffer.set_style(strip, theme.style(Role::SurfaceStrip));
    if strip.width > 2 {
        let name = truncate_display(
            &sanitize_terminal_text(&summary.name),
            usize::from(strip.width - 2),
            theme.glyphs.ellipsis,
        );
        buffer.set_line(
            strip.x + 1,
            strip.y,
            &Line::styled(name, theme.style(Role::TextSecondary)),
            strip.width - 2,
        );
    }
}

/// Clears the box `area` of the floating window this window focuses for its Tabs and Panels to
/// draw in, and frames a bare pane, which draws no frame of its own; the frame takes the focus
/// color while the pane holds the keyboard.
pub(super) fn paint_live_box(
    frame: &mut Frame<'_>,
    area: Rect,
    bare: bool,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    hits.occlude(area);
    super::clear_crossing_wide_cells(frame, area);
    frame.render_widget(Clear, area);
    let (strip, body) = box_rows(area);
    frame
        .buffer_mut()
        .set_style(area, theme.style(Role::SurfaceCanvas));
    frame
        .buffer_mut()
        .set_style(strip, theme.style(Role::SurfaceStrip));
    if bare {
        frame.render_widget(frame_block(theme, Role::FrameUnfocused), body);
    }
}

/// Where a drag of a floating window's box puts it on release, outlined in the bold focus color
/// over the box, which stays where it was until then.
pub fn render_floating_box_preview(
    frame: &mut Frame<'_>,
    drag: &crate::tui_layout::FloatingBoxDrag,
    theme: &Theme,
) {
    let outline = drag.area.intersection(frame.area());
    if drag.moved() && outline.width > 1 && outline.height > 1 {
        let focus = theme
            .style(Role::FrameFocused)
            .add_modifier(ratatui::style::Modifier::BOLD);
        super::content_drag::paint_outline(frame, outline, focus, theme);
    }
}

/// A box's strip row and the rows below it.
fn box_rows(area: Rect) -> (Rect, Rect) {
    (
        Rect::new(area.x, area.y, area.width, area.height.min(1)),
        Rect::new(
            area.x,
            area.y.saturating_add(1),
            area.width,
            area.height.saturating_sub(1),
        ),
    )
}

fn frame_block(theme: &Theme, role: Role) -> Block<'static> {
    Block::new()
        .borders(Borders::ALL)
        .border_type(theme.corners)
        .border_style(theme.style(role))
        .style(theme.style(Role::SurfaceCanvas))
}
