//! The Ports & Processes page as this window shows it. The content holds the category and the
//! Server what is listed; this holds the window's own part: the cursor, the order, the folds, the
//! filter, the scroll and what became of each action, and the rows they make of the last report.
//! A row keeps its place and the cursor its service or process while the list changes around them.

// module-layer: state

mod keys;
mod order;
mod question;
mod rows;
pub(crate) mod values;

use std::collections::{HashMap, HashSet};
use std::time::Duration;

use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    ProcessesFailure, ProcessesMachineState, ProcessesReport, ProcessesView, WorkbenchContentId,
    WorkbenchMachineId, WorkbenchPlacement, WorkbenchWorkspaceId,
};
use ratatui::layout::Rect;

pub(crate) use keys::{Command, binding_for, command, connect_key, filter_key, hints};
use order::{Order, Wish};
pub use question::QuestionToken;
pub(crate) use question::{Ending, EndsWith, Question};
use values::{Act, Body, Listed, Names, Outcome, Row, RowKey, Sort};

use crate::terminal_text::line_editor::{LengthLimit, LineEditor, LineKey};

/// The longest filter: longer than any port, program or title a person looks for.
const FILTER_LIMIT: LengthLimit = LengthLimit::Scalars(128);

/// A machine's first reading usually arrives before this; only a later one is worth a sentence.
const READING_SHOWN: Duration = Duration::from_secs(1);

/// How long what was told to end has to leave the list before its row says it still runs: the five
/// seconds its machine lets it end by itself, and the reading after it was made to.
const ENDING: Duration = Duration::from_secs(9);

/// How long the ordered rows stay where they are after a person last did something with the list,
/// so that nothing moves away under a hand.
const HELD: Duration = Duration::from_secs(3);

/// A page a frame painted.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Drawn {
    pub(crate) content: WorkbenchContentId,
    /// The cells of its list's rows.
    pub(crate) list: Rect,
    /// The machine its first notice offers to connect, and what that takes.
    pub(crate) connect: Option<Connect>,
}

/// A machine that a page offers to connect, by what the person read there.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Connect {
    pub(crate) machine: WorkbenchMachineId,
    pub(crate) action: crate::machine_settings::Action,
}

/// Where a person is in one category.
#[derive(Clone, Debug, Default)]
struct Place {
    cursor: Option<RowKey>,
    /// A person put the cursor there.
    placed: bool,
    offset: usize,
    /// The filter as it stands.
    filter: String,
}

/// An action on a row that has not settled.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Doing {
    /// Told to end; `Some` once the answer came.
    Ending(Act, Option<Instant>),
    Failed(Act, ProcessesFailure),
}

/// What [`Page::refresh`] reads the rows from.
#[derive(Clone, Copy)]
pub(crate) struct Source<'a> {
    pub(crate) report: Option<&'a ProcessesReport>,
    pub(crate) names: &'a Names,
    /// The Workspace the page sits in.
    pub(crate) home: Option<&'a WorkbenchWorkspaceId>,
    /// A row's menu or a question about one is open.
    pub(crate) engaged: bool,
    pub(crate) now: Instant,
    /// Unix milliseconds, against which a start time becomes a running time.
    pub(crate) unix: Option<u64>,
}

/// One page's own part in this window.
#[derive(Clone, Debug, Default)]
pub(crate) struct Page {
    view: ProcessesView,
    ports: Place,
    processes: Place,
    sort: Sort,
    /// Against the direction `sort` has at first.
    reversed: bool,
    order: Order,
    /// The folds a person opened.
    unfolded: HashSet<RowKey>,
    /// The folds a person closed under the filter, which opens every one.
    closed: HashSet<RowKey>,
    /// The filter while it is typed.
    draft: Option<LineEditor>,
    /// The filter changed, and what it finds is not listed yet.
    sought: bool,
    /// When a person last did something with the list.
    touched: Option<Instant>,
    doing: HashMap<RowKey, Doing>,
    /// Since when each machine's first reading has been awaited.
    unread: Vec<(WorkbenchPlacement, Instant)>,
    /// A machine was read since the category came up, so an empty list says that nothing runs. A
    /// machine whose other programs are read for the first time counts as unread again.
    known: bool,
    /// The cells the last frame showed the rows in.
    shown: Rect,
    listed: Listed,
}

impl Page {
    pub(crate) const fn view(&self) -> ProcessesView {
        self.view
    }

    pub(crate) const fn listed(&self) -> &Listed {
        &self.listed
    }

    pub(crate) const fn sort(&self) -> Sort {
        self.sort
    }

    /// Whether the largest or latest by [`Self::sort`] stands first.
    pub(crate) const fn descends(&self) -> bool {
        self.sort.descends(self.reversed)
    }

    const fn place(&self) -> &Place {
        match self.view {
            ProcessesView::Ports => &self.ports,
            ProcessesView::Processes => &self.processes,
        }
    }

    const fn place_mut(&mut self) -> &mut Place {
        match self.view {
            ProcessesView::Ports => &mut self.ports,
            ProcessesView::Processes => &mut self.processes,
        }
    }

    /// The first row the list shows.
    pub(crate) fn offset(&self) -> usize {
        self.place().offset
    }

    pub(crate) fn cursor(&self) -> Option<&RowKey> {
        self.place().cursor.as_ref()
    }

    /// The row the cursor stands on.
    pub(crate) fn selected(&self) -> Option<&Row> {
        self.row(self.cursor()?)
    }

    pub(crate) fn row(&self, key: &RowKey) -> Option<&Row> {
        self.listed.rows.iter().find(|row| row.key == *key)
    }

    /// The filter as it is typed, else as it stands.
    pub(crate) fn filter(&self) -> &str {
        self.draft
            .as_ref()
            .map_or(&self.place().filter, LineEditor::text)
    }

    /// The editor of the filter while it is typed.
    pub(crate) const fn draft(&self) -> Option<&LineEditor> {
        self.draft.as_ref()
    }

    fn filtering(&self) -> bool {
        !self.filter().trim().is_empty()
    }

    /// Where the last frame showed the row of `key`: its first cell of text.
    pub(crate) fn shown_at(&self, key: &RowKey) -> Option<(u16, u16)> {
        let at = self.listed.rows.iter().position(|row| row.key == *key)?;
        let line = u16::try_from(at.checked_sub(self.offset())?).ok()?;
        let list = self.shown;
        (line < list.height).then_some((list.x.saturating_add(3), list.y + line))
    }

    fn height(&self) -> usize {
        usize::from(self.shown.height)
    }

    /// Whether the programs that are no service have to be read.
    pub(crate) fn wants_others(&self) -> bool {
        self.view == ProcessesView::Ports
            && (self.filtering() || self.unfolded.contains(&RowKey::Others))
    }

    /// The cells the last frame showed the rows in, which decide how far a page step goes. Fewer of
    /// them, as when a notice comes up below the list, never hide the cursor. Whether that moved
    /// the list.
    pub(crate) fn note_shown(&mut self, list: Rect) -> bool {
        let at = self.position(self.cursor()).filter(|at| self.shows(*at));
        self.shown = list;
        let last = self.listed.rows.len().saturating_sub(self.height());
        let offset = if self.listed.rows.is_empty() {
            self.offset()
        } else {
            self.offset().min(last)
        };
        self.place_mut().offset = offset;
        if let Some(at) = at.filter(|at| !self.shows(*at)) {
            self.reveal(at);
        }
        self.offset() != offset
    }

    /// Whether the last frame had cells for row `at`.
    fn shows(&self, at: usize) -> bool {
        (self.offset()..self.offset() + self.height()).contains(&at)
    }

    fn position(&self, key: Option<&RowKey>) -> Option<usize> {
        let key = key?;
        self.listed.rows.iter().position(|row| row.key == *key)
    }

    /// A person did something with the list, or moved the pointer over it.
    pub(crate) const fn touch(&mut self, now: Instant) {
        self.touched = Some(now);
    }

    /// Lists `source` again. Whether anything the page shows changed.
    pub(crate) fn refresh(&mut self, view: ProcessesView, source: Source<'_>) -> bool {
        let before = (self.view, self.offset(), self.cursor().cloned());
        let report = source.report.filter(|report| report.view() == view);
        // A list that was not on screen comes up in order: nothing of it can move under a hand.
        if self.view != view || report.is_none() {
            self.order = Order::default();
        }
        if self.view != view {
            self.keep_filter();
            self.view = view;
            self.unread.clear();
        }
        self.note_unread(report, source.now);
        if source.engaged {
            self.touch(source.now);
        }
        if let Some(ProcessesReport::Processes { terminals, .. }) = report {
            let wish = Wish {
                sort: self.sort,
                reversed: self.reversed,
                held: self.held_until().is_some_and(|until| source.now < until),
            };
            self.order.settle(terminals, source.names, wish);
        }
        let listed = rows::list(self, report, source);
        let changed = listed != self.listed;
        let old = std::mem::replace(&mut self.listed, listed);
        // Until a report comes there is nothing the cursor could stand on, so it waits where it is.
        if report.is_some() && (changed || self.sought || before.0 != view) {
            self.settle_place(&old.rows, before.0 == view);
            self.sought = false;
        }
        self.forget_settled(report.is_some(), source.now);
        changed || before != (self.view, self.offset(), self.cursor().cloned())
    }

    /// Remembers since when each machine is read for the first time. Without a report, that is this
    /// computer, which every report names.
    fn note_unread(&mut self, report: Option<&ProcessesReport>, now: Instant) {
        self.known = report.is_some_and(|report| {
            self.known
                || report
                    .machines()
                    .iter()
                    .any(|machine| machine.state == ProcessesMachineState::Current {})
        });
        let unread: Vec<WorkbenchPlacement> = report.map_or_else(
            || vec![WorkbenchPlacement::Local],
            |report| {
                report
                    .machines()
                    .iter()
                    .filter(|machine| machine.state == ProcessesMachineState::Reading {})
                    .map(|machine| machine.machine.clone())
                    .collect()
            },
        );
        self.unread = unread
            .into_iter()
            .map(|machine| {
                let since = self
                    .unread
                    .iter()
                    .find(|(known, _)| *known == machine)
                    .map_or(now, |(_, since)| *since);
                (machine, since)
            })
            .collect();
    }

    /// Keeps the cursor on what it stood on, and the list where it was, after the rows changed from
    /// `old`; `same_view` is whether those are rows of the category shown now.
    fn settle_place(&mut self, old: &[Row], same_view: bool) {
        let rows = &self.listed.rows;
        let height = self.height();
        let find = |key: &RowKey| rows.iter().position(|row| row.key == *key);
        // The row itself, else the nearest one after it that is still there, else one before it.
        let survivor = |key: &RowKey| {
            find(key).or_else(|| {
                let at = old.iter().position(|row| row.key == *key)?;
                old[at + 1..]
                    .iter()
                    .chain(old[..at].iter().rev())
                    .filter(|row| row.key.selectable())
                    .find_map(|row| find(&row.key))
            })
        };
        let place = self.place();
        // Until a person moves it, the cursor of the ordered list stands on whatever is first, and
        // that of the ports leaves the last heading for the first service.
        let follows = place.placed
            || self.view == ProcessesView::Ports && place.cursor != Some(RowKey::Others);
        let cursor = place
            .cursor
            .as_ref()
            .filter(|_| follows)
            .and_then(|key| {
                if self.sought {
                    find(key)
                } else {
                    survivor(key)
                }
            })
            .or_else(|| self.first_found());
        let visible = same_view
            && place.placed
            && place.cursor.as_ref().is_some_and(|key| {
                old.iter()
                    .position(|row| row.key == *key)
                    .is_some_and(|at| (place.offset..place.offset + height).contains(&at))
            });
        let offset = if place.offset == 0 || !same_view {
            place.offset
        } else {
            // As many of the rows that stay are above the first shown one as were before.
            let above = old[..place.offset.min(old.len())]
                .iter()
                .filter(|row| find(&row.key).is_some())
                .count();
            rows.iter()
                .enumerate()
                .filter(|(_, row)| old.iter().any(|old| old.key == row.key))
                .nth(above)
                .map_or(rows.len(), |(at, _)| at)
        };
        let cursor = cursor.map(|at| (at, rows[at].key.clone()));
        let last = rows.len().saturating_sub(height);
        // While the filter is typed, the keyboard is not in the list.
        let shows_cursor = self.draft.is_none() && (visible || self.sought);
        let place = self.place_mut();
        place.offset = offset.min(last);
        place.placed &= cursor.is_some();
        let at = cursor.as_ref().map(|(at, _)| *at);
        place.cursor = cursor.map(|(_, key)| key);
        if shows_cursor && let Some(at) = at {
            self.reveal(at);
        }
    }

    /// The row a person means first: under a filter, a program it found rather than the heading that
    /// folds it.
    fn first_found(&self) -> Option<usize> {
        let mut found = self
            .listed
            .rows
            .iter()
            .enumerate()
            .filter(|(_, row)| row.key.selectable());
        let (first, row) = found.next()?;
        let heads = self.filtering() && row.key == RowKey::Others;
        Some(found.next().filter(|_| heads).map_or(first, |(at, _)| at))
    }

    /// Scrolls no further than it takes to show row `at` with the lines below it, and with the
    /// heading it stands under when that is the line above it.
    fn reveal(&mut self, at: usize) {
        let height = self.height().max(1);
        let rows = &self.listed.rows;
        let end = at
            + rows[at..]
                .iter()
                .take_while(|row| *row.key.owner() == rows[at].key)
                .count();
        let top = at
            .checked_sub(1)
            .filter(|above| {
                end - above <= height
                    && matches!(
                        rows[*above].key,
                        RowKey::Workspace(_) | RowKey::Forwards | RowKey::Others
                    )
            })
            .unwrap_or(at);
        let place = self.place_mut();
        if top < place.offset {
            place.offset = top;
        } else if end > place.offset + height {
            place.offset = (end - height).min(at);
        }
    }

    /// Ends what the list no longer names, and what had its time to end.
    fn forget_settled(&mut self, listed: bool, now: Instant) {
        let rows = &self.listed.rows;
        self.doing.retain(|key, doing| {
            let there = rows.iter().any(|row| row.key == *key);
            match doing {
                // The row may only be filtered out or folded away while its end is awaited.
                Doing::Ending(_, Some(at)) => there || now.saturating_duration_since(*at) < ENDING,
                Doing::Ending(_, None) => true,
                Doing::Failed(..) => there || !listed,
            }
        });
    }

    /// What ends the row of `key` now.
    fn ending(&self, key: &RowKey, now: Instant) -> Option<Act> {
        match self.doing.get(key)? {
            Doing::Ending(act, _) if self.outcome(key, now).is_none() => Some(*act),
            _ => None,
        }
    }

    /// What became of the last action on the row of `key`.
    fn outcome(&self, key: &RowKey, now: Instant) -> Option<Outcome> {
        match self.doing.get(key)? {
            Doing::Ending(_, Some(at)) if now.saturating_duration_since(*at) >= ENDING => {
                Some(Outcome::StillRunning)
            }
            Doing::Ending(..) => None,
            Doing::Failed(act, failure) => Some(Outcome::Failed(*act, *failure)),
        }
    }

    /// When the ordered rows may move again.
    fn held_until(&self) -> Option<Instant> {
        self.touched
            .filter(|_| self.view == ProcessesView::Processes)
            .map(|touched| touched + HELD)
    }

    /// The row was told to end by `act`, and nothing answered yet.
    pub(crate) fn note_ending(&mut self, key: RowKey, act: Act) {
        self.doing.insert(key, Doing::Ending(act, None));
    }

    /// The machine ended it, or gives it a moment to leave: the list says when it is gone.
    pub(crate) fn note_ended(&mut self, key: &RowKey, now: Instant) {
        if let Some(Doing::Ending(_, answered)) = self.doing.get_mut(key) {
            *answered = Some(now);
        }
    }

    /// `act` failed on the row.
    pub(crate) fn note_failed(&mut self, key: RowKey, act: Act, failure: ProcessesFailure) {
        self.doing.insert(key, Doing::Failed(act, failure));
    }

    /// The action on the row came to nothing worth saying.
    pub(crate) fn forget_action(&mut self, key: &RowKey) {
        self.doing.remove(key);
    }

    /// What came of an action is said until the person's next one.
    pub(crate) fn dismiss_outcomes(&mut self, now: Instant) {
        self.doing.retain(|_, doing| match doing {
            Doing::Ending(_, Some(at)) => now.saturating_duration_since(*at) < ENDING,
            Doing::Ending(_, None) => true,
            Doing::Failed(..) => false,
        });
    }

    /// The requests this window waited for went with its connection: the list says what came of
    /// them.
    pub(crate) fn connection_replaced(&mut self, now: Instant) {
        for doing in self.doing.values_mut() {
            if let Doing::Ending(_, answered) = doing {
                answered.get_or_insert(now);
            }
        }
    }

    /// When the page next changes by itself, short of a running time.
    pub(crate) fn deadline(&self, now: Instant) -> Option<Instant> {
        let ending = self.doing.values().filter_map(|doing| match doing {
            Doing::Ending(_, Some(at)) => Some(*at + ENDING),
            Doing::Ending(_, None) | Doing::Failed(..) => None,
        });
        let reading = self.unread.iter().map(|(_, since)| *since + READING_SHOWN);
        ending
            .chain(reading)
            .chain(self.held_until())
            .filter(|at| *at > now)
            .min()
    }

    fn reading_shown(&self, machine: &WorkbenchPlacement, now: Instant) -> bool {
        self.unread.iter().any(|(unread, since)| {
            unread == machine && now.saturating_duration_since(*since) >= READING_SHOWN
        })
    }

    /// Moves the cursor `steps` rows down, or up for a negative number, over the rows it stops on.
    pub(crate) fn step(&mut self, steps: isize) {
        let selectable: Vec<usize> = self
            .listed
            .rows
            .iter()
            .enumerate()
            .filter(|(_, row)| row.key.selectable())
            .map(|(at, _)| at)
            .collect();
        let Some(last) = selectable.len().checked_sub(1) else {
            return;
        };
        let at = self
            .cursor()
            .and_then(|key| {
                selectable
                    .iter()
                    .position(|at| self.listed.rows[*at].key == *key)
            })
            .map_or(0, |at| at.saturating_add_signed(steps).min(last));
        self.stand_on(selectable[at]);
    }

    /// The page step of the last frame: its height less the row that stays in view.
    pub(crate) fn page_step(&self) -> isize {
        isize::try_from(self.height().saturating_sub(1).max(1)).unwrap_or(1)
    }

    pub(crate) fn first(&mut self) {
        self.step(isize::MIN);
        self.place_mut().offset = 0;
    }

    pub(crate) fn last(&mut self) {
        self.step(isize::MAX);
    }

    fn stand_on(&mut self, at: usize) {
        let key = self.listed.rows[at].key.clone();
        let place = self.place_mut();
        place.cursor = Some(key);
        place.placed = true;
        self.reveal(at);
    }

    /// Puts the cursor on the row of `key`, as a press on it does. Whether the row is there.
    pub(crate) fn select(&mut self, key: &RowKey) -> bool {
        let Some(at) = self.position(Some(key)) else {
            return false;
        };
        if !key.selectable() {
            return false;
        }
        self.stand_on(at);
        true
    }

    /// Scrolls the list alone: the cursor keeps its row. Whether it moved.
    pub(crate) fn scroll(&mut self, up: bool, lines: usize) -> bool {
        let last = self.listed.rows.len().saturating_sub(self.height());
        let place = self.place_mut();
        let offset = if up {
            place.offset.saturating_sub(lines)
        } else {
            place.offset.saturating_add(lines).min(last)
        };
        std::mem::replace(&mut place.offset, offset) != offset
    }

    /// Whether the row of `key` folds, and is open.
    pub(crate) fn fold(&self, key: &RowKey) -> Option<bool> {
        matches!(key, RowKey::Others | RowKey::Terminal(_)).then(|| {
            // What a filter finds shows whether or not a person opened its fold.
            if self.filtering() {
                !self.closed.contains(key)
            } else {
                self.unfolded.contains(key)
            }
        })
    }

    /// Opens or closes the fold of `key`. Whether it changed.
    pub(crate) fn set_fold(&mut self, key: &RowKey, open: bool) -> bool {
        if self.fold(key).is_none_or(|now| now == open) {
            return false;
        }
        let (folds, holds) = if self.filtering() {
            (&mut self.closed, !open)
        } else {
            (&mut self.unfolded, open)
        };
        if holds {
            folds.insert(key.clone());
        } else {
            folds.remove(key);
        }
        true
    }

    /// The row whose fold holds the row of `key`.
    pub(crate) fn enclosing(&self, key: &RowKey) -> Option<RowKey> {
        match self.row(key).map(|row| &row.body)? {
            Body::Process(process) => Some(RowKey::Terminal(process.terminal.clone())),
            Body::Other(_) => Some(RowKey::Others),
            _ => None,
        }
    }

    /// Orders the list by `sort`, or the other way round where it already is, at once.
    pub(crate) fn sort_by(&mut self, sort: Sort) {
        self.reversed = self.sort == sort && !self.reversed;
        self.sort = sort;
        self.order = Order::default();
    }

    pub(crate) fn sort_next(&mut self) {
        self.sort_by(self.sort.next());
    }

    pub(crate) fn reverse(&mut self) {
        self.sort_by(self.sort);
    }

    /// Starts typing the filter, from the one that stands.
    pub(crate) fn edit_filter(&mut self) {
        if self.draft.is_none() {
            let filter = self.place().filter.clone();
            self.draft = Some(LineEditor::new(filter, FILTER_LIMIT));
        }
    }

    /// Ends typing; the filter stays as typed, and the list goes to its cursor.
    pub(crate) fn keep_filter(&mut self) {
        if let Some(draft) = self.draft.take() {
            self.place_mut().filter = draft.text().trim().to_owned();
            if let Some(at) = self.position(self.cursor()) {
                self.reveal(at);
            }
        }
    }

    /// Ends typing at the first thing the filter found.
    pub(crate) fn enter_found(&mut self) {
        self.keep_filter();
        self.place_mut().offset = 0;
        if let Some(at) = self.first_found() {
            self.stand_on(at);
        }
    }

    /// Ends typing and the filter with it. The row a person chose among what it found stays in
    /// view, so its fold opens. Whether there was a filter.
    pub(crate) fn clear_filter(&mut self) -> bool {
        let fold = self
            .cursor()
            .filter(|_| self.filtering() && self.draft.is_none() && self.place().placed)
            .and_then(|key| self.enclosing(key));
        self.unfolded.extend(fold);
        let typed = self.draft.take().is_some();
        let stood = !std::mem::take(&mut self.place_mut().filter).is_empty();
        if typed || stood {
            self.filter_changed();
        }
        typed || stood
    }

    /// Another filter finds other rows, which show from the first; what a person closed under the
    /// one before opens again.
    fn filter_changed(&mut self) {
        self.closed.clear();
        self.place_mut().offset = 0;
        self.sought = true;
    }

    /// One editing key of the filter; one that does not fit leaves it as it was.
    pub(crate) fn type_key(&mut self, event: crate::client_view::KeyEvent) {
        use crate::client_view::{KeyCode, Modifiers};
        let Some(draft) = &mut self.draft else {
            return;
        };
        let before = draft.text().to_owned();
        let _moved = if let Some(key) = LineKey::for_key(event) {
            draft.apply(key).unwrap_or(false)
        } else {
            match (event.code, event.mods) {
                (KeyCode::Backspace, Modifiers::NONE) => draft.backspace(),
                (KeyCode::Delete, Modifiers::NONE) => draft.delete(),
                (KeyCode::Left, Modifiers::NONE) => draft.left(),
                (KeyCode::Right, Modifiers::NONE) => draft.right(),
                (KeyCode::Home, Modifiers::NONE) => draft.home(),
                (KeyCode::End, Modifiers::NONE) => draft.end(),
                (KeyCode::Space, Modifiers::NONE) => draft.insert(" ").is_ok(),
                (KeyCode::Char(character), mods)
                    if !(mods.ctrl || mods.alt || mods.super_ || character.is_control()) =>
                {
                    draft.insert(&character.to_string()).is_ok()
                }
                _ => false,
            }
        };
        if draft.text() != before {
            self.filter_changed();
        }
    }

    /// Puts pasted text into the filter, whole or not at all.
    pub(crate) fn paste(&mut self, text: &str) {
        let line = crate::terminal_text::sanitize_terminal_text(text.trim());
        if self
            .draft
            .as_mut()
            .is_some_and(|draft| draft.insert(&line).is_ok())
        {
            self.filter_changed();
        }
    }
}

#[cfg(test)]
mod tests;
