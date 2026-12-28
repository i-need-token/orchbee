//! The conversation view's actions on an Agent's own interface: recognizers that read what the
//! Agent shows into structured surfaces, and scripts that turn a person's intent into keys typed
//! one at a time, each only while the rows it was decided on still hold. Everything here is pure;
//! `local_terminal_service::agent_interface` reads screens, carries surfaces to conversation views
//! and types the keys.
//! `../docs/agent-interface.md` owns the rules.
mod control_c;
mod drive;
mod exit;
mod recognizer;
mod screen_rows;
mod script;
mod surface;
mod told_settings;

pub(crate) use control_c::{ControlC, Pressed, Step};
pub(crate) use drive::{Capture, Terminal, Typed, drive};
use exit::Foot;
pub(crate) use exit::{Exit, ended};
use orchbee_terminal_protocol::{TerminalTextCell, TerminalTextFrame, TerminalTextStyle};
use orchbee_workbench_protocol::{AgentInterfacePage, AgentInterfaceRow, AgentInterfaceRowKind};
pub(crate) use recognizer::Recognizers;
pub(crate) use screen_rows::screen_rows;
use script::Next;
pub(crate) use script::{
    Intent, Open, Outcome, Room, SIDE_QUESTION_COMMAND, Script, StepKey, Stop, Target, past_colors,
};
use serde::Deserialize;
pub(crate) use surface::interface;
pub(crate) use told_settings::ToldSettings;

/// The stretches of a row that are drawn otherwise than plain text, by the columns they take.
pub(crate) type Runs = Vec<(std::ops::Range<usize>, TerminalTextStyle)>;

/// One screen as the Terminal Host draws it: the text of each visible row, top to bottom, how the
/// rows are drawn, where that is known, and where the cursor stands, if it is shown.
pub(crate) struct Screen<'a> {
    pub(crate) rows: &'a [String],
    pub(crate) looks: &'a [Runs],
    pub(crate) columns: u16,
    pub(crate) cursor: Option<(u16, u16)>,
}

/// The text of each visible row of `frame`, as the Host hashes it for a region gate: a blank cell
/// before the last one written is a space. None for a frame of changed rows alone.
pub(crate) fn rows(frame: &TerminalTextFrame) -> Option<Vec<String>> {
    /// A cell that a wide character takes besides its own, or leaves free at the end of a row.
    const SPACER: u8 = 2;
    let text = |cells: &[TerminalTextCell]| {
        let written = (cells.iter()).rposition(|cell| !cell.text.is_empty());
        (cells.iter().take(written.map_or(0, |last| last + 1)))
            .filter(|cell| cell.width < SPACER)
            .map(|cell| {
                if cell.text.is_empty() {
                    " "
                } else {
                    &cell.text
                }
            })
            .collect()
    };
    (frame.route.base_revision.is_none())
        .then(|| frame.rows.iter().map(|row| text(&row.cells)).collect())
}

/// How each visible row of `frame` is drawn.
pub(crate) fn looks(frame: &TerminalTextFrame) -> Vec<Runs> {
    /// The codes of a cell without a colour of its own.
    const PLAIN: [u32; 2] = [0x0100_0000, 0x0200_0000];
    let mut rows = vec![Runs::new(); usize::from(frame.geometry.rows)];
    for row in &frame.rows {
        let Some(runs) = rows.get_mut(usize::from(row.index)) else {
            continue;
        };
        for (column, cell) in row.cells.iter().enumerate() {
            let style = cell.style;
            let plain = style.flags == 0
                && style.underline == 0
                && PLAIN.contains(&style.foreground)
                && PLAIN.contains(&style.background);
            match runs.last_mut() {
                _ if plain => {}
                Some((run, last)) if run.end == column && *last == style => run.end += 1,
                _ => runs.push((column..column + 1, style)),
            }
        }
    }
    rows
}

/// One option of a dialog, a question or a menu, as drawn.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Choice {
    /// The number agy draws before the label, which types that option directly.
    pub(crate) number: Option<u8>,
    pub(crate) label: String,
    /// Whether it is checked, in a question that takes several of its options.
    pub(crate) checked: Option<bool>,
}

/// What the prompt box holds.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Composer {
    Empty,
    /// One of agy's hints, drawn where the text would be while the box is empty.
    Placeholder,
    Draft(Draft),
}

/// How the mark starts that agy draws in the place of a long paste, and of a picture.
pub(crate) const PASTED: &str = "[Pasted text #";
pub(crate) const PICTURE: &str = "[Image #";

/// The draft in the prompt box. The box grows to about half the window; a taller draft scrolls in
/// it, between a row that counts the rows above those shown and one that counts those below.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Draft {
    /// It is a command for the person's shell, which agy runs without the model: the box shows `!`
    /// before it, which is the first character of its text.
    pub(crate) shell: bool,
    pub(crate) above: usize,
    /// The rows shown, without the prompt marker and indentation.
    pub(crate) rows: Vec<String>,
    pub(crate) below: usize,
    /// The cells a row of the box holds.
    pub(crate) width: usize,
    /// The cursor stands after the last row's text.
    pub(crate) end: bool,
}

impl Composer {
    /// Whether agy may open a menu under the box that completes what it holds: a command, or a file.
    fn completes(&self) -> bool {
        let Self::Draft(draft) = self else {
            return false;
        };
        draft.shell
            || (draft.rows.first()).is_some_and(|row| row.starts_with('/'))
            || draft.rows.iter().any(|row| row.contains('@'))
    }
}

impl Draft {
    /// The draft as it was typed: none where the box shows only some of its rows, or a mark in the
    /// place of a paste or a picture.
    pub(crate) fn text(&self) -> Option<String> {
        let text = (self.above + self.below == 0).then(|| self.typed(&self.rows))?;
        let marked = [PASTED, PICTURE].iter().any(|mark| text.contains(mark));
        (!marked).then_some(text)
    }

    /// Whether the box holds nobody's text: nothing but line breaks, or the end of what the terminal
    /// answered agy about one of its modes or its size, which agy may take for typing as it starts.
    pub(crate) fn blank(&self) -> bool {
        let answered = |row: &str| {
            let row = row.trim();
            (row.strip_suffix("$y").or_else(|| row.strip_suffix('t'))).is_some_and(|numbers| {
                numbers.ends_with(|end: char| end.is_ascii_digit())
                    && (numbers.bytes()).all(|b| b.is_ascii_digit() || b"[?;".contains(&b))
            })
        };
        self.above + self.below == 0
            && (self.rows.iter().all(|row| row.trim().is_empty())
                || matches!(self.rows.as_slice(), [row] if answered(row)))
    }

    /// Whether the box shows the sign of a command for the shell and no more.
    pub(crate) fn bare(&self) -> bool {
        self.shell
            && self.above + self.below == 0
            && matches!(self.rows.as_slice(), [row] if row.is_empty())
    }

    /// What the box wrapped into `rows`, all those of the draft. A message that starts with the sign
    /// of a command for the shell, as one pasted may, has a space before it, so that it stays one.
    pub(crate) fn typed(&self, rows: &[String]) -> String {
        let text = recognizer::rejoined(rows, self.width);
        if self.shell {
            format!("{SHELL}{text}")
        } else if text.starts_with(SHELL) {
            format!(" {text}")
        } else {
            text
        }
    }
}

/// The character that makes the prompt box take a command for the person's shell, typed first.
pub(crate) const SHELL: &str = "!";

/// The command for the person's shell that `text` is; none where it is a message.
pub(crate) fn shell_command(text: &str) -> Option<&str> {
    text.strip_prefix(SHELL)
        .filter(|command| !command.trim().is_empty())
}

/// A command that a person ran in their shell through agy's prompt box, as the conversation above the
/// box shows it. agy neither tells the model of it nor records it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Shell {
    /// The command, without the box's sign.
    pub(crate) command: String,
    pub(crate) state: ShellState,
    /// What it printed, which agy shows once it has ended; empty where that is nothing.
    pub(crate) output: String,
    /// How many lines agy leaves out before those.
    pub(crate) hidden: u32,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum ShellState {
    /// It runs, and what a person sends waits until it has ended.
    Awaited,
    /// It runs beside the conversation.
    Running,
    Ended,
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

/// A message waiting in agy's queue, or one agy is sending into the running turn, each in one row.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Queued {
    /// The message's first line as far as the row holds it.
    pub(crate) text: String,
    /// The row ends in the mark agy leaves for more of the message.
    pub(crate) cut: bool,
    /// agy is sending it into the running turn.
    pub(crate) sending: bool,
}

/// How agy says, right above the block it draws around the prompt box, that its last turn ended
/// without finishing, or that none came of the last message.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Ended {
    Interrupted,
    Failed(Failure),
    /// agy could not send the message, which neither its screen nor its record shows.
    Unsent,
}

/// The error agy says ended a turn.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Failure {
    /// The error in agy's words, without the number agy gives it.
    pub(crate) text: String,
    /// The number of the step it ended at, by which agy's record of the conversation counts.
    pub(crate) step: Option<u32>,
}

/// agy waits to ask the model again, as its service failed the last time.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Retry {
    /// How many times the service has failed, of how many agy bears.
    pub(crate) attempt: u32,
    pub(crate) attempts: u32,
    /// The seconds until the next try, where the row has room for them.
    pub(crate) seconds: Option<u32>,
}

/// A sub-agent's request for approval above the prompt box.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct SubagentRequest {
    pub(crate) name: String,
    pub(crate) tool: String,
    /// The tool with what it is to do in parentheses, which are empty where agy does not show that.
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
    /// The page takes keys for the request's options, which may lie below its last row.
    pub(crate) asks: bool,
    /// The key the page names for going back, which first only puts the request's options away
    /// while they are up. Neither answers it.
    pub(crate) back_key: Option<String>,
}

/// The request a sub-agent's page waits on.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct PageRequest {
    pub(crate) tool: String,
    /// What the tool is to do, each line in one row, with whether that row reaches the screen's
    /// edge, where agy cuts it.
    pub(crate) rows: Vec<(String, bool)>,
    pub(crate) offers: Offers,
}

/// How a request on a sub-agent's page is answered.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Offers {
    /// By a digit: the number of the option that refuses it.
    Options { deny: u8 },
    /// Its options are put away, and this key brings them back.
    Key(String),
}

/// A page of agy's own, such as its settings or its list of earlier conversations, which a command
/// opened.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct AgentPage {
    /// What it shows.
    pub(crate) view: AgentInterfacePage,
    /// The row of the screen each row of `view` stands in.
    pub(crate) lines: Vec<usize>,
    /// The field of its form the page's mark stands on, by its index there, and the row of the
    /// screen that shows its label.
    pub(crate) form_mark: Option<(usize, usize)>,
    /// The mark moves among what an open choice offers alone until that one closes.
    pub(crate) confined: bool,
    /// The key that leaves it, Esc where its hints name none; none on a page that asks something,
    /// where every key answers.
    pub(crate) back_key: Option<String>,
    /// The key that goes on to its next tab.
    pub(crate) turns: Turns,
    /// The keys that show the rows before and after those it shows.
    pub(crate) paging: Paging,
    /// It asks for the running turn, in the place of the prompt box: Esc declines it.
    pub(crate) asks: bool,
    /// Its search looks only once Enter is pressed.
    pub(crate) submits: bool,
    /// Whether the focus stands on the button that submits what was decided on it, and not on the
    /// one that forgets it; none where it shows no such buttons.
    pub(crate) submit_focused: Option<bool>,
}

/// Whether `rows`, which no recognizer reads whole, show a part of a sub-agent's request, which agy
/// frames above its prompt box: its heading or the row of its keys.
fn requests_in_part(rows: &[String]) -> bool {
    let framed: Vec<&str> = (rows.iter())
        .filter_map(|row| row.strip_prefix(" ┃ "))
        .map(str::trim)
        .collect();
    // A narrow window wraps the heading.
    let framed = framed.join(" ");
    framed.contains(" needs approval for") || framed.contains(" approve · ")
}

/// Whether the mark of a page can stand on its row `row`.
pub(crate) fn takes_mark(row: &AgentInterfaceRow) -> bool {
    matches!(
        row.kind,
        AgentInterfaceRowKind::Choice | AgentInterfaceRowKind::Button
    )
}

impl AgentPage {
    /// The index in `view.rows` of the row the page's mark stands on.
    pub(crate) fn marked(&self) -> Option<usize> {
        self.view.rows.iter().position(|row| row.marked)
    }

    /// The row of the screen the page's mark stands in.
    fn marked_line(&self) -> Option<usize> {
        let field = self.form_mark.map(|(_, line)| line);
        field.or_else(|| self.lines.get(self.marked()?).copied())
    }

    /// Whether the page takes no key: it only says what agy is busy with, and goes on by itself.
    pub(crate) fn takes_none(&self) -> bool {
        let view = &self.view;
        self.back_key.is_none()
            && view.ask.is_none()
            && view.field.is_none()
            && view.form.is_empty()
            && view.actions.is_empty()
            && !view.rows.iter().any(takes_mark)
    }

    /// The rows its mark can stand on, each with its words, whether the mark is there and whether
    /// it is checked.
    fn stops(&self) -> Vec<(&str, bool, Option<bool>)> {
        (self.view.rows.iter())
            .filter(|row| takes_mark(row))
            .map(|row| (row.text.as_str(), row.marked, row.checked))
            .collect()
    }

    /// Whether the mark of `other` stands where this page's does, among the same rows.
    pub(crate) fn marks_alike(&self, other: &Self) -> bool {
        self.form_mark.map(|(at, _)| at) == other.form_mark.map(|(at, _)| at)
            && self.view.window == other.view.window
            && self.stops() == other.stops()
    }

    /// Whether `other` is this page as far as a key could have changed it: what it only shows, such
    /// as the output of a task, may go on by itself.
    pub(crate) fn stands(&self, other: &Self) -> bool {
        let (mine, its) = (&self.view, &other.view);
        (
            &mine.title,
            &mine.note,
            &mine.tabs,
            &mine.field,
            &mine.form,
            &mine.actions,
            &mine.ask,
            self.form_mark.map(|(at, _)| at),
            self.submit_focused,
        ) == (
            &its.title,
            &its.note,
            &its.tabs,
            &its.field,
            &its.form,
            &its.actions,
            &its.ask,
            other.form_mark.map(|(at, _)| at),
            other.submit_focused,
        ) && self.stops() == other.stops()
    }
}

/// The keys that show the rows of a page before and after those it shows.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Paging {
    /// The left and right arrow keys.
    Arrows,
    /// Page Up and Page Down.
    Keys,
    /// Only as the up and down arrow keys go on past them.
    Rows,
}

/// The keys that go from one tab of a page to the next.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Turns {
    /// Tab, round and round.
    Tab,
    /// The left and right arrow keys.
    Arrows,
}

/// What agy printed for a command of its own that opens no page.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Said {
    /// The command as it was typed, with its slash and arguments, as far as one row shows it.
    pub(crate) command: String,
    pub(crate) text: String,
}

/// agy's Agent View: the list of the person's conversations, beside or over the open one. Keys go to
/// one of the two, or to a question about one of the list.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct AgentView {
    /// What the list says of its keys, which changes with where they go.
    pub(crate) keys: String,
    /// The list stands alone, without the open conversation.
    pub(crate) alone: bool,
    /// The open conversation, read as agy shows it there; none where it does not, or where no
    /// recognizer reads it.
    pub(crate) open: Option<Box<Reading>>,
}

/// agy's main screen: the prompt box and what agy draws around it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Main {
    pub(crate) composer: Composer,
    /// agy says in the prompt box that it knows no command such as the draft, which it keeps.
    pub(crate) refused: bool,
    /// The spinner's text while a turn runs, such as `Generating...`.
    pub(crate) activity: Option<String>,
    /// The next try at the model, which the spinner's text counts down to.
    pub(crate) retry: Option<Retry>,
    /// The key that cancels the running turn, as the footer names it, or as agy sets it where the
    /// person's own status line stands in the footer's place.
    pub(crate) cancel_key: Option<String>,
    pub(crate) queued: Vec<Queued>,
    /// The key agy names for sending the waiting messages into the running turn at once, which it
    /// does not while a command for the person's shell waits among them.
    pub(crate) send_key: Option<String>,
    /// How the last turn ended, while none runs; none where agy says nothing of it there.
    pub(crate) ended: Option<Ended>,
    pub(crate) subagent: Option<SubagentRequest>,
    /// The open `/` menu.
    pub(crate) menu: Option<Menu>,
    /// A menu that completes the draft is open, the `/` one or another: it takes Enter and Esc.
    pub(crate) completing: bool,
    /// How many files the agent wrote for the person to review and has no answer about.
    pub(crate) artifacts: usize,
    /// The last thing above the prompt box, where agy printed it for a command.
    pub(crate) said: Option<Said>,
    /// The last thing above it is that another agy had the conversation open already.
    pub(crate) elsewhere: bool,
    /// The commands in sight that a person ran in their shell, the last one last.
    pub(crate) shells: Vec<Shell>,
    /// The mode agy works in; none where the screen does not tell it.
    pub(crate) mode: Option<Mode>,
    /// The model agy answers with, and its effort where it has one, as drawn; none where the
    /// screen does not tell it.
    pub(crate) model: Option<String>,
    /// A sub-agent works on its own, whether or not the agent itself runs a turn.
    pub(crate) background: bool,
    /// What the footer counts of the work beside the conversation; none where it does not tell.
    pub(crate) at_work: Option<AtWork>,
    /// The side question agy shows above the prompt box.
    pub(crate) side: Option<Side>,
    /// agy says that Esc, pressed once more, opens the person's messages to go back to.
    pub(crate) armed: bool,
    /// The mode agy's Vim editing is in; none in Normal mode, which no screen tells from a box that
    /// takes text as usual.
    pub(crate) editing: Option<Editing>,
    /// agy's own footer shows, which names the mode and Vim's: a person's own status line may have
    /// its place.
    pub(crate) footed: bool,
}

/// How many sub-agents work on their own, or wait for the person, and how many tasks go on in the
/// background: commands and repeating schedules.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct AtWork {
    pub(crate) subagents: u16,
    pub(crate) tasks: u16,
}

/// A mode of agy's Vim editing in which some of its keys do nothing, or something else.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Editing {
    /// It takes text.
    Insert,
    /// It selects some of the draft.
    Visual,
}

/// agy's transcript mode, which shows the whole conversation above the empty prompt box and takes
/// every key until it closes. A key that is none of its own closes it and goes to the box.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Transcript {
    /// The prompt box and what agy draws around it.
    pub(crate) main: Main,
    /// The rows above the prompt box, and then the one that names the keys, which in a wide window
    /// also tells which lines of the conversation those are.
    pub(crate) shown: Vec<String>,
    /// The person's message its keys act on; none until one of them marks it.
    pub(crate) marked: Option<MarkedMessage>,
}

/// A message of the person's that agy's transcript mode marks.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct MarkedMessage {
    /// The row of the screen it starts in.
    pub(crate) row: usize,
    /// The rows it shows in, joined, without the mark before the first.
    pub(crate) text: String,
    /// It reaches the last row above the prompt box, so more of it may stand below.
    pub(crate) cut: bool,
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
    /// A turn runs: the spinner turns, the footer offers to cancel, or messages wait for its end.
    pub(crate) fn busy(&self) -> bool {
        self.activity.is_some() || self.cancel_key.is_some() || !self.queued.is_empty()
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

#[derive(Clone, Copy, Debug, Eq, PartialEq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum DialogKind {
    Command,
    FileWrite,
    FileEdit,
    FileAccess,
    /// A tool of an MCP server's.
    Tool,
    Trust,
    /// Any other permission, which only the dialog's own words tell.
    Other,
}

/// A dialog that replaces the prompt box until it is answered.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Dialog {
    pub(crate) kind: DialogKind,
    /// The dialog's title and the question it asks, as drawn.
    pub(crate) title: String,
    pub(crate) question: String,
    /// What the dialog is about: the command's rows, the path as drawn, the tool's name, or the
    /// folder's rows.
    pub(crate) subject: Vec<String>,
    /// What the dialog shows of it, such as the lines a file edit changes.
    pub(crate) detail: Vec<String>,
    /// Why agy asks, in its own words or those of a hook of the person's, where it says so.
    pub(crate) reason: Option<String>,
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
    /// The question takes several of its options, each checked or not.
    pub(crate) multiple: bool,
    pub(crate) options: Vec<Choice>,
    pub(crate) marked: usize,
    /// The key agy names for skipping the question. With the answer field open the same key closes
    /// that instead.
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
    Dialog(Dialog),
    Question(Question),
    Page(SubagentPage),
    /// A page of agy's own, which takes every key until it closes.
    AgentPage(Box<AgentPage>),
    /// The main screen with a survey of agy's in the prompt box's place, where a digit rates agy.
    Survey(Main),
    Transcript(Box<Transcript>),
    /// The open conversation with the list of the person's conversations.
    AgentView(AgentView),
}

/// What choosing an option does, as the conversation view words it.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum Meaning {
    Allow,
    AllowInConversation,
    AllowAlways,
    Deny,
    DenyInConversation,
    DenyAlways,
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
    /// The rows of a page, of the prompt box's menu or of the transcript mode that name its keys.
    hint: Option<std::ops::Range<usize>>,
    /// The rows of the question of the side question above the prompt box or a question.
    side: Option<std::ops::Range<usize>>,
    foot: Foot,
    /// Rows inside the block that change on their own.
    volatile: Vec<std::ops::Range<usize>>,
    pub(crate) status_line: StatusLine,
}

/// Where the person's own status line stands on the screen: its rows, from the first one that is not
/// blank to the last one, none where there is none, and the column they start in, which another than
/// the first one is only beside the list of agy's Agent View.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct StatusLine {
    pub(crate) rows: std::ops::Range<usize>,
    pub(crate) left: usize,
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
    /// The rows of a page, of the prompt box's menu or of the transcript mode that name its keys,
    /// and the rows joined to them.
    Hint,
    /// The question of the side question above the prompt box or a question, and the rows joined
    /// to it.
    Side,
    /// The marked row of a page of agy's own, or the marked message of its transcript mode, down to
    /// the key hints.
    Mark,
    /// Every row, of a screen no recognizer reads.
    Screen,
}

impl Reading {
    /// What each option of the surface's dialog or question does, in the order drawn, where the
    /// recognizer knows; empty for every other surface.
    pub(crate) fn meanings(&self) -> &[Option<OptionMeaning>] {
        &self.meanings
    }

    /// Whether agy's footer tells what a Ctrl+C does there, and so changes with it.
    pub(crate) const fn foot_tells(&self) -> bool {
        self.foot.tells
    }

    /// The rows a key decided on `anchor` is gated on: the anchor's rows and every row of the
    /// block joined to them without a row that changes on its own. Rows that change on their own
    /// at the block's head or foot, such as a side question above a question, are never gated, and
    /// the block holds no row of the person's own status line.
    pub(crate) fn region(&self, anchor: Anchor) -> Option<std::ops::Range<usize>> {
        // Any row of a page of agy's own may go on by itself, so a key there rests on its hints, or
        // on its title where a low window leaves them out.
        if let (Surface::AgentPage(page), Anchor::Hint | Anchor::Mark) = (&self.surface, anchor) {
            let hint = self.hint.clone()?;
            return Some(match page.marked_line() {
                Some(marked) if anchor == Anchor::Mark => {
                    marked.min(hint.start)..hint.end.max(marked + 1)
                }
                _ => hint,
            });
        }
        if let (Surface::Transcript(transcript), Anchor::Mark) = (&self.surface, anchor) {
            return Some(transcript.marked.as_ref()?.row..self.hint.clone()?.end);
        }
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
            Anchor::Mark | Anchor::Screen => return None,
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
