//! What agy's Vim editing makes of the keys that go into its prompt box. In Normal mode, which no
//! screen tells from a box that takes text as usual, the keys that put the cursor after a draft and
//! empty the box do nothing. In Insert mode, which a badge names, Enter may add a line break, and
//! the keys that act on the conversation do nothing. The flows name the keys of a box that takes
//! text as usual, and the ones that bring agy into the mode those need go in first.
use orchbee_capability_node_protocol::SendRegionKey;

use super::super::{Anchor, Composer, Editing, Main};
use super::{LOST, Move, StepKey};

/// How many keys of its own go in at most before one of the flow's.
const KEYS: usize = 4;

/// What Esc goes to first: the menu and the side question, which take it before the mode does.
type Taken = (Option<Editing>, bool, bool);

fn taken(main: &Main) -> Taken {
    (main.editing, main.completing, main.side.is_some())
}

/// A key of its own, with what it was typed on.
#[derive(Clone, Debug, Eq, PartialEq)]
enum Key {
    /// Esc, which leaves the mode.
    Out(Taken),
    /// The letter that goes into Insert mode, or into the draft of a box that takes it as usual.
    In(Composer),
    /// The one that takes the letter out of the draft again.
    Undo(Composer),
}

pub(super) struct Vim {
    /// The prompt box edits like Vim, as far as anything has shown.
    on: bool,
    last: Option<Key>,
    going: Option<Key>,
    keys: usize,
    /// The reads since the key that went in last.
    reads: usize,
    /// The prompt box as the flow's key was named that empties it, and as that key went in.
    emptying: Option<Composer>,
    emptied: Option<Composer>,
}

impl Vim {
    pub(super) const fn new() -> Self {
        Self {
            on: false,
            last: None,
            going: None,
            keys: 0,
            reads: 0,
            emptying: None,
            emptied: None,
        }
    }

    pub(super) const fn on(&self) -> bool {
        self.on
    }

    /// The prompt box was seen to edit like Vim before.
    pub(super) const fn expect(&mut self) {
        self.on = true;
    }

    /// The key named last may have gone in: whether it was one of its own.
    pub(super) fn typed(&mut self) -> bool {
        self.reads = 0;
        self.last = self.going.take();
        if self.last.is_some() {
            self.keys += 1;
            return true;
        }
        self.keys = 0;
        self.emptied = self.emptying.take();
        false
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
    /// `person` who typed since the flow's last key may have changed the draft too.
    pub(super) fn settle(&mut self, main: &Main, person: bool) -> Option<Move> {
        self.going = None;
        self.emptying = None;
        self.on |= main.editing.is_some();
        self.reads += 1;
        let waits = match &self.last {
            None => false,
            Some(Key::Out(before)) => *before == taken(main),
            // It is no Vim mode that the letter goes into.
            Some(Key::In(before)) if main.editing.is_none() && *before != main.composer => {
                self.on = false;
                if !person {
                    let undo = Key::Undo(main.composer.clone());
                    return Some(self.press(SendRegionKey::Backspace, undo));
                }
                false
            }
            Some(Key::In(_)) => main.editing.is_none(),
            Some(Key::Undo(before)) => *before == main.composer,
        };
        if waits && self.reads < LOST {
            return Some(Move::Wait);
        }
        self.last = None;
        None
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
        let (first, own) = match (main.editing, key) {
            (
                None,
                StepKey::Key(SendRegionKey::ControlEnd)
                | StepKey::Times(SendRegionKey::ControlU, _),
            ) if self.on || self.emptied.as_ref() == Some(&main.composer) => (
                SendRegionKey::character('i')?,
                Key::In(main.composer.clone()),
            ),
            // Nothing tells Normal mode but that this key has no effect. The other one has none
            // either where the cursor stands as far as it goes.
            (None, StepKey::Times(SendRegionKey::ControlU, _)) => {
                self.emptying = Some(main.composer.clone());
                return Some(next);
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
                | StepKey::Key(SendRegionKey::ControlEnd | SendRegionKey::Up | SendRegionKey::AltM),
            ) => return Some(next),
            (Some(_), _) => (SendRegionKey::Escape, Key::Out(taken(main))),
        };
        (self.keys < KEYS).then(|| self.press(first, own))
    }
}
