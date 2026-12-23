//! What agy's Vim editing makes of the keys that go into its prompt box. In Normal mode, which no
//! screen tells from a box that takes text as usual, the keys that put the cursor after a draft and
//! empty the box do nothing. In Insert mode, which a badge in agy's footer names, Enter may add a
//! line break, and the keys that act on the conversation do nothing. The flows name the keys of a
//! box that takes text as usual, and the ones that bring agy into the mode those need go in first.
//!
//! Where a person's own status line has the footer's place, only what the keys do tells the mode: a
//! key that Insert mode may have swallowed goes in again once that mode is known to be over.
use orchbee_capability_node_protocol::SendRegionKey;

use super::super::{Anchor, Composer, Draft, Editing, Main, Mode, SubagentRequest};
use super::{DRAWN, LOST, Move, StepKey};

/// How many keys of its own go in at most before one of the flow's.
const KEYS: usize = 5;

/// What Esc goes to first: the menu and the side question, which take it before the mode does.
type Taken = (Option<Editing>, bool, bool);

fn taken(main: &Main) -> Taken {
    (main.editing, main.completing, main.side.is_some())
}

/// What the keys change that Insert mode swallows.
type Sight = (Option<Mode>, Composer, Option<SubagentRequest>, usize);

fn sight(main: &Main) -> Sight {
    (
        main.mode,
        main.composer.clone(),
        main.subagent.clone(),
        main.artifacts,
    )
}

/// How often `key`, which acts on the conversation and does nothing in Insert mode, goes in without
/// a visible effect before it counts as swallowed; none for any other key. The one that goes on to
/// the next mode shows nothing on its way to the default one.
const fn swallowed(key: &StepKey) -> Option<usize> {
    match key {
        StepKey::Key(SendRegionKey::ShiftTab) => Some(2),
        StepKey::Key(SendRegionKey::ControlR | SendRegionKey::ControlK | SendRegionKey::AltJ) => {
            Some(1)
        }
        _ => None,
    }
}

/// Whether the draft `now` is the draft `before` with a line break after it.
fn broken(before: &Draft, now: &Draft) -> bool {
    let rows = |draft: &Draft| draft.above + draft.rows.len();
    let ends = |draft: &Draft| draft.rows.last().is_some_and(String::is_empty);
    !ends(before) && ends(now) && rows(now) == rows(before) + 1
}

/// A key of its own, with what it was typed on.
#[derive(Clone, Debug, Eq, PartialEq)]
enum Key {
    /// Esc, which leaves the mode.
    Out(Taken),
    /// The letter that goes into Insert mode, or into the draft of a box that takes it as usual.
    In(Composer),
    /// The same letter behind a key that agy took and that did nothing. It goes into the draft only
    /// in Insert mode then: the key works in a box that takes text as usual.
    Try(Composer),
    /// The one that takes the letter out of the draft again.
    Undo(Composer),
    /// The one that sends the draft from Insert mode, behind which Enter left a line break.
    Send(Composer),
    /// The flow's key that Insert mode swallowed.
    Again,
}

/// A key of the flow's that Insert mode swallows, as it went in where no footer names the mode.
#[derive(Clone)]
struct Pressed {
    key: StepKey,
    anchor: Anchor,
    sight: Sight,
    /// How often it has gone in on this sight.
    times: usize,
    /// Insert mode, which may have swallowed it, is over since.
    freed: bool,
}

/// Whose key it was that went in.
pub(super) enum Went {
    /// The flow's, as the flow named it last.
    Flows,
    /// The flow's, once more after the flow named it.
    Again,
    /// One that only brings the prompt box into another mode, or finishes what the flow's began.
    Own,
}

pub(super) struct Vim {
    /// The prompt box edits like Vim, as far as anything has shown.
    on: bool,
    /// Whether it is in Insert mode, as what its keys did shows, wherever no footer names that.
    inserts: Option<bool>,
    last: Option<Key>,
    going: Option<Key>,
    keys: usize,
    /// The reads since the key that went in last.
    reads: usize,
    /// The flow's key named last leaves the mode as it is.
    keeps: bool,
    /// The prompt box as the flow's key was named that empties it, and as that key went in.
    emptying: Option<Composer>,
    emptied: Option<Composer>,
    /// The same of the flow's Enter.
    entering: Option<Composer>,
    entered: Option<Composer>,
    /// The same of one of the flow's that Insert mode swallows.
    pressing: Option<Pressed>,
    pressed: Option<Pressed>,
}

impl Vim {
    pub(super) const fn new() -> Self {
        Self {
            on: false,
            inserts: None,
            last: None,
            going: None,
            keys: 0,
            reads: 0,
            keeps: false,
            emptying: None,
            emptied: None,
            entering: None,
            entered: None,
            pressing: None,
            pressed: None,
        }
    }

    pub(super) const fn on(&self) -> bool {
        self.on
    }

    /// The prompt box was seen to edit like Vim before.
    pub(super) const fn expect(&mut self) {
        self.on = true;
    }

    /// The key named last may have gone in.
    pub(super) fn typed(&mut self) -> Went {
        self.reads = 0;
        self.last = self.going.take();
        let Some(key) = &self.last else {
            self.keys = 0;
            self.emptied = self.emptying.take();
            self.entered = self.entering.take();
            self.pressed = self.pressing.take();
            self.inserts = self.inserts.filter(|_| self.keeps);
            return Went::Flows;
        };
        self.keys += 1;
        match key {
            // A menu and a side question take it in every mode.
            Key::Out((_, menu, side)) if !(*menu || *side) => {
                self.inserts = Some(false);
                if let Some(pressed) = &mut self.pressed {
                    pressed.freed = true;
                }
            }
            Key::Send(_) => (self.inserts, self.entered) = (None, None),
            Key::Again => {
                self.pressed = None;
                return Went::Again;
            }
            Key::Out(_) | Key::In(_) | Key::Try(_) | Key::Undo(_) => {}
        }
        Went::Own
    }

    /// The mode the prompt box is in; none in Normal mode and where it takes text as usual.
    fn mode(&self, main: &Main) -> Option<Editing> {
        let hidden = self.inserts == Some(true) && !main.footed;
        main.editing.or(hidden.then_some(Editing::Insert))
    }

    fn press(&mut self, key: SendRegionKey, going: Key) -> Move {
        self.going = Some(going);
        Move::Press {
            key: StepKey::Key(key),
            // The footer tells the mode.
            anchor: Anchor::ComposerFooter,
            settles: false,
        }
    }

    /// What has to come before the flow decides on `main`: the effect of a key of its own. A
    /// `person` who typed since the flow's last key may have changed the draft and the mode too.
    pub(super) fn settle(&mut self, main: &Main, person: bool) -> Option<Move> {
        self.going = None;
        self.keeps = false;
        self.emptying = None;
        self.entering = None;
        self.pressing = None;
        self.on |= main.editing.is_some();
        self.reads += 1;
        if person {
            (self.inserts, self.pressed) = (None, None);
        } else if main.armed {
            // Esc says so only where it leaves no mode.
            self.inserts = Some(false);
        }
        let went = match (&self.entered, &main.composer) {
            (Some(Composer::Draft(before)), Composer::Draft(now)) => broken(before, now),
            _ => false,
        };
        if went && self.last.is_none() && main.editing.is_none() && !main.footed {
            self.on = true;
            let sent = Key::Send(main.composer.clone());
            return Some(self.press(SendRegionKey::ControlS, sent));
        }
        let changed = |before: &Composer| *before != main.composer;
        let waits = match &self.last {
            None | Some(Key::Again) => false,
            Some(Key::Out(before)) => *before == taken(main),
            Some(key @ (Key::In(before) | Key::Try(before)))
                if main.editing.is_none() && changed(before) =>
            {
                // It is no Vim mode that the letter goes into, but Insert mode swallows a key.
                let tried = matches!(key, Key::Try(_));
                (self.on, self.inserts) = (tried, tried.then_some(true));
                if !person {
                    let undo = Key::Undo(main.composer.clone());
                    return Some(self.press(SendRegionKey::Backspace, undo));
                }
                false
            }
            Some(Key::In(_) | Key::Try(_)) => main.editing.is_none(),
            Some(Key::Undo(before) | Key::Send(before)) => !changed(before),
        };
        // Nothing but a menu or a side question that closes shows what Esc did without a footer.
        let hidden = matches!(self.last, Some(Key::Out((_, false, false)))) && !main.footed;
        if waits && self.reads < if hidden { DRAWN } else { LOST } {
            return Some(Move::Wait);
        }
        // The letter is in no draft, so it was the one that begins this mode.
        if waits && !main.footed && matches!(self.last, Some(Key::In(_) | Key::Try(_))) {
            (self.on, self.inserts) = (true, Some(true));
        }
        self.last = None;
        self.again(main)
    }

    /// The next key of those that bring the flow's last one through, where Insert mode swallowed it
    /// and no footer tells: the letter shows whether it did, Esc leaves the mode, and the flow's key
    /// goes in again.
    fn again(&mut self, main: &Main) -> Option<Move> {
        let pressed = self.pressed.as_ref()?;
        let vain = swallowed(&pressed.key).is_some_and(|most| pressed.times >= most);
        if main.footed || pressed.sight != sight(main) || self.keys >= KEYS {
            self.pressed = None;
            return None;
        }
        match self.inserts {
            Some(true) => Some(self.press(SendRegionKey::Escape, Key::Out(taken(main)))),
            Some(false) if pressed.freed => {
                self.going = Some(Key::Again);
                Some(Move::Press {
                    key: pressed.key.clone(),
                    anchor: pressed.anchor,
                    settles: false,
                })
            }
            None if vain && self.reads >= LOST => {
                let letter = SendRegionKey::character('i')?;
                Some(self.press(letter, Key::Try(main.composer.clone())))
            }
            _ => None,
        }
    }

    /// The flow's `next` on `main`, or the key that has to go in before it; none where such keys
    /// have no effect.
    pub(super) fn adapt(&mut self, main: &Main, next: Move) -> Option<Move> {
        let Move::Press {
            key,
            anchor,
            settles,
        } = &next
        else {
            return Some(next);
        };
        // A command for the shell is edited as usual in every mode.
        if matches!(&main.composer, Composer::Draft(draft) if draft.shell) {
            return Some(next);
        }
        let mode = self.mode(main);
        if *key == StepKey::Key(SendRegionKey::Enter) {
            self.entering = Some(main.composer.clone());
        }
        let empties = matches!(key, StepKey::Times(SendRegionKey::ControlU, _));
        let ends = *key == StepKey::Key(SendRegionKey::ControlEnd);
        let swallows = swallowed(key).is_some();
        self.keeps = empties || ends || matches!(key, StepKey::Paste(_)) || swallows;
        // Esc cancels a turn, and closes a menu and a side question, where it leaves no Vim mode.
        let rests = !main.working() && !main.completing && main.side.is_none();
        let (first, own) = match (mode, key) {
            (None, _)
                if (empties || ends)
                    && (self.on || self.emptied.as_ref() == Some(&main.composer)) =>
            {
                (
                    SendRegionKey::character('i')?,
                    Key::In(main.composer.clone()),
                )
            }
            // Nothing tells Normal mode but that this key has no effect. The other one has none
            // either where the cursor stands as far as it goes.
            (None, _) if empties => {
                self.emptying = Some(main.composer.clone());
                return Some(next);
            }
            (None, _) if swallows && !main.footed => {
                if self.on && self.inserts.is_none() && rests && main.subagent.is_none() {
                    (SendRegionKey::Escape, Key::Out(taken(main)))
                } else {
                    let before = self.pressed.as_ref();
                    let same =
                        before.filter(|before| before.key == *key && before.sight == sight(main));
                    self.pressing = Some(Pressed {
                        key: key.clone(),
                        anchor: *anchor,
                        sight: sight(main),
                        times: same.map_or(1, |before| before.times + 1),
                        freed: false,
                    });
                    return Some(next);
                }
            }
            (None, _) => return Some(next),
            // A menu and a side question take it in every mode.
            (Some(_), StepKey::Key(SendRegionKey::Escape))
                if main.completing || main.side.is_some() =>
            {
                return Some(next);
            }
            (Some(Editing::Insert), StepKey::Key(SendRegionKey::Enter)) => {
                return Some(Move::Press {
                    key: StepKey::Key(SendRegionKey::ControlS),
                    anchor: *anchor,
                    settles: *settles,
                });
            }
            (
                Some(Editing::Insert),
                StepKey::Paste(_)
                | StepKey::Times(..)
                | StepKey::Key(
                    SendRegionKey::ControlEnd
                    | SendRegionKey::Up
                    | SendRegionKey::AltM
                    | SendRegionKey::Character(_),
                ),
            ) => return Some(next),
            (Some(_), _) => (SendRegionKey::Escape, Key::Out(taken(main))),
        };
        (self.keys < KEYS).then(|| self.press(first, own))
    }
}
