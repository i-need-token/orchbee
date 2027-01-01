//! Explicit terminal Agent reports and reads; process proof is never a public request field.
use crate::{
    ContractError, PresentationBinding, ProtocolVersion, SessionId, TerminalPresentationId,
    WorkbenchPanelId, WorkbenchRequestId, WorkbenchRevision,
};
use orchbee_agent_observation_protocol::{AgentReportSequence, normalize_agent_report_label};
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::BTreeSet;
mod confirmation;
mod conversation;
mod directories;
mod explanation;
mod interface;
mod last_answer;
pub(super) mod manifest;
mod quota_resume;
mod screen_rows;
mod start;
mod surface;
pub use confirmation::{
    AgentConfirmationChoice, AgentConfirmationKind, AgentConfirmationPress, AgentConfirmationView,
    AgentConfirmationWait, MAXIMUM_AGENT_CONFIRMATION_ROWS, MAXIMUM_AGENT_CONFIRMATION_TEXT_BYTES,
    PresentationConfirmationRow,
};
pub use conversation::{
    AgentConversation, AgentConversationAbsence, AgentConversationEarlier, AgentConversationEnd,
    AgentConversationName, AgentConversationPlace, AgentConversationPresence,
    AgentConversationProvider, MAXIMUM_AGENT_CONVERSATION_EARLIER,
    MAXIMUM_AGENT_CONVERSATION_ID_BYTES, MAXIMUM_AGENT_CONVERSATION_PATH_BYTES,
};
pub use directories::PresentationDirectoryRow;
pub use interface::{
    AgentInterfaceChoice, AgentInterfaceDecision, AgentInterfaceDialog, AgentInterfaceIntent,
    AgentInterfaceMode, AgentInterfaceResult, AgentInterfaceRowName, AgentInterfaceStatus,
    AgentInterfaceStop, MAXIMUM_AGENT_COMMAND_NAME_BYTES, MAXIMUM_AGENT_INTERFACE_ANSWER_BYTES,
    MAXIMUM_AGENT_INTERFACE_DECISIONS, MAXIMUM_AGENT_INTERFACE_FIELD_BYTES,
    MAXIMUM_AGENT_INTERFACE_SUBJECT_ROWS, MAXIMUM_AGENT_INTERFACE_TEXT_BYTES,
    MAXIMUM_AGENT_INTERFACE_TEXTS, agent_command_line, agent_command_name,
};
pub use last_answer::{AgentLastAnswer, AgentLastAnswerAbsence, MAXIMUM_AGENT_ANSWER_BYTES};
pub use manifest::{
    AgentDetectionManifest, AgentManifestSource, AgentManifestWarning, AgentManifestWarningKind,
};
pub use quota_resume::{
    MAXIMUM_QUOTA_RESUME_ROWS, MAXIMUM_QUOTA_RESUME_SHOWN_PROMPT_BYTES, PresentationQuotaResumeRow,
    QuotaResumePhase, QuotaResumeStop, QuotaResumeView,
};
pub use screen_rows::{
    AgentScreenColor, AgentScreenRow, AgentScreenStretch, MAXIMUM_AGENT_SCREEN_ROWS,
    MAXIMUM_AGENT_SCREEN_STRETCHES, MAXIMUM_AGENT_SCREEN_TEXT_BYTES,
    MAXIMUM_AGENT_STATUS_LINE_ROWS,
};
pub use start::{
    AgentInterfaceStart, AgentStartState, AgentStartStop, MAXIMUM_AGENT_START_ROW_BYTES,
    MAXIMUM_AGENT_START_ROWS,
};
pub use surface::{
    AgentInterface, AgentInterfaceAbsence, AgentInterfaceAtWork, AgentInterfaceDraft,
    AgentInterfaceEnding, AgentInterfaceField, AgentInterfaceFormField, AgentInterfaceMeaning,
    AgentInterfaceModel, AgentInterfaceModels, AgentInterfaceOption, AgentInterfacePage,
    AgentInterfacePageAction, AgentInterfacePageAsk, AgentInterfaceQueued, AgentInterfaceReply,
    AgentInterfaceRetry, AgentInterfaceRow, AgentInterfaceRowKind, AgentInterfaceShell,
    AgentInterfaceShellState, AgentInterfaceSideQuestion, AgentInterfaceSideState,
    AgentInterfaceSize, AgentInterfaceSubagent, AgentInterfaceSurface, AgentInterfaceTab,
    AgentInterfaceWindow, MAXIMUM_AGENT_INTERFACE_EFFORTS, MAXIMUM_AGENT_INTERFACE_FORM_FIELDS,
    MAXIMUM_AGENT_INTERFACE_MODELS, MAXIMUM_AGENT_INTERFACE_OPTIONS,
    MAXIMUM_AGENT_INTERFACE_PAGE_ACTIONS, MAXIMUM_AGENT_INTERFACE_PAGE_ROWS,
    MAXIMUM_AGENT_INTERFACE_QUEUED, MAXIMUM_AGENT_INTERFACE_SHELLS,
    MAXIMUM_AGENT_WRITTEN_ANSWER_BYTES, agent_written_answer,
};
mod observation;
pub use explanation::{
    AgentDetectionEvaluation, AgentDetectionEvidence, AgentDetectionRule, AgentDetectionSample,
    AgentScreenExplanation, TerminalAgentExplanation,
};
mod state_snapshot;
mod titles;
pub use observation::{
    MAXIMUM_TERMINAL_AGENT_CHANGES, TerminalAgentChange, TerminalAgentObservation,
};
pub use state_snapshot::{
    MAXIMUM_TERMINAL_AGENT_STATE_ROWS, TerminalAgentStateRow, TerminalAgentStateSnapshot,
};
pub use titles::{
    MAXIMUM_PRESENTATION_TITLE_BYTES, MAXIMUM_PRESENTATION_TITLE_ROWS,
    MAXIMUM_TERMINAL_TITLE_BYTES, MAXIMUM_TERMINAL_TITLE_ROWS, PresentationTitle,
    PresentationTitleRow, TerminalTitleObservation, TerminalTitleRow, project_terminal_title,
    strip_terminal_title,
};

pub const MAXIMUM_PANEL_AGENT_READ_ROWS: usize = 4;
/// An `interface-act`, which carries a message and the texts its Client knows, each JSON escape
/// included. Any other Panel Agent request keeps the bound of an ordinary intent.
pub const MAXIMUM_ENCODED_PANEL_AGENT_REQUEST_BYTES: usize = 640 * 1024;
pub const MAXIMUM_ENCODED_PANEL_AGENT_RESULT_BYTES: usize = 512 * 1024;
fn nullable<'de, D: Deserializer<'de>, T: Deserialize<'de>>(d: D) -> Result<Option<T>, D::Error> {
    Option::<T>::deserialize(d)
}
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PanelAgentState {
    Idle,
    Working,
    Blocked,
    /// Explicit completion of the current turn; never inferred from idle or acknowledgement.
    Done,
    /// An explicit failure, independent of whether a Client has viewed it.
    Error,
    #[default]
    Unknown,
    /// The Agent process is seen and its screen is not yet recognised. Only the Server's screen
    /// fallback publishes it; reports and screen rules cannot assert it.
    Opening,
}
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PanelAgentDisposition {
    Applied,
    Ignored,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum PanelAgentReport {
    State {
        source: String,
        agent: String,
        state: PanelAgentState,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        message: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        sequence: Option<AgentReportSequence>,
    },
    Clear {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        source: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        sequence: Option<AgentReportSequence>,
    },
    Release {
        source: String,
        agent: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        sequence: Option<AgentReportSequence>,
    },
}
impl PanelAgentReport {
    pub fn validate(&self) -> Result<(), ContractError> {
        let agent = match self {
            Self::State {
                state: PanelAgentState::Opening,
                ..
            } => return Err(ContractError::InvalidDocument),
            Self::State { agent, .. } | Self::Release { agent, .. } => agent,
            Self::Clear { .. } => return Ok(()),
        };
        normalize_agent_report_label(agent)
            .map(|_| ())
            .ok_or(ContractError::InvalidDocument)
    }
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum PanelAgentAction {
    Titles {
        bindings: Vec<orchbee_agent_observation_protocol::AgentLaunchBinding>,
    },
    /// The Server's published title for each Presentation's current terminal, from what it
    /// already holds: a pure read that never waits on a Worker. A State stream of it changes only
    /// when a commit or a title publication changes the value.
    PresentationTitles {
        presentation_ids: Vec<TerminalPresentationId>,
    },
    ReadPresentations {
        presentation_ids: Vec<TerminalPresentationId>,
    },
    Explain {
        binding: orchbee_agent_observation_protocol::AgentLaunchBinding,
        /// Asks for the sampled screen's `inputRow`; sent only to a Server whose handshake
        /// answer lists `agent-input-area`. Omitted when false, so earlier bytes are unchanged.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        input_area: bool,
    },
    /// The Server's identity result for the presentation's current Terminal generation.
    Identify {
        presentation_id: TerminalPresentationId,
    },
    States {
        presentation_ids: Vec<TerminalPresentationId>,
    },
    Observe {
        binding: orchbee_agent_observation_protocol::AgentLaunchBinding,
        #[serde(deserialize_with = "nullable")]
        after_sequence: Option<WorkbenchRevision>,
    },
    Read {
        panel_ids: Vec<WorkbenchPanelId>,
    },
    ReportPresentation {
        panel_id: WorkbenchPanelId,
        presentation_id: TerminalPresentationId,
        expected_binding: PresentationBinding,
        report: Box<PanelAgentReport>,
    },
    Report {
        panel_id: WorkbenchPanelId,
        expected_binding: PresentationBinding,
        report: Box<PanelAgentReport>,
    },
    /// What the Server decided about answering each Presentation's Agent, from what it already
    /// holds: a pure read that never waits on a Worker. A State stream of it changes only when a
    /// row changes.
    Confirmations {
        presentation_ids: Vec<TerminalPresentationId>,
    },
    /// Sets whether Orchbee answers the routine confirmations of the Agent running in the
    /// Presentation's terminal. `agent-type` saves the setting for every Agent of its type; `off`
    /// and `run` clear that setting.
    ConfirmationChoose {
        presentation_id: TerminalPresentationId,
        expected_binding: PresentationBinding,
        choice: AgentConfirmationChoice,
    },
    /// Answers an offer with "no": the Server saves that it offers nothing again, for any Agent.
    ConfirmationDecline {
        presentation_id: TerminalPresentationId,
        expected_binding: PresentationBinding,
    },
    /// Acknowledges the finished turn of the Agent in the Presentation's terminal, as typed input
    /// accepted there does: its completion stops awaiting input until the Agent's state changes.
    /// Provider status and its unread sequence stay unchanged.
    CompletionAcknowledge {
        presentation_id: TerminalPresentationId,
        expected_binding: PresentationBinding,
    },
    /// The record the Agent in the Presentation's terminal writes now, or with `subagent_id` the
    /// record of that subagent of the conversation, which a Client follows while it shows that
    /// conversation: a read the Server answers only while such a stream stays open, and whose
    /// answer changes only when the Agent moves to another record, leaves or comes back. An Agent
    /// that left keeps the conversation the stream named last.
    Conversation {
        presentation_id: TerminalPresentationId,
        /// The conversation the Client last knew the terminal's Agent to be in, which a stream that
        /// has named none yet names while no Agent runs there.
        #[serde(
            default,
            deserialize_with = "super::json_fields::deserialize_present",
            skip_serializing_if = "Option::is_none"
        )]
        last: Option<AgentConversationName>,
        /// A subagent the Agent's conversation started, by its own conversation identity.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        subagent_id: Option<String>,
    },
    /// Carries out one intent on the interface of the Agent in the Presentation's terminal, typing
    /// each key only while the screen still shows what it was decided on. Sent only to a Server
    /// whose handshake answer lists `agent-interface`.
    InterfaceAct {
        presentation_id: TerminalPresentationId,
        expected_binding: PresentationBinding,
        intent: AgentInterfaceIntent,
        /// The texts the Client holds itself and knows the Agent's prompt box or queue to hold:
        /// one the box shows only in part is told by them.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        known_texts: Vec<String>,
    },
    /// The interface the Agent in the Presentation's terminal shows now, which a Client draws
    /// while it shows that conversation: a read the Server answers only while such a stream stays
    /// open, and whose answer changes only when what the screen shows does. Sent only to a Server
    /// whose handshake answer lists `agent-interface`.
    Interface {
        presentation_id: TerminalPresentationId,
    },
    /// Records that the Agent in the starter's terminal started the one in the Presentation's, which
    /// may take a moment to be seen there. The record ends when either leaves its terminal. Sent
    /// only to a Server whose handshake answer lists `agent-orchestration`.
    StartedBy {
        presentation_id: TerminalPresentationId,
        expected_binding: PresentationBinding,
        starter_presentation_id: TerminalPresentationId,
    },
    /// The last answer of the Agent in the Presentation's terminal, for the Agent in the starter's
    /// terminal that started it: a read that waits on the terminal's machine. Sent only to a Server
    /// whose handshake answer lists `agent-orchestration`.
    LastAnswer {
        presentation_id: TerminalPresentationId,
        starter_presentation_id: TerminalPresentationId,
    },
    /// Whether a message has just come to the Agent in the Presentation's terminal while it worked,
    /// for a wait which that Agent runs and which holds the message up. Each message is told once.
    /// Sent only to a Server whose handshake answer lists `agent-orchestration`.
    MessageArrived {
        presentation_id: TerminalPresentationId,
    },
    /// The folder of each Presentation's terminal, as the Server knows it: a read that waits on no
    /// machine. Sent only to a Server whose handshake answer lists `agent-orchestration`.
    Directories {
        presentation_ids: Vec<TerminalPresentationId>,
    },
    /// Starts the provider's Agent in the Presentation's terminal, which already runs: the Server
    /// types the start, with the person's launch settings, once at an idle prompt of that
    /// terminal's shell, as a creation's start is delivered, and never into a running program. The
    /// answer says only that the Server took the start; why nothing was typed, or that the Agent
    /// did not start, comes as the Presentation's `agentStartFailure`. Sent only to a Server whose
    /// handshake answer lists `agent-typed-start`.
    TypedStart {
        presentation_id: TerminalPresentationId,
        expected_binding: PresentationBinding,
        provider_id: crate::AgentStartSelector,
    },
    /// When each Presentation's Agent goes on after the usage limit it stopped at, from what the
    /// Server already holds: a pure read that never waits on a Worker. A State stream of it changes
    /// only when a row changes. Sent only to a Server whose handshake answer lists
    /// `agent-quota-resume`.
    QuotaResumes {
        presentation_ids: Vec<TerminalPresentationId>,
    },
    /// Has the Agent in the Presentation's terminal go on by itself after the limit that `notice`
    /// names, at once where its time has come, or calls that off. It holds for that one notice,
    /// whatever the setting says, and changes no setting. A notice that is gone is `not-found`.
    /// Sent only to a Server whose handshake answer lists `agent-quota-resume`.
    QuotaResumeChoose {
        presentation_id: TerminalPresentationId,
        expected_binding: PresentationBinding,
        notice: u64,
        resume: bool,
    },
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PanelAgentRequest {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    #[serde(rename = "sessionId")]
    pub session_id: SessionId,
    pub action: PanelAgentAction,
}
impl PanelAgentRequest {
    pub fn validate(&self) -> Result<(), ContractError> {
        match &self.action {
            PanelAgentAction::Titles { bindings } => {
                if titles::valid_bindings(bindings) {
                    Ok(())
                } else {
                    Err(ContractError::InvalidDocument)
                }
            }
            PanelAgentAction::PresentationTitles { presentation_ids } => {
                if titles::valid_presentation_ids(presentation_ids) {
                    Ok(())
                } else {
                    Err(ContractError::InvalidDocument)
                }
            }
            PanelAgentAction::ReadPresentations { presentation_ids } => {
                if presentation_ids.len() > MAXIMUM_PANEL_AGENT_READ_ROWS
                    || presentation_ids.iter().collect::<BTreeSet<_>>().len()
                        != presentation_ids.len()
                {
                    return Err(ContractError::InvalidDocument);
                }
                Ok(())
            }
            PanelAgentAction::States { presentation_ids }
            | PanelAgentAction::Directories { presentation_ids } => {
                if presentation_ids.len() <= MAXIMUM_TERMINAL_AGENT_STATE_ROWS
                    && presentation_ids.iter().collect::<BTreeSet<_>>().len()
                        == presentation_ids.len()
                {
                    Ok(())
                } else {
                    Err(ContractError::InvalidDocument)
                }
            }
            PanelAgentAction::Observe { binding, .. }
            | PanelAgentAction::Explain { binding, .. } => {
                if orchbee_agent_observation_protocol::AgentHostEpoch::parse(
                    binding.generation.as_str(),
                )
                .is_ok()
                {
                    Ok(())
                } else {
                    Err(ContractError::InvalidDocument)
                }
            }
            PanelAgentAction::Identify { .. } => Ok(()),
            PanelAgentAction::Read { panel_ids }
                if panel_ids.len() <= MAXIMUM_PANEL_AGENT_READ_ROWS
                    && panel_ids.iter().collect::<BTreeSet<_>>().len() == panel_ids.len() =>
            {
                Ok(())
            }
            PanelAgentAction::Read { .. } => Err(ContractError::InvalidDocument),
            PanelAgentAction::Report { report, .. }
            | PanelAgentAction::ReportPresentation { report, .. } => report.validate(),
            PanelAgentAction::Confirmations { presentation_ids } => {
                if confirmation::valid_presentation_ids(presentation_ids) {
                    Ok(())
                } else {
                    Err(ContractError::InvalidDocument)
                }
            }
            PanelAgentAction::QuotaResumes { presentation_ids } => {
                if quota_resume::valid_presentation_ids(presentation_ids) {
                    Ok(())
                } else {
                    Err(ContractError::InvalidDocument)
                }
            }
            PanelAgentAction::QuotaResumeChoose { notice, .. } => {
                if quota_resume::valid_choice(*notice) {
                    Ok(())
                } else {
                    Err(ContractError::InvalidDocument)
                }
            }
            PanelAgentAction::Conversation {
                last, subagent_id, ..
            } => {
                if subagent_id.as_deref().is_none_or(conversation::valid_id)
                    && last.as_ref().is_none_or(AgentConversationName::valid)
                {
                    Ok(())
                } else {
                    Err(ContractError::InvalidDocument)
                }
            }
            PanelAgentAction::ConfirmationChoose { .. }
            | PanelAgentAction::ConfirmationDecline { .. }
            | PanelAgentAction::CompletionAcknowledge { .. }
            | PanelAgentAction::Interface { .. }
            | PanelAgentAction::MessageArrived { .. }
            | PanelAgentAction::TypedStart { .. } => Ok(()),
            PanelAgentAction::InterfaceAct {
                intent,
                known_texts,
                ..
            } => {
                if intent.valid() && interface::texts(known_texts) {
                    Ok(())
                } else {
                    Err(ContractError::InvalidDocument)
                }
            }
            // No Agent starts itself.
            PanelAgentAction::StartedBy {
                presentation_id,
                starter_presentation_id,
                ..
            }
            | PanelAgentAction::LastAnswer {
                presentation_id,
                starter_presentation_id,
            } => {
                if presentation_id == starter_presentation_id {
                    Err(ContractError::InvalidDocument)
                } else {
                    Ok(())
                }
            }
        }
    }
}
#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PanelAgentView {
    #[serde(deserialize_with = "nullable")]
    pub agent: Option<String>,
    pub state: PanelAgentState,
    #[serde(default)]
    pub completion: AgentCompletion,
    #[serde(deserialize_with = "nullable")]
    pub authority_source: Option<String>,
    #[serde(deserialize_with = "nullable")]
    pub message: Option<String>,
}
impl PanelAgentView {
    #[must_use]
    pub fn display_state(&self) -> PanelAgentState {
        self.completion.display(self.state)
    }
    pub(super) fn valid(&self) -> bool {
        self.agent
            .as_ref()
            .is_none_or(|agent| !agent.is_empty() && agent.trim() == agent)
            && (self.authority_source.is_none() || self.agent.is_some())
            && (self.message.is_none() || self.authority_source.is_some())
    }
}

/// Server-owned completion acknowledgement, separate from provider status and Client unread state.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentCompletion {
    #[default]
    None,
    AwaitingInput,
    Acknowledged,
}
impl AgentCompletion {
    #[must_use]
    pub fn display(self, state: PanelAgentState) -> PanelAgentState {
        match (self, state) {
            (Self::AwaitingInput, PanelAgentState::Idle) => PanelAgentState::Done,
            (Self::Acknowledged, PanelAgentState::Done) => PanelAgentState::Idle,
            _ => state,
        }
    }
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PanelAgentRow {
    pub panel_id: WorkbenchPanelId,
    #[serde(deserialize_with = "nullable")]
    pub binding: Option<PresentationBinding>,
    #[serde(deserialize_with = "nullable")]
    pub report: Option<PanelAgentView>,
}
impl PanelAgentRow {
    fn valid(&self) -> bool {
        self.binding.is_some() == self.report.is_some()
            && self.report.as_ref().is_none_or(PanelAgentView::valid)
    }
}
/// An exact primary or child member; the nested row describes this member, not its Panel primary.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PresentationAgentRow {
    pub presentation_id: TerminalPresentationId,
    pub panel: PanelAgentRow,
}
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PanelAgentFailure {
    Denied,
    Unavailable,
    #[serde(rename = "session-mismatch")]
    SessionMismatch,
    InvalidRequest,
    NotFound,
    Unbound,
    BindingChanged,
    SourceLimit,
    HistoryLimit,
    ResourceLimit,
    RevisionExhausted,
    ClockOverflow,
    ResultTooLarge,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum PanelAgentOutcome {
    Titles {
        workbench_revision: WorkbenchRevision,
        presentations: Vec<TerminalTitleRow>,
    },
    /// One row per requested Presentation, in request order. It carries no Workbench revision, so
    /// a commit that changes no binding or title leaves a State stream's value unchanged; Clients
    /// match each row by its binding.
    PresentationTitles {
        presentations: Vec<PresentationTitleRow>,
    },
    PresentationsRead {
        workbench_revision: WorkbenchRevision,
        report_revision: WorkbenchRevision,
        presentations: Vec<PresentationAgentRow>,
    },
    Explained {
        workbench_revision: WorkbenchRevision,
        report_revision: WorkbenchRevision,
        explanation: Box<TerminalAgentExplanation>,
    },
    /// `binding` names the exact Terminal generation the identity belongs to. `anchor` is the
    /// run Panel reports attribute to it; an `agent` identity always names that run's provider.
    Identified {
        workbench_revision: WorkbenchRevision,
        binding: orchbee_agent_observation_protocol::AgentLaunchBinding,
        identity: orchbee_agent_observation_protocol::AgentProcessIdentity,
        #[serde(deserialize_with = "nullable")]
        anchor: Option<orchbee_agent_observation_protocol::AgentProcessAnchor>,
    },
    States {
        workbench_revision: WorkbenchRevision,
        report_revision: WorkbenchRevision,
        presentations: Vec<TerminalAgentStateRow>,
    },
    Observed {
        workbench_revision: WorkbenchRevision,
        report_revision: WorkbenchRevision,
        observation: Box<TerminalAgentObservation>,
    },
    Read {
        workbench_revision: WorkbenchRevision,
        report_revision: WorkbenchRevision,
        panels: Vec<PanelAgentRow>,
    },
    PresentationReported {
        workbench_revision: WorkbenchRevision,
        report_revision: WorkbenchRevision,
        panel_id: WorkbenchPanelId,
        presentation_id: TerminalPresentationId,
        binding: PresentationBinding,
        disposition: PanelAgentDisposition,
        changed: bool,
        view: Box<PanelAgentView>,
    },
    Reported {
        workbench_revision: WorkbenchRevision,
        report_revision: WorkbenchRevision,
        panel_id: WorkbenchPanelId,
        binding: PresentationBinding,
        disposition: PanelAgentDisposition,
        changed: bool,
        view: Box<PanelAgentView>,
    },
    /// One row per requested Presentation, in request order. It carries no Workbench revision, so
    /// a commit that changes no row leaves a State stream's value unchanged.
    Confirmations {
        presentations: Vec<PresentationConfirmationRow>,
    },
    /// The Presentation's row after a choice or a declined offer took effect.
    ConfirmationChosen {
        presentation: Box<PresentationConfirmationRow>,
    },
    /// The Presentation's terminal after a completion acknowledgement; `changed` is false when no
    /// completion awaited input there.
    CompletionAcknowledged {
        presentation_id: TerminalPresentationId,
        binding: PresentationBinding,
        changed: bool,
    },
    /// The requested Presentation's record. It carries no Workbench revision, so a State stream
    /// of it changes only when the Agent moves to another record or the reason changes.
    Conversation {
        presentation_id: TerminalPresentationId,
        conversation: AgentConversation,
    },
    /// How an intent on the Presentation's Agent ended.
    InterfaceActed {
        presentation_id: TerminalPresentationId,
        binding: PresentationBinding,
        result: AgentInterfaceResult,
        /// The texts the intent took out of the Agent's prompt box or its queue, whatever its
        /// result: they are the person's to have back, and the Server keeps them nowhere. One the
        /// request names among its `knownTexts` comes back as it stands there.
        displaced_texts: Vec<String>,
        /// What the Agent printed for a `command` that opened nothing, or null.
        #[serde(deserialize_with = "nullable")]
        answer: Option<String>,
    },
    /// The interface the requested Presentation's Agent shows. It carries no Workbench revision,
    /// so a State stream of it changes only when what the screen shows does. `binding` names the
    /// terminal the screen was read in, and is null only while the Presentation has none.
    Interface {
        presentation_id: TerminalPresentationId,
        #[serde(deserialize_with = "nullable")]
        binding: Option<PresentationBinding>,
        interface: Box<AgentInterface>,
        /// The size of the terminal whose screen was read, with what was read of it; absent or null
        /// where none was.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        size: Option<AgentInterfaceSize>,
        /// The first message of the Agent's start in that terminal, sent only to a Client whose
        /// handshake answer lists `agent-start-message`; absent or null while the terminal holds
        /// none.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        start: Option<AgentInterfaceStart>,
    },
    /// The Presentation's terminal, whose Agent the Server now knows the starter of.
    StartRecorded {
        presentation_id: TerminalPresentationId,
        binding: PresentationBinding,
    },
    /// What the requested Presentation's Agent answered last, or why that is not given.
    LastAnswer {
        presentation_id: TerminalPresentationId,
        answer: AgentLastAnswer,
    },
    /// Whether a message has come to the requested Presentation's Agent that no answer told of yet.
    MessageArrived {
        presentation_id: TerminalPresentationId,
        arrived: bool,
    },
    /// The folder of each requested Presentation's terminal, in the order asked.
    Directories {
        presentations: Vec<PresentationDirectoryRow>,
    },
    /// The Presentation's terminal, which the Server took an Agent's typed start for. Nothing was
    /// typed yet: the start's failure, if any, follows as the Presentation's `agentStartFailure`.
    TypedStartAccepted {
        presentation_id: TerminalPresentationId,
        binding: PresentationBinding,
    },
    /// One row per requested Presentation, in request order. It carries no Workbench revision, so
    /// a commit that changes no row leaves a State stream's value unchanged.
    QuotaResumes {
        presentations: Vec<PresentationQuotaResumeRow>,
    },
    /// The Presentation's row after a choice about its notice took effect.
    QuotaResumeChosen {
        presentation: Box<PresentationQuotaResumeRow>,
    },
    Failed {
        reason: PanelAgentFailure,
    },
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PanelAgentResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    #[serde(rename = "sessionId")]
    pub session_id: SessionId,
    pub outcome: PanelAgentOutcome,
}
impl PanelAgentResult {
    pub fn validate(&self) -> Result<(), ContractError> {
        let valid = match &self.outcome {
            PanelAgentOutcome::Titles { presentations, .. } => {
                presentations.len() <= MAXIMUM_TERMINAL_TITLE_ROWS
                    && presentations.iter().all(TerminalTitleRow::valid)
                    && presentations
                        .iter()
                        .map(|r| &r.binding.presentation_id)
                        .collect::<BTreeSet<_>>()
                        .len()
                        == presentations.len()
            }
            PanelAgentOutcome::PresentationTitles { presentations } => {
                presentations.len() <= MAXIMUM_PRESENTATION_TITLE_ROWS
                    && presentations.iter().all(PresentationTitleRow::valid)
                    && presentations
                        .iter()
                        .map(|r| &r.presentation_id)
                        .collect::<BTreeSet<_>>()
                        .len()
                        == presentations.len()
            }
            PanelAgentOutcome::PresentationsRead { presentations, .. } => {
                presentations.len() <= MAXIMUM_PANEL_AGENT_READ_ROWS
                    && presentations
                        .iter()
                        .map(|r| &r.presentation_id)
                        .collect::<BTreeSet<_>>()
                        .len()
                        == presentations.len()
                    && presentations.iter().all(|r| r.panel.valid())
            }
            PanelAgentOutcome::Explained { explanation, .. } => explanation.valid(),
            PanelAgentOutcome::Identified {
                binding,
                identity,
                anchor,
                ..
            } => {
                orchbee_agent_observation_protocol::AgentHostEpoch::parse(
                    binding.generation.as_str(),
                )
                .is_ok()
                    && match identity {
                        orchbee_agent_observation_protocol::AgentProcessIdentity::Agent {
                            provider,
                            ..
                        } => anchor.is_some_and(|anchor| anchor.provider == *provider),
                        _ => true,
                    }
            }
            PanelAgentOutcome::States { presentations, .. } => {
                presentations.len() <= MAXIMUM_TERMINAL_AGENT_STATE_ROWS
                    && presentations
                        .iter()
                        .map(|r| &r.presentation_id)
                        .collect::<BTreeSet<_>>()
                        .len()
                        == presentations.len()
                    && presentations.iter().all(TerminalAgentStateRow::valid)
            }
            PanelAgentOutcome::Observed { observation, .. } => observation.valid(),
            PanelAgentOutcome::Read { panels, .. } => {
                panels.len() <= MAXIMUM_PANEL_AGENT_READ_ROWS
                    && panels
                        .iter()
                        .map(|p| &p.panel_id)
                        .collect::<BTreeSet<_>>()
                        .len()
                        == panels.len()
                    && panels.iter().all(PanelAgentRow::valid)
            }
            PanelAgentOutcome::Reported { view, .. }
            | PanelAgentOutcome::PresentationReported { view, .. } => view.valid(),
            PanelAgentOutcome::Confirmations { presentations } => {
                presentations.len() <= MAXIMUM_AGENT_CONFIRMATION_ROWS
                    && presentations
                        .iter()
                        .map(|r| &r.presentation_id)
                        .collect::<BTreeSet<_>>()
                        .len()
                        == presentations.len()
                    && presentations.iter().all(PresentationConfirmationRow::valid)
            }
            PanelAgentOutcome::ConfirmationChosen { presentation } => presentation.valid(),
            PanelAgentOutcome::QuotaResumes { presentations } => {
                presentations.len() <= MAXIMUM_QUOTA_RESUME_ROWS
                    && presentations
                        .iter()
                        .map(|r| &r.presentation_id)
                        .collect::<BTreeSet<_>>()
                        .len()
                        == presentations.len()
                    && presentations.iter().all(PresentationQuotaResumeRow::valid)
            }
            PanelAgentOutcome::QuotaResumeChosen { presentation } => presentation.valid(),
            PanelAgentOutcome::Conversation { conversation, .. } => conversation.valid(),
            PanelAgentOutcome::InterfaceActed {
                result,
                displaced_texts,
                answer,
                ..
            } => {
                result.valid()
                    && interface::texts(displaced_texts)
                    && answer.as_deref().is_none_or(interface::answer)
            }
            PanelAgentOutcome::Interface {
                binding,
                interface,
                size,
                start,
                ..
            } => {
                interface.valid()
                    && (binding.is_some() || !interface.needs_terminal())
                    && (size.is_none() || interface.needs_terminal())
                    && start.as_ref().is_none_or(AgentInterfaceStart::valid)
            }
            PanelAgentOutcome::LastAnswer { answer, .. } => answer.valid(),
            PanelAgentOutcome::Directories { presentations } => {
                presentations.len() <= MAXIMUM_TERMINAL_AGENT_STATE_ROWS
                    && presentations
                        .iter()
                        .map(|r| &r.presentation_id)
                        .collect::<BTreeSet<_>>()
                        .len()
                        == presentations.len()
            }
            PanelAgentOutcome::CompletionAcknowledged { .. }
            | PanelAgentOutcome::StartRecorded { .. }
            | PanelAgentOutcome::MessageArrived { .. }
            | PanelAgentOutcome::TypedStartAccepted { .. }
            | PanelAgentOutcome::Failed { .. } => true,
        };
        if valid {
            Ok(())
        } else {
            Err(ContractError::InvalidDocument)
        }
    }
    pub fn answers(&self, request: &PanelAgentRequest) -> bool {
        if self.request_id != request.request_id
            || self.session_id != request.session_id
            || self.validate().is_err()
        {
            return false;
        }
        {
            let shared_failure = matches!(&self.outcome, PanelAgentOutcome::Failed { .. });
            match &request.action {
                PanelAgentAction::Titles { bindings } => {
                    matches!(&self.outcome, PanelAgentOutcome::Titles { presentations, .. } if bindings.iter().eq(presentations.iter().map(|r| &r.binding)))
                        || shared_failure
                }
                PanelAgentAction::PresentationTitles { presentation_ids } => {
                    matches!(&self.outcome, PanelAgentOutcome::PresentationTitles { presentations } if presentation_ids.iter().eq(presentations.iter().map(|r| &r.presentation_id)))
                        || shared_failure
                }
                PanelAgentAction::Explain {
                    binding,
                    input_area,
                } => {
                    matches!(&self.outcome, PanelAgentOutcome::Explained { explanation, .. } if &explanation.binding == binding && (*input_area || explanation.input_row.is_none()))
                        || shared_failure
                }
                PanelAgentAction::Identify { presentation_id } => {
                    matches!(&self.outcome, PanelAgentOutcome::Identified { binding, .. } if binding.presentation_id.as_str() == presentation_id.as_str())
                        || shared_failure
                }
                PanelAgentAction::States { presentation_ids } => {
                    matches!(&self.outcome, PanelAgentOutcome::States { presentations, .. } if presentation_ids
                .iter()
                .eq(presentations.iter().map(|r| &r.presentation_id)))
                        || shared_failure
                }
                PanelAgentAction::Observe {
                    binding,
                    after_sequence,
                } => {
                    matches!(&self.outcome, PanelAgentOutcome::Observed { observation, .. } if &observation.binding == binding && observation.covers(*after_sequence))
                        || shared_failure
                }
                PanelAgentAction::ReadPresentations { presentation_ids } => {
                    matches!(&self.outcome, PanelAgentOutcome::PresentationsRead { presentations, .. } if presentation_ids
                .iter()
                .eq(presentations.iter().map(|row| &row.presentation_id)))
                        || shared_failure
                }
                PanelAgentAction::Read { panel_ids } => {
                    matches!(&self.outcome, PanelAgentOutcome::Read { panels, .. } if panel_ids.iter().eq(panels.iter().map(|p| &p.panel_id)))
                        || shared_failure
                }
                PanelAgentAction::ReportPresentation {
                    panel_id,
                    presentation_id,
                    expected_binding,
                    ..
                } => {
                    matches!(&self.outcome, PanelAgentOutcome::PresentationReported {
                            panel_id: actual,
                            presentation_id: actual_presentation,
                            binding,
                            ..
                        } if panel_id == actual
                            && presentation_id == actual_presentation
                            && expected_binding == binding)
                        || shared_failure
                }
                PanelAgentAction::Report {
                    panel_id,
                    expected_binding,
                    ..
                } => {
                    matches!(&self.outcome, PanelAgentOutcome::Reported {
                    panel_id: actual,
                    binding,
                    ..
                } if panel_id == actual && expected_binding == binding)
                        || shared_failure
                }
                PanelAgentAction::Confirmations { presentation_ids } => {
                    matches!(&self.outcome, PanelAgentOutcome::Confirmations { presentations } if presentation_ids.iter().eq(presentations.iter().map(|r| &r.presentation_id)))
                        || shared_failure
                }
                PanelAgentAction::ConfirmationChoose {
                    presentation_id,
                    expected_binding,
                    ..
                }
                | PanelAgentAction::ConfirmationDecline {
                    presentation_id,
                    expected_binding,
                } => {
                    matches!(&self.outcome, PanelAgentOutcome::ConfirmationChosen { presentation } if &presentation.presentation_id == presentation_id && presentation.binding.as_ref() == Some(expected_binding))
                        || shared_failure
                }
                PanelAgentAction::QuotaResumes { presentation_ids } => {
                    matches!(&self.outcome, PanelAgentOutcome::QuotaResumes { presentations } if presentation_ids.iter().eq(presentations.iter().map(|r| &r.presentation_id)))
                        || shared_failure
                }
                PanelAgentAction::QuotaResumeChoose {
                    presentation_id,
                    expected_binding,
                    ..
                } => {
                    matches!(&self.outcome, PanelAgentOutcome::QuotaResumeChosen { presentation } if &presentation.presentation_id == presentation_id && presentation.binding.as_ref() == Some(expected_binding))
                        || shared_failure
                }
                PanelAgentAction::CompletionAcknowledge {
                    presentation_id,
                    expected_binding,
                } => {
                    matches!(&self.outcome, PanelAgentOutcome::CompletionAcknowledged {
                            presentation_id: actual,
                            binding,
                            ..
                        } if presentation_id == actual && expected_binding == binding)
                        || shared_failure
                }
                PanelAgentAction::Conversation {
                    presentation_id,
                    subagent_id,
                    ..
                } => {
                    matches!(&self.outcome, PanelAgentOutcome::Conversation {
                            presentation_id: actual,
                            conversation,
                        } if presentation_id == actual
                            && subagent_id.as_deref().is_none_or(|id| conversation.names(id)))
                        || shared_failure
                }
                PanelAgentAction::InterfaceAct {
                    presentation_id,
                    expected_binding,
                    ..
                } => {
                    matches!(&self.outcome, PanelAgentOutcome::InterfaceActed {
                            presentation_id: actual,
                            binding,
                            ..
                        } if presentation_id == actual && expected_binding == binding)
                        || shared_failure
                }
                PanelAgentAction::Interface { presentation_id } => {
                    matches!(&self.outcome, PanelAgentOutcome::Interface {
                            presentation_id: actual,
                            ..
                        } if presentation_id == actual)
                        || shared_failure
                }
                PanelAgentAction::StartedBy {
                    presentation_id,
                    expected_binding,
                    ..
                } => {
                    matches!(&self.outcome, PanelAgentOutcome::StartRecorded {
                            presentation_id: actual,
                            binding,
                        } if presentation_id == actual && expected_binding == binding)
                        || shared_failure
                }
                PanelAgentAction::LastAnswer {
                    presentation_id, ..
                } => {
                    matches!(&self.outcome, PanelAgentOutcome::LastAnswer {
                            presentation_id: actual,
                            ..
                        } if presentation_id == actual)
                        || shared_failure
                }
                PanelAgentAction::MessageArrived { presentation_id } => {
                    matches!(&self.outcome, PanelAgentOutcome::MessageArrived {
                            presentation_id: actual,
                            ..
                        } if presentation_id == actual)
                        || shared_failure
                }
                PanelAgentAction::Directories { presentation_ids } => {
                    matches!(&self.outcome, PanelAgentOutcome::Directories { presentations }
                        if presentation_ids.iter().eq(presentations.iter().map(|r| &r.presentation_id)))
                        || shared_failure
                }
                PanelAgentAction::TypedStart {
                    presentation_id,
                    expected_binding,
                    ..
                } => {
                    matches!(&self.outcome, PanelAgentOutcome::TypedStartAccepted {
                            presentation_id: actual,
                            binding,
                        } if presentation_id == actual && expected_binding == binding)
                        || shared_failure
                }
            }
        }
    }
}
