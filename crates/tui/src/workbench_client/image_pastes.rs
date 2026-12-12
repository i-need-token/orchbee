//! Image pastes on their way to their terminal's machine, oldest first: the terminal each goes to,
//! when its image began to arrive, and the image once read. One travels at a time, so one
//! terminal's pastes keep their order; the status says an image is on its way once the oldest has
//! taken a second, as the window's does.

// module-layer: state

use std::collections::VecDeque;
use std::time::Duration;

use orchbee_client_exchange::time::Instant;

use super::image_transfer::ImageTransfer;
use crate::workbench_state::PaneRef;

/// A paste that has not settled by then shows that it is still on its way.
const SLOW_PASTE: Duration = Duration::from_secs(1);
/// Read images that wait for the one travelling, at most; a paste past them is refused, so the
/// images held stay bounded.
const WAITING_LIMIT: usize = 4;

struct Paste {
    pane: PaneRef,
    began: Instant,
    image: Option<ImageTransfer>,
}

#[derive(Default)]
pub(super) struct ImagePastes {
    pastes: VecDeque<Paste>,
    travelling: bool,
    /// Whether the status says an image is on its way, as the last tick decided.
    shown: bool,
}

impl ImagePastes {
    /// The image pasted into `pane` began to arrive at `now`.
    pub(super) fn begin(&mut self, pane: PaneRef, now: Instant) {
        self.pastes.push_back(Paste {
            pane,
            began: now,
            image: None,
        });
    }

    /// The image for the paste into `pane` arrived. False when too many wait already; the paste
    /// is then gone.
    pub(super) fn arrived(&mut self, pane: PaneRef, image: ImageTransfer, now: Instant) -> bool {
        let position = self
            .pastes
            .iter()
            .rposition(|paste| paste.pane == pane && paste.image.is_none());
        let waiting = self
            .pastes
            .iter()
            .filter(|paste| paste.image.is_some())
            .count()
            .saturating_sub(usize::from(self.travelling));
        if waiting >= WAITING_LIMIT {
            if let Some(position) = position {
                self.pastes.remove(position);
            }
            return false;
        }
        match position.and_then(|position| self.pastes.get_mut(position)) {
            Some(paste) => paste.image = Some(image),
            None => self.pastes.push_back(Paste {
                pane,
                began: now,
                image: Some(image),
            }),
        }
        true
    }

    /// The paste into `pane` brought no image.
    pub(super) fn not_read(&mut self, pane: &PaneRef) {
        if let Some(position) = self
            .pastes
            .iter()
            .rposition(|paste| &paste.pane == pane && paste.image.is_none())
        {
            self.pastes.remove(position);
        }
    }

    /// The image to send next, once none travels and the oldest paste has its image.
    pub(super) fn next(&mut self) -> Option<(PaneRef, ImageTransfer)> {
        if self.travelling {
            return None;
        }
        let paste = self.pastes.front_mut()?;
        let image = paste.image.clone()?;
        self.travelling = true;
        Some((paste.pane.clone(), image))
    }

    /// The image that travelled has settled, or never set off.
    pub(super) fn settled(&mut self) {
        if std::mem::take(&mut self.travelling) {
            self.pastes.pop_front();
        }
    }

    pub(super) const fn travelling(&self) -> bool {
        self.travelling
    }

    /// Decides at `now` whether the status says an image is on its way: once the oldest paste
    /// has taken a second. Returns whether that changed.
    pub(super) fn tick(&mut self, now: Instant) -> bool {
        let shown = self
            .pastes
            .front()
            .is_some_and(|paste| now >= paste.began + SLOW_PASTE);
        std::mem::replace(&mut self.shown, shown) != shown
    }

    pub(super) const fn shown(&self) -> bool {
        self.shown
    }

    /// When the status next changes by time alone.
    pub(super) fn wake(&self, now: Instant) -> Option<Instant> {
        let shown = self.pastes.front()?.began + SLOW_PASTE;
        (shown > now).then_some(shown)
    }

    pub(super) fn clear(&mut self) {
        self.pastes.clear();
        self.travelling = false;
        self.shown = false;
    }
}
