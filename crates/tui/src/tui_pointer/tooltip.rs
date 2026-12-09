//! Pointer tooltips: when the explanation a painted region offers opens, and what closes it.
//!
//! The renderer attaches [`TooltipContent`] to an exact recorded region while it paints a candidate
//! frame; the published map keeps only which regions offer one. This state decides from real
//! movement reports and time whether one region's tooltip is open. A key never passes through here:
//! it only closes the tooltip, and the dispatcher routes it to its owner unchanged.

use orchbee_client_exchange::time::Instant;
use std::time::Duration;

use super::FrameHitMap;
use crate::tui_hit_map::tooltip::{Key, Shown};

/// How long the pointer rests on a target before its tooltip opens. Every target waits the whole
/// time, a neighbor of one just open included.
const OPEN_DELAY: Duration = Duration::from_millis(700);

/// Tooltip state owned by `PointerState`. Every transition that changes what is painted asks for
/// one redraw, which the dispatcher's next tick reports.
#[derive(Debug, Default)]
pub(super) struct State {
    /// The cell of the last real movement report.
    position: Option<(u16, u16)>,
    /// When the pointer last moved. One open attempt consumes it, so content that later moves
    /// under a still pointer never opens a tooltip, while what the frame after a movement reveals
    /// beneath the pointer waits from that arrival.
    rest_since: Option<Instant>,
    open: Option<Shown>,
    /// A pressed target stays quiet until the pointer leaves it.
    quiet: Option<Key>,
    /// The painted tooltip changed outside a frame: the next tick asks for one.
    redraw: bool,
    /// A presented frame showed a tooltip that has since closed or changed target.
    redraw_after_publish: bool,
}

impl State {
    pub(super) fn projection(&self) -> Option<Shown> {
        self.open.clone()
    }

    fn close(&mut self) {
        if self.open.take().is_some() {
            self.redraw = true;
        }
    }

    /// A real button-free movement report.
    pub(super) fn motion(&mut self, map: Option<&FrameHitMap>, cell: (u16, u16), now: Instant) {
        self.position = Some(cell);
        self.rest_since = Some(now);
        let at = map.and_then(|map| map.tooltip_at(cell.0, cell.1));
        if self.quiet.is_some() && self.quiet != at {
            self.quiet = None;
        }
        // It stays put while the pointer moves within its target, and closes when it leaves.
        if self
            .open
            .as_ref()
            .is_some_and(|open| Some(&open.key) != at.as_ref())
        {
            self.close();
        }
    }

    /// A press or wheel notch: the tooltip closes and the target under it stays quiet.
    pub(super) fn press(&mut self, map: Option<&FrameHitMap>, cell: (u16, u16)) {
        self.quiet = map.and_then(|map| map.tooltip_at(cell.0, cell.1));
        self.dismiss();
    }

    /// A key, a drag, or a structural change: nothing stays open or pending.
    pub(super) fn dismiss(&mut self) {
        self.close();
        self.rest_since = None;
    }

    /// Focus, capture, or any-motion loss: the old position no longer describes the pointer.
    pub(super) fn clear_transport(&mut self) {
        self.dismiss();
        self.position = None;
        self.quiet = None;
    }

    /// Opens the tooltip under a pointer that has rested long enough, while nothing else owns the
    /// screen. Returns whether the painted tooltip changed since the last tick.
    pub(super) fn tick(&mut self, map: Option<&FrameHitMap>, now: Instant, admitted: bool) -> bool {
        if !admitted {
            self.dismiss();
        } else if let (Some(since), Some(map), Some(cell)) = (self.rest_since, map, self.position)
            && now.saturating_duration_since(since) >= OPEN_DELAY
        {
            self.rest_since = None;
            if self.open.is_none()
                && let Some(key) = map
                    .tooltip_at(cell.0, cell.1)
                    .filter(|key| self.quiet.as_ref() != Some(key))
            {
                self.open = Some(Shown { key, pointer: cell });
                self.redraw = true;
            }
        }
        std::mem::take(&mut self.redraw)
    }

    /// Reconciles the open tooltip with a successfully presented frame: it closes once its target
    /// moved, went away or changed what it does. What the frame reveals beneath the pointer in its
    /// place waits for its own rest.
    pub(super) fn publish(&mut self, map: &FrameHitMap) {
        let Some(open) = &self.open else {
            return;
        };
        let at = self
            .position
            .and_then(|position| map.tooltip_at(position.0, position.1));
        if at.as_ref() != Some(&open.key) {
            self.open = None;
            self.redraw_after_publish = true;
        }
    }

    pub(super) fn take_redraw_after_publish(&mut self) -> bool {
        std::mem::take(&mut self.redraw_after_publish)
    }
}

#[cfg(test)]
mod tests;
