//! How the first message of an Agent's start stands, as the `interface` stream tells it to a
//! Client whose handshake answer lists `agent-start-message`. It never carries the text.
use super::{interface::answer, nullable};
use crate::AgentMessageKind;
use serde::{Deserialize, Serialize};

/// Where the first message is.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentStartState {
    /// The Agent does not take a message yet.
    Starting,
    /// The Agent first asks the person something, such as whether to trust the folder, or shows a
    /// screen the Server does not read, such as a sign-in.
    Waiting,
    /// Its keys go in.
    Typing,
    Delivered,
    /// Its last key went in and its effect did not show.
    Unsure,
    /// It was never sent, so the Client offers it to the person again.
    Failed,
}

/// Why a first message failed.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentStartStop {
    /// The start's command was not found.
    NotFound,
    /// The Agent exited, or its terminal ended, before the message went in.
    Exited,
    /// The terminal's shell cannot take the start as its first command.
    UnsupportedShell,
    /// The shell's prompt never confirmed it could take the start.
    PromptUnconfirmed,
    /// The terminal cannot run the start.
    TerminalTooOld,
    /// A person typed at the Agent's prompt box, or went on in the terminal's shell.
    PersonTyped,
    /// A person stopped the start.
    Stopped,
    /// The Agent's prompt box held a draft.
    DraftPresent,
    /// The screen left the state the message waited for.
    StateChanged,
    /// A key could not reach the terminal.
    NotDelivered,
    /// The Server cannot type this message on this screen.
    Unsupported,
}

/// The most rows of the terminal's screen a start carries.
pub const MAXIMUM_AGENT_START_ROWS: usize = 100;
/// The most UTF-8 bytes of one of those rows.
pub const MAXIMUM_AGENT_START_ROW_BYTES: usize = 1024;

/// The first message of the Agent's start in a terminal.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceStart {
    pub kind: AgentMessageKind,
    pub state: AgentStartState,
    /// Present exactly when `state` is `failed`.
    #[serde(deserialize_with = "nullable")]
    pub reason: Option<AgentStartStop>,
    /// What the terminal shows, top first, in place of an Agent. While `state` is `starting`: what
    /// stands there now, where the start's command runs without the Agent, as one that asks
    /// something first, once that stood still or the command has run for long. After a start of a
    /// draft failed because its Agent never ran or exited: what stood there then. Without the
    /// shell's prompts where shell integration marks them, and held in memory only, until the Agent
    /// shows or the draft starts again.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rows: Option<Vec<String>>,
    /// Only after a sent command that opened nothing was delivered: what the Agent printed for it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub answer: Option<String>,
}

impl AgentInterfaceStart {
    pub(super) fn valid(&self) -> bool {
        (self.state == AgentStartState::Failed) == self.reason.is_some()
            && self.rows.as_ref().is_none_or(|rows| {
                (self.state == AgentStartState::Starting
                    || matches!(
                        self.reason,
                        Some(AgentStartStop::NotFound | AgentStartStop::Exited)
                    ))
                    && (1..=MAXIMUM_AGENT_START_ROWS).contains(&rows.len())
                    && rows.iter().all(|row| {
                        row.len() <= MAXIMUM_AGENT_START_ROW_BYTES
                            && !row.chars().any(char::is_control)
                    })
            })
            && self.answer.as_deref().is_none_or(|printed| {
                self.kind == AgentMessageKind::Send
                    && self.state == AgentStartState::Delivered
                    && answer(printed)
            })
    }
}
