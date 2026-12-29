//! The usage page as this window shows it: what a person chose to see, where their keys act, and how
//! far the page is scrolled. What it shows comes from `count`, which adds up the machines' reports
//! away from drawing and input; the last count stands until the next one is there.

// module-layer: state

pub(crate) mod count;
pub(crate) mod keys;
pub(crate) mod layout;
pub(crate) mod marks;
pub(crate) mod quota;
mod reports;
#[cfg(test)]
pub(crate) mod test_support;
mod titles;
pub(crate) mod trend;

use std::collections::HashSet;
use std::rc::Rc;

use orchbee_workbench_protocol::WorkbenchContentId;

use count::{
    Choice, Curve, Dimension, Length, List, ListKey, Member, Metric, Preset, Row, Span, Split,
    Stretch, Subject, Time,
};
pub use count::{Counted, Counter, Question, Source};
use keys::{Command, Hint, HintLabel, hint};
use layout::{Block, Grid, Section, Shape, What, grid};
use quota::{Column, Order};
pub(crate) use reports::Reports;
pub(crate) use titles::Titles;

/// A page that a frame painted, and how.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Drawn {
    pub(crate) content: WorkbenchContentId,
    pub(crate) shape: Shape,
}

/// What a page is painted with.
#[derive(Clone, Copy)]
pub(crate) struct View<'a> {
    /// This window's part of it; none before its first frame.
    pub(crate) page: Option<&'a Page>,
    pub(crate) reports: &'a Reports,
    pub(crate) titles: &'a Titles,
    /// Whether it waited for its first amount or for a machine so long that it says so.
    pub(crate) waited: bool,
}

/// Where the keys act.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Stop {
    Curve,
    /// What an account may use in such a time, by its key.
    Allowance(String, Length),
    /// A row, by the key of its member.
    Row(ListKey, String),
    /// The line after a part of the page that shows all of it, or its first rows again.
    Fold(Section),
}

impl Stop {
    const fn section(&self) -> Option<Section> {
        match self {
            Self::Curve => None,
            Self::Allowance(..) => Some(Section::Quota),
            Self::Row(list, _) => Some(Section::List(*list)),
            Self::Fold(section) => Some(*section),
        }
    }
}

/// The points of the curve that the keys are at, by their minutes: the one they began at, and the one
/// they came to.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct Pointed {
    first: Span,
    at: Span,
}

/// A stop of the cursor, and where it stands.
struct Spot {
    stop: Stop,
    block: Block,
    /// Its row from the top of what scrolls.
    line: u16,
    /// Its place among those of one row.
    side: u16,
}

/// One page's own part in this window.
#[derive(Clone, Debug, Default)]
pub(crate) struct Page {
    choice: Choice,
    /// The order of the accounts.
    order: Order,
    /// None until there is something to stand on.
    cursor: Option<Stop>,
    /// Whether a person moved it or pressed what it is on. Until then it is on the first row, which
    /// is another one with each part of the first amounts.
    moved: bool,
    /// None while the cursor is elsewhere, or at the curve as a whole.
    pointed: Option<Pointed>,
    /// The parts of the page that show all their rows.
    open: HashSet<Section>,
    /// The first row that is seen.
    offset: u16,
    /// How the last frame laid the page out.
    shape: Shape,
    counted: Option<Rc<Counted>>,
}

impl Page {
    pub(crate) const fn choice(&self) -> &Choice {
        &self.choice
    }

    pub(crate) const fn order(&self) -> Order {
        self.order
    }

    pub(crate) fn counted(&self) -> Option<&Counted> {
        self.counted.as_deref()
    }

    /// Whether there is no amount to show.
    pub(crate) fn is_blank(&self) -> bool {
        self.counted()
            .is_none_or(|counted| counted.table.is_empty())
    }

    pub(crate) const fn cursor(&self) -> Option<&Stop> {
        self.cursor.as_ref()
    }

    /// Whether `section` shows all its rows.
    pub(crate) fn opened(&self, section: Section) -> bool {
        self.open.contains(&section)
    }

    pub(crate) const fn offset(&self) -> u16 {
        self.offset
    }

    /// Where the parts of the page stand in `shape`.
    pub(crate) fn grid(&self, shape: Shape) -> Grid {
        self.counted().map_or_else(Grid::default, |counted| {
            grid(counted, self.order, &self.open, shape)
        })
    }

    /// The points of `curve` that the keys are at.
    pub(crate) fn pointed(&self, curve: &Curve) -> Option<Stretch> {
        let Pointed { first, at } = self.pointed?;
        Some(Stretch::between(
            curve.point_at(first.from)?,
            curve.point_at(at.from)?,
        ))
    }

    /// The conversations the page names, whose titles it needs.
    pub(crate) fn conversations(&self) -> Vec<&Member> {
        let key = ListKey::Members(Dimension::Conversation);
        let (Some(counted), Some(list)) = (&self.counted, self.list(key)) else {
            return Vec::new();
        };
        let members = &counted.table.members[Dimension::Conversation];
        list.shown(self.opened(Section::List(key)))
            .filter_map(|row| match row.subject {
                Subject::Member(place) => members.get(place),
                _ => None,
            })
            .collect()
    }

    /// Whether `question` asks for other amounts than the page shows.
    pub(crate) fn owes(&self, question: &Question) -> bool {
        self.counted
            .as_ref()
            .is_none_or(|counted| !counted.question.same(question))
    }

    /// Shows `counted` from now on, with the cursor on what it stood on as far as that is there.
    pub(crate) fn take(&mut self, counted: Counted) {
        let row = self.row_of_cursor();
        self.counted = Some(Rc::new(counted));
        if !self.moved {
            self.cursor = None;
        }
        self.settle(row);
    }

    /// Takes how the last frame laid the page out.
    pub(crate) fn note_shown(&mut self, shape: Shape) {
        self.shape = shape;
        self.offset = self.offset.min(self.last_offset());
    }

    // What the page shows.

    pub(crate) fn show_time(&mut self, time: Time) {
        self.choice.place.show(time);
        self.pointed = None;
    }

    /// Shows one of the usual times, as it is now.
    pub(crate) fn show_preset(&mut self, preset: Preset) {
        self.show_time(Time::of(preset));
    }

    /// Shows the time before the one shown, or after it, where there may be more.
    pub(crate) fn step_time(&mut self, later: bool) {
        let Some(counted) = self
            .counted
            .as_ref()
            .filter(|counted| counted.goes_on(later))
        else {
            return;
        };
        let moved = counted.time.moved(later);
        self.show_time(moved);
    }

    /// Shows what was used while an account could use so much, or goes back where that is shown.
    pub(crate) fn show_cycle(&mut self, account: &str, length: Length) {
        let cycle = Time::Cycle {
            account: account.to_owned(),
            length,
            back: 0,
        };
        if self.choice.place.time == cycle {
            self.leave();
        } else {
            self.show_time(cycle);
        }
    }

    /// Goes back to the time before the one that is shown alone.
    pub(crate) fn leave(&mut self) {
        self.choice.place.leave();
        self.pointed = None;
    }

    pub(crate) const fn count_by(&mut self, metric: Metric) {
        self.choice.metric = metric;
    }

    /// The lists whose colors the curve can have, in the order of the page.
    pub(crate) fn splits(&self) -> Vec<Split> {
        let metric = self.choice.metric;
        self.counted
            .iter()
            .flat_map(|counted| &counted.lists)
            .map(|list| list.key.split())
            .filter(|split| split.adds_up(metric))
            .collect()
    }

    pub(crate) const fn divide(&mut self, split: Split) {
        self.choice.split = split;
    }

    /// Counts a member of `dimension` alone, together with others that were chosen, or no longer.
    pub(crate) fn toggle(&mut self, dimension: Dimension, key: &str) {
        self.choice.place.filters.toggle(dimension, key);
    }

    pub(crate) fn widen_all(&mut self) {
        self.choice.place.filters = count::Filters::default();
    }

    /// Orders the accounts by `column`, or the other way round where they are.
    pub(crate) fn sort(&mut self, column: Column) {
        self.order = self.order.pressed(column);
    }

    /// Does what a press on the point of `span` does: shows its time alone where that is a day or
    /// more, or else leaves the keys at it, until it is pressed again.
    pub(crate) fn press_point(&mut self, span: Span) {
        let point = Pointed {
            first: span,
            at: span,
        };
        let again = self.pointed == Some(point);
        self.pointed = (!again).then_some(point);
        self.move_to(Stop::Curve);
        self.pick();
    }

    /// Shows the time of the points that the keys are at. A single step or hour says nothing alone.
    fn pick(&mut self) {
        let Some((curve, stretch)) = self.held() else {
            return;
        };
        let several = stretch.from < stretch.to;
        if curve.buckets.len() > 1 && (several || curve.unit.opens_alone()) {
            let span = curve.span(stretch);
            self.choice.place.pick(span);
            self.pointed = None;
        }
    }

    // Where the cursor goes.

    /// Shows all rows of `section`, or its first ones again, with the cursor in it.
    pub(crate) fn fold(&mut self, section: Section) {
        if !self.folds(section) {
            return;
        }
        let within = self.cursor.as_ref().and_then(Stop::section) == Some(section);
        let row = if within {
            self.row_of_cursor()
        } else {
            // From the line after the first rows it goes to the first one that comes up.
            self.stops_of(section).len().saturating_sub(1)
        };
        if !self.open.remove(&section) {
            self.open.insert(section);
        }
        let stops = self.stops_of(section);
        self.move_to(stops.into_iter().nth(row).unwrap_or(Stop::Fold(section)));
        self.pointed = None;
        self.reveal();
    }

    /// Puts the cursor on `stop`, which a person pressed.
    pub(crate) fn select(&mut self, stop: Stop) {
        self.pointed = None;
        self.move_to(stop);
    }

    fn move_to(&mut self, stop: Stop) {
        self.cursor = Some(stop);
        self.moved = true;
    }

    /// Turns the page by `lines` without moving the cursor. Whether it had so far to go.
    pub(crate) fn scroll(&mut self, up: bool, lines: u16) -> bool {
        let before = self.offset;
        self.offset = if up {
            before.saturating_sub(lines)
        } else {
            before.saturating_add(lines).min(self.last_offset())
        };
        self.offset != before
    }

    /// Does what one of the page's own keys asks; the menu is the window's.
    pub(crate) fn command(&mut self, command: Command) {
        let at_curve = self.cursor == Some(Stop::Curve);
        match command {
            Command::Previous => self.step(false),
            Command::Next => self.step(true),
            Command::PagePrevious => self.turn(false),
            Command::PageNext => self.turn(true),
            Command::Left | Command::Right if !at_curve => {
                self.step_aside(command == Command::Right);
            }
            Command::Left | Command::ExtendLeft => self.point(false, command != Command::Left),
            Command::Right | Command::ExtendRight => self.point(true, command != Command::Right),
            Command::First | Command::Last if at_curve => {
                self.pointed = None;
                self.point(command == Command::First, false);
            }
            Command::First => {
                if let Some(first) = self.spots().into_iter().next() {
                    self.go(first.stop);
                }
            }
            Command::Last => {
                if let Some(last) = self.spots().pop() {
                    self.go(last.stop);
                }
                self.offset = self.last_offset();
            }
            Command::Press => self.press(),
            Command::Back if at_curve && self.pointed.is_some() => self.pointed = None,
            Command::Back => {
                self.choice.place.take_back();
                self.pointed = None;
            }
            Command::NextTime | Command::PreviousTime => {
                self.next_time(command == Command::NextTime);
            }
            Command::Earlier | Command::Later => self.step_time(command == Command::Later),
            Command::Metric => {
                self.count_by(after(&Metric::ALL, self.choice.metric, true));
            }
            Command::Split => {
                let splits = self.splits();
                if !splits.is_empty() {
                    self.divide(after(&splits, self.choice.split, true));
                }
            }
            Command::Sort => {
                if let Some(counted) = &self.counted {
                    self.order = self.order.next(counted);
                }
            }
            Command::Reverse => self.sort(self.order.by),
            Command::Fold => {
                if let Some(section) = self.cursor.as_ref().and_then(Stop::section) {
                    self.fold(section);
                }
            }
            Command::Menu => {}
        }
    }

    /// Shows the usual time after the one shown, or before it; from a time that is shown alone they
    /// go on where the person left them.
    fn next_time(&mut self, forward: bool) {
        let presets: Vec<Preset> = Preset::LAST.into_iter().chain(Preset::CALENDAR).collect();
        let usual = match self.choice.place.usual().time {
            Time::Preset { preset, .. } => preset,
            Time::Cycle { .. } | Time::Picked { .. } => Preset::default(),
        };
        self.show_preset(after(&presets, usual, forward));
    }

    /// The keys worth naming now, the ones a person needs first in front.
    pub(crate) fn hints(&self) -> Vec<Hint> {
        let folds = |section: Section| {
            self.folds(section).then(|| {
                if self.opened(section) {
                    HintLabel::ShowFewer
                } else {
                    HintLabel::ShowAll
                }
            })
        };
        let place = &self.choice.place;
        let (press, fold) = match &self.cursor {
            None | Some(Stop::Row(ListKey::Kinds, _)) => (None, None),
            Some(Stop::Curve) => {
                let opens = self.held().is_some_and(|(curve, stretch)| {
                    stretch.from < stretch.to || curve.unit.opens_alone()
                });
                (opens.then_some(HintLabel::ShowTime), None)
            }
            Some(Stop::Allowance(account, length)) => {
                let shown = matches!(&place.time, Time::Cycle { account: shown, length: of, back: 0 }
                    if shown == account && of == length);
                let label = if shown {
                    HintLabel::Back
                } else {
                    HintLabel::ShowTime
                };
                (Some(label), folds(Section::Quota))
            }
            Some(Stop::Row(list @ ListKey::Members(dimension), key)) => {
                let label = if place.filters.holds(*dimension, key) {
                    HintLabel::Unfilter
                } else {
                    HintLabel::Filter
                };
                (Some(label), folds(Section::List(*list)))
            }
            Some(Stop::Fold(section)) => (folds(*section), None),
        };
        let at_curve = self.cursor == Some(Stop::Curve);
        // One word for one thing: `Enter` already says what `Esc` would.
        let back = press != Some(HintLabel::Back)
            && (place.goes_back() || (at_curve && self.pointed.is_some()));
        let earlier = self.counted().is_some_and(|counted| counted.goes_on(false));
        let sorts = matches!(self.cursor, Some(Stop::Allowance(..)));
        [
            press.and_then(|label| hint(Command::Press, label)),
            at_curve
                .then(|| hint(Command::ExtendRight, HintLabel::Several))
                .flatten(),
            back.then(|| hint(Command::Back, HintLabel::Back)).flatten(),
            sorts
                .then(|| hint(Command::Sort, HintLabel::Sort))
                .flatten(),
            hint(Command::NextTime, HintLabel::Time),
            hint(Command::Metric, HintLabel::Metric),
            earlier
                .then(|| hint(Command::Earlier, HintLabel::Earlier))
                .flatten(),
            fold.and_then(|label| hint(Command::Fold, label)),
            hint(Command::Split, HintLabel::Split),
            hint(Command::Menu, HintLabel::Menu),
        ]
        .into_iter()
        .flatten()
        .collect()
    }

    fn list(&self, key: ListKey) -> Option<&List> {
        let counted = self.counted.as_ref()?;
        counted.lists.iter().find(|list| list.key == key)
    }

    /// Whether `section` has more rows than it shows at first.
    fn folds(&self, section: Section) -> bool {
        match section {
            Section::Quota => self.counted().is_some_and(quota::folds),
            Section::List(key) => self.list(key).is_some_and(List::folds),
        }
    }

    /// The curve as the last frame had room for it; none where nothing was used.
    fn curve(&self) -> Option<&Curve> {
        let counted = self.counted.as_ref()?;
        let used = counted.summary.total.sums.requests > 0.0;
        used.then(|| counted.curve(self.shape.points))
    }

    /// The curve with the points that the keys are at.
    fn held(&self) -> Option<(&Curve, Stretch)> {
        let curve = self.curve()?;
        Some((curve, self.pointed(curve)?))
    }

    /// Everything the cursor can stand on beside and below the curve, part by part.
    fn spots(&self) -> Vec<Spot> {
        let Some(counted) = &self.counted else {
            return Vec::new();
        };
        let mut spots = Vec::new();
        for block in self.grid(self.shape).blocks {
            let mut add = |stop: Stop, line: u16, side: u16| {
                spots.push(Spot {
                    stop,
                    block,
                    line,
                    side,
                });
            };
            match block.what {
                What::Quota => {
                    let open = self.opened(Section::Quota);
                    let shown = quota::shown(counted, self.order, open);
                    // Its heading and the heads of its columns stand above the accounts.
                    let mut line = block.top + 2;
                    for account in shown.into_iter().map(|place| &counted.accounts[place]) {
                        let opens = |length: Length| {
                            let window = account.window(length);
                            window.is_some_and(|window| window.span.is_some())
                        };
                        for (side, length) in (0..).zip([Length::Short, Length::Long]) {
                            // Without a place of its own the short one gives way to the other.
                            let seen =
                                length == Length::Long || self.shape.short || !opens(Length::Long);
                            if opens(length) && seen {
                                let stop = Stop::Allowance(account.key.clone(), length);
                                add(stop, line, side);
                            }
                        }
                        line += 1;
                    }
                    if quota::folds(counted) {
                        add(Stop::Fold(Section::Quota), line, 0);
                    }
                }
                What::List(at) => {
                    let list = &counted.lists[at];
                    let section = Section::List(list.key);
                    // The kinds of tokens only tell: no row narrows the page to one.
                    if let ListKey::Members(dimension) = list.key {
                        let members = &counted.table.members[dimension];
                        let rows = list.shown(self.opened(section));
                        for (line, row) in (block.top + 1..).zip(rows) {
                            if let Row {
                                subject: Subject::Member(place),
                                ..
                            } = row
                            {
                                let stop = Stop::Row(list.key, members[*place].key.clone());
                                add(stop, line, 0);
                            }
                        }
                    }
                    if list.folds() {
                        add(Stop::Fold(section), block.top + block.rows - 1, 0);
                    }
                }
            }
        }
        spots
    }

    fn stops_of(&self, section: Section) -> Vec<Stop> {
        self.spots()
            .into_iter()
            .map(|spot| spot.stop)
            .filter(|stop| stop.section() == Some(section))
            .collect()
    }

    /// The place of the cursor in its part of the page.
    fn row_of_cursor(&self) -> usize {
        let Some((cursor, section)) = self
            .cursor
            .as_ref()
            .and_then(|cursor| Some((cursor, cursor.section()?)))
        else {
            return 0;
        };
        self.stops_of(section)
            .iter()
            .position(|stop| stop == cursor)
            .unwrap_or_default()
    }

    /// Keeps the cursor on a stop after the page changed: where its own is gone, on the one at `row`
    /// of its part, else on the first there is.
    fn settle(&mut self, row: usize) {
        if self.cursor == Some(Stop::Curve) {
            if self.held().is_none() {
                self.pointed = None;
            }
            if self.curve().is_some() {
                return;
            }
            self.cursor = None;
        }
        let section = self.cursor.as_ref().and_then(Stop::section);
        let mut stops = section.map_or_else(Vec::new, |section| self.stops_of(section));
        if stops.iter().any(|stop| Some(stop) == self.cursor.as_ref()) {
            return;
        }
        self.cursor = if stops.is_empty() {
            self.spots().into_iter().next().map(|spot| spot.stop)
        } else {
            Some(stops.swap_remove(row.min(stops.len() - 1)))
        };
    }

    fn last_offset(&self) -> u16 {
        self.grid(self.shape)
            .bottom
            .saturating_add(self.shape.below)
            .saturating_sub(self.shape.height)
    }

    fn go(&mut self, stop: Stop) {
        self.select(stop);
        self.reveal();
    }

    /// Turns the page as little as it takes to see what the cursor stands on: with the heading above
    /// a first row, and with all that is above the first part.
    fn reveal(&mut self) {
        let spots = self.spots();
        let Some(spot) = spots
            .iter()
            .find(|spot| Some(&spot.stop) == self.cursor.as_ref())
        else {
            return;
        };
        let block = spot.block;
        let is_first = !spots
            .iter()
            .any(|other| other.block == block && other.line < spot.line);
        let top = if !is_first {
            spot.line
        } else if block.top <= self.shape.figure + 1 {
            0
        } else {
            block.top
        };
        let least = (spot.line + 1).saturating_sub(self.shape.height);
        self.offset = self.offset.min(top).max(least);
    }

    /// Goes to the next stop, down or up. After the last one the rest of the page still comes up.
    fn step(&mut self, down: bool) {
        let spots = self.spots();
        let here = spots
            .iter()
            .find(|spot| Some(&spot.stop) == self.cursor.as_ref());
        let next = match here {
            Some(here) => beyond(&spots, here, down),
            // The curve comes before all lists.
            None => spots.first().filter(|_| down),
        };
        match next.map(|spot| spot.stop.clone()) {
            Some(stop) => self.go(stop),
            None if down => self.offset = self.last_offset(),
            None => {
                self.enter_curve();
                self.offset = 0;
            }
        }
    }

    /// Goes about one page further in the same column.
    fn turn(&mut self, down: bool) {
        let spots = self.spots();
        let Some(here) = spots
            .iter()
            .find(|spot| Some(&spot.stop) == self.cursor.as_ref())
        else {
            return self.step(down);
        };
        let far = self.shape.height.saturating_sub(2).max(1);
        let within = spots.iter().filter(|spot| {
            (spot.block.x, spot.side) == (here.block.x, here.side)
                && spot.line.abs_diff(here.line) <= far
        });
        let next = if down {
            within.max_by_key(|spot| spot.line)
        } else {
            within.min_by_key(|spot| spot.line)
        };
        match next.filter(|spot| spot.line != here.line) {
            Some(spot) => {
                let stop = spot.stop.clone();
                self.go(stop);
            }
            None => self.step(down),
        }
    }

    /// Goes to what stands beside the cursor: the other allowance of the account, the list beside at
    /// the same height, or the curve.
    fn step_aside(&mut self, right: bool) {
        let spots = self.spots();
        let Some(here) = spots
            .iter()
            .find(|spot| Some(&spot.stop) == self.cursor.as_ref())
        else {
            return;
        };
        let at = |spot: &Spot| (spot.block.column, spot.side);
        let further = |spot: &&Spot| {
            if right {
                at(spot) > at(here)
            } else {
                at(spot) < at(here)
            }
        };
        let beside = spots
            .iter()
            .filter(|spot| spot.block.band == here.block.band)
            .filter(|spot| spot.block.what != here.block.what || spot.line == here.line)
            .filter(further)
            .min_by_key(|spot| {
                (
                    spot.block.column.abs_diff(here.block.column),
                    spot.line.abs_diff(here.line),
                )
            });
        match beside.map(|spot| spot.stop.clone()) {
            Some(stop) => self.go(stop),
            // The lists beside the curve have it on their left.
            None if !right && here.block.top < self.shape.figure && here.block.x > 0 => {
                self.enter_curve();
                self.offset = 0;
            }
            None => {}
        }
    }

    /// Goes to the last point of the curve, where there are any.
    fn enter_curve(&mut self) {
        if self.curve().is_some() {
            self.select(Stop::Curve);
            self.point(false, false);
        }
    }

    /// Goes to the point after the one the keys are at, or before it, together with those they were
    /// at when it `extends` them. From the curve as a whole it goes to the end that lies there.
    fn point(&mut self, right: bool, extends: bool) {
        let Some(curve) = self.curve().filter(|_| self.cursor == Some(Stop::Curve)) else {
            return;
        };
        let Some(last) = curve.buckets.len().checked_sub(1) else {
            return;
        };
        let held = self.pointed.and_then(|Pointed { first, at }| {
            Some((curve.point_at(first.from)?, curve.point_at(at.from)?))
        });
        let at = match held {
            Some((_, at)) if right => last.min(at + 1),
            Some((_, at)) => at.saturating_sub(1),
            None if right => 0,
            None => last,
        };
        let first = held.filter(|_| extends).map_or(at, |(first, _)| first);
        self.pointed = Some(Pointed {
            first: curve.buckets[first].span,
            at: curve.buckets[at].span,
        });
    }

    /// Does what a press on what the cursor stands on does.
    fn press(&mut self) {
        self.moved = true;
        match self.cursor.clone() {
            Some(Stop::Curve) => self.pick(),
            Some(Stop::Allowance(account, length)) => self.show_cycle(&account, length),
            Some(Stop::Row(ListKey::Members(dimension), key)) => self.toggle(dimension, &key),
            Some(Stop::Fold(section)) => self.fold(section),
            Some(Stop::Row(ListKey::Kinds, _)) | None => {}
        }
    }
}

/// The one of `all` after `one`, or before it, and from one end to the other.
fn after<T: Copy + PartialEq>(all: &[T], one: T, forward: bool) -> T {
    let step = if forward { 1 } else { all.len() - 1 };
    all.iter()
        .position(|other| *other == one)
        .map_or(all[0], |at| all[(at + step) % all.len()])
}

/// The next stop below or above `here`: in its own column of its band, else in what comes next, as
/// near to it as there is one.
fn beyond<'a>(spots: &'a [Spot], here: &Spot, down: bool) -> Option<&'a Spot> {
    let further = |one: u16, than: u16| if down { one > than } else { one < than };
    let near = |spot: &&Spot| {
        (
            spot.block.band.abs_diff(here.block.band),
            spot.block.column.abs_diff(here.block.column),
            spot.line.abs_diff(here.line),
            spot.side.abs_diff(here.side),
        )
    };
    let within = spots.iter().filter(|spot| {
        (spot.block.band, spot.block.column) == (here.block.band, here.block.column)
            && further(spot.line, here.line)
    });
    within.min_by_key(near).or_else(|| {
        let others = spots.iter();
        others
            .filter(|spot| further(spot.block.band, here.block.band))
            .min_by_key(near)
    })
}

#[cfg(test)]
mod tests;
