//! What a person does with the running turn and with the messages waiting for its end: stop the
//! turn, whatever agy shows beside it, send the waiting messages into it, or take them back; and
//! empty the prompt box.
use orchbee_capability_node_protocol::SendRegionKey;

use super::super::{
    Anchor, Composer, DialogKind, Main, Meaning, Question, Reading, ShellState, Surface,
};
use super::way::{Way, Whose};
use super::{LOST, Move, Ready, Seen, StepKey, Stop, close_side, digit, hint};

/// How often a stop's keys go in at most: one for each question of a form agy asks, and those that
/// cancel the turn.
const STOPS: usize = 14;
/// How often the key of another aim goes in at most, and the one that cancels a turn where nothing
/// says that one runs.
const TRIES: usize = 2;
/// How many reads must show no turn before none runs.
const IDLE: usize = 3;
/// How many reads agy may take to put the waiting messages back into the prompt box.
const RETURNED: usize = 10;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Aim {
    /// Cancels the running turn.
    Stop,
    /// Sends the waiting messages into the running turn.
    SendNow,
    /// Takes the waiting messages back.
    TakeBack,
    /// Empties the prompt box of what the person gave up.
    Clear,
}

/// A key of the turn's own.
#[derive(Clone, Debug, Eq, PartialEq)]
enum Key {
    /// One that declines what agy asks on the surface named, or closes the side question there.
    Decline(Box<Surface>),
    /// The aim's own.
    Aim,
}

pub(super) struct Turn {
    aim: Aim,
    way: Way,
    last: Option<Key>,
    going: Option<Key>,
    keys: usize,
    /// How many of them were the aim's own.
    aims: usize,
    /// Messages waited as the aim's own key went in, which agy puts back into the prompt box.
    returns: bool,
}

impl Turn {
    pub(super) const fn new(aim: Aim, known: Vec<String>) -> Self {
        Self {
            aim,
            way: Way::new(known),
            last: None,
            going: None,
            keys: 0,
            aims: 0,
            returns: false,
        }
    }

    /// Whether the aim is to cancel the running turn.
    pub(super) const fn stops(&self) -> bool {
        matches!(self.aim, Aim::Stop)
    }

    /// The texts taken out of the box, which are the person's to have back.
    pub(super) fn displaced(&self) -> &[String] {
        self.way.displaced()
    }

    /// The key named last may have gone in.
    pub(super) fn typed(&mut self) {
        self.last = self.going.take();
        self.keys += usize::from(self.last.is_some());
        self.aims += usize::from(self.last == Some(Key::Aim));
        self.way.typed();
    }

    fn press(&mut self, ready: Ready, going: Key) -> Move {
        match ready {
            Ready::Go(key, anchor) => {
                self.going = Some(going);
                Move::Press {
                    key,
                    anchor,
                    settles: true,
                }
            }
            Ready::Refuse(stop) => Move::Refuse(stop),
        }
    }

    pub(super) fn next(&mut self, seen: &Seen) -> Move {
        self.going = None;
        self.way.afresh();
        match (self.aim, seen.surface) {
            (Aim::Stop, Surface::Dialog(_) | Surface::Question(_)) => self.decline(seen),
            (Aim::Stop, Surface::AgentPage(page)) if page.asks => self.decline(seen),
            (_, Surface::Dialog(_) | Surface::Question(_)) => Move::Refuse(Stop::StateChanged),
            // Between two of its steps a turn may show nothing for a moment.
            (Aim::Stop, Surface::Main(main)) if !main.busy() && seen.reads < IDLE => Move::Wait,
            (Aim::Stop, Surface::Main(main)) if !main.busy() => self.returned(main, seen),
            (Aim::Stop, Surface::Main(main)) => self.stop(main, seen),
            (Aim::SendNow, Surface::Main(main)) => self.send_now(main, seen),
            (Aim::TakeBack, Surface::Main(main)) => self.take_back(main, seen),
            (Aim::Clear, Surface::Main(main)) => match &main.composer {
                Composer::Empty | Composer::Placeholder => Move::Done,
                Composer::Draft(draft) => self.way.clear(main, draft, Whose::NoOne, seen),
            },
            (_, surface) => self.way.leave(surface, seen),
        }
    }

    /// Whether the aim's own key went in and may still show its effect.
    fn waits(&self, seen: &Seen) -> bool {
        self.last == Some(Key::Aim) && seen.reads < LOST
    }

    /// Declines what agy asks, so that the turn can be cancelled: a question is skipped, and Esc
    /// cancels the turn with a dialog, except one about a file edit, which is refused. It declines a
    /// request no surface describes too.
    fn decline(&mut self, seen: &Seen) -> Move {
        if matches!(&self.last, Some(Key::Decline(asked)) if **asked == *seen.surface)
            && seen.reads < LOST
        {
            return Move::Wait;
        }
        if self.keys >= STOPS {
            return Move::Refuse(Stop::StateChanged);
        }
        let ready = match seen.surface {
            Surface::Question(asked) => skip(asked),
            Surface::Dialog(dialog) => match dialog.kind {
                DialogKind::Trust => Ready::Refuse(Stop::Unsupported),
                // It takes no Esc.
                DialogKind::FileEdit => refusal(seen.reading),
                _ => Ready::Go(StepKey::Key(SendRegionKey::Escape), Anchor::Block),
            },
            Surface::AgentPage(_) => Ready::Go(StepKey::Key(SendRegionKey::Escape), Anchor::Hint),
            _ => Ready::Refuse(Stop::StateChanged),
        };
        self.press(ready, Key::Decline(Box::new(seen.surface.clone())))
    }

    fn stop(&mut self, main: &Main, seen: &Seen) -> Move {
        // No turn ran: Esc armed a rewind, which another one would begin.
        if self.last == Some(Key::Aim) && main.armed {
            return Move::Done;
        }
        if self.waits(seen) {
            return Move::Wait;
        }
        let untold = untold(main);
        if self.keys >= STOPS || (untold && self.aims >= TRIES) {
            return Move::Lose(Stop::NoEffect);
        }
        // A menu or a side question takes Esc first.
        if main.completing {
            return self.way.shut(seen);
        }
        if main.side.is_some() {
            if matches!(self.last, Some(Key::Decline(_))) && seen.reads < LOST {
                return Move::Wait;
            }
            let close = close_side(main.side.as_ref(), false);
            return self.press(close, Key::Decline(Box::new(seen.surface.clone())));
        }
        let waiting = !main.queued.is_empty();
        // With the turn agy puts the waiting messages into the box, in the place of a draft. Where
        // none runs, Esc would go on to clear one.
        if let (true, Composer::Draft(draft)) = (waiting || untold, &main.composer) {
            return self.way.clear(main, draft, Whose::Person, seen);
        }
        let ready = match main.cancel_key.as_deref() {
            // The footer's hint is what says a turn runs: with it out of the gated rows, a turn
            // ending on its own would leave Esc to arm a rewind. With messages waiting agy names
            // no key, and takes Esc all the same.
            Some(name) => hint(Some(name), Anchor::ComposerFooter),
            None if waiting => {
                Ready::Go(StepKey::Key(SendRegionKey::Escape), Anchor::ComposerFooter)
            }
            // The turn just began or ends, or the footer has no room.
            None => return Move::Wait,
        };
        self.returns |= waiting;
        self.press(ready, Key::Aim)
    }

    fn send_now(&mut self, main: &Main, seen: &Seen) -> Move {
        if !queues(main) {
            // The turn took them, or ended.
            return Move::Done;
        }
        // A command for the shell holds them back: one that waits with them, and one that runs, during
        // which the key agy names has no effect.
        let runs = (main.shells.iter()).any(|shell| shell.state == ShellState::Awaited);
        if main.send_key.is_none() || runs {
            return Move::Refuse(Stop::StateChanged);
        }
        if self.waits(seen) {
            return Move::Wait;
        }
        if self.keys >= TRIES {
            return Move::Lose(Stop::NoEffect);
        }
        if main.completing {
            return self.way.shut(seen);
        }
        // The key would send a draft with them.
        if let Composer::Draft(draft) = &main.composer {
            return self.way.clear(main, draft, Whose::Person, seen);
        }
        self.press(hint(main.send_key.as_deref(), Anchor::Composer), Key::Aim)
    }

    fn take_back(&mut self, main: &Main, seen: &Seen) -> Move {
        if !queues(main) {
            return self.returned(main, seen);
        }
        if self.waits(seen) {
            return Move::Wait;
        }
        if self.keys >= TRIES {
            return Move::Lose(Stop::NoEffect);
        }
        if main.completing {
            return self.way.shut(seen);
        }
        if let Composer::Draft(draft) = &main.composer {
            return self.way.clear(main, draft, Whose::Person, seen);
        }
        self.returns = true;
        let up = Ready::Go(StepKey::Key(SendRegionKey::Up), Anchor::Composer);
        self.press(up, Key::Aim)
    }

    /// Takes the messages that waited out of the prompt box, where agy put them back. Those that
    /// cannot be read back stay there.
    fn returned(&mut self, main: &Main, seen: &Seen) -> Move {
        if !self.returns {
            return Move::Done;
        }
        match &main.composer {
            Composer::Empty | Composer::Placeholder
                if self.last == Some(Key::Aim) && seen.reads < RETURNED =>
            {
                Move::Wait
            }
            Composer::Empty | Composer::Placeholder => Move::Done,
            Composer::Draft(draft) => match self.way.clear(main, draft, Whose::Person, seen) {
                Move::Refuse(_) => Move::Done,
                next => next,
            },
        }
    }
}

/// Whether messages or commands of the person's wait in `main` that agy has not begun to send.
fn queues(main: &Main) -> bool {
    main.queued.iter().any(|queued| !queued.sending)
}

/// Whether `main` leaves open that a turn runs: agy draws no spinner beside a sub-agent's request, and
/// a status line of the person's may stand in the place of the footer that would say so.
fn untold(main: &Main) -> bool {
    main.subagent.is_some() && !main.footed && main.activity.is_none() && main.queued.is_empty()
}

/// The key that skips the question `asked`, once a side question above it, which would take the
/// key, is closed, and its answer's field is left.
fn skip(asked: &Question) -> Ready {
    if asked.side.is_some() {
        close_side(asked.side.as_ref(), false)
    } else if asked.answer.is_some() {
        Ready::Go(StepKey::Key(SendRegionKey::Escape), Anchor::Block)
    } else {
        hint(asked.skip_key.as_deref(), Anchor::Block)
    }
}

/// The digit of the option that refuses what the dialog of `reading` asks.
fn refusal(reading: &Reading) -> Ready {
    let Surface::Dialog(dialog) = &reading.surface else {
        return Ready::Refuse(Stop::StateChanged);
    };
    dialog
        .options
        .iter()
        .zip(reading.meanings())
        .find(|(_, known)| known.is_some_and(|known| known.meaning == Meaning::Deny))
        .and_then(|(option, _)| option.number)
        .map_or(Ready::Refuse(Stop::Unsupported), digit)
}
