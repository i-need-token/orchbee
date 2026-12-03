//! The stops recorded for terminals whose Close published while no Worker of their remote node
//! served them, and for terminals a change of machine replaced: the binding stays, marked, until a
//! Worker that serves the terminal carries the stop out, and then retires as a binding a Close
//! disposed. Each Worker generation tries a stop once.

use std::num::NonZeroU64;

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

/// Whether a Worker generation tried a binding's recorded stop.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum RecordedStopState {
    Untried,
    TriedOn(WorkerGeneration),
}

/// A recorded stop that a Worker of the node carries out: the binding's create reference and its
/// authorization, the Host terminal on that Worker, and the Close operation the stop's steps name.
#[derive(Clone, Debug)]
pub(crate) struct RecordedStop {
    reference: RequestId,
    authorization: TerminalOperationAuthorization,
    target: BindingViewerTarget,
    close: OperationId,
}

impl RecordedStop {
    /// The Host terminal the stop ends, on the Worker that carries it out.
    pub(crate) const fn target(&self) -> BindingViewerTarget {
        self.target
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
        binding
            .recorded_stop
            .get_or_insert(RecordedStopState::Untried);
        true
    }

    /// Whether a binding of the Worker named `worker_id`, of any generation, still holds a
    /// recorded stop, whose terminal may still run on that Worker's node.
    pub(crate) fn holds_recorded_stop(&self, worker_id: WorkerId) -> bool {
        self.bindings.values().any(|binding| {
            binding.authorization.worker_id() == worker_id && binding.recorded_stop.is_some()
        })
    }

    /// The recorded stops of the bindings `held` holds, but those of `skip`, that `on`, the Worker
    /// that adopted them or `held` itself, has not tried; each now marked tried on `on`'s
    /// generation, with a fresh Close operation for its steps.
    pub(crate) fn claim_recorded_stops(
        &mut self,
        held: WorkerPlacement,
        on: WorkerPlacement,
        skip: &[TerminalId],
    ) -> Vec<RecordedStop> {
        let candidates: Vec<_> = self
            .bindings
            .iter()
            .filter(|(_, binding)| {
                matches_placement(binding.authorization, held)
                    && !skip.contains(&binding.authorization.terminal_id())
                    && binding
                        .recorded_stop
                        .is_some_and(|state| state != RecordedStopState::TriedOn(on.generation))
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
            let Some(close) = self
                .allocate_identity()
                .and_then(|id| OperationId::from_bytes(id).ok())
            else {
                break;
            };
            if let Some(binding) = self.bindings.get_mut(&reference) {
                binding.recorded_stop = Some(RecordedStopState::TriedOn(on.generation));
            }
            claimed.push(RecordedStop {
                reference,
                authorization,
                target,
                close,
            });
        }
        claimed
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
            attempt_generation: NonZeroU64::MIN,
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
