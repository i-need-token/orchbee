//! The way to agy's empty prompt box, which every flow shares that needs it: a page or a list in
//! its place is left, a menu that takes the box's keys is closed, and a draft is read whole, taken
//! out and kept for the person.
use std::num::NonZeroU8;

use orchbee_capability_node_protocol::SendRegionKey;
use orchbee_terminal_protocol::MAXIMUM_REGION_GATED_PRESSES;
use orchbee_workbench_protocol::{
    MAXIMUM_AGENT_INTERFACE_TEXTS, MAXIMUM_AGENT_MESSAGE_BYTES, agent_message_text,
};

use super::super::{Anchor, Draft, Main, Surface};
use super::alone::ON;
use super::pages::{TO_SUBMIT, leaving};
use super::text::{Held, held, unfolded};
use super::{LOST, Move, STEADY, Seen, StepKey, Stop, hinted};

/// How often each kind of key goes in at most.
const LEAVES: usize = 6;
const SHUTS: usize = 6;
const CLEARS: usize = 6;
/// The most rows of a draft that these keys empty.
const ROWS: usize = CLEARS * MAXIMUM_REGION_GATED_PRESSES as usize / 2;

/// Whose text the prompt box holds.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Whose {
    /// What the script put there itself, or what the person gave up.
    NoOne,
    Person,
}

/// A key on the way, with what it was typed on.
#[derive(Clone, Debug, Eq, PartialEq)]
enum Key {
    /// One that leaves the page or list named.
    Leave(Box<Surface>),
    /// One that closes the prompt box's menu.
    Shut,
    /// One that puts the cursor after the draft.
    End,
    /// Those that put it into the first of the rows shown, below `from` others, and on until only
    /// `to` are above it.
    Up { from: usize, to: usize },
    /// One that empties these rows of the box.
    Clear(Vec<String>),
    /// The one that takes the sign of a command for the shell out of the box that holds no more.
    Sign,
}

pub(super) struct Way {
    /// The texts the person's Client holds itself and knows the prompt box to hold.
    known: Vec<String>,
    /// The key that went in last, unless another of the flow's did since, and the one named last.
    last: Option<Key>,
    going: Option<Key>,
    leaves: usize,
    shuts: usize,
    clears: usize,
    /// The rows of the draft in the box, as far as the box has shown them.
    rows: Vec<Option<String>>,
    /// The text the key named last takes out of the box, and those taken out before.
    taking: Option<String>,
    taken: Vec<String>,
}

/// The key that leaves the page or list `surface` for the prompt box. A page that waits for an
/// answer names none: Esc would answer it.
fn way_back(surface: &Surface) -> Result<(SendRegionKey, Anchor), Stop> {
    let (name, anchor) = match surface {
        Surface::Models(list) => (Some(&list.close_key), Anchor::Composer),
        Surface::AgentPage(page) if page.submit_focused == Some(false) => {
            return Ok((TO_SUBMIT, leaving(page)));
        }
        Surface::AgentPage(page) => (page.back_key.as_ref(), leaving(page)),
        Surface::Page(page) => (page.back_key.as_ref(), Anchor::Hint),
        Surface::Survey(_) => return Ok((SendRegionKey::Escape, Anchor::Block)),
        Surface::Transcript(_) => return Ok((SendRegionKey::Escape, Anchor::Hint)),
        Surface::AgentView(_) => return Ok((ON, Anchor::Hint)),
        Surface::Main(_) | Surface::Dialog(_) | Surface::Question(_) => (None, Anchor::Block),
    };
    let key = hinted(name.ok_or(Stop::StateChanged)?).ok_or(Stop::Unsupported)?;
    Ok((key, anchor))
}

/// Whether `after` is still the page or list `before`, whatever agy draws around it.
fn stands(before: &Surface, after: &Surface) -> bool {
    match (before, after) {
        (Surface::Models(_), Surface::Models(_))
        | (Surface::Survey(_), Surface::Survey(_))
        | (Surface::Transcript(_), Surface::Transcript(_)) => true,
        (Surface::AgentPage(before), Surface::AgentPage(after)) => before.stands(after),
        (before, after) => before == after,
    }
}

/// How often the key goes in that empties a line, or joins an empty one to the line above, to empty
/// `rows`.
fn clearing(rows: usize) -> NonZeroU8 {
    let most = MAXIMUM_REGION_GATED_PRESSES;
    let presses = u8::try_from(2 * rows).map_or(most, |presses| presses.min(most));
    NonZeroU8::new(presses).unwrap_or(NonZeroU8::MIN)
}

impl Way {
    pub(super) const fn new(known: Vec<String>) -> Self {
        Self {
            known,
            last: None,
            going: None,
            leaves: 0,
            shuts: 0,
            clears: 0,
            rows: Vec::new(),
            taking: None,
            taken: Vec::new(),
        }
    }

    fn press(&mut self, key: StepKey, anchor: Anchor, going: Key) -> Move {
        self.going = Some(going);
        Move::Press {
            key,
            anchor,
            settles: false,
        }
    }

    /// The flow decides again: a key named before is no longer on its way.
    pub(super) fn afresh(&mut self) {
        self.going = None;
        self.taking = None;
    }

    /// The key named last may have gone in, one of the way's or another of the flow's.
    pub(super) fn typed(&mut self) {
        self.last = self.going.take();
        match self.last {
            Some(Key::Leave(_)) => self.leaves += 1,
            Some(Key::Shut) => self.shuts += 1,
            Some(Key::Clear(_)) => {
                self.clears += 1;
                self.taken.extend(self.taking.take());
            }
            Some(Key::Sign) => self.clears += 1,
            Some(Key::End | Key::Up { .. }) | None => {}
        }
    }

    /// The texts taken out of the prompt box, which are the person's to have back.
    pub(super) fn displaced(&self) -> &[String] {
        &self.taken
    }

    /// Leaves the page or list `surface`, one key for each.
    pub(super) fn leave(&mut self, surface: &Surface, seen: &Seen) -> Move {
        // agy has not drawn it gone yet.
        if let Some(Key::Leave(page)) = &self.last
            && stands(page, surface)
            && seen.reads < LOST
        {
            return Move::Wait;
        }
        if self.leaves >= LEAVES {
            return Move::Refuse(Stop::StateChanged);
        }
        match way_back(surface) {
            Ok((key, anchor)) => {
                let left = Key::Leave(Box::new(surface.clone()));
                self.press(StepKey::Key(key), anchor, left)
            }
            Err(stop) => Move::Refuse(stop),
        }
    }

    /// Closes the prompt box's menu, which leaves the draft as it is.
    pub(super) fn shut(&mut self, seen: &Seen) -> Move {
        if self.last == Some(Key::Shut) && seen.reads < LOST {
            return Move::Wait;
        }
        if self.shuts >= SHUTS {
            return Move::Refuse(Stop::StateChanged);
        }
        self.press(StepKey::Key(SendRegionKey::Escape), Anchor::Hint, Key::Shut)
    }

    /// The rows of `draft`, once the box has shown them all.
    fn whole(&mut self, draft: &Draft) -> Option<Vec<String>> {
        let shown = draft.above..draft.above + draft.rows.len();
        let rows = shown.end + draft.below;
        let same = self.rows.len() == rows
            && (self.rows[shown.clone()].iter().zip(&draft.rows))
                .all(|(kept, row)| kept.as_ref().is_none_or(|kept| kept == row));
        if !same {
            self.rows = vec![None; rows];
        }
        for (kept, row) in self.rows[shown].iter_mut().zip(&draft.rows) {
            *kept = Some(row.clone());
        }
        self.rows.iter().cloned().collect()
    }

    /// Shows the rows of `draft` above those the box of `main` shows: the cursor goes after the
    /// draft, and up from there. It never goes past the first row, where the key would leave the
    /// draft.
    fn scroll(&mut self, main: &Main, draft: &Draft, seen: &Seen) -> Move {
        let shown = draft.rows.len();
        // How far the cursor stands below the first of the rows shown.
        let within = match self.last {
            Some(Key::Up { from, .. }) if from > draft.above => 0,
            _ if draft.end => shown - 1,
            Some(Key::End) => return Move::Refuse(Stop::DraftPresent),
            _ => return self.go_to_end(),
        };
        let stuck = matches!(self.last, Some(Key::Up { from, .. }) if from == draft.above);
        if stuck || draft.above == 0 || shown + draft.above > ROWS {
            return Move::Refuse(Stop::DraftPresent);
        }
        // A menu takes the key.
        if main.completing {
            return self.shut(seen);
        }
        // One of the rows shown stays in sight.
        let up = within + draft.above.min((shown - 1).max(1));
        let most = MAXIMUM_REGION_GATED_PRESSES;
        let presses = u8::try_from(up).map_or(most, |presses| presses.min(most));
        let presses = NonZeroU8::new(presses).unwrap_or(NonZeroU8::MIN);
        let from = draft.above;
        let to = (from + within).saturating_sub(presses.get().into());
        self.press(
            StepKey::Times(SendRegionKey::Up, presses),
            Anchor::Composer,
            Key::Up { from, to },
        )
    }

    /// Puts the cursor after the draft.
    fn go_to_end(&mut self) -> Move {
        let end = StepKey::Key(SendRegionKey::ControlEnd);
        self.press(end, Anchor::Composer, Key::End)
    }

    /// Takes the draft `draft` out of the prompt box `main`: the cursor goes after it, and then it
    /// goes line by line. A person's is kept for them, and stays in the box where it can be neither
    /// read nor told by one of the texts their Client holds.
    pub(super) fn clear(&mut self, main: &Main, draft: &Draft, whose: Whose, seen: &Seen) -> Move {
        match &self.last {
            Some(Key::End) if !draft.end && seen.reads < LOST => return Move::Wait,
            // agy may still have some of them to take, and one more would leave the draft.
            Some(Key::Up { to, .. }) if draft.above > *to && seen.still < LOST => {
                return Move::Wait;
            }
            Some(Key::Clear(_) | Key::Up { .. }) if seen.still < STEADY => return Move::Wait,
            Some(Key::Clear(rows)) if *rows == draft.rows && seen.reads < LOST => {
                return Move::Wait;
            }
            Some(Key::Sign) if draft.bare() && seen.reads < LOST => return Move::Wait,
            _ => {}
        }
        if self.clears >= CLEARS {
            return Move::Refuse(Stop::DraftPresent);
        }
        if draft.bare() {
            // Esc would do it too, and cancel a turn.
            let back = StepKey::Key(SendRegionKey::Backspace);
            return self.press(back, Anchor::Composer, Key::Sign);
        }
        let whose = if draft.blank() { Whose::NoOne } else { whose };
        // What an earlier key left of a draft is part of what it took.
        let rest = matches!(self.last, Some(Key::Clear(_) | Key::End)) && self.clears > 0;
        self.taking = None;
        if whose == Whose::Person && (seen.person || !rest) {
            let known = (self.known.iter()).find(|known| held(main, known) == Held::Whole);
            let text = if let Some(text) = known {
                Some(text.clone())
            } else if unfolded(draft, &draft.rows, &self.known).is_none() {
                None
            } else {
                match self.whole(draft) {
                    Some(rows) => unfolded(draft, &rows, &self.known),
                    None => return self.scroll(main, draft, seen),
                }
            };
            // What cannot be handed back stays in the box.
            let handed = |text: &String| {
                self.taken.len() < MAXIMUM_AGENT_INTERFACE_TEXTS
                    && self.taken.iter().map(String::len).sum::<usize>() + text.len()
                        <= MAXIMUM_AGENT_MESSAGE_BYTES
                    && agent_message_text(text)
            };
            self.taking = text.filter(handed);
            if self.taking.is_none() {
                return Move::Refuse(Stop::DraftPresent);
            }
        }
        if !draft.end && self.last != Some(Key::End) {
            return self.go_to_end();
        }
        self.press(
            StepKey::Times(
                SendRegionKey::ControlU,
                clearing(draft.above + draft.rows.len()),
            ),
            Anchor::Composer,
            Key::Clear(draft.rows.clone()),
        )
    }
}

/// The way out of every page and list agy shows in the prompt box's place.
pub(super) struct Leave(Way);

impl Leave {
    pub(super) const fn new() -> Self {
        Self(Way::new(Vec::new()))
    }

    /// The key named last may have gone in.
    pub(super) fn typed(&mut self) {
        self.0.typed();
    }

    pub(super) fn next(&mut self, seen: &Seen) -> Move {
        self.0.afresh();
        match seen.surface {
            Surface::Main(_) | Surface::Dialog(_) | Surface::Question(_) => Move::Done,
            surface => self.0.leave(surface, seen),
        }
    }
}

/// The way out of the survey agy shows by itself, which no person asked for: one Esc, and only on the
/// survey, while no turn runs that it would stop. A digit rates agy, and one that came after the
/// survey had gone would stand in the prompt box.
#[derive(Default)]
pub(super) struct Skip {
    typed: bool,
}

impl Skip {
    /// The key named last may have gone in.
    pub(super) const fn typed(&mut self) {
        self.typed = true;
    }

    pub(super) fn next(&self, surface: &Surface) -> Move {
        match surface {
            Surface::Survey(_) if self.typed => Move::Wait,
            Surface::Survey(main) if main.busy() => Move::Refuse(Stop::TurnRunning),
            Surface::Survey(_) => Move::Press {
                key: StepKey::Key(SendRegionKey::Escape),
                anchor: Anchor::Block,
                settles: true,
            },
            _ if self.typed => Move::Done,
            _ => Move::Refuse(Stop::StateChanged),
        }
    }
}
