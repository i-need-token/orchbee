//! Asks an Agent what it offers before a run or beside one: the choices it takes and the models
//! and modes it can start with, the commands its `/` takes, and its earlier conversations in a
//! folder. A lookup reads only, changes nothing and is answered once. Its answer may carry words
//! from the Agent's or the person's own files, so a Client asks only while a conversation view is
//! open, and the Server answers only the asking connection.
use crate::conversation_title::MAXIMUM_AGENT_CONVERSATION_TITLE_BYTES;
use crate::{
    AgentChoice, AgentConversationPlace, AgentModelId, AgentStartMode, AgentStartSelector,
    ContractError, ProtocolVersion, SessionId, WorkbenchDirectoryPath, WorkbenchPlacement,
    WorkbenchRequestId,
};
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::BTreeSet;

/// The result budget: a full command list, with every description at its bound, fits.
pub const MAXIMUM_ENCODED_AGENT_LOOKUP_RESULT_BYTES: usize = 256 * 1024;
/// The most models a start-options answer lists.
pub const MAXIMUM_AGENT_LOOKUP_MODELS: usize = 128;
/// The most commands a commands answer lists.
pub const MAXIMUM_AGENT_LOOKUP_COMMANDS: usize = 256;
/// The most conversations a conversations answer lists.
pub const MAXIMUM_AGENT_LOOKUP_CONVERSATIONS: usize = 200;
/// The most UTF-8 bytes a conversation's row carries of the person's last message.
pub const MAXIMUM_AGENT_LAST_MESSAGE_BYTES: usize = 1024;
/// The most UTF-8 bytes a conversation's row carries of what the Agent answered to it.
pub const MAXIMUM_AGENT_LAST_ANSWER_BYTES: usize = 3072;
/// The most UTF-8 bytes of a model's label or family.
pub const MAXIMUM_AGENT_MODEL_LABEL_BYTES: usize = 128;
/// The most UTF-8 bytes of a command's argument hint.
pub const MAXIMUM_AGENT_COMMAND_HINT_BYTES: usize = 128;
/// The most UTF-8 bytes of a command's description.
pub const MAXIMUM_AGENT_COMMAND_DESCRIPTION_BYTES: usize = 1024;
const MAXIMUM_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

fn nullable<'de, D: Deserializer<'de>, T: Deserialize<'de>>(d: D) -> Result<Option<T>, D::Error> {
    Option::<T>::deserialize(d)
}

/// What a lookup asks.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentLookupKind {
    /// What a start of the Agent can choose. Sent only to a Server that lists
    /// `agent-start-choices`.
    StartOptions,
    /// The commands the Agent's `/` takes. Sent only to a Server that lists `agent-command-list`.
    Commands,
    /// The Agent's earlier conversations in the folder. Sent only to a Server that lists
    /// `agent-earlier-conversations`.
    Conversations,
}

/// The Agent, the machine it runs on and the folder it works in.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentLookup {
    pub kind: AgentLookupKind,
    pub provider_id: AgentStartSelector,
    pub machine: WorkbenchPlacement,
    pub folder: WorkbenchDirectoryPath,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentLookupRequest {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub session_id: SessionId,
    pub lookup: AgentLookup,
}

/// A thinking effort as the Agent names it.
#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentEffort {
    None,
    Minimal,
    Low,
    Medium,
    High,
    Xhigh,
    Max,
}

/// One model the Agent can start with.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentLookupModel {
    /// What `agentChoices.model` sends back.
    pub id: AgentModelId,
    /// As the Agent names it.
    pub label: String,
    /// The label without the effort, the same for every effort of one model.
    pub family: String,
    #[serde(deserialize_with = "nullable")]
    pub effort: Option<AgentEffort>,
    /// The model the Agent starts with when none is chosen, where the Server can tell.
    pub default: bool,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentStartOptions {
    /// The choices the Agent takes, in the order `model`, `mode`, `conversation`.
    pub takes: Vec<AgentChoice>,
    /// In the Agent's own order; null while its list could not be read.
    #[serde(deserialize_with = "nullable")]
    pub models: Option<Vec<AgentLookupModel>>,
    /// The modes it can start in.
    pub modes: Vec<AgentStartMode>,
}

/// Where a command comes from.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentCommandKind {
    BuiltIn,
    UserCommand,
    Skill,
    Plugin,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentLookupCommand {
    /// Without its slash.
    pub name: String,
    /// What the command takes after its name; null for one that takes nothing.
    #[serde(deserialize_with = "nullable")]
    pub argument_hint: Option<String>,
    pub kind: AgentCommandKind,
    /// The command's own description from its file; always null for a built-in command.
    #[serde(deserialize_with = "nullable")]
    pub description: Option<String>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentCommandList {
    /// Built-in commands in the Agent's own order, then the person's own by name.
    pub commands: Vec<AgentLookupCommand>,
    /// Some of the person's own commands could not be read.
    pub partial: bool,
}

/// What was said last in a conversation, each the start of it; at least one of the two is there.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentLookupExchange {
    /// The person's last message that is more than a slash command; null where the Server did not
    /// read as far back as it.
    #[serde(deserialize_with = "nullable")]
    pub message: Option<String>,
    /// What the Agent answered to it, in Markdown; null while there is none.
    #[serde(deserialize_with = "nullable")]
    pub answer: Option<String>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentLookupConversation {
    /// What `agentChoices.conversationId` or the `resume` intent sends back.
    pub id: String,
    #[serde(deserialize_with = "nullable")]
    pub title: Option<String>,
    /// Unix milliseconds by the clock of the Agent's machine.
    pub last_active: u64,
    /// Where the Agent has it open now; absent where it has not, and where that cannot be told.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub open_in: Option<AgentConversationPlace>,
    /// Absent where nothing can be told of it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last: Option<AgentLookupExchange>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentConversationList {
    /// Newest first.
    pub conversations: Vec<AgentLookupConversation>,
    /// Older conversations of the folder were left out.
    pub more: bool,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentLookupFailure {
    Denied,
    /// The machine or the Agent cannot be asked now.
    Unavailable,
    /// The Server does not look this up for that Agent or machine.
    Unsupported,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum AgentLookupOutcome {
    StartOptions {
        options: AgentStartOptions,
    },
    Commands {
        commands: AgentCommandList,
    },
    Conversations {
        conversations: AgentConversationList,
    },
    Failed {
        reason: AgentLookupFailure,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentLookupResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub session_id: SessionId,
    pub outcome: AgentLookupOutcome,
}

/// A control-free, not blank string of at most `maximum` UTF-8 bytes.
fn text(value: &str, maximum: usize) -> bool {
    !value.trim().is_empty() && value.len() <= maximum && !value.chars().any(char::is_control)
}

/// A not blank string of at most `maximum` UTF-8 bytes, without control characters but line ends
/// and tabs.
fn prose(value: &str, maximum: usize) -> bool {
    !value.trim().is_empty()
        && value.len() <= maximum
        && value
            .chars()
            .all(|c| c == '\t' || c == '\n' || !c.is_control())
}

fn conversation_id(id: &str) -> bool {
    (1..=crate::MAXIMUM_AGENT_CONVERSATION_ID_BYTES).contains(&id.len())
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

impl AgentStartOptions {
    fn valid(&self) -> bool {
        let ordered = |values: &[AgentChoice]| values.windows(2).all(|pair| pair[0] < pair[1]);
        let modes: BTreeSet<_> = self.modes.iter().collect();
        ordered(&self.takes)
            && modes.len() == self.modes.len()
            && self.models.as_ref().is_none_or(|models| {
                let ids: BTreeSet<_> = models.iter().map(|model| &model.id).collect();
                models.len() <= MAXIMUM_AGENT_LOOKUP_MODELS
                    && ids.len() == models.len()
                    && models.iter().filter(|model| model.default).count() <= 1
                    && models.iter().all(|model| {
                        text(&model.label, MAXIMUM_AGENT_MODEL_LABEL_BYTES)
                            && text(&model.family, MAXIMUM_AGENT_MODEL_LABEL_BYTES)
                    })
            })
    }
}

impl AgentCommandList {
    /// Whether it keeps every bound of the contract.
    #[must_use]
    pub fn valid(&self) -> bool {
        let names: BTreeSet<_> = self.commands.iter().map(|command| &command.name).collect();
        self.commands.len() <= MAXIMUM_AGENT_LOOKUP_COMMANDS
            && names.len() == self.commands.len()
            && self.commands.iter().all(|command| {
                crate::agent_command_name(&command.name)
                    && (command.argument_hint.as_deref())
                        .is_none_or(|hint| text(hint, MAXIMUM_AGENT_COMMAND_HINT_BYTES))
                    && match &command.description {
                        None => true,
                        Some(_) if command.kind == AgentCommandKind::BuiltIn => false,
                        Some(description) => {
                            text(description, MAXIMUM_AGENT_COMMAND_DESCRIPTION_BYTES)
                        }
                    }
            })
    }
}

impl AgentLookupExchange {
    fn valid(&self) -> bool {
        (self.message.is_some() || self.answer.is_some())
            && (self.message.as_deref())
                .is_none_or(|message| prose(message, MAXIMUM_AGENT_LAST_MESSAGE_BYTES))
            && (self.answer.as_deref())
                .is_none_or(|answer| prose(answer, MAXIMUM_AGENT_LAST_ANSWER_BYTES))
    }
}

impl AgentConversationList {
    /// Whether it keeps every bound of the contract.
    #[must_use]
    pub fn valid(&self) -> bool {
        let ids: BTreeSet<_> = self.conversations.iter().map(|row| &row.id).collect();
        self.conversations.len() <= MAXIMUM_AGENT_LOOKUP_CONVERSATIONS
            && ids.len() == self.conversations.len()
            && self
                .conversations
                .windows(2)
                .all(|pair| pair[0].last_active >= pair[1].last_active)
            && self.conversations.iter().all(|row| {
                conversation_id(&row.id)
                    && (1..=MAXIMUM_SAFE_INTEGER).contains(&row.last_active)
                    && (row.title.as_deref())
                        .is_none_or(|title| text(title, MAXIMUM_AGENT_CONVERSATION_TITLE_BYTES))
                    && row.last.as_ref().is_none_or(AgentLookupExchange::valid)
            })
    }
}

impl AgentLookupResult {
    /// Whether this result answers `request`: the same request, and the lookup's own outcome or
    /// a failure.
    #[must_use]
    pub fn answers(&self, request: &AgentLookupRequest) -> bool {
        self.request_id == request.request_id
            && self.session_id == request.session_id
            && self.validate().is_ok()
            && matches!(
                (&self.outcome, request.lookup.kind),
                (
                    AgentLookupOutcome::StartOptions { .. },
                    AgentLookupKind::StartOptions
                ) | (
                    AgentLookupOutcome::Commands { .. },
                    AgentLookupKind::Commands
                ) | (
                    AgentLookupOutcome::Conversations { .. },
                    AgentLookupKind::Conversations
                ) | (AgentLookupOutcome::Failed { .. }, _)
            )
    }

    pub fn validate(&self) -> Result<(), ContractError> {
        let valid = match &self.outcome {
            AgentLookupOutcome::StartOptions { options } => options.valid(),
            AgentLookupOutcome::Commands { commands } => commands.valid(),
            AgentLookupOutcome::Conversations { conversations } => conversations.valid(),
            AgentLookupOutcome::Failed { .. } => true,
        };
        if valid {
            Ok(())
        } else {
            Err(ContractError::InvalidDocument)
        }
    }
}
