//! The page's amounts as the GUI writes them: three digits of a number of tokens, dollars and cents,
//! and shares. A number is rounded by the digits a person would write for it, half of a step up, as
//! `Intl` does it.

use super::Locale;
use crate::usage_page::count::{MINUTES_A_DAY, MINUTES_AN_HOUR, Metric, Span};

/// From this amount on, cents say nothing.
const WHOLE_DOLLARS: f64 = 100.0;
const CENT: f64 = 0.01;
const PERCENT: f64 = 0.01;
/// Averages of fewer requests than a hundred are told apart by tenths, and less than one is as good
/// as none.
const TENTH: f64 = 0.1;
/// Three digits tell amounts apart that are close, and every further one is noise.
const DIGITS: i32 = 3;
/// From this many times on, a number of times says more than a percentage.
const MANY_TIMES: f64 = 10.0;
/// A smaller change says nothing: half a percent, and of a rate a twentieth of a point.
const LEAST_CHANGE: f64 = PERCENT / 2.0;
const LEAST_POINTS: f64 = 0.05;

/// The digits of a number that is not negative, the first of them right behind a point which stands
/// `point` places too far left.
struct Decimal {
    digits: Vec<u8>,
    point: i32,
}

impl Decimal {
    fn of(value: f64) -> Self {
        let written = format!("{:e}", value.max(0.0));
        let (digits, power) = written.split_once('e').unwrap_or((&written, "0"));
        Self {
            digits: digits
                .bytes()
                .filter(u8::is_ascii_digit)
                .map(|digit| digit - b'0')
                .collect(),
            point: power.parse::<i32>().unwrap_or_default() + 1,
        }
    }

    /// Keeps its first `kept` digits, rounded.
    fn rounded(mut self, kept: i32) -> Self {
        let Ok(kept) = usize::try_from(kept) else {
            self.digits.clear();
            return self;
        };
        let up = self.digits.get(kept).is_some_and(|next| *next >= 5);
        self.digits.truncate(kept);
        if up {
            while self.digits.last() == Some(&9) {
                self.digits.pop();
            }
            match self.digits.last_mut() {
                Some(last) => *last += 1,
                None => {
                    self.digits.push(1);
                    self.point += 1;
                }
            }
        }
        self
    }

    /// Writes it with `places` digits behind the point, in groups of three before it.
    fn written(&self, places: i32) -> String {
        // The digit that counts tens to the power `power`.
        let digit = |power: i32| {
            let digit = usize::try_from(self.point - 1 - power)
                .ok()
                .and_then(|at| self.digits.get(at))
                .copied()
                .unwrap_or_default();
            char::from(b'0' + digit)
        };
        // Nothing is one zero, wherever its point stands.
        let whole = if self.digits.iter().all(|digit| *digit == 0) {
            1
        } else {
            self.point.max(1)
        };
        let mut text = String::new();
        for power in (0..whole).rev() {
            text.push(digit(power));
            if power > 0 && power % 3 == 0 {
                text.push(',');
            }
        }
        if places > 0 {
            text.push('.');
            text.extend((1..=places).map(|place| digit(-place)));
        }
        text
    }

    fn fixed(self, places: i32) -> String {
        let kept = self.point + places;
        self.rounded(kept).written(places)
    }
}

fn dollars(amount: f64, places: i32) -> String {
    format!("${}", Decimal::of(amount).fixed(places))
}

/// How a number compares with the one of the time before.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Change {
    pub(crate) rises: bool,
    /// By how much.
    pub(crate) by: String,
}

impl Locale {
    /// `amount` as the page counts `metric`. Amounts that stand together are written like the largest
    /// of them, `beside`, so that their digits line up.
    pub(crate) fn usage_amount(self, metric: Metric, amount: f64, beside: f64) -> String {
        match metric {
            Metric::Tokens => self.usage_tokens(amount),
            Metric::CacheRate => {
                let mut thousandths = Decimal::of(amount);
                thousandths.point += 2;
                format!("{}%", thousandths.fixed(1))
            }
            Metric::Requests | Metric::Conversations => self.usage_count(amount),
            Metric::Cost => self.usage_cost(amount, beside),
        }
    }

    pub(crate) fn usage_tokens(self, amount: f64) -> String {
        self.compact(amount)
    }

    /// `amount` of dollars, written like the largest of those it stands with, `beside`.
    pub(crate) fn usage_cost(self, amount: f64, beside: f64) -> String {
        let (places, least) = if beside >= WHOLE_DOLLARS {
            (0, 1.0)
        } else {
            (2, CENT)
        };
        if amount > 0.0 && amount < least / 2.0 {
            format!("<{}", dollars(least, places))
        } else {
            dollars(amount, places)
        }
    }

    /// A round amount beside the curve.
    pub(crate) fn usage_tick(self, metric: Metric, amount: f64) -> String {
        match metric {
            Metric::Cost => format!("${}", self.compact(amount)),
            Metric::CacheRate => self.usage_share(amount),
            Metric::Tokens | Metric::Requests | Metric::Conversations => self.compact(amount),
        }
    }

    /// What `metric` comes to for each day, hour or minute of `span`, by how long that is.
    pub(crate) fn usage_average(self, metric: Metric, amount: f64, span: Span) -> String {
        let length = span.minutes().max(1);
        let (minutes, unit) = if length > 2 * MINUTES_A_DAY {
            (MINUTES_A_DAY, ("day", "日均"))
        } else if length > 5 * MINUTES_AN_HOUR {
            (MINUTES_AN_HOUR, ("hour", "每小时"))
        } else {
            (1, ("min", "每分钟"))
        };
        let average = amount * minutes as f64 / length as f64;
        let average = match metric {
            Metric::Cost => self.usage_cost(average, average),
            Metric::Requests if average < TENTH => format!("<{TENTH}"),
            Metric::Requests if average < 100.0 => Decimal::of(average).fixed(1),
            _ => self.usage_tokens(average),
        };
        match self {
            Self::EnUs => format!("{average}/{}", unit.0),
            Self::ZhCn => format!("{} {average}", unit.1),
        }
    }

    /// How `amount` of `metric` compares with what the time before came to; nothing where the
    /// difference says nothing.
    pub(crate) fn usage_change(self, metric: Metric, amount: f64, before: f64) -> Option<Change> {
        if before == 0.0 {
            return None;
        }
        let (change, least) = if metric == Metric::CacheRate {
            ((amount - before) / PERCENT, LEAST_POINTS)
        } else {
            (amount / before - 1.0, LEAST_CHANGE)
        };
        if change.abs() < least {
            return None;
        }
        let by = if metric == Metric::CacheRate {
            let places = i32::from(change.abs() < 10.0);
            let points = Decimal::of(change.abs()).fixed(places);
            let points = points.strip_suffix(".0").unwrap_or(&points);
            match self {
                Self::EnUs => format!("{points} pts"),
                Self::ZhCn => format!("{points} 个百分点"),
            }
        } else if change >= MANY_TIMES {
            let times = self.usage_count(amount / before);
            match self {
                Self::EnUs => format!("{times}×"),
                Self::ZhCn => format!("{times} 倍"),
            }
        } else {
            self.usage_share(change.abs())
        };
        Some(Change {
            rises: change > 0.0,
            by,
        })
    }

    pub(crate) fn usage_share(self, share: f64) -> String {
        if share > 0.0 && share < PERCENT / 2.0 {
            return "<1%".to_owned();
        }
        let mut hundredths = Decimal::of(share);
        hundredths.point += 2;
        format!("{}%", hundredths.fixed(0))
    }

    pub(crate) fn usage_count(self, count: f64) -> String {
        Decimal::of(count).fixed(0)
    }

    /// `amount` in thousands, millions and so on, with as many digits as say something.
    fn compact(self, amount: f64) -> String {
        let units: &[(i32, &str)] = match self {
            Self::EnUs => &[(12, "T"), (9, "B"), (6, "M"), (3, "K"), (0, "")],
            Self::ZhCn => &[(12, "万亿"), (8, "亿"), (4, "万"), (0, "")],
        };
        let mut number = Decimal::of(amount).rounded(DIGITS);
        while number.digits.last() == Some(&0) {
            number.digits.pop();
        }
        // What is rounded up to a thousand is one of the next unit.
        let (power, unit) = units
            .iter()
            .find(|(power, _)| number.point > *power)
            .unwrap_or(&units[units.len() - 1]);
        number.point -= power;
        let length = i32::try_from(number.digits.len()).unwrap_or(DIGITS);
        let places = (length - number.point).max(0);
        // Four digits before the point stand without a comma.
        format!("{}{unit}", number.written(places).replace(',', ""))
    }
}
