//! The interface the Agent in one Presentation's terminal shows now, as the Server reads it: what
//! a Client that shows the conversation draws as a card, with one button for each option the Agent
//! draws, in the same order, and the words an `interface-act` intent names. A Client asks with the
//! `interface` action only a Server whose handshake answer lists `agent-interface`, and
//! only on a stream it keeps open while it shows that conversation, since the answer carries words
//! the Agent's screen shows.
use super::super::json_fields::deserialize_present;
use super::interface::{
    AgentInterfaceDialog, AgentInterfaceMode, answer, call_text, field, key_name, rows, text, words,
};
use super::nullable;
use super::screen_rows::{
    AgentScreenRow, MAXIMUM_AGENT_SCREEN_ROWS, MAXIMUM_AGENT_STATUS_LINE_ROWS, release, screen_rows,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::num::{NonZeroU16, NonZeroU32};
use std::ops::Not;

/// The most options a dialog or a question draws; an intent names one by a digit.
pub const MAXIMUM_AGENT_INTERFACE_OPTIONS: usize = 9;
/// The most messages a surface names as waiting for the running turn.
pub const MAXIMUM_AGENT_INTERFACE_QUEUED: usize = 16;
/// The most commands for the person's shell a surface names.
pub const MAXIMUM_AGENT_INTERFACE_SHELLS: usize = 16;
/// The most models a surface lists.
pub const MAXIMUM_AGENT_INTERFACE_MODELS: usize = 64;
/// The most efforts a model offers.
pub const MAXIMUM_AGENT_INTERFACE_EFFORTS: usize = 9;
/// The most rows a page shows, and the most tabs and actions it offers.
pub const MAXIMUM_AGENT_INTERFACE_PAGE_ROWS: usize = 512;
pub const MAXIMUM_AGENT_INTERFACE_PAGE_ACTIONS: usize = 16;
/// The most fields the form of a page has.
pub const MAXIMUM_AGENT_INTERFACE_FORM_FIELDS: usize = 64;
/// The most UTF-8 bytes of an answer as the Agent's model wrote it. Line breaks are `\n`.
pub const MAXIMUM_AGENT_WRITTEN_ANSWER_BYTES: usize = 64 * 1024;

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
    /// Refuses it, and the same for the rest of the conversation.
    DenyInConversation,
    /// Refuses it, and the same from now on.
    DenyAlways,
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
    /// Whether it is checked, in a question that takes several options; null everywhere else.
    #[serde(deserialize_with = "nullable")]
    pub checked: Option<bool>,
}

/// A message that waits for the running turn to end.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceQueued {
    /// The start of the message as far as the Agent shows it: of its first line only.
    pub text: String,
    /// The message goes on after `text`.
    pub cut: bool,
    /// The Agent is sending it into the running turn.
    pub sending: bool,
}

/// What the Agent's prompt box holds, or its field for an answer of one's own.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceDraft {
    /// The text as it was typed; null where the Agent shows it only in part.
    #[serde(deserialize_with = "nullable")]
    pub text: Option<String>,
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

impl AgentInterfaceSubagent {
    fn valid(&self) -> bool {
        field(&self.name) && field(&self.tool) && call_text(&self.call)
    }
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

/// A tab of a page.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceTab {
    pub label: String,
    /// The page shows it now.
    pub current: bool,
}

/// The field of a page, which searches it or takes a value.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceField {
    /// What the field holds, empty where nothing.
    pub text: String,
    /// What the page says of an empty field, or null.
    #[serde(deserialize_with = "nullable")]
    pub hint: Option<String>,
    /// The field searches the page's rows.
    pub search: bool,
    /// The field takes a text whole, as `fill-field` puts it in.
    pub fillable: bool,
}

/// One field of a form, in which a page asks for several values at once, such as the settings of a
/// tool server.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceFormField {
    /// Its name, by which `fill-field` finds it.
    pub label: String,
    /// What the page says of it, or null.
    #[serde(deserialize_with = "nullable")]
    pub about: Option<String>,
    /// What it holds, as far as the page shows that, empty where nothing.
    pub text: String,
    /// It may hold more than `text`.
    pub cut: bool,
    /// The page takes the form only once this field holds something.
    pub required: bool,
}

/// What a row of a page is.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentInterfaceRowKind {
    /// A line of text, empty between two paragraphs.
    Text,
    /// The title of the rows under it.
    Heading,
    /// One the page's mark can stand on.
    Choice,
    /// More on the choice above it.
    Detail,
    /// A button of the page, which `press-key` presses with `enter`, whatever the actions of the
    /// page say. The mark stands on it while it has the focus.
    Button,
}

/// One row of a page.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceRow {
    pub kind: AgentInterfaceRowKind,
    pub text: String,
    /// What stands beside a choice, such as a setting's value, or null.
    #[serde(deserialize_with = "nullable")]
    pub value: Option<String>,
    /// The page's mark stands on it.
    pub marked: bool,
    /// Whether it is on, for a choice that is on or off; null everywhere else.
    #[serde(deserialize_with = "nullable")]
    pub checked: Option<bool>,
    /// A choice the open one above it offers, such as a value of a setting. While a page shows
    /// such ones, the mark may move among them alone; `press-key` on another choice then closes the
    /// open one first.
    pub nested: bool,
}

/// The part of a page its rows show.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceWindow {
    pub first: u32,
    pub last: u32,
    pub total: u32,
}

/// A key a page names, which `press-key` presses.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfacePageAction {
    pub key: String,
    /// What the page says the key does.
    pub label: String,
    /// It acts on the marked choice rather than on the page.
    pub on_row: bool,
}

/// What a page asks before it goes on, which takes only the answer's keys then.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfacePageAsk {
    /// The question, in the Agent's words.
    pub question: String,
    /// The words of the choice it asks about, or null where it asks about the page itself.
    #[serde(deserialize_with = "nullable")]
    pub about: Option<String>,
    /// The keys that answer yes and no, as `press-key` presses them.
    pub yes: String,
    pub no: String,
}

/// A page of the Agent's own, as far as the terminal shows it.
#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfacePage {
    /// The page's title, which the intents that act on it name; empty where the page has scrolled
    /// past it.
    pub title: String,
    /// What the page says beside its title, or null.
    #[serde(deserialize_with = "nullable")]
    pub note: Option<String>,
    pub tabs: Vec<AgentInterfaceTab>,
    #[serde(deserialize_with = "nullable")]
    pub field: Option<AgentInterfaceField>,
    /// The fields of the page's form, in the order drawn, empty where it has none. A low terminal
    /// shows only some of them, and others once the page's mark goes on, as it does to a missing one
    /// when the page is to take the form.
    pub form: Vec<AgentInterfaceFormField>,
    pub rows: Vec<AgentInterfaceRow>,
    /// Which part of all its rows the page shows, where it shows only a part.
    #[serde(deserialize_with = "nullable")]
    pub window: Option<AgentInterfaceWindow>,
    pub actions: Vec<AgentInterfacePageAction>,
    /// What the page asks now, or null.
    #[serde(deserialize_with = "nullable")]
    pub ask: Option<AgentInterfacePageAsk>,
    /// `close-page` closes it; else it takes an answer, and only that leaves it.
    pub closable: bool,
}

impl AgentInterfacePage {
    fn valid(&self) -> bool {
        words(&self.title)
            && self.note.as_deref().is_none_or(field)
            && self.tabs.len() <= MAXIMUM_AGENT_INTERFACE_PAGE_ACTIONS
            && self.tabs.iter().all(|tab| field(&tab.label))
            && self.tabs.iter().filter(|tab| tab.current).count() <= 1
            && self
                .field
                .as_ref()
                .is_none_or(|shown| words(&shown.text) && shown.hint.as_deref().is_none_or(field))
            && self.form.len() <= MAXIMUM_AGENT_INTERFACE_FORM_FIELDS
            && self.form.iter().all(|shown| {
                field(&shown.label)
                    && shown.about.as_deref().is_none_or(field)
                    && words(&shown.text)
            })
            && self.rows.len() <= MAXIMUM_AGENT_INTERFACE_PAGE_ROWS
            && self.rows.iter().all(|row| {
                let choice = row.kind == AgentInterfaceRowKind::Choice;
                let button = row.kind == AgentInterfaceRowKind::Button;
                let named = row.kind == AgentInterfaceRowKind::Text || !row.text.is_empty();
                words(&row.text)
                    && named
                    && row.value.as_deref().is_none_or(field)
                    && (choice
                        || (row.value.is_none()
                            && (button || !row.marked)
                            && row.checked.is_none()
                            && !row.nested))
            })
            && self.rows.iter().filter(|row| row.marked).count() <= 1
            && self.window.is_none_or(|window| {
                (1..=window.last).contains(&window.first) && window.last <= window.total
            })
            && self.actions.len() <= MAXIMUM_AGENT_INTERFACE_PAGE_ACTIONS
            && self
                .actions
                .iter()
                .all(|action| key_name(&action.key) && field(&action.label))
            && self.ask.as_ref().is_none_or(|ask| {
                field(&ask.question)
                    && ask.about.as_deref().is_none_or(field)
                    && key_name(&ask.yes)
                    && key_name(&ask.no)
            })
    }
}

/// How the Agent says above its prompt box that its last turn ended without finishing.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum AgentInterfaceEnding {
    /// A person stopped it.
    Interrupted {},
    /// An error ended it.
    Failed {
        /// The error in the Agent's words. Line breaks are `\n`.
        text: String,
        /// The step it ended the turn at, as the Agent's own record of the conversation counts
        /// steps, or null where the Agent does not tell it.
        #[serde(deserialize_with = "nullable")]
        step: Option<u32>,
    },
}

/// The Agent waits to ask its model again, whose service failed the last time.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceRetry {
    /// How many times the service has failed, of the `attempts` after which the Agent gives up.
    pub attempt: u32,
    pub attempts: u32,
    /// The seconds until the next try, or null where the Agent's screen has no room for them.
    #[serde(deserialize_with = "nullable")]
    pub seconds: Option<u32>,
}

/// What goes on beside the conversation: the sub-agents that work on their own or wait for the
/// person, and the tasks in the background, which are commands and repeating schedules.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceAtWork {
    pub subagents: u16,
    pub tasks: u16,
}

/// How a command for the person's shell stands.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentInterfaceShellState {
    /// It runs, and what the person sends waits until it has ended.
    Awaited,
    /// It runs beside the conversation.
    Running,
    Ended,
}

/// A command the person ran in their own shell from the Agent's prompt box, as a `send` whose text
/// starts with `!` does. The Agent neither tells its model of it nor keeps a record of it.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceShell {
    /// The command as it was typed, without the `!`.
    pub command: String,
    pub state: AgentInterfaceShellState,
    /// What it printed, as far as the Agent shows it: empty until it has ended, and where that is
    /// nothing.
    pub output: String,
    /// How many lines are left out before those.
    pub hidden: u32,
}

impl AgentInterfaceShell {
    fn valid(&self) -> bool {
        let ended = self.state == AgentInterfaceShellState::Ended;
        text(&self.command)
            && (self.output.is_empty() || (ended && answer(&self.output)))
            && (self.hidden == 0 || ended)
    }
}

/// The answer the Agent's model writes now, as far as it has come.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentInterfaceReply {
    /// Its step, as the Agent's own record of the conversation counts them, which holds it once it
    /// is whole.
    pub step: u32,
    /// Its Markdown so far.
    pub text: String,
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
        /// The draft in the prompt box, or null.
        #[serde(deserialize_with = "nullable")]
        draft: Option<AgentInterfaceDraft>,
        /// The messages waiting for the running turn, in the order drawn, and the commands for the
        /// person's shell, which come first and are drawn without their `!`.
        queued: Vec<AgentInterfaceQueued>,
        /// How many files the Agent wrote for the person to review and has no answer about.
        reviews: u16,
        /// A sub-agent's request for approval, or null.
        #[serde(deserialize_with = "nullable")]
        subagent: Option<Box<AgentInterfaceSubagent>>,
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
        /// intents beside it.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        side_question: Option<Box<AgentInterfaceSideQuestion>>,
        /// How the last turn ended without finishing, absent where it finished and once the Agent
        /// shows something else above its prompt box. The Agent may keep this out of its own record
        /// of the conversation.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        ended: Option<Box<AgentInterfaceEnding>>,
        /// The next try at a request the model's service failed, absent while the Agent waits for
        /// none.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        retry: Option<AgentInterfaceRetry>,
        /// What the Agent counts beside its prompt box as going on in the background, absent where
        /// its screen does not tell that.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        at_work: Option<AgentInterfaceAtWork>,
        /// The commands in sight that the person ran in their own shell, in the order they ran;
        /// absent where there are none.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        shells: Vec<AgentInterfaceShell>,
        /// The answer the Agent writes now, which comes from its own files and not from its screen;
        /// absent while it writes none, and for a Client that does not show the conversation.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        reply: Option<Box<AgentInterfaceReply>>,
        /// The tokens past which the Agent compacts a conversation with this model by itself, as its
        /// own files tell; absent where they do not.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        compacts_at: Option<NonZeroU32>,
    },
    /// A confirmation an intent may choose in, `title` as drawn, about `subject`, the rows the
    /// dialog shows it in, with `detail`, the rows it shows of it, such as the lines a file edit
    /// changes, `reason`, why the Agent asks where it says so, and the `question` it asks.
    Dialog {
        dialog: AgentInterfaceDialog,
        title: String,
        subject: Vec<String>,
        detail: Vec<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        reason: Option<String>,
        question: String,
        options: Vec<AgentInterfaceOption>,
    },
    /// A question from the Agent, `index` of the `total` its form asks.
    Question {
        index: u8,
        total: u8,
        question: String,
        /// The question takes several of its options, as an `answer-many` names them.
        multiple: bool,
        options: Vec<AgentInterfaceOption>,
        /// The Agent offers to skip the question.
        skippable: bool,
        /// The open field for an answer of one's own, or null. A field that holds nothing has an
        /// empty text.
        #[serde(deserialize_with = "nullable")]
        writing: Option<AgentInterfaceDraft>,
        /// The side question the Agent shows above the question, which `close-side-question`
        /// closes; absent while it shows none. An `answer` leaves it open, and a `skip` or a
        /// `write-in` closes it first.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        side_question: Option<Box<AgentInterfaceSideQuestion>>,
    },
    /// The Agent asks whether to trust the folder `subject` names, which a `trust` answers.
    Trust {
        subject: Vec<String>,
        options: Vec<AgentInterfaceOption>,
    },
    /// A page the Agent shows in its prompt box's place, one of its own that a command opened or
    /// its list of earlier conversations, which takes every key until it closes; `close-page`
    /// closes one that is `closable`, and so does any intent that needs the prompt box.
    Page { page: Box<AgentInterfacePage> },
    /// A sub-agent's own page, with the `request` it waits on, which `approve` and `deny` answer.
    /// `close-page` leaves the page, and the request keeps waiting.
    Subagent {
        #[serde(deserialize_with = "nullable")]
        name: Option<String>,
        #[serde(deserialize_with = "nullable")]
        request: Option<AgentInterfaceSubagent>,
    },
}

/// The size of the terminal whose screen the Server read, in cells.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AgentInterfaceSize {
    pub columns: NonZeroU16,
    pub rows: NonZeroU16,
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
    Read {
        surface: AgentInterfaceSurface,
        /// The rows of the status line the person has the Agent draw at the foot of its screen; only
        /// where the handshake answer lists `agent-screen-rows`, and absent where it draws none.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        status_line: Option<Vec<AgentScreenRow>>,
        /// The next Ctrl+C ends the Agent, which any other key there takes back: the Agent says so,
        /// or, where it does not, the keys the Server typed tell it. Only where the handshake answer
        /// lists `agent-exit-hint`, and absent while it does not.
        #[serde(default, skip_serializing_if = "Not::not")]
        exit_armed: bool,
    },
    /// The Agent is one the Server acts on, and its screen is not one it reads whole, or holds
    /// words longer than an intent names.
    Unknown {
        /// The screen shows a part of a sub-agent's request, which no intent answers or closes: it
        /// is higher than the terminal, or longer than a surface holds.
        request: bool,
        /// The rows the terminal shows, the last ones where it has more than a reading carries; only
        /// where the handshake answer lists `agent-screen-rows`.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        screen: Option<Vec<AgentScreenRow>>,
        /// The Agent's release, likewise, where the Server knows it.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        version: Option<String>,
        /// As in a reading, where the screen's foot says so.
        #[serde(default, skip_serializing_if = "Not::not")]
        exit_armed: bool,
    },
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
fn options(options: &[AgentInterfaceOption], unnumbered: bool, multiple: bool) -> bool {
    (1..=MAXIMUM_AGENT_INTERFACE_OPTIONS).contains(&options.len())
        && options.iter().zip(1..).all(|(option, number)| {
            field(&option.label)
                && (multiple || option.checked.is_none())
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
                (Some(answer), AgentInterfaceSideState::Answered) => agent_written_answer(answer),
            }
    }
}

/// Whether `value` is an answer the contract carries: not blank, within
/// [`MAXIMUM_AGENT_WRITTEN_ANSWER_BYTES`], and without control characters but tabs and line breaks.
pub fn agent_written_answer(value: &str) -> bool {
    !value.trim().is_empty()
        && value.len() <= MAXIMUM_AGENT_WRITTEN_ANSWER_BYTES
        && value
            .chars()
            .all(|c| c == '\t' || c == '\n' || !c.is_control())
}

impl AgentInterfaceSurface {
    fn valid(&self) -> bool {
        match self {
            Self::Main {
                draft,
                queued,
                subagent,
                model,
                models,
                side_question,
                ended,
                retry,
                shells,
                reply,
                ..
            } => {
                queued.len() <= MAXIMUM_AGENT_INTERFACE_QUEUED
                    && queued.iter().all(|queued| text(&queued.text))
                    && (draft.as_ref()).is_none_or(|draft| draft.text.as_deref().is_none_or(text))
                    && model.as_deref().is_none_or(field)
                    && models.as_ref().is_none_or(|models| models.valid())
                    && (subagent.as_ref()).is_none_or(|request| request.valid())
                    && side_question.as_ref().is_none_or(|side| side.valid())
                    && ended.as_ref().is_none_or(|ended| match ended.as_ref() {
                        AgentInterfaceEnding::Interrupted {} => true,
                        AgentInterfaceEnding::Failed { text: error, .. } => text(error),
                    })
                    && retry.is_none_or(|retry| (1..=retry.attempts).contains(&retry.attempt))
                    && shells.len() <= MAXIMUM_AGENT_INTERFACE_SHELLS
                    && shells.iter().all(AgentInterfaceShell::valid)
                    && (reply.as_ref()).is_none_or(|reply| agent_written_answer(&reply.text))
            }
            Self::Dialog {
                title,
                subject,
                detail,
                reason,
                question,
                options: drawn,
                ..
            } => {
                field(title)
                    && rows(subject)
                    && rows(detail)
                    && reason.as_deref().is_none_or(text)
                    && field(question)
                    && options(drawn, false, false)
            }
            Self::Question {
                index,
                total,
                question,
                multiple,
                options: drawn,
                writing,
                side_question,
                ..
            } => {
                (1..=*total).contains(index)
                    && field(question)
                    && (writing.as_ref()).is_none_or(|written| {
                        let whole = |shown: &str| shown.is_empty() || text(shown);
                        written.text.as_deref().is_none_or(whole)
                    })
                    && options(drawn, false, *multiple)
                    && side_question.as_ref().is_none_or(|side| side.valid())
            }
            Self::Trust {
                subject,
                options: drawn,
            } => {
                !subject.is_empty()
                    && rows(subject)
                    && (options(drawn, true, false) || options(drawn, false, false))
            }
            Self::Page { page } => page.valid(),
            Self::Subagent { name, request } => {
                name.as_deref().is_none_or(field)
                    && (request.as_ref()).is_none_or(AgentInterfaceSubagent::valid)
            }
        }
    }
}

impl AgentInterface {
    /// Whether the contract carries it: a surface's words within what an intent names, and its
    /// options numbered as a digit chooses them.
    pub fn valid(&self) -> bool {
        match self {
            Self::Read {
                surface,
                status_line,
                ..
            } => {
                surface.valid()
                    && status_line.as_ref().is_none_or(|rows| {
                        !rows.is_empty() && screen_rows(rows, MAXIMUM_AGENT_STATUS_LINE_ROWS)
                    })
            }
            Self::Unknown {
                screen, version, ..
            } => {
                (screen.as_ref()).is_none_or(|rows| screen_rows(rows, MAXIMUM_AGENT_SCREEN_ROWS))
                    && version.as_deref().is_none_or(release)
            }
            Self::Pending {} | Self::Absent { .. } => true,
        }
    }

    /// Leaves out that the next Ctrl+C ends the Agent.
    pub const fn disarm(&mut self) {
        match self {
            Self::Read { exit_armed, .. } | Self::Unknown { exit_armed, .. } => *exit_armed = false,
            Self::Pending {} | Self::Absent { .. } => {}
        }
    }

    /// Whether the answer rests on a screen the Server read in a terminal the Presentation shows,
    /// which it then names.
    pub(super) const fn needs_terminal(&self) -> bool {
        matches!(self, Self::Read { .. } | Self::Unknown { .. })
    }
}
