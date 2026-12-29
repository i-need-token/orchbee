//! The record an Agent keeps of the conversation in one Presentation's terminal, which a Client
//! follows while it shows that conversation, and by which the CLI tells the terminal a command of
//! the Agent runs in. A Client sends the `conversation` action only to a Server whose handshake
//! answer lists `agent-conversation-record`, and only for one of the two: the answer names files on
//! the terminal's machine, never their content.
use super::nullable;
use crate::TerminalPresentationId;
use serde::{Deserialize, Serialize};

/// The most UTF-8 bytes of a record's or a folder's path.
pub const MAXIMUM_AGENT_CONVERSATION_PATH_BYTES: usize = 4096;
/// The most bytes of an Agent's own conversation identity.
pub const MAXIMUM_AGENT_CONVERSATION_ID_BYTES: usize = 128;
/// The most earlier conversations a forked one goes on from.
pub const MAXIMUM_AGENT_CONVERSATION_EARLIER: usize = 16;
const MAXIMUM_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

/// The Agent whose record format a located conversation follows.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentConversationProvider {
    ClaudeCode,
    Codex,
    Antigravity,
}

/// Where the Agent is while a conversation of its is named.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentConversationPresence {
    /// It runs in the terminal and is in the conversation.
    Here,
    /// It comes back to the conversation, as the Session resumes it after a restart or a person had it
    /// opened again there, and is not in it yet.
    Returning,
    /// It left the terminal, where no Agent runs now.
    Left,
    /// The Session has yet to see whether it runs there, as right after its Server started.
    Unsettled,
}

/// A conversation by the Agent's own identity of it.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentConversationName {
    pub provider: AgentConversationProvider,
    pub conversation_id: String,
}

/// Where an Agent has a conversation open.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum AgentConversationPlace {
    /// In the terminal of this Presentation, or on its way back into the conversation there.
    Presentation {
        presentation_id: TerminalPresentationId,
    },
    /// In a terminal the Session does not hold.
    Outside {},
}

/// Why no record is named.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentConversationAbsence {
    /// No Agent runs in the Presentation's terminal, or it has no terminal.
    NoAgent,
    /// The Agent comes back to a conversation without a record, as the Session resumes it after a
    /// restart or a person had it opened again there.
    Returning,
    /// The Session has yet to see whether an Agent runs there, and knows no conversation of one.
    Unsettled,
    /// The Agent keeps no record Orchbee reads.
    UnsupportedAgent,
    /// The Agent's conversation has no record yet, as before its first message.
    NotStarted,
    /// The person deleted the conversation the Agent is in. It takes no message there, and is to
    /// begin another one.
    Deleted,
    /// The Agent runs, and the Server found no record that is certainly its own.
    NotFound,
    /// Another run of the same Agent works in the same folder, so neither record is told apart.
    SharedDirectory,
    /// The terminal runs on another machine, whose Agents' files cannot be read from here.
    OtherMachine,
}

/// The part of another conversation's record that a forked conversation goes on from.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentConversationEarlier {
    /// The Agent's own identity of the other conversation.
    pub conversation_id: String,
    /// The absolute path of its record on the terminal's machine.
    pub record: String,
    /// The folder that holds that record's parts.
    pub directory: String,
    /// How many bytes at the record's start, whole lines, came before the fork.
    pub bytes: u64,
}

/// Where a conversation ends whose records may go on with steps it no longer has.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentConversationEnd {
    /// The last step it has, as its records count them.
    pub step: u32,
    /// How many bytes its own record held then, none without one. A longer one tells by itself where
    /// it goes on from.
    pub bytes: u64,
}

/// The record the Agent writes now, or why there is none.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum AgentConversation {
    Located {
        provider: AgentConversationProvider,
        /// The Agent's own identity of the conversation.
        conversation_id: String,
        agent: AgentConversationPresence,
        /// The absolute path of the record on the terminal's machine, as that machine spells it;
        /// null while a forked conversation has none of its own, which has `earlier`.
        #[serde(deserialize_with = "nullable")]
        record: Option<String>,
        /// The folder that holds the record's parts, such as a subagent's own record, or null.
        #[serde(deserialize_with = "nullable")]
        directory: Option<String>,
        /// When the Agent's process started, in Unix milliseconds by the clock of the terminal's
        /// machine, or null when it cannot be told and while the Agent is not in the conversation:
        /// what the record still shows as running from before then ended with an earlier process.
        #[serde(deserialize_with = "nullable")]
        agent_started_at: Option<u64>,
        /// What came before the record where the Agent keeps it in other conversations' records,
        /// the oldest first.
        earlier: Vec<AgentConversationEarlier>,
        /// Where another run of the same Agent has the conversation open too, which this one opened
        /// after it: neither knows what the other is sent. Absent where none has, and where that
        /// cannot be told.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        also_open_in: Option<AgentConversationPlace>,
        /// Where the conversation ends while nothing came in it since its person went back in it or
        /// it was forked, by an Agent whose record tells of that only with the next step.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        ends_at: Option<AgentConversationEnd>,
    },
    Absent {
        reason: AgentConversationAbsence,
    },
}

impl AgentConversationName {
    pub(super) fn valid(&self) -> bool {
        valid_id(&self.conversation_id)
    }
}

impl AgentConversationEarlier {
    fn valid(&self) -> bool {
        valid_id(&self.conversation_id)
            && valid_path(&self.record)
            && valid_path(&self.directory)
            && (1..=MAXIMUM_SAFE_INTEGER).contains(&self.bytes)
    }
}

impl AgentConversation {
    /// Whether it keeps to the bounds of the contract, which its form alone does not ensure.
    #[must_use]
    pub fn valid(&self) -> bool {
        match self {
            Self::Located {
                conversation_id,
                agent,
                record,
                directory,
                agent_started_at,
                earlier,
                also_open_in,
                ends_at,
                ..
            } => {
                valid_id(conversation_id)
                    && (also_open_in.is_none() || *agent == AgentConversationPresence::Here)
                    && (record.is_some() || !earlier.is_empty())
                    && record.as_deref().is_none_or(valid_path)
                    && directory.as_deref().is_none_or(valid_path)
                    && agent_started_at.is_none_or(|at| (1..=MAXIMUM_SAFE_INTEGER).contains(&at))
                    && earlier.len() <= MAXIMUM_AGENT_CONVERSATION_EARLIER
                    && earlier.iter().all(AgentConversationEarlier::valid)
                    && ends_at.is_none_or(|AgentConversationEnd { bytes, .. }| match record {
                        Some(_) => bytes <= MAXIMUM_SAFE_INTEGER,
                        None => bytes == 0,
                    })
            }
            Self::Absent { .. } => true,
        }
    }

    /// Whether this answers a read of the conversation `id`: its record, or none.
    pub(super) fn names(&self, id: &str) -> bool {
        match self {
            Self::Located {
                conversation_id, ..
            } => conversation_id == id,
            Self::Absent { .. } => true,
        }
    }
}

/// Whether `id` is an Agent's own conversation identity as the protocol carries one.
pub(super) fn valid_id(id: &str) -> bool {
    (1..=MAXIMUM_AGENT_CONVERSATION_ID_BYTES).contains(&id.len())
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

fn valid_path(path: &str) -> bool {
    (1..=MAXIMUM_AGENT_CONVERSATION_PATH_BYTES).contains(&path.len()) && !path.contains('\0')
}
