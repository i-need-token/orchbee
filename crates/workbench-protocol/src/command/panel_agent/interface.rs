//! One intent a person acts on through an Agent's own interface, and what came of it. The Server
//! turns the intent into keys typed one at a time, each only while the screen still shows what it
//! was decided on, and answers how far it got; the result carries no screen content. A Client
//! sends this action only to a Server whose handshake answer lists `agent-interface-actions`.
use super::conversation::valid_id;
use super::nullable;
use serde::{Deserialize, Serialize};

/// The most UTF-8 bytes of the text an intent sends or writes in. Line breaks are `\n`.
pub const MAXIMUM_AGENT_INTERFACE_TEXT_BYTES: usize = 6 * 1024;
/// The most UTF-8 bytes of a question, label, name, call or subject row an intent names.
pub const MAXIMUM_AGENT_INTERFACE_FIELD_BYTES: usize = 512;
/// The most rows of a dialog's subject an intent names.
pub const MAXIMUM_AGENT_INTERFACE_SUBJECT_ROWS: usize = 8;

/// A dialog an intent chooses in.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentInterfaceDialog {
    /// A command the Agent asks to run.
    Command,
    /// A file the Agent asks to create or replace.
    FileWrite,
}

/// What the Agent does without asking.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentInterfaceMode {
    /// What the Agent's own settings allow.
    Default,
    /// Edits files.
    AcceptEdits,
    /// Edits files and runs the commands it takes for safe. Not every account has it.
    Auto,
    /// Plans, and changes nothing.
    Plan,
}

/// What a person asked for, with what they saw when they decided: the Server acts only while the
/// Agent still shows exactly that.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum AgentInterfaceIntent {
    /// Sends `text` as typing it and pressing Enter would: while a turn runs, the Agent queues it
    /// or sends it at once, as the person's own setting says.
    Send { text: String },
    /// Sends the waiting message `text` into the running turn at once.
    SendNow { text: String },
    /// Cancels the running turn.
    Stop {},
    /// Answers `question` with its option `option`, labelled `label`.
    Answer {
        question: String,
        option: u8,
        label: String,
    },
    /// Answers `question` in the person's own words.
    WriteIn { question: String, text: String },
    /// Skips `question`.
    Skip { question: String },
    /// Chooses option `option`, labelled `label`, in the dialog about `subject`, the rows the
    /// dialog shows it in.
    Choose {
        dialog: AgentInterfaceDialog,
        subject: Vec<String>,
        option: u8,
        label: String,
    },
    /// Approves the request of sub-agent `name` to make the call `call`, which keeps its own line
    /// breaks.
    Approve { name: String, call: String },
    /// Refuses the request of sub-agent `name` to make the call `call`.
    Deny { name: String, call: String },
    /// Compacts the idle conversation: the Agent summarizes it to free its context.
    Compact {},
    /// Puts the Agent in `mode`, going through the modes between; an Agent that does not offer it
    /// ends in the mode it was in.
    Mode { mode: AgentInterfaceMode },
    /// Opens the Agent's list of models, which its `main` surface then shows; a turn may run.
    OpenModels {},
    /// Chooses the model `label` of the open list, with `effort` of those it offers, or with the
    /// one the list puts it at where null. The Agent saves it as the model of later runs too.
    ChooseModel {
        label: String,
        #[serde(deserialize_with = "nullable")]
        effort: Option<String>,
    },
    /// Closes the open list without choosing.
    CloseModels {},
    /// Leaves the conversation and starts a new one.
    NewConversation {},
    /// Opens the Agent's own list of earlier conversations. The person picks one, or leaves the
    /// list, in the terminal.
    OpenConversations {},
    /// Leaves the conversation and goes on with the Agent's conversation `conversation_id`.
    Resume { conversation_id: String },
}

pub(super) fn text(value: &str) -> bool {
    !value.trim().is_empty()
        && value.len() <= MAXIMUM_AGENT_INTERFACE_TEXT_BYTES
        // The Terminal Host pastes no control character other than a tab or a line break.
        && value
            .chars()
            .all(|c| c == '\t' || c == '\n' || !c.is_control())
}

pub(super) fn field(value: &str) -> bool {
    !value.trim().is_empty()
        && value.len() <= MAXIMUM_AGENT_INTERFACE_FIELD_BYTES
        && !value.chars().any(char::is_control)
}

/// Whether `value` is a call as the Agent draws it, which keeps its own line breaks.
pub(super) fn call_text(value: &str) -> bool {
    field(&value.replace('\n', " "))
}

impl AgentInterfaceIntent {
    pub(super) fn valid(&self) -> bool {
        match self {
            Self::Send { text: value } | Self::SendNow { text: value } => text(value),
            Self::Stop {}
            | Self::Compact {}
            | Self::Mode { .. }
            | Self::OpenModels {}
            | Self::CloseModels {}
            | Self::NewConversation {}
            | Self::OpenConversations {} => true,
            Self::Resume { conversation_id } => valid_id(conversation_id),
            Self::ChooseModel { label, effort } => {
                field(label) && effort.as_deref().is_none_or(field)
            }
            Self::Answer {
                question,
                option,
                label,
            } => field(question) && (1..=9).contains(option) && field(label),
            Self::WriteIn {
                question,
                text: value,
            } => field(question) && text(value),
            Self::Skip { question } => field(question),
            Self::Choose {
                subject,
                option,
                label,
                ..
            } => {
                !subject.is_empty()
                    && subject.len() <= MAXIMUM_AGENT_INTERFACE_SUBJECT_ROWS
                    && subject.iter().all(|row| field(row))
                    && (1..=9).contains(option)
                    && field(label)
            }
            Self::Approve { name, call } | Self::Deny { name, call } => {
                field(name) && call_text(call)
            }
        }
    }
}

/// How an intent ended.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentInterfaceStatus {
    /// Every key went in and its effect showed.
    Confirmed,
    /// The key that settles the intent was not typed.
    Refused,
    /// The key that settles the intent may have been typed, and its effect did not show.
    Unknown,
}

/// Why an intent ended short of its effect.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentInterfaceStop {
    /// Orchbee does not recognize the screen: the terminal itself takes over.
    UnknownScreen,
    /// The screen no longer shows what the intent was decided on.
    StateChanged,
    /// The Agent's prompt box holds a draft the intent would have to change.
    DraftPresent,
    /// Orchbee cannot carry this intent out on this screen: the terminal itself takes over.
    Unsupported,
    /// A person typed or moved the pointer into the terminal.
    PersonTyped,
    /// The terminal runs no Agent this applies to, or the Agent changed.
    AgentGone,
    /// A key could not reach the terminal.
    NotDelivered,
    /// The expected effect did not show in time.
    NoEffect,
    /// Another intent is under way in the same terminal.
    Busy,
    /// The Agent or one of its sub-agents works: the intent has to wait until it is done.
    TurnRunning,
}

/// What came of an intent: how far it got, never what the screen showed.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceResult {
    pub status: AgentInterfaceStatus,
    /// The step the intent ended at, counted from 1.
    pub step: u8,
    /// The keys the intent takes when every step goes as planned.
    pub steps: u8,
    /// The keys that went in, the last possibly unconfirmed when `status` is `unknown`.
    pub typed: u8,
    /// Absent exactly when `status` is `confirmed`.
    #[serde(deserialize_with = "nullable")]
    pub reason: Option<AgentInterfaceStop>,
}

impl AgentInterfaceResult {
    pub(super) fn valid(&self) -> bool {
        let Self {
            status,
            step,
            steps,
            typed,
            reason,
        } = *self;
        (1..=steps).contains(&step)
            && match status {
                AgentInterfaceStatus::Confirmed => {
                    reason.is_none() && step == steps && typed == steps
                }
                AgentInterfaceStatus::Refused => {
                    reason.is_some() && typed < steps && (typed == step || typed + 1 == step)
                }
                AgentInterfaceStatus::Unknown => {
                    reason.is_some() && step == steps && typed == steps
                }
            }
    }
}
