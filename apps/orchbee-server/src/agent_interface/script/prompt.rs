//! The way a text of the person's goes through agy's prompt box, whatever agy shows and the box
//! holds now: the box is emptied, the text goes in and is seen there whole, a menu that would take
//! Enter is closed, and Enter goes in until the box lets the text go. No state a person can meet
//! stops it for good but one that asks them something, or a draft that would be lost.
use orchbee_capability_node_protocol::SendRegionKey;

use super::super::{Anchor, Composer, Ended, Main, SHELL, Said, Surface, shell_command};
use super::text::{Held, begins, closed, held};
use super::way::{Way, Whose};
use super::{LOST, Move, Ready, Room, Seen, StepKey, Stop, hint};

/// How many reads in a row the box must stay as it is before what a paste left in it counts as the
/// whole of it: agy may draw a text otherwise than it was written.
const SETTLED: usize = 8;
/// How many reads what agy prints for a text may take once the box let it go, and how many until
/// something that reads like what it printed last is taken for new.
const PRINTED: usize = 12;
const REPRINTED: usize = 5;
/// How many reads agy may take to open a menu for what went in: Enter must not meet it unseen.
const OPENED: usize = 4;
/// How often the text and Enter go in at most.
const TRIES: usize = 2;
/// agy's commands that leave the conversation, or let the person leave it, and those that end agy.
const LEAVING: [&str; 4] = ["/clear", "/resume", "/rewind", "/fork"];
const ENDING: [&str; 2] = ["/exit", "/quit"];

/// What follows once the box holds the text.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Then {
    /// Nothing: the text stays in the box.
    Stay,
    /// It is sent as a message.
    Send,
    /// It runs as a command, whose printed answer the person is shown.
    Run,
    /// It runs as the command that opens agy's list of models, or the page with this title.
    Models,
    Page(&'static str),
    /// It runs as the command that goes on in the conversation the intent asks for.
    Move,
}

/// The key of the flow's own named last, or the one that went in last.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Key {
    /// The one that has the empty box take a command for the person's shell.
    Sign,
    Paste,
    Enter,
}

pub(super) struct Prompt {
    text: String,
    then: Then,
    /// agy leaves the conversation with the text, so nothing may work for it.
    leaves: bool,
    /// agy ends with the text.
    ends: bool,
    /// Another text in the box stops the way.
    keeps: bool,
    way: Way,
    last: Option<Key>,
    going: Option<Key>,
    signs: usize,
    pastes: usize,
    /// How many inputs of a person had reached the terminal when the box last held the text alone.
    held_at: usize,
    enters: usize,
    /// The text as agy draws it, where that reads otherwise than it was written.
    drawn: Option<Composer>,
    /// The reads after Enter until the box let the text go.
    gone: Option<usize>,
    /// What agy had printed last before the text went, and whether that was that it could not send
    /// one.
    before: Option<Said>,
    unsent: bool,
    /// agy said then that another has its conversation open too.
    elsewhere: bool,
    /// A turn ran as the text went.
    beside: bool,
    answer: Option<String>,
    /// Why the way ends, once the box no longer holds the text.
    ending: Option<Stop>,
}

impl Prompt {
    pub(super) fn new(text: String, then: Then, room: Room) -> Self {
        let name = text.split_whitespace().next().unwrap_or_default();
        let (keeps, known) = match room {
            Room::Keep => (true, Vec::new()),
            Room::Make { known } => (false, known),
        };
        Self {
            leaves: LEAVING.contains(&name),
            ends: ENDING.contains(&name),
            text,
            then,
            keeps,
            way: Way::new(known),
            last: None,
            going: None,
            signs: 0,
            pastes: 0,
            held_at: 0,
            enters: 0,
            drawn: None,
            gone: None,
            before: None,
            unsent: false,
            elsewhere: false,
            beside: false,
            answer: None,
            ending: None,
        }
    }

    /// The texts taken out of the box, which are the person's to have back.
    pub(super) fn displaced(&self) -> &[String] {
        self.way.displaced()
    }

    /// What agy printed for the command.
    pub(super) fn answer(&self) -> Option<&str> {
        self.answer.as_deref()
    }

    /// The box let the text go, and nothing else has to follow.
    pub(super) fn went_through(&self) -> bool {
        self.gone.is_some() && self.goes_in()
    }

    /// Whether the text is for the conversation agy has open: a message in it, or a command that
    /// neither leaves it nor ends agy. A command for the shell runs without one.
    pub(super) fn enters(&self) -> bool {
        self.goes_in() && !self.leaves && !self.ends && self.shell().is_none()
    }

    /// The command for the person's shell that the text is.
    fn shell(&self) -> Option<&str> {
        shell_command(&self.text)
    }

    /// Whether nothing else has to follow once the box let the text go.
    const fn goes_in(&self) -> bool {
        matches!(self.then, Then::Send | Then::Run)
    }

    /// Enter went in on a command that ends agy.
    pub(super) fn ended(&self) -> bool {
        self.ends && self.last == Some(Key::Enter)
    }

    /// The key named last may have gone in, after `inputs` of a person.
    pub(super) fn typed(&mut self, inputs: usize) {
        self.last = self.going.take();
        match self.last {
            Some(Key::Sign) => self.signs += 1,
            Some(Key::Paste) => self.pastes += 1,
            Some(Key::Enter) => self.enters += 1,
            None => {}
        }
        if self.last.is_some() {
            self.held_at = inputs;
        }
        self.way.typed();
    }

    pub(super) fn next(&mut self, seen: &Seen) -> Move {
        self.going = None;
        self.way.afresh();
        if let Some(stop) = self.ending {
            return self.end(stop, seen);
        }
        if self.gone.is_some() || (self.then == Then::Move && seen.there) {
            return self.went(seen);
        }
        match (seen.surface, self.last) {
            (Surface::Main(main), Some(Key::Enter)) => self.entered(main, seen),
            // agy already shows what the text led to.
            (_, Some(Key::Enter)) => {
                self.gone = Some(seen.reads);
                self.went(seen)
            }
            (Surface::Main(main), Some(Key::Paste)) => self.pasted(main, seen),
            (Surface::Main(main), Some(Key::Sign) | None) => self.room(main, seen),
            // agy asks the person something first.
            (Surface::Dialog(_) | Surface::Question(_), _) => Move::Refuse(Stop::StateChanged),
            (Surface::Survey(_), _) => self.way.leave(seen.surface, seen),
            _ if self.keeps => Move::Refuse(Stop::StateChanged),
            (surface, _) => self.way.leave(surface, seen),
        }
    }

    /// Ends the way for `stop`, and takes the script's own text out of the box first: it would stand
    /// in the way of the next one.
    fn end(&mut self, stop: Stop, seen: &Seen) -> Move {
        self.ending = Some(stop);
        match seen.surface {
            Surface::Main(main) if self.ours(seen) => match &main.composer {
                Composer::Draft(draft) => match self.way.clear(main, draft, Whose::NoOne, seen) {
                    Move::Refuse(_) => Move::Refuse(stop),
                    next => next,
                },
                Composer::Empty | Composer::Placeholder => Move::Refuse(stop),
            },
            _ => Move::Refuse(stop),
        }
    }

    /// Whether what the box holds is all the script's: the text went in, or stood there alone as
    /// Enter went in, and no input of a person came after it.
    const fn ours(&self, seen: &Seen) -> bool {
        self.signs + self.pastes + self.enters > 0 && self.held_at == seen.inputs
    }

    /// Whether agy works for the conversation the text would leave.
    fn waits(&self, main: &Main) -> bool {
        self.leaves && (main.working() || main.subagent.is_some())
    }

    const fn press(&mut self, key: StepKey, going: Key) -> Move {
        self.going = Some(going);
        Move::Press {
            key,
            anchor: Anchor::Composer,
            settles: matches!(going, Key::Enter),
        }
    }

    /// Makes room for the text, and puts it in.
    fn room(&mut self, main: &Main, seen: &Seen) -> Move {
        if self.waits(main) {
            return Move::Refuse(Stop::TurnRunning);
        }
        if self.then == Then::Move && seen.untold {
            return Move::Refuse(Stop::Unsupported);
        }
        let shell = self.shell().is_some();
        let draft = match &main.composer {
            Composer::Empty | Composer::Placeholder if shell => return self.sign(seen),
            Composer::Empty | Composer::Placeholder => return self.paste(),
            Composer::Draft(draft) if shell && draft.bare() => return self.paste(),
            Composer::Draft(draft) => draft,
        };
        match held(main, &self.text) {
            // agy keeps the command it refused last, which this one is again.
            Held::Whole if main.refused => self.end(Stop::UnknownCommand, seen),
            Held::Whole => self.enter(main, seen),
            _ if self.ours(seen) => self.way.clear(main, draft, Whose::NoOne, seen),
            _ if self.keeps && !draft.blank() => Move::Refuse(Stop::DraftPresent),
            _ => self.way.clear(main, draft, Whose::Person, seen),
        }
    }

    /// Has the empty box take a command for the shell. Only typed does the sign do so: agy takes a
    /// pasted one for the first character of a message.
    fn sign(&mut self, seen: &Seen) -> Move {
        if self.last == Some(Key::Sign) && seen.reads < LOST {
            return Move::Wait;
        }
        if self.signs >= TRIES {
            return Move::Refuse(Stop::NoEffect);
        }
        match hint(Some(SHELL), Anchor::Composer) {
            Ready::Go(key, _) => self.press(key, Key::Sign),
            Ready::Refuse(stop) => Move::Refuse(stop),
        }
    }

    /// Puts the text into the box that is ready for it.
    fn paste(&mut self) -> Move {
        if self.pastes >= TRIES {
            return Move::Refuse(Stop::NoEffect);
        }
        let text = self.shell().unwrap_or(&self.text);
        let text = match self.then {
            Then::Stay => text.to_owned(),
            _ => closed(text),
        };
        self.press(StepKey::Paste(text), Key::Paste)
    }

    /// Waits until the box holds the whole text.
    fn pasted(&mut self, main: &Main, seen: &Seen) -> Move {
        match held(main, &self.text) {
            Held::Whole => self.enter(main, seen),
            Held::Nothing if seen.reads < LOST => Move::Wait,
            Held::Nothing => self.room(main, seen),
            // Someone typed into the text.
            Held::Other if !self.ours(seen) => Move::Refuse(Stop::PersonTyped),
            Held::Part | Held::Other if seen.still < SETTLED => Move::Wait,
            // Only the start of it went in, or both times something else: it is never sent so.
            Held::Part => self.room(main, seen),
            Held::Other if self.pastes >= TRIES => self.room(main, seen),
            Held::Other => {
                self.drawn = Some(main.composer.clone());
                self.enter(main, seen)
            }
        }
    }

    /// Lets the text go that the box holds whole.
    fn enter(&mut self, main: &Main, seen: &Seen) -> Move {
        if self.then == Then::Stay {
            return Move::Done;
        }
        if self.waits(main) {
            return self.end(Stop::TurnRunning, seen);
        }
        let opens =
            self.shell().is_none() && (self.text.starts_with('/') || self.text.contains('@'));
        if opens && !main.completing && seen.still < OPENED {
            return Move::Wait;
        }
        // Enter would choose what the menu marks: only the command itself, marked, runs with it.
        let marked = main.menu.as_ref().and_then(|menu| menu.marked_command());
        if main.completing && marked != Some(self.text.trim()) {
            return self.way.shut(seen);
        }
        if self.enters == 0 {
            self.before.clone_from(&main.said);
            self.unsent = main.ended == Some(Ended::Unsent);
            self.elsewhere = main.elsewhere;
            self.beside = main.busy();
        }
        self.press(StepKey::Key(SendRegionKey::Enter), Key::Enter)
    }

    /// Waits until the box lets the text go.
    fn entered(&mut self, main: &Main, seen: &Seen) -> Move {
        if main.refused {
            return self.end(Stop::UnknownCommand, seen);
        }
        let whole =
            held(main, &self.text) == Held::Whole || self.drawn.as_ref() == Some(&main.composer);
        let again = self.enters < TRIES;
        match &main.composer {
            // The key was lost, or went to a menu that opened as it came. Until agy has had the time
            // to draw what the key did, a second one could follow it, which leaves a line break in
            // the box behind a command.
            Composer::Draft(_) if whole && again && seen.reads >= LOST => self.enter(main, seen),
            Composer::Draft(_) if whole => Move::Wait,
            // A menu that opened as the key came took it and changed the text.
            Composer::Draft(draft) if again && self.ours(seen) => {
                self.last = None;
                self.way.clear(main, draft, Whose::NoOne, seen)
            }
            Composer::Draft(_) if self.ours(seen) => self.end(Stop::NoEffect, seen),
            // Someone typed, into the text or after it went.
            Composer::Draft(draft) if begins(draft, &self.text) => Move::Lose(Stop::PersonTyped),
            _ => {
                self.gone = Some(seen.reads);
                self.went(seen)
            }
        }
    }

    /// Waits for what the text leads to once the box let it go.
    fn went(&mut self, seen: &Seen) -> Move {
        match (self.then, seen.surface) {
            (Then::Stay, _) | (Then::Models, Surface::Models(_)) => Move::Done,
            (Then::Page(title), Surface::AgentPage(page)) if page.view.title == title => Move::Done,
            (Then::Move, _) if seen.there => Move::Done,
            (Then::Move, Surface::Main(main)) if self.joined(main, seen) => Move::Done,
            // What it prints shows with the command, whenever it has ended.
            (Then::Send, _) if self.shell().is_some() => Move::Done,
            (Then::Send | Then::Run, Surface::Main(main)) => self.printed(main, seen),
            (Then::Send | Then::Run, _) => Move::Done,
            (_, Surface::Main(_)) => Move::Wait,
            _ => Move::Lose(Stop::StateChanged),
        }
    }

    /// Whether agy went on to a conversation that another has open. It says so once it is there, and
    /// where it does not, no more can be told than that it had the time to.
    fn joined(&self, main: &Main, seen: &Seen) -> bool {
        let since = seen.reads - self.gone.unwrap_or_default();
        let says = main.elsewhere && (!self.elsewhere || since >= REPRINTED);
        seen.named && (says || (seen.beside && since >= LOST))
    }

    /// Waits for what agy prints for the text, unless it works on it already: that it could not send
    /// it, or the answer to a command.
    fn printed(&mut self, main: &Main, seen: &Seen) -> Move {
        let since = seen.reads - self.gone.unwrap_or_default();
        if main.ended == Some(Ended::Unsent) && (!self.unsent || since >= REPRINTED) {
            return Move::Refuse(Stop::NotDelivered);
        }
        let told = main.said.as_ref().filter(|said| {
            self.then == Then::Run
                && echoes(&self.text, &said.command)
                && (self.before.as_ref() != Some(*said) || since >= REPRINTED)
        });
        if let Some(said) = told {
            self.answer = Some(said.text.clone());
            return Move::Done;
        }
        let works = match self.then {
            // A message waits for the turn under way, and a side question goes in beside it.
            Then::Send => self.beside || main.busy() || main.side.is_some(),
            _ => !self.beside && main.busy(),
        };
        if works || since >= PRINTED {
            Move::Done
        } else {
            Move::Wait
        }
    }
}

/// Whether the echo `shown` stands for the command `text`: its first line, which agy may cut, or
/// only its name, as for `/effort high`.
fn echoes(text: &str, shown: &str) -> bool {
    let line = text.trim().lines().next().unwrap_or_default().trim_end();
    line == shown
        || line.split_whitespace().next() == Some(shown)
        || (shown.strip_suffix("...")).is_some_and(|cut| line.starts_with(cut.trim_end()))
}
