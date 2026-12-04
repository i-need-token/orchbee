//! A Panel's child terminal drawer in cells. While a Panel shows one of its child terminals, a frame
//! rises from the bottom of its pane over the main terminal, which keeps its size beneath it: the
//! main terminal's first rows stay in view above the frame, and a blank column on each side keeps
//! the frame's sides off the pane's own boundary. The child terminal and its history scrollbar take
//! the cells inside the frame, so a child's size follows from its main terminal's. Where the frame
//! starts is this Client's: three rows down until a person moves a drawer's top edge, and then the
//! same share of every pane's height until the Client exits.

// module-layer: values

use ratatui::layout::Rect;

/// The main terminal's rows the drawer leaves in view until a person moves its top edge.
const GAP_ROWS: u16 = 3;
/// The main terminal's rows a moved top edge always leaves in view.
const KEPT_MAIN_ROWS: u16 = 1;
/// The child terminal's rows the drawer keeps before the main terminal's rows give way.
const KEPT_CHILD_ROWS: u16 = 5;
/// The parts of a pane's height a share counts in.
const SHARE_PARTS: u32 = 10_000;
/// How far one key press moves the top edge, in parts of the pane's height: five percent.
const STEP_PARTS: u32 = 500;

/// Where every drawer's top edge starts below the top of its pane.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum DrawerStart {
    /// Three rows down, before a person has moved a drawer's top edge.
    #[default]
    Initial,
    /// This share of the pane's height, in ten-thousandths, once a person has.
    Share(u16),
}

impl DrawerStart {
    /// The start that puts the top edge `gap` rows below the top of a pane `height` rows tall, as
    /// far as the drawer's bounds there allow.
    pub(crate) fn at(height: u16, gap: u16) -> Self {
        let gap = gap.max(KEPT_MAIN_ROWS).min(most_gap(height));
        let share =
            (u32::from(gap) * SHARE_PARTS + u32::from(height) / 2) / u32::from(height.max(1));
        Self::Share(u16::try_from(share.min(SHARE_PARTS)).unwrap_or(u16::MAX))
    }

    /// The start one key press moves the top edge of a drawer in a pane `height` rows tall to, `up`
    /// or down: five percent of the pane's height, a row at least; `None` where the edge cannot
    /// move that way.
    pub(crate) fn stepped(self, height: u16, up: bool) -> Option<Self> {
        let gap = self.gap(height);
        let step = rows(height, STEP_PARTS).max(1);
        let moved = Self::at(
            height,
            if up {
                gap.saturating_sub(step)
            } else {
                gap.saturating_add(step)
            },
        );
        (moved.gap(height) != gap).then_some(moved)
    }

    /// The main terminal's rows above the frame in a pane `height` rows tall: the rows this start
    /// asks for, as far as the child terminal's kept rows allow.
    pub(crate) fn gap(self, height: u16) -> u16 {
        let most = most_gap(height);
        match self {
            Self::Initial => GAP_ROWS.min(most),
            Self::Share(share) => rows(height, u32::from(share)).max(KEPT_MAIN_ROWS).min(most),
        }
    }
}

/// The most of the main terminal's rows a drawer in a pane `height` rows tall leaves in view: the
/// child terminal keeps its rows and the frame's top edge its own.
const fn most_gap(height: u16) -> u16 {
    height.saturating_sub(KEPT_CHILD_ROWS + 1)
}

/// `parts` ten-thousandths of `height` rows, to the nearest row.
fn rows(height: u16, parts: u32) -> u16 {
    u16::try_from((u32::from(height) * parts + SHARE_PARTS / 2) / SHARE_PARTS).unwrap_or(u16::MAX)
}

/// The drawer's cells within one pane.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Drawer {
    /// The main terminal's first rows, above the frame, across the whole pane.
    pub(crate) gap: Rect,
    /// The frame: its top edge and its two sides, open where it meets the pane's bottom.
    pub(crate) frame: Rect,
    /// The cells inside the frame: the child terminal's, then its scrollbar column.
    pub(crate) inner: Rect,
}

impl Drawer {
    /// The drawer over `pane`, the cells a pane's terminal and its scrollbar column take, starting
    /// where `start` puts its top edge. A pane too small to frame a child terminal has none, and the
    /// child then takes the whole pane.
    pub(crate) fn within(pane: Rect, start: DrawerStart) -> Option<Self> {
        // A blank column and a side on each side and the child's scrollbar column leave the child
        // a column, and the top edge leaves it a row.
        if pane.width < 6 || pane.height < 2 {
            return None;
        }
        let gap = start.gap(pane.height);
        let frame = Rect::new(pane.x + 1, pane.y + gap, pane.width - 2, pane.height - gap);
        Some(Self {
            gap: Rect::new(pane.x, pane.y, pane.width, gap),
            frame,
            inner: Rect::new(frame.x + 1, frame.y + 1, frame.width - 2, frame.height - 1),
        })
    }

    /// The frame's top edge, which a drag moves.
    pub(crate) const fn edge(&self) -> Rect {
        Rect::new(self.frame.x, self.frame.y, self.frame.width, 1)
    }

    /// The child terminal's cells: everything inside the frame but the scrollbar column.
    pub(crate) const fn terminal(&self) -> Rect {
        Rect::new(
            self.inner.x,
            self.inner.y,
            self.inner.width - 1,
            self.inner.height,
        )
    }

    /// The blank columns beside the frame, from its top edge down.
    pub(crate) const fn margins(&self) -> [Rect; 2] {
        [
            Rect::new(self.frame.x - 1, self.frame.y, 1, self.frame.height),
            Rect::new(
                self.frame.x + self.frame.width,
                self.frame.y,
                1,
                self.frame.height,
            ),
        ]
    }
}

/// The size a child terminal takes in the drawer `start` places over a main terminal of `columns`
/// by `rows`, which also leaves that main terminal its scrollbar column; the main terminal's own
/// size where no drawer fits.
pub(crate) fn child_size(columns: u16, rows: u16, start: DrawerStart) -> (u16, u16) {
    Drawer::within(Rect::new(0, 0, columns.saturating_add(1), rows), start).map_or(
        (columns, rows),
        |drawer| {
            let terminal = drawer.terminal();
            (terminal.width, terminal.height)
        },
    )
}

#[cfg(test)]
mod tests;
