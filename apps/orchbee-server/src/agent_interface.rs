//! The conversation view's actions on an Agent's own interface: recognizers that read what the
//! Agent shows into structured surfaces, and scripts that turn a person's intent into keys typed
//! one at a time, each only while the rows it was decided on still hold. Everything here is pure;
//! `local_terminal_service::agent_interface` reads screens, carries surfaces to conversation views
//! and types the keys.
//! `../docs/agent-interface.md` owns the rules.
mod drive;
mod recognizer;
mod script;
mod surface;

pub(crate) use drive::{Capture, Terminal, Typed, drive};
pub(crate) use recognizer::Recognizers;
use script::Next;
pub(crate) use script::{Intent, Open, Outcome, SIDE_QUESTION_COMMAND, Script, StepKey, Stop};
use serde::Deserialize;
pub(crate) use surface::interface;

/// One screen as the Terminal Host draws it: the text of each visible row, top to bottom, and
/// where the cursor stands, if it is shown.
pub(crate) struct Screen<'a> {
    pub(crate) rows: &'a [String],
    pub(crate) columns: u16,
    pub(crate) cursor: Option<(u16, u16)>,
}

/// One option of a dialog, a question or a menu, as drawn.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Choice {
    /// The number agy draws before the label, which types that option directly.
    pub(crate) number: Option<u8>,
    pub(crate) label: String,
}

/// What the prompt box holds.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Composer {
    Empty,
    /// One of agy's hints, drawn where the text would be while the box is empty.
    Placeholder,
    Draft(Draft),
}

/// The draft in the prompt box. The box grows to about half the window; a taller draft scrolls in
/// it, under a row that counts the rows above those shown.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Draft {
    pub(crate) above: usize,
    /// The rows shown, without the prompt marker and indentation.
    pub(crate) rows: Vec<String>,
    /// The cells a row of the box holds.
    pub(crate) width: usize,
    /// The cursor stands after the last row's text.
    pub(crate) end: bool,
}

/// agy's list of earlier conversations, open under the prompt box.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ConversationList {
    /// The key the list's hint names for going back, none where the window cuts the hint off.
    pub(crate) back_key: Option<String>,
}

/// What agy does without asking, which its mode key cycles through.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum Mode {
    Default,
    AcceptEdits,
    /// agy offers it only where it has the sandbox this mode needs.
    Auto,
    Plan,
}

/// A message waiting in agy's queue, or one agy is sending into the running turn.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Queued {
    pub(crate) text: String,
    /// The key agy names for sending the waiting message into the turn at once; `None` once
    /// agy is sending it.
    pub(crate) send_key: Option<String>,
}

/// The last row of history when agy drew it itself.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Notice {
    Interrupted,
    Error,
}

/// A sub-agent's request for approval above the prompt box.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct SubagentRequest {
    pub(crate) name: String,
    pub(crate) tool: String,
    pub(crate) call: String,
    pub(crate) approve_key: String,
    /// The key that opens the sub-agent's own page, where the request can be refused.
    pub(crate) manage_key: Option<String>,
}

/// A sub-agent's own page in agy's sub-agent manager.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct SubagentPage {
    /// The sub-agent's name; none while the page shows only its last rows.
    pub(crate) name: Option<String>,
    /// The request the page waits on; none also while it lies below the screen's last row.
    pub(crate) request: Option<PageRequest>,
    /// The key the page names for going back; none while a request waits, when that key would
    /// answer it.
    pub(crate) back_key: Option<String>,
}

/// The request a sub-agent's page waits on.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct PageRequest {
    pub(crate) tool: String,
    /// What the tool is to do, each line in one row, with whether that row reaches the screen's
    /// edge, where agy cuts it.
    pub(crate) rows: Vec<(String, bool)>,
    /// The number of the option that refuses it.
    pub(crate) deny: u8,
}

/// A page of agy's own, such as its settings or its help, which a command opened under the prompt
/// box.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct AgentPage {
    /// The key the page's hint names for closing it.
    pub(crate) back_key: String,
}

/// agy's main screen: the prompt box and what agy draws around it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Main {
    pub(crate) composer: Composer,
    /// The spinner's text while a turn runs, such as `Generating...`.
    pub(crate) activity: Option<String>,
    /// The key the footer names for cancelling the running turn.
    pub(crate) cancel_key: Option<String>,
    pub(crate) queued: Vec<Queued>,
    pub(crate) notice: Option<Notice>,
    pub(crate) subagent: Option<SubagentRequest>,
    /// The open `/` menu.
    pub(crate) menu: Option<Menu>,
    /// The mode agy works in; none where the screen does not tell it.
    pub(crate) mode: Option<Mode>,
    /// The model agy answers with, and its effort where it has one, as drawn; none where the
    /// screen does not tell it.
    pub(crate) model: Option<String>,
    /// A sub-agent works on its own, whether or not the agent itself runs a turn.
    pub(crate) background: bool,
    /// The side question agy shows above the prompt box.
    pub(crate) side: Option<Side>,
}

/// A side question `/btw` asked, which agy answers above the prompt box beside the conversation:
/// the prompt box still takes messages, and Enter or Esc on an empty one closes it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Side {
    /// The question as drawn, its rows joined, without the command.
    pub(crate) question: String,
    /// agy shows its answer; else it still works on it.
    pub(crate) answered: bool,
    /// The keys agy names for closing it, as drawn, such as `Enter/Esc`.
    pub(crate) close_keys: String,
}

/// The prompt box's `/` menu: the commands it offers, and the one Enter runs.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Menu {
    pub(crate) commands: Vec<Choice>,
    pub(crate) marked: usize,
}

impl Menu {
    /// The command Enter runs, without the description drawn after it.
    pub(crate) fn marked_command(&self) -> Option<&str> {
        self.commands
            .get(self.marked)
            .and_then(|choice| choice.label.split_whitespace().next())
    }
}

impl Main {
    /// A turn runs: the spinner turns, or the footer offers to cancel.
    pub(crate) fn busy(&self) -> bool {
        self.activity.is_some() || self.cancel_key.is_some()
    }

    /// The agent or one of its sub-agents works.
    pub(crate) fn working(&self) -> bool {
        self.busy() || self.background
    }
}

/// agy's open list of models, which takes every key until it closes.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ModelList {
    /// The prompt box above the list and what agy draws around both.
    pub(crate) main: Main,
    /// The models its window shows, each with a name of its own.
    pub(crate) models: Vec<Model>,
    /// The index in `models` of the one marked `> `.
    pub(crate) marked: usize,
    /// The list holds more than its window shows.
    pub(crate) more: bool,
    /// The window has room for the list whichever model is marked: one with efforts to choose from
    /// takes rows of its own, which push the key hints off a window too low for them.
    pub(crate) roomy: bool,
    /// What the marked model offers.
    pub(crate) efforts: Efforts,
    /// The key the list names for closing it.
    pub(crate) close_key: String,
}

/// One model of the list.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Model {
    pub(crate) label: String,
    /// What agy says of it, where the screen shows all of it.
    pub(crate) description: Option<String>,
    /// agy answers with it now.
    pub(crate) current: bool,
}

/// The thinking efforts a model of the list offers.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Efforts {
    /// No choice.
    Fixed,
    /// From the least to the most, and the index of the one the list puts it at.
    Levels { names: Vec<String>, chosen: usize },
    /// agy draws something else there, which no script reads.
    Unread,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum DialogKind {
    Command,
    FileWrite,
    Trust,
}

/// A dialog that replaces the prompt box until it is answered.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Dialog {
    pub(crate) kind: DialogKind,
    /// The command's rows, the path as drawn, or the folder's rows.
    pub(crate) subject: Vec<String>,
    pub(crate) options: Vec<Choice>,
    /// The index in `options` of the option marked `> `.
    pub(crate) marked: usize,
}

/// A question from the agent.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Question {
    pub(crate) index: u8,
    pub(crate) total: u8,
    pub(crate) text: String,
    pub(crate) options: Vec<Choice>,
    pub(crate) marked: usize,
    pub(crate) skip_key: Option<String>,
    /// What the answer field shows, when it is open.
    pub(crate) answer: Option<Answer>,
    /// The window has room for the question with its answer field open. In a window without it agy
    /// draws only part of the two, which nothing reads.
    pub(crate) roomy: bool,
    /// The side question agy shows above the question, which takes Enter and Esc.
    pub(crate) side: Option<Side>,
}

/// The rows an open answer field shows.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Answer {
    pub(crate) text: String,
    /// Every row of the field is taken, so more text may stand above them.
    pub(crate) full: bool,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Surface {
    Main(Main),
    Models(ModelList),
    /// agy's list of earlier conversations, which takes every key until it closes.
    Conversations(ConversationList),
    Dialog(Dialog),
    Question(Question),
    Page(SubagentPage),
    /// A page of agy's own, which takes every key until it closes.
    AgentPage(AgentPage),
}

/// What choosing an option does, as the conversation view words it.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum Meaning {
    Allow,
    AllowInConversation,
    AllowAlways,
    Deny,
    WriteIn,
    Trust,
    Exit,
}

/// What a recognizer knows of one option: what choosing it does, and whether that writes the
/// Agent's own settings.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct OptionMeaning {
    pub(crate) meaning: Meaning,
    #[serde(default)]
    pub(crate) settings: bool,
}

/// A recognized screen: the surface, and the rows each decision about it may be gated on.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Reading {
    pub(crate) surface: Surface,
    /// What each option of a dialog or a question does, in order, where the recognizer knows.
    meanings: Vec<Option<OptionMeaning>>,
    /// The block's rows, from its first row to its last row that is not blank.
    block: std::ops::Range<usize>,
    /// The rows of the main screen's prompt box and of its sub-agent request.
    composer: Option<std::ops::Range<usize>>,
    subagent: Option<std::ops::Range<usize>>,
    /// The rows of a sub-agent's page that name its keys.
    hint: Option<std::ops::Range<usize>>,
    /// The rows of the question of the side question above the prompt box or a question.
    side: Option<std::ops::Range<usize>>,
    /// Rows inside the block that change on their own.
    volatile: Vec<std::ops::Range<usize>>,
}

/// The part of a surface a decision rests on.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Anchor {
    /// The whole block: a dialog or a question.
    Block,
    /// The prompt box and the rows joined to it.
    Composer,
    /// The prompt box down to the footer, whose hint the decision also rests on, with every row
    /// between them.
    ComposerFooter,
    /// A sub-agent's request and the rows joined to it.
    Subagent,
    /// The rows of a sub-agent's page that name its keys.
    Hint,
    /// The question of the side question above the prompt box or a question, and the rows joined
    /// to it.
    Side,
}

impl Reading {
    /// What each option of the surface's dialog or question does, in the order drawn, where the
    /// recognizer knows; empty for every other surface.
    pub(crate) fn meanings(&self) -> &[Option<OptionMeaning>] {
        &self.meanings
    }

    /// The rows a key decided on `anchor` is gated on: the anchor's rows and every row of the
    /// block joined to them without a row that changes on its own. Rows that change on their own
    /// at the block's head or foot, such as a side question above a question and agy's usage
    /// row, are never gated.
    pub(crate) fn region(&self, anchor: Anchor) -> Option<std::ops::Range<usize>> {
        let still = |row: usize| !self.volatile.iter().any(|range| range.contains(&row));
        let mut foot = self.block.end;
        while foot > self.block.start && !still(foot - 1) {
            foot -= 1;
        }
        let core = match anchor {
            Anchor::Block => {
                let mut head = self.block.start;
                while head < foot && !still(head) {
                    head += 1;
                }
                return Some(head..foot);
            }
            Anchor::Composer | Anchor::ComposerFooter => self.composer.clone()?,
            Anchor::Subagent => self.subagent.clone()?,
            Anchor::Hint => self.hint.clone()?,
            Anchor::Side => self.side.clone()?,
        };
        let mut start = core.start;
        while start > self.block.start && still(start - 1) {
            start -= 1;
        }
        let mut end = core.end;
        while end < self.block.end && still(end) {
            end += 1;
        }
        if anchor == Anchor::ComposerFooter {
            end = end.max(foot);
        }
        Some(start..end)
    }
}

#[cfg(test)]
mod tests;
