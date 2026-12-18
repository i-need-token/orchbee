//! How the first message of an Agent's start stands, as the `interface` stream tells it to a
//! Client whose handshake answer lists `agent-start-message`. It never carries the text.
use super::nullable;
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
    /// A person typed into the terminal since the start.
    PersonTyped,
    /// The Agent's prompt box held a draft.
    DraftPresent,
    /// The screen left the state the message waited for.
    StateChanged,
    /// A key could not reach the terminal.
    NotDelivered,
    /// The Server cannot type this message on this screen.
    Unsupported,
}

/// The first message of the Agent's start in a terminal.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceStart {
    pub kind: AgentMessageKind,
    pub state: AgentStartState,
    /// Present exactly when `state` is `failed`.
    #[serde(deserialize_with = "nullable")]
    pub reason: Option<AgentStartStop>,
}

impl AgentInterfaceStart {
    pub(super) fn valid(&self) -> bool {
        (self.state == AgentStartState::Failed) == self.reason.is_some()
    }
}
