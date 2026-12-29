//! The times a person can look at: up to now, of the calendar, the cycles of an account and what
//! they pick themselves, and the way back from one to the time before it.

use super::accounts::{Account, Length};
use super::filters::Filters;
use super::periods::{
    DAYS_A_WEEK, Date, MINUTES_A_DAY, MINUTES_AN_HOUR, STEP_MINUTES, Span, day_start, month_start,
    months_before, step_end, week_start,
};

/// The usual times.
#[derive(Clone, Copy, Debug, Default, Eq, Hash, PartialEq)]
pub(crate) enum Preset {
    OneHour,
    OneDay,
    SevenDays,
    #[default]
    ThirtyDays,
    ThreeMonths,
    OneYear,
    Today,
    Week,
    Month,
    Quarter,
    Year,
    /// Everything since the first record.
    All,
}

impl Preset {
    /// Those up to now.
    pub(crate) const LAST: [Self; 6] = [
        Self::OneHour,
        Self::OneDay,
        Self::SevenDays,
        Self::ThirtyDays,
        Self::ThreeMonths,
        Self::OneYear,
    ];
    /// Those that the calendar draws, and all there is.
    pub(crate) const CALENDAR: [Self; 6] = [
        Self::Today,
        Self::Week,
        Self::Month,
        Self::Quarter,
        Self::Year,
        Self::All,
    ];

    /// The time that lies `back` times its own length before the one at `now`.
    pub(super) fn span(self, back: i64, now: i64, first: i64) -> Span {
        let tomorrow = day_start(now) + MINUTES_A_DAY;
        let up_to = |to: i64, length: i64| Span {
            from: to - (back + 1) * length,
            to: to - back * length,
        };
        let months_up_to_now = |months: i64| Span {
            from: months_before(tomorrow, months * (back + 1)),
            to: months_before(tomorrow, months * back),
        };
        // The months of a quarter or a year stay together.
        let of_calendar = |months: i64| {
            let into = (Date::of(now).month - 1) % months;
            let from = month_start(now, -into - back * months);
            Span {
                from,
                to: month_start(from, months),
            }
        };
        match self {
            Self::OneHour => up_to(step_end(now), MINUTES_AN_HOUR),
            Self::OneDay => up_to(step_end(now), MINUTES_A_DAY),
            Self::Today => up_to(tomorrow, MINUTES_A_DAY),
            Self::SevenDays => up_to(tomorrow, 7 * MINUTES_A_DAY),
            Self::ThirtyDays => up_to(tomorrow, 30 * MINUTES_A_DAY),
            Self::ThreeMonths => months_up_to_now(3),
            Self::OneYear => months_up_to_now(12),
            Self::Week => {
                let week = DAYS_A_WEEK * MINUTES_A_DAY;
                up_to(week_start(now) + week, week)
            }
            Self::Month => of_calendar(1),
            Self::Quarter => of_calendar(3),
            Self::Year => of_calendar(12),
            Self::All => Span {
                from: day_start(first.min(now)),
                to: tomorrow,
            },
        }
    }
}

/// The time a page shows. `back` is how many times its own length earlier it is than now.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Time {
    Preset {
        preset: Preset,
        back: i64,
    },
    /// The time in which an account may use so much.
    Cycle {
        account: String,
        length: Length,
        back: i64,
    },
    /// What the person picked, of the one account that was shown alone then, or of all.
    Picked {
        account: Option<String>,
        span: Span,
    },
}

impl Default for Time {
    fn default() -> Self {
        Self::of(Preset::default())
    }
}

/// What a time is worked out from.
#[derive(Clone, Copy, Debug)]
pub(super) struct Moment<'a> {
    /// The minute it is on the person's clock.
    pub(super) now: i64,
    /// The first minute of all there is.
    pub(super) first: i64,
    /// The first minute whose rows are of five minutes; those before it are of whole hours.
    pub(super) fine_from: i64,
    pub(super) accounts: &'a [Account],
}

impl Time {
    pub(crate) const fn of(preset: Preset) -> Self {
        Self::Preset { preset, back: 0 }
    }

    /// The key of the account that is shown alone.
    pub(crate) fn account(&self) -> Option<&str> {
        match self {
            Self::Preset { .. } => None,
            Self::Cycle { account, .. } => Some(account),
            Self::Picked { account, .. } => account.as_deref(),
        }
    }

    /// The time before this one, or after it.
    pub(crate) fn moved(&self, later: bool) -> Self {
        let by = if later { 1 } else { -1 };
        let mut moved = self.clone();
        match &mut moved {
            Self::Preset { back, .. } | Self::Cycle { back, .. } => *back -= by,
            Self::Picked { span, .. } => *span = span.moved(by * span.minutes()),
        }
        moved
    }

    /// The minutes it stands for; `None` for the cycle of an account that is no longer known.
    pub(super) fn span(&self, moment: &Moment<'_>) -> Option<Span> {
        let known = |key: &str| moment.accounts.iter().find(|account| account.key == key);
        match self {
            Self::Preset { preset, back } => Some(preset.span(*back, moment.now, moment.first)),
            Self::Cycle {
                account,
                length,
                back,
            } => {
                let cycle = known(account)?.window(*length)?.span?;
                Some(cycle.moved(-back * cycle.minutes()))
            }
            Self::Picked { account, span } => {
                let known = account.as_deref().is_none_or(|key| known(key).is_some());
                known.then_some(*span)
            }
        }
    }

    /// The time before this one, as long as what has gone of it, so that a day that is not over is
    /// not compared with a whole one.
    pub(super) fn before(&self, moment: &Moment<'_>) -> Option<Span> {
        let all = matches!(
            self,
            Self::Preset {
                preset: Preset::All,
                ..
            }
        );
        let span = self.span(moment).filter(|_| !all)?;
        let before = self.moved(false).span(moment)?;
        let gone = span.to.min(step_end(moment.now)) - span.from;
        Some(Span {
            from: before.from,
            to: if span.to > moment.now {
                before.to.min(before.from + gone)
            } else {
                before.to
            },
        })
    }
}

/// `span` as far as the rows can tell it: its ends lie where rows begin, so that no row counts in two
/// times that follow each other, and nothing lies before the first record or after now.
pub(super) fn row_span(span: Span, moment: &Moment<'_>) -> Span {
    let aligned = |minute: i64| {
        let row = if minute < moment.fine_from {
            MINUTES_AN_HOUR
        } else {
            STEP_MINUTES
        };
        minute - minute.rem_euclid(row)
    };
    let from = aligned(span.from).max(day_start(moment.first));
    Span {
        from,
        to: aligned(span.to).min(step_end(moment.now)).max(from),
    }
}

/// Where a page stands, and where it goes back to.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct Place {
    pub(crate) time: Time,
    pub(crate) filters: Filters,
    /// Nothing where there is nothing further back.
    before: Option<Box<Self>>,
}

impl Place {
    /// The nearest of the usual times that led here, which may be this one.
    pub(crate) fn usual(&self) -> &Self {
        match &self.before {
            Some(before) if !matches!(self.time, Time::Preset { .. }) => before.usual(),
            _ => self,
        }
    }

    /// Shows `time`. An account that is now shown alone is counted whole, and the way back leads to
    /// what was shown before; one cycle after another takes its place, and so does one pick.
    pub(crate) fn show(&mut self, time: Time) {
        let apart = time
            .account()
            .is_some_and(|account| self.time.account() != Some(account));
        let before = match (&time, &self.time) {
            (Time::Preset { .. }, _) => None,
            (Time::Cycle { .. }, Time::Cycle { .. })
            | (Time::Picked { .. }, Time::Picked { .. }) => self.before.take(),
            (Time::Picked { .. }, _) => Some(Box::new(self.clone())),
            (Time::Cycle { .. }, _) => Some(Box::new(self.usual().clone())),
        };
        if apart {
            self.filters = Filters::default();
        }
        self.before = before;
        self.time = time;
    }

    /// Shows `span` alone, of the account that is.
    pub(crate) fn pick(&mut self, span: Span) {
        let account = self.time.account().map(str::to_owned);
        self.show(Time::Picked { account, span });
    }

    /// Goes back to the time before the one that is shown. What was chosen meanwhile stays, unless
    /// an account was shown alone.
    pub(crate) fn leave(&mut self) {
        let Some(before) = self.before.take() else {
            return;
        };
        let filters = std::mem::take(&mut self.filters);
        let same = before.time.account() == self.time.account();
        *self = *before;
        if same {
            self.filters = filters;
        }
    }

    /// Whether there is something to take back.
    pub(crate) const fn goes_back(&self) -> bool {
        self.before.is_some() || !self.filters.is_empty()
    }

    /// Takes back the last thing that was chosen: a filter since the time is shown, then that time,
    /// then what was chosen before it.
    pub(crate) fn take_back(&mut self) {
        let since = self.before.as_ref().is_none_or(|before| {
            let kept = before.time.account() == self.time.account();
            let last = self.filters.chosen().last();
            last.is_some_and(|last| !kept || !before.filters.chosen().contains(last))
        });
        if since {
            self.filters.take_back();
        } else {
            self.leave();
        }
    }
}
