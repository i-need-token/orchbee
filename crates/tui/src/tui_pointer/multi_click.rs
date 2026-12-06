//! Multi-click recognition for an owner whose click redraws the target it clicked.
//!
//! `docs/tui/mouse-input.md` defines one multi-click: the same target, the same cell and a bounded
//! interval. The generic interaction owner compares exact painted fingerprints, which a redraw
//! replaces; an owner that names its target by an identity surviving that redraw recognizes the
//! clicks of one multi-click here.

use orchbee_client_exchange::time::Instant;

use crate::terminal_events::{MouseAction, MouseEvent};

/// The clicks of one owner. A click repeats the click before it when its press is the next press,
/// a plain primary one on the cell that click was released on at most
/// [`super::DOUBLE_CLICK_INTERVAL`] after that release, and it lands on the same target. Any other
/// press, cell or target, or a later press, starts a new sequence.
#[derive(Debug)]
pub(crate) struct MultiClick<T> {
    /// The last click: its target, release cell and release time, until the next press.
    last: Option<(T, (u16, u16), Instant)>,
    /// The target of the click the current press can repeat.
    repeating: Option<T>,
}

impl<T> Default for MultiClick<T> {
    fn default() -> Self {
        Self {
            last: None,
            repeating: None,
        }
    }
}

impl<T: Eq> MultiClick<T> {
    /// Notes each mouse event the owner receives, before any click it completes.
    pub(crate) fn observe(&mut self, event: MouseEvent, at: Instant) {
        if event.action != MouseAction::Press {
            return;
        }
        // Every press takes the last click: only the press right after it can repeat it.
        self.repeating = self
            .last
            .take()
            .and_then(|(target, released, released_at)| {
                (super::plain_primary_press(event)
                    && released == (event.column, event.row)
                    && at.saturating_duration_since(released_at) <= super::DOUBLE_CLICK_INTERVAL)
                    .then_some(target)
            });
    }

    /// Records the click on `target` that a release at `cell` completed at `at`, and answers
    /// whether it repeats the click before it.
    pub(crate) fn click(&mut self, target: T, cell: (u16, u16), at: Instant) -> bool {
        let repeats = self.repeating.take().is_some_and(|last| last == target);
        self.last = Some((target, cell, at));
        repeats
    }

    /// Starts a new sequence, as a click on another kind of target or the owner's closing does.
    pub(crate) fn clear(&mut self) {
        self.last = None;
        self.repeating = None;
    }
}
