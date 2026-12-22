//! The way back to before one of the person's messages: the conversation alone goes back, and files
//! stay as they are. Esc, pressed twice on the empty prompt box, opens the way: in full mode agy's
//! transcript mode, where a key marks the last message and another goes from one to the one before
//! it, and in normal mode a list of the messages, which begins below the last one. Each message on
//! the way is read before the next key, and the one that goes back goes in only on the message the
//! person chose. agy then puts its text into the prompt box.
use orchbee_capability_node_protocol::SendRegionKey;
use orchbee_workbench_protocol::AgentInterfaceRowKind;

use super::super::{Anchor, Composer, Main, Surface};
use super::rewound::{Marked, leaves_files, listed, lists_messages, went_back};
use super::text::compact;
use super::way::{Way, Whose};
use super::{LOST, Move, Ready, Room, Seen, StepKey, Stop, close_main_side};

/// How often Esc goes in at most to open the way.
const OPENS: usize = 6;
/// How many messages past the place of the one to go back to the way looks for it: agy may count
/// some that the conversation's record does not show as the person's.
const PAST: usize = 200;

/// The message to go back to.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Target {
    /// Its text, or where not `whole` the beginning of it.
    pub(crate) text: String,
    pub(crate) whole: bool,
    /// How many messages of the person's come after it, and how many of those have the same text.
    pub(crate) later: usize,
    pub(crate) same: usize,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Key {
    /// One that closes the side question above the box.
    Side,
    /// Esc on the empty box.
    Open,
    /// The one that marks the last message.
    Mark,
    /// The one to the message before.
    Before,
    /// The one that goes back.
    Settle,
}

pub(super) struct Back {
    target: Target,
    /// Another text in the box stops the way.
    keeps: bool,
    way: Way,
    /// The key that went in last, and the screen as it was decided on it.
    last: Option<Key>,
    before: Option<Surface>,
    /// The key named last, with its screen.
    going: Option<(Key, Surface)>,
    opens: usize,
    steps: usize,
    /// How many messages like the one to go back to the way has passed, and whether the key named
    /// last passes one.
    passed: usize,
    passing: bool,
    /// Why the way ends, once what it opened is closed again.
    ending: Option<Stop>,
}

/// Whether the way still stands at `after` where it stood at `before`: as agy marks no other message.
fn stands(before: &Surface, after: &Surface) -> bool {
    match (before, after) {
        (Surface::AgentPage(before), Surface::AgentPage(after)) => {
            before.stands(after) && before.view.window == after.view.window
        }
        (Surface::Transcript(before), Surface::Transcript(after)) => {
            (&before.marked, &before.shown) == (&after.marked, &after.shown)
        }
        _ => false,
    }
}

/// Whether the list `surface` marks the first message, which has none before it. The transcript mode
/// shows that only by marking no other.
fn at_first(surface: &Surface) -> bool {
    let Surface::AgentPage(page) = surface else {
        return false;
    };
    let first = (page.view.rows.iter()).position(|row| row.kind == AgentInterfaceRowKind::Choice);
    let begins = page.view.window.is_none_or(|window| window.first <= 1);
    begins && page.marked() == first
}

impl Target {
    /// Whether `marked`, which comes `after` messages before the last one, is the message, `passed`
    /// others like it later. Where agy shows only its beginning others may read the same, so that its
    /// place counts.
    fn meets(&self, marked: &Marked<'_>, after: usize, passed: usize) -> bool {
        if self.whole && !marked.cut {
            passed == self.same
        } else {
            after == self.later
        }
    }

    /// Whether `marked` reads as the message does, as far as both go.
    fn reads(&self, marked: &Marked<'_>) -> bool {
        let (text, shown) = (compact(&self.text), compact(marked.text));
        match (self.whole, marked.cut) {
            (true, false) => shown == text,
            (true, true) => text.starts_with(&shown),
            (false, false) => shown.starts_with(&text),
            (false, true) => shown.starts_with(&text) || text.starts_with(&shown),
        }
    }
}

impl Back {
    pub(super) fn new(target: Target, room: Room) -> Self {
        let (keeps, known) = match room {
            Room::Keep => (true, Vec::new()),
            Room::Make { known } => (false, known),
        };
        Self {
            target,
            keeps,
            way: Way::new(known),
            last: None,
            before: None,
            going: None,
            opens: 0,
            steps: 0,
            passed: 0,
            passing: false,
            ending: None,
        }
    }

    /// The texts taken out of the box, which are the person's to have back.
    pub(super) fn displaced(&self) -> &[String] {
        self.way.displaced()
    }

    /// The key named last may have gone in.
    pub(super) fn typed(&mut self) {
        let (last, before) = self.going.take().unzip();
        self.last = last;
        self.before = before.or(self.before.take());
        match self.last {
            Some(Key::Open) => self.opens += 1,
            Some(Key::Before) => {
                self.steps += 1;
                self.passed += usize::from(self.passing);
            }
            Some(Key::Side | Key::Mark | Key::Settle) | None => {}
        }
        self.way.typed();
    }

    fn press(&mut self, key: SendRegionKey, anchor: Anchor, going: Key, seen: &Seen) -> Move {
        self.going = Some((going, seen.surface.clone()));
        Move::Press {
            key: StepKey::Key(key),
            anchor,
            settles: going == Key::Settle,
        }
    }

    /// Ends the way for `stop`, and closes first what it opened.
    fn end(&mut self, stop: Stop, seen: &Seen) -> Move {
        self.ending = Some(stop);
        match seen.surface {
            Surface::Transcript(_) | Surface::AgentPage(_) => {
                match self.way.leave(seen.surface, seen) {
                    Move::Refuse(_) => Move::Refuse(stop),
                    next => next,
                }
            }
            _ => Move::Refuse(stop),
        }
    }

    pub(super) fn next(&mut self, seen: &Seen) -> Move {
        self.going = None;
        self.way.afresh();
        if let Some(stop) = self.ending {
            return self.end(stop, seen);
        }
        if self.last == Some(Key::Settle) {
            return match seen.surface {
                Surface::Main(main) => went_back(main, seen.reads),
                Surface::Transcript(_) | Surface::AgentPage(_) if seen.reads < LOST => Move::Wait,
                Surface::Transcript(_) | Surface::AgentPage(_) => self.end(Stop::NoEffect, seen),
                _ => Move::Lose(Stop::StateChanged),
            };
        }
        let stands = (self.before.as_ref())
            .is_some_and(|before| self.last.is_some() && stands(before, seen.surface));
        match seen.surface {
            Surface::Main(main) => self.open(main, seen),
            Surface::Dialog(_) | Surface::Question(_) => Move::Refuse(Stop::StateChanged),
            // What stood open before goes first: only from the last message on do the others count.
            _ if self.opens == 0 && self.keeps => Move::Refuse(Stop::StateChanged),
            surface if self.opens == 0 => self.way.leave(surface, seen),
            _ if stands && seen.reads < LOST => Move::Wait,
            // The key to mark a message goes in once.
            _ if stands => self.end(Stop::StateChanged, seen),
            Surface::Transcript(transcript) => match &transcript.marked {
                None if self.last == Some(Key::Open) => match SendRegionKey::character('r') {
                    Some(key) => self.press(key, Anchor::Hint, Key::Mark, seen),
                    None => Move::Refuse(Stop::Unsupported),
                },
                None => self.end(Stop::StateChanged, seen),
                Some(marked) => {
                    let marked = Marked {
                        text: &marked.text,
                        cut: marked.cut,
                    };
                    self.step(Some(marked), ['r', '['].map(SendRegionKey::character), seen)
                }
            },
            Surface::AgentPage(page)
                if lists_messages(&page.view.title) && leaves_files(&page.view.title) =>
            {
                let keys = [SendRegionKey::Enter, SendRegionKey::Up].map(Some);
                self.step(listed(page), keys, seen)
            }
            _ => self.end(Stop::StateChanged, seen),
        }
    }

    /// Opens the way from the prompt box, which has to be empty: Esc would arm nothing else there.
    fn open(&mut self, main: &Main, seen: &Seen) -> Move {
        if main.working() || main.subagent.is_some() {
            return Move::Refuse(Stop::TurnRunning);
        }
        if self.last == Some(Key::Mark) || self.last == Some(Key::Before) {
            return Move::Refuse(Stop::StateChanged);
        }
        if let Composer::Draft(draft) = &main.composer {
            return if self.keeps && !draft.blank() {
                Move::Refuse(Stop::DraftPresent)
            } else {
                self.way.clear(main, draft, Whose::Person, seen)
            };
        }
        if main.side.is_some() {
            if self.last == Some(Key::Side) && seen.reads < LOST {
                return Move::Wait;
            }
            return match close_main_side(main) {
                Ready::Go(StepKey::Key(key), anchor) => self.press(key, anchor, Key::Side, seen),
                Ready::Go(..) => Move::Refuse(Stop::Unsupported),
                Ready::Refuse(stop) => Move::Refuse(stop),
            };
        }
        // agy says once more what Esc does before the second one goes in.
        let armed = |surface: &Surface| matches!(surface, Surface::Main(main) if main.armed);
        let stands = self.before.as_ref().is_some_and(armed) == main.armed;
        if self.last == Some(Key::Open) && stands && seen.reads < LOST {
            return Move::Wait;
        }
        if self.opens >= OPENS {
            return Move::Refuse(Stop::NoEffect);
        }
        self.press(
            SendRegionKey::Escape,
            Anchor::ComposerFooter,
            Key::Open,
            seen,
        )
    }

    /// Goes back where `marked` is the message, with the first of `keys`, else on to the one before
    /// with the second; none is marked below the last one.
    fn step(
        &mut self,
        marked: Option<Marked<'_>>,
        keys: [Option<SendRegionKey>; 2],
        seen: &Seen,
    ) -> Move {
        let [Some(back), Some(before)] = keys else {
            return Move::Refuse(Stop::Unsupported);
        };
        let marked = marked.filter(|marked| self.target.reads(marked));
        self.passing = marked.is_some();
        if let Some(marked) = marked {
            // The list begins below the last message, so that the first step leads there.
            let after = match seen.surface {
                Surface::AgentPage(_) => self.steps.saturating_sub(1),
                _ => self.steps,
            };
            if self.target.meets(&marked, after, self.passed) {
                return self.press(back, Anchor::Mark, Key::Settle, seen);
            }
        }
        if at_first(seen.surface) {
            return self.end(Stop::StateChanged, seen);
        }
        if self.steps >= self.target.later.saturating_add(PAST) {
            return self.end(Stop::StateChanged, seen);
        }
        self.press(before, Anchor::Mark, Key::Before, seen)
    }
}
