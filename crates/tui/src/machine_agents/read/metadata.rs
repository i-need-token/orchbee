//! An overlapping complete metadata/report checkpoint joined by exact member identity.
use super::{
    Instant, MAXIMUM_BYTES, ObservationPort, PanelAgentAction, PanelAgentRequest, Placement,
    ProtocolVersion, Snapshot, TerminalPresentationId, WorkbenchRevision,
};
use orchbee_workbench_protocol::{
    MAXIMUM_PANEL_AGENT_READ_ROWS, MAXIMUM_PANEL_METADATA_READ_ROWS, PanelAgentOutcome,
    PanelAgentView, PanelMetadataAction, PanelMetadataOutcome, PanelMetadataRequest,
    PanelMetadataRow, PresentationAgentRow, PresentationBinding, PresentationMetadataRow,
    WorkbenchPanelId,
};
use std::collections::BTreeMap;

pub(super) struct Extra {
    pub(super) metadata: PanelMetadataRow,
    pub(super) report: Option<PanelAgentView>,
}
struct Reader<'a, P> {
    port: &'a mut P,
    snapshot: &'a Snapshot,
    placements: &'a [Placement],
    deadline: Instant,
    bytes: &'a mut usize,
    physical_revision: Option<WorkbenchRevision>,
}
impl<P: ObservationPort> Reader<'_, P> {
    fn count<T: serde::Serialize>(&mut self, row: &T) -> Result<(), ()> {
        *self.bytes = self
            .bytes
            .checked_add(serde_json::to_vec(row).map_err(|_| ())?.len())
            .ok_or(())?;
        if *self.bytes > MAXIMUM_BYTES {
            Err(())
        } else {
            Ok(())
        }
    }
    fn binding(
        &self,
        member: &TerminalPresentationId,
        panel: &WorkbenchPanelId,
        binding: Option<&PresentationBinding>,
    ) -> Result<(), ()> {
        self.placements
            .iter()
            .find(|p| &p.member == member)
            .filter(|p| &p.panel == panel && Some(&p.terminal) == binding)
            .map(|_| ())
            .ok_or(())
    }
    fn metadata(
        &mut self,
        ids: &[TerminalPresentationId],
    ) -> Result<(WorkbenchRevision, Vec<PresentationMetadataRow>), ()> {
        self.port.check(self.deadline)?;
        let request_id = self.port.request_id()?;
        let reply = self
            .port
            .exchanges()
            .panel_metadata(
                PanelMetadataRequest {
                    protocol_version: ProtocolVersion,
                    request_id,
                    session_id: self.snapshot.session_id.clone(),
                    action: PanelMetadataAction::ReadPresentations {
                        presentation_ids: ids.to_vec(),
                    },
                },
                self.deadline,
            )
            .map_err(|_| ())?;
        match reply.outcome {
            PanelMetadataOutcome::PresentationsRead {
                workbench_revision,
                metadata_revision,
                presentations,
            } if workbench_revision == self.snapshot.revision
                && presentations.len() == ids.len() =>
            {
                for row in &presentations {
                    self.binding(
                        &row.presentation_id,
                        &row.panel.panel_id,
                        row.panel.binding.as_ref(),
                    )?;
                    self.count(row)?;
                }
                Ok((metadata_revision, presentations))
            }
            PanelMetadataOutcome::PresentationsRead { .. }
            | PanelMetadataOutcome::Read { .. }
            | PanelMetadataOutcome::PresentationReported { .. }
            | PanelMetadataOutcome::Reported { .. }
            | PanelMetadataOutcome::Failed { .. } => Err(()),
        }
    }
    fn reports(
        &mut self,
        ids: &[TerminalPresentationId],
    ) -> Result<(WorkbenchRevision, Vec<PresentationAgentRow>), ()> {
        self.port.check(self.deadline)?;
        let request_id = self.port.request_id()?;
        let reply = self
            .port
            .exchanges()
            .panel_agent(
                PanelAgentRequest {
                    protocol_version: ProtocolVersion,
                    request_id,
                    session_id: self.snapshot.session_id.clone(),
                    action: PanelAgentAction::ReadPresentations {
                        presentation_ids: ids.to_vec(),
                    },
                },
                self.deadline,
            )
            .map_err(|_| ())?;
        match reply.outcome {
            PanelAgentOutcome::PresentationsRead {
                workbench_revision,
                report_revision,
                presentations,
            } if workbench_revision == self.snapshot.revision
                && presentations.len() == ids.len()
                && self
                    .physical_revision
                    .is_none_or(|head| head == report_revision) =>
            {
                for row in &presentations {
                    self.binding(
                        &row.presentation_id,
                        &row.panel.panel_id,
                        row.panel.binding.as_ref(),
                    )?;
                    self.count(row)?;
                }
                Ok((report_revision, presentations))
            }
            PanelAgentOutcome::Titles { .. }
            | PanelAgentOutcome::PresentationTitles { .. }
            | PanelAgentOutcome::Confirmations { .. }
            | PanelAgentOutcome::ConfirmationChosen { .. }
            | PanelAgentOutcome::QuotaResumes { .. }
            | PanelAgentOutcome::QuotaResumeChosen { .. }
            | PanelAgentOutcome::CompletionAcknowledged { .. }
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
            | PanelAgentOutcome::Reported { .. }
            | PanelAgentOutcome::Failed { .. } => Err(()),
        }
    }
    /// The report of each terminal in `ids`, all under the one `revision`.
    fn all_reports(
        &mut self,
        ids: &[TerminalPresentationId],
        revision: &mut Option<WorkbenchRevision>,
    ) -> Result<BTreeMap<TerminalPresentationId, Option<PanelAgentView>>, ()> {
        let mut reports = BTreeMap::new();
        for chunk in ids.chunks(MAXIMUM_PANEL_AGENT_READ_ROWS) {
            let (head, rows) = self.reports(chunk)?;
            same(revision, head)?;
            for row in rows {
                if reports
                    .insert(row.presentation_id, row.panel.report)
                    .is_some()
                {
                    return Err(());
                }
            }
        }
        Ok(reports)
    }
    fn read(&mut self) -> Result<BTreeMap<TerminalPresentationId, Extra>, ()> {
        let ids: Vec<_> = self.placements.iter().map(|p| p.member.clone()).collect();
        let mut metadata = BTreeMap::new();
        let mut meta_revision = None;
        let mut report_revision = None;
        for chunk in ids.chunks(MAXIMUM_PANEL_METADATA_READ_ROWS) {
            let (revision, rows) = self.metadata(chunk)?;
            same(&mut meta_revision, revision)?;
            for row in rows {
                if metadata.insert(row.presentation_id, row.panel).is_some() {
                    return Err(());
                }
            }
        }
        let mut reports = self.all_reports(&ids, &mut report_revision)?;
        let (revision, rows) = self.metadata(&[])?;
        if !rows.is_empty() {
            return Err(());
        }
        same(&mut meta_revision, revision)?;
        let (revision, rows) = self.reports(&[])?;
        if !rows.is_empty() {
            return Err(());
        }
        same(&mut report_revision, revision)?;
        self.port.check(self.deadline)?;
        ids.into_iter()
            .map(|id| {
                let row = Extra {
                    metadata: metadata.remove(&id).ok_or(())?,
                    report: reports.remove(&id).ok_or(())?,
                };
                Ok((id, row))
            })
            .collect()
    }
}
fn same(held: &mut Option<WorkbenchRevision>, revision: WorkbenchRevision) -> Result<(), ()> {
    if held.is_some_and(|old| old != revision) {
        return Err(());
    }
    *held = Some(revision);
    Ok(())
}
pub(super) fn read(
    port: &mut impl ObservationPort,
    snapshot: &Snapshot,
    placements: &[Placement],
    deadline: Instant,
    bytes: &mut usize,
    physical_revision: Option<WorkbenchRevision>,
) -> Result<BTreeMap<TerminalPresentationId, Extra>, ()> {
    Reader {
        port,
        snapshot,
        placements,
        deadline,
        bytes,
        physical_revision,
    }
    .read()
}
/// The Agent reports alone of `placements`, under the report revision `revision`.
pub(super) fn reports(
    port: &mut impl ObservationPort,
    snapshot: &Snapshot,
    placements: &[Placement],
    deadline: Instant,
    bytes: &mut usize,
    revision: WorkbenchRevision,
) -> Result<BTreeMap<TerminalPresentationId, Option<PanelAgentView>>, ()> {
    let ids: Vec<_> = placements.iter().map(|p| p.member.clone()).collect();
    let mut revision = Some(revision);
    Reader {
        port,
        snapshot,
        placements,
        deadline,
        bytes,
        physical_revision: revision,
    }
    .all_reports(&ids, &mut revision)
}
