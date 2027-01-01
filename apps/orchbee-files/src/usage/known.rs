//! What was last known of each account whose Agent is told how much it may use, small enough to be
//! kept beside the ledger and read in its place: how a report calls the account, where it was seen
//! last, and the last word about each of its allowances. Several processes keep it at once, so what
//! two of them know joins in any order, and the later word about an allowance always counts.

use std::collections::BTreeMap;

use orchbee_agent_records::usage::{Limits, Reading, Record, UsageAgent, Window};
use serde::{Deserialize, Serialize};

const MINUTE: u64 = 60_000;
/// How long a window without a length or a time to start again counts, in minutes.
const LONGEST: u32 = 7 * 24 * 60;
/// How far apart the ends of the same week may be told, in milliseconds.
const SAME: u64 = 10 * MINUTE;
/// How many of Codex's records are followed: those written last.
const MAXIMUM_FOLLOWED: usize = 128;
/// The most records whose ends one look reads. What it leaves the next one reads.
const MAXIMUM_ENDS: usize = 64;

/// One account and the last word about what it may use.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub(super) struct Known {
    pub(super) agent: UsageAgent,
    /// The key that is the same on every machine, where a record names one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) key: Option<u64>,
    /// As a report calls it.
    pub(super) name: String,
    /// The Agent's folder it was seen in last.
    pub(super) home: String,
    /// When that was, in Unix milliseconds.
    pub(super) used: u64,
    /// When its provider last named its plan, in Unix milliseconds, and how. Not every word does.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) plan: Option<(u64, String)>,
    /// The last word about each allowance.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub(super) told: Vec<Limits>,
    /// When its provider last told all there is, in Unix milliseconds. No older word holds since.
    #[serde(default)]
    pub(super) whole: u64,
    /// When each model was last used, by the name its Agent has for it, in Unix milliseconds: of the
    /// Agents that are told nothing of a model's own allowance while they work.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub(super) models: BTreeMap<String, u64>,
}

/// One of Codex's records and how it stood when its end was read.
#[derive(Clone, Debug, Deserialize, Serialize)]
struct Followed {
    home: String,
    size: u64,
    modified: u64,
    reading: Reading,
}

#[derive(Debug, Default, Deserialize, Serialize)]
#[serde(default)]
pub(super) struct Register {
    pub(super) accounts: Vec<Known>,
    /// By their paths. Codex goes on in the record of the day a conversation began, so one that
    /// lasts for days is found here and not among the newest.
    records: BTreeMap<String, Followed>,
    /// Rises with every change of what a report tells of it.
    #[serde(skip)]
    changes: u64,
}

impl Known {
    /// How answers name it, where a record does.
    pub(super) fn id(&self) -> Option<String> {
        self.key.map(account_id)
    }

    /// Whether `told` is about this account, as far as the end of its week says so: each account's
    /// week ends at a time of its own.
    fn agrees(&self, told: &[Limits]) -> Option<bool> {
        let (known, told) = (week_ends(&self.told)?, week_ends(told)?);
        Some(known.abs_diff(told) <= SAME)
    }

    /// Whether `other` can be this account: a folder stands for its account until a conversation
    /// names that one.
    fn can_be(&self, other: &Self) -> bool {
        self.agent == other.agent
            && match (self.key, other.key) {
                (Some(own), Some(other)) => own == other,
                _ => self.home == other.home,
            }
    }

    /// Takes a word about an allowance. Answers whether it is news.
    fn hear(&mut self, mut limits: Limits) -> bool {
        if limits.at < self.whole {
            return false;
        }
        if let Some(plan) = &limits.plan {
            self.on(Some((limits.at, plan.clone())));
        } else {
            limits.plan = self.plan.as_ref().map(|(_, plan)| plan.clone());
        }
        let mut told = self.told.iter_mut();
        let known = told.find(|told| told.id == limits.id);
        let Some(told) = known else {
            self.told.push(limits);
            return true;
        };
        let joined = told.clone().joined(limits);
        let news = *told != joined;
        *told = joined;
        news
    }

    /// Takes `plan` for its own unless it was named since.
    fn on(&mut self, plan: Option<(u64, String)>) {
        self.plan = self.plan.take().max(plan);
    }

    /// Notes that its provider told all there is at `at`.
    fn told_whole(&mut self, at: u64) {
        self.whole = self.whole.max(at);
        self.told.retain(|limits| limits.at >= self.whole);
    }

    /// Notes that `model` was used at `at`.
    fn worked(&mut self, model: String, at: u64) {
        let last = self.models.entry(model).or_default();
        *last = at.max(*last);
    }

    /// When any of `models`, as its provider calls them, was last used as far as its Agent said so.
    pub(super) fn used_at(&self, models: &str) -> Option<u64> {
        let used = self.models.iter();
        used.filter(|(model, _)| is_one_of(model, models))
            .map(|(_, at)| *at)
            .max()
    }

    /// Notes that it was seen in `home` at `at`.
    pub(super) fn seen(&mut self, home: &str, at: u64) {
        if at > self.used {
            self.used = at;
            home.clone_into(&mut self.home);
        }
    }
}

impl Register {
    /// Names what is known, as long as this process lives.
    pub(super) const fn changes(&self) -> u64 {
        self.changes
    }

    /// Takes up what another process stored.
    pub(super) fn join(&mut self, other: Self) {
        self.name(other.accounts);
        for (path, followed) in other.records {
            let known = self.records.get(&path);
            if known.is_none_or(|known| known.reading.place.offset < followed.reading.place.offset)
            {
                self.records.insert(path, followed);
            }
        }
    }

    /// Takes up `named`, the accounts as whoever read all records calls them, with what is known of
    /// each already. One they leave out stays while something is known of what it may use: its
    /// conversation is not read yet.
    pub(super) fn name(&mut self, named: Vec<Known>) {
        let known = std::mem::replace(&mut self.accounts, named);
        for mut known in known {
            let same = self.places(|own| own.can_be(&known));
            if let Some(place) = self.whose(&same, &known.told) {
                let account = &mut self.accounts[place];
                account.key = account.key.or(known.key);
                account.seen(&known.home, known.used);
                for (model, at) in known.models {
                    account.worked(model, at);
                }
                account.on(known.plan);
                account.told_whole(known.whole);
                for limits in known.told {
                    account.hear(limits);
                }
            } else if same.is_empty() && !known.told.is_empty() {
                known.name = self.free_name(known.agent, &known.home);
                self.accounts.push(known);
            }
        }
        self.changes += 1;
    }

    /// Notes that `agent` has the folder `home`, last used at `used`, so its account is known though
    /// nothing was told of it yet.
    pub(super) fn meet(&mut self, agent: UsageAgent, home: &str, used: impl FnOnce() -> u64) {
        let mut known = self.accounts.iter();
        if !known.any(|known| known.agent == agent && known.home == home) {
            self.add(agent, None, home, used());
        }
    }

    /// Takes `told`, all that an Agent working in `home` was told of its account at `at`, unless
    /// something later is known. `key` is the account's, where the conversation names it; without
    /// one the folder has to have a single account, or nobody knows whose it is.
    pub(super) fn hear(
        &mut self,
        (agent, key, home): (UsageAgent, Option<u64>, &str),
        at: u64,
        told: Vec<Limits>,
    ) {
        let Some(place) = self.place(agent, key, home, at) else {
            return;
        };
        let known = &mut self.accounts[place];
        known.seen(home, at);
        let mut news = false;
        for mut limits in told {
            // A session that runs on repeats what it was told before the window started again.
            let begins = limits.at;
            limits
                .windows
                .retain(|window| ends(window, begins) > begins);
            if !limits.windows.is_empty() {
                news |= known.hear(limits);
            }
        }
        self.changes += u64::from(news);
    }

    /// Notes that an Agent working in `home` used `model` at `at`, for the account that
    /// [`Self::hear`] takes its words for.
    pub(super) fn work(
        &mut self,
        (agent, key, home): (UsageAgent, Option<u64>, &str),
        at: u64,
        model: String,
    ) {
        if let Some(place) = self.place(agent, key, home, at) {
            self.accounts[place].worked(model, at);
        }
    }

    /// Takes `told`, all that a provider says now of the account that is signed in where `pressed`
    /// was used last, and answers whether it is that one.
    pub(super) fn told_all(&mut self, pressed: &Known, told: Vec<Limits>) -> bool {
        let Some(at) = told.first().map(|limits| limits.at) else {
            return false;
        };
        let own = self.places(|own| own.agent == pressed.agent && own.home == pressed.home);
        let Some(place) = self.whose(&own, &told) else {
            return false;
        };
        let known = &mut self.accounts[place];
        known.seen(&pressed.home, at);
        known.told_whole(at);
        for limits in told {
            known.hear(limits);
        }
        self.changes += 1;
        known.can_be(pressed)
    }

    /// The places of the accounts that are `wanted`.
    fn places(&self, wanted: impl Fn(&Known) -> bool) -> Vec<usize> {
        let accounts = self.accounts.iter().enumerate();
        accounts
            .filter_map(|(place, known)| wanted(known).then_some(place))
            .collect()
    }

    /// Which of the accounts at `places`, those of one folder, `told` is about. A folder does not
    /// say which of them is signed in: it is one whose week ends when `told` says, else the one used
    /// nearest to that time of those that this does not rule out.
    fn whose(&self, places: &[usize], told: &[Limits]) -> Option<usize> {
        if let [only] = places {
            return Some(*only);
        }
        let at = told.first()?.at;
        let accounts = places.iter().map(|place| (*place, &self.accounts[*place]));
        let accounts = accounts.map(|(place, known)| (place, known.agrees(told), known.used));
        accounts
            .filter(|(_, agrees, _)| *agrees != Some(false))
            .min_by_key(|(_, agrees, used)| (agrees.is_none(), used.abs_diff(at)))
            .map(|(place, ..)| place)
    }

    /// The place of the account `key` that works in `home`, which is new where nobody knows it.
    fn place(&mut self, agent: UsageAgent, key: Option<u64>, home: &str, at: u64) -> Option<usize> {
        let mut own = self.accounts.iter().enumerate().filter(|(_, known)| {
            known.agent == agent && (known.home == home || key.is_some() && known.key == key)
        });
        if key.is_none() {
            let first = own.next().map(|(place, _)| place);
            return match (first, own.next()) {
                (Some(_), Some(_)) => None,
                (Some(place), None) => Some(place),
                (None, _) => Some(self.add(agent, None, home, at)),
            };
        }
        let own: Vec<_> = own.map(|(place, known)| (place, known.key)).collect();
        let named = own.iter().find(|(_, known)| *known == key);
        if let Some((place, _)) = named {
            return Some(*place);
        }
        // The folder stood for this account until now.
        if let Some((place, _)) = own.iter().find(|(_, known)| known.is_none()) {
            self.accounts[*place].key = key;
            self.changes += 1;
            return Some(*place);
        }
        Some(self.add(agent, key, home, at))
    }

    fn add(&mut self, agent: UsageAgent, key: Option<u64>, home: &str, used: u64) -> usize {
        let name = self.free_name(agent, home);
        self.accounts.push(Known {
            agent,
            key,
            name,
            home: home.to_owned(),
            used,
            plan: None,
            told: Vec::new(),
            whole: 0,
            models: BTreeMap::new(),
        });
        self.changes += 1;
        self.accounts.len() - 1
    }

    /// What an account in `home` is called beside the others of `agent`.
    fn free_name(&self, agent: UsageAgent, home: &str) -> String {
        let folder = folder_name(home);
        let taken = |name: &str| {
            let mut known = self.accounts.iter();
            known.any(|known| known.agent == agent && known.name == name)
        };
        let numbered = (2_u32..).map(|number| format!("{folder} ({number})"));
        let mut names = std::iter::once(folder.to_owned()).chain(numbered);
        names.find(|name| !taken(name)).unwrap_or_default()
    }

    /// Reads what is new at the ends of Codex's records: of `newest`, and of those read before that
    /// are still written.
    pub(super) fn read_ends(&mut self, newest: Vec<Record>) {
        let mut records: BTreeMap<String, Record> = BTreeMap::new();
        for record in newest {
            if let Some(path) = record.path.to_str() {
                records.insert(path.to_owned(), record);
            }
        }
        for (path, followed) in &self.records {
            if !records.contains_key(path) {
                let home = followed.home.clone().into();
                let record = Record::at(UsageAgent::Codex, home, path.into());
                records.extend(record.map(|record| (path.clone(), record)));
            }
        }
        let mut records: Vec<_> = records.into_iter().collect();
        records.sort_by_key(|(_, record)| std::cmp::Reverse(record.modified));
        records.truncate(MAXIMUM_FOLLOWED);
        let mut known = std::mem::take(&mut self.records);
        let mut looks = 0;
        for (path, record) in records {
            let followed = known.remove(&path);
            let stands = |followed: &Followed| {
                (followed.size, followed.modified) == (record.size, record.modified)
            };
            if looks == MAXIMUM_ENDS || followed.as_ref().is_some_and(stands) {
                self.records
                    .extend(followed.map(|followed| (path, followed)));
                continue;
            }
            let Some(home) = record.home.to_str() else {
                continue;
            };
            looks += 1;
            let mut reading = followed.map_or_else(Reading::default, |followed| followed.reading);
            // One that cannot be read is tried again once it changed.
            let told = record.last_limits(&mut reading).unwrap_or_default();
            for limits in told {
                self.hear((UsageAgent::Codex, None, home), limits.at, vec![limits]);
            }
            let followed = Followed {
                home: home.to_owned(),
                size: record.size,
                modified: record.modified,
                reading,
            };
            self.records.insert(path, followed);
        }
    }

    /// Has the next look read the ends of `records` too.
    pub(super) fn follow(&mut self, records: Vec<Record>) {
        for record in records {
            let (Some(path), Some(home)) = (record.path.to_str(), record.home.to_str()) else {
                continue;
            };
            let unread = || Followed {
                home: home.to_owned(),
                size: 0,
                modified: 0,
                reading: Reading::default(),
            };
            self.records.entry(path.to_owned()).or_insert_with(unread);
        }
    }

    /// Lets go of the windows that started again by `now`, in Unix milliseconds: how much of them is
    /// used nobody said since. So it does of models that nobody used for the longest of them.
    pub(super) fn let_go(&mut self, now: u64) {
        for known in &mut self.accounts {
            known
                .models
                .retain(|_, at| *at + u64::from(LONGEST) * MINUTE > now);
            for limits in &mut known.told {
                let at = limits.at;
                let before = limits.windows.len();
                limits.windows.retain(|window| ends(window, at) > now);
                self.changes += u64::from(limits.windows.len() != before);
            }
            known.told.retain(|limits| !limits.windows.is_empty());
        }
    }
}

/// When `window`, told of at `at`, starts again at the latest, in Unix milliseconds.
fn ends(window: &Window, at: u64) -> u64 {
    let length = u64::from(window.minutes.unwrap_or(LONGEST)) * MINUTE;
    window.resets_at.unwrap_or(at + length)
}

/// Whether `model`, as Claude Code names it, is one of `models`, as its provider calls them: `Fable`
/// stands for `claude-fable-5-1` and for every other Fable.
fn is_one_of(model: &str, models: &str) -> bool {
    let words = |name: &str| -> Vec<String> {
        let words = name.split(|character: char| !character.is_alphanumeric());
        words
            .filter(|word| !word.is_empty())
            .map(str::to_lowercase)
            .collect()
    };
    let (own, all) = (words(model), words(models));
    !all.is_empty() && all.iter().all(|word| own.contains(word))
}

/// When the week for all models that `told` names ends, in Unix milliseconds.
fn week_ends(told: &[Limits]) -> Option<u64> {
    let all_models = told.iter().filter(|limits| limits.models.is_none());
    let mut windows = all_models.flat_map(|limits| &limits.windows);
    windows
        .find(|window| window.minutes == Some(LONGEST))?
        .resets_at
}

/// How answers name the account of this key.
pub(super) fn account_id(key: u64) -> String {
    format!("{key:016x}")
}

/// How an account is called: by the last part of the Agent's folder `home`.
pub(super) fn folder_name(home: &str) -> &str {
    home.rsplit(['/', '\\']).next().unwrap_or(home)
}
