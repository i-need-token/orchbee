//! Whose the counted answers are, and what is known of how much each account may use. People sign in
//! to one account after another in the same folder of an Agent, and have several folders share their
//! records, so what a conversation says of itself comes before the folder it lies in.

use std::{
    borrow::Cow,
    collections::{BTreeMap, HashMap},
};

use orchbee_agent_records::usage::{Limits, UsageAgent};
use orchbee_files_protocol::{UsageAccount, UsageLimits, UsageReached, UsageWindow};

use super::{
    known::{Known, account_id, folder_name},
    ledger::{DAY, Entry, LONG_WINDOW, Ledger, Row, STEP, USED_UP, UsedUp},
};

const MINUTE: u64 = 60_000;
/// How long an account stays in sight after its last use, in milliseconds: a plan is paid by the
/// month.
pub(super) const IN_USE: u64 = 30 * DAY;
/// For how long after it was used up a window is taken to begin anew at the same time.
const KNOWN: u64 = 60 * DAY;
/// How long after a refused request an answer may still arrive that was asked for before it, in
/// milliseconds.
const LATE_ANSWER: u64 = 5 * MINUTE;
/// The most times a report says that a window was used up.
const MAXIMUM_REACHED: usize = 8;

pub(super) struct Accounts<'a> {
    list: Vec<Account<'a>>,
    /// The accounts that each folder of an Agent stands for.
    folders: HashMap<(UsageAgent, &'a str), Vec<usize>>,
    /// What each conversation's own record names, by its id: its sub-agents' records name none.
    named: HashMap<&'a str, &'a [(u64, u64)]>,
    /// The places in `list` of the accounts that records name.
    places: HashMap<(UsageAgent, u64), usize>,
}

struct Account<'a> {
    agent: UsageAgent,
    /// The key that is the same on every machine, where the records name one.
    key: Option<u64>,
    name: String,
    /// The folder it is called by.
    home: &'a str,
    /// What its Agent was told of its allowances.
    told: Vec<Cow<'a, Limits>>,
    /// By how long they last, in minutes.
    used_up: BTreeMap<u32, Vec<UsedUp>>,
    /// When it was last given an answer, in Unix milliseconds.
    answered: u64,
}

/// Where and when an account was seen that records name.
struct Seen<'a> {
    first: u64,
    last: u64,
    /// The records of each folder that are known to be of that folder.
    folders: BTreeMap<&'a str, usize>,
}

impl<'a> Seen<'a> {
    /// The folder that most of its records are of: the first of those that hold as many.
    fn home(&self) -> Option<&'a str> {
        let folders = self.folders.iter().rev();
        let most = folders.max_by_key(|(_, records)| **records);
        most.map(|(home, _)| *home)
    }
}

/// Whose the answers of one record are: each account from a time on, the first for all before.
pub(super) struct Whose(Vec<(u64, Option<usize>)>);

impl Whose {
    /// The account that an answer was given to `at` that time, in Unix milliseconds.
    pub(super) fn at(&self, at: u64) -> Option<usize> {
        let after = self.0.partition_point(|(since, _)| *since <= at);
        self.0.get(after.saturating_sub(1))?.1
    }
}

impl<'a> Accounts<'a> {
    /// The accounts of `known`, without a ledger.
    pub(super) fn told(known: &'a [Known]) -> Self {
        let list = known.iter().map(|known| Account {
            told: known.told.iter().map(Cow::Borrowed).collect(),
            ..Account::new(known.agent, known.key, known.name.clone(), &known.home)
        });
        Self {
            list: list.collect(),
            folders: HashMap::new(),
            named: HashMap::new(),
            places: HashMap::new(),
        }
    }

    /// The accounts of `ledger`, with what is `known` of them beside it.
    pub(super) fn of(ledger: &'a Ledger, known: &'a [Known]) -> Self {
        let mut accounts = Self {
            list: Vec::new(),
            folders: HashMap::new(),
            named: HashMap::new(),
            places: HashMap::new(),
        };
        accounts.take_named(ledger);
        for entry in ledger.records.values() {
            if entry.accounts.is_empty() && !entry.shared {
                accounts.folder(entry.agent, &entry.home);
            }
        }
        for told in &ledger.limits {
            if let Some(account) = accounts.folder(told.agent, &told.home) {
                accounts.list[account].tell(&told.limits);
            }
        }
        for known in known.iter().filter(|known| !known.told.is_empty()) {
            // An account that no record names yet is named by the next look at them.
            let account = match known.key {
                Some(key) => accounts.places.get(&(known.agent, key)).copied(),
                None => accounts.folder(known.agent, &known.home),
            };
            if let Some(account) = account {
                let account = &mut accounts.list[account];
                known.told.iter().for_each(|limits| account.tell(limits));
            }
        }
        for entry in ledger.records.values() {
            if entry.used_up.is_empty() {
                continue;
            }
            let whose = accounts.whose(entry);
            for used_up in &entry.used_up {
                if let Some(account) = whose.at(used_up.first) {
                    let known = &mut accounts.list[account].used_up;
                    used_up.join(known.entry(used_up.minutes).or_default());
                }
            }
        }
        accounts
    }

    /// Takes up the accounts that conversations name. Each is called by the folder most of its
    /// records are known to be of, and a second one of a folder has a number behind it: in the order
    /// they were first seen, after them those that were out of use when the folder was used last.
    fn take_named(&mut self, ledger: &'a Ledger) {
        let mut seen: BTreeMap<(UsageAgent, u64), Seen<'a>> = BTreeMap::new();
        for entry in ledger.records.values() {
            let at = |row: &Row| u64::from(row.kind.step) * STEP;
            let begins = entry.rows.first().map_or(u64::MAX, at);
            let ends = entry.rows.last().map_or(0, at);
            for (place, (since, account)) in entry.accounts.iter().enumerate() {
                let seen = seen.entry((entry.agent, *account)).or_insert_with(|| Seen {
                    first: u64::MAX,
                    last: 0,
                    folders: BTreeMap::new(),
                });
                let next = entry.accounts.get(place + 1);
                let until = next.map_or(ends, |(next, _)| ends.min(*next));
                seen.first = seen.first.min(begins.max(*since));
                seen.last = seen.last.max(until);
                *seen.folders.entry(&entry.home).or_default() += usize::from(!entry.shared);
            }
            if let Some(conversation) = &entry.reading.conversation
                && !entry.accounts.is_empty()
            {
                self.named.insert(conversation, &entry.accounts);
            }
        }
        let seen = seen.into_iter();
        let mut seen: Vec<_> = seen
            .filter_map(|((agent, key), seen)| Some(((agent, seen.home()?), key, seen)))
            .collect();
        let mut used: HashMap<(UsageAgent, &str), u64> = HashMap::new();
        for (folder, _, seen) in &seen {
            let used = used.entry(*folder).or_default();
            *used = seen.last.max(*used);
        }
        seen.sort_by_key(|(folder, _, seen)| (seen.last + IN_USE < used[folder], seen.first));
        for ((agent, home), key, _) in seen {
            let of_folder = self.folders.entry((agent, home)).or_default();
            of_folder.push(self.list.len());
            self.places.insert((agent, key), self.list.len());
            let name = match of_folder.len() {
                1 => folder_name(home).to_owned(),
                number => format!("{} ({number})", folder_name(home)),
            };
            self.list.push(Account::new(agent, Some(key), name, home));
        }
    }

    /// The account that the folder `home` of `agent` stands for, when that is only one.
    fn folder(&mut self, agent: UsageAgent, home: &'a str) -> Option<usize> {
        let of_folder = self.folders.entry((agent, home)).or_insert_with(|| {
            let name = folder_name(home).to_owned();
            self.list.push(Account::new(agent, None, name, home));
            vec![self.list.len() - 1]
        });
        match of_folder.as_slice() {
            [account] => Some(*account),
            _ => None,
        }
    }

    /// Whose the answers of `entry` are.
    pub(super) fn whose(&self, entry: &Entry) -> Whose {
        let conversation = entry.reading.conversation.as_deref();
        let named = if entry.accounts.is_empty() {
            conversation.and_then(|id| self.named.get(id).copied())
        } else {
            Some(entry.accounts.as_slice())
        };
        if let Some(named) = named {
            let place = |key: &u64| self.places.get(&(entry.agent, *key)).copied();
            let named = named.iter().map(|(since, key)| (*since, place(key)));
            return Whose(named.collect());
        }
        let of_folder = self.folders.get(&(entry.agent, entry.home.as_str()));
        let account = match of_folder.map(Vec::as_slice) {
            Some([account]) if !entry.shared => Some(*account),
            _ => None,
        };
        Whose(vec![(0, account)])
    }

    /// Notes that `account` was given an answer `at` that time, in Unix milliseconds.
    pub(super) fn answered(&mut self, account: usize, at: u64) {
        let account = &mut self.list[account];
        account.answered = account.answered.max(at);
    }

    /// What each account may use as far as is known `now`, in Unix milliseconds.
    pub(super) fn limits(&self, now: u64) -> Vec<UsageLimits> {
        let accounts = self.list.iter().enumerate();
        accounts
            .flat_map(|(place, account)| account.limits(place, now))
            .collect()
    }

    /// The accounts of `ledger` with what they were told, each with the folder it was given an answer
    /// in last.
    pub(super) fn known(&self, ledger: &Ledger) -> Vec<Known> {
        let known = self.list.iter().map(|account| Known {
            agent: account.agent,
            key: account.key,
            name: account.name.clone(),
            home: account.home.to_owned(),
            used: 0,
            plan: None,
            told: account
                .told
                .iter()
                .map(|told| Limits::clone(told))
                .collect(),
            whole: 0,
            models: BTreeMap::new(),
        });
        let mut known: Vec<Known> = known.collect();
        for entry in ledger.records.values() {
            let last = entry.rows.last().filter(|_| !entry.shared);
            let Some(at) = last.map(|row| u64::from(row.kind.step) * STEP + STEP - 1) else {
                continue;
            };
            if let Some(account) = self.whose(entry).at(at) {
                known[account].seen(&entry.home, at);
            }
        }
        known
    }

    /// The accounts as a report names them.
    pub(super) fn named(&self) -> Vec<UsageAccount> {
        let accounts = self.list.iter().map(|account| UsageAccount {
            agent: account.agent.id().to_owned(),
            id: account.key.map(account_id),
            name: account.name.clone(),
        });
        accounts.collect()
    }
}

impl<'a> Account<'a> {
    const fn new(agent: UsageAgent, key: Option<u64>, name: String, home: &'a str) -> Self {
        Self {
            agent,
            key,
            name,
            home,
            told: Vec::new(),
            used_up: BTreeMap::new(),
            answered: 0,
        }
    }

    /// Takes the word `limits` about an allowance.
    fn tell(&mut self, limits: &'a Limits) {
        let mut told = self.told.iter_mut();
        let known = told.find(|told| told.id == limits.id);
        match known {
            Some(told) if **told == *limits => {}
            Some(told) => *told = Cow::Owned(Limits::clone(told).joined(limits.clone())),
            None => self.told.push(Cow::Borrowed(limits)),
        }
    }

    /// What is known of this account, the one at `place`: what its Agent was told, or where that is
    /// nothing until a window is used up, which ones were.
    fn limits(&self, place: usize, now: u64) -> Vec<UsageLimits> {
        let newest = self.told.iter().max_by_key(|told| told.at);
        let Some(newest) = newest else {
            let windows = self.used_up.values();
            let limits = windows.filter_map(|used_up| self.used_up(place, used_up, now));
            return limits.collect();
        };
        // What was said of an earlier plan holds no longer.
        let holds = |told: &&Cow<'_, Limits>| told.plan.is_none() || told.plan == newest.plan;
        let limits = self.told.iter().filter(holds).map(|told| {
            let windows = told.windows.iter().map(|window| UsageWindow {
                minutes: window.minutes,
                models: told.models.clone(),
                used: Some(window.used.min(USED_UP)),
                resets_at: window.resets_at,
                reached: match window.minutes {
                    Some(minutes) if told.models.is_none() => self.reached(minutes),
                    _ => Vec::new(),
                },
            });
            UsageLimits {
                account: place,
                plan: told.plan.clone(),
                at: told.at,
                windows: windows.collect(),
            }
        });
        limits.collect()
    }

    /// What the windows of one length say that were `used_up`. The last one is still used up until it
    /// starts again, or until it lets an answer through: then it was raised. A long one of an account
    /// in use begins anew at the same time as before, and how much of it is used nobody says.
    fn used_up(&self, place: usize, used_up: &[UsedUp], now: u64) -> Option<UsageLimits> {
        let last = used_up.last()?;
        let holds = now < last.resets_at && self.answered <= last.last + LATE_ANSWER;
        let in_use = now < self.answered.max(last.last) + IN_USE;
        let begins_anew = last.minutes >= LONG_WINDOW && in_use && now < last.resets_at + KNOWN;
        if !holds && !begins_anew {
            return None;
        }
        let length = u64::from(last.minutes) * MINUTE;
        let since = now.checked_sub(last.resets_at);
        let further = since.map_or(0, |since| (since / length + 1) * length);
        Some(UsageLimits {
            account: place,
            plan: None,
            at: last.last,
            windows: vec![UsageWindow {
                minutes: Some(last.minutes),
                models: None,
                used: holds.then_some(USED_UP),
                resets_at: Some(last.resets_at + further),
                reached: self.reached(last.minutes),
            }],
        })
    }

    /// The last times a window of `minutes` was used up.
    fn reached(&self, minutes: u32) -> Vec<UsageReached> {
        let used_up = self.used_up.get(&minutes).map_or(&[][..], Vec::as_slice);
        let last = used_up.len().saturating_sub(MAXIMUM_REACHED);
        let reached = used_up[last..].iter().map(|used_up| UsageReached {
            at: used_up.first,
            resets_at: used_up.resets_at,
        });
        reached.collect()
    }
}
