//! The one-time hint this Client shows on its status line, and the facts its host decides by: whether
//! the person used the Client, whether the last frame had room for a hint, and which page the person
//! opened. The host counts the days of use and claims a hint before it shows one here.

// module-layer: state

use crate::one_time_hint::OneTimeHint;

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct OneTimeHints {
    desktop_app_missing: bool,
    used: bool,
    room: bool,
    shown: Option<OneTimeHint>,
    opened: Option<OneTimeHint>,
}

impl OneTimeHints {
    /// Follows whether the desktop app would be new to this computer; true when what shows changed.
    pub fn observe_desktop_app(&mut self, missing: bool) -> bool {
        if self.desktop_app_missing == missing {
            return false;
        }
        self.desktop_app_missing = missing;
        if !missing && self.shown == Some(OneTimeHint::DesktopApp) {
            self.shown = None;
        }
        true
    }

    /// Whether this computer could run the desktop app and has none, so Orchbee offers it.
    pub(crate) const fn desktop_app_missing(&self) -> bool {
        self.desktop_app_missing
    }

    /// The person typed or clicked.
    pub(crate) const fn record_use(&mut self) {
        self.used = true;
    }

    /// Whether the person typed or clicked since the last call.
    pub const fn take_use(&mut self) -> bool {
        std::mem::replace(&mut self.used, false)
    }

    /// A frame that painted this state had a free status line with room for any hint, or had not.
    pub(crate) const fn drawn(&mut self, room: bool) {
        self.room = room;
    }

    /// Whether a hint that shows now would be on the next frame.
    pub const fn has_room(&self) -> bool {
        self.room
    }

    /// Shows `hint`, which its host has claimed.
    pub const fn show(&mut self, hint: OneTimeHint) {
        self.shown = Some(hint);
    }

    /// The hint this Client shows, though a frame may have no room for it.
    pub const fn shown(&self) -> Option<OneTimeHint> {
        self.shown
    }

    /// Takes the hint away for good.
    pub const fn close(&mut self) {
        self.shown = None;
    }

    /// The person opened the page of `hint` by any route, which its hint has nothing to add to.
    pub(crate) fn open(&mut self, hint: OneTimeHint) {
        self.opened = Some(hint);
        if self.shown == Some(hint) {
            self.shown = None;
        }
    }

    /// The hint whose page the person opened since the last call.
    pub const fn take_opened(&mut self) -> Option<OneTimeHint> {
        self.opened.take()
    }
}
