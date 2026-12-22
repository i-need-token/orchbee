//! Resolves an exact physical binding against retained close targets and current terminal
//! lifecycle state before admitting reads or cleanup. It does not query the Worker or infer
//! disposal from a missing Workbench member.

use orchbee_server::{
    WorkbenchTabCloseMemberRuntime, WorkbenchTabCloseRuntimeTarget,
    WorkbenchTabCloseRuntimeUnavailableReason,
};
use orchbee_workbench_protocol::{
    PresentationBinding, WorkbenchRequestId, WorkbenchTabCloseStatus,
};

use super::{SessionCoordinator, terminal_retirement::physical_ids};
use crate::terminal_coordinator::{
    BindingViewerTarget, RetainedRuntimeTargetError, TerminalCoordinator, WorkerPlacement,
    serving_placement,
};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum TargetLifecycle {
    Unfenced,
    Fenced,
    Disposed,
}

impl SessionCoordinator {
    pub(super) fn binding_has_close(&self, binding: &PresentationBinding) -> bool {
        self.workbench
            .as_ref()
            .is_some_and(|authority| authority.has_terminal_tab_close(binding))
    }

    /// A Close still in flight decides first. Without one, a terminal with no binding left has
    /// ended, and a target is fenced once its binding names another run of the terminal or closes.
    pub(crate) fn target_lifecycle(&self, target: BindingViewerTarget) -> TargetLifecycle {
        let Some(authority) = self.workbench.as_ref() else {
            return TargetLifecycle::Unfenced;
        };
        let Some(binding) = target_binding(target) else {
            return TargetLifecycle::Fenced;
        };
        let Some(close_id) = authority.terminal_tab_close_request_for_binding(&binding) else {
            return if self
                .terminals
                .terminal_ended(target.terminal_id, target.worker.worker_id)
            {
                TargetLifecycle::Disposed
            } else if self.terminals.target_retired(target) {
                TargetLifecycle::Fenced
            } else {
                TargetLifecycle::Unfenced
            };
        };
        let Some(retained) = authority.terminal_tab_close_target_for_binding(close_id, &binding)
        else {
            return TargetLifecycle::Fenced;
        };
        let Some(runtime) = retained.runtime() else {
            return TargetLifecycle::Fenced;
        };
        if runtime.worker_id() == target.worker.worker_id
            && runtime.worker_generation() == target.worker.generation
            && runtime.terminal_id() == target.terminal_id
            && runtime.host_identity() == target.identity
            && is_disposed(authority.terminal_tab_close_target_status(close_id, runtime))
        {
            TargetLifecycle::Disposed
        } else {
            TargetLifecycle::Fenced
        }
    }

    pub(crate) fn is_disposed_close_target(
        &self,
        close_id: &WorkbenchRequestId,
        runtime: WorkbenchTabCloseRuntimeTarget,
    ) -> bool {
        self.workbench.as_ref().is_some_and(|authority| {
            is_disposed(authority.terminal_tab_close_target_status(close_id, runtime))
        })
    }

    /// The runtime of `binding`'s terminal, read against the placement `serving` holds for that
    /// terminal's own Worker.
    pub(crate) fn terminal_tab_close_runtime(
        terminals: &TerminalCoordinator,
        binding: &PresentationBinding,
        serving: &[WorkerPlacement],
    ) -> Result<WorkbenchTabCloseMemberRuntime, WorkbenchTabCloseRuntimeUnavailableReason> {
        let unavailable = WorkbenchTabCloseRuntimeUnavailableReason::TerminalRuntimeUnavailable;
        let (terminal, worker) = physical_ids(binding).ok_or(unavailable)?;
        if terminals.is_definitively_uncreated(terminal, worker) {
            return Ok(WorkbenchTabCloseMemberRuntime::Uncreated {
                binding: binding.clone(),
            });
        }
        if terminals.terminal_gone(terminal, worker) {
            return Ok(WorkbenchTabCloseMemberRuntime::Gone {
                binding: binding.clone(),
            });
        }
        let (target, fence) = terminals
            .retained_runtime_target(terminal, worker, serving_placement(serving, worker))
            .map_err(|error| match error {
                RetainedRuntimeTargetError::Busy => {
                    WorkbenchTabCloseRuntimeUnavailableReason::TerminalBusy
                }
                RetainedRuntimeTargetError::Unavailable => unavailable,
            })?;
        // A retained Started completion is not a current Host process-state observation.
        Ok(WorkbenchTabCloseMemberRuntime::Runtime {
            target: WorkbenchTabCloseRuntimeTarget::new(
                target.worker.worker_id,
                target.worker.generation,
                target.terminal_id,
                target.identity,
                fence,
            ),
            observed_phase: None,
        })
    }

    /// The runtime a confirmed Close resolves for `binding`: as
    /// [`Self::terminal_tab_close_runtime`], except that a terminal no Worker can end is
    /// `Unreachable`, so the Close publishes: one awaiting its start or running on a remote node
    /// that no Worker serves now, one of `nodes`, whose stop is recorded for the node's next
    /// Worker, and one whose launch or start was unanswered when its Worker was replaced.
    pub(crate) fn confirmed_close_runtime(
        terminals: &TerminalCoordinator,
        nodes: &std::collections::BTreeSet<orchbee_workbench_protocol::WorkerId>,
        binding: &PresentationBinding,
        serving: &[WorkerPlacement],
    ) -> Result<WorkbenchTabCloseMemberRuntime, WorkbenchTabCloseRuntimeUnavailableReason> {
        match Self::terminal_tab_close_runtime(terminals, binding, serving) {
            Err(WorkbenchTabCloseRuntimeUnavailableReason::TerminalRuntimeUnavailable)
                if physical_ids(binding).is_some_and(
                    |(terminal, worker)| match serving_placement(serving, worker) {
                        Some(placement) => terminals.outcome_lost(terminal, placement),
                        None => {
                            nodes.contains(&binding.worker_id)
                                && terminals.stop_recordable(terminal, worker)
                        }
                    },
                ) =>
            {
                Ok(WorkbenchTabCloseMemberRuntime::Unreachable {
                    binding: binding.clone(),
                })
            }
            resolved => resolved,
        }
    }

    pub(crate) fn terminal_tab_close_runtime_matches(
        terminals: &TerminalCoordinator,
        binding: &PresentationBinding,
        expected: Option<WorkbenchTabCloseRuntimeTarget>,
        serving: &[WorkerPlacement],
    ) -> bool {
        Self::terminal_tab_close_runtime(terminals, binding, serving)
            .is_ok_and(|evidence| matches!(evidence, WorkbenchTabCloseMemberRuntime::Runtime { target, .. } if Some(target) == expected))
    }
}

/// The canonical binding naming the physical terminal of `target`.
pub(super) fn target_binding(target: BindingViewerTarget) -> Option<PresentationBinding> {
    Some(PresentationBinding {
        terminal_id: orchbee_workbench_protocol::TerminalId::parse(&format!(
            "{:032x}",
            u128::from_be_bytes(target.terminal_id.as_bytes())
        ))
        .ok()?,
        worker_id: orchbee_workbench_protocol::WorkerId::parse(&format!(
            "{:032x}",
            u128::from_be_bytes(target.worker.worker_id.as_bytes())
        ))
        .ok()?,
    })
}

fn is_disposed(status: Option<WorkbenchTabCloseStatus>) -> bool {
    matches!(
        status,
        Some(
            WorkbenchTabCloseStatus::DisposedAwaitingPublication { .. }
                | WorkbenchTabCloseStatus::Closed { .. }
        )
    )
}
