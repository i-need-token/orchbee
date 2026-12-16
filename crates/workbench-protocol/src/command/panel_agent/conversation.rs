//! The record an Agent keeps of the conversation in one Presentation's terminal, which a Client
//! follows while it shows that conversation. A Client sends the `conversation` action only to a
//! Server whose handshake answer lists `agent-conversation`, and only while it shows the
//! conversation: the answer names files on the terminal's machine, never their content.
use super::nullable;
use serde::{Deserialize, Serialize};

/// The most UTF-8 bytes of a record's or a folder's path.
pub const MAXIMUM_AGENT_CONVERSATION_PATH_BYTES: usize = 4096;
/// The most bytes of an Agent's own conversation identity.
pub const MAXIMUM_AGENT_CONVERSATION_ID_BYTES: usize = 128;

/// The Agent whose record format a located conversation follows.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentConversationProvider {
    ClaudeCode,
    Codex,
    Antigravity,
}

/// Why no record is named.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentConversationAbsence {
    /// No Agent runs in the Presentation's terminal, or it has no terminal.
    NoAgent,
    /// The Agent keeps no record Orchbee reads.
    UnsupportedAgent,
    /// The Agent's conversation has no record yet, as before its first message.
    NotStarted,
    /// The Agent runs, and the Server found no record that is certainly its own.
    NotFound,
    /// Another run of the same Agent works in the same folder, so neither record is told apart.
    SharedDirectory,
    /// The terminal runs on another machine.
    OtherMachine,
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
        /// The absolute path of the record on the terminal's machine, as that machine spells it.
        record: String,
        /// The folder that holds the record's parts, such as a subagent's own record, or null.
        #[serde(deserialize_with = "nullable")]
        directory: Option<String>,
    },
    Absent {
        reason: AgentConversationAbsence,
    },
}

impl AgentConversation {
    pub(super) fn valid(&self) -> bool {
        match self {
            Self::Located {
                conversation_id,
                record,
                directory,
                ..
            } => {
                (1..=MAXIMUM_AGENT_CONVERSATION_ID_BYTES).contains(&conversation_id.len())
                    && conversation_id
                        .bytes()
                        .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
                    && valid_path(record)
                    && directory.as_deref().is_none_or(valid_path)
            }
            Self::Absent { .. } => true,
        }
    }
}

fn valid_path(path: &str) -> bool {
    (1..=MAXIMUM_AGENT_CONVERSATION_PATH_BYTES).contains(&path.len()) && !path.contains('\0')
}
