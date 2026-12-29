//! Where the parts of a page stand below and beside its curve. The painter and the keys both read it,
//! so that the cursor goes where a person sees it go.

// module-layer: values

use std::collections::HashSet;

use super::count::{Counted, Dimension, List, ListKey};
use super::quota::{Order, folds, shown, unrecorded};

/// The narrowest page with lists beside the curve, and the cells they take there.
const BESIDE: u16 = 110;
const LISTS_BESIDE: u16 = 46;
/// The fewest cells of a list beside another, so that a terminal of 120 columns has two with the
/// sidebar open, and how many stand side by side.
const LIST: u16 = 43;
const LISTS: u16 = 3;
/// The blank columns between two parts side by side, and the blank rows between two one below the
/// other.
const BETWEEN: u16 = 3;
const APART: u16 = 1;

/// A part of the page that shows its first rows alone while it is longer.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum Section {
    Quota,
    List(ListKey),
}

/// How a frame laid a page out, as far as the keys have to know. Rows count from the top of what
/// scrolls.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct Shape {
    pub(crate) width: u16,
    /// The rows that are seen at once.
    pub(crate) height: u16,
    /// How many points of the curve find room.
    pub(crate) points: usize,
    /// The rows of the numbers and the curve with what is said below them.
    pub(crate) figure: u16,
    /// The rows of what is said below the accounts.
    pub(crate) quota: u16,
    /// Whether the allowances of a day at most have a place of their own.
    pub(crate) short: bool,
    /// The rows below all lists.
    pub(crate) below: u16,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum What {
    /// A list, by its place among the page's.
    List(usize),
    Quota,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Block {
    pub(crate) what: What,
    /// Parts side by side are of one band, from which the keys go on to the next.
    pub(crate) band: u16,
    pub(crate) column: u16,
    /// Its first column, and its cells.
    pub(crate) x: u16,
    pub(crate) width: u16,
    /// The row of its heading.
    pub(crate) top: u16,
    pub(crate) rows: u16,
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct Grid {
    pub(crate) blocks: Vec<Block>,
    /// The row after the last part.
    pub(crate) bottom: u16,
}

/// The cells of the numbers and the curve on a page of `width`.
pub(crate) const fn figure_width(width: u16) -> u16 {
    if width >= BESIDE {
        width - LISTS_BESIDE - BETWEEN
    } else {
        width
    }
}

/// Lays out the lists of `counted` and its accounts in `order`, those in `open` with all their rows.
/// What people narrow the page by comes first: beside the curve where there is room, or else right
/// below it.
pub(crate) fn grid(counted: &Counted, order: Order, open: &HashSet<Section>, shape: Shape) -> Grid {
    let mut grid = Grid {
        blocks: Vec::with_capacity(counted.lists.len() + 1),
        bottom: shape.figure,
    };
    let (first, others): (Vec<_>, Vec<_>) = counted
        .lists
        .iter()
        .enumerate()
        .map(|(at, list)| {
            let rows = list_rows(list, open.contains(&Section::List(list.key)));
            (at, list.key, rows)
        })
        .partition(|(_, key, _)| {
            matches!(
                key,
                ListKey::Members(Dimension::Agent | Dimension::Machine | Dimension::Model)
            )
        });
    if shape.width >= BESIDE {
        let mut top = 0;
        for (at, _, rows) in first {
            grid.blocks.push(Block {
                what: What::List(at),
                band: 0,
                column: 1,
                x: shape.width - LISTS_BESIDE,
                width: LISTS_BESIDE,
                top,
                rows,
            });
            grid.bottom = grid.bottom.max(top + rows);
            top += rows + APART;
        }
    } else {
        grid.side_by_side(shape.width, &first);
    }
    let accounts = shown(counted, order, open.contains(&Section::Quota)).len();
    if accounts > 0 || unrecorded(counted).next().is_some() {
        // Its heading, and the heads of its columns.
        let heads = if accounts > 0 { 2 } else { 1 };
        let rows = rows_of(heads + accounts + usize::from(folds(counted)));
        let block = Block {
            what: What::Quota,
            band: grid.next_band(),
            column: 0,
            x: 0,
            width: shape.width,
            top: grid.bottom + APART,
            rows: rows.saturating_add(shape.quota),
        };
        grid.bottom = block.top + block.rows;
        grid.blocks.push(block);
    }
    grid.side_by_side(shape.width, &others);
    grid
}

impl Grid {
    fn next_band(&self) -> u16 {
        self.blocks.last().map_or(0, |block| block.band + 1)
    }

    /// Adds `lists` below what is there, as many beside each other as a page of `width` has room for.
    fn side_by_side(&mut self, width: u16, lists: &[(usize, ListKey, u16)]) {
        let columns = ((width + BETWEEN) / (LIST + BETWEEN)).clamp(1, LISTS);
        let each = width.saturating_sub((columns - 1) * BETWEEN) / columns;
        for beside in lists.chunks(usize::from(columns)) {
            let (band, top) = (self.next_band(), self.bottom + APART);
            for (column, (at, _, rows)) in (0..).zip(beside) {
                self.blocks.push(Block {
                    what: What::List(*at),
                    band,
                    column,
                    x: column * (each + BETWEEN),
                    width: each,
                    top,
                    rows: *rows,
                });
                self.bottom = self.bottom.max(top + rows);
            }
        }
    }
}

/// The rows a list takes: its heading, its members and the lines after them.
fn list_rows(list: &List, open: bool) -> u16 {
    let more = usize::from(open && list.more > 0);
    rows_of(1 + list.shown(open).count() + more + usize::from(list.folds()))
}

fn rows_of(count: usize) -> u16 {
    u16::try_from(count).unwrap_or(u16::MAX)
}
