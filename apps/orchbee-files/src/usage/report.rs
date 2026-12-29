//! The report a Client pivots, made from the ledger: one row for each time on the Client's clock,
//! conversation, model and writer.

use std::collections::{BTreeMap, HashMap};

use orchbee_agent_records::usage::Speed;
use orchbee_files_protocol::{
    UsageConversation, UsageMissing, UsageModel, UsageOffset, UsagePrice, UsageProgress,
    UsageProject, UsageReport, UsageRows, UsageSpeed,
};

use super::{
    accounts::Accounts,
    known::Known,
    ledger::{DAY, Kind, Ledger, STEP, STEPS_A_DAY, Sum},
    prices::{self, Price, Prices},
};

const MINUTES_AN_HOUR: u32 = 60;
const MINUTES_A_DAY: u32 = 24 * MINUTES_AN_HOUR;
/// How far back the rows are of five minutes, in minutes: the last day, and the one before it to
/// compare it with.
const FINE: u32 = 2 * MINUTES_A_DAY;

/// What a report is made with.
pub(super) struct Making<'a> {
    pub(super) ledger: &'a Ledger,
    /// What the accounts were told beside the ledger.
    pub(super) known: &'a [Known],
    pub(super) prices: &'a Prices,
    /// The clock its rows are read from.
    pub(super) offsets: &'a [UsageOffset],
    /// Unix milliseconds.
    pub(super) now: u64,
    /// How many records could not be read.
    pub(super) unread: u32,
}

/// What sets one row apart from the others, in the order the rows are given.
type Key = (u32, usize, usize, bool);

#[derive(Default)]
struct Tables {
    models: Vec<UsageModel>,
    projects: Vec<UsageProject>,
    conversations: Vec<UsageConversation>,
    /// Where each conversation stands.
    places: HashMap<UsageConversation, usize>,
}

impl Making<'_> {
    /// The report with at most `maximum` rows. Past them the oldest rows are added up by day and
    /// lose their conversations.
    pub(super) fn report(
        &self,
        version: String,
        progress: Option<UsageProgress>,
        maximum: usize,
    ) -> UsageReport {
        let fine_from = hour(self.minute(self.now).saturating_sub(FINE));
        let mut tables = Tables::default();
        let mut accounts = Accounts::of(self.ledger, self.known);
        let mut rows = self.rows(&mut tables, fine_from, &mut accounts);
        if rows.len() > maximum {
            rows = tables.folded(rows, maximum);
        }
        let mut table = UsageRows::default();
        for ((minute, conversation, model, subagent), sum) in rows {
            table.minute.push(minute);
            table.conversation.push(conversation);
            table.model.push(model);
            table.subagent.push(subagent.into());
            table.answers.push(sum.answers);
            table.input.push(sum.tokens.input);
            table.cache_write.push(sum.tokens.cache_write);
            table.cache_write_hour.push(sum.tokens.cache_write_hour);
            table.cache_read.push(sum.tokens.cache_read);
            table.output.push(sum.tokens.output);
            table.reasoning.push(sum.tokens.reasoning);
            table.cost.push(sum.cost);
        }
        let missing = self.ledger.missing.iter();
        let missing = missing.map(|(agent, day)| UsageMissing {
            agent: agent.id().to_owned(),
            before: day * DAY,
        });
        let mut report = UsageReport {
            version,
            progress,
            unread: self.unread,
            missing: missing.collect(),
            priced: self.prices.checked.to_owned(),
            models: tables.models,
            projects: tables.projects,
            accounts: accounts.named(),
            conversations: tables.conversations,
            fine_from,
            rows: table,
            limits: accounts.limits(self.now),
        };
        report.fit();
        report
    }

    /// The rows of the ledger, those before `fine_from` by hour.
    fn rows(
        &self,
        tables: &mut Tables,
        fine_from: u32,
        accounts: &mut Accounts<'_>,
    ) -> BTreeMap<Key, Sum> {
        let mut rows: BTreeMap<Key, Sum> = BTreeMap::new();
        let mut models: HashMap<(Kind, u32), (usize, f64)> = HashMap::new();
        for entry in self.ledger.records.values() {
            if entry.rows.is_empty() {
                continue;
            }
            let directory = entry.reading.directory.as_deref();
            let place = directory.and_then(|directory| self.ledger.places.get(directory));
            let project = directory.map(|directory| {
                tables.project(place.map_or(directory, |place| &place.path), || {
                    place.map_or(directory, |place| &place.project).to_owned()
                })
            });
            let whose = accounts.whose(entry);
            let mut last = None;
            for row in &entry.rows {
                let at = u64::from(row.kind.step) * STEP;
                // The answers of a row are from any time within its step.
                let account = whose.at(at + STEP - 1);
                if let Some(account) = account {
                    accounts.answered(account, at);
                }
                let conversation = match last {
                    Some((known, conversation)) if known == account => conversation,
                    _ => tables.conversation(UsageConversation {
                        agent: entry.agent.id().to_owned(),
                        account,
                        project,
                        worktree: place.and_then(|place| place.worktree.clone()),
                        id: entry.reading.conversation.clone(),
                    }),
                };
                last = Some((account, conversation));
                let day = row.kind.step / STEPS_A_DAY;
                let kind = Kind {
                    step: 0,
                    ..row.kind
                };
                let (model, search) = *models
                    .entry((kind, day))
                    .or_insert_with(|| self.model(tables, row.kind, day));
                let mut sum = row.sum;
                // A thousand searches cost `search` dollars, one as many thousandths of a dollar.
                sum.cost += (sum.searches as f64 * search * 1_000.0).round() as u64;
                let minute = self.minute(at);
                let minute = if minute < fine_from {
                    hour(minute)
                } else {
                    minute
                };
                rows.entry((minute, conversation, model, entry.reading.subagent))
                    .or_default()
                    .add(&sum);
            }
        }
        rows
    }

    /// Where the model of rows of `kind` stands in the report, and what a thousand web searches
    /// cost beside its tokens.
    fn model(&self, tables: &mut Tables, kind: Kind, day: u32) -> (usize, f64) {
        let name = self.ledger.models[kind.model].as_str();
        let known = self.prices.find(name);
        let listed = known.and_then(|model| model.price(day, kind.class, kind.speed));
        let listed = listed.or_else(|| prices::is_free(name).then(Price::default));
        let price = match listed {
            _ if kind.charged => UsagePrice::Recorded {},
            Some(price) => UsagePrice::Listed {
                input: price.rates.input,
                cache_write: price.rates.cache_write,
                cache_write_hour: price.rates.cache_write_hour,
                cache_read: price.rates.cache_read,
                output: price.rates.output,
            },
            None => UsagePrice::Unknown {},
        };
        let model = UsageModel {
            id: known.map_or(name, |model| model.name).to_owned(),
            speed: match kind.speed {
                Speed::Standard => None,
                Speed::Fast => Some(UsageSpeed::Fast),
                Speed::Ultrafast => Some(UsageSpeed::Ultrafast),
                Speed::Flex => Some(UsageSpeed::Flex),
            },
            long: !kind.charged && listed.is_some_and(|price| price.long),
            multiple: listed
                .filter(|_| !kind.charged)
                .and_then(|price| price.multiple),
            price,
        };
        let search = if kind.charged { None } else { listed };
        let search = search.map_or(0.0, |price| price.search);
        let at = tables.models.iter().position(|known| *known == model);
        let at = at.unwrap_or_else(|| {
            tables.models.push(model);
            tables.models.len() - 1
        });
        (at, search)
    }

    /// The minute since 1970 the Client's clock showed at `at`, in Unix milliseconds.
    fn minute(&self, at: u64) -> u32 {
        let seconds = i64::try_from(at / 1_000).unwrap_or(i64::MAX);
        let after = self
            .offsets
            .partition_point(|offset| offset.from <= seconds);
        let offset = self.offsets.get(after.saturating_sub(1));
        let minutes = offset.map_or(0, |offset| i64::from(offset.minutes));
        u32::try_from(seconds / 60 + minutes).unwrap_or(0)
    }
}

const fn hour(minute: u32) -> u32 {
    minute - minute % MINUTES_AN_HOUR
}

impl Tables {
    fn project(&mut self, path: &str, name: impl FnOnce() -> String) -> usize {
        let known = self
            .projects
            .iter()
            .position(|project| project.path == path);
        known.unwrap_or_else(|| {
            self.projects.push(UsageProject {
                name: name(),
                path: path.to_owned(),
            });
            self.projects.len() - 1
        })
    }

    fn conversation(&mut self, conversation: UsageConversation) -> usize {
        let conversations = &mut self.conversations;
        let place = self.places.entry(conversation);
        *place.or_insert_with_key(|conversation| {
            conversations.push(conversation.clone());
            conversations.len() - 1
        })
    }

    /// `rows` with the oldest added up by day until at most `maximum` are left: first without their
    /// conversations, and where that is not enough without their projects.
    fn folded(&mut self, rows: BTreeMap<Key, Sum>, maximum: usize) -> BTreeMap<Key, Sum> {
        let kept = maximum / 2;
        let first_kept = rows.keys().rev().nth(kept);
        let first_kept = first_kept.map_or(0, |(minute, ..)| *minute);
        let first_kept = first_kept.next_multiple_of(MINUTES_A_DAY);
        let mut folded = BTreeMap::new();
        for projects in [true, false] {
            folded = BTreeMap::new();
            for ((minute, conversation, model, subagent), sum) in &rows {
                let mut key = (*minute, *conversation, *model, *subagent);
                if *minute < first_kept {
                    let mut whose = self.conversations[*conversation].clone();
                    whose.id = None;
                    if !projects {
                        (whose.project, whose.worktree) = (None, None);
                    }
                    key.0 = minute - minute % MINUTES_A_DAY;
                    key.1 = self.conversation(whose);
                }
                folded.entry(key).or_insert_with(Sum::default).add(sum);
            }
            if folded.len() <= maximum {
                return folded;
            }
        }
        while folded.len() > maximum {
            folded.pop_first();
        }
        folded
    }
}
