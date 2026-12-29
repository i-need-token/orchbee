//! How a number went: what the rows add up to in every step, hour, day, week or month of the time
//! shown.

use super::filters::Gate;
use super::periods::{
    DAYS_A_WEEK, MINUTES_A_DAY, MINUTES_AN_HOUR, STEP_MINUTES, Span, day_start, month_start,
    week_start,
};
use super::series::{Series, Split};
use super::table::{Dimension, Kind, Row, Table};
use super::view::{Metric, Sums};

/// What one point of the curve stands for, from the finest.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub(crate) enum Unit {
    Step,
    Hour,
    Day,
    Week,
    Month,
}

const STEPS_SHOWN: i64 = 60;
const DAYS_BY_HOUR: i64 = 3;
const DAYS_BY_DAY: i64 = 130;
const DAYS_BY_WEEK: i64 = 900;

impl Unit {
    const ALL: [Self; 5] = [Self::Step, Self::Hour, Self::Day, Self::Week, Self::Month];

    /// The unit whose points make a curve of `span`: enough to see its shape, few enough to point
    /// at.
    const fn of(span: Span, fine_from: i64) -> Self {
        let length = span.minutes();
        if length <= STEPS_SHOWN * STEP_MINUTES && span.from >= fine_from {
            Self::Step
        } else if length <= DAYS_BY_HOUR * MINUTES_A_DAY {
            Self::Hour
        } else if length <= DAYS_BY_DAY * MINUTES_A_DAY {
            Self::Day
        } else if length <= DAYS_BY_WEEK * MINUTES_A_DAY {
            Self::Week
        } else {
            Self::Month
        }
    }

    /// The first minute of the unit that `minute` is in.
    const fn start(self, minute: i64) -> i64 {
        match self {
            Self::Step => minute - minute.rem_euclid(STEP_MINUTES),
            Self::Hour => minute - minute.rem_euclid(MINUTES_AN_HOUR),
            Self::Day => day_start(minute),
            Self::Week => week_start(minute),
            Self::Month => month_start(minute, 0),
        }
    }

    /// The first minute of the unit after the one that starts at `start`.
    const fn next(self, start: i64) -> i64 {
        match self {
            Self::Step => start + STEP_MINUTES,
            Self::Hour => start + MINUTES_AN_HOUR,
            Self::Day => start + MINUTES_A_DAY,
            Self::Week => start + DAYS_A_WEEK * MINUTES_A_DAY,
            Self::Month => month_start(start, 1),
        }
    }

    /// Whether one of it is worth a page of its own.
    pub(crate) const fn opens_alone(self) -> bool {
        matches!(self, Self::Day | Self::Week | Self::Month)
    }
}

/// Which end of a unit the time shown does not reach.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Cut {
    Start,
    End,
}

/// One point of the curve.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Bucket {
    /// What the time shown has of its unit.
    pub(crate) span: Span,
    pub(crate) cut: Option<Cut>,
    pub(crate) sums: Sums,
}

/// Points side by side, by their places.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub(crate) struct Stretch {
    pub(crate) from: usize,
    /// Its last point.
    pub(crate) to: usize,
}

impl Stretch {
    /// The points from one to the other, whichever comes first.
    pub(crate) fn between(one: usize, other: usize) -> Self {
        Self {
            from: one.min(other),
            to: one.max(other),
        }
    }
}

#[derive(Debug)]
pub(crate) struct Curve {
    pub(crate) unit: Unit,
    pub(crate) buckets: Vec<Bucket>,
    /// How many parts there are.
    parts: usize,
    /// What each part comes to: by bucket, then part.
    amounts: Vec<f64>,
}

impl Curve {
    /// The curves of `span` in the unit that suits it and in every coarser one, for where there is
    /// less room.
    pub(super) fn all(
        table: &Table,
        span: Span,
        gate: &Gate,
        series: &Series,
        metric: Metric,
    ) -> Vec<Self> {
        let finest = Unit::of(span, table.fine_from);
        Unit::ALL[finest as usize..]
            .iter()
            .map(|unit| Self::of(table, *unit, span, gate, series, metric))
            .collect()
    }

    fn of(
        table: &Table,
        unit: Unit,
        span: Span,
        gate: &Gate,
        series: &Series,
        metric: Metric,
    ) -> Self {
        let mut buckets = Vec::new();
        let mut start = unit.start(span.from);
        while start < span.to {
            let end = unit.next(start);
            buckets.push(Bucket {
                span: Span {
                    from: start.max(span.from),
                    to: end.min(span.to),
                },
                cut: if start < span.from {
                    Some(Cut::Start)
                } else {
                    (end > span.to).then_some(Cut::End)
                },
                sums: Sums::default(),
            });
            start = end;
        }
        let parts = series.parts.len();
        let mut amounts = vec![0.0; buckets.len() * parts];
        // The bucket that each conversation was last met in, counted from 1.
        let mut met = vec![0; table.members[Dimension::Conversation].len()];
        let mut at = 0;
        for row in table.rows_in(span).iter().filter(|row| gate.lets(row)) {
            while row.minute >= buckets[at].span.to {
                at += 1;
            }
            let bucket = &mut buckets[at];
            let conversation = row.member[Dimension::Conversation];
            let first = met[conversation] != at + 1;
            met[conversation] = at + 1;
            bucket.sums.add(row);
            if first {
                bucket.sums.meet(table.folded(conversation));
            }
            let mut add = |place: usize, amount: f64| {
                if let Some(part) = series.part_of(place) {
                    amounts[at * parts + part] += amount;
                }
            };
            match series.split {
                Split::Members(dimension) => add(row.member[dimension], row.said(metric, first)),
                Split::Kinds => {
                    let of_kind = match metric {
                        Metric::Cost => &row.cost,
                        _ => &row.tokens,
                    };
                    for kind in Kind::COST {
                        add(kind as usize, of_kind[kind as usize]);
                    }
                }
            }
        }
        Self {
            unit,
            buckets,
            parts,
            amounts,
        }
    }

    /// What each part comes to at the point `point`.
    pub(crate) fn parts(&self, point: usize) -> &[f64] {
        &self.amounts[point * self.parts..(point + 1) * self.parts]
    }

    /// What the part `part` comes to at the points of `stretch`.
    pub(crate) fn part(&self, part: usize, stretch: Stretch) -> f64 {
        (stretch.from..=stretch.to)
            .map(|point| self.parts(point)[part])
            .sum()
    }

    /// The minutes that the points of `stretch` stand for.
    pub(crate) fn span(&self, stretch: Stretch) -> Span {
        Span {
            from: self.buckets[stretch.from].span.from,
            to: self.buckets[stretch.to].span.to,
        }
    }

    /// The point that `minute` belongs to.
    pub(crate) fn point_at(&self, minute: i64) -> Option<usize> {
        self.buckets
            .iter()
            .position(|bucket| bucket.span.holds(minute))
    }
}

impl Row {
    /// What it adds to `metric`, where it is the `first` of its conversation or not. The rate has no
    /// parts to add to.
    fn said(&self, metric: Metric, first: bool) -> f64 {
        match metric {
            Metric::Tokens => self.tokens.iter().sum(),
            Metric::Requests => self.requests,
            Metric::Cost => self.cost.iter().sum(),
            Metric::Conversations if first => 1.0,
            Metric::Conversations | Metric::CacheRate => 0.0,
        }
    }
}
