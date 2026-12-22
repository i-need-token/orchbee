//! A question with several answers: the options a person checked are checked in agy too, each with
//! its digit, and Enter submits them.
use orchbee_capability_node_protocol::SendRegionKey;

use super::super::{Anchor, Question, Surface};
use super::steps::WRITE_IN;
use super::{LOST, Move, Ready, Seen, StepKey, Stop, close_side, digit, hint};

/// A key of the flow.
#[derive(Clone, Debug, Eq, PartialEq)]
enum Key {
    /// One that changes what the question shows: a check, the mark, the field for one's own words
    /// or the side question above it.
    Change(Question),
    Submit,
}

pub(super) struct Checks {
    question: String,
    /// The number and the label of each option to have checked; every other one is not.
    wanted: Vec<(u8, String)>,
    last: Option<Key>,
    going: Option<Key>,
    changes: usize,
}

impl Checks {
    pub(super) const fn new(question: String, wanted: Vec<(u8, String)>) -> Self {
        Self {
            question,
            wanted,
            last: None,
            going: None,
            changes: 0,
        }
    }

    /// The key named last may have gone in.
    pub(super) fn typed(&mut self) {
        self.last = self.going.take();
        self.changes += usize::from(matches!(self.last, Some(Key::Change(_))));
    }

    pub(super) fn next(&mut self, seen: &Seen) -> Move {
        let asked = match seen.surface {
            Surface::Question(asked) if asked.text == self.question && asked.multiple => asked,
            // The form went on, or was submitted.
            _ if self.last == Some(Key::Submit) => return Move::Done,
            _ => return Move::Refuse(Stop::StateChanged),
        };
        match &self.last {
            Some(Key::Submit) => return Move::Wait,
            Some(Key::Change(before)) if before == asked && seen.reads < LOST => {
                return Move::Wait;
            }
            _ => {}
        }
        let ready = match self.ready(asked) {
            // Each option changes once, but for a key that was lost.
            Ready::Go(..) if self.changes > 2 * asked.options.len() + 2 => {
                Ready::Refuse(Stop::Unsupported)
            }
            ready => ready,
        };
        match ready {
            Ready::Go(key, anchor) => {
                let submits = key == StepKey::Key(SendRegionKey::Enter);
                self.going = Some(if submits {
                    Key::Submit
                } else {
                    Key::Change(asked.clone())
                });
                Move::Press {
                    key,
                    anchor,
                    settles: submits,
                }
            }
            Ready::Refuse(stop) => Move::Refuse(stop),
        }
    }

    /// The next key: Enter once every option is as the person wants it.
    fn ready(&self, asked: &Question) -> Ready {
        let wanted = |number: Option<u8>, label: &str| {
            (self.wanted.iter()).any(|(n, wanted)| Some(*n) == number && wanted == label)
        };
        let known = asked
            .options
            .iter()
            .filter(|option| option.label != WRITE_IN && wanted(option.number, &option.label))
            .count();
        if known != self.wanted.len() {
            return Ready::Refuse(Stop::StateChanged);
        }
        // It would take every key.
        if asked.answer.is_some() {
            return hint(asked.skip_key.as_deref(), Anchor::Block);
        }
        // It would take the Enter.
        if asked.side.is_some() {
            return close_side(asked.side.as_ref(), false);
        }
        let differs = asked.options.iter().find(|option| {
            option
                .checked
                .is_some_and(|checked| checked != wanted(option.number, &option.label))
        });
        match differs {
            Some(option) => option
                .number
                .map_or(Ready::Refuse(Stop::Unsupported), digit),
            // Enter there would open the field for one's own words.
            None if asked.marked + 1 == asked.options.len() => {
                Ready::Go(StepKey::Key(SendRegionKey::Up), Anchor::Block)
            }
            None => Ready::Go(StepKey::Key(SendRegionKey::Enter), Anchor::Block),
        }
    }
}
