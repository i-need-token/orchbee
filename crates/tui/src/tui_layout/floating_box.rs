//! Where a floating window's box stands over the layout, the areas its Tab strip and Panel take
//! inside it, and the reversible move or size a drag of its title row or corner proposes. Paint
//! and PTY geometry both consume them; no input or terminal effects.

use super::{PaneFrame, ShellAreas};
use crate::workbench_state::FloatingFrame;
use orchbee_workbench_protocol::WorkbenchTerminalContextId;
use ratatui::layout::Rect;

/// The narrowest and shortest box: room for its strip's controls and a few terminal rows.
pub(crate) const MINIMUM_BOX: (u16, u16) = (24, 6);

/// The cells a floating window's box takes over `layout`: where the person put it, else the
/// default place `slot` names, half the layout's width and three fifths of its height at its right,
/// each later slot two cells down and left of the one before. A box stays inside the layout and off
/// its last row, which the status line floats over.
pub(crate) fn floating_box(layout: Rect, frame: Option<FloatingFrame>, slot: u16) -> Rect {
    let bounds = box_bounds(layout);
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

/// The box of a floating window, as a frame painted it: a drag of its title row moves it and a drag
/// of its bottom-right corner sizes it. Expanded over the layout, it stays where it is, and only
/// clicks on its title row count.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DrawnFloatingBox {
    pub viewport: Rect,
    pub(crate) terminal_context_id: WorkbenchTerminalContextId,
    /// The layout it stands over.
    pub(crate) layout: Rect,
    pub(crate) area: Rect,
    pub(crate) expanded: bool,
    /// Whether this window draws it without the focus, which the release of a press on it then
    /// moves there.
    pub(crate) unfocused: bool,
}

/// The part of a box a press grips.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum BoxGrip {
    /// Its title row, which moves it.
    Title,
    /// Its bottom-right corner, which sizes it.
    Corner,
}

impl DrawnFloatingBox {
    pub(crate) const fn new(
        viewport: Rect,
        terminal_context_id: WorkbenchTerminalContextId,
        layout: Rect,
        area: Rect,
        expanded: bool,
    ) -> Self {
        Self {
            viewport,
            terminal_context_id,
            layout,
            area,
            expanded,
            unfocused: false,
        }
    }

    /// The box as this window draws it without the focus.
    pub(crate) const fn unfocused(mut self) -> Self {
        self.unfocused = true;
        self
    }

    /// The cells a press on `grip` takes.
    pub(crate) fn grip(&self, grip: BoxGrip) -> Rect {
        let area = self.area;
        match grip {
            BoxGrip::Title => Rect::new(area.x, area.y, area.width, area.height.min(1)),
            BoxGrip::Corner => Rect::new(
                area.right().saturating_sub(1),
                area.bottom().saturating_sub(1),
                area.width.min(1),
                area.height.min(1),
            ),
        }
    }
}

/// A box's move or size while the pointer holds it; the painted box stays where it was until the
/// release, and an outline shows where it goes.
#[derive(Clone, Debug)]
pub struct FloatingBoxDrag {
    /// The box as painted when the press took it, which every frame of the drag paints again.
    pub(crate) target: DrawnFloatingBox,
    grip: BoxGrip,
    pressed: (u16, u16),
    pub(crate) area: Rect,
}

impl FloatingBoxDrag {
    /// Begins only on the painted `grip` of `target`.
    pub(crate) fn begin(
        target: DrawnFloatingBox,
        grip: BoxGrip,
        column: u16,
        row: u16,
    ) -> Option<Self> {
        target
            .grip(grip)
            .contains((column, row).into())
            .then_some(Self {
                grip,
                pressed: (column, row),
                area: target.area,
                target,
            })
    }

    /// Moves or sizes the box by the pointer's whole displacement from the press, inside the cells
    /// a box may take.
    pub(crate) fn update(&mut self, column: u16, row: u16) {
        if self.target.expanded {
            return;
        }
        let dx = i32::from(column) - i32::from(self.pressed.0);
        let dy = i32::from(row) - i32::from(self.pressed.1);
        let bounds = box_bounds(self.target.layout);
        let area = self.target.area;
        self.area = match self.grip {
            BoxGrip::Title => Rect::new(
                bounded(
                    i32::from(area.x) + dx,
                    i32::from(bounds.x),
                    i32::from(bounds.right()) - i32::from(area.width),
                ),
                bounded(
                    i32::from(area.y) + dy,
                    i32::from(bounds.y),
                    i32::from(bounds.bottom()) - i32::from(area.height),
                ),
                area.width,
                area.height,
            ),
            BoxGrip::Corner => Rect::new(
                area.x,
                area.y,
                bounded(
                    i32::from(area.width) + dx,
                    i32::from(MINIMUM_BOX.0),
                    i32::from(bounds.right()) - i32::from(area.x),
                ),
                bounded(
                    i32::from(area.height) + dy,
                    i32::from(MINIMUM_BOX.1),
                    i32::from(bounds.bottom()) - i32::from(area.y),
                ),
            ),
        };
    }

    /// Whether the release would leave the box anywhere else than where it was pressed.
    pub(crate) fn moved(&self) -> bool {
        self.area != self.target.area
    }

    /// Whether the press took the title row, whose clicks count.
    pub(crate) fn grips_title(&self) -> bool {
        self.grip == BoxGrip::Title
    }

    /// Where the box settles, in cells from the layout's top-left cell.
    pub(crate) fn frame(&self) -> FloatingFrame {
        FloatingFrame {
            x: self.area.x.saturating_sub(self.target.layout.x),
            y: self.area.y.saturating_sub(self.target.layout.y),
            width: self.area.width,
            height: self.area.height,
        }
    }
}

/// The cells of `layout` a box may take: all but its last row, which the status line floats over.
fn box_bounds(layout: Rect) -> Rect {
    Rect::new(
        layout.x,
        layout.y,
        layout.width,
        layout.height.saturating_sub(1),
    )
}

/// `value` within `low..=high`, `high` winning where the two cross.
fn bounded(value: i32, low: i32, high: i32) -> u16 {
    u16::try_from(value.max(low).min(high).max(0)).unwrap_or(u16::MAX)
}

#[cfg(test)]
mod tests;
