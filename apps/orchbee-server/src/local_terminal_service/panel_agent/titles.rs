//! Physical title projection fenced against exact committed membership before and after I/O.
use super::super::{LocalTerminalService, placement};
use crate::worker_obcn_carrier::{
    WorkerOperationRequest, WorkerOperationResult, WorkerRequestHandle,
};
use orchbee_agent_observation_protocol::AgentLaunchBinding;
use orchbee_capability_node_protocol as node;
use orchbee_workbench_protocol::{
    PanelAgentAction, PanelAgentFailure, PanelAgentOutcome, PanelAgentRequest, PanelAgentResult,
    ProtocolVersion, TerminalAgentStateRow, TerminalPresentationId, TerminalTitleObservation,
    TerminalTitleRow, WorkbenchResponse, WorkbenchRevision, serialize_workbench_response,
};

fn identities(
    bindings: &[AgentLaunchBinding],
) -> Result<Vec<node::HostTerminalIdentity>, PanelAgentFailure> {
    let bytes = |s: &str| {
        u128::from_str_radix(s, 16)
            .map(u128::to_be_bytes)
            .map_err(|_| PanelAgentFailure::InvalidRequest)
    };
    bindings
        .iter()
        .map(|b| {
            Ok(node::HostTerminalIdentity::new(
                node::HostCreationId::from_bytes(bytes(b.generation.as_str())?)
                    .map_err(|_| PanelAgentFailure::InvalidRequest)?,
                node::HostEpoch::from_bytes(bytes(b.host_epoch.as_str())?)
                    .map_err(|_| PanelAgentFailure::InvalidRequest)?,
                node::HostTerminalId::from_bytes(bytes(b.host_terminal_id.as_str())?)
                    .map_err(|_| PanelAgentFailure::InvalidRequest)?,
            ))
        })
        .collect()
}
fn state_context(
    result: PanelAgentResult,
    bindings: &[AgentLaunchBinding],
) -> Result<
    (
        WorkbenchRevision,
        WorkbenchRevision,
        Vec<TerminalAgentStateRow>,
    ),
    PanelAgentFailure,
> {
    match result.outcome {
        PanelAgentOutcome::States {
            workbench_revision,
            report_revision,
            presentations,
        } if presentations.len() == bindings.len()
            && presentations.iter().zip(bindings).all(|(row, b)| {
                row.presentation_id.as_str() == b.presentation_id.as_str()
                    && row.snapshot.as_ref().is_some_and(|s| &s.binding == b)
            }) =>
        {
            Ok((workbench_revision, report_revision, presentations))
        }
        PanelAgentOutcome::Failed { reason } => Err(reason),
        PanelAgentOutcome::CompletionAcknowledged { .. }
        | PanelAgentOutcome::Titles { .. }
        | PanelAgentOutcome::PresentationTitles { .. }
        | PanelAgentOutcome::Confirmations { .. }
        | PanelAgentOutcome::ConfirmationChosen { .. }
        | PanelAgentOutcome::QuotaResumes { .. }
        | PanelAgentOutcome::QuotaResumeChosen { .. }
        | PanelAgentOutcome::Conversation { .. }
        | PanelAgentOutcome::InterfaceActed { .. }
        | PanelAgentOutcome::Interface { .. }
        | PanelAgentOutcome::StartRecorded { .. }
        | PanelAgentOutcome::LastAnswer { .. }
        | PanelAgentOutcome::MessageArrived { .. }
        | PanelAgentOutcome::Directories { .. }
        | PanelAgentOutcome::TypedStartAccepted { .. }
        | PanelAgentOutcome::PresentationsRead { .. }
        | PanelAgentOutcome::Explained { .. }
        | PanelAgentOutcome::Identified { .. }
        | PanelAgentOutcome::States { .. }
        | PanelAgentOutcome::Observed { .. }
        | PanelAgentOutcome::Read { .. }
        | PanelAgentOutcome::PresentationReported { .. }
        | PanelAgentOutcome::Reported { .. } => Err(PanelAgentFailure::BindingChanged),
    }
}
fn project_titles(
    bindings: &[AgentLaunchBinding],
    physical: &[node::HostTerminalIdentity],
    rows: &[node::TerminalTitleRow],
) -> Result<Vec<TerminalTitleRow>, PanelAgentFailure> {
    bindings
        .iter()
        .zip(physical)
        .map(|(binding, id)| {
            let row = rows
                .iter()
                .find(|row| &row.identity == id)
                .ok_or(PanelAgentFailure::Unavailable)?;
            Ok(TerminalTitleRow {
                binding: binding.clone(),
                observation: match &row.observation {
                    node::TerminalTitleObservation::Unavailable => {
                        TerminalTitleObservation::Unavailable {}
                    }
                    node::TerminalTitleObservation::Observed { revision, title } => {
                        TerminalTitleObservation::Observed {
                            revision: WorkbenchRevision::new(revision.get()),
                            title: title.clone(),
                        }
                    }
                },
            })
        })
        .collect()
}
impl LocalTerminalService {
    /// The serving carrier of each binding's own Worker, on whichever node it runs, as the
    /// Session's registration facts name it.
    fn title_workers(
        &self,
        bindings: &[AgentLaunchBinding],
    ) -> Result<Vec<WorkerRequestHandle>, PanelAgentFailure> {
        let workers = self
            .workers
            .lock()
            .map_err(|_| PanelAgentFailure::Unavailable)?;
        let coordinator = self
            .coordinator
            .lock()
            .map_err(|_| PanelAgentFailure::Unavailable)?;
        let facts = coordinator
            .agent_registration_snapshot()
            .map_err(|_| PanelAgentFailure::Unavailable)?;
        bindings
            .iter()
            .map(|binding| {
                facts
                    .iter()
                    .find(|fact| {
                        fact.presentation_id().as_str() == binding.presentation_id.as_str()
                    })
                    .and_then(|fact| workers.handle_at(fact.worker_id(), fact.worker_generation()))
                    .ok_or(PanelAgentFailure::Unavailable)
            })
            .collect()
    }
    /// One title read per Worker, of the distinct terminals `physical` names on it.
    fn read_titles(
        &self,
        handles: &[WorkerRequestHandle],
        physical: &[node::HostTerminalIdentity],
    ) -> Result<Vec<node::TerminalTitleRow>, PanelAgentFailure> {
        let mut rows = Vec::new();
        let mut asked: Vec<std::num::NonZeroU64> = Vec::new();
        for handle in handles {
            if asked.contains(&handle.generation()) {
                continue;
            }
            asked.push(handle.generation());
            let mut unique = Vec::new();
            for (id, owner) in physical.iter().zip(handles) {
                if owner.generation() == handle.generation() && !unique.contains(id) {
                    unique.push(*id);
                }
            }
            let query = node::TerminalTitlesRequest {
                request_id: self
                    .next_viewer_operation()
                    .ok_or(PanelAgentFailure::Unavailable)?,
                worker_id: node::WorkerId::from_bytes(handle.worker_id().as_bytes())
                    .map_err(|_| PanelAgentFailure::Unavailable)?,
                worker_generation: node::WorkerGeneration::new(handle.generation()),
                identities: unique,
            };
            match handle
                .request(WorkerOperationRequest::Titles(query.clone()))
                .map_err(|_| PanelAgentFailure::Unavailable)?
            {
                WorkerOperationResult::Titles(result) if result.answers(&query) => {
                    rows.extend(result.rows);
                }
                _ => return Err(PanelAgentFailure::Unavailable),
            }
        }
        Ok(rows)
    }
    pub(super) fn read_panel_titles(&self, request: &PanelAgentRequest) -> PanelAgentResult {
        let read = || -> Result<PanelAgentOutcome, PanelAgentFailure> {
            request
                .validate()
                .map_err(|_| PanelAgentFailure::InvalidRequest)?;
            let PanelAgentAction::Titles { bindings } = &request.action else {
                return Err(PanelAgentFailure::InvalidRequest);
            };
            let handles = self.title_workers(bindings)?;
            let mut probe = request.clone();
            probe.action = PanelAgentAction::States {
                presentation_ids: bindings
                    .iter()
                    .map(|b| {
                        TerminalPresentationId::parse(b.presentation_id.as_str())
                            .map_err(|_| PanelAgentFailure::InvalidRequest)
                    })
                    .collect::<Result<_, _>>()?,
            };
            let before = state_context(self.execute_panel_agent(probe.clone()), bindings)?;
            let physical = identities(bindings)?;
            let rows = self.read_titles(&handles, &physical)?;
            let after = state_context(self.execute_panel_agent(probe), bindings)?;
            let current = self.title_workers(bindings)?;
            if before != after
                || handles.iter().zip(&current).any(|(read, now)| {
                    !read.is_active() || placement(Some(read)) != placement(Some(now))
                })
            {
                return Err(PanelAgentFailure::BindingChanged);
            }
            let presentations = project_titles(bindings, &physical, &rows)?;
            Ok(PanelAgentOutcome::Titles {
                workbench_revision: before.0,
                presentations,
            })
        };
        let mut result = PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            session_id: request.session_id.clone(),
            outcome: read().unwrap_or_else(|reason| PanelAgentOutcome::Failed { reason }),
        };
        if serialize_workbench_response(&WorkbenchResponse::PanelAgent(result.clone())).is_err() {
            result.outcome = PanelAgentOutcome::Failed {
                reason: PanelAgentFailure::ResultTooLarge,
            };
        }
        result
    }
}

#[cfg(all(test, windows))]
mod tests;
