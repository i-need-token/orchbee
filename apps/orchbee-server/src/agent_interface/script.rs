//! Scripts: one person's intent as keys typed one at a time. Each step names the surface it must
//! find, the key it types there and the effect that must follow before the next step; a step
//! whose surface is not exactly the one the intent was decided on types nothing. The last key,
//! such as Enter after a paste or the digit of an option, settles the intent and is never typed
//! twice.
mod walk;

use std::borrow::Cow;

use orchbee_capability_node_protocol::SendRegionKey;

use super::{
    Anchor, Answer, Composer, DialogKind, Draft, Main, Mode, PageRequest, Side, SubagentRequest,
    Surface,
};
use walk::Walk;

/// What a person asked for, with what they saw when they decided.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Intent {
    /// Sends `text` as typing it and pressing Enter would: idle, it starts a turn; while a turn
    /// runs, agy queues it or sends it at once, as the person's own setting says.
    Send { text: String },
    /// Sends the waiting message `text` into the running turn at once.
    SendNow { text: String },
    /// Cancels the running turn.
    Stop,
    /// Answers the question `question` with option `number`, whose label is `label`.
    Answer {
        question: String,
        number: u8,
        label: String,
    },
    /// Answers the question `question` in one's own words, through its last option.
    WriteIn { question: String, text: String },
    /// Skips the question `question`.
    Skip { question: String },
    /// Chooses option `number`, labelled `label`, in the dialog about `subject`.
    Choose {
        kind: DialogKind,
        subject: Vec<String>,
        number: u8,
        label: String,
    },
    /// Approves the request of sub-agent `name` to make the call `call`.
    Approve { name: String, call: String },
    /// Refuses the request of sub-agent `name` to make the call `call`, on the sub-agent's own
    /// page.
    Deny { name: String, call: String },
    /// Compacts the idle conversation through agy's own command.
    Compact,
    /// Puts agy in `mode` with the key that goes on to its next mode, pressed until `mode` shows.
    Mode { mode: Mode },
    /// Opens agy's list of models through agy's own command.
    OpenModels,
    /// Chooses the model `label` in the open list, at `effort` or at the one the list puts it at.
    ChooseModel {
        label: String,
        effort: Option<String>,
    },
    /// Closes the open list of models without choosing.
    CloseModels,
    /// Leaves the conversation and starts a new one through agy's own command.
    NewConversation,
    /// Goes on with the conversation `conversation` through agy's own command.
    Resume { conversation: String },
    /// Opens agy's list of earlier conversations through agy's own command.
    OpenConversations,
    /// Runs `line`, a `/` command with its arguments after a space, through agy's own `/`.
    Command { line: String },
    /// Asks the side question `question` through agy's own [`SIDE_QUESTION_COMMAND`], which agy
    /// answers at once beside the conversation, while a turn runs too.
    SideQuestion { question: String },
    /// Puts `text` in the empty prompt box and sends nothing.
    Draft { text: String },
    /// Answers the prompt that asks whether to trust the folder `subject` names with the option
    /// labelled `label`, moving to it with the arrow keys: the prompt has no numbers.
    Trust { subject: Vec<String>, label: String },
    /// Clears the draft `text`, as the prompt box draws it with its rows joined by line breaks,
    /// and nothing else: the key that deletes back to a line's start, pressed until the box is
    /// empty.
    ClearInput { text: String },
    /// Leaves the page agy shows in the prompt box's place, a sub-agent's, one of agy's own or its
    /// list of earlier conversations, with the key the page names for going back.
    ClosePage,
    /// Closes the side question agy shows above the prompt box, with the key it names for that,
    /// which is Esc: one agy still answers is cancelled.
    CloseSideQuestion,
}

/// Which conversation agy has open, as the files of its run tell. No screen shows it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Open {
    /// None: agy opens the first one with its first message.
    Nothing,
    Conversation(String),
    /// The files do not tell, or name several while agy goes from one to another.
    Untold,
}

impl Intent {
    /// agy's own command that carries the intent out.
    fn command(&self) -> Option<Cow<'static, str>> {
        Some(match self {
            Self::Compact => "/compact".into(),
            Self::OpenModels => "/model".into(),
            Self::NewConversation => "/clear".into(),
            Self::Resume { conversation } => format!("/resume {conversation}").into(),
            Self::OpenConversations => "/resume".into(),
            Self::Command { line } => Cow::Owned(line.clone()),
            Self::SideQuestion { question } => {
                format!("/{SIDE_QUESTION_COMMAND} {question}").into()
            }
            _ => return None,
        })
    }

    /// Whether the intent moves agy to another conversation.
    const fn moves(&self) -> bool {
        matches!(self, Self::NewConversation | Self::Resume { .. })
    }

    /// Whether the conversation is left by the intent, or by the person in the list it opens.
    const fn leaves(&self) -> bool {
        self.moves() || matches!(self, Self::OpenConversations)
    }
}

/// A key of the fixed table, or a paste.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum StepKey {
    Key(SendRegionKey),
    Paste(String),
}

/// Why a script stopped short of its effect.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Stop {
    /// No recognizer reads the screen whole: the terminal itself takes over.
    UnknownScreen,
    /// The screen is read, but it is not the one the intent was decided on.
    StateChanged,
    /// The prompt box holds a draft the step would have to change.
    DraftPresent,
    /// The intent needs what this version does not do, such as a key outside the fixed table: the
    /// terminal itself takes over.
    Unsupported,
    /// A person typed or moved the pointer into the terminal.
    PersonTyped,
    /// The terminal or the process the intent was decided on is gone.
    AgentGone,
    /// The key did not reach the terminal.
    NotDelivered,
    /// The expected effect did not follow in time.
    NoEffect,
    /// Another script runs in this terminal.
    Busy,
    /// The agent or a sub-agent works: the intent has to wait until it is done.
    TurnRunning,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Outcome {
    /// Every step's effect was seen.
    Confirmed { steps: usize },
    /// The settling key was not typed: step `step`, counted from one, stopped for `reason`
    /// after `typed` keys, which is `step` when that step's own key went in and the screen
    /// then left the script's path.
    Refused {
        step: usize,
        typed: usize,
        reason: Stop,
    },
    /// The settling key, step `step`, may have been typed and its effect was not seen.
    Unknown { step: usize, reason: Stop },
}

impl Outcome {
    /// The outcome when someone else's input reached the terminal while the script ran: a stop
    /// that a changed screen explains is theirs. A screen no recognizer reads still hands the
    /// terminal over.
    pub(crate) fn after_input(self) -> Self {
        let theirs = |reason| match reason {
            Stop::StateChanged | Stop::DraftPresent | Stop::NoEffect => Stop::PersonTyped,
            reason => reason,
        };
        match self {
            Self::Refused {
                step,
                typed,
                reason,
            } => Self::Refused {
                step,
                typed,
                reason: theirs(reason),
            },
            Self::Unknown { step, reason } => Self::Unknown {
                step,
                reason: theirs(reason),
            },
            confirmed @ Self::Confirmed { .. } => confirmed,
        }
    }
}

/// What to do next.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Next {
    /// Type `key`, gated on the rows of `anchor` in the screen just read.
    Press {
        key: StepKey,
        anchor: Anchor,
    },
    /// The effect of the key typed last is not there yet: read again.
    Wait,
    Done(Outcome),
}

enum Ready {
    Go(StepKey, Anchor),
    Refuse(Stop),
}

enum Effect {
    Met,
    Pending,
    Broken,
}

/// Whether the request `asked` is sub-agent `name`'s to make the call `call`, whose spacing may
/// read otherwise at another width.
fn requests(asked: &SubagentRequest, name: &str, call: &str) -> bool {
    asked.name == name && compact(&asked.call) == compact(call)
}

/// Whether a sub-agent's page asks to make the call `call`, which agy words above the prompt box
/// as the tool with what it is to do in parentheses. The page draws a file's path after a label
/// and with the system's own separators, and cuts a line at the screen's edge.
fn asks(request: &PageRequest, call: &str) -> bool {
    let Some((tool, what)) = call.strip_suffix(')').and_then(|call| call.split_once('(')) else {
        return false;
    };
    if request.tool != tool {
        return false;
    }
    let plain = |text: &str| compact(text).replace('\\', "/");
    let lines: Vec<String> = what.split('\n').map(plain).collect();
    let drawn: Vec<(String, bool)> = request
        .rows
        .iter()
        .map(|(row, cut)| {
            let path = row.split_once(": ").filter(|_| tool != SHELL);
            (plain(path.map_or(row, |(_, path)| path)), *cut)
        })
        .collect();
    if drawn.iter().any(|(_, cut)| *cut) {
        lines.len() == drawn.len()
            && lines
                .iter()
                .zip(&drawn)
                .all(|(line, (row, cut))| line == row || (*cut && line.starts_with(row)))
    } else {
        drawn
            .iter()
            .map(|(row, _)| row.as_str())
            .collect::<String>()
            == lines.concat()
    }
}

/// One intent's progress.
pub(crate) struct Script {
    intent: Intent,
    /// The step to take next, counted from zero.
    step: usize,
    /// Whether the current step's key may have been typed.
    typed: bool,
    /// The mode agy showed as each key of a mode switch was decided; none where it told none.
    modes: Vec<Option<Mode>>,
    /// The way to the model to choose in agy's list.
    walk: Walk,
    /// The conversation agy had open as the intent began, and the one it has open now.
    began_in: Open,
    open: Open,
    /// The option a trust answer's last arrow key moves the mark to; none once Enter was pressed.
    aim: Option<usize>,
    /// The keys typed before the intent's own: the one that leaves agy's list of earlier
    /// conversations before a resume, and the one that closes a side question before a stop, a
    /// skip or an answer in one's own words, which would take their Esc or Enter.
    lead: usize,
    /// The rows of the draft being cleared that the next key must find, the cursor after them.
    left: Vec<String>,
    /// The draft the script stopped for, where one stood in the way.
    draft: Option<Draft>,
}

/// Text without its spacing: agy wraps and indents what it shows.
fn compact(text: &str) -> String {
    text.chars().filter(|c| !c.is_whitespace()).collect()
}

/// How much of a text the prompt box holds.
enum Held {
    Nothing,
    Whole,
    /// As much of it as agy has drawn so far.
    Part,
    Other,
}

/// Whether a row of the prompt box stands for the pasted `text`. agy folds a paste of many lines, or
/// with a long one, into a mark that gives its size, counted without the line breaks at its end.
fn folds(row: &str, text: &str) -> bool {
    let text = text.trim_end_matches('\n');
    row.strip_prefix("[Pasted text #")
        .and_then(|mark| mark.strip_suffix(']'))
        .and_then(|mark| mark.split_once(' '))
        .is_some_and(|(_, size)| {
            size == format!("+{} lines", text.split('\n').count())
                || size == format!("{} chars", text.chars().count())
        })
}

/// How much of `text` the prompt box of `main` holds. A box that scrolled shows only the text's
/// last rows, and holds all of it once there are as many rows as the text takes.
fn held(main: &Main, text: &str) -> Held {
    let Composer::Draft(draft) = &main.composer else {
        return Held::Nothing;
    };
    if matches!(draft.rows.as_slice(), [row] if folds(row, text)) {
        return Held::Whole;
    }
    let (whole, shown) = (compact(text), compact(&draft.rows.join("\n")));
    let (all, part) = if draft.above == 0 {
        (whole == shown, whole.starts_with(&shown))
    } else {
        let rows = draft.above + draft.rows.len();
        (
            whole.ends_with(&shown) && rows >= least_rows(text, draft.width),
            whole.contains(&shown),
        )
    };
    if all {
        Held::Whole
    } else if part {
        Held::Part
    } else {
        Held::Other
    }
}

/// How much of `text` a question's answer field holds. A field with every row taken may have
/// scrolled, and then shows the end of what it holds.
fn answered(answer: &Answer, text: &str) -> Held {
    let (whole, shown) = (compact(text), compact(&answer.text));
    if shown.is_empty() {
        Held::Nothing
    } else if whole == shown || (answer.full && whole.ends_with(&shown)) {
        Held::Whole
    } else if whole.starts_with(&shown) || (answer.full && whole.contains(&shown)) {
        Held::Part
    } else {
        Held::Other
    }
}

/// The fewest rows `text` can take where a row holds `width` cells, from the characters sure to
/// take a cell each: a line break can take the place of a space, and others may join into one.
fn least_rows(text: &str, width: usize) -> usize {
    let sure = |c: &char| {
        c.is_ascii_graphic() || matches!(c, '\u{3041}'..='\u{9fff}' | '\u{ac00}'..='\u{d7a3}')
    };
    text.trim()
        .split('\n')
        .map(|line| line.chars().filter(sure).count())
        .map(|cells| cells.div_ceil(width.max(1)).max(1))
        .sum()
}

/// A key as agy names it in a hint, as a key of the fixed table.
fn hinted(name: &str) -> Option<SendRegionKey> {
    Some(match name {
        "esc" => SendRegionKey::Escape,
        "enter" => SendRegionKey::Enter,
        "tab" => SendRegionKey::Tab,
        "shift+tab" => SendRegionKey::ShiftTab,
        "space" => SendRegionKey::Space,
        "alt+m" => SendRegionKey::AltM,
        "alt+j" => SendRegionKey::AltJ,
        "ctrl+k" => SendRegionKey::ControlK,
        "ctrl+r" => SendRegionKey::ControlR,
        _ => return None,
    })
}

fn digit(number: u8) -> Ready {
    SendRegionKey::digit(number).map_or(Ready::Refuse(Stop::Unsupported), |key| {
        Ready::Go(StepKey::Key(key), Anchor::Block)
    })
}

fn hint(name: Option<&str>, anchor: Anchor) -> Ready {
    match name.and_then(hinted) {
        Some(key) => Ready::Go(StepKey::Key(key), anchor),
        None => Ready::Refuse(Stop::Unsupported),
    }
}

/// The question form's last option, which opens a field for one's own words.
const WRITE_IN: &str = "Write-in...";

/// agy's command, without its slash, that asks a side question.
pub(crate) const SIDE_QUESTION_COMMAND: &str = "btw";

/// The most keys a draft is cleared with: one empties a line, and one more joins an emptied line
/// to the one above, so a box of up to 32 rows.
const CLEAR_KEYS: usize = 64;

/// The keys that clear `rows` at most: two a row, but one for the first, and one fewer where the
/// last row is already empty.
fn clearing(rows: &[String]) -> usize {
    let empty = rows.last().is_some_and(String::is_empty);
    (2 * rows.len()).saturating_sub(1 + usize::from(empty))
}

/// Whether the draft rows `after` are what the key that deletes back to a line's start leaves of
/// `before`, the cursor at its end: the last line emptied, or an emptied last line joined to the
/// one above. A line agy wraps over several rows goes with all of them.
fn shortened(after: &[String], before: &[String]) -> bool {
    match before.split_last() {
        Some((last, above)) if last.is_empty() => after == above,
        Some(_) => after.split_last().is_some_and(|(last, kept)| {
            last.is_empty() && kept.len() < before.len() && before.starts_with(kept)
        }),
        None => false,
    }
}

/// The key a page names for going back, which is Esc: on any other key the terminal takes over.
fn back(name: Option<&str>, anchor: Anchor) -> Ready {
    match name.and_then(hinted) {
        Some(SendRegionKey::Escape) => Ready::Go(StepKey::Key(SendRegionKey::Escape), anchor),
        _ => Ready::Refuse(Stop::Unsupported),
    }
}

/// The key that closes the side question `side`, which is Esc among the keys agy names for that,
/// such as `Enter/Esc`: Enter would send a draft. A sub-agent's request beside it, `subagent`,
/// could take the key, and on any other key the terminal takes over.
fn close_side(side: Option<&Side>, subagent: bool) -> Ready {
    let Some(side) = side else {
        return Ready::Refuse(Stop::StateChanged);
    };
    let esc = side
        .close_keys
        .split('/')
        .any(|name| hinted(&name.to_ascii_lowercase()) == Some(SendRegionKey::Escape));
    if subagent {
        Ready::Refuse(Stop::TurnRunning)
    } else if esc {
        Ready::Go(StepKey::Key(SendRegionKey::Escape), Anchor::Side)
    } else {
        Ready::Refuse(Stop::Unsupported)
    }
}

/// The key that closes the side question above the prompt box `main`.
fn close_main_side(main: &Main) -> Ready {
    close_side(main.side.as_ref(), main.subagent.is_some())
}

/// agy's name for its shell tool, whose calls are commands.
const SHELL: &str = "Bash";

/// agy's modes in the order its mode key goes round them. agy leaves out `Auto` where it has no
/// sandbox, which no screen tells.
const MODES: [Mode; 4] = [Mode::Default, Mode::AcceptEdits, Mode::Auto, Mode::Plan];

/// How much agy does in `mode` without asking, from least to most.
const fn freedom(mode: Mode) -> u8 {
    match mode {
        Mode::Plan => 0,
        Mode::Default => 1,
        Mode::AcceptEdits => 2,
        Mode::Auto => 3,
    }
}

/// Whether the mode key, pressed in the mode `from` until `to` shows, passes a mode in which agy
/// does more without asking than in both of them; with `from` unknown, whether it may.
fn passes_a_freer(from: Option<Mode>, to: Mode) -> bool {
    MODES
        .into_iter()
        .enumerate()
        .filter(|(_, mode)| from.is_none_or(|from| from == *mode))
        .any(|(at, from)| {
            let allowed = freedom(from).max(freedom(to));
            MODES
                .into_iter()
                .cycle()
                .skip(at + 1)
                .take_while(|passed| *passed != to)
                .any(|passed| freedom(passed) > allowed)
        })
}

impl Script {
    pub(crate) fn new(intent: Intent) -> Self {
        let left = match &intent {
            Intent::ClearInput { text } => text.split('\n').map(str::to_owned).collect(),
            _ => Vec::new(),
        };
        Self {
            intent,
            step: 0,
            typed: false,
            modes: Vec::new(),
            walk: Walk::default(),
            began_in: Open::Untold,
            open: Open::Untold,
            aim: None,
            lead: 0,
            left,
            draft: None,
        }
    }

    /// The draft the prompt box held where the script stopped because of it.
    pub(crate) const fn draft(&self) -> Option<&Draft> {
        self.draft.as_ref()
    }

    /// Whether the script has to know which conversation agy has open.
    pub(crate) const fn moves(&self) -> bool {
        self.intent.moves()
    }

    /// agy has `open` open now.
    pub(crate) fn opened(&mut self, open: Open) {
        if self.step == 0 && !self.typed {
            self.began_in = open.clone();
        }
        self.open = open;
    }

    /// Whether agy has gone on to the conversation the intent asks for.
    fn moved(&self) -> bool {
        match (&self.open, &self.intent) {
            (Open::Conversation(open), Intent::Resume { conversation }) => open == conversation,
            (Open::Conversation(_), _) => self.open != self.began_in,
            _ => false,
        }
    }

    /// The keys the intent takes when every step goes as planned, as far as the script has come.
    pub(crate) fn steps(&self) -> usize {
        match self.intent {
            // The second key refuses; a third leaves the page where it names the key for that.
            Intent::Deny { .. } => (self.step + usize::from(self.typed)).max(2),
            // Each key shows the mode after the last one, so how many it takes shows only then.
            // An answer to the trust prompt moves the mark one option a key before Enter, and
            // each key that clears a draft shows what is left of it.
            Intent::Mode { .. } | Intent::Trust { .. } | Intent::ClearInput { .. } => {
                (self.step + usize::from(self.typed)).max(1)
            }
            Intent::ChooseModel { .. } => self.walk.keys(),
            // A resume from agy's list of earlier conversations leaves it first.
            Intent::Resume { .. } => 2 + self.lead,
            Intent::Send { .. }
            | Intent::Compact
            | Intent::OpenModels
            | Intent::NewConversation
            | Intent::OpenConversations
            | Intent::Command { .. }
            | Intent::SideQuestion { .. } => 2,
            Intent::WriteIn { .. } => 3 + self.lead,
            Intent::Draft { .. } => 1,
            // A stop and a skip close a side question first.
            Intent::Stop | Intent::Skip { .. } => 1 + self.lead,
            Intent::SendNow { .. }
            | Intent::Answer { .. }
            | Intent::Choose { .. }
            | Intent::Approve { .. }
            | Intent::CloseModels
            | Intent::ClosePage
            | Intent::CloseSideQuestion => 1,
        }
    }

    /// Decides from a fresh reading of the screen, `None` when no recognizer reads it whole.
    pub(crate) fn next(&mut self, surface: Option<&Surface>) -> Next {
        if self.typed {
            // A screen caught while agy redraws can read as nothing; the deadline ends a wait.
            let effect = surface.map_or(Effect::Pending, |surface| self.effect(surface));
            return match effect {
                Effect::Pending => Next::Wait,
                Effect::Broken => Next::Done(self.stopped(Stop::StateChanged)),
                Effect::Met => {
                    self.typed = false;
                    self.step += 1;
                    if let (Intent::ClearInput { .. }, Some(Surface::Main(main))) =
                        (&self.intent, surface)
                        && let Composer::Draft(draft) = &main.composer
                    {
                        self.left.clone_from(&draft.rows);
                    }
                    if self.finished(surface) {
                        Next::Done(Outcome::Confirmed { steps: self.step })
                    } else {
                        self.next(surface)
                    }
                }
            };
        }
        let Some(surface) = surface else {
            return Next::Done(self.stopped(Stop::UnknownScreen));
        };
        let ready = match (&self.intent, surface) {
            (Intent::ChooseModel { label, effort }, Surface::Models(list)) => {
                let key = self.walk.key(self.step, label, effort.as_deref(), list);
                key.map_or_else(Ready::Refuse, |key| {
                    Ready::Go(StepKey::Key(key), Anchor::Composer)
                })
            }
            _ => self.ready(surface),
        };
        match ready {
            Ready::Go(key, anchor) => {
                if let (Intent::Mode { .. }, Surface::Main(main)) = (&self.intent, surface) {
                    self.modes.truncate(self.step);
                    self.modes.push(main.mode);
                }
                if let (Intent::Trust { .. }, Surface::Dialog(dialog)) = (&self.intent, surface) {
                    self.aim = match key {
                        StepKey::Key(SendRegionKey::Up) => dialog.marked.checked_sub(1),
                        StepKey::Key(SendRegionKey::Down) => Some(dialog.marked + 1),
                        _ => None,
                    };
                }
                if matches!(self.intent, Intent::Resume { .. }) && self.step == 0 {
                    self.lead = usize::from(matches!(surface, Surface::Conversations(_)));
                }
                if self.step == 0
                    && matches!(
                        self.intent,
                        Intent::Stop | Intent::Skip { .. } | Intent::WriteIn { .. }
                    )
                {
                    self.lead = usize::from(match surface {
                        Surface::Main(main) => main.side.is_some(),
                        Surface::Question(asked) => asked.side.is_some(),
                        _ => false,
                    });
                }
                Next::Press { key, anchor }
            }
            Ready::Refuse(reason) => {
                if reason == Stop::DraftPresent
                    && let Surface::Main(Main {
                        composer: Composer::Draft(draft),
                        ..
                    }) = surface
                {
                    self.draft = Some(draft.clone());
                }
                Next::Done(self.stopped(reason))
            }
        }
    }

    /// Whether nothing is left to type once the step before `self.step` had its effect on
    /// `surface`.
    fn finished(&self, surface: Option<&Surface>) -> bool {
        match self.intent {
            Intent::Deny { .. } => {
                self.settled()
                    && !matches!(surface, Some(Surface::Page(page)) if page.back_key.is_some())
            }
            Intent::Mode { mode } => {
                matches!(surface, Some(Surface::Main(main)) if main.mode == Some(mode))
            }
            Intent::Trust { .. } => {
                !matches!(surface, Some(Surface::Dialog(dialog)) if dialog.kind == DialogKind::Trust)
            }
            Intent::ClearInput { .. } => !matches!(
                surface,
                Some(Surface::Main(Main {
                    composer: Composer::Draft(_),
                    ..
                }))
            ),
            _ => self.step == self.steps(),
        }
    }

    /// Whether the key that settles the intent had its effect, and what is left only tidies up.
    const fn settled(&self) -> bool {
        matches!(self.intent, Intent::Deny { .. }) && self.step >= 2
    }

    /// The key the last `Press` named may have been typed.
    pub(crate) fn typed(&mut self) {
        self.typed = true;
    }

    /// The outcome when the script ends early for `reason`: unknown once the settling key may
    /// have been typed, refused before, and confirmed once that key had its effect.
    pub(crate) fn stopped(&self, reason: Stop) -> Outcome {
        let step = self.step + 1;
        if self.settled() {
            Outcome::Confirmed {
                steps: self.step + usize::from(self.typed),
            }
        } else if self.typed && step == self.steps() {
            Outcome::Unknown { step, reason }
        } else {
            Outcome::Refused {
                step,
                typed: self.step + usize::from(self.typed),
                reason,
            }
        }
    }

    fn ready(&self, surface: &Surface) -> Ready {
        use Ready::{Go, Refuse};
        // A resume that left agy's list of earlier conversations goes on as one begun at the
        // prompt box.
        let step = self.step.saturating_sub(self.lead);
        match (&self.intent, step, surface) {
            // A message starting with `/` is a command, which has actions of its own.
            (Intent::Send { text } | Intent::Draft { text }, 0, _)
                if compact(text).is_empty() || text.trim_start().starts_with('/') =>
            {
                Refuse(Stop::Unsupported)
            }
            // Even a `/` alone, which opens the command menu.
            (Intent::Send { .. } | Intent::Draft { .. }, 0, Surface::Main(main))
                if matches!(main.composer, Composer::Draft(_)) =>
            {
                Refuse(Stop::DraftPresent)
            }
            // agy's list of earlier conversations takes every key: a resume leaves it first, with
            // one key only, as another could reach the prompt box, where Esc arms a rewind.
            (Intent::Resume { .. }, _, Surface::Conversations(list)) if self.step == 0 => {
                if self.open == Open::Untold {
                    Refuse(Stop::Unsupported)
                } else if self.moved() {
                    Refuse(Stop::StateChanged)
                } else {
                    back(list.back_key.as_deref(), Anchor::Block)
                }
            }
            (Intent::ClosePage, 0, Surface::Page(page)) => {
                back(page.back_key.as_deref(), Anchor::Hint)
            }
            (Intent::ClosePage, 0, Surface::AgentPage(page)) => {
                back(Some(&page.back_key), Anchor::Hint)
            }
            (Intent::ClosePage, 0, Surface::Conversations(list)) => {
                back(list.back_key.as_deref(), Anchor::Block)
            }
            (Intent::ClearInput { .. }, step, Surface::Main(main)) => self.clear(step, main),
            // Esc closes the side question while the prompt box holds a draft or its menu too,
            // and leaves both.
            (Intent::CloseSideQuestion, 0, Surface::Main(main)) => close_main_side(main),
            // And above a question, which keeps its digits and arrow keys.
            (Intent::CloseSideQuestion, 0, Surface::Question(asked)) => {
                close_side(asked.side.as_ref(), false)
            }
            (Intent::Draft { text }, 0, Surface::Main(main))
                if main.menu.is_none() && main.subagent.is_none() =>
            {
                match main.composer {
                    Composer::Empty | Composer::Placeholder => {
                        Go(StepKey::Paste(text.clone()), Anchor::Composer)
                    }
                    Composer::Draft(_) => Refuse(Stop::DraftPresent),
                }
            }
            (Intent::Trust { subject, label }, step, Surface::Dialog(dialog))
                if dialog.kind == DialogKind::Trust && dialog.subject == *subject =>
            {
                match dialog
                    .options
                    .iter()
                    .position(|option| option.label == *label)
                {
                    None => Refuse(Stop::StateChanged),
                    // Never more arrow keys than there are options to pass.
                    Some(_) if step > dialog.options.len() => Refuse(Stop::Unsupported),
                    Some(target) if target == dialog.marked => {
                        Go(StepKey::Key(SendRegionKey::Enter), Anchor::Block)
                    }
                    Some(target) if target < dialog.marked => {
                        Go(StepKey::Key(SendRegionKey::Up), Anchor::Block)
                    }
                    Some(_) => Go(StepKey::Key(SendRegionKey::Down), Anchor::Block),
                }
            }
            (Intent::Send { text }, 0, Surface::Main(main)) if main.menu.is_none() => {
                match main.composer {
                    Composer::Empty | Composer::Placeholder => {
                        Go(StepKey::Paste(text.clone()), Anchor::Composer)
                    }
                    Composer::Draft(_) => Refuse(Stop::DraftPresent),
                }
            }
            (Intent::Send { text }, 1, Surface::Main(main))
                if main.menu.is_none() && matches!(held(main, text), Held::Whole) =>
            {
                Go(StepKey::Key(SendRegionKey::Enter), Anchor::Composer)
            }
            (Intent::SendNow { text }, 0, Surface::Main(main))
                if main.busy() && main.menu.is_none() && main.subagent.is_none() =>
            {
                let waiting: Vec<_> = main.queued.iter().filter(|q| q.text == *text).collect();
                match (waiting.as_slice(), &main.composer) {
                    (_, Composer::Draft(_)) => Refuse(Stop::DraftPresent),
                    ([queued], _) => hint(queued.send_key.as_deref(), Anchor::Composer),
                    _ => Refuse(Stop::StateChanged),
                }
            }
            (Intent::Stop, 0, Surface::Main(main))
                if main.busy() && main.menu.is_none() && main.subagent.is_none() =>
            {
                match &main.composer {
                    Composer::Draft(_) => Refuse(Stop::DraftPresent),
                    // The footer's hint is what says a turn runs: with it out of the gated
                    // rows, a turn ending on its own would leave Esc to arm a rewind. With a
                    // message waiting, agy names no key for cancelling the turn. A side
                    // question takes Esc first, so it closes first, once, and only for a stop
                    // that can follow.
                    Composer::Empty | Composer::Placeholder => {
                        match hint(main.cancel_key.as_deref(), Anchor::ComposerFooter) {
                            Go(..) if main.side.is_some() && self.step == 0 => {
                                close_main_side(main)
                            }
                            Go(..) if main.side.is_some() => Refuse(Stop::StateChanged),
                            ready => ready,
                        }
                    }
                }
            }
            (
                Intent::Answer {
                    question,
                    number,
                    label,
                },
                0,
                Surface::Question(asked),
            ) if asked.text == *question && asked.answer.is_none() => {
                // The digit chooses at once: it goes on to the form's next question, and submits
                // the form on its last one.
                if asked.options.iter().any(|option| {
                    option.number == Some(*number) && option.label == *label && *label != WRITE_IN
                }) {
                    digit(*number)
                } else {
                    Refuse(Stop::StateChanged)
                }
            }
            (Intent::WriteIn { question, text }, 0, Surface::Question(asked))
                if asked.text == *question && asked.answer.is_none() =>
            {
                if compact(text).is_empty() || !asked.roomy {
                    return Refuse(Stop::Unsupported);
                }
                match asked.options.last() {
                    Some(option) if option.label == WRITE_IN => {
                        let key = option.number.map_or(Refuse(Stop::StateChanged), digit);
                        self.beside_side(asked, key)
                    }
                    _ => Refuse(Stop::StateChanged),
                }
            }
            (Intent::WriteIn { question, text }, 1, Surface::Question(asked))
                if asked.text == *question
                    && (asked.answer.as_ref()).is_some_and(|answer| answer.text.is_empty()) =>
            {
                // The field shows a last line without text as a row of its own.
                Go(StepKey::Paste(text.trim_end().to_owned()), Anchor::Block)
            }
            (Intent::WriteIn { question, text }, 2, Surface::Question(asked))
                if asked.text == *question
                    && (asked.answer.as_ref())
                        .is_some_and(|answer| matches!(answered(answer, text), Held::Whole)) =>
            {
                Go(StepKey::Key(SendRegionKey::Enter), Anchor::Block)
            }
            (Intent::Skip { question }, 0, Surface::Question(asked))
                if asked.text == *question && asked.answer.is_none() =>
            {
                let key = hint(asked.skip_key.as_deref(), Anchor::Block);
                self.beside_side(asked, key)
            }
            // The trust prompt changes agy's own settings and has no numbers to choose by.
            (Intent::Choose { kind, .. }, 0, _) if *kind == DialogKind::Trust => {
                Refuse(Stop::Unsupported)
            }
            (
                Intent::Choose {
                    kind,
                    subject,
                    number,
                    label,
                },
                0,
                Surface::Dialog(dialog),
            ) if dialog.kind == *kind && dialog.subject == *subject => {
                if dialog
                    .options
                    .iter()
                    .any(|option| option.number == Some(*number) && option.label == *label)
                {
                    digit(*number)
                } else {
                    Refuse(Stop::StateChanged)
                }
            }
            // A sub-agent waits for an answer above the prompt box.
            (intent, 0, Surface::Main(main))
                if main.subagent.is_some()
                    && (intent.command().is_some() || matches!(intent, Intent::Mode { .. })) =>
            {
                Refuse(Stop::TurnRunning)
            }
            (intent, 0, Surface::Main(_)) if intent.moves() && self.open == Open::Untold => {
                Refuse(Stop::Unsupported)
            }
            (Intent::Resume { .. }, 0, Surface::Main(_)) if self.moved() => {
                Refuse(Stop::StateChanged)
            }
            (intent, step, Surface::Main(main)) if intent.command().is_some() => {
                self.command(step, main)
            }
            (Intent::CloseModels, 0, Surface::Models(list)) => {
                hint(Some(&list.close_key), Anchor::Composer)
            }
            // The key works while a turn runs too. agy may apply each mode it passes to the work
            // under way, so no switch begins there whose way leads through a freer mode. One
            // that has begun goes on, which is the shortest way out of such a mode.
            (Intent::Mode { mode }, step, Surface::Main(main))
                if main.menu.is_none() && main.subagent.is_none() =>
            {
                let been = |shown| self.modes.iter().take(step).any(|mode| *mode == shown);
                if main.mode == Some(*mode) {
                    Refuse(Stop::StateChanged)
                } else if step == 0 && main.working() && passes_a_freer(main.mode, *mode) {
                    Refuse(Stop::TurnRunning)
                } else if matches!(main.composer, Composer::Draft(_)) {
                    Refuse(Stop::DraftPresent)
                } else if main.mode.is_some() && been(main.mode) {
                    // Every mode agy offers has shown, and the wanted one was not among them.
                    Refuse(Stop::Unsupported)
                } else {
                    Go(
                        StepKey::Key(SendRegionKey::ShiftTab),
                        Anchor::ComposerFooter,
                    )
                }
            }
            // agy at times draws a request without what the tool is to do, which only the
            // sub-agent's page then shows.
            (Intent::Approve { call, .. } | Intent::Deny { call, .. }, 0, _)
                if call.ends_with("()") =>
            {
                Refuse(Stop::Unsupported)
            }
            (Intent::Approve { name, call }, 0, Surface::Main(main)) => match &main.subagent {
                Some(request) if requests(request, name, call) => {
                    hint(Some(&request.approve_key), Anchor::Subagent)
                }
                _ => Refuse(Stop::StateChanged),
            },
            (Intent::Deny { name, call }, 0, Surface::Main(main)) => match &main.subagent {
                Some(request) if requests(request, name, call) => {
                    hint(request.manage_key.as_deref(), Anchor::Subagent)
                }
                _ => Refuse(Stop::StateChanged),
            },
            (Intent::Deny { name, call }, 1, Surface::Page(page))
                if page.name.as_ref() == Some(name) =>
            {
                match &page.request {
                    Some(request) if asks(request, call) => SendRegionKey::digit(request.deny)
                        .map_or(Refuse(Stop::Unsupported), |key| {
                            Go(StepKey::Key(key), Anchor::Subagent)
                        }),
                    // The request lies below the screen's last row: the terminal, which now shows
                    // the page, takes over.
                    None if page.back_key.is_none() => Refuse(Stop::UnknownScreen),
                    _ => Refuse(Stop::StateChanged),
                }
            }
            (Intent::Deny { .. }, 2, Surface::Page(page)) => {
                hint(page.back_key.as_deref(), Anchor::Hint)
            }
            _ => Refuse(Stop::StateChanged),
        }
    }

    /// The key of step `step` for the intent's command on agy's prompt box `main`: pasted, the
    /// command opens the `/` menu with itself marked, and Enter runs the marked one; one with an
    /// argument shows no menu. Only the list of models opens beside a running turn, and a side
    /// question goes in there, also before the messages waiting for the turn; no conversation is
    /// left while a sub-agent works for it.
    fn command(&self, step: usize, main: &Main) -> Ready {
        use Ready::{Go, Refuse};
        let Some(command) = self.intent.command() else {
            return Refuse(Stop::Unsupported);
        };
        let beside = matches!(
            self.intent,
            Intent::OpenModels | Intent::SideQuestion { .. }
        );
        let at_work = if self.intent.leaves() {
            main.working()
        } else {
            main.busy()
        };
        let marked = main.menu.as_ref().map(|menu| menu.marked_command());
        match step {
            0 if !beside && (at_work || !main.queued.is_empty()) => Refuse(Stop::TurnRunning),
            0 => match main.composer {
                Composer::Draft(_) => Refuse(Stop::DraftPresent),
                _ if marked.is_some() => Refuse(Stop::StateChanged),
                Composer::Empty | Composer::Placeholder => {
                    Go(StepKey::Paste(command.into_owned()), Anchor::Composer)
                }
            },
            1 if (beside || !at_work)
                && main.subagent.is_none()
                && matches!(held(main, &command), Held::Whole)
                && marked.is_none_or(|marked| marked == Some(&*command)) =>
            {
                Go(StepKey::Key(SendRegionKey::Enter), Anchor::Composer)
            }
            _ => Refuse(Stop::StateChanged),
        }
    }

    /// The key of step `step` that clears the draft the person saw on agy's prompt box `main`:
    /// the box must hold whole what is left of it, with the cursor after it. A sub-agent's
    /// request may take the key.
    fn clear(&self, step: usize, main: &Main) -> Ready {
        use Ready::{Go, Refuse};
        let Composer::Draft(draft) = &main.composer else {
            return Refuse(Stop::StateChanged);
        };
        if main.subagent.is_some() {
            Refuse(Stop::TurnRunning)
        } else if draft.above > 0 || draft.rows != self.left {
            Refuse(Stop::StateChanged)
        } else if !draft.end || step + clearing(&draft.rows) > CLEAR_KEYS {
            Refuse(Stop::Unsupported)
        } else {
            Go(StepKey::Key(SendRegionKey::ControlU), Anchor::Composer)
        }
    }

    /// `key`, decided on the question `asked`, or first the one that closes the side question above
    /// it, which would take the key: Esc or, after the digit, the field's Enter. It closes once,
    /// only for a key that can follow.
    fn beside_side(&self, asked: &super::Question, key: Ready) -> Ready {
        match key {
            Ready::Go(..) if asked.side.is_some() && self.step == 0 => {
                close_side(asked.side.as_ref(), false)
            }
            Ready::Go(..) if asked.side.is_some() => Ready::Refuse(Stop::StateChanged),
            key => key,
        }
    }

    /// Whether the effect of the current step's key shows on `surface`.
    fn effect(&self, surface: &Surface) -> Effect {
        if self.step < self.lead {
            return match (&self.intent, surface) {
                // The key that closes a side question: the prompt box or the question shows none.
                (Intent::Stop, Surface::Main(main)) if main.side.is_some() => Effect::Pending,
                (Intent::Stop, Surface::Main(_)) => Effect::Met,
                (
                    Intent::Skip { question } | Intent::WriteIn { question, .. },
                    Surface::Question(asked),
                ) if asked.text == *question && asked.answer.is_none() => {
                    if asked.side.is_some() {
                        Effect::Pending
                    } else {
                        Effect::Met
                    }
                }
                // The key that leaves agy's list of earlier conversations: the prompt box is back.
                (Intent::Resume { .. }, Surface::Main(_)) => Effect::Met,
                (Intent::Resume { .. }, Surface::Conversations(_)) => Effect::Pending,
                _ => Effect::Broken,
            };
        }
        let step = self.step - self.lead;
        let asked =
            |question: &str| matches!(surface, Surface::Question(asked) if asked.text == question);
        match (&self.intent, step) {
            (Intent::Send { text }, 0) => match surface {
                Surface::Main(main) if main.menu.is_none() => match held(main, text) {
                    Held::Whole => Effect::Met,
                    // agy may draw a long paste in more than one frame.
                    Held::Part | Held::Nothing => Effect::Pending,
                    Held::Other => Effect::Broken,
                },
                _ => Effect::Broken,
            },
            (Intent::Send { text }, _) => match surface {
                Surface::Main(main) if main.menu.is_some() => Effect::Broken,
                Surface::Main(main) => match held(main, text) {
                    Held::Whole => Effect::Pending,
                    // The box let the message go: agy runs it, queues it, or is sending it.
                    Held::Nothing => Effect::Met,
                    Held::Part | Held::Other => Effect::Broken,
                },
                // The message went, and agy already asks about its first step.
                Surface::Dialog(_) | Surface::Question(_) => Effect::Met,
                Surface::Models(_)
                | Surface::Conversations(_)
                | Surface::Page(_)
                | Surface::AgentPage(_) => Effect::Broken,
            },
            (
                Intent::Compact
                | Intent::OpenModels
                | Intent::NewConversation
                | Intent::Resume { .. }
                | Intent::OpenConversations,
                step,
            ) => {
                let held = match surface {
                    Surface::Main(main) => held(main, &self.intent.command().unwrap_or_default()),
                    Surface::Models(_) if step > 0 && self.intent == Intent::OpenModels => {
                        return Effect::Met;
                    }
                    Surface::Conversations(_)
                        if step > 0 && self.intent == Intent::OpenConversations =>
                    {
                        return Effect::Met;
                    }
                    _ => return Effect::Broken,
                };
                match held {
                    Held::Whole if step == 0 => Effect::Met,
                    Held::Whole => Effect::Pending,
                    Held::Nothing | Held::Part if step == 0 => Effect::Pending,
                    // The box let the command go: agy compacts, or says why it cannot, is in the
                    // conversation asked for, or is about to draw the list.
                    Held::Nothing if self.intent == Intent::Compact || self.moved() => Effect::Met,
                    Held::Nothing => Effect::Pending,
                    Held::Part | Held::Other => Effect::Broken,
                }
            }
            (Intent::Draft { text }, _) => match surface {
                Surface::Main(main) if main.menu.is_none() => match held(main, text) {
                    Held::Whole => Effect::Met,
                    Held::Part | Held::Nothing => Effect::Pending,
                    Held::Other => Effect::Broken,
                },
                _ => Effect::Broken,
            },
            (Intent::Command { .. } | Intent::SideQuestion { .. }, step) => match surface {
                Surface::Main(main) => match held(main, &self.intent.command().unwrap_or_default())
                {
                    Held::Whole if step == 0 => Effect::Met,
                    Held::Whole => Effect::Pending,
                    Held::Nothing | Held::Part if step == 0 => Effect::Pending,
                    Held::Nothing => Effect::Met,
                    Held::Part | Held::Other => Effect::Broken,
                },
                // What the command opens takes the prompt box's place.
                _ if step > 0 => Effect::Met,
                _ => Effect::Broken,
            },
            (Intent::Trust { subject, .. }, _) => match surface {
                Surface::Dialog(dialog)
                    if dialog.kind == DialogKind::Trust && dialog.subject == *subject =>
                {
                    match self.aim {
                        Some(aim) if dialog.marked == aim => Effect::Met,
                        _ => Effect::Pending,
                    }
                }
                // Enter answered it: the prompt is gone.
                _ if self.aim.is_none() => Effect::Met,
                _ => Effect::Broken,
            },
            (Intent::ChooseModel { label, effort }, step) => match surface {
                Surface::Models(list) => self.walk.effect(step, list),
                // The list closed on the key that chooses, and the footer, where it names a model
                // at all, shows the new one a moment later.
                Surface::Main(main) if step + 1 == self.walk.keys() => match &main.model {
                    Some(shown) if !walk::names(shown, label, effort.as_deref()) => Effect::Pending,
                    _ => Effect::Met,
                },
                _ => Effect::Broken,
            },
            (Intent::CloseModels, _) => match surface {
                Surface::Models(_) => Effect::Pending,
                Surface::Main(_) | Surface::Dialog(_) | Surface::Question(_) => Effect::Met,
                Surface::Conversations(_) | Surface::Page(_) | Surface::AgentPage(_) => {
                    Effect::Broken
                }
            },
            (Intent::CloseSideQuestion, _) => match surface {
                Surface::Main(main) if main.side.is_some() => Effect::Pending,
                Surface::Question(asked) if asked.side.is_some() => Effect::Pending,
                Surface::Main(_) | Surface::Question(_) => Effect::Met,
                _ => Effect::Broken,
            },
            // The page gave way to the prompt box.
            (Intent::ClosePage, _) => match surface {
                Surface::Main(_) => Effect::Met,
                Surface::Page(_) | Surface::Conversations(_) | Surface::AgentPage(_) => {
                    Effect::Pending
                }
                _ => Effect::Broken,
            },
            // The key emptied the last line, or joined an emptied one to the line above.
            (Intent::ClearInput { .. }, _) => match surface {
                Surface::Main(main) => match &main.composer {
                    Composer::Empty | Composer::Placeholder => Effect::Met,
                    Composer::Draft(draft) if draft.above == 0 && draft.rows == self.left => {
                        Effect::Pending
                    }
                    Composer::Draft(draft)
                        if draft.above == 0 && shortened(&draft.rows, &self.left) =>
                    {
                        Effect::Met
                    }
                    Composer::Draft(_) => Effect::Broken,
                },
                _ => Effect::Broken,
            },
            (Intent::Mode { .. }, step) => match surface {
                Surface::Main(main)
                    if main.menu.is_some() || matches!(main.composer, Composer::Draft(_)) =>
                {
                    Effect::Broken
                }
                Surface::Main(main)
                    if main.mode.is_some() && self.modes.get(step) != Some(&main.mode) =>
                {
                    Effect::Met
                }
                Surface::Main(_) => Effect::Pending,
                _ => Effect::Broken,
            },
            (Intent::SendNow { text }, _) => match surface {
                Surface::Main(main)
                    if main
                        .queued
                        .iter()
                        .any(|q| q.text == *text && q.send_key.is_some()) =>
                {
                    Effect::Pending
                }
                Surface::Main(_) | Surface::Dialog(_) | Surface::Question(_) => Effect::Met,
                Surface::Models(_)
                | Surface::Conversations(_)
                | Surface::Page(_)
                | Surface::AgentPage(_) => Effect::Broken,
            },
            (Intent::Stop, _) => match surface {
                Surface::Main(main) if main.busy() => Effect::Pending,
                Surface::Main(_) => Effect::Met,
                _ => Effect::Broken,
            },
            (Intent::Answer { question, .. } | Intent::Skip { question }, _)
            | (Intent::WriteIn { question, .. }, 2) => {
                if asked(question) {
                    Effect::Pending
                } else {
                    Effect::Met
                }
            }
            (Intent::WriteIn { question, .. }, 0) => match surface {
                Surface::Question(shown) if shown.text == *question => match &shown.answer {
                    Some(answer) if answer.text.is_empty() => Effect::Met,
                    None => Effect::Pending,
                    Some(_) => Effect::Broken,
                },
                _ => Effect::Broken,
            },
            (Intent::WriteIn { question, text }, _) => match surface {
                Surface::Question(shown) if shown.text == *question => {
                    match shown.answer.as_ref().map(|answer| answered(answer, text)) {
                        Some(Held::Whole) => Effect::Met,
                        // agy may draw a long paste in more than one frame.
                        Some(Held::Part | Held::Nothing) => Effect::Pending,
                        Some(Held::Other) | None => Effect::Broken,
                    }
                }
                _ => Effect::Broken,
            },
            (Intent::Choose { kind, subject, .. }, _) => match surface {
                Surface::Dialog(dialog) if dialog.kind == *kind && dialog.subject == *subject => {
                    Effect::Pending
                }
                _ => Effect::Met,
            },
            (Intent::Approve { name, call }, _) => match surface {
                Surface::Main(main) => match &main.subagent {
                    Some(request) if requests(request, name, call) => Effect::Pending,
                    _ => Effect::Met,
                },
                _ => Effect::Broken,
            },
            (Intent::Deny { name, call }, 0) => match surface {
                Surface::Page(page) if page.name.as_ref() == Some(name) => Effect::Met,
                Surface::Main(main)
                    if main
                        .subagent
                        .as_ref()
                        .is_some_and(|request| requests(request, name, call)) =>
                {
                    Effect::Pending
                }
                _ => Effect::Broken,
            },
            // The page lets the request go: the sub-agent goes on without the call, or ends.
            (Intent::Deny { call, .. }, 1) => match surface {
                Surface::Page(page) => match &page.request {
                    Some(request) if asks(request, call) => Effect::Pending,
                    _ => Effect::Met,
                },
                _ => Effect::Broken,
            },
            (Intent::Deny { .. }, _) => match surface {
                Surface::Page(_) => Effect::Pending,
                _ => Effect::Met,
            },
        }
    }
}
