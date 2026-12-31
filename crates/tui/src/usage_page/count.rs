//! What a usage page counts: the rows of every machine's report, along what the person chose to see.
//! The rules are those of the web client's page, `workbench-usage-page/model`, so that both say the
//! same amounts.

// module-layer: values

mod accounts;
mod alike;
mod copies;
mod curve;
mod estimates;
mod filters;
mod lists;
mod model_name;
mod notes;
mod periods;
mod ranges;
mod series;
mod table;
mod view;

pub(crate) use accounts::{Account, Length, Pace, Window};
pub(crate) use curve::{Bucket, Curve, Cut, Stretch, Unit};
pub(crate) use filters::Filters;
use filters::Gate;
pub(crate) use lists::{Detail, List, ListKey, Row, Subject};
pub(crate) use notes::Note;
pub(crate) use periods::{
    DAYS_A_WEEK, Date, LocalTime, MINUTES_A_DAY, MINUTES_AN_HOUR, Span, TimeOfDay, clock_offsets,
    day_start, minute_of, minute_on_clock, step_end,
};
use ranges::Moment;
pub(crate) use ranges::{Place, Preset, Time};
pub(crate) use series::{Part, Series, Split};
pub use table::Source;
pub(crate) use table::{Dimension, Kind, Member, Table};
pub(crate) use view::{Metric, Summary, Sums};

use std::sync::Arc;

/// What a person chose to see.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct Choice {
    pub(crate) place: Place,
    pub(crate) metric: Metric,
    /// What the curve is divided by, where its parts add up.
    pub(crate) split: Split,
}

/// What there is to count, for one page.
#[derive(Clone, Debug)]
pub struct Question {
    pub(crate) sources: Vec<Source>,
    /// The instant it is, in Unix milliseconds, and its minute on the person's clock.
    pub(crate) now: u64,
    pub(crate) minute: i64,
    pub(crate) local: TimeOfDay,
    /// Whether every machine said all it knows. Until then nothing is said of a time before.
    pub(crate) complete: bool,
    /// Whether the person lets Orchbee show what their accounts may still use.
    pub(crate) limits: bool,
    pub(crate) choice: Choice,
}

impl Question {
    /// Whether `other` asks for the same amounts.
    pub(crate) fn same(&self, other: &Self) -> bool {
        self.minute == other.minute
            && self.complete == other.complete
            && self.limits == other.limits
            && self.choice == other.choice
            && same(&self.sources, &other.sources)
    }
}

/// Whether both are the same reports of the same machines.
fn same(sources: &[Source], others: &[Source]) -> bool {
    sources.len() == others.len()
        && sources.iter().zip(others).all(|(source, other)| {
            source.machine == other.machine && Arc::ptr_eq(&source.report, &other.report)
        })
}

/// What a page shows of its reports.
#[derive(Debug)]
pub struct Counted {
    pub(crate) question: Question,
    pub(crate) table: Arc<Table>,
    pub(crate) accounts: Vec<Account>,
    /// The time that is shown: the one the person chose, or the usual one before it where its
    /// account, or its cycle, is no longer known.
    pub(crate) time: Time,
    /// From when to when that goes, also where it lies ahead.
    pub(crate) span: Span,
    /// The place of the account that is shown alone.
    pub(crate) account: Option<usize>,
    pub(crate) summary: Summary,
    /// The time before and what that came to, where there is one to compare with.
    pub(crate) before: Option<(Span, Sums)>,
    pub(crate) series: Series,
    pub(crate) lists: Vec<List>,
    pub(crate) notes: Vec<Note>,
    /// The curve in the unit that suits the time, and in every coarser one.
    curves: Vec<Curve>,
    gate: Gate,
}

impl Counted {
    /// The curve where there is room for `most` points.
    pub(crate) fn curve(&self, most: usize) -> &Curve {
        self.curves
            .iter()
            .find(|curve| curve.buckets.len() <= most)
            .unwrap_or(&self.curves[self.curves.len() - 1])
    }

    /// What the points of `stretch` add up to.
    pub(crate) fn sums(&self, curve: &Curve, stretch: Stretch) -> Sums {
        if stretch.from == stretch.to {
            curve.buckets[stretch.from].sums
        } else if stretch == Stretch::between(0, curve.buckets.len() - 1) {
            self.summary.total.sums
        } else {
            self.table.sums(curve.span(stretch), &self.gate)
        }
    }

    /// Whether there may be more of the time shown before it, or after it.
    pub(crate) fn goes_on(&self, later: bool) -> bool {
        let now = self.question.minute;
        if later {
            self.span.to <= now
        } else {
            self.span.from > self.table.first(now)
        }
    }
}

/// Adds up reports. It keeps their table while the same reports are asked about.
#[derive(Default)]
pub struct Counter {
    sources: Vec<Source>,
    table: Arc<Table>,
}

impl Counter {
    pub fn count(&mut self, question: Question) -> Counted {
        if !same(&self.sources, &question.sources) {
            self.table = Arc::new(Table::of(&question.sources, &question.local));
            self.sources.clone_from(&question.sources);
        }
        let table = Arc::clone(&self.table);
        let now = question.minute;
        let first = table.first(now);
        let clock = accounts::Clock {
            now: question.now,
            local: &question.local,
        };
        let mut accounts = if question.limits {
            accounts::accounts(&question.sources, clock)
        } else {
            Vec::new()
        };
        let times = Moment {
            now,
            first,
            fine_from: table.fine_from,
            accounts: &[],
        };
        // What is not read yet is not what an account used.
        if question.complete {
            estimates::estimate(&mut accounts, &table, &times);
        }
        let moment = Moment {
            accounts: &accounts,
            ..times
        };
        let Choice {
            place,
            metric,
            split,
        } = &question.choice;
        let known = place.time.span(&moment);
        let place = if known.is_some() {
            place
        } else {
            place.usual()
        };
        let span = place.time.span(&moment).unwrap_or(Span {
            from: first,
            to: now,
        });
        let account = place.time.account();
        let account = accounts
            .iter()
            .position(|known| account == Some(known.key.as_str()));
        let filters = match account {
            Some(alone) => place
                .filters
                .with_only(Dimension::Account, &accounts[alone].members),
            None => place.filters.clone(),
        };
        let gate = Gate::of(&table, &filters);
        // What was not read yet has its room, so that the curve grows and does not stretch.
        let begun = if question.complete {
            first
        } else {
            first.min(span.from)
        };
        let shown = ranges::row_span(
            span,
            &Moment {
                first: begun,
                ..moment
            },
        );
        let summary = table.summary(shown, &gate, *metric);
        let before = question
            .complete
            .then(|| place.time.before(&moment))
            .flatten()
            .filter(|before| table.reaches_back(before.from, &gate))
            .map(|before| {
                let rows = ranges::row_span(before, &moment);
                (before, table.sums(rows, &gate))
            })
            .filter(|(_, sums)| sums.requests > 0.0);
        let series = Series::of(
            &table,
            *split,
            series::Shown {
                summary: &summary,
                gate: &gate,
                metric: *metric,
                recent: Preset::ThirtyDays.span(0, now, first),
            },
        );
        let all = matches!(
            place.time,
            Time::Preset {
                preset: Preset::All,
                ..
            }
        );
        let lists = lists::lists(lists::Shown {
            table: &table,
            summary: &summary,
            series: &series,
            chosen: &place.filters,
            metric: *metric,
            of_account: account.is_some(),
        });
        let notes = notes::notes(notes::Shown {
            table: &table,
            gate: &gate,
            summary: &summary,
            before: before.as_ref(),
            span,
            now,
            begins: all || !question.complete,
        });
        let curves = Curve::all(&table, shown, &gate, &series, *metric);
        let tokens: Vec<Option<f64>> = accounts
            .iter()
            .map(|account| {
                let only = Filters::default().with_only(Dimension::Account, &account.members);
                let rows = ranges::row_span(account.counted()?, &moment);
                Some(table.sums(rows, &Gate::of(&table, &only)).tokens)
            })
            .collect();
        let time = place.time.clone();
        for (account, tokens) in accounts.iter_mut().zip(tokens) {
            account.tokens = tokens;
        }
        Counted {
            question,
            table,
            accounts,
            time,
            span,
            account,
            summary,
            before,
            series,
            lists,
            notes,
            curves,
            gate,
        }
    }
}
