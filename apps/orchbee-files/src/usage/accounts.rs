//! Whose the counted answers are, and what is known of how much each account may use. People sign in
//! to one account after another in the same folder of an Agent, and have several folders share their
//! records, so what a conversation says of itself comes before the folder it lies in.

use std::collections::{BTreeMap, HashMap};

use orchbee_agent_records::usage::{Limits, UsageAgent};
use orchbee_files_protocol::{UsageAccount, UsageLimits, UsageReached, UsageWindow};

use super::ledger::{DAY, Entry, LONG_WINDOW, Ledger, STEP, USED_UP, UsedUp};

const MINUTE: u64 = 60_000;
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
    /// What its Agent was told of its allowances.
    told: Vec<&'a Limits>,
    /// By how long they last, in minutes.
    used_up: BTreeMap<u32, Vec<UsedUp>>,
    /// When it was last given an answer, in Unix milliseconds.
    answered: u64,
}

/// Where and when an account was seen that records name.
struct Seen<'a> {
    first: u64,
    /// The records of each folder that are known to be of that folder.
    folders: BTreeMap<&'a str, usize>,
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
    pub(super) fn of(ledger: &'a Ledger) -> Self {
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
                accounts.list[account].told.push(&told.limits);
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
    /// records are known to be of, and a second one of a folder has a number behind it.
    fn take_named(&mut self, ledger: &'a Ledger) {
        let mut seen: BTreeMap<(UsageAgent, u64), Seen<'a>> = BTreeMap::new();
        for entry in ledger.records.values() {
            let begins = entry.rows.first();
            let begins = begins.map_or(u64::MAX, |row| u64::from(row.kind.step) * STEP);
            for (since, account) in &entry.accounts {
                let seen = seen.entry((entry.agent, *account)).or_insert_with(|| Seen {
                    first: u64::MAX,
                    folders: BTreeMap::new(),
                });
                seen.first = seen.first.min(begins.max(*since));
                *seen.folders.entry(&entry.home).or_default() += usize::from(!entry.shared);
            }
            if let Some(conversation) = &entry.reading.conversation
                && !entry.accounts.is_empty()
            {
                self.named.insert(conversation, &entry.accounts);
            }
        }
        let mut seen: Vec<_> = seen.into_iter().collect();
        seen.sort_by_key(|(_, seen)| seen.first);
        for ((agent, key), seen) in seen {
            // The first of the folders that hold as many.
            let folders = seen.folders.iter().rev();
            let Some((home, _)) = folders.max_by_key(|(_, records)| **records) else {
                continue;
            };
            let of_folder = self.folders.entry((agent, home)).or_default();
            of_folder.push(self.list.len());
            self.places.insert((agent, key), self.list.len());
            let name = match of_folder.len() {
                1 => folder_name(home).to_owned(),
                number => format!("{} ({number})", folder_name(home)),
            };
            self.list.push(Account::new(agent, Some(key), name));
        }
    }

    /// The account that the folder `home` of `agent` stands for, when that is only one.
    fn folder(&mut self, agent: UsageAgent, home: &'a str) -> Option<usize> {
        let of_folder = self.folders.entry((agent, home)).or_insert_with(|| {
            let name = folder_name(home).to_owned();
            self.list.push(Account::new(agent, None, name));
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

    /// The accounts as a report names them.
    pub(super) fn named(&self) -> Vec<UsageAccount> {
        let accounts = self.list.iter().map(|account| UsageAccount {
            agent: account.agent.id().to_owned(),
            id: account.key.map(|key| format!("{key:016x}")),
            name: account.name.clone(),
        });
        accounts.collect()
    }
}

impl Account<'_> {
    const fn new(agent: UsageAgent, key: Option<u64>, name: String) -> Self {
        Self {
            agent,
            key,
            name,
            told: Vec::new(),
            used_up: BTreeMap::new(),
            answered: 0,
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
        let holds = |told: &&&Limits| told.plan.is_none() || told.plan == newest.plan;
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
    /// starts again, or until it lets an answer through: then it was raised. A long one begins anew
    /// at the same time as before, and how much of it is used nobody says.
    fn used_up(&self, place: usize, used_up: &[UsedUp], now: u64) -> Option<UsageLimits> {
        let last = used_up.last()?;
        let holds = now < last.resets_at && self.answered <= last.last + LATE_ANSWER;
        let begins_anew = last.minutes >= LONG_WINDOW && now < last.resets_at + KNOWN;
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

/// How an account is called: by the last part of the Agent's folder `home`.
fn folder_name(home: &str) -> &str {
    home.rsplit(['/', '\\']).next().unwrap_or(home)
}
