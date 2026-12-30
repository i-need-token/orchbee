//! What the Agents of one machine used, which its `orchbee-files` reads from the records those
//! Agents keep there, and what their providers still allow: the questions a Server asks and the
//! answers it passes to its Client.
//!
//! A report is a table with one row for each hour, conversation, model and writer (the
//! conversation itself or its sub-agents), and for each five minutes of the last days, so a Client
//! adds it up along any of them without asking again. The table is written by column. It names
//! conversations and folders and never holds a prompt or a reply; the title of a conversation comes
//! only when it is asked for.

use crate::MAXIMUM_SAFE_INTEGER;
use serde::{Deserialize, Serialize};

/// The most rows a report holds. Past it the oldest rows are added up by day, without their
/// conversations.
pub const MAXIMUM_USAGE_ROWS: usize = 60_000;
/// The most bytes of an answer's JSON.
pub const MAXIMUM_USAGE_ANSWER_BYTES: usize = 6 * 1024 * 1024;
/// The most conversations one question asks the titles of.
pub const MAXIMUM_USAGE_TITLES: usize = 128;
/// The most changes of the clock a question names.
pub const MAXIMUM_USAGE_OFFSETS: usize = 256;
/// The most bytes of a title.
pub const MAXIMUM_USAGE_TITLE_BYTES: usize = 256;

const MAXIMUM_NAME_BYTES: usize = 255;
const MAXIMUM_FOLDER_BYTES: usize = 4_096;
const MAXIMUM_MODELS: usize = 1_024;
const MAXIMUM_LIMITS: usize = 512;
const MAXIMUM_ACCOUNTS: usize = 512;
const MAXIMUM_ASKS: usize = 16;
const MAXIMUM_WINDOWS: usize = 16;
const MAXIMUM_REACHED: usize = 32;
/// A clock is never further from UTC than this.
const MAXIMUM_OFFSET_MINUTES: u16 = 18 * 60;
/// A window that is used up, in hundredths of a percent.
const USED_UP: u32 = 10_000;

/// How far local time is from UTC from one instant on.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsageOffset {
    /// The instant, in Unix seconds. The first offset also holds for all time before it.
    pub from: i64,
    /// Minutes east of UTC.
    pub minutes: i16,
}

/// What a Server asks a machine about its Agents' use.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum UsageQuestion {
    /// The whole report, its rows by the clock `offsets` describes, oldest first.
    Report {
        offsets: Vec<UsageOffset>,
        /// The version of the report the Client has, which needs no second copy. Without one the
        /// answer is what the machine knows already, and what is new comes with the next.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        known: Option<String>,
    },
    /// The titles of the conversations `ids` of `agent`.
    Titles { agent: String, ids: Vec<String> },
    /// What the providers still allow each account, as far as the Agents were told. It costs next to
    /// nothing to answer, so a Client may ask often.
    Limits {
        /// The version of the answer the Client has, which needs no second copy.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        known: Option<String>,
    },
    /// The same, after the Agent's own command for it ran, which asks the provider. The account is one
    /// that an answer named.
    Ask {
        agent: String,
        account: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        id: Option<String>,
        by: UsageAsker,
    },
}

/// Who has an account asked.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UsageAsker {
    /// A person, by a press of their own.
    Person,
    /// A Client by itself, while an Agent that uses the account is open and was told nothing new for a
    /// while.
    Clock,
}

/// What a machine answers.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum UsageAnswer {
    /// The report, or what the providers allow, is still what the question knows.
    Unchanged {},
    Report {
        report: Box<UsageReport>,
    },
    /// The titles in the order they were asked for, null for a conversation without one.
    Titles {
        titles: Vec<Option<String>>,
    },
    Limits {
        limits: UsageAllowances,
    },
    /// What is known now that the Agent's command said what it had to say.
    Asked {
        limits: UsageAllowances,
    },
    /// The Agent's command did not run, or did not say what the account may use.
    Refused {
        reason: UsageRefusal,
        /// When a press may run it again, in Unix milliseconds.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        until: Option<u64>,
    },
}

/// Why an Agent's own command brought no limits.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UsageRefusal {
    /// The Agent is not signed in to that account now.
    SignedOut,
    /// The account has no plan whose limits its provider tells.
    NoPlan,
    /// It ran a short while ago, and what it said then is what is known.
    TooSoon,
    /// The Agent there is older than the first version whose command is run for this.
    Outdated,
    /// It would start programs that the person set up for the Agent, so it runs for a press of theirs
    /// alone.
    PersonOnly,
    Failed,
}

/// What the providers still allow each account, without the report.
#[derive(Clone, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsageAllowances {
    /// Names this state of it, the same in every process that knows as much.
    pub version: String,
    /// Those of the Agents that are told of limits; one whose limits nobody told stands here alone.
    pub accounts: Vec<UsageAccount>,
    /// Without the windows that started again since: how much of those is used nobody said.
    pub limits: Vec<UsageLimits>,
    /// The Agents, by their canonical provider ids, whose own command can be asked on this machine.
    pub asks: Vec<String>,
}

/// What a machine's Agents used, and what their providers still allow them.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsageReport {
    /// Names this state of the report.
    pub version: String,
    /// How much of the records is read, while some are not read yet; the newest are read first.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub progress: Option<UsageProgress>,
    /// How many records are there that could not be read.
    pub unread: u32,
    /// The Agents that had deleted some of their records before anybody counted them.
    pub missing: Vec<UsageMissing>,
    /// The day the prices were looked up, as `YYYY-MM-DD`.
    pub priced: String,
    pub models: Vec<UsageModel>,
    pub projects: Vec<UsageProject>,
    pub accounts: Vec<UsageAccount>,
    pub conversations: Vec<UsageConversation>,
    /// The first minute, counted as the rows count them, whose rows are of five minutes. Those
    /// before it are of whole hours.
    pub fine_from: u32,
    pub rows: UsageRows,
    pub limits: Vec<UsageLimits>,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsageProgress {
    /// Bytes of the records read so far.
    pub read: u64,
    /// Bytes of all records; zero until they were looked for.
    pub total: u64,
}

/// An Agent whose use is not all there.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsageMissing {
    /// The canonical Agent provider id.
    pub agent: String,
    /// Some of what it used before this may be missing, in Unix milliseconds.
    pub before: u64,
}

/// A model as it is charged: the same model at another price is another entry.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsageModel {
    /// The provider's name of the model.
    pub id: String,
    /// The service it was asked from, when that was not the provider's usual one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub speed: Option<UsageSpeed>,
    /// With prompts so long that they cost more.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub long: bool,
    /// How many times the price of the provider's usual service `price` is, when `speed` has a
    /// price of its own.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub multiple: Option<f64>,
    /// How its rows are charged.
    pub price: UsagePrice,
}

/// A service of a provider beside its usual one.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UsageSpeed {
    /// Faster and dearer.
    Fast,
    /// Faster and dearer still.
    Ultrafast,
    /// Slower and cheaper.
    Flex,
}

/// How rows are charged. The `cost` of a row is added in every case.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum UsagePrice {
    /// The provider's list price, in US dollars for a million tokens of each kind.
    Listed {
        input: f64,
        cache_write: f64,
        cache_write_hour: f64,
        cache_read: f64,
        output: f64,
    },
    /// The Agent wrote down what each answer cost, and the rows' `cost` is that.
    Recorded {},
    /// No price is known.
    Unknown {},
}

/// Where conversations started: a repository, or a folder that is in none.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsageProject {
    pub name: String,
    pub path: String,
}

/// An account of an Agent's provider, as far as this machine can tell one from another.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsageAccount {
    /// The canonical Agent provider id.
    pub agent: String,
    /// Names the account on every machine it is used on, and tells nothing else of it. It is absent
    /// where the records say no more than the Agent's folder, which then stands for the account.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    /// The Agent's own folder, such as `.claude-work`: a person who keeps two accounts of one Agent
    /// apart gives each its folder. A second account of one folder has a number behind it.
    pub name: String,
}

/// One conversation, or several whose rows were added up. One that went on with another account is
/// here once for each.
#[derive(Clone, Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsageConversation {
    /// The canonical Agent provider id.
    pub agent: String,
    /// An index into `accounts`; absent when nothing says whose the conversation is.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub account: Option<usize>,
    /// An index into `projects`; absent when the records name no folder.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<usize>,
    /// The linked worktree of the project it started in, by the name of its folder; absent for the
    /// repository's own checkout and for a folder that is in no repository.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub worktree: Option<String>,
    /// The Agent's id of the conversation; absent for several added up.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
}

/// The table, one value of each column for each row, ordered by time.
#[derive(Clone, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsageRows {
    /// When the row begins, in minutes from 1970-01-01 00:00 on the clock that was asked for.
    pub minute: Vec<u32>,
    /// An index into `conversations`.
    pub conversation: Vec<usize>,
    /// An index into `models`.
    pub model: Vec<usize>,
    /// 1 for what sub-agents used, 0 for the conversation itself.
    pub subagent: Vec<u8>,
    pub answers: Vec<u64>,
    pub input: Vec<u64>,
    pub cache_write: Vec<u64>,
    pub cache_write_hour: Vec<u64>,
    pub cache_read: Vec<u64>,
    pub output: Vec<u64>,
    /// The part of `output` the model wrote for itself.
    pub reasoning: Vec<u64>,
    /// What the row costs beyond its tokens' list price, in millionths of a US dollar.
    pub cost: Vec<u64>,
}

/// What a provider allows one account of an Agent, as the Agent was last told.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsageLimits {
    /// An index into `accounts`.
    pub account: usize,
    /// The provider's name of the plan.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plan: Option<String>,
    /// When the Agent was told, in Unix milliseconds.
    pub at: u64,
    pub windows: Vec<UsageWindow>,
}

/// One allowance that fills up and starts again.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsageWindow {
    /// How long it lasts, in minutes: 300 for five hours, 10080 for a week.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub minutes: Option<u32>,
    /// The models it is for, when it is not for all.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub models: Option<String>,
    /// How much of it is used, in hundredths of a percent; absent when nothing says so.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub used: Option<u32>,
    /// When it starts again, in Unix milliseconds.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resets_at: Option<u64>,
    /// The last times it was used up, oldest first.
    pub reached: Vec<UsageReached>,
}

/// One time a window was used up.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsageReached {
    /// When it was, in Unix milliseconds.
    pub at: u64,
    /// When it started again after that, in Unix milliseconds.
    pub resets_at: u64,
}

/// A text of 1 to `maximum` bytes without control characters.
fn text(value: &str, maximum: usize) -> bool {
    (1..=maximum).contains(&value.len()) && !value.chars().any(char::is_control)
}

/// Makes `value` a [`text`]: with a space for each control character, cut to `maximum` bytes.
fn fit(value: &mut String, maximum: usize) {
    if text(value, maximum) {
        return;
    }
    let mut fitted = String::new();
    for character in value.chars() {
        if fitted.len() + character.len_utf8() > maximum {
            break;
        }
        fitted.push(if character.is_control() {
            ' '
        } else {
            character
        });
    }
    if fitted.is_empty() {
        fitted.push('?');
    }
    *value = fitted;
}

impl UsageQuestion {
    /// Whether every part is within its bounds.
    #[must_use]
    pub fn valid(&self) -> bool {
        match self {
            Self::Report { offsets, known } => {
                (1..=MAXIMUM_USAGE_OFFSETS).contains(&offsets.len())
                    && offsets.is_sorted_by(|earlier, later| earlier.from < later.from)
                    && offsets.iter().all(|offset| {
                        offset.from.unsigned_abs() <= MAXIMUM_SAFE_INTEGER
                            && offset.minutes.unsigned_abs() <= MAXIMUM_OFFSET_MINUTES
                    })
                    && known
                        .as_deref()
                        .is_none_or(|known| text(known, MAXIMUM_NAME_BYTES))
            }
            Self::Titles { agent, ids } => {
                text(agent, MAXIMUM_NAME_BYTES)
                    && ids.len() <= MAXIMUM_USAGE_TITLES
                    && ids.iter().all(|id| text(id, MAXIMUM_NAME_BYTES))
            }
            Self::Limits { known } => known
                .as_deref()
                .is_none_or(|known| text(known, MAXIMUM_NAME_BYTES)),
            Self::Ask {
                agent, account, id, ..
            } => [agent, account]
                .into_iter()
                .chain(id)
                .all(|name| text(name, MAXIMUM_NAME_BYTES)),
        }
    }
}

impl UsageAnswer {
    /// Whether it answers `question` and every part is within its bounds.
    #[must_use]
    pub fn answers(&self, question: &UsageQuestion) -> bool {
        match (self, question) {
            (
                Self::Unchanged {},
                UsageQuestion::Report { known, .. } | UsageQuestion::Limits { known },
            ) => known.is_some(),
            (Self::Report { report }, UsageQuestion::Report { .. }) => report.valid(),
            (Self::Titles { titles }, UsageQuestion::Titles { ids, .. }) => {
                titles.len() == ids.len()
                    && titles
                        .iter()
                        .flatten()
                        .all(|title| text(title, MAXIMUM_USAGE_TITLE_BYTES))
            }
            (Self::Limits { limits }, UsageQuestion::Limits { .. })
            | (Self::Asked { limits }, UsageQuestion::Ask { .. }) => limits.valid(),
            (Self::Refused { until, .. }, UsageQuestion::Ask { .. }) => {
                until.is_none_or(|until| until <= MAXIMUM_SAFE_INTEGER)
            }
            _ => false,
        }
    }
}

impl UsageReport {
    /// Brings every name and count within its bounds. Records hold whatever an Agent wrote, and one
    /// odd name in them must not cost the whole report.
    pub fn fit(&mut self) {
        for model in &mut self.models {
            fit(&mut model.id, MAXIMUM_NAME_BYTES);
        }
        for project in &mut self.projects {
            fit(&mut project.name, MAXIMUM_NAME_BYTES);
            fit(&mut project.path, MAXIMUM_FOLDER_BYTES);
        }
        fit_accounts(&mut self.accounts);
        for conversation in &mut self.conversations {
            fit(&mut conversation.agent, MAXIMUM_NAME_BYTES);
            for name in [&mut conversation.worktree, &mut conversation.id] {
                name.iter_mut()
                    .for_each(|name| fit(name, MAXIMUM_NAME_BYTES));
            }
        }
        for column in self.rows.counts_mut() {
            for count in column {
                *count = (*count).min(MAXIMUM_SAFE_INTEGER);
            }
        }
        fit_limits(&mut self.limits);
    }

    /// Whether every part is within its bounds and every index names an entry.
    #[must_use]
    pub fn valid(&self) -> bool {
        text(&self.version, MAXIMUM_NAME_BYTES)
            && self
                .progress
                .is_none_or(|progress| progress.read.max(progress.total) <= MAXIMUM_SAFE_INTEGER)
            && self.missing.iter().all(|missing| {
                text(&missing.agent, MAXIMUM_NAME_BYTES) && missing.before <= MAXIMUM_SAFE_INTEGER
            })
            && self.priced.len() == "2026-01-01".len()
            && self.models.len() <= MAXIMUM_MODELS
            && self.models.iter().all(UsageModel::valid)
            && self.projects.iter().all(|project| {
                text(&project.name, MAXIMUM_NAME_BYTES) && text(&project.path, MAXIMUM_FOLDER_BYTES)
            })
            && self.accounts.iter().all(UsageAccount::valid)
            && self.conversations.iter().all(|conversation| {
                let names = [&conversation.worktree, &conversation.id];
                text(&conversation.agent, MAXIMUM_NAME_BYTES)
                    && conversation
                        .account
                        .is_none_or(|account| account < self.accounts.len())
                    && conversation
                        .project
                        .is_none_or(|project| project < self.projects.len())
                    && names
                        .into_iter()
                        .flatten()
                        .all(|name| text(name, MAXIMUM_NAME_BYTES))
            })
            && self.rows.valid(self.conversations.len(), self.models.len())
            && valid_limits(&self.limits, self.accounts.len())
    }
}

impl UsageAllowances {
    /// Brings every name and count within its bounds, as those of a report.
    pub fn fit(&mut self) {
        self.accounts.truncate(MAXIMUM_ACCOUNTS);
        fit_accounts(&mut self.accounts);
        let accounts = self.accounts.len();
        self.limits.retain(|limits| limits.account < accounts);
        fit_limits(&mut self.limits);
    }

    /// Whether every part is within its bounds and every index names an entry.
    #[must_use]
    pub fn valid(&self) -> bool {
        text(&self.version, MAXIMUM_NAME_BYTES)
            && self.accounts.len() <= MAXIMUM_ACCOUNTS
            && self.accounts.iter().all(UsageAccount::valid)
            && valid_limits(&self.limits, self.accounts.len())
            && self.asks.len() <= MAXIMUM_ASKS
            && self
                .asks
                .iter()
                .all(|agent| text(agent, MAXIMUM_NAME_BYTES))
    }
}

fn fit_accounts(accounts: &mut [UsageAccount]) {
    for account in accounts {
        fit(&mut account.name, MAXIMUM_NAME_BYTES);
    }
}

fn fit_limits(limits: &mut Vec<UsageLimits>) {
    limits.truncate(MAXIMUM_LIMITS);
    for limits in limits {
        limits.windows.truncate(MAXIMUM_WINDOWS);
        let models = limits.windows.iter_mut().map(|window| &mut window.models);
        for name in models.chain([&mut limits.plan]) {
            name.iter_mut()
                .for_each(|name| fit(name, MAXIMUM_NAME_BYTES));
        }
    }
}

/// Whether `limits` are within their bounds and each names one of `accounts`.
fn valid_limits(limits: &[UsageLimits], accounts: usize) -> bool {
    limits.len() <= MAXIMUM_LIMITS
        && limits
            .iter()
            .all(|limits| limits.account < accounts && limits.valid())
}

impl UsageAccount {
    fn valid(&self) -> bool {
        [&self.agent, &self.name]
            .into_iter()
            .chain(&self.id)
            .all(|name| text(name, MAXIMUM_NAME_BYTES))
    }
}

impl UsageModel {
    fn valid(&self) -> bool {
        let priced = match self.price {
            UsagePrice::Listed {
                input,
                cache_write,
                cache_write_hour,
                cache_read,
                output,
            } => [input, cache_write, cache_write_hour, cache_read, output]
                .iter()
                .all(|rate| rate.is_finite() && *rate >= 0.0),
            UsagePrice::Recorded {} | UsagePrice::Unknown {} => true,
        };
        let multiple = self
            .multiple
            .is_none_or(|multiple| multiple.is_finite() && multiple > 0.0);
        priced && multiple && text(&self.id, MAXIMUM_NAME_BYTES)
    }
}

impl UsageRows {
    /// How many rows there are.
    #[must_use]
    pub const fn len(&self) -> usize {
        self.minute.len()
    }

    #[must_use]
    pub const fn is_empty(&self) -> bool {
        self.minute.is_empty()
    }

    const fn counts_mut(&mut self) -> [&mut Vec<u64>; 8] {
        [
            &mut self.answers,
            &mut self.input,
            &mut self.cache_write,
            &mut self.cache_write_hour,
            &mut self.cache_read,
            &mut self.output,
            &mut self.reasoning,
            &mut self.cost,
        ]
    }

    fn valid(&self, conversations: usize, models: usize) -> bool {
        let counts = [
            &self.answers,
            &self.input,
            &self.cache_write,
            &self.cache_write_hour,
            &self.cache_read,
            &self.output,
            &self.reasoning,
            &self.cost,
        ];
        self.len() <= MAXIMUM_USAGE_ROWS
            && self.conversation.len() == self.len()
            && self.model.len() == self.len()
            && self.subagent.len() == self.len()
            && self.minute.is_sorted()
            && self.conversation.iter().all(|index| *index < conversations)
            && self.model.iter().all(|index| *index < models)
            && self.subagent.iter().all(|subagent| *subagent <= 1)
            && counts.iter().all(|column| {
                column.len() == self.len()
                    && column.iter().all(|value| *value <= MAXIMUM_SAFE_INTEGER)
            })
    }
}

impl UsageLimits {
    fn valid(&self) -> bool {
        self.plan
            .as_deref()
            .is_none_or(|plan| text(plan, MAXIMUM_NAME_BYTES))
            && self.at <= MAXIMUM_SAFE_INTEGER
            && self.windows.len() <= MAXIMUM_WINDOWS
            && self.windows.iter().all(|window| {
                window.used.is_none_or(|used| used <= USED_UP)
                    && window
                        .models
                        .as_deref()
                        .is_none_or(|models| text(models, MAXIMUM_NAME_BYTES))
                    && window.resets_at.is_none_or(|at| at <= MAXIMUM_SAFE_INTEGER)
                    && window.reached.len() <= MAXIMUM_REACHED
                    && window
                        .reached
                        .iter()
                        .all(|reached| reached.at.max(reached.resets_at) <= MAXIMUM_SAFE_INTEGER)
            })
    }
}

#[cfg(test)]
mod tests;
