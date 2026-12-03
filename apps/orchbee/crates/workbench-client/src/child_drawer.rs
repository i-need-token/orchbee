//! A Panel's child terminal drawer in cells. While a Panel shows one of its child terminals, a frame
//! rises from the bottom of its pane over the main terminal, which keeps its size beneath it: the
//! main terminal's first rows stay in view above the frame, and a blank column on each side keeps
//! the frame's sides off the pane's own boundary. The child terminal and its history scrollbar take
//! the cells inside the frame, so a child's size follows from its main terminal's.

// module-layer: values

use ratatui::layout::Rect;

/// The main terminal's rows the drawer leaves in view.
const GAP_ROWS: u16 = 3;
/// The child terminal's rows the drawer keeps before the main terminal's rows give way.
const KEPT_CHILD_ROWS: u16 = 5;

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
    /// The drawer over `pane`, the cells a pane's terminal and its scrollbar column take. A pane
    /// too small to frame a child terminal has none, and the child then takes the whole pane.
    pub(crate) fn within(pane: Rect) -> Option<Self> {
        // A blank column and a side on each side and the child's scrollbar column leave the child
        // a column, and the top edge leaves it a row.
        if pane.width < 6 || pane.height < 2 {
            return None;
        }
        let gap = GAP_ROWS.min(pane.height.saturating_sub(KEPT_CHILD_ROWS + 1));
        let frame = Rect::new(pane.x + 1, pane.y + gap, pane.width - 2, pane.height - gap);
        Some(Self {
            gap: Rect::new(pane.x, pane.y, pane.width, gap),
            frame,
            inner: Rect::new(frame.x + 1, frame.y + 1, frame.width - 2, frame.height - 1),
        })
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

/// The size a child terminal takes in the drawer over a main terminal of `columns` by `rows`,
/// which also leaves that main terminal its scrollbar column; the main terminal's own size where no
/// drawer fits.
pub(crate) fn child_size(columns: u16, rows: u16) -> (u16, u16) {
    Drawer::within(Rect::new(0, 0, columns.saturating_add(1), rows)).map_or(
        (columns, rows),
        |drawer| {
            let terminal = drawer.terminal();
            (terminal.width, terminal.height)
        },
    )
}
