//! The stops recorded for terminals whose Close published while no Worker of their remote node
//! served them, and for terminals a change of machine replaced: the binding stays, marked, until a
//! Worker that serves the terminal carries the stop out, and then retires as a binding a Close
//! disposed. One owner at a time carries a stop out on a Worker generation, each try as an attempt
//! of the one Close that Worker takes its steps of; a stop it leaves unfinished is tried there again
//! from a time that owner names on, and on a later generation at once.

use std::{num::NonZeroU64, time::Instant};

use orchbee_capability_node_protocol::{
    LeaseExpiresAtUnixMilliseconds, LeaseId, LifecycleStepOrdinal, OperationId,
    TERMINAL_LIFECYCLE_CAPABILITY_VERSION, TerminalId, TerminalLifecycleAction,
    TerminalLifecycleAuthorization, TerminalLifecycleRequest, TerminalOperationAuthorization,
    TerminalOperationLease, WorkerGeneration, WorkerId,
};
use orchbee_client_server_protocol::RequestId;

use super::{
    BindingViewerTarget, TerminalCoordinator, TerminalPhase, WorkerPlacement, adoption::moved,
    matches_placement, retirement::WorkerRetirement,
};

/// How far a binding's recorded stop got with the Worker generation that tried it last, if any did.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(super) struct RecordedStopState(Option<Tried>);

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct Tried {
    on: WorkerGeneration,
    /// The Close the steps there belong to; that Worker takes steps of no other for the terminal.
    close: OperationId,
    /// The attempt of that Close the next try makes. The Worker takes the first step of an attempt
    /// once, and that of a later attempt only after it took one of an earlier.
    attempt: NonZeroU64,
    /// How often that Worker was tried.
    tries: u32,
    /// When it may be tried there again; `None` while it is being carried out.
    again: Option<Instant>,
}

impl RecordedStopState {
    /// What the generation `on` did with the stop, if it is the one that tried it last.
    fn on(self, on: WorkerGeneration) -> Option<Tried> {
        self.0.filter(|tried| tried.on == on)
    }

    /// Whether the stop may be tried on the generation `on` at `now`.
    fn due(self, on: WorkerGeneration, now: Instant) -> bool {
        self.on(on)
            .is_none_or(|tried| tried.again.is_some_and(|again| again <= now))
    }
}

/// A recorded stop that a Worker of the node carries out: the binding's create reference and its
/// authorization, the Host terminal on that Worker, and the Close operation the stop's steps name.
#[derive(Clone, Debug)]
pub(crate) struct RecordedStop {
    reference: RequestId,
    authorization: TerminalOperationAuthorization,
    target: BindingViewerTarget,
    close: OperationId,
    attempt: NonZeroU64,
    tries: u32,
}

impl RecordedStop {
    /// The Host terminal the stop ends, on the Worker that carries it out.
    pub(crate) const fn target(&self) -> BindingViewerTarget {
        self.target
    }

    /// How often its Worker was tried, this time included.
    pub(crate) const fn tries(&self) -> u32 {
        self.tries
    }
}

impl TerminalCoordinator {
    /// Whether the Workbench binding of `terminal_id` on `worker_id` awaits its start or started,
    /// so a Close that cannot reach its Worker can record its stop.
    pub(crate) fn stop_recordable(&self, terminal_id: TerminalId, worker_id: WorkerId) -> bool {
        let mut matches = self.bindings.values().filter(|binding| {
            binding.authorization.terminal_id() == terminal_id
                && binding.authorization.worker_id() == worker_id
        });
        matches!(
            (matches.next(), matches.next()),
            (Some(binding), None)
                if !binding.popup_owned
                    && matches!(
                        binding.phase,
                        TerminalPhase::AwaitingStart(_) | TerminalPhase::Started { .. }
                    )
        )
    }

    /// Records the stop of the Workbench binding of `terminal_id` on `worker_id`, whose Close
    /// published, or that a change of machine replaced, while it still awaited its start or ran;
    /// whether it holds one now.
    pub(crate) fn record_stop(&mut self, terminal_id: TerminalId, worker_id: WorkerId) -> bool {
        if !self.stop_recordable(terminal_id, worker_id) {
            return false;
        }
        let Some(binding) = self.bindings.values_mut().find(|binding| {
            binding.authorization.terminal_id() == terminal_id
                && binding.authorization.worker_id() == worker_id
        }) else {
            return false;
        };
        binding.recorded_stop.get_or_insert_default();
        true
    }

    /// Whether a binding of the Worker named `worker_id`, of any generation, still holds a
    /// recorded stop, whose terminal may still run on that Worker's node.
    pub(crate) fn holds_recorded_stop(&self, worker_id: WorkerId) -> bool {
        self.bindings.values().any(|binding| {
            binding.authorization.worker_id() == worker_id && binding.recorded_stop.is_some()
        })
    }

    /// The recorded stops of the bindings `held` holds, but those of `skip`, that may be tried at
    /// `now` on `on`, the Worker that adopted them or `held` itself; each is the caller's to carry
    /// out from now on, until it is released or deferred.
    pub(crate) fn claim_recorded_stops(
        &mut self,
        held: WorkerPlacement,
        on: WorkerPlacement,
        skip: &[TerminalId],
        now: Instant,
    ) -> Vec<RecordedStop> {
        let candidates: Vec<_> = self
            .bindings
            .iter()
            .filter(|(_, binding)| {
                matches_placement(binding.authorization, held)
                    && !skip.contains(&binding.authorization.terminal_id())
                    && binding
                        .recorded_stop
                        .is_some_and(|state| state.due(on.generation, now))
            })
            .filter_map(|(reference, binding)| {
                let identity = match binding.phase {
                    TerminalPhase::AwaitingStart(identity)
                    | TerminalPhase::Started { identity, .. } => identity,
                    _ => return None,
                };
                Some((
                    reference.clone(),
                    binding.authorization,
                    BindingViewerTarget {
                        terminal_id: binding.authorization.terminal_id(),
                        identity,
                        worker: on,
                    },
                ))
            })
            .collect();
        let mut claimed = Vec::with_capacity(candidates.len());
        for (reference, authorization, target) in candidates {
            let tried = self
                .bindings
                .get(&reference)
                .and_then(|binding| binding.recorded_stop?.on(on.generation));
            let next = match tried {
                Some(tried) => Some(Tried {
                    tries: tried.tries.saturating_add(1),
                    again: None,
                    ..tried
                }),
                None => self
                    .allocate_identity()
                    .and_then(|id| OperationId::from_bytes(id).ok())
                    .map(|close| Tried {
                        on: on.generation,
                        close,
                        attempt: NonZeroU64::MIN,
                        tries: 1,
                        again: None,
                    }),
            };
            let Some(next) = next else {
                break;
            };
            if let Some(binding) = self.bindings.get_mut(&reference) {
                binding.recorded_stop = Some(RecordedStopState(Some(next)));
            }
            claimed.push(RecordedStop {
                reference,
                authorization,
                target,
                close: next.close,
                attempt: next.attempt,
                tries: next.tries,
            });
        }
        claimed
    }

    /// Gives back `stop`, which the Worker it was claimed for did not finish, to be tried there
    /// again from `again` on: as its Close's next attempt once that Worker took a step of this one,
    /// which `taken` says, else as this one.
    pub(crate) fn defer_recorded_stop(&mut self, stop: &RecordedStop, taken: bool, again: Instant) {
        if !self.holds(stop) {
            return;
        }
        let Some(state) = self
            .bindings
            .get_mut(&stop.reference)
            .and_then(|binding| binding.recorded_stop.as_mut())
        else {
            return;
        };
        if let Some(tried) = state.on(stop.target.worker.generation) {
            *state = RecordedStopState(Some(Tried {
                attempt: tried.attempt.saturating_add(u64::from(taken)),
                again: Some(again),
                ..tried
            }));
        }
    }

    /// When the first of the deferred stops of the bindings `on` holds may be tried there again.
    pub(crate) fn recorded_stop_due(&self, on: WorkerPlacement) -> Option<Instant> {
        self.bindings
            .values()
            .filter(|binding| matches_placement(binding.authorization, on))
            .filter_map(|binding| binding.recorded_stop?.on(on.generation)?.again)
            .min()
    }

    /// Step `ordinal` of `stop`'s Close, while its binding still holds that stop.
    pub(crate) fn recorded_stop_request(
        &mut self,
        stop: &RecordedStop,
        ordinal: u8,
        action: TerminalLifecycleAction,
        expiry: LeaseExpiresAtUnixMilliseconds,
    ) -> Option<TerminalLifecycleRequest> {
        if !self.holds(stop) {
            return None;
        }
        let request_id = OperationId::from_bytes(self.allocate_identity()?).ok()?;
        let lease_id = LeaseId::from_bytes(self.allocate_identity()?).ok()?;
        Some(TerminalLifecycleRequest {
            authorization: TerminalLifecycleAuthorization {
                capability_version: TERMINAL_LIFECYCLE_CAPABILITY_VERSION,
                terminal_id: stop.target.terminal_id,
                worker_id: stop.target.worker.worker_id,
                worker_generation: stop.target.worker.generation,
                binding_fence: stop.authorization.fence(),
                lease: TerminalOperationLease::new(lease_id, expiry),
            },
            close_operation_id: stop.close,
            request_id,
            attempt_generation: stop.attempt,
            step_ordinal: LifecycleStepOrdinal::new(ordinal).ok()?,
            target: stop.target.identity,
            action,
        })
    }

    /// Retires the binding of `stop` once the Worker that carried it out disposed the terminal, and
    /// queues the retirement that lets that Worker forget its Disposed record unless it `retired`
    /// it already; whether the binding still held the stop.
    pub(crate) fn release_recorded_stop(&mut self, stop: &RecordedStop, retired: bool) -> bool {
        if !self.holds(stop) {
            return false;
        }
        self.bindings.remove(&stop.reference);
        if !retired {
            self.queue_worker_retirement(WorkerRetirement::new(
                moved(stop.authorization, stop.target.worker),
                stop.target.identity,
            ));
        }
        true
    }

    /// Whether the binding `stop` names still holds it with the authorization it was claimed with.
    fn holds(&self, stop: &RecordedStop) -> bool {
        self.bindings.get(&stop.reference).is_some_and(|binding| {
            binding.authorization == stop.authorization && binding.recorded_stop.is_some()
        })
    }
}
