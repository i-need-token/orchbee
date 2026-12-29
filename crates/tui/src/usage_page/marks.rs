//! What is written below the curve: round times of the day, days, every other day, Mondays, or the
//! first days of months, as many of them as have room.

// module-layer: values

use super::count::{Curve, Date, MINUTES_A_DAY, MINUTES_AN_HOUR, Unit, day_start};

/// What a mark says of its minute.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Says {
    Time,
    Day,
    Month,
    Year,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Mark {
    /// The point of the curve it stands below.
    pub(crate) point: usize,
    pub(crate) minute: i64,
    pub(crate) says: Says,
}

const MINUTES_BETWEEN: [i64; 3] = [15, 30, 60];
const HOURS_BETWEEN: [i64; 5] = [1, 2, 3, 6, 12];
/// From so many hours on, only the days are named.
const MOST_HOURS: usize = 30;

/// The marks below `curve`, whose points stand `slot` columns apart; two of them stand `least` apart
/// at least.
pub(crate) fn marks(curve: &Curve, slot: f64, least: f64) -> Vec<Mark> {
    let says = says(curve, slot, least);
    let mut marks: Vec<Mark> = Vec::new();
    let mut before = None;
    for (point, bucket) in curve.buckets.iter().enumerate() {
        let minute = bucket.span.from;
        let Some(says) = says(minute, before.replace(minute)) else {
            continue;
        };
        let near = |mark: &Mark| (point - mark.point) as f64 * slot < least;
        if marks.last().is_some_and(near) {
            // The first week mostly shows no more than the end of its month, which gives way to the
            // next.
            if curve.unit != Unit::Week || !matches!(marks[..], [Mark { point: 0, .. }]) {
                continue;
            }
            marks.pop();
        }
        marks.push(Mark {
            point,
            minute,
            says,
        });
    }
    marks
}

/// What is said at a point from one minute on that follows one from another minute on.
fn says(curve: &Curve, slot: f64, least: f64) -> impl Fn(i64, Option<i64>) -> Option<Says> {
    let (unit, count) = (curve.unit, curve.buckets.len());
    let first = curve
        .buckets
        .first()
        .map_or(0, |bucket| day_start(bucket.span.from));
    // The shortest of `lengths` that leaves room for what is written.
    let every = |lengths: &[i64], one: i64| {
        let fits = |length: &&i64| (**length / one) as f64 * slot >= least;
        let longest = lengths.last().copied().unwrap_or(one);
        lengths.iter().find(fits).copied().unwrap_or(longest)
    };
    let minutes = match unit {
        Unit::Step => every(&MINUTES_BETWEEN, 5),
        _ => every(&HOURS_BETWEEN, 1) * MINUTES_AN_HOUR,
    };
    // Where the days have no room, every other one may.
    let days = [1, 2]
        .into_iter()
        .find(|days| f64::from(*days) * slot >= least);
    move |minute, before| match unit {
        Unit::Step => (minute % minutes == 0).then_some(Says::Time),
        Unit::Hour if count > MOST_HOURS => (minute == day_start(minute)).then_some(Says::Day),
        Unit::Hour if minute % minutes != 0 => None,
        Unit::Hour if minute % MINUTES_A_DAY == 0 && before.is_some() => Some(Says::Day),
        Unit::Hour => Some(Says::Time),
        Unit::Day => {
            let day = (day_start(minute) - first) / MINUTES_A_DAY;
            let is_said = days.map_or_else(
                || Date::of(minute).weekday == 0,
                |days| day % i64::from(days) == 0,
            );
            is_said.then_some(Says::Day)
        }
        Unit::Week | Unit::Month => {
            let month = Date::of(minute).month;
            if before.is_some_and(|before| Date::of(before).month == month) {
                None
            } else if month == 1 && before.is_some() {
                Some(Says::Year)
            } else {
                Some(Says::Month)
            }
        }
    }
}
