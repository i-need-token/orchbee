//! What an Agent's row in the sidebar shows at its end beside its title, one choice for all rows,
//! and the wall clock that says how long an Agent has been in its state. The host keeps the choice
//! for the computer: it hands over the kept one and takes each part the person switches.

// module-layer: state

use crate::client_actions::RowEndPart;

const MINUTE: u64 = 60_000;
/// How far the wall clock runs before the times on screen are said again.
const SAY_AGAIN: u64 = 20_000;

/// Which parts a row shows at its end; the default is the title alone.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct RowEnd {
    /// How long the Agent has been in its state.
    pub time: bool,
    /// Which Agent it is.
    pub agent: bool,
}

impl RowEnd {
    pub const fn shows(self, part: RowEndPart) -> bool {
        match part {
            RowEndPart::Time => self.time,
            RowEndPart::Agent => self.agent,
        }
    }

    pub const fn set(&mut self, part: RowEndPart, shown: bool) {
        match part {
            RowEndPart::Time => self.time = shown,
            RowEndPart::Agent => self.agent = shown,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct SidebarRows {
    end: RowEnd,
    /// The parts the person switched since the host last took them.
    switched: RowEnd,
    /// The wall clock the painted times are read against, in Unix milliseconds.
    clock: Option<u64>,
    /// The clock moved on since the last frame was asked for.
    clock_moved: bool,
}

impl SidebarRows {
    /// What every Agent's row shows at its end now.
    pub const fn end(&self) -> RowEnd {
        self.end
    }

    /// Shows `part` at the end of every Agent's row, or hides it there.
    pub(crate) const fn toggle(&mut self, part: RowEndPart) {
        self.end.set(part, !self.end.shows(part));
        self.switched.set(part, true);
    }

    /// The parts the person switched since the last call, each with whether rows show it now.
    pub fn take_switched(&mut self) -> Vec<(RowEndPart, bool)> {
        let switched = std::mem::take(&mut self.switched);
        RowEndPart::ALL
            .into_iter()
            .filter(|part| switched.shows(*part))
            .map(|part| (part, self.end.shows(part)))
            .collect()
    }

    /// Takes on the choice the computer keeps, except for a part the person has switched since;
    /// true when rows change.
    pub fn adopt(&mut self, kept: RowEnd) -> bool {
        let before = self.end;
        for part in RowEndPart::ALL {
            if !self.switched.shows(part) {
                self.end.set(part, kept.shows(part));
            }
        }
        self.end != before
    }

    /// Follows the host's wall clock.
    pub(crate) fn observe_clock(&mut self, unix_millis: Option<u64>) {
        let due = match (self.clock, unix_millis) {
            (Some(said), Some(now)) => now.abs_diff(said) >= SAY_AGAIN,
            (said, now) => said != now,
        };
        if due {
            self.clock = unix_millis;
            self.clock_moved = true;
        }
    }

    /// Whether the times on screen are to be said again, once for each step of the clock.
    pub(crate) const fn take_clock_step(&mut self) -> bool {
        std::mem::replace(&mut self.clock_moved, false)
    }

    /// How long a state that began at `since`, in Unix milliseconds, has lasted, in its largest
    /// whole unit: `12m`, `2h` or `3d`. Nothing for the first minute, when the state itself is the
    /// news.
    pub(crate) fn lasted(&self, since: Option<u64>) -> Option<String> {
        let minutes = self.clock?.checked_sub(since?)? / MINUTE;
        match (minutes / (24 * 60), minutes / 60, minutes) {
            (0, 0, 0) => None,
            (0, 0, minutes) => Some(format!("{minutes}m")),
            (0, hours, _) => Some(format!("{hours}h")),
            (days, _, _) => Some(format!("{days}d")),
        }
    }
}
