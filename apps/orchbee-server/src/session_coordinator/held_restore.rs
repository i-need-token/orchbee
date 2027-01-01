//! Starts the terminal of a Presentation a restore held because its directory was unavailable or
//! its terminal had ended before the restart, on the machine that terminal ran on: it admits the
//! request against the current hold, reserves and binds the terminal under the Session gate exactly
//! as restore does, and settles the one launch. It does not probe the directory, reach a machine,
//! dispatch the launch, or decide Agent resume delivery.

use super::{PostcommitCoordinationError, SessionCoordinator};
use crate::terminal_coordinator::{Completion, CreateInputs, PendingOperation, WorkerPlacement};
use orchbee_client_server_protocol::WorkingDirectory;
use orchbee_workbench_protocol::{
    PanelNode, Presentation, PresentationBinding, ProtocolVersion, TerminalPresentationId,
    WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome, WorkbenchCommandResult,
    WorkbenchCommandUnavailableReason, WorkbenchDirectoryPath, WorkbenchPanelId,
    WorkbenchPlacement, WorkbenchRejectionReason, WorkbenchRestoreDirectory, WorkbenchRevision,
    WorkbenchTabId, WorkbenchTerminalContextId,
};

/// What admission needs before the launch: the machine that serves it, and the saved directory
/// probed there.
pub(crate) struct HeldRestoreProbe {
    /// The machine the held Presentation's terminal runs on.
    pub(crate) placement: WorkbenchPlacement,
    /// None for home, or for an ended terminal's hold that names no directory.
    pub(crate) directory: Option<WorkbenchDirectoryPath>,
    /// Whether another machine said that it no longer has `directory` or cannot open it, so the
    /// terminal starts in that machine's home, as one started there again without a person does.
    pub(crate) gone: bool,
    /// The kept output the held Presentation replays when it starts, if any; none when a retained
    /// Agent reference resumes in the saved directory.
    pub(crate) output: Option<(TerminalPresentationId, u64)>,
}

/// One reserved and bound restore launch, waiting for its dispatch to settle.
pub(crate) struct PendingHeldRestore {
    terminal: Box<PendingOperation>,
    request_id: orchbee_workbench_protocol::WorkbenchRequestId,
    terminal_context_id: WorkbenchTerminalContextId,
    tab_id: WorkbenchTabId,
    panel_id: WorkbenchPanelId,
    presentation_id: TerminalPresentationId,
    binding: PresentationBinding,
    revision: WorkbenchRevision,
    /// The directory a retained Agent reference still waits for, when the shell starts there.
    agent_resume: Option<WorkbenchDirectoryPath>,
}

impl PendingHeldRestore {
    pub(crate) fn command(&self) -> &orchbee_capability_node_protocol::CapabilityNodeMessage {
        self.terminal.command()
    }

    /// Attaches the held Presentation's kept output; a refused seed starts without it.
    pub(crate) fn set_output_seed(&mut self, seed: Vec<u8>) {
        if self.terminal.set_output_seed(seed).is_err() {
            eprintln!(
                "orchbee-server diagnostic component=checkpoint operation=terminal-output stage=seed cause=refused"
            );
        }
    }
}

/// A settled restore launch and, when it started in the saved directory with a retained Agent
/// reference, the Presentation and directory a resume must find.
pub(crate) struct CompletedHeldRestore {
    pub(crate) result: WorkbenchCommandResult,
    pub(crate) agent_resume: Option<(TerminalPresentationId, WorkbenchDirectoryPath)>,
}

/// What the addressed Presentation's hold names.
struct Hold {
    /// The machine its terminal runs on.
    placement: WorkbenchPlacement,
    /// The directory it would start in, if any.
    directory: Option<WorkbenchDirectoryPath>,
    /// Whether its Agent reference still waits.
    agent_resume: bool,
}

struct Target<'a> {
    terminal_context_id: &'a WorkbenchTerminalContextId,
    tab_id: &'a WorkbenchTabId,
    panel_id: &'a WorkbenchPanelId,
    presentation_id: &'a TerminalPresentationId,
    directory: WorkbenchRestoreDirectory,
}

fn target(command: &WorkbenchCommand) -> Option<Target<'_>> {
    match &command.action {
        WorkbenchAction::PanelRestoreTerminal {
            terminal_context_id,
            tab_id,
            panel_id,
            presentation_id,
            directory,
        } => Some(Target {
            terminal_context_id,
            tab_id,
            panel_id,
            presentation_id,
            directory: *directory,
        }),
        // This adapter owns only the held restore action.
        _ => None,
    }
}

impl SessionCoordinator {
    /// Admits a held restore against the current hold and names the machine to reach and the
    /// directory to probe there.
    pub(crate) fn held_restore_probe(
        &self,
        command: &WorkbenchCommand,
    ) -> Result<HeldRestoreProbe, Box<WorkbenchCommandResult>> {
        let target = target(command).ok_or_else(|| {
            unavailable(
                command,
                WorkbenchCommandUnavailableReason::ServiceUnavailable,
            )
        })?;
        let hold = self.hold(command, &target)?;
        let saved = target.directory == WorkbenchRestoreDirectory::Saved;
        Ok(HeldRestoreProbe {
            placement: hold.placement,
            directory: hold.directory.filter(|_| saved),
            gone: false,
            // An Agent that resumes there shows its own conversation, so no kept output replays.
            output: (!(saved && hold.agent_resume))
                .then(|| self.restart_output(target.presentation_id))
                .flatten()
                .map(|token| (target.presentation_id.clone(), token)),
        })
    }

    /// Reserves the terminal and binds the held Presentation under this one gate. `probed` names the
    /// machine `inputs` admit it on and the saved directory the caller found available there, none
    /// when the hold names none and the shell starts in home; a changed hold refuses rather than
    /// launching somewhere the person did not see. Home drops the retained directory and Agent
    /// reference in the same critical section.
    pub(crate) fn prepare_held_restore(
        &mut self,
        command: &WorkbenchCommand,
        inputs: CreateInputs,
        probed: &HeldRestoreProbe,
    ) -> Result<PendingHeldRestore, Box<WorkbenchCommandResult>> {
        let busy = || unavailable(command, WorkbenchCommandUnavailableReason::ServerBusy);
        let target = target(command).ok_or_else(|| {
            unavailable(
                command,
                WorkbenchCommandUnavailableReason::ServiceUnavailable,
            )
        })?;
        let Hold {
            placement,
            directory: held,
            agent_resume,
        } = self.hold(command, &target)?;
        if placement != probed.placement {
            return Err(rejected(
                self,
                command,
                WorkbenchRejectionReason::PanelUnavailable,
            ));
        }
        if target.directory == WorkbenchRestoreDirectory::Saved && probed.directory != held {
            return Err(rejected(
                self,
                command,
                WorkbenchRejectionReason::PanelUnavailable,
            ));
        }
        let start = if probed.gone {
            WorkbenchRestoreDirectory::Home
        } else {
            target.directory
        };
        let cwd = match start {
            WorkbenchRestoreDirectory::Saved => held
                .as_ref()
                .map(|held| WorkingDirectory::parse(held.as_str()))
                .transpose()
                .map_err(|_| rejected(self, command, WorkbenchRejectionReason::PanelUnavailable))?,
            WorkbenchRestoreDirectory::Home => None,
        };
        let worker = inputs.worker().ok_or_else(|| {
            unavailable(
                command,
                WorkbenchCommandUnavailableReason::NoCompatibleWorker,
            )
        })?;
        let owner = orchbee_workbench_protocol::WorkerId::parse(&format!(
            "{:032x}",
            u128::from_be_bytes(worker.worker_id.as_bytes())
        ))
        .map_err(|_| busy())?;
        let restore = self
            .workbench
            .as_ref()
            .ok_or_else(busy)?
            .restoration_target(&placement, &owner, target.presentation_id)
            .map_err(|_| busy())?
            .filter(|restore| {
                restore.terminal_context_id() == target.terminal_context_id
                    && restore.tab_id() == target.tab_id
                    && restore.panel_id() == target.panel_id
            })
            .ok_or_else(|| rejected(self, command, WorkbenchRejectionReason::PanelUnavailable))?;
        let resumes = agent_resume && start == WorkbenchRestoreDirectory::Saved;
        let (terminal, binding, revision) = self
            .prepare_restore_binding(&restore, inputs, cwd, resumes)
            .map_err(|_| busy())?;
        let agent_resume = match start {
            WorkbenchRestoreDirectory::Saved => held.filter(|_| agent_resume),
            WorkbenchRestoreDirectory::Home => {
                if let Some(workbench) = self.workbench.as_mut() {
                    workbench.forget_restart_intent(target.presentation_id);
                }
                None
            }
        };
        Ok(PendingHeldRestore {
            terminal,
            request_id: command.request_id.clone(),
            terminal_context_id: target.terminal_context_id.clone(),
            tab_id: target.tab_id.clone(),
            panel_id: target.panel_id.clone(),
            presentation_id: target.presentation_id.clone(),
            binding,
            revision,
            agent_resume,
        })
    }

    /// Settles the one dispatched launch and records a known failure on its Presentation, as any
    /// creation does. Nothing here retries.
    pub(crate) fn complete_held_restore(
        &mut self,
        pending: PendingHeldRestore,
        completion: Completion,
        current_worker: Option<WorkerPlacement>,
    ) -> Result<CompletedHeldRestore, PostcommitCoordinationError> {
        let terminal_outcome = self.settle_restored_launch(
            pending.terminal,
            completion,
            current_worker,
            &pending.presentation_id,
            &pending.binding,
        )?;
        let started = matches!(
            terminal_outcome,
            orchbee_workbench_protocol::WorkbenchTerminalOutcome::Started { .. }
        );
        let agent_resume = pending
            .agent_resume
            .filter(|_| started)
            .map(|directory| (pending.presentation_id.clone(), directory));
        Ok(CompletedHeldRestore {
            result: WorkbenchCommandResult {
                protocol_version: ProtocolVersion,
                request_id: pending.request_id,
                outcome: WorkbenchCommandOutcome::PanelTerminalCreated {
                    revision: pending.revision,
                    terminal_context_id: pending.terminal_context_id,
                    tab_id: pending.tab_id,
                    panel_id: pending.panel_id,
                    presentation_id: pending.presentation_id,
                    terminal_outcome,
                },
            },
            agent_resume,
        })
    }

    /// The addressed Presentation's hold, or the refusal for a request that no longer addresses a
    /// held Presentation.
    fn hold(
        &self,
        command: &WorkbenchCommand,
        target: &Target<'_>,
    ) -> Result<Hold, Box<WorkbenchCommandResult>> {
        let workbench = self.workbench.as_ref().ok_or_else(|| {
            unavailable(
                command,
                WorkbenchCommandUnavailableReason::ServiceUnavailable,
            )
        })?;
        let snapshot = workbench.snapshot();
        if command.session_id != snapshot.session_id {
            return Err(rejected(
                self,
                command,
                WorkbenchRejectionReason::SessionMismatch,
            ));
        }
        let held = snapshot
            .terminal_contexts
            .iter()
            .find(|context| &context.terminal_context_id == target.terminal_context_id)
            .and_then(|context| context.tabs.iter().find(|tab| &tab.tab_id == target.tab_id))
            .and_then(|tab| presentation(&tab.root, target.panel_id, target.presentation_id))
            .filter(|presentation| presentation.binding.is_none())
            .and_then(|presentation| {
                let failure = presentation.launch_failure.as_ref()?;
                let workspace = snapshot
                    .navigation
                    .context_placement(target.terminal_context_id);
                Some(Hold {
                    placement: presentation.placement(&workspace),
                    directory: failure.hold()?.saved_directory().cloned(),
                    agent_resume: failure.agent_resume,
                })
            });
        held.ok_or_else(|| rejected(self, command, WorkbenchRejectionReason::PanelUnavailable))
    }
}

fn presentation<'a>(
    node: &'a PanelNode,
    panel: &WorkbenchPanelId,
    presentation: &TerminalPresentationId,
) -> Option<&'a Presentation> {
    match node {
        PanelNode::Panel(found) if &found.panel_id == panel => found
            .presentations()
            .find(|member| &member.presentation_id == presentation),
        PanelNode::Panel(_) => None,
        PanelNode::Split { children, .. } => children
            .iter()
            .find_map(|slot| self::presentation(&slot.node, panel, presentation)),
    }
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

fn rejected(
    coordinator: &SessionCoordinator,
    command: &WorkbenchCommand,
    reason: WorkbenchRejectionReason,
) -> Box<WorkbenchCommandResult> {
    Box::new(WorkbenchCommandResult {
        protocol_version: ProtocolVersion,
        request_id: command.request_id.clone(),
        outcome: WorkbenchCommandOutcome::Rejected {
            revision: coordinator
                .workbench
                .as_ref()
                .map_or(WorkbenchRevision::new(0), |workbench| {
                    workbench.snapshot().revision
                }),
            reason,
        },
    })
}
