//! A conditional Workspace, Tab or Panel Close reads the same evidence and decides by the same rule:
//! the Host inventory says which runtimes ended, and each live terminal's own evidence, read
//! through the process observer within one budget, says whether it runs anything beyond an idle
//! shell. Final admission then re-enters with that proof. No Session/registry lock spans IPC; no
//! inspection claims Worker Close ownership.
use super::super::{LocalTerminalService, lease_expiry, serving_placements, target_handle};
use super::evidence::CloseFacts;
use crate::page_registry::LeaveGate;
use crate::session_coordinator::{IdleCloseMember, ProcessObservationTarget, command_page_unsaved};
use crate::terminal_coordinator::WorkerPlacement;
use crate::worker_obcn_carrier::WorkerRequestHandle;
use crate::worker_registry::WorkerRegistry;
use orchbee_capability_node_protocol::{
    LifecycleTargetObservation, LifecycleTerminalPhase, TerminalLifecycleOutcome,
};
use orchbee_server::{WorkbenchTabCloseMemberRuntime, WorkbenchTabCloseRuntimeTarget};
use orchbee_workbench_protocol::{
    WorkbenchAction, WorkbenchCommand, WorkbenchCommandResult, WorkbenchRequestId,
};
use std::time::{Duration, Instant};

/// How long a conditional Tab or Panel Close reads before it decides with what it has. This
/// matches the Worker's own bound on one process sample, so a slow answer still arrives.
pub(in crate::local_terminal_service) const LEAF_EVIDENCE_BUDGET: Duration = Duration::from_secs(1);
/// A Workspace or a Tab set reads every Tab's terminals in turn, so its read has longer to finish.
pub(in crate::local_terminal_service) const WORKSPACE_EVIDENCE_BUDGET: Duration =
    Duration::from_secs(4);

impl LocalTerminalService {
    /// The Server decides whether closing one Workspace, Tab or Panel asks first. The Host
    /// inventory says which runtimes ended; each live one is read, and the scope closes unasked
    /// only when every member's own evidence shows nothing beyond an idle shell.
    pub(super) fn execute_close_if_idle(
        &self,
        command: WorkbenchCommand,
        leave: Option<&mut LeaveGate>,
    ) -> Option<WorkbenchCommandResult> {
        self.execute_close_if_idle_with(command, leave, |targets, deadline| {
            self.request_close_facts(targets, deadline)
        })
    }

    /// `read` returns one entry per live target, in order, holding what was read by `deadline`.
    /// With `leave`, the pages the Close unloads meet their leave gate once its terminals are
    /// proven quiet, under the Session gate of its final admission; a content Close, which closes
    /// its file or page as it is admitted, meets it first.
    pub(super) fn execute_close_if_idle_with(
        &self,
        mut command: WorkbenchCommand,
        mut leave: Option<&mut LeaveGate>,
        read: impl FnOnce(Vec<ProcessObservationTarget>, Instant) -> Vec<CloseFacts>,
    ) -> Option<WorkbenchCommandResult> {
        let workspace = matches!(command.action, WorkbenchAction::WorkspaceCloseIfIdle { .. });
        let content = matches!(command.action, WorkbenchAction::ContentCloseIfIdle { .. });
        let budget = if workspace {
            WORKSPACE_EVIDENCE_BUDGET
        } else {
            LEAF_EVIDENCE_BUDGET
        };
        let deadline = Instant::now().checked_add(budget)?;
        let (members, handles) = {
            let workers = self.workers.lock().ok();
            let handles = workers
                .as_deref()
                .map(WorkerRegistry::serving_handles)
                .unwrap_or_default();
            let serving: Vec<_> = handles.iter().filter_map(WorkerPlacement::of).collect();
            let mut coordinator = self.coordinator.lock().ok()?;
            if let Some(leave) = leave.as_deref_mut() {
                coordinator.continue_command(&mut command, leave);
                if content && !coordinator.command_leaves(&command, leave) {
                    return Some(command_page_unsaved(
                        &command,
                        coordinator.workbench_revision()?,
                    ));
                }
            }
            let prepared = if workspace {
                coordinator.prepare_workspace_idle_close(command.clone(), &serving)
            } else {
                coordinator.prepare_terminal_tab_idle_close(command.clone(), &serving)
            }?;
            match prepared {
                Ok(members) => (members, handles),
                Err(result) => return Some(result),
            }
        };
        let proof = self.idle_proof(&command.request_id, members, &handles, deadline, read);
        let result = {
            let workers = self.workers.lock().ok();
            let serving = workers
                .as_deref()
                .map(serving_placements)
                .unwrap_or_default();
            let mut coordinator = self.coordinator.lock().ok()?;
            if let Some(leave) = leave {
                coordinator.continue_command(&mut command, leave);
                if !content && proven_quiet(&proof) && !coordinator.command_leaves(&command, leave)
                {
                    return Some(command_page_unsaved(
                        &command,
                        coordinator.workbench_revision()?,
                    ));
                }
            }
            let available = self.close_maintenance.available();
            if workspace {
                coordinator.execute_workspace_close_with_idle_proof(
                    command,
                    &serving,
                    available,
                    Instant::now(),
                    &proof,
                )
            } else {
                coordinator.execute_terminal_tab_close_with_idle_proof(
                    command,
                    &serving,
                    available,
                    Instant::now(),
                    &proof,
                )
            }
        };
        self.close_maintenance.notify();
        result
    }

    /// One proof entry per member. A runtime stays unproven, and the close asks, unless the
    /// inventory shows it ended or its read shows nothing beyond an idle shell. `close_id` names
    /// the Close, or the Tab set, whose read-only inventory walks these are. Each runtime's
    /// inventory is walked through its own Worker's carrier in `serving`.
    pub(in crate::local_terminal_service) fn idle_proof(
        &self,
        close_id: &WorkbenchRequestId,
        members: Vec<IdleCloseMember>,
        serving: &[WorkerRequestHandle],
        deadline: Instant,
        read: impl FnOnce(Vec<ProcessObservationTarget>, Instant) -> Vec<CloseFacts>,
    ) -> Vec<WorkbenchTabCloseMemberRuntime> {
        let mut proof = Vec::with_capacity(members.len());
        let mut live = Vec::new();
        let mut inspected = true;
        for (member, observation) in members {
            let index = proof.len();
            proof.push(member);
            let WorkbenchTabCloseMemberRuntime::Runtime { target, .. } = proof[index] else {
                continue;
            };
            let Some(phase) = inspected
                .then(|| {
                    let handle =
                        target_handle(serving, target.worker_id(), target.worker_generation())?;
                    self.inspect_close_target(handle, close_id, target, deadline)
                })
                .flatten()
                .map(|observed| observed.phase)
            else {
                // One unknown member asks for the whole scope; nothing more is worth reading.
                inspected = false;
                continue;
            };
            if matches!(
                phase,
                LifecycleTerminalPhase::Exited { .. } | LifecycleTerminalPhase::Failed
            ) {
                proof[index] = WorkbenchTabCloseMemberRuntime::QuietRuntime {
                    target,
                    observed_phase: phase,
                };
            } else if let Some(observation) = observation {
                live.push((index, target, phase, observation));
            } else {
                inspected = false;
            }
        }
        if !inspected || live.is_empty() {
            return proof;
        }
        let facts = read(
            live.iter()
                .map(|(.., observation)| observation.clone())
                .collect(),
            deadline,
        );
        for ((index, target, phase, _), facts) in live.into_iter().zip(facts) {
            if facts.runs_nothing() {
                proof[index] = WorkbenchTabCloseMemberRuntime::QuietRuntime {
                    target,
                    observed_phase: phase,
                };
            }
        }
        proof
    }

    /// Reads one target, following generation-scoped pages when the Host serves inventory.
    pub(super) fn inspect_close_target(
        &self,
        handle: &WorkerRequestHandle,
        close_id: &WorkbenchRequestId,
        target: WorkbenchTabCloseRuntimeTarget,
        deadline: Instant,
    ) -> Option<LifecycleTargetObservation> {
        let expiry = lease_expiry()?;
        let mut cursor = None;
        let mut generation = None;
        let mut found = None;
        loop {
            if Instant::now() >= deadline {
                return None;
            }
            let request = self
                .coordinator
                .lock()
                .ok()?
                .prepare_close_inspection(target, close_id, cursor, expiry)?;
            let result = handle.submit_lifecycle(request).ok()?.wait().ok()?;
            if result.request() != request || Instant::now() >= deadline {
                return None;
            }
            let page = match result.outcome() {
                TerminalLifecycleOutcome::TargetObserved(target) => return target,
                TerminalLifecycleOutcome::InventoryPage(page) => page,
                _ => return None,
            };
            if generation.is_some_and(|generation| generation != page.inventory_generation)
                || (found.is_some() && page.target.is_some())
            {
                return None;
            }
            generation = Some(page.inventory_generation);
            found = found.or(page.target);
            cursor = page.next_cursor;
            if cursor.is_none() {
                return found;
            }
        }
    }
}

/// Whether `proof` lets a conditional Close run unasked: each member never started, its machine
/// stopped it for good, or its own evidence shows nothing beyond an idle shell. Final admission
/// still compares each with the exact runtime it was read from.
pub(in crate::local_terminal_service) fn proven_quiet(
    proof: &[WorkbenchTabCloseMemberRuntime],
) -> bool {
    proof.iter().all(|member| {
        matches!(
            member,
            WorkbenchTabCloseMemberRuntime::Uncreated { .. }
                | WorkbenchTabCloseMemberRuntime::MachineStopped { .. }
                | WorkbenchTabCloseMemberRuntime::QuietRuntime { .. }
        )
    })
}
