//! Scripts: one person's intent as keys typed one at a time. Each key is decided on the screen agy
//! shows just then, and the next one only once what the last one led to shows, so a script goes on
//! from whatever it finds, and types nothing on a screen that is not on its way. The key that
//! settles the intent, such as Enter after a paste or the digit of an option, goes in again only
//! where the screen shows that agy did not take it.
mod alone;
mod back;
mod checks;
mod editing;
mod errand;
mod mode;
mod pages;
mod prompt;
mod rewound;
mod steps;
mod text;
mod turn;
mod walk;
mod way;

use std::num::NonZeroU8;

use orchbee_capability_node_protocol::SendRegionKey;

use super::{Anchor, Composer, DialogKind, Main, Mode, Reading, Side, Surface, requests_in_part};
use alone::Alone;
use back::Back;
pub(crate) use back::Target;
use checks::Checks;
use editing::{Vim, Went};
use errand::{Errand, Errands};
use mode::Switch;
pub(crate) use pages::past_colors;
use pages::{Deed, Pages};
use prompt::{Prompt, Then};
use steps::Steps;
use turn::{Aim, Turn};
pub(super) use walk::names;
use way::{Leave, Skip};

/// How many reads a key's effect may take before the key counts as lost.
const LOST: usize = 25;
/// How many reads in a row the prompt box must stay as it is before it counts, where agy may draw it
/// for a moment on the way to something else: before it took every key that empties lines, and
/// between two of its pages.
const STEADY: usize = 3;
/// How many reads in a row no recognizer may read before the screen counts as one none knows: agy
/// is at times read between two drawings.
const UNREAD: usize = 25;
/// How many before the one key that may go in there does, and before a page counts as drawn whole.
const DRAWN: usize = 5;
/// What agy's footer says while Esc cancels its turn.
const CANCELS: &str = "esc to cancel";

/// What a person asked for, with what they saw when they decided.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Intent {
    /// Sends `text` as typing it and pressing Enter would: idle, it starts a turn; while a turn
    /// runs, agy queues it or sends it at once, as the person's own setting says. One that starts
    /// with `/` runs as [`Self::Command`].
    Send { text: String },
    /// Sends the waiting messages into the running turn at once.
    SendNow,
    /// Takes the waiting messages back out of the queue.
    TakeBack,
    /// Cancels the running turn.
    Stop,
    /// Answers the question `question` with option `number`, whose label is `label`.
    Answer {
        question: String,
        number: u8,
        label: String,
    },
    /// Answers the question `question`, which takes several options, with the numbers and labels
    /// `chosen`.
    AnswerMany {
        question: String,
        chosen: Vec<(u8, String)>,
    },
    /// Answers the question `question` in one's own words, through its last option.
    WriteIn { question: String, text: String },
    /// Skips the question `question`.
    Skip { question: String },
    /// Chooses option `number`, labelled `label`, in the dialog `title` about `subject`.
    Choose {
        kind: DialogKind,
        title: String,
        subject: Vec<String>,
        number: u8,
        label: String,
    },
    /// Approves the request of sub-agent `name` to make the call `call`, where agy shows it.
    Approve { name: String, call: String },
    /// Refuses the request of sub-agent `name` to make the call `call`, on the sub-agent's own
    /// page.
    Deny { name: String, call: String },
    /// Opens the page of sub-agent `name`, which shows all of its request `call`.
    OpenRequest { name: String, call: String },
    /// Compacts the conversation through agy's own command.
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
    /// Puts `text` in the prompt box and sends nothing.
    Draft { text: String },
    /// Answers the prompt that asks whether to trust the folder `subject` names with the option
    /// labelled `label`, moving to it with the arrow keys: the prompt has no numbers.
    Trust { subject: Vec<String>, label: String },
    /// Empties the prompt box of what the person gave up.
    ClearInput,
    /// Leaves the pages agy shows in the prompt box's place, a sub-agent's or agy's own, each with
    /// the key it names for going back.
    ClosePage,
    /// Presses the key `key` names on the open page `page`: on the choice with the words of `row`
    /// and as many with the same words above it, or on the page. Where the page asks something, it
    /// is an answer about that choice, or about the page.
    PressKey {
        page: String,
        key: String,
        row: Option<(String, usize)>,
    },
    /// Shows the tab `tab` of the open page `page`.
    OpenTab { page: String, tab: String },
    /// Puts `text` in the field of the open page `page`, or in the one of its form with the label of
    /// `field` and as many with the same label above it.
    FillField {
        page: String,
        field: Option<(String, usize)>,
        text: String,
    },
    /// Stops the background task that runs `command`, below `above` running ones with the same.
    StopTask { command: String, above: usize },
    /// Approves or rejects files the agent wrote for the person to review, by their names, and
    /// submits it all together.
    Review { decisions: Vec<(String, bool)> },
    /// Goes back to before the message `target` of the person's, and leaves files as they are.
    GoBack { target: Target },
    /// Closes the side question agy shows above the prompt box, with the key it names for that,
    /// which is Esc: one agy still answers is cancelled.
    CloseSideQuestion,
    /// Leaves the survey agy shows by itself, unanswered: the one intent no person has.
    SkipSurvey,
}

/// What a script does with a text it finds in a prompt box it needs for another.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Room {
    /// Leaves it there, and stops.
    Keep,
    /// Takes it out and hands it back. The person's Client holds the texts `known` itself and knows
    /// the box, or agy's queue, to hold them: one of them that the box holds in a way that cannot
    /// be read back is told by it.
    Make { known: Vec<String> },
}

/// Which conversation agy has open, as the files of its run tell. No screen shows it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Open {
    /// None: agy opens the first one with its first message.
    Nothing,
    Conversation(String),
    /// None that its files name, while another agy holds the one the script asks for: agy's files
    /// tell a conversation only of the first that opens it.
    Beside,
    /// The files do not tell, or name several while agy goes from one to another.
    Untold,
}

/// A key the Host's gate knows, once or several times in one input, or a paste.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum StepKey {
    Key(SendRegionKey),
    Times(SendRegionKey, NonZeroU8),
    Paste(String),
}

/// Why a script stopped short of its effect.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Stop {
    /// No recognizer reads the screen whole, or no read of it came back.
    UnknownScreen,
    /// The screen is read, but it is not one the intent can go on from.
    StateChanged,
    /// The prompt box holds a draft that would be lost.
    DraftPresent,
    /// The intent needs what this version does not do, such as a key the Host's gate does not know.
    Unsupported,
    /// The terminal still runs on an older Orchbee, which types no key this way.
    TerminalTooOld,
    /// agy knows no such command.
    UnknownCommand,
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
    /// The intent's effect was seen.
    Confirmed,
    /// The intent was not carried out, for `reason`, after `typed` inputs on the way to it.
    Refused { typed: usize, reason: Stop },
    /// The key that settles the intent may have been typed, and its effect was not seen.
    Unknown { reason: Stop },
}

impl Outcome {
    /// The outcome when someone else's input reached the terminal while the script ran: a stop
    /// that a changed screen explains is theirs. A screen no recognizer reads still hands the
    /// terminal over.
    pub(crate) fn after_input(self) -> Self {
        let theirs = |reason| match reason {
            Stop::StateChanged | Stop::NoEffect => Stop::PersonTyped,
            reason => reason,
        };
        match self {
            Self::Refused { typed, reason } => Self::Refused {
                typed,
                reason: theirs(reason),
            },
            Self::Unknown { reason } => Self::Unknown {
                reason: theirs(reason),
            },
            Self::Confirmed => Self::Confirmed,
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

/// What a flow does next.
enum Move {
    /// Types `key`, gated on the rows of `anchor`: with `settles`, the intent may be carried out
    /// once it went in.
    Press {
        key: StepKey,
        anchor: Anchor,
        settles: bool,
    },
    Wait,
    Done,
    /// The intent was not carried out, for certain.
    Refuse(Stop),
    /// The intent may have been carried out.
    Lose(Stop),
}

/// What a flow decides on.
struct Seen<'a> {
    surface: &'a Surface,
    reading: &'a Reading,
    /// The reads since the key typed last, or since the script began, without this one.
    reads: usize,
    /// How many reads in a row before this one showed the prompt box as it is now.
    still: usize,
    /// How many inputs of a person reached the terminal since the script began.
    inputs: usize,
    /// One of them came after the key typed last.
    person: bool,
    /// agy has the conversation open that the intent asks for.
    there: bool,
    /// The intent asks for one conversation by its name.
    named: bool,
    /// Another agy has that one open, so no file tells whether this one does.
    beside: bool,
    /// The files do not tell which conversation agy has open.
    untold: bool,
}

/// What became of a key.
enum Effect {
    Met,
    Pending,
    Broken,
}

/// The key that takes a surface where the intent wants it, or why none does.
enum Ready {
    Go(StepKey, Anchor),
    Refuse(Stop),
}

/// One intent on its way.
enum Flow {
    Prompt(Box<Prompt>),
    Turn(Box<Turn>),
    Mode(Box<Switch>),
    Leave(Box<Leave>),
    Skip(Skip),
    Checks(Box<Checks>),
    Pages(Box<Pages>),
    Errands(Box<Errands>),
    Back(Box<Back>),
    Steps(Box<Steps>),
}

impl Flow {
    fn next(&mut self, seen: &Seen) -> Move {
        match self {
            Self::Prompt(prompt) => prompt.next(seen),
            Self::Turn(turn) => turn.next(seen),
            Self::Mode(switch) => switch.next(seen),
            Self::Leave(leave) => leave.next(seen),
            Self::Skip(skip) => skip.next(seen.surface),
            Self::Checks(checks) => checks.next(seen),
            Self::Pages(pages) => pages.next(seen),
            Self::Errands(errands) => errands.next(seen),
            Self::Back(back) => back.next(seen),
            Self::Steps(steps) => steps.next(seen),
        }
    }

    /// The key named last may have gone in, after `inputs` of a person.
    fn typed(&mut self, inputs: usize) {
        match self {
            Self::Prompt(prompt) => prompt.typed(inputs),
            Self::Turn(turn) => turn.typed(),
            Self::Mode(switch) => switch.typed(),
            Self::Leave(leave) => leave.typed(),
            Self::Skip(skip) => skip.typed(),
            Self::Checks(checks) => checks.typed(),
            Self::Pages(pages) => pages.typed(),
            Self::Errands(errands) => errands.typed(inputs),
            Self::Back(back) => back.typed(),
            Self::Steps(steps) => steps.typed(),
        }
    }
}

/// The conversation an intent moves agy to.
enum Goal {
    /// A new one.
    New,
    Named(String),
}

/// One intent's progress.
pub(crate) struct Script {
    flow: Flow,
    alone: Alone,
    vim: Vim,
    goal: Option<Goal>,
    /// The inputs that may have gone in.
    typed: usize,
    /// Whether the key named last settles the intent, and whether one that does may have gone in.
    settles: bool,
    settled: bool,
    /// The reads since the key typed last, and how many of the last ones no recognizer read.
    reads: usize,
    unread: usize,
    /// The prompt box as the last read showed it, and for how many reads it has stayed so.
    shown: Option<Composer>,
    still: usize,
    /// A page or list stood in the prompt box's place, and the box has not come back for good.
    paged: bool,
    /// How many inputs of a person had reached the terminal as the last key went in, and by now.
    inputs_before: usize,
    inputs: usize,
    /// The conversation agy had open as the script began, and the one it has open now.
    began_in: Option<Open>,
    open: Open,
}

/// A key as agy names it in a hint, as a key the Host's gate knows.
pub(super) fn hinted(name: &str) -> Option<SendRegionKey> {
    Some(match name {
        "esc" => SendRegionKey::Escape,
        "enter" => SendRegionKey::Enter,
        "tab" => SendRegionKey::Tab,
        "shift+tab" => SendRegionKey::ShiftTab,
        "space" => SendRegionKey::Space,
        "backspace" => SendRegionKey::Backspace,
        "f2" => SendRegionKey::F2,
        "f4" => SendRegionKey::F4,
        "alt+m" => SendRegionKey::AltM,
        "alt+j" => SendRegionKey::AltJ,
        "alt+]" => SendRegionKey::AltRightBracket,
        "ctrl+k" => SendRegionKey::ControlK,
        "ctrl+r" => SendRegionKey::ControlR,
        "ctrl+s" => SendRegionKey::ControlS,
        "ctrl+u" => SendRegionKey::ControlU,
        name => {
            let shifted = name.strip_prefix("shift+").map(str::to_ascii_uppercase);
            let mut characters = shifted.as_deref().unwrap_or(name).chars();
            let character = characters.next().filter(|_| characters.next().is_none())?;
            return SendRegionKey::character(character);
        }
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

/// agy's command, without its slash, that asks a side question.
pub(crate) const SIDE_QUESTION_COMMAND: &str = "btw";

/// The key that closes the side question `side`, which is Esc among the keys agy names for that,
/// such as `Enter/Esc`: Enter would send a draft. A sub-agent's request beside it, `subagent`,
/// could take the key.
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

impl Script {
    pub(crate) fn new(intent: Intent, room: Room) -> Self {
        let known = match &room {
            Room::Keep => Vec::new(),
            Room::Make { known } => known.clone(),
        };
        let goal = match &intent {
            Intent::NewConversation => Some(Goal::New),
            Intent::Resume { conversation } => Some(Goal::Named(conversation.clone())),
            _ => None,
        };
        let errand = |errand, room| Flow::Errands(Box::new(Errands::new(errand, room)));
        let pages = |page, deed| Flow::Pages(Box::new(Pages::new(page, deed)));
        let turn = |aim, known| Flow::Turn(Box::new(Turn::new(aim, known)));
        let prompt =
            |text: String, then, room| Flow::Prompt(Box::new(Prompt::new(text, then, room)));
        let flow = match intent {
            Intent::Send { text } if text.trim_start().starts_with('/') => {
                prompt(text, Then::Run, room)
            }
            Intent::Send { text } => prompt(text, Then::Send, room),
            Intent::Draft { text } => prompt(text, Then::Stay, room),
            Intent::Command { line } => prompt(line, Then::Run, room),
            Intent::SideQuestion { question } => prompt(
                format!("/{SIDE_QUESTION_COMMAND} {question}"),
                Then::Send,
                room,
            ),
            Intent::Compact => prompt("/compact".to_owned(), Then::Send, room),
            Intent::OpenModels => prompt("/model".to_owned(), Then::Models, room),
            Intent::OpenConversations => {
                prompt("/resume".to_owned(), Then::Page("Conversations"), room)
            }
            Intent::NewConversation => prompt("/clear".to_owned(), Then::Move, room),
            Intent::Resume { conversation } => {
                prompt(format!("/resume {conversation}"), Then::Move, room)
            }
            Intent::Stop => turn(Aim::Stop, known),
            Intent::SendNow => turn(Aim::SendNow, known),
            Intent::TakeBack => turn(Aim::TakeBack, known),
            Intent::ClearInput => turn(Aim::Clear, known),
            Intent::Mode { mode } => Flow::Mode(Box::new(Switch::new(mode, known))),
            Intent::ClosePage | Intent::CloseModels => Flow::Leave(Box::new(Leave::new())),
            Intent::SkipSurvey => Flow::Skip(Skip::default()),
            Intent::AnswerMany { question, chosen } => {
                Flow::Checks(Box::new(Checks::new(question, chosen)))
            }
            Intent::PressKey { page, key, row } => pages(page, Deed::Press { key, row }),
            Intent::OpenTab { page, tab } => pages(page, Deed::Tab(tab)),
            Intent::FillField { page, field, text } => pages(page, Deed::Fill { field, text }),
            Intent::StopTask { command, above } => errand(Errand::Stop { command, above }, room),
            Intent::Review { decisions } => errand(Errand::Review { decisions }, room),
            Intent::GoBack { target } => Flow::Back(Box::new(Back::new(target, room))),
            intent => Flow::Steps(Box::new(Steps::new(intent))),
        };
        Self {
            // The person sees a page as they close it.
            paged: matches!(flow, Flow::Leave(_)),
            flow,
            alone: Alone::default(),
            vim: Vim::new(),
            goal,
            typed: 0,
            settles: false,
            settled: false,
            reads: 0,
            unread: 0,
            shown: None,
            still: 0,
            inputs_before: 0,
            inputs: 0,
            began_in: None,
            open: Open::Untold,
        }
    }

    /// agy's prompt box was seen to edit like Vim before, as [`Self::edits_like_vim`] told.
    pub(crate) const fn expect_vim(&mut self) {
        self.vim.expect();
    }

    /// Whether the prompt box edits like Vim, as far as anything has shown.
    pub(crate) const fn edits_like_vim(&self) -> bool {
        self.vim.on()
    }

    /// The person has given the key that agy leaves its Agent View with something else to do.
    pub(crate) const fn rebinds_view(&mut self) {
        self.alone.rebinds();
    }

    /// agy was in `mode` when its screen told it last.
    pub(crate) fn expect_mode(&mut self, mode: Option<Mode>) {
        if let Flow::Mode(switch) = &mut self.flow {
            switch.expect(mode);
        }
    }

    /// Whether the script has to know which conversation agy has open.
    pub(crate) const fn moves(&self) -> bool {
        self.goal.is_some()
    }

    /// The conversation agy is to open.
    pub(crate) fn wanted(&self) -> Option<&str> {
        match &self.goal {
            Some(Goal::Named(wanted)) => Some(wanted),
            Some(Goal::New) | None => None,
        }
    }

    /// Whether what the script types is for the conversation agy has open.
    pub(crate) fn enters(&self) -> bool {
        matches!(&self.flow, Flow::Prompt(prompt) if prompt.enters())
    }

    /// agy has `open` open now.
    pub(crate) fn opened(&mut self, open: Open) {
        if self.typed == 0 {
            self.began_in = Some(open.clone());
        }
        self.open = open;
    }

    /// `inputs` of a person's have reached the terminal since the script began.
    pub(crate) const fn inputs(&mut self, inputs: usize) {
        self.inputs = inputs;
    }

    /// The texts the script took out of the prompt box, which are the person's to have back.
    pub(crate) fn displaced(&self) -> &[String] {
        match &self.flow {
            Flow::Prompt(prompt) => prompt.displaced(),
            Flow::Turn(turn) => turn.displaced(),
            Flow::Errands(errands) => errands.displaced(),
            Flow::Back(back) => back.displaced(),
            Flow::Mode(switch) => switch.displaced(),
            Flow::Leave(_) | Flow::Skip(_) | Flow::Checks(_) | Flow::Pages(_) | Flow::Steps(_) => {
                &[]
            }
        }
    }

    /// What agy printed for the command the script ran.
    pub(crate) fn answer(&self) -> Option<&str> {
        match &self.flow {
            Flow::Prompt(prompt) => prompt.answer(),
            _ => None,
        }
    }

    /// Whether agy has gone on to the conversation the intent asks for.
    fn there(&self) -> bool {
        match (&self.open, &self.goal) {
            (Open::Conversation(open), Some(Goal::Named(wanted))) => open == wanted,
            (Open::Conversation(_), Some(Goal::New)) => {
                self.typed > 0 && self.began_in.as_ref() != Some(&self.open)
            }
            _ => false,
        }
    }

    /// Whether the key went in that ends agy, whose screen goes away with it.
    pub(crate) fn ended(&self) -> bool {
        matches!(&self.flow, Flow::Prompt(prompt) if prompt.ended())
    }

    /// Decides on a screen with the rows `rows`, which no recognizer reads whole. Only Esc goes in
    /// there, once: for a person who closes what stands there unseen, and for one who stops the
    /// turn, each only as agy's footer says that Esc does. No key closes a sub-agent's request,
    /// beside which Esc could stop the turn, though the footer that says so is out of sight.
    pub(crate) fn unread(&mut self, rows: &[String]) -> Next {
        self.reads += 1;
        self.unread += 1;
        let cancels = rows.iter().any(|row| row.contains(CANCELS));
        let wanted = match &self.flow {
            Flow::Leave(_) => Some(false),
            Flow::Turn(turn) if turn.stops() => Some(true),
            _ => None,
        };
        if self.ended() && self.unread > DRAWN {
            return Next::Done(Outcome::Confirmed);
        }
        if let Some(wanted) = wanted.filter(|_| self.unread > DRAWN) {
            if wanted && !cancels && self.typed > 0 {
                return Next::Done(Outcome::Confirmed);
            }
            if !wanted && cancels {
                return Next::Done(self.stopped(Stop::TurnRunning));
            }
            if !wanted && requests_in_part(rows) {
                return Next::Done(self.stopped(Stop::UnknownScreen));
            }
            if wanted == cancels && self.typed == 0 {
                self.settles = false;
                self.paged = true;
                return Next::Press {
                    key: StepKey::Key(SendRegionKey::Escape),
                    anchor: Anchor::Screen,
                };
            }
        }
        if self.unread > UNREAD && !self.settled {
            Next::Done(self.stopped(Stop::UnknownScreen))
        } else {
            Next::Wait
        }
    }

    /// Decides from a fresh reading of the screen.
    pub(crate) fn next(&mut self, reading: &Reading) -> Next {
        // No key makes way for what nobody asked for.
        if let Flow::Skip(skip) = &self.flow {
            let next = skip.next(&reading.surface);
            return self.step(next);
        }
        if let Surface::AgentView(view) = &reading.surface {
            self.unread = 0;
            // The prompt box comes back wider, and is drawn anew.
            self.paged = true;
            self.shown = None;
            self.still = 0;
            return (self.alone.next(view))
                .unwrap_or_else(|reason| Next::Done(self.stopped(reason)));
        }
        self.alone.reached();
        let reads = self.reads;
        self.reads += 1;
        self.unread = 0;
        let shown = match &reading.surface {
            Surface::Main(main) => Some(&main.composer),
            _ => None,
        };
        if self.shown.as_ref() == shown {
            self.still += 1;
        } else {
            self.shown = shown.cloned();
            self.still = 0;
        }
        self.paged = match &reading.surface {
            Surface::Main(_) => self.paged && self.still < STEADY,
            Surface::Dialog(_) | Surface::Question(_) => false,
            _ => true,
        };
        if self.paged && shown.is_some() {
            return Next::Wait;
        }
        let busy = matches!(&reading.surface, Surface::AgentPage(page) if page.takes_none());
        if busy && !self.settled && reads < UNREAD {
            return Next::Wait;
        }
        let seen = Seen {
            surface: &reading.surface,
            reading,
            reads,
            still: self.still,
            inputs: self.inputs,
            person: self.inputs > self.inputs_before,
            there: self.there(),
            named: self.wanted().is_some(),
            beside: self.open == Open::Beside,
            untold: self.open == Open::Untold,
        };
        let main = match &reading.surface {
            Surface::Main(main) => Some(main),
            _ => None,
        };
        let next = match main.and_then(|main| self.vim.settle(main, seen.person)) {
            Some(first) => first,
            None => {
                let next = self.flow.next(&seen);
                let adapted = match main {
                    Some(main) => self.vim.adapt(main, next),
                    None => Some(next),
                };
                match adapted {
                    Some(next) => next,
                    None => return Next::Done(self.stopped(Stop::NoEffect)),
                }
            }
        };
        self.step(next)
    }

    /// What the flow does next, as the driver takes it.
    fn step(&mut self, next: Move) -> Next {
        match next {
            Move::Press {
                key,
                anchor,
                settles,
            } => {
                self.settles = settles;
                Next::Press { key, anchor }
            }
            Move::Wait => Next::Wait,
            Move::Done => Next::Done(Outcome::Confirmed),
            Move::Refuse(reason) => Next::Done(Outcome::Refused {
                typed: self.typed,
                reason,
            }),
            Move::Lose(reason) => Next::Done(Outcome::Unknown { reason }),
        }
    }

    /// The key the last `Press` named may have been typed.
    pub(crate) fn typed(&mut self) {
        if self.alone.typed() {
            return;
        }
        self.typed += 1;
        let went = self.vim.typed();
        if matches!(went, Went::Own) {
            return;
        }
        self.settled |= self.settles;
        self.reads = 0;
        self.unread = 0;
        self.shown = None;
        self.still = 0;
        self.inputs_before = self.inputs;
        if matches!(went, Went::Flows) {
            self.flow.typed(self.inputs);
        }
    }

    /// The outcome when the script ends early for `reason`: unknown once the settling key may
    /// have been typed, refused before, and confirmed once that key had its effect.
    pub(crate) fn stopped(&self, reason: Stop) -> Outcome {
        let confirmed = match &self.flow {
            Flow::Prompt(prompt) => prompt.went_through(),
            Flow::Steps(steps) => steps.tidying(),
            Flow::Errands(errands) => errands.tidying(),
            Flow::Turn(_)
            | Flow::Mode(_)
            | Flow::Leave(_)
            | Flow::Skip(_)
            | Flow::Checks(_)
            | Flow::Pages(_)
            | Flow::Back(_) => false,
        };
        if confirmed {
            Outcome::Confirmed
        } else if self.settled {
            Outcome::Unknown { reason }
        } else {
            Outcome::Refused {
                typed: self.typed,
                reason,
            }
        }
    }
}
