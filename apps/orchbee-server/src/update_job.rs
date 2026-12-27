//! The automatic-update job as admitted Clients see it: whether this Server runs one, whether a run
//! is queued or running and where a running one stands, how the last run ended, and the newer
//! version a run that only checked found. The automatic-update schedule runs every run, requested
//! or scheduled, on its own thread, so a Client's `workbench.update-check` only queues a run and
//! wakes that thread; it never runs the helper, waits for it, or touches the store. Each answer is
//! read under one lock and returns at once, so a Client connection's serial requests never wait on
//! a run.
use orchbee_workbench_protocol::{UpdateCheckAction, UpdateCheckFinish, UpdateCheckOutcome};
use std::sync::{Condvar, Mutex, PoisonError};

/// The shared job state, created before the Session admits Clients. A poisoned lock reads as
/// stopped, so a broken owner never starts a run and every Client sees the job as unavailable.
#[derive(Default)]
pub(crate) struct UpdateJob {
    state: Mutex<State>,
    changed: Condvar,
}

#[derive(Default)]
struct State {
    /// The Server schedules nothing, or its schedule stopped or ended. Until the Server decides, a
    /// request waits for the schedule to start.
    ended: bool,
    /// The run Clients asked for that has not started yet, the further-reaching one when they
    /// asked for both.
    requested: Option<Request>,
    /// How far the running run goes and where it stands; `None` while no run runs.
    running: Option<(Reach, Stage)>,
    /// How the last run ended, its failure named by the phase it ended in.
    last: Option<UpdateCheckFinish>,
    /// The newer version a run that only checked left on the feed. A run that fails afterwards
    /// changes nothing about it; one that finds nothing newer, or brings a version, ends it.
    available: Option<String>,
}

/// How far a run goes once the feed names a newer version.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Reach {
    /// It remembers the version and downloads nothing.
    Check,
    /// It downloads and stages the version.
    Install,
}

/// A run a Client asked for.
#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) enum Request {
    /// The run a scheduled moment would make now, which `update.automatic` decides on.
    AsScheduled,
    /// A run that installs, whatever `update.automatic` says.
    Install,
}

/// Where a running run stands, as its helper last reported it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Stage {
    /// No download or install has started: the run reads the feed and the store.
    Checking,
    /// The run downloads `version`, `received_bytes` of the `total_bytes` its archives hold.
    Downloading {
        version: String,
        received_bytes: u64,
        total_bytes: u64,
    },
    /// The run has downloaded everything it needs and installs `version`.
    Installing { version: String },
}

impl Stage {
    fn outcome(&self) -> UpdateCheckOutcome {
        match self {
            Self::Checking => UpdateCheckOutcome::Checking {},
            Self::Downloading {
                version,
                received_bytes,
                total_bytes,
            } => UpdateCheckOutcome::Downloading {
                version: version.clone(),
                received_bytes: *received_bytes,
                total_bytes: *total_bytes,
            },
            Self::Installing { version } => UpdateCheckOutcome::Installing {
                version: version.clone(),
            },
        }
    }
}

/// What woke the schedule.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Wake {
    /// The scheduled moment came.
    Due,
    /// A Client asked for a run now.
    Requested(Request),
}

impl UpdateJob {
    /// No run happens from now on: the Server schedules nothing, or its schedule stopped or ended.
    /// A queued request is dropped, and Clients read the job as unavailable.
    pub(crate) fn end(&self) {
        let mut state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        state.ended = true;
        state.requested = None;
        state.running = None;
        self.changed.notify_all();
    }

    /// Answers one admitted Client's request, and the newer version a run that only checked found.
    /// With `phases` a running run answers where it stands and a failure names its phase; without
    /// it the answer is the one a Client of `update-check` alone reads. Only with `available` does
    /// a Client hear of that version, or of the run that found it: another one reads of no run
    /// rather than of one that found the store up to date.
    pub(crate) fn answer(
        &self,
        action: UpdateCheckAction,
        phases: bool,
        available: bool,
    ) -> (UpdateCheckOutcome, Option<String>) {
        let Ok(mut state) = self.state.lock() else {
            return (UpdateCheckOutcome::Unavailable {}, None);
        };
        if state.ended {
            return (UpdateCheckOutcome::Unavailable {}, None);
        }
        let asked = match action {
            UpdateCheckAction::Read => None,
            UpdateCheckAction::Check => Some(Request::AsScheduled),
            UpdateCheckAction::Start => Some(Request::Install),
        };
        // A running run serves every request it goes far enough for.
        let served = match state.running {
            Some((Reach::Install, _)) => Some(Request::Install),
            Some((Reach::Check, _)) => Some(Request::AsScheduled),
            None => None,
        };
        if asked > served && asked > state.requested {
            state.requested = asked;
            self.changed.notify_all();
        }
        let outcome = if state.requested.is_some() {
            UpdateCheckOutcome::Checking {}
        } else if let Some((_, stage)) = &state.running {
            if phases {
                stage.outcome()
            } else {
                UpdateCheckOutcome::Checking {}
            }
        } else {
            match state.last {
                None => UpdateCheckOutcome::Idle {},
                Some(UpdateCheckFinish::Available) if !available => UpdateCheckOutcome::Idle {},
                Some(result) => UpdateCheckOutcome::Finished {
                    result: if phases {
                        result
                    } else {
                        result.without_phases()
                    },
                },
            }
        };
        (outcome, state.available.clone().filter(|_| available))
    }
}

/// The schedule's side.
impl UpdateJob {
    /// Whether the schedule was told to stop; a running helper is ended at its next check.
    pub(crate) fn stopped(&self) -> bool {
        self.state.lock().map_or(true, |state| state.ended)
    }

    /// A run that goes as far as `reach` starts; it serves a request queued before it, so a request
    /// never adds a second run, except one for an install, which a run that only checks leaves
    /// queued.
    pub(crate) fn begin(&self, reach: Reach) {
        if let Ok(mut state) = self.state.lock() {
            if reach == Reach::Install || state.requested == Some(Request::AsScheduled) {
                state.requested = None;
            }
            state.running = Some((reach, Stage::Checking));
        }
    }

    /// The running run reported that it stands at `stage`.
    pub(crate) fn advance(&self, stage: Stage) {
        if let Ok(mut state) = self.state.lock()
            && let Some((_, running)) = state.running.as_mut()
        {
            *running = stage;
        }
    }

    /// Where the running run stands, or `None` while no run runs.
    pub(crate) fn stage(&self) -> Option<Stage> {
        self.state
            .lock()
            .ok()
            .and_then(|state| state.running.as_ref().map(|(_, stage)| stage.clone()))
    }

    /// The run that [`Self::begin`] started ended this way, with the newer version it left on the
    /// feed when it only checked.
    pub(crate) fn finish(&self, result: UpdateCheckFinish, available: Option<String>) {
        if let Ok(mut state) = self.state.lock() {
            state.running = None;
            state.last = Some(result);
            if matches!(
                result,
                UpdateCheckFinish::Available
                    | UpdateCheckFinish::UpToDate
                    | UpdateCheckFinish::Installed
            ) {
                state.available = available;
            }
        }
    }

    /// Waits until `due` or a Client's request, whichever comes first, and answers which; `None`
    /// once the schedule stopped. A request that arrived earlier answers at once.
    pub(crate) fn wait_until(&self, due: std::time::Instant) -> Option<Wake> {
        let Ok(mut state) = self.state.lock() else {
            return None;
        };
        loop {
            if state.ended {
                return None;
            }
            if let Some(request) = state.requested {
                return Some(Wake::Requested(request));
            }
            let now = std::time::Instant::now();
            if now >= due {
                return Some(Wake::Due);
            }
            state = match self.changed.wait_timeout(state, due - now) {
                Ok((state, _)) => state,
                Err(_) => return None,
            };
        }
    }
}

#[cfg(test)]
mod tests;
