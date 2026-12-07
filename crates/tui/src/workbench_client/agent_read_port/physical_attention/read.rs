//! The physical attention read over one Session's observation port: one complete all-Session
//! physical checkpoint, fenced by Workbench and report revisions.

use super::{MAXIMUM_PHYSICAL_BYTES, MAXIMUM_PHYSICAL_ENTRIES, PhysicalRound};
use crate::machine_observation::port::ObservationPort;
use crate::workbench_client::agent_read_port::LaneFailure;
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    MAXIMUM_TERMINAL_AGENT_STATE_ROWS, PanelAgentAction, PanelAgentFailure, PanelAgentOutcome,
    PanelAgentRequest, PanelNode, ProtocolVersion, SnapshotReadIntent, TerminalAgentStateRow,
    TerminalAgentStateSnapshot, TerminalPresentationId, WorkbenchRequestId, WorkbenchRevision,
    WorkbenchSnapshotOutcome,
};
use std::collections::BTreeSet;

/// The physical Agent states of every terminal of the Session, read over `port` before
/// `deadline`.
///
/// # Errors
/// When the read must stop, the Session refuses it, or its answers do not form one complete round.
pub fn read(
    port: &mut impl ObservationPort,
    deadline: Instant,
) -> Result<PhysicalRound, LaneFailure> {
    Reader { port, deadline }.read()
}

struct Reader<'a, P> {
    port: &'a mut P,
    deadline: Instant,
}
impl<P: ObservationPort> Reader<'_, P> {
    fn id(&mut self) -> Result<WorkbenchRequestId, LaneFailure> {
        self.port
            .check(self.deadline)
            .map_err(|()| LaneFailure::Transport)?;
        self.port.request_id().map_err(|()| LaneFailure::Transport)
    }
    fn read(&mut self) -> Result<PhysicalRound, LaneFailure> {
        let request = SnapshotReadIntent {
            protocol_version: ProtocolVersion,
            request_id: self.id()?,
        };
        let snapshot = match self
            .port
            .exchanges()
            .submit_workbench_snapshot_read_before(request, self.deadline)
            .map_err(|_| LaneFailure::Transport)?
            .outcome
        {
            WorkbenchSnapshotOutcome::Available { snapshot } => snapshot,
            WorkbenchSnapshotOutcome::Denied {} => return Err(LaneFailure::Denied),
            WorkbenchSnapshotOutcome::Unavailable { .. } => return Err(LaneFailure::Unavailable),
        };
        let mut ids = Vec::new();
        for context in &snapshot.terminal_contexts {
            for tab in &context.tabs {
                presentations(&tab.root, &mut ids)?;
            }
        }
        let mut round = RoundBuilder::default();
        // The empty final request fences even an empty Session and rejects a revision splice.
        for chunk in ids
            .chunks(MAXIMUM_TERMINAL_AGENT_STATE_ROWS)
            .chain(std::iter::once([].as_slice()))
        {
            let request = PanelAgentRequest {
                protocol_version: ProtocolVersion,
                request_id: self.id()?,
                session_id: snapshot.session_id.clone(),
                action: PanelAgentAction::States {
                    presentation_ids: chunk.to_vec(),
                },
            };
            match self
                .port
                .exchanges()
                .panel_agent(request, self.deadline)
                .map_err(|_| LaneFailure::Transport)?
                .outcome
            {
                PanelAgentOutcome::States {
                    workbench_revision,
                    report_revision,
                    presentations,
                } if workbench_revision == snapshot.revision => {
                    round.accept(report_revision, presentations)?;
                }
                PanelAgentOutcome::Failed {
                    reason: PanelAgentFailure::Denied,
                } => return Err(LaneFailure::Denied),
                // This query consumes only its requested metadata/report payload; other receipt classes cannot answer that query.
                _ => return Err(LaneFailure::Unavailable),
            }
        }
        self.port
            .check(self.deadline)
            .map_err(|()| LaneFailure::Transport)?; // Deadline and cancellation are checked again before publication.
        round.finish()
    }
}
fn presentations(
    node: &PanelNode,
    ids: &mut Vec<TerminalPresentationId>,
) -> Result<(), LaneFailure> {
    match node {
        PanelNode::Panel {
            primary_presentation,
            child_presentations,
            ..
        } => {
            if ids.len() + 1 + child_presentations.len() > MAXIMUM_PHYSICAL_ENTRIES {
                return Err(LaneFailure::Unavailable);
            }
            ids.push(primary_presentation.presentation_id.clone());
            ids.extend(
                child_presentations
                    .iter()
                    .map(|p| p.presentation_id.clone()),
            );
        }
        PanelNode::Split { children, .. } => {
            for child in children.iter() {
                presentations(&child.node, ids)?;
            }
        }
    }
    Ok(())
}

#[derive(Default)]
struct RoundBuilder {
    revision: Option<WorkbenchRevision>,
    ids: BTreeSet<TerminalPresentationId>,
    states: Vec<TerminalAgentStateSnapshot>,
    bytes: usize,
}
impl RoundBuilder {
    fn accept(
        &mut self,
        revision: WorkbenchRevision,
        rows: Vec<TerminalAgentStateRow>,
    ) -> Result<(), LaneFailure> {
        if self.revision.is_some_and(|head| head != revision)
            || self.ids.len() + rows.len() > MAXIMUM_PHYSICAL_ENTRIES
        {
            return Err(LaneFailure::Unavailable);
        }
        for row in rows {
            if !self.ids.insert(row.presentation_id) {
                return Err(LaneFailure::Transport);
            }
            if let Some(state) = row.snapshot {
                self.bytes = self
                    .bytes
                    .checked_add(
                        serde_json::to_vec(&state)
                            .map_err(|_| LaneFailure::Transport)?
                            .len(),
                    )
                    .ok_or(LaneFailure::Unavailable)?;
                if self.bytes > MAXIMUM_PHYSICAL_BYTES {
                    return Err(LaneFailure::Unavailable);
                }
                self.states.push(state);
            }
        }
        self.revision = Some(revision);
        Ok(())
    }
    fn finish(self) -> Result<PhysicalRound, LaneFailure> {
        Ok(PhysicalRound {
            report_revision: self.revision.ok_or(LaneFailure::Transport)?,
            states: self.states,
        })
    }
}

#[cfg(test)]
mod tests;
