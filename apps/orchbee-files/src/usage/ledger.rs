//! What the answers in the Agents' records add up to: for each record how far it is read, and its
//! answers added up by time, model, service and length of prompt. The time is five minutes for the
//! last days and a quarter of an hour before. An answer counts once wherever it stands, by the keys
//! of all answers counted before. What a record added stays when its Agent deletes it, as Claude
//! Code does after 30 days.

use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};

use orchbee_agent_records::usage::{Limits, Reading, Record, Speed, Tokens, UsageAgent};
use serde::{Deserialize, Serialize};

use super::{
    places::Place,
    prices,
    source::{Source, record_name},
};

/// The shortest time answers are added up by, in milliseconds.
pub(super) const STEP: u64 = 5 * 60 * 1_000;
/// The steps of a quarter of an hour, by which the clocks of the world differ from UTC.
const QUARTER_STEPS: u32 = 3;
pub(super) const STEPS_A_DAY: u32 = 24 * 4 * QUARTER_STEPS;
/// In milliseconds.
pub(super) const DAY: u64 = STEP * STEPS_A_DAY as u64;
/// How many days before today keep their steps. The others are added up by quarter of an hour.
const FINE_DAYS: u64 = 3;
/// The last answers of a record that may still grow while its Agent writes them.
const GROWING: usize = 8;
/// How many days the keys of a deleted record stay. A conversation that goes on elsewhere copies
/// its answers from a record that is still there.
const KEYS_KEPT_DAYS: u64 = 90;
/// A window at least this long, in minutes, is worth knowing when it was used up: a shorter one
/// starts whenever the person does.
pub(super) const LONG_WINDOW: u32 = 24 * 60;
/// A window that is used up, in hundredths of a percent.
pub(super) const USED_UP: u32 = 10_000;
/// The windows of one record that are remembered as used up.
const MAXIMUM_USED_UP: usize = 16;

/// One answer as a reader hands it over.
#[derive(Clone, Copy, Debug)]
pub(super) struct Given {
    pub(super) key: u64,
    /// Unix milliseconds.
    pub(super) at: u64,
    /// An index into [`Batch::models`].
    pub(super) model: usize,
    pub(super) speed: Speed,
    pub(super) sum: Sum,
    /// Whether the Agent itself said what the answer cost.
    pub(super) charged: bool,
}

/// Some of what one record holds, in its order.
#[derive(Debug, Default)]
pub(super) struct Batch {
    pub(super) models: Vec<String>,
    pub(super) answers: Vec<Given>,
}

/// What answers add up to.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(super) struct Sum {
    pub(super) answers: u64,
    pub(super) tokens: Tokens,
    /// Web searches the provider ran.
    pub(super) searches: u64,
    /// What the Agent itself said they cost, in millionths of a US dollar.
    pub(super) cost: u64,
}

/// What the answers of one row have in common.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub(super) struct Kind {
    /// The [`STEP`]s from 1970 to its answers, UTC.
    pub(super) step: u32,
    /// An index into the ledger's models.
    pub(super) model: usize,
    pub(super) speed: Speed,
    /// How long their prompts were, as [`prices::class`] divides them.
    pub(super) class: u8,
    pub(super) charged: bool,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(into = "[u64; 14]", try_from = "[u64; 14]")]
pub(super) struct Row {
    pub(super) kind: Kind,
    pub(super) sum: Sum,
}

/// One record, there or deleted since.
#[derive(Debug, Deserialize, Serialize)]
pub(super) struct Entry {
    pub(super) agent: UsageAgent,
    /// The Agent's folder it belongs to.
    pub(super) home: String,
    /// Whether nothing has said yet which of several folders that is.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub(super) shared: bool,
    /// Its bytes on disk and the time of its last change when it was read.
    size: u64,
    modified: u64,
    pub(super) reading: Reading,
    pub(super) rows: Vec<Row>,
    /// The accounts it names, each with the time of the first answer it asked for, in Unix
    /// milliseconds. The first one's holds for all before.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub(super) accounts: Vec<(u64, u64)>,
    /// The windows it says were used up.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub(super) used_up: Vec<UsedUp>,
    /// The day since 1970 it was first missing on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    gone: Option<u64>,
    /// The keys of the answers it was the first to hold.
    #[serde(skip)]
    pub(super) keys: Vec<u64>,
    /// Its last answers, each with what its row is of.
    #[serde(skip)]
    growing: VecDeque<(u64, Kind, Sum)>,
}

/// The last word about one allowance of one account.
#[derive(Clone, Debug, Deserialize, Serialize)]
pub(super) struct Told {
    pub(super) agent: UsageAgent,
    pub(super) home: String,
    pub(super) limits: Limits,
}

/// A window that was used up.
#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
pub(super) struct UsedUp {
    pub(super) minutes: u32,
    /// When it started again, in Unix milliseconds.
    pub(super) resets_at: u64,
    /// When an Agent was told so the first and the last time, in Unix milliseconds.
    pub(super) first: u64,
    pub(super) last: u64,
}

#[derive(Debug, Default, Deserialize, Serialize)]
pub(super) struct Ledger {
    pub(super) models: Vec<String>,
    /// By the name of the record's file.
    pub(super) records: BTreeMap<String, Entry>,
    /// By the folder a conversation started in.
    pub(super) places: BTreeMap<String, Place>,
    pub(super) limits: Vec<Told>,
    /// The day since 1970 all there was to read was last read on.
    #[serde(default)]
    whole: Option<u64>,
    /// For Agents that delete their records, the day since 1970 before which some may have gone
    /// uncounted.
    #[serde(default)]
    pub(super) missing: BTreeMap<UsageAgent, u64>,
    /// The keys of every answer counted.
    #[serde(skip)]
    counted: HashSet<u64>,
    /// Rises with every change.
    #[serde(skip)]
    changes: u64,
}

impl Ledger {
    /// Takes up a stored ledger, whose keys follow in the order of its records; `None` for one whose
    /// parts do not fit together.
    pub(super) fn restored(mut self, mut keys: impl FnMut() -> Option<Vec<u64>>) -> Option<Self> {
        for entry in self.records.values_mut() {
            if entry
                .rows
                .iter()
                .any(|row| row.kind.model >= self.models.len())
            {
                return None;
            }
            entry.keys = keys()?;
            self.counted.extend(&entry.keys);
        }
        Some(self)
    }

    /// Names the state of the ledger, as long as it lives.
    pub(super) const fn changes(&self) -> u64 {
        self.changes
    }

    /// Where a reading of the record `source` goes on, or `None` when nothing in it is new.
    pub(super) fn unread(&self, source: &Source) -> Option<Reading> {
        let Some(entry) = self.records.get(&source.name) else {
            return Some(Reading::default());
        };
        let Source { record, .. } = source;
        let changed = (entry.size, entry.modified) != (record.size, record.modified);
        changed.then(|| entry.reading.clone())
    }

    /// Notes on `day` which records there are and whose. A reading that fails does not end one.
    pub(super) fn listed(&mut self, sources: &[Source], day: u64) {
        self.note_missing(sources, day);
        let present: HashMap<&str, &Record> = sources
            .iter()
            .map(|source| (&*source.name, &source.record))
            .collect();
        let steps = day.saturating_sub(FINE_DAYS) * u64::from(STEPS_A_DAY);
        let steps = u32::try_from(steps).unwrap_or(u32::MAX);
        for (name, entry) in &mut self.records {
            entry.fold(steps);
            if let Some(record) = present.get(record_name(name)) {
                entry.gone = None;
                // An Agent deletes what tells the accounts apart before the record itself.
                if entry.shared && !record.shared {
                    (entry.home, entry.shared) = (home(record), false);
                    self.changes += 1;
                }
                continue;
            }
            let since = *entry.gone.get_or_insert(day);
            if day.saturating_sub(since) > KEYS_KEPT_DAYS && !entry.keys.is_empty() {
                for key in std::mem::take(&mut entry.keys) {
                    self.counted.remove(&key);
                }
                self.changes += 1;
            }
        }
    }

    /// Notes which Agents may have deleted records on `day` that nobody has counted.
    fn note_missing(&mut self, sources: &[Source], day: u64) {
        for agent in UsageAgent::ALL {
            let Some(kept) = agent.deletes_after_days() else {
                continue;
            };
            let counted = self
                .whole
                .is_some_and(|whole| day.saturating_sub(whole) <= kept);
            let own = sources.iter().map(|source| &source.record);
            let mut own = own.filter(|record| record.agent == agent).peekable();
            if counted || own.peek().is_none() {
                continue;
            }
            // Where one is older, the person has the Agent keep them for longer.
            let first = day.saturating_sub(kept);
            if own.all(|record| record.modified / DAY + 1 >= first)
                && self.missing.insert(agent, first) != Some(first)
            {
                self.changes += 1;
            }
        }
    }

    /// Notes that all there was to read is read on `day`.
    pub(super) fn read_whole(&mut self, day: u64) {
        if self.whole != Some(day) {
            self.whole = Some(day);
            self.changes += 1;
        }
    }

    /// Counts the answers of `batch`, which `source` holds and nobody counted yet.
    pub(super) fn count(&mut self, source: &Source, batch: &Batch) {
        let models: Vec<usize> = batch.models.iter().map(|model| self.model(model)).collect();
        let entry = self
            .records
            .entry(source.name.clone())
            .or_insert_with(|| Entry::of(source));
        if let Some(first) = batch.answers.first() {
            entry.asked(first.at);
        }
        for given in &batch.answers {
            let changed = if self.counted.insert(given.key) {
                entry.add(given, models[given.model]);
                true
            } else {
                entry.grow(given)
            };
            self.changes += u64::from(changed);
        }
    }

    /// Notes how far the record `source` is read. `whole` says that nothing in it was left out, so it is read
    /// again only once it changes.
    pub(super) fn read(&mut self, source: &Source, reading: Reading, whole: bool) {
        let entry = self
            .records
            .entry(source.name.clone())
            .or_insert_with(|| Entry::of(source));
        if whole {
            (entry.size, entry.modified) = (source.record.size, source.record.modified);
        }
        entry.reading = reading;
        self.changes += 1;
    }

    /// Notes that what follows in `source` was asked for by `account`.
    pub(super) fn sign_in(&mut self, source: &Source, account: u64) {
        let entry = self
            .records
            .entry(source.name.clone())
            .or_insert_with(|| Entry::of(source));
        // One that is asked for nothing is not known by any time.
        entry.accounts.retain(|(since, _)| *since < u64::MAX);
        if entry
            .accounts
            .last()
            .is_none_or(|(_, last)| *last != account)
        {
            let since = if entry.accounts.is_empty() {
                0
            } else {
                u64::MAX
            };
            entry.accounts.push((since, account));
        }
        self.changes += 1;
    }

    /// Takes what an Agent was told of an allowance, unless it knows a later word. An allowance is
    /// an account's, so one of nobody knows whom says nothing.
    pub(super) fn tell(&mut self, source: &Source, mut limits: Limits) {
        let Source { record, .. } = source;
        self.use_up(source, &limits);
        // A session that runs on repeats what it was told before the window started again.
        limits
            .windows
            .retain(|window| window.resets_at.is_none_or(|at| at > limits.at));
        if limits.refused || record.shared || limits.windows.is_empty() {
            return;
        }
        let home = home(record);
        let known = self.limits.iter_mut().find(|told| {
            told.agent == record.agent && told.home == home && told.limits.id == limits.id
        });
        match known {
            Some(told) => {
                let joined = told.limits.clone().joined(limits);
                if told.limits == joined {
                    return;
                }
                told.limits = joined;
            }
            None => self.limits.push(Told {
                agent: record.agent,
                home,
                limits,
            }),
        }
        self.changes += 1;
    }

    /// Notes which windows `limits`, which stands in `source`, says are used up. Whose they are shows
    /// once the conversation is read.
    fn use_up(&mut self, source: &Source, limits: &Limits) {
        for window in &limits.windows {
            let (Some(minutes), Some(resets_at)) = (window.minutes, window.resets_at) else {
                continue;
            };
            let telling = limits.refused || minutes >= LONG_WINDOW;
            if !telling || window.used < USED_UP || limits.models.is_some() {
                continue;
            }
            let entry = self
                .records
                .entry(source.name.clone())
                .or_insert_with(|| Entry::of(source));
            entry.asked(limits.at);
            let used_up = UsedUp {
                minutes,
                resets_at,
                first: limits.at,
                last: limits.at,
            };
            used_up.join(&mut entry.used_up);
            if entry.used_up.len() > MAXIMUM_USED_UP {
                entry.used_up.remove(0);
            }
            self.changes += 1;
        }
    }

    /// Notes the place of the conversations that start in `directory`. Once no repository says so
    /// for `certain`, what one said before counts.
    pub(super) fn place(&mut self, directory: String, place: Place, certain: bool) {
        let known = self.places.get(&directory);
        if known != Some(&place) && (certain || known.is_none()) {
            self.places.insert(directory, place);
            self.changes += 1;
        }
    }

    fn model(&mut self, name: &str) -> usize {
        let known = self.models.iter().position(|model| model == name);
        known.unwrap_or_else(|| {
            self.models.push(name.to_owned());
            self.models.len() - 1
        })
    }
}

impl UsedUp {
    /// Adds what is known of this window to `known`, which holds each once and in their order.
    pub(super) fn join(self, known: &mut Vec<Self>) {
        let same = |other: &&mut Self| {
            other.minutes == self.minutes && other.resets_at.abs_diff(self.resets_at) < STEP
        };
        if let Some(other) = known.iter_mut().find(same) {
            other.first = other.first.min(self.first);
            other.last = other.last.max(self.last);
        } else {
            let after = known.partition_point(|other| other.resets_at < self.resets_at);
            known.insert(after, self);
        }
    }
}

impl Entry {
    fn of(source: &Source) -> Self {
        let Source { record, .. } = source;
        Self {
            agent: record.agent,
            home: home(record),
            shared: record.shared,
            size: 0,
            modified: 0,
            reading: source
                .conversation
                .clone()
                .or_else(|| record.conversation())
                .map_or_else(Reading::default, Reading::from),
            rows: Vec::new(),
            accounts: Vec::new(),
            used_up: Vec::new(),
            gone: None,
            keys: Vec::new(),
            growing: VecDeque::with_capacity(GROWING),
        }
    }

    /// Notes that the account named last asked for something `at` that time, in Unix milliseconds.
    fn asked(&mut self, at: u64) {
        if let Some((since, _)) = self.accounts.last_mut()
            && *since == u64::MAX
        {
            *since = at;
        }
    }

    fn add(&mut self, given: &Given, model: usize) {
        self.keys.push(given.key);
        let kind = Kind {
            step: u32::try_from(given.at / STEP).unwrap_or(u32::MAX),
            model,
            speed: given.speed,
            class: prices::class(given.sum.tokens.prompt()),
            charged: given.charged,
        };
        self.sum_of(kind).add(&given.sum);
        if self.growing.len() == GROWING {
            self.growing.pop_front();
        }
        self.growing.push_back((given.key, kind, given.sum));
    }

    /// The row of `kind`. Answers follow each other in time, so it is one of the last or a new one.
    fn sum_of(&mut self, kind: Kind) -> &mut Sum {
        let near = self.rows.len().saturating_sub(GROWING);
        let row = self.rows[near..].iter().position(|row| row.kind == kind);
        let row = row.map_or(self.rows.len(), |row| near + row);
        if row == self.rows.len() {
            self.rows.push(Row {
                kind,
                sum: Sum::default(),
            });
        }
        &mut self.rows[row].sum
    }

    /// Adds up the rows before the step `until` by quarter of an hour.
    fn fold(&mut self, until: u32) {
        let fine =
            |row: &Row| row.kind.step < until && !row.kind.step.is_multiple_of(QUARTER_STEPS);
        if !self.rows.iter().any(fine) {
            return;
        }
        let mut places: HashMap<Kind, usize> = HashMap::new();
        let mut folded: Vec<Row> = Vec::with_capacity(self.rows.len());
        for mut row in self.rows.drain(..) {
            if row.kind.step < until {
                row.kind.step -= row.kind.step % QUARTER_STEPS;
            }
            let place = *places.entry(row.kind).or_insert(folded.len());
            match folded.get_mut(place) {
                Some(known) => known.sum.add(&row.sum),
                None => folded.push(row),
            }
        }
        self.rows = folded;
    }

    /// Adds what an answer counted before has more of now. Answers whether it had.
    fn grow(&mut self, given: &Given) -> bool {
        let known = self.growing.iter_mut().find(|(key, ..)| *key == given.key);
        let Some((_, kind, counted)) = known else {
            return false;
        };
        let more = given.sum.beyond(counted);
        if more == Sum::default() {
            return false;
        }
        counted.add(&more);
        let kind = *kind;
        self.sum_of(kind).add(&more);
        true
    }
}

impl Sum {
    pub(super) const fn add(&mut self, other: &Self) {
        self.answers = self.answers.saturating_add(other.answers);
        self.searches = self.searches.saturating_add(other.searches);
        self.cost = self.cost.saturating_add(other.cost);
        let (tokens, more) = (&mut self.tokens, &other.tokens);
        tokens.input = tokens.input.saturating_add(more.input);
        tokens.cache_write = tokens.cache_write.saturating_add(more.cache_write);
        tokens.cache_write_hour = tokens
            .cache_write_hour
            .saturating_add(more.cache_write_hour);
        tokens.cache_read = tokens.cache_read.saturating_add(more.cache_read);
        tokens.output = tokens.output.saturating_add(more.output);
        tokens.reasoning = tokens.reasoning.saturating_add(more.reasoning);
    }

    /// What `self` has more of than `other`.
    const fn beyond(&self, other: &Self) -> Self {
        let (tokens, less) = (&self.tokens, &other.tokens);
        Self {
            answers: self.answers.saturating_sub(other.answers),
            tokens: Tokens {
                input: tokens.input.saturating_sub(less.input),
                cache_write: tokens.cache_write.saturating_sub(less.cache_write),
                cache_write_hour: tokens
                    .cache_write_hour
                    .saturating_sub(less.cache_write_hour),
                cache_read: tokens.cache_read.saturating_sub(less.cache_read),
                output: tokens.output.saturating_sub(less.output),
                reasoning: tokens.reasoning.saturating_sub(less.reasoning),
            },
            searches: self.searches.saturating_sub(other.searches),
            cost: self.cost.saturating_sub(other.cost),
        }
    }
}

/// The Agent's folder that `record` belongs to.
fn home(record: &Record) -> String {
    record.home.to_string_lossy().into_owned()
}

const SPEEDS: [Speed; 4] = [Speed::Standard, Speed::Fast, Speed::Ultrafast, Speed::Flex];

impl From<Row> for [u64; 14] {
    fn from(Row { kind, sum }: Row) -> Self {
        let speed = SPEEDS.iter().position(|speed| *speed == kind.speed);
        [
            kind.step.into(),
            u64::try_from(kind.model).unwrap_or(u64::MAX),
            u64::try_from(speed.unwrap_or(0)).unwrap_or(0),
            kind.class.into(),
            kind.charged.into(),
            sum.answers,
            sum.tokens.input,
            sum.tokens.cache_write,
            sum.tokens.cache_write_hour,
            sum.tokens.cache_read,
            sum.tokens.output,
            sum.tokens.reasoning,
            sum.searches,
            sum.cost,
        ]
    }
}

impl TryFrom<[u64; 14]> for Row {
    type Error = &'static str;

    fn try_from(row: [u64; 14]) -> Result<Self, Self::Error> {
        const UNFIT: &str = "a row past its bounds";
        let index = |value: u64| usize::try_from(value).map_err(|_| UNFIT);
        Ok(Self {
            kind: Kind {
                step: u32::try_from(row[0]).map_err(|_| UNFIT)?,
                model: index(row[1])?,
                speed: *SPEEDS.get(index(row[2])?).ok_or(UNFIT)?,
                class: u8::try_from(row[3]).map_err(|_| UNFIT)?,
                charged: row[4] != 0,
            },
            sum: Sum {
                answers: row[5],
                tokens: Tokens {
                    input: row[6],
                    cache_write: row[7],
                    cache_write_hour: row[8],
                    cache_read: row[9],
                    output: row[10],
                    reasoning: row[11],
                },
                searches: row[12],
                cost: row[13],
            },
        })
    }
}
