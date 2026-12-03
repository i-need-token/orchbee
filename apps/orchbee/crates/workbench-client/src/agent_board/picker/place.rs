//! Where a picked start opens: the places one picker offers and the `Tab` cycle through them.
//!
//! The offer is fixed when the picker opens, from the focused Panel, the Session's handshake
//! answer and the machine each place's terminal runs on at that moment; the machines are read
//! again before each key or click. The automatic place is the first available one, so nothing is
//! asked unless the person cycles.

use orchbee_workbench_protocol::WorkbenchPanelId;

use super::super::start::StartPlace;
use crate::session_capabilities::SessionAction;

/// The places a picker offers, in cycle order: this Panel, a new Tab, the two splits, then a new
/// worktree.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Places {
    /// The focused Panel while it may be an idle shell at an empty prompt.
    idle: Option<WorkbenchPanelId>,
    /// Whether a Panel is focused, so a split has a Panel to split.
    focused: bool,
    /// Whether the current Project can create a worktree now, by the New Worktree form's own rule.
    worktree: bool,
    /// Whether the Session can type a start line at a confirmed prompt. Without it this Panel is
    /// still offered, but unavailable.
    typed: bool,
    elsewhere: Elsewhere,
}

/// The places whose terminal runs on another machine than this computer, where remote nodes run.
/// Each is still offered, but unavailable. A new Worktree's Workspace runs on this computer, so it
/// is never one of them.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct Elsewhere {
    /// This Panel's main terminal, which a start here types into.
    pub(crate) this_panel: bool,
    /// A new Tab of the current Workspace, on that Workspace's machine.
    pub(crate) new_tab: bool,
    /// A split of the focused Panel, on its Tab's machine.
    pub(crate) split: bool,
}

/// Why an offered place starts nothing.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Unavailable {
    /// The Session lacks the action the place needs.
    Session(SessionAction),
    /// The place's terminal runs on another machine, whose installed Agents nothing reads yet, so
    /// the picker lists none of this computer's there.
    OtherMachine,
}

impl Places {
    /// The Client cannot see the prompt itself, so the focused Panel counts as idle unless an
    /// Agent is known to hold it or one of this Client's starts still guards it; the Host's
    /// prompt gate decides when a typed command is sent.
    pub(crate) fn new(
        focus: Option<&WorkbenchPanelId>,
        busy: impl Fn(&WorkbenchPanelId) -> bool,
    ) -> Self {
        Self {
            idle: focus.filter(|panel| !busy(panel)).cloned(),
            focused: focus.is_some(),
            worktree: false,
            typed: true,
            elsewhere: Elsewhere::default(),
        }
    }

    /// Offers New Worktree too, last, when `available`.
    #[must_use]
    pub(crate) const fn with_worktree(mut self, available: bool) -> Self {
        self.worktree = available;
        self
    }

    /// Marks this Panel unavailable unless the Session serves
    /// [`SessionAction::StartInThisPanel`].
    #[must_use]
    pub(crate) const fn with_typed_start(mut self, served: bool) -> Self {
        self.typed = served;
        self
    }

    /// Marks the places `elsewhere` names unavailable.
    #[must_use]
    pub(crate) const fn with_elsewhere(mut self, elsewhere: Elsewhere) -> Self {
        self.elsewhere = elsewhere;
        self
    }

    /// Why an offered `place` starts nothing, if it does not. Another machine comes first, since
    /// the picker then lists nothing for the place.
    pub(crate) const fn unavailable(&self, place: &StartPlace) -> Option<Unavailable> {
        match place {
            StartPlace::ThisPanel(_) if self.elsewhere.this_panel => {
                Some(Unavailable::OtherMachine)
            }
            StartPlace::ThisPanel(_) if !self.typed => {
                Some(Unavailable::Session(SessionAction::StartInThisPanel))
            }
            StartPlace::NewTab if self.elsewhere.new_tab => Some(Unavailable::OtherMachine),
            StartPlace::SplitRight | StartPlace::SplitDown if self.elsewhere.split => {
                Some(Unavailable::OtherMachine)
            }
            _ => None,
        }
    }

    pub(crate) fn offered(&self) -> Vec<StartPlace> {
        let mut places = Vec::with_capacity(5);
        places.extend(self.idle.clone().map(StartPlace::ThisPanel));
        places.push(StartPlace::NewTab);
        if self.focused {
            places.extend([StartPlace::SplitRight, StartPlace::SplitDown]);
        }
        if self.worktree {
            places.push(StartPlace::NewWorktree);
        }
        places
    }

    /// The first available place before a new Worktree, otherwise a new Tab. A new Worktree opens
    /// its form first, so only cycling chooses it.
    pub(crate) fn automatic(&self) -> StartPlace {
        self.offered()
            .into_iter()
            .filter(|place| *place != StartPlace::NewWorktree)
            .find(|place| self.unavailable(place).is_none())
            .unwrap_or(StartPlace::NewTab)
    }

    /// The place after `current`, wrapping; `forward` is `Tab`, otherwise `Shift+Tab`.
    pub(crate) fn next(&self, current: &StartPlace, forward: bool) -> StartPlace {
        let offered = self.offered();
        let len = offered.len();
        let index = offered
            .iter()
            .position(|place| place == current)
            .unwrap_or(0);
        let next = if forward {
            (index + 1) % len
        } else {
            (index + len - 1) % len
        };
        offered[next].clone()
    }
}
