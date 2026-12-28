//! One intent a person acts on through an Agent's own interface, and what came of it. The Server
//! turns the intent into keys typed one at a time, each only while the screen still shows what it
//! was decided on, and answers how it ended, with the person's own texts it took out of the
//! Agent's prompt box and what the Agent printed for a command. A Client sends this action only to
//! a Server whose handshake answer lists `agent-interface`.
use super::conversation::{AgentConversationProvider, valid_id};
use super::nullable;
use serde::{Deserialize, Serialize};

/// The most UTF-8 bytes of the text an intent sends or writes in, and of a sub-agent's call, which
/// may hold a whole script. Line breaks are `\n`.
pub const MAXIMUM_AGENT_INTERFACE_TEXT_BYTES: usize = crate::MAXIMUM_AGENT_MESSAGE_BYTES;
/// The most UTF-8 bytes of a command's name, without its slash.
pub const MAXIMUM_AGENT_COMMAND_NAME_BYTES: usize = 64;
/// The most UTF-8 bytes of a question, label, name or row an intent names.
pub const MAXIMUM_AGENT_INTERFACE_FIELD_BYTES: usize = 4096;
/// The most rows of a dialog's subject an intent names.
pub const MAXIMUM_AGENT_INTERFACE_SUBJECT_ROWS: usize = 128;
/// The most texts a Client names as those it knows the Agent's prompt box or queue to hold, and
/// the most an intent hands back. Together either holds no more than one message may.
pub const MAXIMUM_AGENT_INTERFACE_TEXTS: usize = 16;
/// The most files one intent decides on.
pub const MAXIMUM_AGENT_INTERFACE_DECISIONS: usize = 16;
/// The most UTF-8 bytes of what the Agent printed for a command. Line breaks are `\n`.
pub const MAXIMUM_AGENT_INTERFACE_ANSWER_BYTES: usize = 16 * 1024;

/// A dialog an intent chooses in.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentInterfaceDialog {
    /// A command the Agent asks to run.
    Command,
    /// A file the Agent asks to create or replace.
    FileWrite,
    /// A change to a file.
    FileEdit,
    /// A file or a folder the Agent asks to read.
    FileAccess,
    /// A call of an MCP server's tool.
    Tool,
    /// Any other permission: only the dialog's title and question tell which.
    Other,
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
    /// or sends it at once, as the person's own setting says. A text in the Agent's prompt box
    /// makes room for it and comes back in `displacedTexts`.
    Send { text: String },
    /// Sends the waiting messages into the running turn at once.
    SendNow {},
    /// Takes the waiting messages back out of the queue: they come back in `displacedTexts`, or
    /// stay in the Agent's prompt box where it shows them only in part.
    TakeBack {},
    /// Cancels the running turn, whatever the Agent asks or shows beside it. Messages that waited
    /// for its end come back as those of `take-back` do. On a screen the Server cannot read it
    /// presses Esc once, where the Agent says there that Esc cancels.
    Stop {},
    /// Answers `question` with its option `option`, labelled `label`.
    Answer {
        question: String,
        option: u8,
        label: String,
    },
    /// Answers `question`, which takes several options, with exactly the options `chosen`.
    AnswerMany {
        question: String,
        chosen: Vec<AgentInterfaceChoice>,
    },
    /// Answers `question` in the person's own words.
    WriteIn { question: String, text: String },
    /// Skips `question`.
    Skip { question: String },
    /// Chooses option `option`, labelled `label`, in the dialog `title` about `subject`, the rows
    /// the dialog shows it in.
    Choose {
        dialog: AgentInterfaceDialog,
        title: String,
        subject: Vec<String>,
        option: u8,
        label: String,
    },
    /// Approves the request of sub-agent `name` to make the call `call`, which keeps its own line
    /// breaks, above the prompt box or on the sub-agent's page.
    Approve { name: String, call: String },
    /// Refuses the request of sub-agent `name` to make the call `call`.
    Deny { name: String, call: String },
    /// Opens the page of sub-agent `name`, whose request `call` the Agent shows only in part.
    OpenRequest { name: String, call: String },
    /// Compacts the conversation: the Agent summarizes it to free its context.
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
    /// Opens the Agent's own list of earlier conversations, a page of its own.
    OpenConversations {},
    /// Leaves the conversation and goes on with the Agent's conversation `conversation_id`.
    Resume { conversation_id: String },
    /// Answers the prompt that asks whether to trust the folder `subject` names, the rows the
    /// prompt shows it in, with the option labelled `label`. Sent only to a Server that lists
    /// `agent-start-message`.
    Trust { subject: Vec<String>, label: String },
    /// Runs the Agent's command `name`, without its slash, with `arguments` or none. Sent only to
    /// a Server that lists `agent-command-list`. `btw` with arguments asks a side question, beside
    /// a running turn too.
    Command {
        name: String,
        #[serde(deserialize_with = "nullable")]
        arguments: Option<String>,
    },
    /// Puts `text` in the Agent's prompt box in the place of what it holds, which comes back in
    /// `displacedTexts`, and sends nothing.
    Draft { text: String },
    /// Empties the Agent's prompt box, whatever it holds.
    ClearInput {},
    /// Leaves every page the Agent shows in its prompt box's place, a sub-agent's page, its own
    /// pages or its list of earlier conversations, each with the key it names for going back. On a
    /// screen the Server cannot read it presses Esc once, unless the Agent says there that Esc
    /// cancels its turn.
    ClosePage {},
    /// Presses `key` of the open page `page`, one of its `actions`: on the choice `row`, which the
    /// page's mark moves to first, or, where null, on the page itself. `enter` also presses the
    /// button `row`. `pgup` and `pgdown` show the rows before and after those it shows, and `back`
    /// closes what was opened last on it, whichever keys the page takes for that. While the page
    /// asks something only the keys of its `ask` go, with `row` the choice it asks about, or null
    /// where it asks about itself.
    PressKey {
        page: String,
        key: String,
        #[serde(deserialize_with = "nullable")]
        row: Option<AgentInterfaceRowName>,
    },
    /// Shows the tab `tab` of the open page `page`.
    OpenTab { page: String, tab: String },
    /// Puts `text` in the field of the open page `page`, or in `field` of its form, in the place of
    /// what that holds.
    FillField {
        page: String,
        #[serde(deserialize_with = "nullable")]
        field: Option<AgentInterfaceRowName>,
        text: String,
    },
    /// Stops the background task that runs `command`, below `above` running ones that run the same.
    StopTask { command: String, above: u16 },
    /// Gives the person's decisions on files the Agent wrote for them to review, which the Agent
    /// takes together. It asks no more about any other file that waits.
    Review {
        decisions: Vec<AgentInterfaceDecision>,
    },
    /// Takes the conversation back to before a message of the person's, and leaves files as they
    /// are: `message` is its text or, where not `whole`, the beginning of it, `later` how many
    /// messages come after it, and `same` how many of those have the same text. What it said is in
    /// the Agent's prompt box then, and what the box held comes back in `displacedTexts`.
    GoBack {
        message: String,
        whole: bool,
        later: u16,
        same: u16,
    },
    /// Closes the side question the Agent shows above its prompt box, with the key it names for
    /// that: one still answered is cancelled.
    CloseSideQuestion {},
    /// The person's Ctrl+C at the Agent, which does with it what it does in its terminal: done once it
    /// went in. `again` where the person did nothing else in the conversation since their last one;
    /// otherwise the Server takes back first that the next one ends the Agent. Only where the
    /// handshake answer lists `agent-exit-hint`.
    ControlC { again: bool },
    /// Takes back that the next Ctrl+C ends the Agent, by a key that does nothing else there: done
    /// once it no longer does, and at once where it did not. Only where the handshake answer lists
    /// `agent-exit-hint`.
    DisarmExit {},
    /// Opens the Agent `provider` again in the terminal it exited in, once the shell there waits for
    /// a line: in its conversation `conversation_id`, or, where null, in a new one.
    Reopen {
        provider: AgentConversationProvider,
        #[serde(deserialize_with = "nullable")]
        conversation_id: Option<String>,
    },
}

/// One option an intent names, by its number and its label.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceChoice {
    pub option: u8,
    pub label: String,
}

/// Whether the person approves the file `name` the Agent wrote for them to review.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceDecision {
    pub name: String,
    pub approve: bool,
}

/// One choice, button or form field of a page, by its words and by how many of the page with the
/// same words stand above it.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceRowName {
    pub text: String,
    pub above: u16,
}

pub(super) fn text(value: &str) -> bool {
    crate::agent_message_text(value)
}

/// Whether `value` is a command's name as the Agent's commands lookup lists it, without its
/// slash: a letter or a digit, then letters, digits and `_:.-`.
pub fn agent_command_name(value: &str) -> bool {
    let mut bytes = value.bytes();
    bytes
        .next()
        .is_some_and(|first| first.is_ascii_alphanumeric())
        && value.len() <= MAXIMUM_AGENT_COMMAND_NAME_BYTES
        && bytes.all(|byte| byte.is_ascii_alphanumeric() || b"_:.-".contains(&byte))
}

/// The line a `command` intent types: the slash, the name, and a space and the arguments where
/// there are any.
#[must_use]
pub fn agent_command_line(name: &str, arguments: Option<&str>) -> String {
    match arguments {
        Some(arguments) => format!("/{name} {arguments}"),
        None => format!("/{name}"),
    }
}

pub(super) fn field(value: &str) -> bool {
    !value.trim().is_empty()
        && value.len() <= MAXIMUM_AGENT_INTERFACE_FIELD_BYTES
        && !value.chars().any(char::is_control)
}

/// Whether `value` is a [`field`] or empty.
pub(super) fn words(value: &str) -> bool {
    value.is_empty() || field(value)
}

/// Whether `value` is a call as the Agent draws it, which keeps its own line breaks.
pub(super) fn call_text(value: &str) -> bool {
    !value.trim().is_empty()
        && value.len() <= MAXIMUM_AGENT_INTERFACE_TEXT_BYTES
        && value.chars().all(|c| c == '\n' || !c.is_control())
}

/// Whether `values` are texts of a person's, as many and as long together as the contract carries.
pub(super) fn texts(values: &[String]) -> bool {
    values.len() <= MAXIMUM_AGENT_INTERFACE_TEXTS
        && values.iter().map(String::len).sum::<usize>() <= crate::MAXIMUM_AGENT_MESSAGE_BYTES
        && values.iter().all(|value| text(value))
}

/// Whether `value` holds the rows of a dialog's subject, blank ones between them included.
pub(super) fn rows(value: &[String]) -> bool {
    value.len() <= MAXIMUM_AGENT_INTERFACE_SUBJECT_ROWS
        && value.iter().all(|row| row.is_empty() || field(row))
}

/// Whether `value` is a key as the Agent names it in a hint, such as `k` or `shift+a`.
pub(super) fn key_name(value: &str) -> bool {
    (1..=16).contains(&value.len()) && value.bytes().all(|byte| byte.is_ascii_graphic())
}

impl AgentInterfaceIntent {
    pub(super) fn valid(&self) -> bool {
        match self {
            Self::Send { text: value } | Self::Draft { text: value } => text(value),
            Self::SendNow {}
            | Self::TakeBack {}
            | Self::ClearInput {}
            | Self::Stop {}
            | Self::Compact {}
            | Self::Mode { .. }
            | Self::OpenModels {}
            | Self::CloseModels {}
            | Self::NewConversation {}
            | Self::OpenConversations {}
            | Self::ClosePage {}
            | Self::CloseSideQuestion {}
            | Self::ControlC { .. }
            | Self::DisarmExit {} => true,
            Self::Resume { conversation_id } => valid_id(conversation_id),
            Self::Reopen {
                conversation_id, ..
            } => conversation_id.as_deref().is_none_or(valid_id),
            Self::Trust { subject, label } => !subject.is_empty() && rows(subject) && field(label),
            Self::PressKey { page, key, row } => {
                words(page) && key_name(key) && row.as_ref().is_none_or(|row| field(&row.text))
            }
            Self::OpenTab { page, tab } => words(page) && field(tab),
            Self::FillField {
                page,
                field: named,
                text: value,
            } => {
                words(page) && named.as_ref().is_none_or(|named| field(&named.text)) && words(value)
            }
            Self::StopTask { command, .. } => text(command),
            Self::GoBack {
                message,
                later,
                same,
                ..
            } => text(message) && same <= later,
            Self::Review { decisions } => {
                (1..=MAXIMUM_AGENT_INTERFACE_DECISIONS).contains(&decisions.len())
                    && decisions.iter().enumerate().all(
                        |(at, AgentInterfaceDecision { name, .. })| {
                            field(name) && decisions[..at].iter().all(|other| other.name != *name)
                        },
                    )
            }
            Self::Command { name, arguments } => {
                agent_command_name(name)
                    && arguments.as_deref().is_none_or(text)
                    && text(&agent_command_line(name, arguments.as_deref()))
            }
            Self::ChooseModel { label, effort } => {
                field(label) && effort.as_deref().is_none_or(field)
            }
            Self::Answer {
                question,
                option,
                label,
            } => field(question) && (1..=9).contains(option) && field(label),
            Self::AnswerMany { question, chosen } => {
                field(question)
                    && (1..=9).contains(&chosen.len())
                    && chosen
                        .iter()
                        .all(|choice| (1..=9).contains(&choice.option) && field(&choice.label))
            }
            Self::WriteIn {
                question,
                text: value,
            } => field(question) && text(value),
            Self::Skip { question } => field(question),
            Self::Choose {
                title,
                subject,
                option,
                label,
                ..
            } => field(title) && rows(subject) && (1..=9).contains(option) && field(label),
            Self::Approve { name, call }
            | Self::Deny { name, call }
            | Self::OpenRequest { name, call } => field(name) && call_text(call),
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
    /// Orchbee does not recognize the screen.
    UnknownScreen,
    /// The screen no longer shows what the intent was decided on.
    StateChanged,
    /// The Agent's prompt box holds a draft that would be lost: it shows it only in part.
    DraftPresent,
    /// Orchbee cannot carry this intent out on this screen.
    Unsupported,
    /// The terminal still runs on an older Orchbee, which types no key this way.
    TerminalTooOld,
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
    /// The Agent knows no such command.
    UnknownCommand,
}

/// How an intent ended.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceResult {
    pub status: AgentInterfaceStatus,
    /// Absent exactly when `status` is `confirmed`.
    #[serde(deserialize_with = "nullable")]
    pub reason: Option<AgentInterfaceStop>,
}

impl AgentInterfaceResult {
    pub(super) fn valid(&self) -> bool {
        self.reason.is_none() == (self.status == AgentInterfaceStatus::Confirmed)
    }
}

/// Whether `value` is what the Agent printed for a command as the contract carries it: not blank,
/// within [`MAXIMUM_AGENT_INTERFACE_ANSWER_BYTES`], and without control characters but tabs and
/// line breaks.
pub(super) fn answer(value: &str) -> bool {
    !value.trim().is_empty()
        && value.len() <= MAXIMUM_AGENT_INTERFACE_ANSWER_BYTES
        && value
            .chars()
            .all(|c| c == '\t' || c == '\n' || !c.is_control())
}
