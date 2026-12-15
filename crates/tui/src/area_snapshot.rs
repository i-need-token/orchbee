//! The cells an Area of Tabs drew the last time this window showed it, which stand for it while
//! the window shows another Area of the Workspace in front of it, with the panes where its
//! terminals showed; copying and painting cells only.

// module-layer: values

use crate::read_only_view::target::ReadOnlyTarget;
use orchbee_workbench_protocol::{WorkbenchPanelId, WorkbenchTerminalContextId};
use ratatui::{buffer::Buffer, buffer::Cell, layout::Rect};

/// How many Areas' snapshots a window keeps: the most recently drawn win.
pub(crate) const MAXIMUM_AREA_SNAPSHOTS: usize = 8;

/// The cells one Area of Tabs drew in its regions of one frame: its strip and Panel in the layout,
/// or its whole box.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AreaSnapshot {
    terminal_context_id: WorkbenchTerminalContextId,
    regions: Vec<Region>,
    panes: Vec<Pane>,
}

/// A pane of the Area that showed a terminal.
#[derive(Clone, Debug, Eq, PartialEq)]
struct Pane {
    /// The region it lies in, by index.
    region: usize,
    /// Its cells, from the region's top-left cell.
    rect: Rect,
    /// The Panel it showed.
    panel: WorkbenchPanelId,
    target: ReadOnlyTarget,
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct Region {
    width: u16,
    height: u16,
    /// Its cells row by row.
    cells: Vec<Cell>,
}

impl AreaSnapshot {
    /// Copies the cells the Area `terminal_context_id` drew in `rects` of `buffer`, with the
    /// `panes` where it showed terminals, each with its Panel; a rect beyond the buffer copies only
    /// the part inside it, and a pane keeps only its part inside the first rect that holds its
    /// top-left cell.
    pub(crate) fn capture(
        buffer: &Buffer,
        terminal_context_id: &WorkbenchTerminalContextId,
        rects: &[Rect],
        panes: Vec<(Rect, WorkbenchPanelId, ReadOnlyTarget)>,
    ) -> Self {
        let panes = panes
            .into_iter()
            .filter_map(|(pane, panel, target)| {
                let (region, rect) = rects.iter().enumerate().find_map(|(index, rect)| {
                    let rect = rect.intersection(buffer.area);
                    rect.contains(pane.as_position()).then_some((index, rect))
                })?;
                let pane = pane.intersection(rect);
                Some(Pane {
                    region,
                    rect: Rect::new(pane.x - rect.x, pane.y - rect.y, pane.width, pane.height),
                    panel,
                    target,
                })
            })
            .collect();
        let regions = rects
            .iter()
            .map(|rect| {
                let rect = rect.intersection(buffer.area);
                let mut cells =
                    Vec::with_capacity(usize::from(rect.width) * usize::from(rect.height));
                for y in rect.top()..rect.bottom() {
                    for x in rect.left()..rect.right() {
                        cells.push(buffer[(x, y)].clone());
                    }
                }
                Region {
                    width: rect.width,
                    height: rect.height,
                    cells,
                }
            })
            .collect();
        Self {
            terminal_context_id: terminal_context_id.clone(),
            regions,
            panes,
        }
    }

    /// The panes where the Area showed terminals, where they stand in `rects`, which the snapshot
    /// [fits](Self::fits).
    pub(crate) fn panes<'a>(
        &'a self,
        rects: &'a [Rect],
    ) -> impl Iterator<Item = (Rect, &'a ReadOnlyTarget)> + 'a {
        self.panes.iter().filter_map(|pane| {
            let region = rects.get(pane.region)?;
            Some((
                Rect::new(
                    region.x.saturating_add(pane.rect.x),
                    region.y.saturating_add(pane.rect.y),
                    pane.rect.width,
                    pane.rect.height,
                ),
                &pane.target,
            ))
        })
    }

    /// Whether the snapshot fills `rects` exactly: one region each, as large as the rect.
    pub(crate) fn fits(&self, rects: &[Rect]) -> bool {
        self.regions.len() == rects.len()
            && self
                .regions
                .iter()
                .zip(rects)
                .all(|(region, rect)| region.width == rect.width && region.height == rect.height)
    }

    /// Paints the snapshot's regions into `rects` of `buffer` when it [fits](Self::fits) them;
    /// false, painting nothing, when it does not.
    pub(crate) fn paint(&self, buffer: &mut Buffer, rects: &[Rect]) -> bool {
        if !self.fits(rects) {
            return false;
        }
        for (region, rect) in self.regions.iter().zip(rects) {
            let width = usize::from(region.width);
            for (row, cells) in region.cells.chunks(width.max(1)).enumerate() {
                let y = rect.y + u16::try_from(row).unwrap_or(u16::MAX);
                for (column, cell) in cells.iter().enumerate() {
                    let x = rect.x + u16::try_from(column).unwrap_or(u16::MAX);
                    if let Some(target) = buffer.cell_mut((x, y)) {
                        target.clone_from(cell);
                    }
                }
            }
        }
        true
    }
}

/// The snapshots this window keeps, one per Area of Tabs, the most recently drawn last.
#[derive(Clone, Debug, Default)]
pub(crate) struct AreaSnapshots {
    snapshots: Vec<AreaSnapshot>,
}

impl AreaSnapshots {
    /// Keeps `snapshot` in place of its Area's last one, dropping the least recently drawn Area's
    /// beyond [`MAXIMUM_AREA_SNAPSHOTS`].
    pub(crate) fn remember(&mut self, snapshot: AreaSnapshot) {
        self.snapshots
            .retain(|kept| kept.terminal_context_id != snapshot.terminal_context_id);
        self.snapshots.push(snapshot);
        if self.snapshots.len() > MAXIMUM_AREA_SNAPSHOTS {
            self.snapshots.remove(0);
        }
    }

    /// The last snapshot of the Area `terminal_context_id`.
    pub(crate) fn get(
        &self,
        terminal_context_id: &WorkbenchTerminalContextId,
    ) -> Option<&AreaSnapshot> {
        self.snapshots
            .iter()
            .find(|snapshot| &snapshot.terminal_context_id == terminal_context_id)
    }

    /// Takes on the snapshots `older`, which the Client this one replaces for the same window
    /// kept, behind those this Client drew itself: those of the Areas `kept` keeps, each pane
    /// following the terminal its Panel shows now as `terminal` names it, or keeping its cells
    /// once its Panel shows none.
    pub(crate) fn inherit_older(
        &mut self,
        older: Self,
        kept: impl Fn(&WorkbenchTerminalContextId) -> bool,
        terminal: impl Fn(&WorkbenchTerminalContextId, &WorkbenchPanelId) -> Option<ReadOnlyTarget>,
    ) {
        let newer = std::mem::take(&mut self.snapshots);
        for mut snapshot in older.snapshots {
            if !kept(&snapshot.terminal_context_id) {
                continue;
            }
            let area = &snapshot.terminal_context_id;
            snapshot
                .panes
                .retain_mut(|pane| match terminal(area, &pane.panel) {
                    Some(target) => {
                        pane.target = target;
                        true
                    }
                    None => false,
                });
            self.remember(snapshot);
        }
        for snapshot in newer {
            self.remember(snapshot);
        }
    }
}
