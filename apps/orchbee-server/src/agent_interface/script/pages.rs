//! What a person does on a page of agy's own: a key on one of its choices or on the page itself, a
//! tab, or a text in its field. The page's mark goes to the choice first, and is seen there before
//! the key goes in.
use std::num::NonZeroU8;

use orchbee_capability_node_protocol::SendRegionKey;
use orchbee_terminal_protocol::MAXIMUM_REGION_GATED_PRESSES;
use orchbee_workbench_protocol::{AgentInterfacePage, AgentInterfaceRow, AgentInterfaceRowKind};

use super::super::{AgentPage, Anchor, Paging, SubagentPage, Surface, Turns, takes_mark};
use super::rewound::{listed, lists_messages, went_back};
use super::text::compact;
use super::{Intent, LOST, Move, STEADY, Seen, StepKey, Stop, hinted};

/// How often the mark, a tab or the field takes a key at most on the way.
const KEYS: usize = 24;
/// How many reads a key may take that changes nothing to see.
const QUIET: usize = 10;
/// How many keys in a row may change nothing on the way before the next one would not either.
const VAIN: usize = 2;

/// The names of the keys that show the rows before and after those the page shows, and of the one
/// that closes what was opened last on it, whichever keys the page itself takes for that.
const BEFORE: &str = "pgup";
const AFTER: &str = "pgdown";
const BACK: &str = "back";

/// The key that puts the focus on the button that submits what was decided on a page.
pub(super) const TO_SUBMIT: SendRegionKey = SendRegionKey::Left;

/// The first page of agy's first run: its title, what it asks about the colors agy draws its own
/// screen in, what it says of them in a narrow terminal, and the button that goes on from it.
const FIRST_RUN: &str = "Welcome to Antigravity CLI!";
const COLORS: &str = "Choose your color scheme:";
const PREVIEW: &str = "(widen the terminal to see a preview)";
const NEXT: &str = "Next";

/// What goes on from `page` with the color agy marks, where it asks for nothing but the colors of
/// agy's own screen; none for a page that asks anything else or shows only a part of itself.
pub(crate) fn past_colors(page: &AgentInterfacePage) -> Option<Intent> {
    let says = |kind, text| (page.rows.iter()).any(|row| row.kind == kind && row.text == text);
    let whole = (page.window.as_ref())
        .is_none_or(|window| window.first <= 1 && window.last >= window.total);
    let nothing_else = page.rows.iter().all(|row| match row.kind {
        AgentInterfaceRowKind::Choice => row.checked.is_none(),
        _ => matches!(row.text.trim(), "" | COLORS | PREVIEW | NEXT),
    });
    let passes = page.title == FIRST_RUN
        && page.ask.is_none()
        && whole
        && nothing_else
        && says(AgentInterfaceRowKind::Text, COLORS)
        && says(AgentInterfaceRowKind::Button, NEXT);
    passes.then(|| Intent::PressKey {
        page: page.title.clone(),
        key: "enter".to_owned(),
        row: Some((NEXT.to_owned(), 0)),
    })
}

pub(super) enum Deed {
    /// Presses the key, as the page names it: on the choice or button with these words and as many
    /// with the same words above it, or on the page.
    Press {
        key: String,
        row: Option<(String, usize)>,
    },
    /// Shows the tab.
    Tab(String),
    /// Puts the text in the field, or in the one of the page's form with this label and as many with
    /// the same one above it.
    Fill {
        field: Option<(String, usize)>,
        text: String,
    },
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Key {
    /// One on the way that any change of the page answers: to the tab, or to an empty field.
    Way,
    /// Those that take the mark to the row or field: `beside` it in its line of the screen, or up
    /// or down to that line. Of `several` each may still take the mark on, as far as `leg` where
    /// that row of the page is as far as they reach on a longer way.
    Mark {
        beside: bool,
        several: bool,
        leg: Option<usize>,
    },
    Paste,
    /// The one that settles the deed.
    Settle,
    /// Several that settle it as they take the mark through a list.
    Turn,
}

pub(super) struct Pages {
    title: String,
    deed: Deed,
    /// The key that went in last, and the page as that key was decided on it.
    last: Option<Key>,
    before: Option<Box<AgentPage>>,
    /// The key named last, with its page.
    going: Option<(Key, Box<AgentPage>)>,
    keys: usize,
    /// How many keys in a row before the last one changed nothing.
    vain: usize,
    /// The label of the field from which the mark goes round a form that shows the wanted one no
    /// more or not yet.
    round: Option<String>,
    /// The page as the last read since the last key showed it, and how many reads in a row before
    /// that one showed its mark in the same place.
    shown: Option<Box<AgentPage>>,
    still: usize,
    /// The name on the sub-agent's page that the key back was named on, and whether it went in.
    left: Option<(Option<String>, bool)>,
}

/// `key`, as often as it takes to pass `steps` rows.
fn times(key: SendRegionKey, steps: usize) -> StepKey {
    let presses = u8::try_from(steps).map_or(MAXIMUM_REGION_GATED_PRESSES, |steps| {
        steps.min(MAXIMUM_REGION_GATED_PRESSES)
    });
    match NonZeroU8::new(presses).filter(|presses| presses.get() > 1) {
        Some(presses) => StepKey::Times(key, presses),
        None => StepKey::Key(key),
    }
}

/// The choices of `page`, by their index in its rows.
fn choices(page: &AgentPage) -> Vec<usize> {
    (page.view.rows.iter().enumerate())
        .filter(|(_, row)| row.kind == AgentInterfaceRowKind::Choice)
        .map(|(at, _)| at)
        .collect()
}

/// The key that shows the rows after those `page` shows, or with `down` false the ones before.
fn turning(page: &AgentPage, down: bool) -> StepKey {
    let key = |forth, back| if down { forth } else { back };
    match page.paging {
        Paging::Arrows => StepKey::Key(key(SendRegionKey::Right, SendRegionKey::Left)),
        Paging::Keys => StepKey::Key(key(SendRegionKey::PageDown, SendRegionKey::PageUp)),
        Paging::Rows => {
            let choices = choices(page);
            let marked = (page.marked()).and_then(|row| choices.iter().position(|at| *at == row));
            let row = |row: u32| usize::try_from(row).unwrap_or(usize::MAX);
            let (first, last, total) = (page.view.window)
                .map_or((1, choices.len(), choices.len()), |window| {
                    (row(window.first), row(window.last), row(window.total))
                });
            // The mark leaves the rows shown at their end and goes on by as many, and not past the
            // last one, from where it may go on to the first.
            let shown = last - first + 1;
            let on = marked.map_or(0, |at| if down { choices.len() - 1 - at } else { at });
            let left = if down { total - last } else { first - 1 };
            times(
                key(SendRegionKey::Down, SendRegionKey::Up),
                on.saturating_add(shown.min(left)).max(1),
            )
        }
    }
}

/// The rows that decide on the key that leaves `page`: those that name its keys, and what it asks,
/// which its hints may not show.
pub(super) const fn leaving(page: &AgentPage) -> Anchor {
    if page.view.ask.is_some() {
        Anchor::Mark
    } else {
        Anchor::Hint
    }
}

/// Whether Enter on the choice `marked` of `page` does what its button `target` says. The mark never
/// goes to the button under a single list, whose choice goes on by itself.
fn goes_on(page: &AgentPage, marked: usize, target: usize) -> bool {
    let rows = &page.view.rows;
    let is = |at: usize, kind| rows[at].kind == kind;
    let buttons = (0..rows.len()).filter(|&at| is(at, AgentInterfaceRowKind::Button));
    is(marked, AgentInterfaceRowKind::Choice)
        && is(target, AgentInterfaceRowKind::Button)
        && buttons.count() == 1
        && rows.iter().all(|row| row.checked.is_none())
}

/// Whether the mark of `page` on its way from the row `marked` down to `target` would leave another
/// choice of a list chosen: over a page's buttons a list keeps the choice the mark left it on.
fn keeps_choice(page: &AgentPage, marked: usize, target: usize) -> bool {
    let rows = &page.view.rows;
    let button = |row: &AgentInterfaceRow| row.kind == AgentInterfaceRowKind::Button;
    rows.iter().any(button)
        && !button(&rows[marked])
        && rows[marked].checked.is_none()
        && (rows.get(marked..target).unwrap_or_default().iter())
            .any(|row| row.kind == AgentInterfaceRowKind::Text)
}

/// The key that brings the mark of `page` nearer to its row `target`: out of a list that keeps its
/// choice, to the target's line of the screen, or, among the rows beside each other in that line, to
/// the row. With it the row it reaches where the way there is longer than one goes at once.
fn toward(page: &AgentPage, marked: usize, target: usize) -> (StepKey, Option<usize>) {
    if keeps_choice(page, marked, target) {
        return (StepKey::Key(SendRegionKey::Tab), None);
    }
    let beside = page.lines.get(marked) == page.lines.get(target);
    let mut stops: Vec<usize> = (marked.min(target)..=marked.max(target))
        .filter(|&at| takes_mark(&page.view.rows[at]))
        .collect();
    if !beside {
        stops.dedup_by_key(|at| page.lines.get(*at));
    }
    if target < marked {
        stops.reverse();
    }
    let key = match (beside, target > marked) {
        (true, true) => SendRegionKey::Right,
        (true, false) => SendRegionKey::Left,
        (false, true) => SendRegionKey::Down,
        (false, false) => SendRegionKey::Up,
    };
    let leg = stops.get(usize::from(MAXIMUM_REGION_GATED_PRESSES));
    (times(key, stops.len().saturating_sub(1)), leg.copied())
}

impl Pages {
    pub(super) const fn new(title: String, deed: Deed) -> Self {
        Self {
            title,
            deed,
            last: None,
            before: None,
            going: None,
            keys: 0,
            vain: 0,
            round: None,
            shown: None,
            still: 0,
            left: None,
        }
    }

    /// The key named last may have gone in.
    pub(super) fn typed(&mut self) {
        if let Some((_, gone)) = &mut self.left {
            *gone = true;
        }
        let Some((key, page)) = self.going.take() else {
            return;
        };
        self.vain = self.in_vain(&page);
        self.last = Some(key);
        self.before = Some(page);
        self.keys += 1;
        self.shown = None;
        self.still = 0;
    }

    /// How many keys in a row, up to the last one, changed nothing on the page, now `page`.
    fn in_vain(&self, page: &AgentPage) -> usize {
        let same = (self.before.as_ref()).is_some_and(|before| before.stands(page));
        if same { self.vain + 1 } else { 0 }
    }

    fn go(&mut self, page: &AgentPage, key: StepKey, anchor: Anchor, going: Key) -> Move {
        if self.keys >= KEYS {
            return Move::Refuse(Stop::Unsupported);
        }
        let settles = !matches!(going, Key::Way | Key::Mark { .. });
        if !settles && self.in_vain(page) >= VAIN {
            return Move::Refuse(Stop::NoEffect);
        }
        self.going = Some((going, Box::new(page.clone())));
        Move::Press {
            key,
            anchor,
            settles,
        }
    }

    /// Whether the mark may still be on its way: agy draws it on every row it passes, so where it
    /// stands counts only where it was to go, or once it has stopped.
    const fn moving(&self) -> bool {
        matches!(self.last, Some(Key::Mark { .. })) && self.still < LOST
    }

    /// Whether one of several keys may still take the mark on from where it was to go.
    const fn passing(&self) -> bool {
        matches!(self.last, Some(Key::Mark { several: true, .. })) && self.still < STEADY
    }

    /// Whether the mark of `page` stands where the last keys were to leave it on a longer way.
    fn halfway(&self, page: &AgentPage) -> bool {
        matches!(self.last, Some(Key::Mark { leg, .. }) if leg.is_some() && leg == page.marked())
    }

    /// Takes the mark of `page` with `key` nearer to where the deed needs it, or to the row `leg` on
    /// the way there.
    fn bring(&mut self, page: &AgentPage, key: StepKey, leg: Option<usize>) -> Move {
        let (beside, several) = match &key {
            StepKey::Key(SendRegionKey::Left | SendRegionKey::Right) => (true, false),
            StepKey::Times(SendRegionKey::Left | SendRegionKey::Right, _) => (true, true),
            StepKey::Key(SendRegionKey::Up | SendRegionKey::Down) => (false, false),
            StepKey::Times(SendRegionKey::Up | SendRegionKey::Down, _) => (false, true),
            _ => return self.go(page, key, Anchor::Mark, Key::Way),
        };
        // It has reached the line once the way goes on along it.
        let short = matches!(self.last, Some(Key::Mark { beside: last, .. }) if last == beside);
        if self.passing() || short && self.moving() && !self.halfway(page) {
            return Move::Wait;
        }
        let several = several || short;
        let mark = Key::Mark {
            beside,
            several,
            leg,
        };
        self.go(page, key, Anchor::Mark, mark)
    }

    /// Whether `page` is the one the person acts on. A page may name itself after its tab.
    fn here(&self, page: &AgentPage) -> bool {
        let turned = matches!(self.deed, Deed::Tab(_))
            && self.before.as_ref().is_some_and(|before| {
                let labels = |page: &AgentPage| -> Vec<String> {
                    page.view.tabs.iter().map(|tab| tab.label.clone()).collect()
                };
                labels(before) == labels(page)
            });
        page.view.title == self.title || turned
    }

    /// Whether the key takes the conversation back to a message, which agy may fail to do once the
    /// page is gone.
    fn goes_back(&self) -> bool {
        matches!(&self.deed, Deed::Press { key, row: Some(_) } if key == "enter")
            && (self.before.as_ref())
                .is_some_and(|page| lists_messages(&page.view.title) && listed(page).is_some())
    }

    /// Goes back from the page `page` of a sub-agent to what it was opened from: nothing else on it
    /// takes a key of the person's.
    fn back_from(&mut self, page: &SubagentPage, seen: &Seen) -> Move {
        if let Some((left, true)) = &self.left {
            return match (*left == page.name, seen.reads < LOST) {
                (true, true) => Move::Wait,
                (true, false) => Move::Lose(Stop::NoEffect),
                (false, _) => Move::Done,
            };
        }
        let back = matches!(&self.deed, Deed::Press { key, row: None } if key == BACK);
        // While it asks, its key puts the options away.
        if !back || page.asks || page.name.as_deref().unwrap_or_default() != self.title {
            return Move::Refuse(Stop::StateChanged);
        }
        let Some(key) = page.back_key.as_deref().and_then(hinted) else {
            return Move::Refuse(Stop::Unsupported);
        };
        self.left = Some((page.name.clone(), false));
        Move::Press {
            key: StepKey::Key(key),
            anchor: Anchor::Hint,
            settles: true,
        }
    }

    pub(super) fn next(&mut self, seen: &Seen) -> Move {
        match (seen.surface, &self.left) {
            (Surface::Page(page), _) if self.last.is_none() => return self.back_from(page, seen),
            (_, Some((_, true))) => return Move::Done,
            _ => {}
        }
        let Surface::AgentPage(page) = seen.surface else {
            return match (seen.surface, self.last) {
                (Surface::Main(main), Some(Key::Settle)) if self.goes_back() => {
                    went_back(main, seen.reads)
                }
                (_, Some(Key::Settle | Key::Turn)) => Move::Done,
                _ => Move::Refuse(Stop::StateChanged),
            };
        };
        if (self.shown.as_ref()).is_some_and(|shown| shown.marks_alike(page)) {
            self.still += 1;
        } else {
            self.shown = Some(page.clone());
            self.still = 0;
        }
        if let Some(before) = &self.before {
            let waits = match self.last {
                Some(Key::Settle) => Some(before == page && seen.reads < QUIET),
                Some(Key::Turn) if before.marks_alike(page) => Some(seen.reads < QUIET),
                Some(Key::Turn) => Some(self.still < STEADY),
                _ => None,
            };
            if let Some(waits) = waits {
                return if waits { Move::Wait } else { Move::Done };
            }
            // A key that empties the field does no harm where the one before it still will.
            let emptying = self.last == Some(Key::Way) && matches!(self.deed, Deed::Fill { .. });
            let patience = if emptying { QUIET } else { LOST };
            if before.stands(page) && seen.reads < patience {
                return Move::Wait;
            }
        }
        if !self.here(page) {
            return Move::Refuse(Stop::StateChanged);
        }
        match &self.deed {
            Deed::Press { key, row } => {
                let (key, row) = (key.clone(), row.clone());
                self.press(page, &key, row)
            }
            Deed::Tab(tab) => {
                let tab = tab.clone();
                self.turn(page, &tab)
            }
            Deed::Fill { field, text } => match (field.clone(), text.clone()) {
                (Some(field), text) => self.fill_in(page, &field, text),
                (None, text) => self.fill(page, text, seen),
            },
        }
    }

    fn press(&mut self, page: &AgentPage, key: &str, row: Option<(String, usize)>) -> Move {
        let target = match row {
            Some((text, above)) => {
                let rows = &page.view.rows;
                let target = (0..rows.len())
                    .filter(|&at| takes_mark(&rows[at]) && rows[at].text == text)
                    .nth(above);
                match target {
                    None if self.moving() => return Move::Wait,
                    None => return Move::Refuse(Stop::StateChanged),
                    target => target,
                }
            }
            None => None,
        };
        if let Some(ask) = &page.view.ask {
            // Only an answer to what the person saw asked goes: about the same choice still.
            let about = ask.about.as_ref().and_then(|_| page.marked());
            return match hinted(key) {
                Some(_) if key == ask.yes && page.submit_focused == Some(false) => {
                    self.go(page, StepKey::Key(TO_SUBMIT), Anchor::Mark, Key::Way)
                }
                Some(answer) if about == target && (key == ask.yes || key == ask.no) => {
                    self.go(page, StepKey::Key(answer), Anchor::Mark, Key::Settle)
                }
                _ => Move::Refuse(Stop::StateChanged),
            };
        }
        if let Some(target) = target {
            if page.confined && !page.view.rows[target].nested {
                return self.back(page, Key::Way);
            }
            match page.marked() {
                None if self.moving() => return Move::Wait,
                None => return Move::Refuse(Stop::Unsupported),
                Some(marked) if marked != target && !goes_on(page, marked, target) => {
                    let (key, leg) = toward(page, marked, target);
                    return self.bring(page, key, leg);
                }
                Some(_) if self.passing() => return Move::Wait,
                Some(_) => {}
            }
        }
        if key == BEFORE || key == AFTER {
            let key = turning(page, key == AFTER);
            let going = match key {
                StepKey::Times(..) => Key::Turn,
                _ => Key::Settle,
            };
            return self.go(page, key, Anchor::Hint, going);
        }
        if key == BACK {
            return self.back(page, Key::Settle);
        }
        // The page still offers what the person chose. Its hints name what Enter does to the marked
        // row, and a button takes it too.
        let button = target
            .is_some_and(|target| page.view.rows[target].kind == AgentInterfaceRowKind::Button);
        let offered = page.view.actions.iter().any(|action| action.key == key);
        if !offered && !(button && key == "enter") {
            return Move::Refuse(Stop::StateChanged);
        }
        match hinted(key) {
            Some(key) => self.go(page, StepKey::Key(key), Anchor::Mark, Key::Settle),
            None => Move::Refuse(Stop::Unsupported),
        }
    }

    /// Closes what was opened last on `page`, or `page` itself.
    fn back(&mut self, page: &AgentPage, going: Key) -> Move {
        let Some(name) = &page.back_key else {
            return Move::Refuse(Stop::StateChanged);
        };
        match hinted(name) {
            Some(key) => self.go(page, StepKey::Key(key), leaving(page), going),
            None => Move::Refuse(Stop::Unsupported),
        }
    }

    fn turn(&mut self, page: &AgentPage, tab: &str) -> Move {
        let tabs = &page.view.tabs;
        let wanted = tabs.iter().position(|shown| shown.label == tab);
        let current = tabs.iter().position(|shown| shown.current);
        let key = match (wanted, current) {
            (None, _) => return Move::Refuse(Stop::StateChanged),
            (_, None) => return Move::Refuse(Stop::Unsupported),
            (Some(wanted), Some(current)) if wanted == current => return Move::Done,
            (Some(wanted), Some(current)) => match page.turns {
                Turns::Tab => SendRegionKey::Tab,
                Turns::Arrows if wanted > current => SendRegionKey::Right,
                Turns::Arrows => SendRegionKey::Left,
            },
        };
        self.go(page, StepKey::Key(key), Anchor::Hint, Key::Way)
    }

    /// Puts `text` in the field `named` of the page's form, to which the mark goes first.
    fn fill_in(&mut self, page: &AgentPage, named: &(String, usize), text: String) -> Move {
        let form = &page.view.form;
        let Some((marked, _)) = page.form_mark else {
            return Move::Refuse(Stop::StateChanged);
        };
        let (label, above) = named;
        let wanted = (0..form.len())
            .filter(|&at| form[at].label == *label)
            .nth(*above);
        let (key, steps) = match wanted {
            Some(wanted) if wanted > marked => (SendRegionKey::Down, wanted - marked),
            Some(wanted) => (SendRegionKey::Up, marked - wanted),
            None if self.moving() => return Move::Wait,
            None => {
                // The mark leaves the last field for the first one.
                if self.round.as_ref() == Some(&form[marked].label) {
                    return Move::Refuse(Stop::StateChanged);
                }
                self.round.get_or_insert_with(|| form[marked].label.clone());
                let key = StepKey::Key(SendRegionKey::Down);
                return self.go(page, key, Anchor::Mark, Key::Way);
            }
        };
        if steps > 0 {
            return self.bring(page, times(key, steps), None);
        }
        if self.passing() {
            return Move::Wait;
        }
        let field = &form[marked];
        let empty = field.text.is_empty() && !field.cut;
        if self.last == Some(Key::Paste) {
            // Of a text that takes several rows the field shows the last one, which may be empty.
            let shown = compact(&field.text);
            return if empty || !compact(&text).ends_with(&shown) {
                Move::Lose(Stop::NoEffect)
            } else {
                Move::Done
            };
        }
        match (empty, text.is_empty()) {
            (true, true) => Move::Done,
            (true, false) => self.go(page, StepKey::Paste(text), Anchor::Mark, Key::Paste),
            (false, _) => {
                let key = StepKey::Key(SendRegionKey::ControlU);
                self.go(page, key, Anchor::Mark, Key::Way)
            }
        }
    }

    fn fill(&mut self, page: &AgentPage, text: String, seen: &Seen) -> Move {
        let Some(field) = page.view.field.as_ref().filter(|field| field.fillable) else {
            return Move::Refuse(Stop::Unsupported);
        };
        let holds = compact(&field.text) == compact(&text);
        if holds || self.last == Some(Key::Paste) {
            // What no key took out of the field was its own text and not only an example.
            let kept = (self.before.iter())
                .flat_map(|before| &before.view.field)
                .any(|before| !before.text.is_empty() && field.text.starts_with(&before.text));
            // A field may show a long text in part.
            return if !holds && (kept || field.text.is_empty()) {
                Move::Lose(Stop::NoEffect)
            } else if page.submits && seen.surface == &Surface::AgentPage(Box::new(page.clone())) {
                self.go(
                    page,
                    StepKey::Key(SendRegionKey::Enter),
                    Anchor::Hint,
                    Key::Settle,
                )
            } else {
                Move::Done
            };
        }
        // A text that no key takes out of the field is an example agy draws in an empty one.
        let example = self.in_vain(page) >= VAIN && !text.is_empty();
        if field.text.is_empty() || example {
            self.go(page, StepKey::Paste(text), Anchor::Hint, Key::Paste)
        } else {
            self.go(
                page,
                StepKey::Key(SendRegionKey::ControlU),
                Anchor::Hint,
                Key::Way,
            )
        }
    }
}
