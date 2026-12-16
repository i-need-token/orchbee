//! Submits one captured Panel split, placement, child or terminal content launch, close or Area operation and reads the matching
//! canonical projection while retaining known commit evidence. An outcome the Server cannot report
//! goes to the UI, which reads the layout again. It does not install UI membership or replay an
//! uncertain structural effect.

use super::{
    ClientExecutor, Result, SessionCarrier, SetupEntryExpiry, SetupOwner, SetupTarget, closed,
    event,
};
use crate::workbench_client::mailbox::{CommandLease, MutationResult, UiReply};
use crate::workbench_state::{
    CarrierFailure, MembershipResultKey, PaneKey, PanelCommit, PanelDecision, PanelIntent,
    PanelOperation, PanelPrecommit, PanelResult, PendingPanelCommit,
};
use orchbee_client_exchange::workbench::creation::{CreationRequest, CreationSubmission};
use orchbee_client_exchange::workbench::panel_close::{
    WorkbenchPanelCloseNotSubmitted, WorkbenchPanelCloseRequest, WorkbenchPanelCloseSubmission,
};
use orchbee_client_exchange::workbench::panel_placement::{
    WorkbenchPanelPlacementNotSubmitted, WorkbenchPanelPlacementPrecommit,
    WorkbenchPanelPlacementRequest, WorkbenchPanelPlacementSubmission,
};
use orchbee_client_exchange::workbench::panel_split::{
    WorkbenchPanelSplitNotSubmitted, WorkbenchPanelSplitRequest, WorkbenchPanelSplitSubmission,
};
use orchbee_workbench_protocol::{
    AgentStartSelector, CurrentDirectoryPanel, LaunchOptions, ProtocolVersion, WorkbenchAction,
    WorkbenchCommand, WorkbenchCommandOutcome, WorkbenchPanelTerminalTarget,
    WorkbenchRejectionReason, WorkbenchSnapshotOutcome,
};

mod area;

impl<C: SessionCarrier> ClientExecutor<C> {
    pub(super) async fn run_panel(
        &mut self,
        lease: &CommandLease,
        operation: PanelOperation,
    ) -> Result<()> {
        if self
            .mailbox
            .mark_panel_in_flight(&operation)
            .map_err(closed)?
            != MutationResult::Applied
        {
            return Err(CarrierFailure::Protocol);
        }
        let cutoff = self.effective_lease_cutoff(lease, operation.deadline())?;
        let baseline = operation.baseline();
        let command = |action| WorkbenchCommand {
            protocol_version: ProtocolVersion,
            request_id: operation.request_id().clone(),
            session_id: baseline.session_id().clone(),
            expected_revision: baseline.revision(),
            action,
        };
        let result = match operation.intent() {
            PanelIntent::Split {
                direction,
                label,
                geometry,
            } => {
                // The catalog id names the Agent; the Server resolves the command.
                let agent_start = match operation.agent_start() {
                    Some(provider) => Some(
                        orchbee_workbench_protocol::AgentStartSelector::parse(provider)
                            .ok_or(CarrierFailure::Protocol)?,
                    ),
                    None => None,
                };
                let request =
                    WorkbenchPanelSplitRequest::try_from(command(WorkbenchAction::PanelSplit {
                        terminal_context_id: baseline
                            .terminal_context_id()
                            .ok_or(CarrierFailure::Protocol)?
                            .clone(),
                        tab_id: operation.target().tab_id().clone(),
                        panel_id: operation.panel_id().clone(),
                        direction: *direction,
                        label: label.clone(),
                        custom_label: None,
                        geometry: *geometry,
                        launch: None,
                        profile: None,
                        options: Box::new(orchbee_workbench_protocol::LaunchOptions {
                            agent_start,
                            ..Default::default()
                        }),
                    }))
                    .map_err(|_command| CarrierFailure::Protocol)?;
                match self
                    .carrier
                    .exchanges()
                    .submit_workbench_panel_split(request, cutoff)
                {
                    WorkbenchPanelSplitSubmission::DefinitelyNotSubmitted(reason) => {
                        if matches!(
                            reason,
                            WorkbenchPanelSplitNotSubmitted::ConnectionUnavailable
                        ) || !self.carrier.is_connected()
                        {
                            return Err(CarrierFailure::Transport);
                        }
                        PanelResult::NotSubmitted
                    }
                    WorkbenchPanelSplitSubmission::DefinitePrecommit(precommit) => {
                        PanelResult::Precommit(precommit.into())
                    }
                    WorkbenchPanelSplitSubmission::Committed(commit) => {
                        if self.pending_panel.is_some() || self.pending_create.is_some() {
                            return Err(CarrierFailure::Protocol);
                        }
                        let commit = PanelCommit::Split(commit);
                        self.pending_panel =
                            Some(PendingPanelCommit::new(operation.clone(), commit.clone()));
                        // Keep the commit worker-owned through Snapshot failure, timed deposit
                        // and join.
                        PanelResult::Committed {
                            commit: Box::new(commit),
                            outcome: self.read_panel_snapshot(cutoff)?,
                        }
                    }
                    // No new identity can replay it; the UI reads the layout again.
                    WorkbenchPanelSplitSubmission::OutcomeUnknown { .. } => {
                        self.ensure_unknown_is_request_scoped()?;
                        PanelResult::OutcomeUnknown
                    }
                }
            }
            PanelIntent::CreateChild {
                label,
                geometry,
                source,
            } => {
                let terminal_context_id = baseline
                    .terminal_context_id()
                    .ok_or(CarrierFailure::Protocol)?
                    .clone();
                let panel_id = operation.panel_id().clone();
                // A folder names a place on one machine only, so the new child terminal, which
                // runs on its Panel's main terminal's machine, starts where the Server places it
                // when the terminal shown runs elsewhere.
                let beside_main = crate::machine_marks::Placements::of(
                    baseline.canonical_snapshot(),
                    &terminal_context_id,
                )
                .beside_main(source);
                let cwd = if let crate::workbench_projection::ClientContextLocation::Workspace {
                    workspace_id,
                    ..
                } = baseline.location()
                    && beside_main
                {
                    self.read_current_directory(
                        baseline.session_id(),
                        workspace_id,
                        Some(CurrentDirectoryPanel {
                            panel_id: panel_id.clone(),
                            presentation_id: source.clone(),
                        }),
                        cutoff,
                    )?
                } else {
                    None
                };
                let agent_start = operation
                    .agent_start()
                    .map(|agent| AgentStartSelector::parse(agent).ok_or(CarrierFailure::Protocol))
                    .transpose()?;
                let request = command(WorkbenchAction::PanelCreateTerminal {
                    terminal_context_id,
                    tab_id: operation.target().tab_id().clone(),
                    panel_id,
                    target: WorkbenchPanelTerminalTarget::Child {
                        label: label.clone(),
                        custom_label: None,
                        agent_start,
                    },
                    geometry: *geometry,
                    launch: operation.child_launch().cloned(),
                    profile: None,
                    options: Box::new(LaunchOptions {
                        cwd,
                        ..Default::default()
                    }),
                });
                self.submit_child_terminal(&operation, request, cutoff)?
            }
            PanelIntent::CreateContent { source, .. } => match operation.area_command() {
                // A Panel holds one content, so no command adds a terminal to one.
                None => PanelResult::NotSubmitted,
                Some(mut request) => {
                    // It starts in the directory of the terminal the Panel shows, as a child does.
                    if let Some(source) = source
                        && let crate::workbench_projection::ClientContextLocation::Workspace {
                            workspace_id,
                            ..
                        } = baseline.location()
                        && let WorkbenchAction::PanelCreateTerminal { options, .. } =
                            &mut request.action
                    {
                        options.cwd = self.read_current_directory(
                            baseline.session_id(),
                            workspace_id,
                            Some(CurrentDirectoryPanel {
                                panel_id: operation.panel_id().clone(),
                                presentation_id: source.clone(),
                            }),
                            cutoff,
                        )?;
                    }
                    self.submit_child_terminal(&operation, request, cutoff)?
                }
            },
            intent @ (PanelIntent::Close | PanelIntent::CloseIfIdle) => {
                let terminal_context_id = baseline
                    .terminal_context_id()
                    .ok_or(CarrierFailure::Protocol)?
                    .clone();
                let tab_id = operation.target().tab_id().clone();
                let panel_id = operation.panel_id().clone();
                let action = if matches!(intent, PanelIntent::CloseIfIdle) {
                    WorkbenchAction::PanelCloseIfIdle {
                        terminal_context_id,
                        tab_id,
                        panel_id,
                        presentation_id: operation.child_close().cloned(),
                    }
                } else {
                    WorkbenchAction::PanelClose {
                        terminal_context_id,
                        tab_id,
                        panel_id,
                        presentation_id: operation.child_close().cloned(),
                    }
                };
                let request = WorkbenchPanelCloseRequest::try_from(command(action))
                    .map_err(|_command| CarrierFailure::Protocol)?;
                match self
                    .carrier
                    .exchanges()
                    .submit_workbench_panel_close(request, cutoff)
                {
                    WorkbenchPanelCloseSubmission::DefinitelyNotSubmitted(reason) => {
                        if matches!(
                            reason,
                            WorkbenchPanelCloseNotSubmitted::ConnectionUnavailable
                        ) || !self.carrier.is_connected()
                        {
                            return Err(CarrierFailure::Transport);
                        }
                        PanelResult::NotSubmitted
                    }
                    WorkbenchPanelCloseSubmission::DefinitePrecommit(precommit) => {
                        PanelResult::Precommit(precommit.into())
                    }
                    WorkbenchPanelCloseSubmission::Accepted(accepted) => {
                        PanelResult::CloseAccepted(accepted)
                    }
                    WorkbenchPanelCloseSubmission::OutcomeUnknown { .. } => {
                        self.ensure_unknown_is_request_scoped()?;
                        PanelResult::OutcomeUnknown
                    }
                }
            }
            PanelIntent::Move {
                target_panel_id,
                direction,
            } => {
                let request =
                    WorkbenchPanelPlacementRequest::try_from(command(WorkbenchAction::PanelMove {
                        terminal_context_id: baseline
                            .terminal_context_id()
                            .ok_or(CarrierFailure::Protocol)?
                            .clone(),
                        tab_id: operation.target().tab_id().clone(),
                        panel_id: operation.panel_id().clone(),
                        target_panel_id: target_panel_id.clone(),
                        direction: *direction,
                    }))
                    .map_err(|_command| CarrierFailure::Protocol)?;
                match self
                    .carrier
                    .exchanges()
                    .submit_workbench_panel_placement(request, cutoff)
                {
                    WorkbenchPanelPlacementSubmission::DefinitelyNotSubmitted(reason) => {
                        if matches!(
                            reason,
                            WorkbenchPanelPlacementNotSubmitted::ConnectionUnavailable
                        ) || !self.carrier.is_connected()
                        {
                            return Err(CarrierFailure::Transport);
                        }
                        PanelResult::NotSubmitted
                    }
                    WorkbenchPanelPlacementSubmission::DefinitePrecommit(
                        WorkbenchPanelPlacementPrecommit::Rejected {
                            revision,
                            reason: WorkbenchRejectionReason::TabUnavailable,
                        },
                    ) => PanelResult::TabUnavailable {
                        revision,
                        outcome: self.read_panel_snapshot(cutoff)?,
                    },
                    WorkbenchPanelPlacementSubmission::DefinitePrecommit(precommit) => {
                        PanelResult::Precommit(precommit.into())
                    }
                    WorkbenchPanelPlacementSubmission::Unchanged { revision } => {
                        PanelResult::Unchanged(revision)
                    }
                    WorkbenchPanelPlacementSubmission::Committed(commit) => {
                        if self.pending_panel.is_some() || self.pending_create.is_some() {
                            return Err(CarrierFailure::Protocol);
                        }
                        let commit = PanelCommit::Move(commit);
                        self.pending_panel =
                            Some(PendingPanelCommit::new(operation.clone(), commit.clone()));
                        PanelResult::Committed {
                            commit: Box::new(commit),
                            outcome: self.read_panel_snapshot(cutoff)?,
                        }
                    }
                    WorkbenchPanelPlacementSubmission::OutcomeUnknown { .. } => {
                        self.ensure_unknown_is_request_scoped()?;
                        PanelResult::OutcomeUnknown
                    }
                }
            }
            PanelIntent::ContentMove { .. }
            | PanelIntent::ContentClose { .. }
            | PanelIntent::Relocate { .. }
            | PanelIntent::Merge { .. }
            | PanelIntent::TabRelocate { .. }
            | PanelIntent::AreaRelocate { .. }
            | PanelIntent::AreaSplitRatio { .. } => self.submit_area(&operation, cutoff)?,
        };
        let wait = self
            .mailbox
            .publish_panel_result_before(operation.clone(), result, cutoff, &self.clock)
            .await
            .map_err(event)?;
        let reply = self
            .mailbox
            .await_ui_reply(&wait)
            .await
            .map_err(closed)?
            .ok_or(CarrierFailure::Protocol)?;
        let UiReply::Panel(settlement) = reply else {
            return Err(CarrierFailure::Protocol);
        };
        if self
            .pending_panel
            .as_ref()
            .is_some_and(|pending| pending.operation() != &operation)
        {
            return Err(CarrierFailure::Protocol);
        }
        let result = match settlement.decision() {
            PanelDecision::Continue => {
                if settlement.desired().map(PaneKey::anchor) != Some(operation.target()) {
                    return Err(CarrierFailure::Protocol);
                }
                Ok(())
            }
            PanelDecision::Cleanup(cleanup) => {
                if cleanup.old() != operation.target()
                    || cleanup.result()
                        != &MembershipResultKey::Panel(operation.request_id().clone())
                    || settlement.desired().map(PaneKey::anchor) != Some(operation.target())
                {
                    return Err(CarrierFailure::Protocol);
                }
                self.run_membership_cleanup(lease, cleanup.clone()).await
            }
            PanelDecision::AttachRecovered(target) => {
                if settlement.desired() != Some(target.selected().key())
                    || self.focus_lane_attached(lease)
                {
                    return Err(CarrierFailure::Protocol);
                }
                self.setup_target(
                    SetupTarget::operation(target.clone())?,
                    SetupOwner::Lease(lease),
                    SetupEntryExpiry::Retire,
                )
                .await
                .map(|_| ())
            }
            PanelDecision::SettledWithoutAttachment if !self.focus_lane_attached(lease) => Ok(()),
            PanelDecision::SettledWithoutAttachment => Err(CarrierFailure::Protocol),
            PanelDecision::Retire => Err(CarrierFailure::AuthorityDivergence),
        };
        if result.is_ok() {
            self.pending_panel = None;
        }
        result
    }

    fn submit_child_terminal(
        &mut self,
        operation: &PanelOperation,
        command: WorkbenchCommand,
        cutoff: orchbee_client_exchange::time::Instant,
    ) -> Result<PanelResult> {
        let request = CreationRequest::try_from(command).map_err(|_| CarrierFailure::Protocol)?;
        let outcome = match self
            .carrier
            .exchanges()
            .submit_workbench_creation(request, cutoff)
        {
            CreationSubmission::NotSubmitted { .. } if !self.carrier.is_connected() => {
                return Err(CarrierFailure::Transport);
            }
            CreationSubmission::NotSubmitted { .. } => return Ok(PanelResult::NotSubmitted),
            CreationSubmission::Unknown { .. } => {
                self.ensure_unknown_is_request_scoped()?;
                return Ok(PanelResult::OutcomeUnknown);
            }
            CreationSubmission::Outcome(outcome) => *outcome,
        };
        use WorkbenchCommandOutcome as Outcome;
        let commit = match outcome {
            Outcome::PanelTerminalCreated {
                revision,
                terminal_context_id,
                tab_id,
                panel_id,
                presentation_id,
                ..
            }
            | Outcome::PanelTerminalPending {
                revision,
                terminal_context_id,
                tab_id,
                panel_id,
                presentation_id,
            } => PanelCommit::Child {
                revision,
                terminal_context_id,
                member: crate::workbench_projection::ClientMemberTarget {
                    tab: tab_id,
                    panel: panel_id,
                    presentation: presentation_id,
                },
            },
            Outcome::Rejected { revision, reason } => {
                return Ok(PanelResult::Precommit(PanelPrecommit::Rejected {
                    revision,
                    reason,
                }));
            }
            Outcome::Unavailable { reason } => {
                return Ok(PanelResult::Precommit(PanelPrecommit::Unavailable {
                    reason,
                }));
            }
            Outcome::Denied {} => return Ok(PanelResult::Precommit(PanelPrecommit::Denied)),
            _ => return Err(CarrierFailure::Protocol),
        };
        if self.pending_panel.is_some() || self.pending_create.is_some() {
            return Err(CarrierFailure::Protocol);
        }
        self.pending_panel = Some(PendingPanelCommit::new(operation.clone(), commit.clone()));
        Ok(PanelResult::Committed {
            commit: Box::new(commit),
            outcome: self.read_panel_snapshot(cutoff)?,
        })
    }

    fn read_panel_snapshot(
        &mut self,
        cutoff: orchbee_client_exchange::time::Instant,
    ) -> Result<WorkbenchSnapshotOutcome> {
        self.ensure_before(cutoff)?;
        let request_id = self
            .mailbox
            .allocate_workbench_request_id()
            .map_err(closed)?;
        self.read_workbench_before(request_id, cutoff)
    }
}
