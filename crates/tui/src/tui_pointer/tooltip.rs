//! Pointer tooltips: when the explanation a painted region offers opens, and what closes it.
//!
//! The renderer attaches [`TooltipContent`] to an exact recorded region while it paints a candidate
//! frame; the published map keeps only which regions offer one. This state decides from real
//! movement reports and time whether one region's tooltip is open. A key never passes through here:
//! it only closes the tooltip, and the dispatcher routes it to its owner unchanged.
//!
//! A card, which an Agent's row offers, is a tooltip the pointer may enter: it stays while the
//! pointer is on its row or on the card, and for a moment after the pointer leaves both.

use orchbee_client_exchange::time::Instant;
use std::time::Duration;

use super::FrameHitMap;
use crate::tui_hit_map::tooltip::{Key, Shown};

/// How long the pointer rests on a target before its tooltip opens. Every target waits the whole
/// time, a neighbor of one just open included.
const OPEN_DELAY: Duration = Duration::from_millis(700);

/// How long a card stays once the pointer left it and its row, so that the way between the two, over
/// the sidebar's edge or a neighboring row, never closes it. Shorter than [`OPEN_DELAY`], so no
/// other tooltip waits for it.
const CARD_STAYS: Duration = Duration::from_millis(300);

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
    /// When the pointer left the open card and its row.
    left: Option<Instant>,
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
        self.left = None;
        if self.open.take().is_some() {
            self.redraw = true;
        }
    }

    fn card_open(&self) -> bool {
        self.open.as_ref().is_some_and(|open| open.key.opens_card())
    }

    /// Whether the pointer at `cell` is on the open card, as `map` painted it.
    fn on_card(&self, map: Option<&FrameHitMap>, cell: (u16, u16)) -> bool {
        self.card_open() && map.is_some_and(|map| map.card_at(cell.0, cell.1))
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
        let Some(open) = &self.open else {
            return;
        };
        if Some(&open.key) == at.as_ref() || self.on_card(map, cell) {
            self.left = None;
        } else if self.card_open() {
            self.left.get_or_insert(now);
        } else {
            self.close();
        }
    }

    /// A press or wheel notch: the tooltip closes and the target under it stays quiet. A card
    /// answers a press on it, and stays.
    pub(super) fn press(&mut self, map: Option<&FrameHitMap>, cell: (u16, u16)) {
        if self.on_card(map, cell) {
            return;
        }
        self.quiet = map.and_then(|map| map.tooltip_at(cell.0, cell.1));
        self.dismiss();
    }

    /// Movement with a button held closes the tooltip. One that is still on a card began there, as
    /// a press anywhere else closed it.
    pub(super) fn drag(&mut self, map: Option<&FrameHitMap>, cell: (u16, u16)) {
        if !self.on_card(map, cell) {
            self.dismiss();
        }
    }

    /// The published frame no longer describes the screen. A tooltip closes with it; a card waits
    /// for the next frame, which keeps it where its row still stands.
    pub(super) fn invalidate_map(&mut self) {
        if !self.card_open() {
            self.dismiss();
        }
    }

    /// A key or a structural change: nothing stays open or pending.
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
        if self
            .left
            .is_some_and(|left| now.saturating_duration_since(left) >= CARD_STAYS)
        {
            self.close();
        }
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
        if at.as_ref() == Some(&open.key) {
            self.left = None;
            return;
        }
        // The pointer on a card, or on its way to one, leaves the row to the frame that painted it.
        if open.key.opens_card() && map.paints_tooltip_target(open) {
            if self
                .position
                .is_some_and(|cell| map.card_at(cell.0, cell.1))
            {
                self.left = None;
                return;
            }
            if self.left.is_some() {
                return;
            }
        }
        self.open = None;
        self.left = None;
        self.redraw_after_publish = true;
    }

    pub(super) fn take_redraw_after_publish(&mut self) -> bool {
        std::mem::take(&mut self.redraw_after_publish)
    }
}

#[cfg(test)]
mod tests;
