//! The stops a person made while no Worker of a remote node served its terminals, and those of
//! terminals a change of machine replaced. A Close published while no Worker served leaves its
//! terminal running on the machine, and the Session records its stop; the node's next Worker ends
//! each recorded terminal before it serves the Session, and a serving Worker ends those recorded
//! since, as a Close ends one: asked to end, forced once its grace passes, then disposed and
//! forgotten, and its binding retires. A stop a Worker does not finish stays recorded for the
//! Worker that serves next.
use std::{
    thread,
    time::{Duration, Instant},
};

use orchbee_capability_node_protocol::{
    LifecycleHostFailure, LifecycleTerminalPhase, TerminalId, TerminalLifecycleAction as Action,
    TerminalLifecycleOutcome as Outcome,
};

use super::{LocalTerminalService, lease_expiry, placement};
use crate::{
    terminal_coordinator::{RecordedStop, WorkerPlacement},
    worker_obcn_carrier::{WorkerOperationRequest, WorkerOperationResult, WorkerRequestHandle},
};

/// How long one turn may take to carry out the stops of a node's Worker.
const CARRY_OUT: Duration = Duration::from_secs(15);
/// How long a terminal asked to end has before it is forced, as a Close allows it.
const GRACE: Duration = Duration::from_secs(5);
/// The first wait before a terminal asked to end is observed again, doubling up to
/// [`OBSERVATION_MOST`]: a shell at its prompt ends within about 50 ms.
const OBSERVATION_FIRST: Duration = Duration::from_millis(50);
const OBSERVATION_MOST: Duration = Duration::from_secs(1);
/// The most lifecycle steps one stop sends, the most one attempt of a Close may.
const STEPS: u8 = 32;

/// Where one recorded stop stands.
#[derive(Clone, Copy)]
enum Stage {
    /// Observed next, and asked to end if it still runs.
    Observe,
    /// Asked to end; forced if it still runs at `grace`.
    Asked { grace: Instant },
    /// Forced; observed until it ended.
    Forced,
    /// Disposed, and its binding retired.
    Ended,
    /// Left recorded for the node's next Worker.
    Unfinished,
}

/// One recorded stop being carried out: its steps so far and when it is observed next.
struct Carried {
    stop: RecordedStop,
    ordinal: u8,
    stage: Stage,
    next: Instant,
    wait: Duration,
}

impl Carried {
    const fn waiting(&self) -> bool {
        matches!(
            self.stage,
            Stage::Observe | Stage::Asked { .. } | Stage::Forced
        )
    }
}

impl LocalTerminalService {
    /// Carries out on `handle`'s Worker, within 15 seconds, the recorded stops of the terminals
    /// whose bindings `held` holds, but those of `skip`, that no earlier turn tried on that Worker:
    /// `held` is the Worker it adopted them from, before it serves, or that Worker itself. Returns
    /// whether each stop it tried ended.
    pub(crate) fn carry_out_recorded_stops(
        &self,
        handle: &WorkerRequestHandle,
        held: WorkerPlacement,
        skip: &[TerminalId],
    ) -> bool {
        let deadline = Instant::now() + CARRY_OUT;
        let Some(worker) = placement(Some(handle)) else {
            return false;
        };
        let Ok(claimed) = self
            .coordinator
            .lock()
            .map(|mut coordinator| coordinator.claim_recorded_stops(held, worker, skip))
        else {
            return false;
        };
        let now = Instant::now();
        let mut stops: Vec<Carried> = claimed
            .into_iter()
            .map(|stop| Carried {
                stop,
                ordinal: 0,
                stage: Stage::Observe,
                next: now,
                wait: OBSERVATION_FIRST,
            })
            .collect();
        // Every terminal is asked to end before any is waited on, so the stops share one grace.
        loop {
            let now = Instant::now();
            for carried in stops
                .iter_mut()
                .filter(|carried| carried.waiting() && carried.next <= now)
            {
                self.advance(handle, carried);
            }
            let Some(next) = stops
                .iter()
                .filter(|carried| carried.waiting())
                .map(|carried| carried.next)
                .min()
            else {
                break;
            };
            if next >= deadline {
                break;
            }
            thread::sleep(next.saturating_duration_since(Instant::now()));
        }
        stops
            .iter()
            .all(|carried| matches!(carried.stage, Stage::Ended))
    }

    /// Carries out the recorded stops each serving Worker has not tried yet, such as one a Close
    /// published while that Worker's node returned leaves, or one of a terminal a change of
    /// machine replaced; a stop to carry out holds the maintenance turn up to 15 seconds.
    pub(super) fn recorded_stops_turn(&self) {
        let handles = match self.workers.lock() {
            Ok(workers) => workers.serving_handles(),
            Err(_) => return,
        };
        for handle in handles {
            if let Some(worker) = placement(Some(&handle)) {
                self.carry_out_recorded_stops(&handle, worker, &[]);
            }
        }
    }

    /// Observes `carried`'s terminal and takes its next step.
    fn advance(&self, handle: &WorkerRequestHandle, carried: &mut Carried) {
        carried.stage = match self.ended(handle, carried) {
            None => Stage::Unfinished,
            Some(true) => self.dispose(handle, carried),
            Some(false) => match carried.stage {
                Stage::Observe => {
                    if accepted(
                        self.step(handle, carried, Action::Terminate),
                        Outcome::TerminateAccepted,
                    ) {
                        carried.wait = OBSERVATION_FIRST;
                        Stage::Asked {
                            grace: Instant::now() + GRACE,
                        }
                    } else {
                        Stage::Unfinished
                    }
                }
                Stage::Asked { grace } if Instant::now() >= grace => {
                    if accepted(
                        self.step(handle, carried, Action::Force),
                        Outcome::ForceAccepted,
                    ) {
                        carried.wait = OBSERVATION_FIRST;
                        Stage::Forced
                    } else {
                        Stage::Unfinished
                    }
                }
                waiting => waiting,
            },
        };
        carried.next = Instant::now() + carried.wait;
        if let Stage::Asked { grace } = carried.stage {
            carried.next = carried.next.min(grace);
        }
        carried.wait = (carried.wait * 2).min(OBSERVATION_MOST);
    }

    /// Whether `carried`'s terminal ended, or is gone from its Worker's inventory; `None` when the
    /// Worker does not say.
    fn ended(&self, handle: &WorkerRequestHandle, carried: &mut Carried) -> Option<bool> {
        let mut cursor = None;
        loop {
            let (target, next) =
                match self.step(handle, carried, Action::InventoryPage { cursor })? {
                    Outcome::TargetObserved(target) => (target, None),
                    Outcome::InventoryPage(page) => (page.target, page.next_cursor),
                    _ => return None,
                };
            match target {
                Some(observed) => {
                    return Some(matches!(
                        observed.phase,
                        LifecycleTerminalPhase::AwaitingStart
                            | LifecycleTerminalPhase::Exited { .. }
                            | LifecycleTerminalPhase::Failed
                    ));
                }
                None if next.is_some() => cursor = next,
                None => return Some(true),
            }
        }
    }

    /// Disposes `carried`'s ended terminal, has its Worker forget it, and retires its binding.
    fn dispose(&self, handle: &WorkerRequestHandle, carried: &mut Carried) -> Stage {
        if self.step(handle, carried, Action::Dispose) != Some(Outcome::Disposed) {
            return Stage::Unfinished;
        }
        self.settle_observation_disposed(carried.stop.target());
        // Its Close published before the stop was recorded, so nothing the Session holds names the
        // terminal again; a Worker that does not forget it now is told once it serves.
        let retired = self.step(handle, carried, Action::Retire) == Some(Outcome::Retired);
        let released = self
            .coordinator
            .lock()
            .is_ok_and(|mut coordinator| coordinator.release_recorded_stop(&carried.stop, retired));
        if released {
            Stage::Ended
        } else {
            Stage::Unfinished
        }
    }

    /// Sends `carried`'s next step; the Worker's answer.
    fn step(
        &self,
        handle: &WorkerRequestHandle,
        carried: &mut Carried,
        action: Action,
    ) -> Option<Outcome> {
        carried.ordinal = carried
            .ordinal
            .checked_add(1)
            .filter(|ordinal| *ordinal <= STEPS)?;
        let request = self.coordinator.lock().ok()?.recorded_stop_request(
            &carried.stop,
            carried.ordinal,
            action,
            lease_expiry()?,
        )?;
        match handle.request(WorkerOperationRequest::Lifecycle(request)) {
            Ok(WorkerOperationResult::Lifecycle(result)) if result.request() == request => {
                Some(result.outcome())
            }
            _ => None,
        }
    }
}

/// Whether `outcome` lets a stop go on waiting: `expected`, or a Host that refused the step, after
/// which the terminal's end is still observed.
fn accepted(outcome: Option<Outcome>, expected: Outcome) -> bool {
    outcome.is_some_and(|outcome| {
        outcome == expected || outcome == Outcome::HostFailure(LifecycleHostFailure::HostRefused)
    })
}
