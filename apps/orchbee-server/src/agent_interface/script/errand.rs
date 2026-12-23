//! What a person asks for in the conversation that agy does only on a page of its own: the page is
//! opened, acted on and left again, so that the person never has to meet it.
//!
//! agy takes what is decided on files only together. It submits by itself once no file on its list
//! waits any more, which can be more than wait beside the prompt box: those a message passed over
//! stay on the list. While one does, what was decided is submitted on the way out.
use orchbee_capability_node_protocol::SendRegionKey;
use orchbee_workbench_protocol::AgentInterfaceRowKind;

use super::super::{AgentPage, Anchor, Surface};
use super::pages::{Deed, Pages};
use super::prompt::{Prompt, Then};
use super::text::compact;
use super::way::Way;
use super::{LOST, Move, Room, Seen, StepKey, Stop};

/// The title of agy's list of background tasks, and what it says of one that runs.
const TASKS: &str = "Tasks";
const RUNNING: &str = "running";
/// How the title of the list of files starts that wait for the person's review.
const REVIEWS: &str = "Action required";
/// How often the key that opens a page goes in at most.
const OPENS: usize = 2;

pub(super) enum Errand {
    /// Stops the background task that runs the command, below as many running ones with the same.
    Stop { command: String, above: usize },
    /// Approves or rejects the files with these names.
    Review { decisions: Vec<(String, bool)> },
}

/// What the errand is at.
enum At {
    /// Opening the page.
    Open,
    /// Acting on it.
    Act(Box<Pages>),
    /// Leaving it: nothing is left to do on it.
    Leave,
}

pub(super) struct Errands {
    errand: Errand,
    at: At,
    /// How many of the decisions on files the page shows.
    decided: usize,
    open: Prompt,
    way: Way,
    /// How often the key that opens the page went in, and whether it is the one named last.
    opens: usize,
    opening: bool,
}

/// The words agy lists a background task by, without the time it started at.
fn task(row: &str) -> &str {
    match row.strip_prefix('[').and_then(|row| row.split_once("] ")) {
        Some((_, command)) => command,
        None => row,
    }
}

/// The name of the file that waits for the person in the row `row` of agy's list.
fn waiting(row: &str) -> Option<&str> {
    let named = row.strip_prefix("□ ")?;
    Some(named.split_once(' ').map_or(named, |(_, named)| named))
}

/// Whether the words `shown`, which agy may cut, stand for `whole`.
fn stands_for(shown: &str, whole: &str) -> bool {
    let whole = compact(whole);
    match shown
        .strip_suffix("...")
        .or_else(|| shown.strip_suffix('…'))
    {
        Some(cut) => !cut.trim().is_empty() && whole.starts_with(&compact(cut)),
        None => compact(shown) == whole,
    }
}

impl Errand {
    /// Whether `page` is the one the errand acts on.
    fn meets(&self, page: &AgentPage) -> bool {
        match self {
            Self::Stop { .. } => page.view.title == TASKS,
            Self::Review { .. } => page.view.title.starts_with(REVIEWS),
        }
    }

    /// What to do on `page`, after `decided` of the decisions on files; none where it has nothing
    /// to do it on.
    fn deed(&self, page: &AgentPage, decided: usize) -> Option<Deed> {
        let choices: Vec<_> = (page.view.rows.iter())
            .filter(|row| row.kind == AgentInterfaceRowKind::Choice)
            .collect();
        let (at, key) = match self {
            Self::Stop { command, above } => {
                let mut running = choices.iter().enumerate().filter(|(_, row)| {
                    row.value.as_deref() == Some(RUNNING) && stands_for(task(&row.text), command)
                });
                (running.nth(*above)?.0, "k")
            }
            Self::Review { decisions } => {
                let (name, approve) = decisions.get(decided)?;
                let waits = |row: &str| waiting(row).is_some_and(|named| stands_for(named, name));
                let at = choices.iter().position(|row| waits(&row.text))?;
                (at, if *approve { "y" } else { "n" })
            }
        };
        let text = &choices[at].text;
        let above = choices[..at].iter().filter(|row| row.text == *text).count();
        Some(Deed::Press {
            key: key.to_owned(),
            row: Some((text.clone(), above)),
        })
    }
}

impl Errands {
    pub(super) fn new(errand: Errand, room: Room) -> Self {
        Self {
            errand,
            at: At::Open,
            decided: 0,
            open: Prompt::new("/tasks".to_owned(), Then::Page(TASKS), room),
            way: Way::new(Vec::new()),
            opens: 0,
            opening: false,
        }
    }

    /// The texts taken out of the box, which are the person's to have back.
    pub(super) fn displaced(&self) -> &[String] {
        self.open.displaced()
    }

    /// The deed is done, and what is left only tidies up: a review is not done before it is
    /// submitted.
    pub(super) const fn tidying(&self) -> bool {
        matches!((&self.at, &self.errand), (At::Leave, Errand::Stop { .. }))
    }

    /// The key named last may have gone in, after `inputs` of a person.
    pub(super) fn typed(&mut self, inputs: usize) {
        self.opens += usize::from(std::mem::take(&mut self.opening));
        match &mut self.at {
            At::Open => {
                self.open.typed(inputs);
                self.way.typed();
            }
            At::Act(pages) => pages.typed(),
            At::Leave => self.way.typed(),
        }
    }

    pub(super) fn next(&mut self, seen: &Seen) -> Move {
        self.opening = false;
        self.way.afresh();
        if let (At::Open, Surface::AgentPage(page)) = (&self.at, seen.surface)
            && self.errand.meets(page)
        {
            // Whether every file the person decided on still waits.
            let stands = match &self.errand {
                Errand::Stop { .. } => true,
                Errand::Review { decisions } => {
                    (0..decisions.len()).all(|at| self.errand.deed(page, at).is_some())
                }
            };
            self.at = match self.errand.deed(page, 0).filter(|_| stands) {
                Some(deed) => At::Act(Box::new(Pages::new(page.view.title.clone(), deed))),
                None if matches!(self.errand, Errand::Stop { .. }) => At::Leave,
                None => return Move::Refuse(Stop::StateChanged),
            };
        }
        if let At::Act(pages) = &mut self.at {
            match pages.next(seen) {
                Move::Done => match self.acted(seen) {
                    Ok(at) => self.at = at,
                    Err(stop) => return Move::Lose(stop),
                },
                Move::Refuse(stop) if self.decided > 0 => return Move::Lose(stop),
                next => return next,
            }
            if let At::Act(pages) = &mut self.at {
                return pages.next(seen);
            }
        }
        match self.at {
            At::Leave => match seen.surface {
                Surface::AgentPage(_) => match self.way.leave(seen.surface, seen) {
                    Move::Refuse(_) if self.tidying() => Move::Done,
                    Move::Refuse(stop) => Move::Lose(stop),
                    next => next,
                },
                _ => Move::Done,
            },
            _ => self.open(seen),
        }
    }

    /// What comes after the deed on the page is done, as far as `seen` shows it.
    fn acted(&mut self, seen: &Seen) -> Result<At, Stop> {
        let Errand::Review { decisions } = &self.errand else {
            return Ok(At::Leave);
        };
        let page = match seen.surface {
            Surface::AgentPage(page) if self.errand.meets(page) => Some(page),
            _ => None,
        };
        // The row says what was decided once agy took it.
        if page.is_some_and(|page| self.errand.deed(page, self.decided).is_some()) {
            return Err(Stop::NoEffect);
        }
        self.decided += 1;
        if self.decided == decisions.len() {
            return Ok(At::Leave);
        }
        let next = page.and_then(|page| Some((page, self.errand.deed(page, self.decided)?)));
        let (page, deed) = next.ok_or(Stop::StateChanged)?;
        Ok(At::Act(Box::new(Pages::new(page.view.title.clone(), deed))))
    }

    /// Opens the page: agy's tasks with their command, and the files with their key, which works
    /// beside a draft.
    fn open(&mut self, seen: &Seen) -> Move {
        if let Errand::Stop { .. } = self.errand {
            return match self.open.next(seen) {
                // The page opened, but something else took its place.
                Move::Done => Move::Refuse(Stop::StateChanged),
                // Nothing the person asked for rests on the command itself.
                Move::Press { key, anchor, .. } => Move::Press {
                    key,
                    anchor,
                    settles: false,
                },
                next => next,
            };
        }
        match seen.surface {
            Surface::Main(main) if main.artifacts == 0 => Move::Refuse(Stop::StateChanged),
            Surface::Main(_) if self.opens > 0 && seen.reads < LOST => Move::Wait,
            Surface::Main(_) if self.opens >= OPENS => Move::Refuse(Stop::NoEffect),
            Surface::Main(_) => {
                self.opening = true;
                Move::Press {
                    key: StepKey::Key(SendRegionKey::ControlR),
                    anchor: Anchor::Composer,
                    settles: false,
                }
            }
            Surface::Dialog(_) | Surface::Question(_) => Move::Refuse(Stop::StateChanged),
            surface => self.way.leave(surface, seen),
        }
    }
}
