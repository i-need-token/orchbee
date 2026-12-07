//! The Panel report read over one Session's observation port: the scope's Panels' metadata and
//! Agent reports, two independently revisioned owners joined only across overlapping stable reads.

use super::{MAXIMUM_BYTES, PanelReport, Round, Scope};
use crate::machine_observation::port::ObservationPort;
use crate::workbench_client::agent_read_port::LaneFailure;
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    MAXIMUM_PANEL_AGENT_READ_ROWS, MAXIMUM_PANEL_METADATA_READ_ROWS, PanelAgentAction,
    PanelAgentFailure, PanelAgentOutcome, PanelAgentRequest, PanelMetadataAction,
    PanelMetadataFailure, PanelMetadataOutcome, PanelMetadataRequest, PresentationAgentRow,
    PresentationBinding, PresentationMetadataRow, ProtocolVersion, TerminalPresentationId,
    WorkbenchPanelId, WorkbenchRequestId, WorkbenchRevision,
};
use std::collections::BTreeMap;

/// The reports and metadata of `scope`'s Panels, read over `port` before `deadline`.
///
/// # Errors
/// When the read must stop, the Session refuses it, or its answers do not join into one round.
pub fn read(
    port: &mut impl ObservationPort,
    scope: Scope,
    deadline: Instant,
) -> Result<Round, LaneFailure> {
    let rows = Reader {
        port,
        scope: &scope,
        deadline,
    }
    .read()?;
    Ok(Round { scope, rows })
}

struct Reader<'a, P> {
    port: &'a mut P,
    scope: &'a Scope,
    deadline: Instant,
}
impl<P: ObservationPort> Reader<'_, P> {
    fn id(&mut self) -> Result<WorkbenchRequestId, LaneFailure> {
        self.port
            .check(self.deadline)
            .map_err(|()| LaneFailure::Transport)?;
        self.port.request_id().map_err(|()| LaneFailure::Transport)
    }
    fn metadata(
        &mut self,
        ids: &[TerminalPresentationId],
    ) -> Result<(WorkbenchRevision, Vec<PresentationMetadataRow>), LaneFailure> {
        let request = PanelMetadataRequest {
            protocol_version: ProtocolVersion,
            request_id: self.id()?,
            session_id: self.scope.session.clone(),
            action: PanelMetadataAction::ReadPresentations {
                presentation_ids: ids.to_vec(),
            },
        };
        let outcome = self
            .port
            .exchanges()
            .panel_metadata(request, self.deadline)
            .map_err(|_| LaneFailure::Transport)?
            .outcome;
        match outcome {
            PanelMetadataOutcome::PresentationsRead {
                workbench_revision,
                metadata_revision,
                presentations,
            } if workbench_revision == self.scope.revision => {
                for row in &presentations {
                    self.binding(
                        &row.presentation_id,
                        &row.panel.panel_id,
                        row.panel.binding.as_ref(),
                    )?;
                }
                Ok((metadata_revision, presentations))
            }
            PanelMetadataOutcome::Failed {
                reason: PanelMetadataFailure::Denied,
            } => Err(LaneFailure::Denied),
            // This query consumes only its requested metadata/report payload; other receipt classes cannot answer that query.
            _ => Err(LaneFailure::Unavailable),
        }
    }
    fn reports(
        &mut self,
        ids: &[TerminalPresentationId],
    ) -> Result<(WorkbenchRevision, Vec<PresentationAgentRow>), LaneFailure> {
        let request = PanelAgentRequest {
            protocol_version: ProtocolVersion,
            request_id: self.id()?,
            session_id: self.scope.session.clone(),
            action: PanelAgentAction::ReadPresentations {
                presentation_ids: ids.to_vec(),
            },
        };
        let outcome = self
            .port
            .exchanges()
            .panel_agent(request, self.deadline)
            .map_err(|_| LaneFailure::Transport)?
            .outcome;
        match outcome {
            PanelAgentOutcome::PresentationsRead {
                workbench_revision,
                report_revision,
                presentations,
            } if workbench_revision == self.scope.revision => {
                for row in &presentations {
                    self.binding(
                        &row.presentation_id,
                        &row.panel.panel_id,
                        row.panel.binding.as_ref(),
                    )?;
                }
                Ok((report_revision, presentations))
            }
            PanelAgentOutcome::Failed {
                reason: PanelAgentFailure::Denied,
            } => Err(LaneFailure::Denied),
            // This query consumes only its requested metadata/report payload; other receipt classes cannot answer that query.
            _ => Err(LaneFailure::Unavailable),
        }
    }
    fn binding(
        &self,
        presentation: &TerminalPresentationId,
        panel: &WorkbenchPanelId,
        binding: Option<&PresentationBinding>,
    ) -> Result<(), LaneFailure> {
        if self
            .scope
            .panels
            .iter()
            .find(|p| &p.presentation_id == presentation && &p.panel_id == panel)
            .map(|p| &p.binding)
            != binding
            || binding.is_none()
        {
            return Err(LaneFailure::Transport);
        }
        Ok(())
    }
    fn read(&mut self) -> Result<BTreeMap<WorkbenchPanelId, PanelReport>, LaneFailure> {
        let ids: Vec<_> = self
            .scope
            .panels
            .iter()
            .map(|p| p.presentation_id.clone())
            .collect();
        let mut metadata = BTreeMap::new();
        let mut reports = BTreeMap::new();
        let mut bytes = 0;
        let mut metadata_revision = None;
        let mut report_revision = None;
        for chunk in ids.chunks(MAXIMUM_PANEL_METADATA_READ_ROWS) {
            let (revision, rows) = self.metadata(chunk)?;
            same_revision(&mut metadata_revision, revision)?;
            for row in rows {
                count_bytes(
                    &mut bytes,
                    serde_json::to_vec(&row)
                        .map_err(|_| LaneFailure::Transport)?
                        .len(),
                )?;
                let row = row.panel;
                if metadata.insert(row.panel_id.clone(), row).is_some() {
                    return Err(LaneFailure::Transport);
                }
            }
        }
        for chunk in ids.chunks(MAXIMUM_PANEL_AGENT_READ_ROWS) {
            let (revision, rows) = self.reports(chunk)?;
            same_revision(&mut report_revision, revision)?;
            for row in rows {
                count_bytes(
                    &mut bytes,
                    serde_json::to_vec(&row)
                        .map_err(|_| LaneFailure::Transport)?
                        .len(),
                )?;
                let row = row.panel;
                if reports.insert(row.panel_id.clone(), row).is_some() {
                    return Err(LaneFailure::Transport);
                }
            }
        }
        let (revision, rows) = self.metadata(&[])?;
        if !rows.is_empty() {
            return Err(LaneFailure::Transport);
        }
        same_revision(&mut metadata_revision, revision)?;
        let (revision, rows) = self.reports(&[])?;
        if !rows.is_empty() {
            return Err(LaneFailure::Transport);
        }
        same_revision(&mut report_revision, revision)?;
        let mut joined = BTreeMap::new();
        for selected in &self.scope.panels {
            let id = selected.panel_id.clone();
            let metadata = metadata.remove(&id).ok_or(LaneFailure::Transport)?;
            let report = reports.remove(&id).ok_or(LaneFailure::Transport)?.report;
            let presentation = metadata.presentation(
                report.as_ref().and_then(|r| r.agent.as_deref()),
                report.as_ref().and_then(|r| r.authority_source.as_deref()),
            );
            joined.insert(
                id,
                PanelReport {
                    report,
                    metadata: presentation,
                    tokens: metadata.tokens,
                },
            );
        }
        if !metadata.is_empty() || !reports.is_empty() {
            return Err(LaneFailure::Transport);
        }
        Ok(joined)
    }
}
fn same_revision(
    held: &mut Option<WorkbenchRevision>,
    revision: WorkbenchRevision,
) -> Result<(), LaneFailure> {
    if held.is_some_and(|old| old != revision) {
        return Err(LaneFailure::Unavailable);
    }
    *held = Some(revision);
    Ok(())
}
fn count_bytes(bytes: &mut usize, count: usize) -> Result<(), LaneFailure> {
    *bytes = bytes
        .checked_add(count)
        .filter(|n| *n <= MAXIMUM_BYTES)
        .ok_or(LaneFailure::Unavailable)?;
    Ok(())
}
