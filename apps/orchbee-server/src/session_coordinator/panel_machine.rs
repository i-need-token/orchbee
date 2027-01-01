//! Starts a terminal of a Panel again on another machine under the Session gate: it reserves the
//! new terminal on that machine's Worker and shows it in a fresh Presentation in the old one's
//! place in one revision, records the stop of the terminal it replaces, which the maintenance turn
//! carries out on that terminal's Worker, or retires a binding whose terminal never ran or no
//! longer runs; and it settles the one launch. A restart in place carries the Agent reference the
//! caller read from the old terminal into the fresh Presentation, where it resumes once the new
//! shell started, and starts the program the old terminal was created with where a restart would. It
//! neither reaches a machine, reads a terminal's processes nor dispatches the launch.

use super::{IdleCloseMember, PostcommitCoordinationError, SessionCoordinator};
use crate::terminal_coordinator::{Completion, CreateInputs, PendingOperation, WorkerPlacement};
use orchbee_client_server_protocol::{
    StartMode, TerminalCreateRequest, WorkerConstraint, WorkerId, WorkingDirectory,
};
use orchbee_server::{
    PanelMachineChange, PanelMachinePreflight, RetainedAgentSession, WorkbenchGrant,
};
use orchbee_workbench_protocol::{
    PresentationBinding, ProtocolVersion, TerminalPresentationId, WorkbenchAction,
    WorkbenchCommand, WorkbenchCommandOutcome, WorkbenchCommandResult,
    WorkbenchCommandUnavailableReason, WorkbenchDirectoryPath, WorkbenchRejectionReason,
    WorkbenchRevision, WorkbenchTerminalGeometry,
};

/// A change of a terminal's machine, as the Session stands before that machine is reached.
pub(crate) struct PanelMachineProbe {
    pub(crate) change: PanelMachineChange,
    /// The folder the replaced terminal opens in again on the machine it runs on, once sampled.
    pub(crate) folder: Option<WorkbenchDirectoryPath>,
    /// For a change that asks first while something runs: the replaced terminal to read, or none
    /// for one that cannot run anything.
    pub(crate) idle: Option<IdleCloseMember>,
}

/// One terminal reserved on another machine and shown in a fresh Presentation, waiting for its
/// dispatch to settle.
pub(crate) struct PendingPanelMachine {
    terminal: Box<PendingOperation>,
    request_id: orchbee_workbench_protocol::WorkbenchRequestId,
    change: PanelMachineChange,
    presentation_id: TerminalPresentationId,
    binding: PresentationBinding,
    revision: WorkbenchRevision,
    geometry: WorkbenchTerminalGeometry,
    /// The folder the Agent reference carried into the fresh Presentation resumes in.
    agent_resume: Option<WorkbenchDirectoryPath>,
}

impl PendingPanelMachine {
    pub(crate) fn command(&self) -> &orchbee_capability_node_protocol::CapabilityNodeMessage {
        self.terminal.command()
    }

    pub(crate) fn terminal_mut(&mut self) -> &mut PendingOperation {
        &mut self.terminal
    }

    /// Whether an Agent reference waits in the fresh Presentation for its shell to start.
    pub(crate) const fn agent_resumes(&self) -> bool {
        self.agent_resume.is_some()
    }
}

/// A settled change of a terminal's machine: the command's answer, and the fresh Presentation and
/// folder whose carried Agent reference resumes now that its shell started there.
pub(crate) struct CompletedPanelMachine {
    pub(crate) result: WorkbenchCommandResult,
    pub(crate) agent_resume: Option<(TerminalPresentationId, WorkbenchDirectoryPath)>,
}

impl SessionCoordinator {
    /// What `command`, a `panel.set-machine` or `panel.set-machine-if-idle`, changes before any
    /// machine is reached, or its answer. `serving` places the Session's serving Workers, and
    /// `left` names the terminals still running on a Host older than their Worker.
    pub(crate) fn panel_machine_probe(
        &self,
        command: &WorkbenchCommand,
        serving: &[WorkerPlacement],
        left: &[orchbee_workbench_protocol::TerminalId],
    ) -> Result<PanelMachineProbe, Box<WorkbenchCommandResult>> {
        let workbench = self.workbench.as_ref().ok_or_else(|| {
            unavailable(
                command,
                WorkbenchCommandUnavailableReason::ServiceUnavailable,
            )
        })?;
        let grant = grant(workbench.session_id().clone());
        let change = match workbench.preflight_panel_machine(Some(&grant), command, left) {
            PanelMachinePreflight::Answered(result) => return Err(Box::new(result)),
            PanelMachinePreflight::Change(change) => change,
        };
        let asks = matches!(
            command.action,
            WorkbenchAction::PanelSetMachineIfIdle { .. }
        );
        let idle = match change.replaces() {
            Some(binding) if asks => Some(
                Self::idle_close_member(&self.terminals, workbench.session_id(), binding, serving)
                    // A terminal that cannot be read asks first.
                    .map_err(|_| self.confirmation_required(command))?,
            ),
            _ => None,
        };
        let folder = change
            .replaces()
            .and_then(|binding| self.opens_in(binding, self.terminal_directory(binding)));
        Ok(PanelMachineProbe {
            change,
            folder,
            idle,
        })
    }

    /// The answer of a change that asks first while its terminal runs something.
    pub(crate) fn confirmation_required(
        &self,
        command: &WorkbenchCommand,
    ) -> Box<WorkbenchCommandResult> {
        Box::new(WorkbenchCommandResult {
            protocol_version: ProtocolVersion,
            request_id: command.request_id.clone(),
            outcome: WorkbenchCommandOutcome::Rejected {
                revision: self
                    .workbench
                    .as_ref()
                    .map_or(WorkbenchRevision::new(0), |workbench| {
                        workbench.snapshot().revision
                    }),
                reason: WorkbenchRejectionReason::ConfirmationRequired,
            },
        })
    }

    /// Reserves the new terminal on the Worker `inputs` admit, in `cwd`, none for its home, and
    /// shows it in a fresh Presentation in place of the one `change` replaces, whose terminal's
    /// stop is recorded; no launch IPC is performed here. `agent`, the Agent reference the replaced
    /// terminal carries and the folder it resumes in, waits in the fresh Presentation.
    pub(crate) fn prepare_panel_machine(
        &mut self,
        command: &WorkbenchCommand,
        change: &PanelMachineChange,
        inputs: CreateInputs,
        cwd: Option<WorkingDirectory>,
        agent: Option<(RetainedAgentSession, WorkbenchDirectoryPath)>,
    ) -> Result<PendingPanelMachine, Box<WorkbenchCommandResult>> {
        let busy = || unavailable(command, WorkbenchCommandUnavailableReason::ServerBusy);
        let geometry = match &command.action {
            WorkbenchAction::PanelSetMachine { geometry, .. }
            | WorkbenchAction::PanelSetMachineIfIdle { geometry, .. } => *geometry,
            // This adapter owns only a change of a terminal's machine.
            _ => return Err(busy()),
        };
        let (Some(reference), Some(expiry), Some(worker), capture) = inputs.into_parts() else {
            return Err(unavailable(
                command,
                WorkbenchCommandUnavailableReason::NoCompatibleWorker,
            ));
        };
        let capture = if agent.is_some() {
            capture.for_agent()
        } else {
            capture
        };
        // The replaced terminal either stops through its Worker or no longer needs to.
        let replaced = change
            .replaces()
            .map(|binding| {
                let (terminal, worker) =
                    super::terminal_retirement::physical_ids(binding).ok_or_else(busy)?;
                let ended = self.terminals.is_definitively_uncreated(terminal, worker)
                    || self.terminals.terminal_gone(terminal, worker);
                if ended || self.terminals.stop_recordable(terminal, worker) {
                    Ok((terminal, worker, ended))
                } else {
                    Err(unavailable(
                        command,
                        WorkbenchCommandUnavailableReason::TerminalBusy,
                    ))
                }
            })
            .transpose()?;
        let worker_id = WorkerId::parse(&format!(
            "{:032x}",
            u128::from_be_bytes(worker.worker_id.as_bytes())
        ))
        .map_err(|_| busy())?;
        let start = super::tab_create::client_geometry(geometry).ok_or_else(busy)?;
        let at_terminal_limit = self.terminals.at_binding_limit();
        // A terminal started on another machine runs that machine's default shell.
        let program = change
            .replaces()
            .filter(|_| change.in_place())
            .and_then(|binding| {
                self.terminal_facts(std::slice::from_ref(binding))
                    .programs
                    .pop()
            })
            .map(|(_, program)| program);
        let launch = super::checkpoint_restore::restarted_launch(program.as_ref(), agent.is_some())
            .map_err(|_| busy())?;
        let again = launch.is_some();
        let mut terminal = self
            .terminals
            .plan_create(
                TerminalCreateRequest::new(
                    reference,
                    Some(WorkerConstraint::Exact { worker_id }),
                    cwd,
                    StartMode::Immediate { geometry: start },
                    launch,
                ),
                Some(worker),
                Some(expiry),
                &capture,
            )
            .map_err(|refused| {
                Box::new(WorkbenchCommandResult {
                    protocol_version: ProtocolVersion,
                    request_id: command.request_id.clone(),
                    outcome: match super::tab_create::terminal_preflight_reason(
                        &refused,
                        at_terminal_limit,
                    ) {
                        Ok(reason) => WorkbenchCommandOutcome::Unavailable {
                            reason: reason.into(),
                        },
                        Err(reason) => WorkbenchCommandOutcome::Rejected {
                            revision: self
                                .workbench
                                .as_ref()
                                .map_or(WorkbenchRevision::new(0), |workbench| {
                                    workbench.snapshot().revision
                                }),
                            reason,
                        },
                    },
                })
            })?;
        if again {
            terminal.start_again();
        }
        let binding = super::presentation_binding(terminal.authorization()).ok_or_else(busy)?;
        let launch_program = terminal.launch_program().cloned();
        let workbench = self.workbench.as_mut().ok_or_else(busy)?;
        let grant = grant(workbench.session_id().clone());
        let prepared = workbench.prepare_panel_machine(
            Some(&grant),
            command,
            change,
            binding.clone(),
            launch_program,
        )?;
        let presentation_id = prepared.presentation_id().clone();
        let pending = terminal.commit();
        let revision = prepared.commit();
        let agent_resume = agent.and_then(|(session, directory)| {
            self.workbench
                .as_mut()?
                .return_pending_agent_session(&presentation_id, session);
            Some(directory)
        });
        if let Some((terminal, worker, ended)) = replaced {
            // No committed Presentation shows the replaced terminal any more.
            if ended {
                let _retired = self.terminals.retire_gone(terminal, worker)
                    || self.terminals.retire_closed(terminal, worker, None);
            } else {
                self.terminals.record_stop(terminal, worker);
            }
        }
        Ok(PendingPanelMachine {
            terminal: pending,
            request_id: command.request_id.clone(),
            change: change.clone(),
            presentation_id,
            binding,
            revision,
            geometry,
            agent_resume,
        })
    }

    /// Settles the new terminal's one launch and records a known failure on its Presentation, as
    /// any creation does; the command's answer, and the carried Agent reference to resume once
    /// the new shell started. Nothing here retries.
    pub(crate) fn complete_panel_machine(
        &mut self,
        pending: PendingPanelMachine,
        completion: Completion,
        current_worker: Option<WorkerPlacement>,
    ) -> Result<CompletedPanelMachine, PostcommitCoordinationError> {
        let reference = pending.terminal.create_reference().clone();
        let directory_cause =
            super::tab_create::launch_directory_cause(pending.terminal.command(), &completion);
        let message = self
            .complete(pending.terminal, completion, current_worker)
            .map_err(|_mismatch| PostcommitCoordinationError)?;
        let terminal_outcome =
            super::tab_create::terminal_outcome(&reference, pending.geometry, &message)
                .ok_or(PostcommitCoordinationError)?;
        if let Some(workbench) = self.workbench.as_mut() {
            super::tab_create::record_launch_failure(
                workbench,
                &terminal_outcome,
                &pending.presentation_id,
                &pending.binding,
                None,
                directory_cause,
            );
        }
        let started = matches!(
            terminal_outcome,
            orchbee_workbench_protocol::WorkbenchTerminalOutcome::Started { .. }
        );
        let agent_resume = pending
            .agent_resume
            .filter(|_| started)
            .map(|directory| (pending.presentation_id.clone(), directory));
        let change = pending.change;
        Ok(CompletedPanelMachine {
            result: WorkbenchCommandResult {
                protocol_version: ProtocolVersion,
                request_id: pending.request_id,
                outcome: WorkbenchCommandOutcome::PanelTerminalCreated {
                    revision: pending.revision,
                    terminal_context_id: change.terminal_context_id().clone(),
                    tab_id: change.tab_id().clone(),
                    panel_id: change.panel_id().clone(),
                    presentation_id: pending.presentation_id,
                    terminal_outcome,
                },
            },
            agent_resume,
        })
    }
}

/// The grant a change of a terminal's machine acts under: it starts one terminal and stops another.
fn grant(session_id: orchbee_workbench_protocol::SessionId) -> WorkbenchGrant {
    WorkbenchGrant::manage_navigation_and_terminal_create(session_id).with_terminal_lifecycle()
}

fn unavailable(
    command: &WorkbenchCommand,
    reason: WorkbenchCommandUnavailableReason,
) -> Box<WorkbenchCommandResult> {
    Box::new(WorkbenchCommandResult {
        protocol_version: ProtocolVersion,
        request_id: command.request_id.clone(),
        outcome: WorkbenchCommandOutcome::Unavailable { reason },
    })
}
