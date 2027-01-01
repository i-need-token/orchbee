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
    pub context: ClientContextTarget,
    pub tab: WorkbenchTabId,
    pub panel: WorkbenchPanelId,
    pub member: TerminalPresentationId,
    pub terminal: PresentationBinding,
    pub physical: AgentLaunchBinding,
    pub agent: String,
}
impl Target {
    /// The Context whose terminal runs this Agent, where a navigation to it lands.
    pub fn destination(&self) -> &ClientContextTarget {
        &self.context
    }

    /// Whether `row`, the Session's state row for this Agent's member, shows that its terminal
    /// still runs this Agent under the same launch binding.
    pub fn runs_in(&self, row: Option<&TerminalAgentStateRow>) -> bool {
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
#[expect(
    clippy::result_unit_err,
    reason = "application-private boundary whose callers only branch on failure"
)]
pub fn settled_states(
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
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Row {
    /// A child's projection carries its Panel's main terminal even when it has no Agent.
    pub primary: Option<Arc<MainTerminal>>,
    pub seen: bool,
    pub name: Option<String>,
    pub order: PlacementOrder,
    pub target: Target,
    pub label: String,
    /// Whether `label` is the Presentation's custom label rather than its creation label.
    pub label_custom: bool,
    /// The title of the conversation the terminal's Agent holds, as the Server reads it.
    pub conversation_title: Option<String>,
    pub workspace: String,
    pub tab_label: Option<String>,
    pub terminal_title: TerminalTitleObservation,
    pub state: PanelAgentState,
    pub completion: orchbee_workbench_protocol::AgentCompletion,
    /// When the state the row shows began, in Unix milliseconds by the Server's clock.
    pub since: Option<u64>,
    pub sequence: WorkbenchRevision,
    pub metadata: PanelMetadataEffective,
    pub tokens: MetadataTokens,
    /// The machine its terminal runs on, where that differs from the row above it: a main
    /// terminal's Workspace, a child's main terminal.
    pub mark: Option<WorkbenchPlacement>,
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
pub struct PlacementOrder {
    pub(crate) workspace: Option<u64>,
    pub(crate) tab: u64,
    pub(crate) pane: u64,
}
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Checkpoint {
    pub session_id: SessionId,
    pub report_revision: WorkbenchRevision,
    pub contexts: Arc<[ClientContextTarget]>,
    pub view: AgentViewSnapshot,
    pub rows: Arc<[Row]>,
}
impl std::ops::Deref for Checkpoint {
    type Target = [Row];
    fn deref(&self) -> &[Row] {
        &self.rows
    }
}
pub type Observation = crate::machine_observation::outcome::Observation<Checkpoint>;
