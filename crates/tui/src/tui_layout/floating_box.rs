//! Where a floating window's box stands over the layout, and the areas its Tab strip and Panel take
//! inside it. Paint and PTY geometry both consume them.

use super::{PaneFrame, ShellAreas};
use crate::workbench_state::FloatingFrame;
use ratatui::layout::Rect;

/// The narrowest and shortest box: room for its strip's controls and a few terminal rows.
pub(crate) const MINIMUM_BOX: (u16, u16) = (24, 6);

/// The cells a floating window's box takes over `layout`: where the person put it, else the
/// default place `slot` names, half the layout's width and three fifths of its height at its right,
/// each later slot two cells down and left of the one before. A box stays inside the layout and off
/// its last row, which the status line floats over.
pub(crate) fn floating_box(layout: Rect, frame: Option<FloatingFrame>, slot: u16) -> Rect {
    let bounds = Rect::new(
        layout.x,
        layout.y,
        layout.width,
        layout.height.saturating_sub(1),
    );
    let (x, y, width, height) = match frame {
        Some(frame) => (frame.x, frame.y, frame.width, frame.height),
        None => {
            let (width, height) = (bounds.width / 2, bounds.height * 3 / 5);
            let step = (slot % 4) * 2;
            (
                bounds.width.saturating_sub(width + 2 + step),
                1 + step,
                width,
                height,
            )
        }
    };
    let width = width.max(MINIMUM_BOX.0).min(bounds.width);
    let height = height.max(MINIMUM_BOX.1).min(bounds.height);
    Rect::new(
        bounds.x + x.min(bounds.width - width),
        bounds.y + y.min(bounds.height - height),
        width,
        height,
    )
}

/// The shell areas of the floating window whose box takes `area`: its Tab strip on the box's top
/// row and its Panel below, framed: a split or zoomed Panel's own frame is the box's, and a bare
/// pane, which has none, takes the cells inside the frame its box draws for it.
pub(crate) fn box_areas(areas: &ShellAreas, area: Rect, frame: PaneFrame) -> ShellAreas {
    let body = Rect::new(
        area.x,
        area.y.saturating_add(1),
        area.width,
        area.height.saturating_sub(1),
    );
    ShellAreas {
        tabs: Rect::new(area.x, area.y, area.width, area.height.min(1)),
        panel: if frame == PaneFrame::Bare {
            box_frame_inner(body)
        } else {
            body
        },
        workbench: area,
        body: area,
        ..*areas
    }
}

/// The cells inside the frame a box draws around `body`, its cells below the strip.
pub(crate) fn box_frame_inner(body: Rect) -> Rect {
    Rect::new(
        body.x.saturating_add(1),
        body.y.saturating_add(1),
        body.width.saturating_sub(2),
        body.height.saturating_sub(2),
    )
}
