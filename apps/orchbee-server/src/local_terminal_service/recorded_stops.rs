//! The stops a person made while no Worker of a remote node served its terminals, and those of
//! terminals a change of machine replaced. A Close published while no Worker served leaves its
//! terminal running on the machine, and the Session records its stop; the node's next Worker ends
//! each recorded terminal before it serves the Session, for as long as that may keep it waiting,
//! and the maintenance owner has the rest and those recorded since ended on the serving Worker, on
//! a thread of their own, so a machine that answers late holds up no Close. Each ends as a Close
//! ends one: asked to end, forced once its grace passes, then disposed and forgotten, and its
//! binding retires. A stop a Worker does not finish stays recorded and is tried there again after a
//! growing wait, and by the Worker that serves next at once.
use std::{
    sync::Arc,
    thread,
    time::{Duration, Instant},
};

use orchbee_capability_node_protocol::{
    LifecycleHostFailure, LifecycleRejection, LifecycleTerminalPhase, TerminalId,
    TerminalLifecycleAction as Action, TerminalLifecycleOutcome as Outcome, WorkerId,
};
use orchbee_local_runtime::{LogLevel, LogValue, log_event};

use super::{LocalTerminalService, lease_expiry, placement};
use crate::{
    terminal_coordinator::{RecordedStop, WorkerPlacement},
    worker_obcn_carrier::{WorkerOperationRequest, WorkerOperationResult, WorkerRequestHandle},
};

/// How long a node's Worker carries out the recorded stops before it serves.
const CARRY_OUT: Duration = Duration::from_secs(15);
/// The first wait before a stop a Worker did not finish is tried there again, doubling with each
/// try up to [`RETRY_MOST`].
const RETRY_FIRST: Duration = Duration::from_secs(15);
const RETRY_MOST: Duration = Duration::from_secs(10 * 60);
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
    /// Left recorded, to be tried again.
    Unfinished,
}

/// One recorded stop being carried out: its steps so far and when it is observed next.
struct Carried<'stop> {
    stop: &'stop RecordedStop,
    ordinal: u8,
    /// Whether the Worker holds a step of this try, so the next one is a later attempt.
    taken: bool,
    stage: Stage,
    next: Instant,
    wait: Duration,
}

impl<'stop> Carried<'stop> {
    const fn new(stop: &'stop RecordedStop, now: Instant) -> Self {
        Self {
            stop,
            ordinal: 0,
            taken: false,
            stage: Stage::Observe,
            next: now,
            wait: OBSERVATION_FIRST,
        }
    }

    const fn waiting(&self) -> bool {
        matches!(
            self.stage,
            Stage::Observe | Stage::Asked { .. } | Stage::Forced
        )
    }
}

impl LocalTerminalService {
    /// Carries out on `handle`'s Worker, before it serves, the recorded stops of the terminals whose
    /// bindings it adopts from `held`, but those of `skip`, for up to 15 seconds. Returns whether
    /// each ended; the maintenance owner goes on with the others once that Worker serves.
    pub(crate) fn carry_out_recorded_stops(
        &self,
        handle: &WorkerRequestHandle,
        held: WorkerPlacement,
        skip: &[TerminalId],
    ) -> bool {
        let Some(worker) = placement(Some(handle)) else {
            return false;
        };
        let now = Instant::now();
        let Ok(claimed) = self
            .coordinator
            .lock()
            .map(|mut coordinator| coordinator.claim_recorded_stops(held, worker, skip, now))
        else {
            return false;
        };
        self.carry_out_claimed(handle, &claimed, Some(now + CARRY_OUT))
    }

    /// Carries out `claimed` on `handle`'s Worker until each ended or that Worker left it
    /// unfinished, or `deadline` passes, and defers those that did not end; whether each did.
    fn carry_out_claimed(
        &self,
        handle: &WorkerRequestHandle,
        claimed: &[RecordedStop],
        deadline: Option<Instant>,
    ) -> bool {
        let now = Instant::now();
        let mut stops: Vec<Carried<'_>> =
            claimed.iter().map(|stop| Carried::new(stop, now)).collect();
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
            if deadline.is_some_and(|deadline| next >= deadline) {
                break;
            }
            thread::sleep(next.saturating_duration_since(Instant::now()));
        }
        let mut ended = true;
        for carried in &stops {
            if !matches!(carried.stage, Stage::Ended) {
                self.defer(carried);
                ended = false;
            }
        }
        ended
    }

    /// Whether a recorded stop still waits on the node Worker named `worker`.
    pub(crate) fn recorded_stops_wait(&self, worker: WorkerId) -> bool {
        self.coordinator
            .lock()
            .is_ok_and(|coordinator| coordinator.holds_recorded_stop(worker))
    }

    /// Has the recorded stops due on each serving Worker carried out, such as one of a terminal a
    /// change of machine replaced, one that did not end before that Worker served, or one tried
    /// before. Returns when the first of those deferred is due.
    pub(super) fn recorded_stops_turn(self: &Arc<Self>) -> Option<Instant> {
        let handles = self.workers.lock().ok()?.serving_handles();
        let now = Instant::now();
        let mut due: Option<Instant> = None;
        for handle in handles {
            let Some(worker) = placement(Some(&handle)) else {
                continue;
            };
            let claimed =
                self.coordinator
                    .lock()
                    .ok()?
                    .claim_recorded_stops(worker, worker, &[], now);
            if !claimed.is_empty() {
                self.carry_out_beside(handle, worker, claimed);
            }
            let again = self.coordinator.lock().ok()?.recorded_stop_due(worker);
            due = due.into_iter().chain(again).min();
        }
        due
    }

    /// Carries out `claimed` on `handle`'s Worker, `worker`, on a thread that ends with them and
    /// then wakes the maintenance owner for those it deferred.
    fn carry_out_beside(
        self: &Arc<Self>,
        handle: WorkerRequestHandle,
        worker: WorkerPlacement,
        claimed: Vec<RecordedStop>,
    ) {
        let claimed = Arc::new(claimed);
        let (service, stops) = (Arc::clone(self), Arc::clone(&claimed));
        let carrier = thread::Builder::new()
            .name("orchbee-recorded-stops".into())
            .spawn(move || {
                service.carry_out_claimed(&handle, &stops, None);
                service.release_held_back(worker);
                service.close_maintenance.notify();
            });
        if carrier.is_err()
            && let Ok(mut coordinator) = self.coordinator.lock()
        {
            for stop in claimed.iter() {
                coordinator.defer_recorded_stop(stop, false, Instant::now() + RETRY_FIRST);
            }
        }
    }

    /// Tells the Session's nodes once no recorded stop waits on `worker` any more.
    fn release_held_back(&self, worker: WorkerPlacement) {
        if !self.recorded_stops_wait(worker.worker_id)
            && let Some(nodes) = self.remote_nodes.get()
        {
            nodes.stops_ended(worker);
        }
    }

    /// Leaves `carried`'s stop, which did not end, to be tried on its Worker again: at once when
    /// only time ran out, else after a wait that grows with each try.
    fn defer(&self, carried: &Carried<'_>) {
        let tries = carried.stop.tries();
        let wait = if carried.waiting() {
            Duration::ZERO
        } else {
            log_event(
                LogLevel::Warning,
                "recorded-stop-unfinished",
                &[("tries", LogValue::Count(tries.into()))],
            );
            RETRY_FIRST
                .saturating_mul(1 << tries.saturating_sub(1).min(u32::BITS - 1))
                .min(RETRY_MOST)
        };
        if let Ok(mut coordinator) = self.coordinator.lock() {
            coordinator.defer_recorded_stop(carried.stop, carried.taken, Instant::now() + wait);
        }
    }

    /// Observes `carried`'s terminal and takes its next step.
    fn advance(&self, handle: &WorkerRequestHandle, carried: &mut Carried<'_>) {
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
    fn ended(&self, handle: &WorkerRequestHandle, carried: &mut Carried<'_>) -> Option<bool> {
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
    fn dispose(&self, handle: &WorkerRequestHandle, carried: &mut Carried<'_>) -> Stage {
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
            .is_ok_and(|mut coordinator| coordinator.release_recorded_stop(carried.stop, retired));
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
        carried: &mut Carried<'_>,
        action: Action,
    ) -> Option<Outcome> {
        carried.ordinal = carried
            .ordinal
            .checked_add(1)
            .filter(|ordinal| *ordinal <= STEPS)?;
        let request = self.coordinator.lock().ok()?.recorded_stop_request(
            carried.stop,
            carried.ordinal,
            action,
            lease_expiry()?,
        )?;
        match handle.request(WorkerOperationRequest::Lifecycle(request)) {
            Ok(WorkerOperationResult::Lifecycle(result)) if result.request() == request => {
                let outcome = result.outcome();
                // A step refused as a conflict is one the Worker took before.
                carried.taken |= !matches!(
                    outcome,
                    Outcome::Rejected(reason) if reason != LifecycleRejection::LifecycleConflict
                );
                Some(outcome)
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
