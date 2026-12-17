//! Scripts: one person's intent as keys typed one at a time. Each step names the surface it must
//! find, the key it types there and the effect that must follow before the next step; a step
//! whose surface is not exactly the one the intent was decided on types nothing. The last key,
//! such as Enter after a paste or the digit of an option, settles the intent and is never typed
//! twice.
use orchbee_capability_node_protocol::SendRegionKey;

use super::{Anchor, Composer, DialogKind, Main, Surface};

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
    /// Compacts the idle conversation through agy's own command.
    Compact,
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

/// One intent's progress.
pub(crate) struct Script {
    intent: Intent,
    /// The step to take next, counted from zero.
    step: usize,
    /// Whether the current step's key may have been typed.
    typed: bool,
}

/// Text without its spacing: agy wraps and indents what it shows.
fn compact(text: &str) -> String {
    text.chars().filter(|c| !c.is_whitespace()).collect()
}

fn draft(main: &Main) -> Option<String> {
    match &main.composer {
        Composer::Draft(rows) => Some(compact(&rows.join("\n"))),
        Composer::Empty | Composer::Placeholder => None,
    }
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

/// agy's command that compacts the conversation.
const COMPACT: &str = "/compact";

impl Script {
    pub(crate) fn new(intent: Intent) -> Self {
        Self {
            intent,
            step: 0,
            typed: false,
        }
    }

    /// The keys the intent takes when every step goes as planned.
    pub(crate) fn steps(&self) -> usize {
        match self.intent {
            Intent::Send { .. } | Intent::Compact => 2,
            Intent::WriteIn { .. } => 3,
            Intent::SendNow { .. }
            | Intent::Stop
            | Intent::Answer { .. }
            | Intent::Skip { .. }
            | Intent::Choose { .. }
            | Intent::Approve { .. } => 1,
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
                    if self.step == self.steps() {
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
        match self.ready(surface) {
            Ready::Go(key, anchor) => Next::Press { key, anchor },
            Ready::Refuse(reason) => Next::Done(self.stopped(reason)),
        }
    }

    /// The key the last `Press` named may have been typed.
    pub(crate) fn typed(&mut self) {
        self.typed = true;
    }

    /// The outcome when the script ends early for `reason`: unknown once the settling key may
    /// have been typed, refused before.
    pub(crate) fn stopped(&self, reason: Stop) -> Outcome {
        let step = self.step + 1;
        if self.typed && step == self.steps() {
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
        match (&self.intent, self.step, surface) {
            // A message starting with `/` is a command, which has actions of its own.
            (Intent::Send { text }, 0, _)
                if compact(text).is_empty() || text.trim_start().starts_with('/') =>
            {
                Refuse(Stop::Unsupported)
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
                if main.menu.is_none() && draft(main) == Some(compact(text)) =>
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
                    // message waiting, agy names no key for cancelling the turn.
                    Composer::Empty | Composer::Placeholder => {
                        hint(main.cancel_key.as_deref(), Anchor::ComposerFooter)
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
                if compact(text).is_empty() {
                    return Refuse(Stop::Unsupported);
                }
                match asked.options.last() {
                    Some(option) if option.label == WRITE_IN => {
                        option.number.map_or(Refuse(Stop::StateChanged), digit)
                    }
                    _ => Refuse(Stop::StateChanged),
                }
            }
            (Intent::WriteIn { question, text }, 1, Surface::Question(asked))
                if asked.text == *question && asked.answer.as_deref() == Some("") =>
            {
                Go(StepKey::Paste(text.clone()), Anchor::Block)
            }
            (Intent::WriteIn { question, text }, 2, Surface::Question(asked))
                if asked.text == *question
                    && asked.answer.as_deref().map(compact) == Some(compact(text)) =>
            {
                Go(StepKey::Key(SendRegionKey::Enter), Anchor::Block)
            }
            (Intent::Skip { question }, 0, Surface::Question(asked))
                if asked.text == *question && asked.answer.is_none() =>
            {
                hint(asked.skip_key.as_deref(), Anchor::Block)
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
            // A command runs on an idle prompt box: pasted, it opens the `/` menu with the
            // command marked, and Enter runs the marked one.
            (Intent::Compact, 0, Surface::Main(main))
                if !main.busy()
                    && main.menu.is_none()
                    && main.subagent.is_none()
                    && main.queued.is_empty() =>
            {
                match main.composer {
                    Composer::Empty | Composer::Placeholder => {
                        Go(StepKey::Paste(COMPACT.into()), Anchor::Composer)
                    }
                    Composer::Draft(_) => Refuse(Stop::DraftPresent),
                }
            }
            (Intent::Compact, 1, Surface::Main(main))
                if !main.busy()
                    && main.subagent.is_none()
                    && draft(main).as_deref() == Some(COMPACT)
                    && main
                        .menu
                        .as_ref()
                        .is_none_or(|menu| menu.marked_command() == Some(COMPACT)) =>
            {
                Go(StepKey::Key(SendRegionKey::Enter), Anchor::Composer)
            }
            (Intent::Approve { name, call }, 0, Surface::Main(main)) => match &main.subagent {
                Some(request) if request.name == *name && request.call == *call => {
                    hint(Some(&request.approve_key), Anchor::Subagent)
                }
                _ => Refuse(Stop::StateChanged),
            },
            _ => Refuse(Stop::StateChanged),
        }
    }

    /// Whether the effect of the current step's key shows on `surface`.
    fn effect(&self, surface: &Surface) -> Effect {
        let asked =
            |question: &str| matches!(surface, Surface::Question(asked) if asked.text == question);
        match (&self.intent, self.step) {
            (Intent::Send { text }, 0) => match surface {
                Surface::Main(main) if main.menu.is_none() => match draft(main) {
                    Some(shown) if shown == compact(text) => Effect::Met,
                    // agy may draw a long paste in more than one frame.
                    Some(shown) if compact(text).starts_with(&shown) => Effect::Pending,
                    None => Effect::Pending,
                    Some(_) => Effect::Broken,
                },
                Surface::Main(_) | Surface::Dialog(_) | Surface::Question(_) => Effect::Broken,
            },
            (Intent::Send { text }, _) => match surface {
                Surface::Main(main) if main.menu.is_some() => Effect::Broken,
                Surface::Main(main) => match draft(main) {
                    Some(shown) if shown == compact(text) => Effect::Pending,
                    // The box let the message go: agy runs it, queues it, or is sending it.
                    None => Effect::Met,
                    Some(_) => Effect::Broken,
                },
                // The message went, and agy already asks about its first step.
                Surface::Dialog(_) | Surface::Question(_) => Effect::Met,
            },
            (Intent::Compact, 0) => match surface {
                Surface::Main(main) => match draft(main) {
                    Some(shown) if shown == COMPACT => Effect::Met,
                    Some(shown) if COMPACT.starts_with(&shown) => Effect::Pending,
                    None => Effect::Pending,
                    Some(_) => Effect::Broken,
                },
                Surface::Dialog(_) | Surface::Question(_) => Effect::Broken,
            },
            // The box let the command go: agy compacts, or says why it cannot.
            (Intent::Compact, _) => match surface {
                Surface::Main(main) => match draft(main) {
                    Some(shown) if shown == COMPACT => Effect::Pending,
                    None => Effect::Met,
                    Some(_) => Effect::Broken,
                },
                Surface::Dialog(_) | Surface::Question(_) => Effect::Broken,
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
            },
            (Intent::Stop, _) => match surface {
                Surface::Main(main) if main.busy() => Effect::Pending,
                Surface::Main(_) => Effect::Met,
                Surface::Dialog(_) | Surface::Question(_) => Effect::Broken,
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
                    Some(answer) if answer.is_empty() => Effect::Met,
                    None => Effect::Pending,
                    Some(_) => Effect::Broken,
                },
                Surface::Main(_) | Surface::Dialog(_) | Surface::Question(_) => Effect::Broken,
            },
            (Intent::WriteIn { question, text }, _) => match surface {
                Surface::Question(shown) if shown.text == *question => {
                    match shown.answer.as_deref().map(compact) {
                        Some(answer) if answer == compact(text) => Effect::Met,
                        Some(answer) if compact(text).starts_with(&answer) => Effect::Pending,
                        _ => Effect::Broken,
                    }
                }
                Surface::Main(_) | Surface::Dialog(_) | Surface::Question(_) => Effect::Broken,
            },
            (Intent::Choose { kind, subject, .. }, _) => match surface {
                Surface::Dialog(dialog) if dialog.kind == *kind && dialog.subject == *subject => {
                    Effect::Pending
                }
                Surface::Main(_) | Surface::Dialog(_) | Surface::Question(_) => Effect::Met,
            },
            (Intent::Approve { name, call }, _) => match surface {
                Surface::Main(main) => match &main.subagent {
                    Some(request) if request.name == *name && request.call == *call => {
                        Effect::Pending
                    }
                    _ => Effect::Met,
                },
                Surface::Dialog(_) | Surface::Question(_) => Effect::Broken,
            },
        }
    }
}
