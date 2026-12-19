//! The interface the Agent in one Presentation's terminal shows now, as the Server reads it: what
//! a Client that shows the conversation draws as a card, with one button for each option the Agent
//! draws, in the same order, and the words an `interface-act` intent names. A Client asks with the
//! `interface` action only a Server whose handshake answer lists `agent-interface-surface`, and
//! only on a stream it keeps open while it shows that conversation, since the answer carries words
//! the Agent's screen shows.
use super::interface::{AgentInterfaceDialog, AgentInterfaceMode, call_text, field, text};
use super::nullable;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

/// The most options a dialog or a question draws; an intent names one by a digit.
pub const MAXIMUM_AGENT_INTERFACE_OPTIONS: usize = 9;
/// The most messages a surface names as waiting for the running turn.
pub const MAXIMUM_AGENT_INTERFACE_QUEUED: usize = 16;
/// The most models a surface lists.
pub const MAXIMUM_AGENT_INTERFACE_MODELS: usize = 64;
/// The most efforts a model offers.
pub const MAXIMUM_AGENT_INTERFACE_EFFORTS: usize = 9;
/// The most UTF-8 bytes of a side question's answer. Line breaks are `\n`.
pub const MAXIMUM_AGENT_SIDE_ANSWER_BYTES: usize = 64 * 1024;

/// What choosing an option does, where the Server knows it.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentInterfaceMeaning {
    /// Lets the Agent do what it asks, this once: run the command or write the file.
    Allow,
    /// Lets the Agent run commands that start as this one does, for the rest of the conversation.
    AllowInConversation,
    /// Lets the Agent run commands that start as this one does, from now on.
    AllowAlways,
    /// Refuses what the Agent asks.
    Deny,
    /// Opens a field for an answer in the person's own words.
    WriteIn,
    /// Trusts the folder the Agent works in.
    Trust,
    /// Leaves the Agent.
    Exit,
}

/// One option as the Agent draws it.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceOption {
    /// The number drawn before the label, which an intent names; null where none is drawn.
    #[serde(deserialize_with = "nullable")]
    pub number: Option<u8>,
    /// The label as drawn, which an intent names.
    pub label: String,
    /// What choosing it does; null where the Server does not know.
    #[serde(deserialize_with = "nullable")]
    pub meaning: Option<AgentInterfaceMeaning>,
    /// Choosing it writes the Agent's own settings.
    pub writes_settings: bool,
}

/// A message that waits for the running turn to end.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceQueued {
    /// The message as drawn, which a `send-now` intent names.
    pub text: String,
    /// The Agent offers to send it into the running turn at once; false while it is doing so.
    pub sendable: bool,
}

/// A sub-agent's request for approval.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceSubagent {
    /// The sub-agent's name, which an `approve` or a `deny` intent names.
    pub name: String,
    /// The tool it asks to use.
    pub tool: String,
    /// The call it asks to make, with its own line breaks, which the intent names too.
    pub call: String,
}

/// Where the Agent stands with a side question.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentInterfaceSideState {
    /// The Agent works on the answer.
    Answering,
    /// The Agent shows its answer.
    Answered,
}

/// A side question the person asked beside the conversation, which the Agent answers above its
/// prompt box outside the conversation: no turn of it holds the question or the answer, and its
/// later turns do not take them into account.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceSideQuestion {
    /// The question as the person wrote it, without the command that asked it.
    pub question: String,
    pub state: AgentInterfaceSideState,
    /// The answer as Markdown, from the Agent's own record of it; null while the Agent answers,
    /// and where that record does not hold it whole, when only the terminal shows it.
    #[serde(deserialize_with = "nullable")]
    pub answer: Option<String>,
}

/// One model of the Agent's open list.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceModel {
    /// Its name as drawn, which a `choose-model` intent names.
    pub label: String,
    /// What the Agent says of it; null where it says nothing or the terminal is too narrow to
    /// show all of it.
    #[serde(deserialize_with = "nullable")]
    pub description: Option<String>,
    /// The Agent answers with it now.
    pub current: bool,
    /// The list's mark stands on it, so the efforts shown are its own.
    pub marked: bool,
}

/// The Agent's open list of models.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceModels {
    /// The models the terminal shows, in the order drawn.
    pub choices: Vec<AgentInterfaceModel>,
    /// The list holds more than the terminal has room to show.
    pub more: bool,
    /// The thinking efforts the marked model offers, from the least to the most; none where it
    /// offers no choice.
    pub efforts: Vec<String>,
    /// The effort the list puts the marked model at; null exactly where it offers no choice.
    #[serde(deserialize_with = "nullable")]
    pub effort: Option<String>,
    /// Choosing one writes the Agent's own settings.
    pub writes_settings: bool,
}

impl AgentInterfaceModels {
    fn valid(&self) -> bool {
        let Self {
            choices,
            efforts,
            effort,
            ..
        } = self;
        let labels: BTreeSet<&str> = choices.iter().map(|model| model.label.as_str()).collect();
        let levels: BTreeSet<&str> = efforts.iter().map(String::as_str).collect();
        (1..=MAXIMUM_AGENT_INTERFACE_MODELS).contains(&choices.len())
            && labels.len() == choices.len()
            && choices
                .iter()
                .all(|model| field(&model.label) && model.description.as_deref().is_none_or(field))
            && choices.iter().filter(|model| model.marked).count() == 1
            && choices.iter().filter(|model| model.current).count() <= 1
            && efforts.len() <= MAXIMUM_AGENT_INTERFACE_EFFORTS
            && levels.len() == efforts.len()
            && efforts.iter().all(|effort| field(effort))
            && match effort {
                Some(effort) => efforts.contains(effort),
                None => efforts.is_empty(),
            }
    }
}

/// What the screen shows, read whole.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum AgentInterfaceSurface {
    /// The prompt box and what the Agent draws around it.
    Main {
        /// A turn runs.
        busy: bool,
        /// The prompt box holds a draft, which a `send` would have to type over.
        draft: bool,
        /// The prompt box's command menu is open.
        menu: bool,
        /// The messages waiting for the running turn, in the order drawn.
        queued: Vec<AgentInterfaceQueued>,
        /// A sub-agent's request for approval, or null.
        #[serde(deserialize_with = "nullable")]
        subagent: Option<AgentInterfaceSubagent>,
        /// The mode the Agent works in, or null where its screen does not tell it, as a narrow
        /// one may not.
        #[serde(deserialize_with = "nullable")]
        mode: Option<AgentInterfaceMode>,
        /// The model the Agent answers with, and its effort where it has one, as drawn, or null
        /// where its screen does not tell it.
        #[serde(deserialize_with = "nullable")]
        model: Option<String>,
        /// The Agent's list of models while it is open, which then takes every key, or null.
        #[serde(deserialize_with = "nullable")]
        models: Option<Box<AgentInterfaceModels>>,
        /// The side question the Agent shows above its prompt box, which `close-side-question`
        /// closes; absent while it shows none. The prompt box still takes messages and the other
        /// intents beside it. Sent only to a Client whose handshake answer lists
        /// `agent-side-question`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        side_question: Option<AgentInterfaceSideQuestion>,
    },
    /// A confirmation an intent may choose in, about `subject`, the rows the dialog shows it in.
    Dialog {
        dialog: AgentInterfaceDialog,
        subject: Vec<String>,
        options: Vec<AgentInterfaceOption>,
    },
    /// A question from the Agent, `index` of the `total` its form asks.
    Question {
        index: u8,
        total: u8,
        question: String,
        options: Vec<AgentInterfaceOption>,
        /// The Agent offers to skip the question.
        skippable: bool,
        /// The field for an answer of one's own is open.
        writing: bool,
        /// The side question the Agent shows above the question, which `close-side-question`
        /// closes; absent while it shows none. An `answer` leaves it open, and a `skip` or a
        /// `write-in` closes it first. Sent only to a Client whose handshake answer lists
        /// `agent-side-question`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        side_question: Option<AgentInterfaceSideQuestion>,
    },
    /// The Agent asks whether to trust the folder `subject` names. No intent answers it: the
    /// terminal itself takes over.
    Trust {
        subject: Vec<String>,
        options: Vec<AgentInterfaceOption>,
    },
    /// The Agent's own list of earlier conversations is open, where a person picks one; a
    /// `resume` leaves it first. Sent only to a Client whose handshake answer lists
    /// `agent-earlier-conversations`; any other Client reads the interface as `unknown`.
    Conversations {},
    /// A page the Agent shows in its prompt box's place, a sub-agent's page or one of its own
    /// that a command opened, which takes every key until it closes; `close-page` closes it.
    /// One that is `asking` about a call names no key for that: its Esc answers the call. Sent
    /// only to a Client whose handshake answer lists `agent-close-page`; any other Client reads
    /// the interface as `unknown`.
    Page { asking: bool },
}

/// What the Server reads of the Agent's interface, or why it reads nothing.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum AgentInterface {
    /// The screen reads whole as `surface`.
    Read { surface: AgentInterfaceSurface },
    /// The Agent is one the Server acts on, and its screen is not one it reads whole, or holds
    /// words longer than an intent names: the terminal itself takes over.
    Unknown {},
    /// No fresh reading is at hand: the stream has just opened, the Presentation's terminal
    /// changed, or its screen could not be read lately. A reading follows.
    Pending {},
    /// No Agent the Server acts on runs there.
    Absent { reason: AgentInterfaceAbsence },
}

/// Why no interface is read.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentInterfaceAbsence {
    /// No Agent runs in the Presentation's terminal, or it has no terminal.
    NoAgent,
    /// The Agent's interface is not one the Server reads.
    UnsupportedAgent,
}

/// Options numbered from one in the order drawn, as a digit chooses them, or, with `unnumbered`,
/// drawn without numbers; each with a label an intent can name.
fn options(options: &[AgentInterfaceOption], unnumbered: bool) -> bool {
    (1..=MAXIMUM_AGENT_INTERFACE_OPTIONS).contains(&options.len())
        && options.iter().zip(1..).all(|(option, number)| {
            field(&option.label)
                && if unnumbered {
                    option.number.is_none()
                } else {
                    option.number == Some(number)
                }
        })
}

impl AgentInterfaceSideQuestion {
    /// A question an intent could have sent, and an answer within its bound exactly once the
    /// Agent shows it.
    fn valid(&self) -> bool {
        text(&self.question)
            && match (&self.answer, self.state) {
                (None, _) => true,
                (Some(_), AgentInterfaceSideState::Answering) => false,
                (Some(answer), AgentInterfaceSideState::Answered) => agent_side_answer(answer),
            }
    }
}

/// Whether `value` is an answer the contract carries: not blank, within
/// [`MAXIMUM_AGENT_SIDE_ANSWER_BYTES`], and without control characters but tabs and line breaks.
pub fn agent_side_answer(value: &str) -> bool {
    !value.trim().is_empty()
        && value.len() <= MAXIMUM_AGENT_SIDE_ANSWER_BYTES
        && value
            .chars()
            .all(|c| c == '\t' || c == '\n' || !c.is_control())
}

fn subject(rows: &[String]) -> bool {
    !rows.is_empty()
        && rows.len() <= super::interface::MAXIMUM_AGENT_INTERFACE_SUBJECT_ROWS
        && rows.iter().all(|row| field(row))
}

impl AgentInterfaceSurface {
    fn valid(&self) -> bool {
        match self {
            Self::Main {
                queued,
                subagent,
                model,
                models,
                side_question,
                ..
            } => {
                queued.len() <= MAXIMUM_AGENT_INTERFACE_QUEUED
                    && queued.iter().all(|queued| text(&queued.text))
                    && model.as_deref().is_none_or(field)
                    && models.as_ref().is_none_or(|models| models.valid())
                    && subagent.as_ref().is_none_or(|subagent| {
                        field(&subagent.name) && field(&subagent.tool) && call_text(&subagent.call)
                    })
                    && side_question
                        .as_ref()
                        .is_none_or(AgentInterfaceSideQuestion::valid)
            }
            Self::Dialog {
                subject: rows,
                options: drawn,
                ..
            } => subject(rows) && options(drawn, false),
            Self::Question {
                index,
                total,
                question,
                options: drawn,
                side_question,
                ..
            } => {
                (1..=*total).contains(index)
                    && field(question)
                    && options(drawn, false)
                    && side_question
                        .as_ref()
                        .is_none_or(AgentInterfaceSideQuestion::valid)
            }
            Self::Trust {
                subject: rows,
                options: drawn,
            } => subject(rows) && (options(drawn, true) || options(drawn, false)),
            Self::Conversations {} | Self::Page { .. } => true,
        }
    }
}

impl AgentInterface {
    /// Whether the contract carries it: a surface's words within what an intent names, and its
    /// options numbered as a digit chooses them.
    pub fn valid(&self) -> bool {
        match self {
            Self::Read { surface } => surface.valid(),
            Self::Unknown {} | Self::Pending {} | Self::Absent { .. } => true,
        }
    }

    /// Whether the answer rests on a terminal the Presentation shows, which it then names.
    pub(super) const fn needs_terminal(&self) -> bool {
        matches!(self, Self::Read { .. } | Self::Unknown {})
    }
}
