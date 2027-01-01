//! The page's days and times, on the person's own clock: with the year where a day without it may be
//! mistaken, and the time of day in 24 hours, as everywhere in the terminal.

use super::Locale;
use crate::usage_page::count::{
    Bucket, Cut, DAYS_A_WEEK, Date, MINUTES_A_DAY, MINUTES_AN_HOUR, Span, Unit, day_start,
    minute_of, step_end,
};
use crate::usage_page::marks::{Mark, Says};

const MONTHS: [&str; 12] = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
];
/// So many letters of a month or a weekday stand for it.
const SHORT: usize = 3;
/// From Monday.
const WEEKDAYS: [(&str, &str); 7] = [
    ("Mon", "周一"),
    ("Tue", "周二"),
    ("Wed", "周三"),
    ("Thu", "周四"),
    ("Fri", "周五"),
    ("Sat", "周六"),
    ("Sun", "周日"),
];
/// A day so far away is told with its year.
const DAYS_OF_NO_DOUBT: i64 = 300;

fn month(date: Date) -> &'static str {
    usize::try_from(date.month - 1)
        .ok()
        .and_then(|at| MONTHS.get(at))
        .copied()
        .unwrap_or_default()
}

fn short_month(date: Date) -> &'static str {
    let name = month(date);
    name.get(..SHORT).unwrap_or(name)
}

fn time(minute: i64) -> String {
    let of_day = minute.rem_euclid(MINUTES_A_DAY);
    let (hour, minute) = (of_day / MINUTES_AN_HOUR, of_day % MINUTES_AN_HOUR);
    format!("{hour:02}:{minute:02}")
}

const fn far(minute: i64, now: i64) -> bool {
    (minute - now).abs() > DAYS_OF_NO_DOUBT * MINUTES_A_DAY
}

impl Locale {
    const fn usage_weekday(self, date: Date) -> &'static str {
        let (english, chinese) = WEEKDAYS[(date.weekday % DAYS_A_WEEK).unsigned_abs() as usize];
        match self {
            Self::EnUs => english,
            Self::ZhCn => chinese,
        }
    }

    /// From when to when `span` goes: by the day where its days are whole. It ends with `now` at
    /// last, and the day that goes on is a whole one.
    pub(crate) fn usage_span(self, span: Span, now: i64) -> String {
        let end = step_end(now);
        let shown = Span {
            from: span.from,
            to: span.to.min(end),
        };
        let whole = |minute: i64| day_start(minute) == minute;
        if whole(shown.from) && (whole(shown.to) || shown.to == end) {
            self.usage_days(shown, now)
        } else {
            self.usage_times(shown, now)
        }
    }

    /// The time that an allowance runs: its days, or its hours where it takes less than two.
    pub(crate) fn usage_cycle(self, span: Span, now: i64) -> String {
        if span.minutes() < 2 * MINUTES_A_DAY {
            self.usage_times(span, now)
        } else {
            self.usage_days(span, now)
        }
    }

    /// The days that `span` touches.
    pub(crate) fn usage_days(self, span: Span, now: i64) -> String {
        let (from, to) = (Date::of(span.from), Date::of(span.to - 1));
        let with_year = far(span.from, now);
        if from == to {
            return self.weekday_and_day(from, with_year);
        }
        match self {
            // The month and the year that both days share are said once.
            Self::EnUs if (from.year, from.month) == (to.year, to.month) => {
                let year = if with_year {
                    format!(", {}", to.year)
                } else {
                    String::new()
                };
                format!("{} {} – {}{year}", short_month(from), from.day, to.day)
            }
            Self::EnUs if with_year && from.year == to.year => {
                format!(
                    "{} – {}",
                    self.short_day(from, false),
                    self.short_day(to, true)
                )
            }
            _ => format!(
                "{} – {}",
                self.short_day(from, with_year),
                self.short_day(to, with_year)
            ),
        }
    }

    /// The minutes that `span` goes from and to, each with its day where they have two.
    fn usage_times(self, span: Span, now: i64) -> String {
        let with_year = far(span.from, now);
        let (from, to) = (Date::of(span.from), Date::of(span.to - 1));
        let until = if day_start(span.to) == span.to {
            "24:00".to_owned()
        } else {
            time(span.to)
        };
        let start = self.day_and_time(from, with_year, &time(span.from));
        if from == to {
            format!("{start} – {until}")
        } else {
            format!("{start} – {}", self.day_and_time(to, with_year, &until))
        }
    }

    /// What one point of the curve stands for.
    pub(crate) fn usage_bucket(self, unit: Unit, bucket: &Bucket, now: i64) -> String {
        let Bucket { span, cut, .. } = bucket;
        let date = Date::of(span.from);
        let day = match unit {
            Unit::Month => {
                return match self {
                    Self::EnUs => format!("{} {}", month(date), date.year),
                    Self::ZhCn => format!("{}年{}月", date.year, date.month),
                };
            }
            Unit::Week => return self.usage_days(*span, now),
            Unit::Hour | Unit::Step => return self.usage_times(*span, now),
            Unit::Day => self.weekday_and_day(date, far(span.from, now)),
        };
        match (self, cut) {
            (_, None) => day,
            (Self::EnUs, Some(Cut::Start)) => format!("{day}, from {}", time(span.from)),
            (Self::ZhCn, Some(Cut::Start)) => format!("{day}，{} 起", time(span.from)),
            (Self::EnUs, Some(Cut::End)) if span.to > now => format!("{day}, so far"),
            (Self::ZhCn, Some(Cut::End)) if span.to > now => format!("{day}，到现在"),
            (Self::EnUs, Some(Cut::End)) => format!("{day}, until {}", time(span.to)),
            (Self::ZhCn, Some(Cut::End)) => format!("{day}，到 {}", time(span.to)),
        }
    }

    fn weekday_and_day(self, date: Date, with_year: bool) -> String {
        let weekday = self.usage_weekday(date);
        match self {
            Self::EnUs => format!("{weekday}, {}", self.day(date, with_year)),
            Self::ZhCn => format!("{}{weekday}", self.day(date, with_year)),
        }
    }

    /// A day where it stands alone.
    fn day(self, date: Date, with_year: bool) -> String {
        match (self, with_year) {
            (Self::EnUs, _) => self.short_day(date, with_year),
            (Self::ZhCn, false) => format!("{}月{}日", date.month, date.day),
            (Self::ZhCn, true) => format!("{}年{}月{}日", date.year, date.month, date.day),
        }
    }

    /// A day as the ranges write it.
    fn short_day(self, date: Date, with_year: bool) -> String {
        let Date {
            year, month, day, ..
        } = date;
        match (self, with_year) {
            (Self::EnUs, false) => format!("{} {day}", short_month(date)),
            (Self::EnUs, true) => format!("{} {day}, {year}", short_month(date)),
            (Self::ZhCn, false) => format!("{month}/{day}"),
            (Self::ZhCn, true) => format!("{year}/{month}/{day}"),
        }
    }

    fn day_and_time(self, date: Date, with_year: bool, time: &str) -> String {
        let day = self.short_day(date, with_year);
        match self {
            Self::EnUs => format!("{day}, {time}"),
            Self::ZhCn => format!("{day} {time}"),
        }
    }

    /// The day of `minute`.
    pub(crate) fn usage_day(self, minute: i64, now: i64) -> String {
        self.day(Date::of(minute), far(minute, now))
    }

    /// What stands below the curve.
    pub(crate) fn usage_mark(self, mark: Mark) -> String {
        let date = Date::of(mark.minute);
        match (self, mark.says) {
            (_, Says::Time) => time(mark.minute),
            (_, Says::Day) => self.day(date, false),
            (Self::EnUs, Says::Month) => short_month(date).to_owned(),
            (Self::ZhCn, Says::Month) => format!("{}月", date.month),
            (Self::EnUs, Says::Year) => date.year.to_string(),
            (Self::ZhCn, Says::Year) => format!("{}年", date.year),
        }
    }

    /// When an allowance starts again: within a day how long that is, else its day.
    pub(crate) fn usage_reset(self, at: i64, now: i64) -> String {
        let left = (at - now).max(1);
        if left >= DAYS_A_WEEK * MINUTES_A_DAY {
            return self.usage_day(at, now);
        }
        if left >= MINUTES_A_DAY {
            return format!("{} {}", self.usage_weekday(Date::of(at)), time(at));
        }
        let (hours, minutes) = (left / MINUTES_AN_HOUR, left % MINUTES_AN_HOUR);
        match (self, hours, minutes) {
            (Self::EnUs, 0, _) => format!("in {minutes}m"),
            (Self::EnUs, _, 0) => format!("in {hours}h"),
            (Self::EnUs, _, _) => format!("in {hours}h {minutes}m"),
            (Self::ZhCn, 0, _) => format!("{minutes} 分钟后"),
            (Self::ZhCn, _, 0) => format!("{hours} 小时后"),
            (Self::ZhCn, _, _) => format!("{hours} 小时 {minutes} 分后"),
        }
    }

    /// When something happens: its time, after its day where that is not today.
    pub(crate) fn usage_moment(self, at: i64, now: i64) -> String {
        let clock = time(at);
        if day_start(at) == day_start(now) {
            return clock;
        }
        let day = self.usage_day(at, now);
        match self {
            Self::EnUs => format!("{day}, {clock}"),
            Self::ZhCn => format!("{day} {clock}"),
        }
    }

    /// When an Agent was told something: within an hour how long ago, else its time or its day.
    pub(crate) fn usage_told(self, at: i64, now: i64) -> String {
        let ago = (now - at).max(1);
        if ago < MINUTES_AN_HOUR {
            return match self {
                Self::EnUs => format!("{ago}m ago"),
                Self::ZhCn => format!("{ago} 分钟前"),
            };
        }
        if at >= day_start(now) {
            time(at)
        } else {
            self.usage_day(at, now)
        }
    }

    /// How long an allowance of `minutes` runs before it starts again.
    pub(crate) fn usage_length(self, minutes: i64) -> String {
        let (length, english, chinese) = if minutes < MINUTES_A_DAY {
            (MINUTES_AN_HOUR, "hour", "小时")
        } else {
            (MINUTES_A_DAY, "day", "天")
        };
        let count = self.usage_count(minutes as f64 / length as f64);
        match self {
            Self::EnUs if minutes == length => format!("{count} {english}"),
            Self::EnUs => format!("{count} {english}s"),
            Self::ZhCn => format!("{count} {chinese}"),
        }
    }

    /// The day `day`, written as `YYYY-MM-DD`; as it is where it is none.
    pub(super) fn usage_long_date(self, day: &str) -> String {
        let mut parts = day.splitn(3, '-').map(str::parse::<i64>);
        let (Some(Ok(year)), Some(Ok(month_of_year)), Some(Ok(day_of_month))) =
            (parts.next(), parts.next(), parts.next())
        else {
            return crate::terminal_text::sanitize_terminal_text(day).into_owned();
        };
        let date = Date::of(minute_of(year, month_of_year, day_of_month));
        match self {
            Self::EnUs => format!("{} {}, {}", month(date), date.day, date.year),
            Self::ZhCn => self.day(date, true),
        }
    }
}
