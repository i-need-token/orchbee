//! Retires bindings whose terminal has ended for good and queues the Worker retirement that lets
//! the Worker forget its Disposed record. It never reuses a terminal ID and never decides that a
//! Close ended a terminal or that nothing names its binding; callers prove both.

use std::{collections::BTreeSet, num::NonZeroU64};

use orchbee_capability_node_protocol::{
    HostTerminalIdentity, LeaseExpiresAtUnixMilliseconds, LeaseId, LifecycleStepOrdinal,
    OperationId, TERMINAL_LIFECYCLE_CAPABILITY_VERSION, TerminalId, TerminalLifecycleAction,
    TerminalLifecycleAuthorization, TerminalLifecycleRequest, TerminalOperationAuthorization,
    TerminalOperationLease, WorkerGeneration, WorkerId,
};
use orchbee_client_server_protocol::CreateOutcome;

use super::{
    MAXIMUM_TERMINAL_BINDINGS, TerminalCoordinator, TerminalPhase, WorkerPlacement,
    matches_placement,
};

/// A binding the Server retired whose Worker still holds the terminal's Disposed record.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct WorkerRetirement {
    authorization: TerminalOperationAuthorization,
    identity: HostTerminalIdentity,
}

impl WorkerRetirement {
    pub(super) const fn new(
        authorization: TerminalOperationAuthorization,
        identity: HostTerminalIdentity,
    ) -> Self {
        Self {
            authorization,
            identity,
        }
    }
}

impl TerminalCoordinator {
    /// The terminal and Worker IDs of every retained Workbench binding, which a Close can retire.
    pub(crate) fn workbench_terminal_ids(&self) -> BTreeSet<([u8; 16], [u8; 16])> {
        self.bindings
            .values()
            .filter(|binding| !binding.popup_owned)
            .map(|binding| {
                (
                    binding.authorization.terminal_id().as_bytes(),
                    binding.authorization.worker_id().as_bytes(),
                )
            })
            .collect()
    }

    /// Whether the Workbench binding of `terminal_id` on `worker_id` is still here to retire. One
    /// that only waits to have its recorded stop carried out needs no Close for that.
    pub(crate) fn awaits_retirement(&self, terminal_id: TerminalId, worker_id: WorkerId) -> bool {
        self.bindings.values().any(|binding| {
            !binding.popup_owned
                && binding.recorded_stop.is_none()
                && binding.authorization.terminal_id() == terminal_id
                && binding.authorization.worker_id() == worker_id
        })
    }

    /// Whether no binding of `terminal_id` on `worker_id` is left. Each one leaves only once its
    /// terminal has ended, and no terminal ID is issued twice.
    pub(crate) fn terminal_ended(&self, terminal_id: TerminalId, worker_id: WorkerId) -> bool {
        !self.bindings.values().any(|binding| {
            binding.authorization.terminal_id() == terminal_id
                && binding.authorization.worker_id() == worker_id
        })
    }

    /// Retires the one Workbench binding of `terminal_id` on `worker_id` that a Close ended: with
    /// `identity`, the exact Host terminal the Close disposed; without one, a create that
    /// definitively made no terminal; either way, one whose Host no longer runs it. The caller
    /// proves that Close and that no committed Presentation names the binding. A request naming it
    /// afterwards finds it unknown, and the monotonic allocator never issues its IDs again.
    pub(crate) fn retire_closed(
        &mut self,
        terminal_id: TerminalId,
        worker_id: WorkerId,
        identity: Option<HostTerminalIdentity>,
    ) -> bool {
        let mut matches = self.bindings.iter().filter(|(_, binding)| {
            binding.authorization.terminal_id() == terminal_id
                && binding.authorization.worker_id() == worker_id
        });
        let Some((reference, binding)) = matches.next() else {
            return false;
        };
        if matches.next().is_some() || binding.popup_owned {
            return false;
        }
        let retirement = match (identity, binding.phase) {
            (
                Some(expected),
                TerminalPhase::AwaitingStart(actual)
                | TerminalPhase::Started {
                    identity: actual, ..
                },
            ) if names(expected, actual) => {
                Some(WorkerRetirement::new(binding.authorization, actual))
            }
            (None, TerminalPhase::Unavailable(None))
                if matches!(
                    binding.create_outcome,
                    Some(CreateOutcome::Failed { .. } | CreateOutcome::Unavailable { .. })
                ) =>
            {
                None
            }
            // Its Host no longer runs the terminal, and no Worker kept a record to forget.
            (Some(expected), TerminalPhase::Unavailable(Some(actual)))
                if names(expected, actual) =>
            {
                None
            }
            (None, TerminalPhase::Unavailable(Some(_))) => None,
            _ => return false,
        };
        let reference = reference.clone();
        self.bindings.remove(&reference);
        if let Some(retirement) = retirement {
            self.queue_worker_retirement(retirement);
        }
        true
    }

    /// The Workbench bindings of the Worker named `worker_id`, of any generation, whose terminal
    /// that Worker's Host no longer runs, as an adoption that found it missing or a gone Host
    /// leaves them.
    pub(crate) fn gone_terminals(
        &self,
        worker_id: WorkerId,
    ) -> Vec<TerminalOperationAuthorization> {
        self.bindings
            .values()
            .filter(|binding| {
                !binding.popup_owned
                    && binding.authorization.worker_id() == worker_id
                    && matches!(binding.phase, TerminalPhase::Unavailable(Some(_)))
            })
            .map(|binding| binding.authorization)
            .collect()
    }

    /// Marks the Workbench binding of `terminal_id` on `worker_id`, whose terminal its Host no
    /// longer runs, as one its remote node's machine stopped for good; whether one is now.
    pub(crate) fn stop_gone_for_good(
        &mut self,
        terminal_id: TerminalId,
        worker_id: WorkerId,
    ) -> bool {
        let Some(binding) = self.bindings.values_mut().find(|binding| {
            !binding.popup_owned
                && binding.authorization.terminal_id() == terminal_id
                && binding.authorization.worker_id() == worker_id
                && matches!(binding.phase, TerminalPhase::Unavailable(Some(_)))
        }) else {
            return false;
        };
        binding.machine_stopped = true;
        true
    }

    /// Whether the machine of the Workbench binding of `terminal_id` on `worker_id` stopped its
    /// terminal for good.
    pub(crate) fn machine_stopped(&self, terminal_id: TerminalId, worker_id: WorkerId) -> bool {
        self.bindings.values().any(|binding| {
            binding.machine_stopped
                && binding.authorization.terminal_id() == terminal_id
                && binding.authorization.worker_id() == worker_id
        })
    }

    /// Retires the Workbench binding of `terminal_id` on `worker_id` whose terminal its Host no
    /// longer runs, once a fresh terminal took its place. The caller proves that no committed
    /// Presentation names it; no Worker keeps a record of it to forget.
    pub(crate) fn retire_gone(&mut self, terminal_id: TerminalId, worker_id: WorkerId) -> bool {
        let Some(reference) = self
            .bindings
            .iter()
            .find(|(_, binding)| {
                !binding.popup_owned
                    && binding.authorization.terminal_id() == terminal_id
                    && binding.authorization.worker_id() == worker_id
                    && matches!(binding.phase, TerminalPhase::Unavailable(Some(_)))
            })
            .map(|(reference, _)| reference.clone())
        else {
            return false;
        };
        self.bindings.remove(&reference);
        true
    }

    pub(super) fn queue_worker_retirement(&mut self, retirement: WorkerRetirement) {
        // Past the bound the oldest record stays with the Worker, which no longer counts it.
        if self.worker_retirements.len() >= MAXIMUM_TERMINAL_BINDINGS {
            self.worker_retirements.pop_front();
        }
        self.worker_retirements.push_back(retirement);
    }

    /// The next queued retirement for a Worker generation in `serving` but none of `held`, which
    /// hold another lifecycle step, as a fresh lifecycle request addressed to that generation.
    /// Retirements for a generation that serves no more are dropped: that Worker and its Disposed
    /// records are gone. While no Worker serves, the queue waits unchanged.
    pub(crate) fn next_worker_retirement(
        &mut self,
        serving: &[WorkerPlacement],
        held: &[(WorkerId, WorkerGeneration)],
        expiry: LeaseExpiresAtUnixMilliseconds,
    ) -> Option<TerminalLifecycleRequest> {
        if serving.is_empty() {
            return None;
        }
        self.worker_retirements.retain(|retirement| {
            serving
                .iter()
                .any(|worker| matches_placement(retirement.authorization, *worker))
        });
        let index = self.worker_retirements.iter().position(|retirement| {
            let authorization = retirement.authorization;
            !held.contains(&(authorization.worker_id(), authorization.worker_generation()))
        })?;
        let request = self.worker_retirement_request(self.worker_retirements[index], expiry)?;
        self.worker_retirements.remove(index);
        Some(request)
    }

    fn worker_retirement_request(
        &mut self,
        retirement: WorkerRetirement,
        expiry: LeaseExpiresAtUnixMilliseconds,
    ) -> Option<TerminalLifecycleRequest> {
        let operation = OperationId::from_bytes(self.allocate_identity()?).ok()?;
        let request_id = OperationId::from_bytes(self.allocate_identity()?).ok()?;
        let lease = LeaseId::from_bytes(self.allocate_identity()?).ok()?;
        let authorization = retirement.authorization;
        Some(TerminalLifecycleRequest {
            authorization: TerminalLifecycleAuthorization {
                capability_version: TERMINAL_LIFECYCLE_CAPABILITY_VERSION,
                terminal_id: authorization.terminal_id(),
                worker_id: authorization.worker_id(),
                worker_generation: authorization.worker_generation(),
                binding_fence: authorization.fence(),
                lease: TerminalOperationLease::new(lease, expiry),
            },
            close_operation_id: operation,
            request_id,
            attempt_generation: NonZeroU64::MIN,
            step_ordinal: LifecycleStepOrdinal::new(1).ok()?,
            target: retirement.identity,
            action: TerminalLifecycleAction::Retire,
        })
    }
}

/// Whether a Close that disposed `expected` ended the binding that runs as `actual`: the same Host
/// terminal, or the one it moved from, since a move keeps the creation and a Close the Server began
/// before it recorded the move still names the old identity.
fn names(expected: HostTerminalIdentity, actual: HostTerminalIdentity) -> bool {
    expected == actual
        || (expected.creation_id() == actual.creation_id()
            && expected.host_epoch() != actual.host_epoch())
}
