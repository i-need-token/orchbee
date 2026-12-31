//! What each account may still use, and from when to when. An Agent writes down what its provider
//! told it, so one word may be days old, and another may hold for another machine as well.

use std::collections::BTreeMap;

use orchbee_files_protocol::{UsageAccount, UsageLimits, UsageWindow};
use orchbee_workbench_protocol::WorkbenchPlacement;

use super::periods::{LocalTime, MINUTE_MILLISECONDS, MINUTES_A_DAY, Span, minute_on_clock};
use super::table::{KnownAccount, Source, account_key, known_accounts};

/// Which of the two allowances of an account.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum Length {
    /// Of a day at most.
    Short,
    Long,
}

/// A time in which an account may use so much.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Window {
    /// How long it lasts, where the provider says.
    pub(crate) minutes: Option<i64>,
    /// From when to when it runs, on the person's clock; nothing while nobody knows.
    pub(crate) span: Option<Span>,
    /// The share used, from 0 to 1; nothing where no word says so.
    pub(crate) used: Option<f64>,
    /// Whether `used` was not told but worked out from an earlier window that was used up.
    pub(crate) estimated: bool,
    /// The times it was used up, oldest first, each until then.
    pub(crate) reached: Vec<Span>,
}

/// How the use of an allowance stands.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Pace {
    /// It lasts, for all anyone knows.
    Even,
    /// If it goes on as it did, it is used up well before it starts again.
    Ahead,
    /// Little of it is left.
    Scarce,
}

impl Window {
    /// How its use stands at `now` by what was `told` then, both on the person's clock.
    pub(crate) fn pace(&self, told: Option<i64>, now: i64) -> Pace {
        /// Below a tenth left, a person may want to change their plans.
        const SCARCE: f64 = 0.9;
        /// Too little of its time says nothing of the pace, and neither does a word that is older
        /// than that share of it, or than a day.
        const TELLS: f64 = 0.1;
        /// An allowance that would last until about its end is used evenly.
        const EVEN: f64 = 0.05;
        let used = self.used.unwrap_or_default();
        if used >= SCARCE {
            return Pace::Scarce;
        }
        let Some(span) = self.span.filter(|_| used > 0.0) else {
            return Pace::Even;
        };
        let (gone, length) = ((now - span.from) as f64, span.minutes() as f64);
        let holds = (length * TELLS).min(MINUTES_A_DAY as f64);
        let old = told.is_some_and(|told| (now - told) as f64 > holds);
        let lasts = gone / used > length * (1.0 - EVEN);
        if old || lasts || gone < length * TELLS {
            Pace::Even
        } else {
            Pace::Ahead
        }
    }
}

/// What one account may still use.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Account {
    pub(crate) key: String,
    pub(crate) agent: String,
    /// The folder of the account.
    pub(crate) name: String,
    /// The machine it is used on: this computer if it is one of several, else one of them.
    pub(crate) machine: WorkbenchPlacement,
    /// The models its windows are for, when they are not for all.
    pub(crate) models: Option<String>,
    pub(crate) plan: Option<String>,
    /// When its Agent was last told how much is used, in Unix milliseconds; nothing if it never was.
    pub(crate) told: Option<u64>,
    /// The fuller one of the windows of at most a day.
    pub(crate) short: Option<Window>,
    /// The fuller one of the longer windows.
    pub(crate) long: Option<Window>,
    /// The keys of the table's accounts that use it: a folder on each of the machines.
    pub(super) members: Vec<String>,
    /// The tokens it used in the window that runs, the longer one where it has two; nothing where
    /// nobody knows when that began, or which models it is for.
    pub(crate) tokens: Option<f64>,
}

impl Account {
    pub(crate) const fn window(&self, length: Length) -> Option<&Window> {
        match length {
            Length::Short => self.short.as_ref(),
            Length::Long => self.long.as_ref(),
        }
    }

    /// When its longest window was used up, on the person's clock, oldest first.
    pub(crate) fn reached(&self) -> impl Iterator<Item = i64> {
        let window = self.long.as_ref().or(self.short.as_ref());
        let reached = window.map_or(&[][..], |window| &window.reached);
        reached.iter().map(|reached| reached.to)
    }

    /// The time in which `tokens` were used.
    pub(super) fn counted(&self) -> Option<Span> {
        self.models
            .is_none()
            .then(|| self.long.as_ref().or(self.short.as_ref())?.span)?
    }
}

/// What a report counts a used up window as.
const USED_UP: f64 = 10_000.0;

/// `items` in groups of one key, both in the order they came in.
fn grouped<Item, Key: PartialEq>(
    items: impl IntoIterator<Item = Item>,
    key: impl Fn(&Item) -> Key,
) -> Vec<Vec<Item>> {
    let mut groups: Vec<(Key, Vec<Item>)> = Vec::new();
    for item in items {
        let name = key(&item);
        match groups.iter_mut().find(|(known, _)| *known == name) {
            Some((_, group)) => group.push(item),
            None => groups.push((name, vec![item])),
        }
    }
    groups.into_iter().map(|(_, group)| group).collect()
}

/// One window as it was said at some time, with everything else that was said with it.
#[derive(Clone, Copy)]
struct Word<'a> {
    machine: &'a WorkbenchPlacement,
    account: &'a UsageAccount,
    limits: &'a UsageLimits,
    window: &'a UsageWindow,
}

impl Word<'_> {
    fn runs(self, now: u64) -> bool {
        self.window
            .resets_at
            .is_none_or(|resets_at| resets_at > now)
    }

    const fn told(self) -> bool {
        self.window.used.is_some()
    }

    /// The key of its account in the table.
    fn member(self) -> String {
        account_key(self.machine, self.account)
    }
}

/// The clock of the person, and the instant on it in Unix milliseconds.
#[derive(Clone, Copy)]
pub(super) struct Clock<'a> {
    pub(super) now: u64,
    pub(super) local: &'a LocalTime,
}

impl Clock<'_> {
    /// The minute it shows at the end `resets_at` of a window. Two records of one end may lie some
    /// seconds apart.
    fn end(self, resets_at: u64) -> i64 {
        let half = MINUTE_MILLISECONDS.unsigned_abs() / 2;
        minute_on_clock(self.local, resets_at.saturating_add(half))
    }
}

/// When the window that `words` are about was used up: what several machines say of it is once.
fn reached(words: &[Word<'_>], clock: Clock<'_>) -> Vec<Span> {
    let mut ends: BTreeMap<i64, i64> = BTreeMap::new();
    for reached in words.iter().flat_map(|word| &word.window.reached) {
        let at = minute_on_clock(clock.local, reached.at);
        let known = ends.entry(clock.end(reached.resets_at)).or_insert(at);
        *known = at.min(*known);
    }
    let minutes = words.first().and_then(|word| word.window.minutes);
    let minutes = minutes.map_or(0, i64::from);
    ends.into_iter()
        .map(|(end, to)| Span {
            from: end - minutes,
            to,
        })
        .collect()
}

/// The window that `words` are about, by the last one that still holds.
fn window_of(words: &[Word<'_>], clock: Clock<'_>) -> Option<Window> {
    // Of several equals, the first.
    let word = words
        .iter()
        .rev()
        .max_by_key(|word| (word.runs(clock.now), word.told(), word.limits.at))?;
    let minutes = word.window.minutes.map(i64::from);
    // It started again since the Agent was last told, and nothing of it was used that one knows of.
    if !word.runs(clock.now) {
        return Some(Window {
            minutes,
            span: None,
            used: Some(0.0),
            estimated: false,
            reached: reached(words, clock),
        });
    }
    Some(Window {
        minutes,
        span: word
            .window
            .resets_at
            .zip(minutes)
            .map(|(resets_at, minutes)| {
                let to = clock.end(resets_at);
                Span {
                    from: to - minutes,
                    to,
                }
            }),
        used: word.window.used.map(|used| f64::from(used) / USED_UP),
        estimated: false,
        reached: reached(words, clock),
    })
}

/// The one of `windows` that is used the most, the longest of equals.
fn fullest(windows: impl DoubleEndedIterator<Item = Window>) -> Option<Window> {
    let used = |window: &Window| window.used.unwrap_or(-1.0);
    windows.rev().max_by(|left, right| {
        used(left)
            .total_cmp(&used(right))
            .then(left.minutes.cmp(&right.minutes))
    })
}

/// The account that `words` are about, as it is `known` on all machines.
fn account_of(words: &[Word<'_>], known: &KnownAccount, clock: Clock<'_>) -> Option<Account> {
    let newest = words.iter().rev().max_by_key(|word| word.limits.at)?;
    let models = newest.window.models.clone();
    let (short, long): (Vec<Window>, Vec<Window>) =
        grouped(words.iter().copied(), |word| word.window.minutes)
            .iter()
            .filter_map(|words| window_of(words, clock))
            .partition(|window| {
                window
                    .minutes
                    .is_some_and(|minutes| minutes <= MINUTES_A_DAY)
            });
    let told = words.iter().filter(|word| word.told());
    let member = newest.member();
    Some(Account {
        key: format!("{member} {}", models.as_deref().unwrap_or_default()),
        agent: newest.account.agent.clone(),
        name: known.name.clone(),
        machine: known.machines.first()?.clone(),
        models,
        plan: words.iter().find_map(|word| word.limits.plan.clone()),
        told: told.map(|word| word.limits.at).max(),
        short: fullest(short.into_iter()),
        long: fullest(long.into_iter()),
        members: vec![member],
        tokens: None,
    })
}

/// Whether two machines know of the same subscription, as they do when a person signs in on both: a
/// window of the same length ends at the same moment. Those of two subscriptions seldom do, and two
/// folders of one machine are never taken for one.
fn same_subscription(one: &Account, other: &Account) -> bool {
    [Length::Long, Length::Short].into_iter().any(|length| {
        let (Some(one), Some(other)) = (one.window(length), other.window(length)) else {
            return false;
        };
        let apart = one
            .span
            .zip(other.span)
            .map(|(one, other)| one.to.abs_diff(other.to));
        one.minutes == other.minutes && apart.is_some_and(|apart| apart <= 1)
    })
}

impl Account {
    /// Adds what an `older` word of another machine says of the same subscription.
    fn join(&mut self, older: Self) {
        // Whichever machine was told last, the account stays the same one.
        if older.key < self.key {
            self.key = older.key;
        }
        if older.machine.machine().is_none() {
            self.machine = older.machine;
        }
        self.long = self.long.take().or(older.long);
        self.short = self.short.take().or(older.short);
        self.plan = self.plan.take().or(older.plan);
        self.members.extend(older.members);
    }
}

/// The accounts of which the machines know how much they may use.
pub(super) fn accounts(sources: &[Source], clock: Clock<'_>) -> Vec<Account> {
    let mut words = Vec::new();
    for Source { machine, report } in sources {
        for limits in &report.limits {
            let account = &report.accounts[limits.account];
            words.extend(limits.windows.iter().map(|window| Word {
                machine,
                account,
                limits,
                window,
            }));
        }
    }
    let known = known_accounts(sources);
    let words = grouped(words, |word| (word.member(), &word.window.models));
    let accounts = words.iter().filter_map(|words| {
        let word = words.first()?;
        let account = account_of(words, known.get(&word.member())?, clock)?;
        // Where the machines cannot tell which account it is, its allowance may.
        let sure = word.account.id.is_some();
        let alike = if sure {
            account.key.clone()
        } else {
            let models = account.models.as_deref().unwrap_or_default();
            format!("{} {} {models}", account.agent, account.name)
        };
        Some((alike, account))
    });
    grouped(accounts, |(alike, _)| alike.clone())
        .into_iter()
        .flat_map(|alike| joined(alike.into_iter().map(|(_, account)| account).collect()))
        .collect()
}

/// `alike`, accounts of one name on several machines, with those that are one put together.
fn joined(mut alike: Vec<Account>) -> Vec<Account> {
    alike.sort_by_key(|account| std::cmp::Reverse(account.told));
    let mut apart: Vec<Account> = Vec::new();
    for older in alike {
        let same = apart
            .iter_mut()
            .find(|newer| same_subscription(newer, &older));
        match same {
            Some(newer) => newer.join(older),
            None => apart.push(older),
        }
    }
    apart
}
