//! What Clients did to restored terminals while resumes are pending: the first Client view of this
//! Server lifetime, which terminals a Client viewed, and when each last received Client input; and
//! the retried candidates waiting for the running driver. Notes are taken while the noting path
//! holds the coordinator lock, and the driver's final check reads them under the same lock, so an
//! input either precedes a delivery's admission or follows its send. A run ends in the same
//! critical section that finds no retried candidate waiting, so each one either joins the running
//! driver or starts the next run. The state lock is a leaf: nothing is acquired while it is held.
//! It does not decide delivery.
use super::Admitted;
use crate::{
    local_terminal_service::controller_connection::ControlTarget, session_coordinator::Resuming,
    terminal_coordinator::BindingViewerTarget,
};
use orchbee_workbench_protocol::TerminalPresentationId;
use std::{
    collections::{BTreeMap, BTreeSet, VecDeque},
    sync::{Condvar, Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};

#[derive(Default)]
struct State {
    /// Notes are kept only between the driver's start and its end.
    active: bool,
    /// The last run ended, so what is pending still stays so until the next one.
    ended: bool,
    stop: bool,
    first_view: Option<Instant>,
    viewed: BTreeSet<ControlTarget>,
    /// When Client input last reached each terminal.
    inputs: BTreeMap<ControlTarget, Instant>,
    /// The Presentations whose shell has started for so long that their Agent is no longer said to
    /// come back.
    late: BTreeSet<TerminalPresentationId>,
    /// Retried candidates for the running driver, in Retry order and one of each Presentation.
    retried: VecDeque<Admitted>,
}

/// Where a retried candidate goes.
pub(super) enum Offer {
    /// The running driver takes it after its current work.
    Queued,
    /// No driver runs: notes are kept from now, and the caller starts a run with it.
    Start(Admitted),
    /// The Server is stopping; the reference stays pending for the final checkpoint.
    Refused,
}

/// What the running driver does next.
pub(super) enum Next {
    /// The Server is stopping.
    Stopped,
    /// This retried candidate joins it.
    Joined(Admitted),
    /// The look it waits for is due.
    Due,
    /// It waits for nothing, which ends the run: notes stop, and the next Retry starts a new one.
    Ended,
}

#[derive(Default)]
pub(super) struct Signals {
    state: Mutex<State>,
    changed: Condvar,
}

impl Signals {
    /// Every update is one assignment or insertion, so a poisoned state is still consistent.
    fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Starts keeping notes, unless a stop already arrived.
    pub(super) fn activate(&self) -> bool {
        let mut state = self.state();
        state.active = !state.stop;
        state.ended = state.stop;
        state.active
    }

    /// Stops keeping notes and drops what was noted. Returns the retried candidates no run will
    /// attempt; their references stay pending.
    pub(super) fn finish(&self) -> usize {
        let mut state = self.state();
        Self::end(&mut state);
        std::mem::take(&mut state.retried).len()
    }

    fn end(state: &mut State) {
        state.active = false;
        state.ended = true;
        state.viewed.clear();
        state.inputs.clear();
        state.late.clear();
    }

    /// What is pending and still to be typed: all of it, also before the first run started, but
    /// what is late, and nothing once the last run ended.
    pub(super) fn resuming(&self) -> Resuming {
        let state = self.state();
        if state.ended {
            Resuming::default()
        } else {
            Resuming::all_but(state.late.clone())
        }
    }

    /// The shell of `presentation` starts for so long that its Agent is no longer said to come
    /// back.
    pub(super) fn note_late(&self, presentation: &TerminalPresentationId) {
        let mut state = self.state();
        if state.active && !state.late.contains(presentation) {
            state.late.insert(presentation.clone());
        }
    }

    /// Hands a retried candidate to the running driver, or starts keeping notes for a new run. It
    /// takes the place of one that waits for the same Presentation, whose terminal it replaced.
    pub(super) fn offer(&self, candidate: Admitted) -> Offer {
        let mut state = self.state();
        if state.stop {
            return Offer::Refused;
        }
        let presentation = &candidate.candidate.presentation;
        state.late.remove(presentation);
        if state.active {
            state
                .retried
                .retain(|other| other.candidate.presentation != *presentation);
            state.retried.push_back(candidate);
            self.changed.notify_all();
            Offer::Queued
        } else {
            state.active = true;
            state.ended = false;
            Offer::Start(candidate)
        }
    }

    /// Whether a retried candidate of `presentation` waits for the running driver.
    pub(super) fn rejoins(&self, presentation: &TerminalPresentationId) -> bool {
        (self.state().retried.iter()).any(|waiting| waiting.candidate.presentation == *presentation)
    }

    /// Waits until `due`, unless a stop or a retried candidate comes first; without anything due
    /// the run ends here.
    pub(super) fn next(&self, due: Option<Instant>) -> Next {
        let mut state = self.state();
        loop {
            if state.stop {
                return Next::Stopped;
            }
            if let Some(joined) = state.retried.pop_front() {
                return Next::Joined(joined);
            }
            let Some(due) = due else {
                Self::end(&mut state);
                return Next::Ended;
            };
            let Some(wait) = due
                .checked_duration_since(Instant::now())
                .filter(|wait| !wait.is_zero())
            else {
                return Next::Due;
            };
            state = self
                .changed
                .wait_timeout(state, wait)
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        }
    }

    pub(super) fn stop(&self) {
        self.state().stop = true;
        self.changed.notify_all();
    }

    pub(super) fn note_view(&self, target: BindingViewerTarget) {
        let mut state = self.state();
        if state.active {
            state.first_view.get_or_insert_with(Instant::now);
            state.viewed.insert(ControlTarget::from(target));
            self.changed.notify_all();
        }
    }

    pub(super) fn note_input(&self, target: BindingViewerTarget) {
        let mut state = self.state();
        if state.active {
            (state.inputs).insert(ControlTarget::from(target), Instant::now());
        }
    }

    pub(super) fn viewed(&self, target: BindingViewerTarget) -> bool {
        self.state().viewed.contains(&ControlTarget::from(target))
    }

    /// When Client input last reached `target`.
    pub(super) fn input(&self, target: BindingViewerTarget) -> Option<Instant> {
        (self.state().inputs)
            .get(&ControlTarget::from(target))
            .copied()
    }

    /// Waits for the first Client view, then until `settle` has passed since it. False when a stop
    /// arrives first.
    pub(super) fn wait_for_view(&self, settle: Duration) -> bool {
        let mut state = self.state();
        loop {
            if state.stop {
                return false;
            }
            let wait = match state.first_view {
                None => Duration::from_secs(3600),
                Some(viewed) => match (viewed + settle).checked_duration_since(Instant::now()) {
                    Some(wait) if !wait.is_zero() => wait,
                    _ => return true,
                },
            };
            state = self
                .changed
                .wait_timeout(state, wait)
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        }
    }
}
