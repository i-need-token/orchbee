//! Settled Agent observation values: one machine's bounded Agent rows, their exact targets,
//! and the checkpoint that fences them. Observation jobs produce them; Client state holds them.

// module-layer: values

use crate::client_context::ClientContextTarget;
use orchbee_agent_observation_protocol::AgentLaunchBinding;
use orchbee_workbench_protocol::{
    AgentViewSnapshot, MetadataTokens, PanelAgentOutcome, PanelAgentState, PanelMetadataEffective,
    PresentationBinding, SessionId, Snapshot, TerminalAgentStateRow, TerminalPresentationId,
    TerminalTitleObservation, WorkbenchPanelId, WorkbenchPlacement, WorkbenchRevision,
    WorkbenchTabId,
};
use std::sync::Arc;

pub(crate) const MAXIMUM_ROWS: usize = 4096;

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Target {
    pub(crate) context: ClientContextTarget,
    pub(crate) tab: WorkbenchTabId,
    pub(crate) panel: WorkbenchPanelId,
    pub(crate) member: TerminalPresentationId,
    pub(crate) terminal: PresentationBinding,
    pub(crate) physical: AgentLaunchBinding,
    pub(crate) agent: String,
}
impl Target {
    /// The Context whose terminal runs this Agent, where a navigation to it lands.
    pub fn destination(&self) -> &ClientContextTarget {
        &self.context
    }

    /// Whether `row`, the Session's state row for this Agent's member, shows that its terminal
    /// still runs this Agent under the same launch binding.
    pub(crate) fn runs_in(&self, row: Option<&TerminalAgentStateRow>) -> bool {
        row.and_then(|row| row.snapshot.as_ref())
            .is_some_and(|state| {
                state.binding == self.physical && state.agent.as_ref() == Some(&self.agent)
            })
    }
}

/// The rows of a `states` answer for `ids`, read against `snapshot`, with the report revision that
/// fences them: one row for each of `ids`, under the snapshot's revision.
///
/// # Errors
/// When `outcome` is not such an answer.
pub(crate) fn settled_states(
    snapshot: &Snapshot,
    ids: &[TerminalPresentationId],
    outcome: PanelAgentOutcome,
) -> Result<(WorkbenchRevision, Vec<TerminalAgentStateRow>), ()> {
    match outcome {
        PanelAgentOutcome::States {
            workbench_revision,
            report_revision,
            presentations,
        } if workbench_revision == snapshot.revision
            && presentations.len() == ids.len()
            && ids.iter().all(|id| {
                presentations
                    .iter()
                    .filter(|r| &r.presentation_id == id)
                    .count()
                    == 1
            }) =>
        {
            Ok((report_revision, presentations))
        }
        PanelAgentOutcome::Titles { .. }
        | PanelAgentOutcome::PresentationTitles { .. }
        | PanelAgentOutcome::Confirmations { .. }
        | PanelAgentOutcome::ConfirmationChosen { .. }
        | PanelAgentOutcome::CompletionAcknowledged { .. }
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
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Row {
    /// A child's projection carries its Panel's main terminal even when it has no Agent.
    pub(crate) primary: Option<Arc<MainTerminal>>,
    pub(crate) seen: bool,
    pub(crate) name: Option<String>,
    pub(crate) order: PlacementOrder,
    pub(crate) target: Target,
    pub(crate) label: String,
    /// Whether `label` is the Presentation's custom label rather than its creation label.
    pub(crate) label_custom: bool,
    pub(crate) workspace: String,
    pub(crate) tab_label: Option<String>,
    pub(crate) terminal_title: TerminalTitleObservation,
    pub(crate) state: PanelAgentState,
    pub(crate) completion: orchbee_workbench_protocol::AgentCompletion,
    pub(crate) sequence: WorkbenchRevision,
    pub(crate) metadata: PanelMetadataEffective,
    pub(crate) tokens: MetadataTokens,
    /// The machine its terminal runs on, where that differs from the row above it: a main
    /// terminal's Workspace, a child's main terminal.
    pub(crate) mark: Option<WorkbenchPlacement>,
}
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MainTerminal {
    pub(crate) presentation: TerminalPresentationId,
    pub(crate) label: Option<String>,
    pub(crate) program: Option<String>,
    /// The machine it runs on, where that differs from its Workspace's.
    pub(crate) mark: Option<WorkbenchPlacement>,
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct PlacementOrder {
    pub(crate) workspace: Option<u64>,
    pub(crate) tab: u64,
    pub(crate) pane: u64,
}
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Checkpoint {
    pub(crate) session_id: SessionId,
    pub(crate) report_revision: WorkbenchRevision,
    pub(crate) contexts: Arc<[ClientContextTarget]>,
    pub(crate) view: AgentViewSnapshot,
    pub(crate) rows: Arc<[Row]>,
}
impl std::ops::Deref for Checkpoint {
    type Target = [Row];
    fn deref(&self) -> &[Row] {
        &self.rows
    }
}
pub type Observation = crate::machine_observation::outcome::Observation<Checkpoint>;
