//! Submits a Panel operation's Area request: a content's move or close, a Tab's move, or the move
//! or merge of the Area it sits in, through the Area command exchange, or the whole Panel's move into
//! another Panel, a new Tab or a new floating window through `panel.relocate`. A commit stays
//! worker-owned with the layout read after it, as a split's does; a terminal content's accepted
//! close goes to the UI to follow as a child terminal's close is followed.

use super::super::{ClientExecutor, Result, SessionCarrier};
use crate::workbench_state::{
    CarrierFailure, ContentLanding, PanelCommit, PanelIntent, PanelOperation, PanelPrecommit,
    PanelResult, PendingPanelCommit,
};
use orchbee_client_exchange::time::Instant;
use orchbee_client_exchange::workbench::area_command::{
    WorkbenchAreaCommandCommit, WorkbenchAreaCommandNotSubmitted, WorkbenchAreaCommandPrecommit,
    WorkbenchAreaCommandRequest, WorkbenchAreaCommandSubmission,
};
use orchbee_client_exchange::workbench::panel_relocate::{
    WorkbenchPanelRelocateNotSubmitted, WorkbenchPanelRelocatePrecommit,
    WorkbenchPanelRelocateRequest, WorkbenchPanelRelocateSubmission,
};
use orchbee_workbench_protocol::exchange::WorkbenchPanelCloseAccepted;
use orchbee_workbench_protocol::{WorkbenchAction, WorkbenchPanelRelocateDestination};

impl<C: SessionCarrier> ClientExecutor<C> {
    pub(super) fn submit_area(
        &mut self,
        operation: &PanelOperation,
        cutoff: Instant,
    ) -> Result<PanelResult> {
        let command = operation.area_command().ok_or(CarrierFailure::Protocol)?;
        let (terminal_context_id, tab_id, panel_id) = (
            operation
                .baseline()
                .terminal_context_id()
                .ok_or(CarrierFailure::Protocol)?
                .clone(),
            operation.target().tab_id().clone(),
            operation.panel_id().clone(),
        );
        if matches!(command.action, WorkbenchAction::PanelRelocate { .. }) {
            let request = WorkbenchPanelRelocateRequest::try_from(command)
                .map_err(|_command| CarrierFailure::Protocol)?;
            return self.submit_relocate(operation, request, cutoff);
        }
        let request = WorkbenchAreaCommandRequest::try_from(command)
            .map_err(|_command| CarrierFailure::Protocol)?;
        let commit = match self
            .carrier
            .exchanges()
            .submit_workbench_area_command(request, cutoff)
        {
            WorkbenchAreaCommandSubmission::DefinitelyNotSubmitted(reason) => {
                if matches!(
                    reason,
                    WorkbenchAreaCommandNotSubmitted::ConnectionUnavailable
                ) || !self.carrier.is_connected()
                {
                    return Err(CarrierFailure::Transport);
                }
                return Ok(PanelResult::NotSubmitted);
            }
            WorkbenchAreaCommandSubmission::DefinitePrecommit(precommit) => {
                return Ok(PanelResult::Precommit(match precommit {
                    WorkbenchAreaCommandPrecommit::Rejected { revision, reason } => {
                        PanelPrecommit::Rejected { revision, reason }
                    }
                    WorkbenchAreaCommandPrecommit::Denied => PanelPrecommit::Denied,
                    WorkbenchAreaCommandPrecommit::Unavailable { reason } => {
                        PanelPrecommit::Unavailable { reason }
                    }
                }));
            }
            // No new identity can replay it; the UI reads the layout again.
            WorkbenchAreaCommandSubmission::OutcomeUnknown { .. } => {
                self.ensure_unknown_is_request_scoped()?;
                return Ok(PanelResult::OutcomeUnknown);
            }
            WorkbenchAreaCommandSubmission::Committed(
                WorkbenchAreaCommandCommit::ContentCloseAccepted {
                    close_request_id,
                    accepted_revision,
                },
            ) => {
                return Ok(PanelResult::CloseAccepted(WorkbenchPanelCloseAccepted {
                    close_request_id,
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    accepted_revision,
                }));
            }
            WorkbenchAreaCommandSubmission::Committed(
                WorkbenchAreaCommandCommit::ContentMoved {
                    revision,
                    terminal_context_id: landing_context,
                    tab_id: landing_tab,
                    panel_id: landing_panel,
                },
            ) => PanelCommit::Area {
                revision,
                terminal_context_id,
                tab_id,
                panel_id,
                landing: Some(ContentLanding {
                    terminal_context_id: landing_context,
                    tab_id: landing_tab,
                    panel_id: landing_panel,
                }),
            },
            WorkbenchAreaCommandSubmission::Committed(
                WorkbenchAreaCommandCommit::ContentClosed { revision },
            ) => PanelCommit::Area {
                revision,
                terminal_context_id,
                tab_id,
                panel_id,
                landing: None,
            },
            // The exchange checked the merge target; the merged Tabs keep their identities, so the
            // operation's Panel lands there.
            WorkbenchAreaCommandSubmission::Committed(WorkbenchAreaCommandCommit::AreaMerged {
                revision,
            }) => {
                let PanelIntent::Merge { target } = operation.intent() else {
                    return Err(CarrierFailure::Protocol);
                };
                PanelCommit::Area {
                    revision,
                    terminal_context_id,
                    tab_id: tab_id.clone(),
                    panel_id: panel_id.clone(),
                    landing: Some(ContentLanding {
                        terminal_context_id: target.clone(),
                        tab_id,
                        panel_id,
                    }),
                }
            }
            // The moved Tab keeps its identity and its Panels, so this window shows it where it
            // landed at the Panel the operation chose there.
            WorkbenchAreaCommandSubmission::Committed(
                WorkbenchAreaCommandCommit::TabRelocated {
                    revision,
                    terminal_context_id: landing_context,
                    tab_id: landing_tab,
                },
            ) => {
                let PanelIntent::TabRelocate {
                    panel_id: landing_panel,
                    ..
                } = operation.intent()
                else {
                    return Err(CarrierFailure::Protocol);
                };
                PanelCommit::Area {
                    revision,
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    landing: Some(ContentLanding {
                        terminal_context_id: landing_context,
                        tab_id: landing_tab,
                        panel_id: landing_panel.clone(),
                    }),
                }
            }
            // A moved Area of Tabs keeps its Terminal Context and its Tabs.
            WorkbenchAreaCommandSubmission::Committed(
                WorkbenchAreaCommandCommit::AreaRelocated { revision },
            ) => {
                let PanelIntent::AreaRelocate { .. } = operation.intent() else {
                    return Err(CarrierFailure::Protocol);
                };
                PanelCommit::Area {
                    revision,
                    terminal_context_id: terminal_context_id.clone(),
                    tab_id: tab_id.clone(),
                    panel_id: panel_id.clone(),
                    landing: Some(ContentLanding {
                        terminal_context_id,
                        tab_id,
                        panel_id,
                    }),
                }
            }
            WorkbenchAreaCommandSubmission::Committed(WorkbenchAreaCommandCommit::Unchanged {
                revision,
            }) => return Ok(PanelResult::Unchanged(revision)),
            // A new share of a split of the layout leaves every Area of Tabs where it was.
            WorkbenchAreaCommandSubmission::Committed(
                WorkbenchAreaCommandCommit::SplitRatioConfigured { revision },
            ) => {
                let PanelIntent::AreaSplitRatio { .. } = operation.intent() else {
                    return Err(CarrierFailure::Protocol);
                };
                PanelCommit::Area {
                    revision,
                    terminal_context_id: terminal_context_id.clone(),
                    tab_id: tab_id.clone(),
                    panel_id: panel_id.clone(),
                    landing: Some(ContentLanding {
                        terminal_context_id,
                        tab_id,
                        panel_id,
                    }),
                }
            }
        };
        self.keep_area_commit(operation, commit, cutoff)
    }

    fn submit_relocate(
        &mut self,
        operation: &PanelOperation,
        request: WorkbenchPanelRelocateRequest,
        cutoff: Instant,
    ) -> Result<PanelResult> {
        let joins = matches!(
            operation.intent(),
            PanelIntent::Relocate {
                destination: WorkbenchPanelRelocateDestination::Panel { .. },
            }
        );
        let commit = match self
            .carrier
            .exchanges()
            .submit_workbench_panel_relocate(request, cutoff)
        {
            WorkbenchPanelRelocateSubmission::DefinitelyNotSubmitted(reason) => {
                if matches!(
                    reason,
                    WorkbenchPanelRelocateNotSubmitted::ConnectionUnavailable
                ) || !self.carrier.is_connected()
                {
                    return Err(CarrierFailure::Transport);
                }
                return Ok(PanelResult::NotSubmitted);
            }
            WorkbenchPanelRelocateSubmission::DefinitePrecommit(precommit) => {
                return Ok(PanelResult::Precommit(match precommit {
                    WorkbenchPanelRelocatePrecommit::Rejected { revision, reason } => {
                        PanelPrecommit::Rejected { revision, reason }
                    }
                    WorkbenchPanelRelocatePrecommit::Denied => PanelPrecommit::Denied,
                    WorkbenchPanelRelocatePrecommit::Unavailable { reason } => {
                        PanelPrecommit::Unavailable { reason }
                    }
                }));
            }
            WorkbenchPanelRelocateSubmission::OutcomeUnknown { .. } => {
                self.ensure_unknown_is_request_scoped()?;
                return Ok(PanelResult::OutcomeUnknown);
            }
            // Only a `panel` destination answers these.
            WorkbenchPanelRelocateSubmission::Unchanged { revision } if joins => {
                return Ok(PanelResult::Unchanged(revision));
            }
            WorkbenchPanelRelocateSubmission::Joined {
                revision,
                terminal_context_id: landing_context,
                tab_id: landing_tab,
                panel_id: landing_panel,
            } if joins => PanelCommit::Area {
                revision,
                terminal_context_id: operation
                    .baseline()
                    .terminal_context_id()
                    .ok_or(CarrierFailure::Protocol)?
                    .clone(),
                tab_id: operation.target().tab_id().clone(),
                panel_id: operation.panel_id().clone(),
                landing: Some(ContentLanding {
                    terminal_context_id: landing_context,
                    tab_id: landing_tab,
                    panel_id: landing_panel,
                }),
            },
            WorkbenchPanelRelocateSubmission::Unchanged { .. }
            | WorkbenchPanelRelocateSubmission::Joined { .. } => {
                return Err(CarrierFailure::Protocol);
            }
            // The Panel lands in the commit's target Tab: in the Area a transfer names, as a float's
            // or an emptied Tab's does, else in its own Area.
            WorkbenchPanelRelocateSubmission::Committed(commit) => {
                let landing_context = match (commit.transfer, operation.intent()) {
                    (Some(transfer), _) => Some(transfer.target_terminal_context_id),
                    (
                        None,
                        PanelIntent::Relocate {
                            destination: WorkbenchPanelRelocateDestination::NewTab { .. },
                        },
                    ) => Some(commit.terminal_context_id.clone()),
                    (None, _) => None,
                };
                PanelCommit::Area {
                    revision: commit.revision,
                    terminal_context_id: commit.terminal_context_id,
                    tab_id: commit.tab_id,
                    landing: landing_context.map(|terminal_context_id| ContentLanding {
                        terminal_context_id,
                        tab_id: commit.target_tab_id,
                        panel_id: commit.panel_id.clone(),
                    }),
                    panel_id: commit.panel_id,
                }
            }
        };
        self.keep_area_commit(operation, commit, cutoff)
    }

    /// Keeps `commit` worker-owned through the layout read after it, timed deposit and join.
    fn keep_area_commit(
        &mut self,
        operation: &PanelOperation,
        commit: PanelCommit,
        cutoff: Instant,
    ) -> Result<PanelResult> {
        if self.pending_panel.is_some() || self.pending_create.is_some() {
            return Err(CarrierFailure::Protocol);
        }
        self.pending_panel = Some(PendingPanelCommit::new(operation.clone(), commit.clone()));
        Ok(PanelResult::Committed {
            commit: Box::new(commit),
            outcome: self.read_panel_snapshot(cutoff)?,
        })
    }
}
