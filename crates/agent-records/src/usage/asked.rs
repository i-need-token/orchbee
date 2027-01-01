//! The Agents' own commands that say how much the account they are signed in to may still use, and
//! what they answer. Such a command asks the provider, but no model, so it costs nothing of what it
//! tells. Whatever else it prints, such as whose account it is, is not read.

use super::{
    Limits, UsageAgent,
    codex::RateLimits,
    quota::Bucket,
    rows::{FIVE_HOURS, Row, WEEK, gathered, row},
};
use crate::{times::rfc3339_milliseconds, version::Version};
use orchbee_local_runtime::Questions;
use serde::{Deserialize, de::IgnoredAny};
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
};

/// What Claude Code is asked, over the channel by which another program steers it. No prompt comes with
/// it, so no model is asked. The parameter spares it the transcripts of seven days, which would only
/// tell what the limits went to.
const CLAUDE_CODE: &str = concat!(
    r#"{"type":"control_request","request_id":"limits","#,
    r#""request":{"subtype":"get_usage","skip_behaviors":true}}"#,
    "\n",
);
/// The name of the question there.
const CLAUDE_CODE_QUESTION: &str = "limits";
/// What Codex is asked, with the name of who asks, as its documentation wants it. No thread begins,
/// so no model is asked. The parameter spares the provider a second request, for the resets that the
/// person may still use.
const CODEX: &str = concat!(
    r#"{"id":1,"method":"initialize","params":{"clientInfo":"#,
    r#"{"name":"orchbee","title":"Orchbee","version":""#,
    env!("CARGO_PKG_VERSION"),
    r#""}}}"#,
    "\n",
    r#"{"method":"initialized"}"#,
    "\n",
    r#"{"id":2,"method":"account/rateLimits/read","#,
    r#""params":{"excludeResetCreditDetails":true}}"#,
    "\n",
);
/// The number of the question among them.
const CODEX_QUESTION: u64 = 2;
/// The first Codex that takes the question in this form.
const CODEX_SINCE: &str = "0.154.0";

/// An Agent's own command, as it is typed for a script.
#[derive(Clone, Copy, Debug)]
pub struct OwnCommand {
    /// The name of the Agent's program.
    pub program: &'static str,
    /// What stands in the environment of its every run, so that it does nothing but answer.
    pub variables: &'static [(&'static str, &'static str)],
    /// What has it say how it is signed in, without a word to the provider, where it has that.
    pub sign_in: Option<&'static [&'static str]>,
    /// What has it ask the provider.
    pub question: &'static [&'static str],
    /// What it is asked then, where that has it answer another program.
    pub questions: Option<Questions<'static>>,
    /// The first version that is asked, by what its `--version` says. None where an older one says
    /// so itself in its answer.
    pub since: Option<&'static str>,
    read: fn(&str, u64) -> Said,
}

/// What came of a question.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Said {
    /// All that the account may use: an allowance that is not here it does not have.
    Limits(Vec<Limits>),
    /// Nobody is signed in there.
    SignedOut,
    /// The account has no plan whose limits its provider tells.
    NoPlan,
    /// The provider was asked too often.
    TooOften,
    /// The Agent is too old to be asked.
    Outdated,
    /// None of this.
    Nothing,
}

impl UsageAgent {
    /// The command that asks for the limits of the Agent's account.
    #[must_use]
    pub const fn own_command(self) -> Option<OwnCommand> {
        match self {
            Self::ClaudeCode => Some(OwnCommand {
                program: "claude",
                variables: &[("DISABLE_TELEMETRY", "1")],
                sign_in: Some(&["auth", "status"]),
                // In safe mode it leaves the person's own hooks, plugins and servers alone.
                question: &[
                    "-p",
                    "--safe-mode",
                    "--input-format",
                    "stream-json",
                    "--output-format",
                    "stream-json",
                    "--verbose",
                    "--no-session-persistence",
                ],
                questions: Some(Questions {
                    lines: CLAUDE_CODE,
                    answered: |printed| steered::<IgnoredAny>(printed).is_some(),
                }),
                // Those before could lose the sign-in when a run ended while it was renewed.
                since: Some("2.1.352"),
                read: claude,
            }),
            Self::Antigravity => Some(OwnCommand {
                program: "agy",
                variables: &[("AGY_CLI_DISABLE_AUTO_UPDATE", "true")],
                sign_in: None,
                question: &["usage", "--json"],
                questions: None,
                // The first whose status line is heard, too, so that a person needs one release for both.
                since: Some("1.6.2"),
                read: antigravity,
            }),
            Self::Codex => Some(OwnCommand {
                program: "codex",
                variables: &[],
                sign_in: None,
                question: &["app-server"],
                questions: Some(Questions {
                    lines: CODEX,
                    answered: |printed| reply::<IgnoredAny>(printed).is_some(),
                }),
                since: None,
                read: codex,
            }),
            _ => None,
        }
    }
}

impl OwnCommand {
    /// Whether the version in `printed`, what the program says of itself, is `since` or a later one.
    #[must_use]
    pub fn is_since(printed: &str, since: &str) -> bool {
        let dotted = printed.split_whitespace().filter(|word| word.contains('.'));
        let mut versions = dotted.filter_map(|word| Version::parse(word.trim_start_matches('v')));
        versions.next() >= Version::parse(since)
    }

    /// Whether the question would be about the account in the folder `home`, by what
    /// [`Self::sign_in`] printed.
    ///
    /// # Errors
    ///
    /// What the question would come to otherwise.
    pub fn signed_in(printed: &str, home: &Path) -> Result<(), Said> {
        let object = printed.find('{').zip(printed.rfind('}'));
        let object = object.and_then(|(first, last)| printed.get(first..=last));
        let Some(status) = object.and_then(|text| serde_json::from_str::<Status>(text).ok()) else {
            return Err(Said::Nothing);
        };
        // The person's own wrapper of the command may name it a folder of its own.
        let real = |folder: &Path| folder.canonicalize().ok();
        let elsewhere = status
            .config_directory
            .is_some_and(|folder| real(&folder) != real(home));
        match status.auth_method.as_str() {
            "none" => Err(Said::SignedOut),
            _ if elsewhere => Err(Said::SignedOut),
            "api_key" | "api_key_helper" | "third_party" => Err(Said::NoPlan),
            _ => Ok(()),
        }
    }

    /// What the question's output `printed` says, `at` that time in Unix milliseconds, or else what
    /// it `complained` of on the standard error.
    #[must_use]
    pub fn answer(&self, printed: &str, complained: &str, at: u64) -> Said {
        match (self.read)(printed, at) {
            Said::Nothing => complaint(complained),
            said => said,
        }
    }
}

/// How Claude Code says it is signed in.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Status {
    auth_method: String,
    config_directory: Option<PathBuf>,
}

/// A message of Claude Code to the program that steers it.
#[derive(Deserialize)]
struct Steered<T> {
    response: Answer<T>,
}

#[derive(Deserialize)]
struct Answer<T> {
    request_id: String,
    /// None where the question was refused.
    response: Option<T>,
}

#[derive(Deserialize)]
struct Usage {
    /// The plan, such as `max`.
    subscription_type: Option<String>,
    /// False for an account without a plan, such as one that is charged by use.
    rate_limits_available: bool,
    /// None where the provider did not tell them.
    rate_limits: Option<Meters>,
}

#[derive(Deserialize)]
struct Meters {
    /// What the provider said within the last minute. Where it does not answer, Claude Code tells
    /// what it said up to an hour ago, and leaves this out.
    limits: Option<Vec<Meter>>,
}

#[derive(Deserialize)]
struct Meter {
    kind: String,
    percent: f64,
    resets_at: Option<String>,
    scope: Option<Scope>,
}

#[derive(Deserialize)]
struct Scope {
    model: Option<Labelled>,
}

#[derive(Deserialize)]
struct Labelled {
    display_name: String,
}

/// The answer to the question about the limits among the messages in `printed`, one in each line.
fn steered<'a, T: Deserialize<'a>>(printed: &'a str) -> Option<Answer<T>> {
    let lines = printed.lines();
    let messages = lines.filter_map(|line| serde_json::from_str::<Steered<T>>(line.trim()).ok());
    let mut answers = messages.map(|message| message.response);
    answers.find(|answer| answer.request_id == CLAUDE_CODE_QUESTION)
}

/// What Claude Code answers. Why the provider told it nothing it does not say.
fn claude(printed: &str, at: u64) -> Said {
    let usage = steered::<Usage>(printed).and_then(|answer| answer.response);
    let Some(usage) = usage else {
        return Said::Nothing;
    };
    if !usage.rate_limits_available {
        return Said::NoPlan;
    }
    let Some(meters) = usage.rate_limits.and_then(|told| told.limits) else {
        return Said::Nothing;
    };
    if meters.is_empty() {
        return Said::NoPlan;
    }
    let plan = usage.subscription_type.as_deref();
    let limits = gathered(meters.into_iter().filter_map(Meter::row), plan, at);
    if limits.is_empty() {
        Said::Nothing
    } else {
        Said::Limits(limits)
    }
}

impl Meter {
    /// What it says of a window. Meters of anything but the Agent's models are none of its limits.
    fn row(self) -> Option<Row> {
        let (minutes, models) = match (self.kind.as_str(), self.scope) {
            ("session", _) => (FIVE_HOURS, None),
            ("weekly_all", _) => (WEEK, None),
            ("weekly_scoped", Some(Scope { model: Some(model) })) => {
                (WEEK, Some(model.display_name))
            }
            _ => return None,
        };
        let resets_at = self.resets_at.as_deref().and_then(rfc3339_milliseconds);
        Some(row(minutes, models, self.percent, resets_at))
    }
}

/// What Antigravity answers, in one line.
#[derive(Deserialize)]
struct Envelope {
    error: Option<String>,
    command: Option<Command>,
}

#[derive(Deserialize)]
struct Command {
    data: Option<Quota>,
}

#[derive(Deserialize)]
struct Quota {
    groups: Option<Vec<Group>>,
}

/// Models that share their limits.
#[derive(Deserialize)]
struct Group {
    name: String,
    buckets: Option<Vec<Told>>,
}

#[derive(Deserialize)]
struct Told {
    /// Such as `gemini-5h` or `3p-weekly`.
    id: Option<String>,
    /// Such as `5h` or `weekly`.
    window: Option<String>,
    #[serde(flatten)]
    bucket: Bucket,
}

fn antigravity(printed: &str, at: u64) -> Said {
    let lines = printed.lines();
    let mut envelopes = lines.filter_map(|line| serde_json::from_str::<Envelope>(line.trim()).ok());
    let told = envelopes.find(|told| told.error.is_some() || told.command.is_some());
    let Some(Envelope { error, command }) = told else {
        return Said::Nothing;
    };
    if let Some(error) = error {
        return refused(&error);
    }
    let Some(quota) = command.and_then(|command| command.data) else {
        return Said::Nothing;
    };
    let groups = quota.groups.unwrap_or_default().into_iter();
    let limits = gathered(groups.flat_map(Group::rows), None, at);
    if limits.is_empty() {
        Said::NoPlan
    } else {
        Said::Limits(limits)
    }
}

impl Group {
    fn rows(self) -> impl Iterator<Item = Row> {
        let Self { name, buckets } = self;
        let buckets = buckets.unwrap_or_default().into_iter();
        buckets.filter_map(move |Told { id, window, bucket }| {
            let names = [id, window].into_iter().flatten();
            let mut rows = names.filter_map(|window| bucket.row(&window, Some(&name)));
            rows.next()
        })
    }
}

/// A message of Codex, as far as it matters here.
#[derive(Deserialize)]
struct Reply<T> {
    id: u64,
    result: Option<T>,
    error: Option<Refused>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Allowances<'a> {
    /// All of them, by their own names.
    #[serde(borrow, default)]
    rate_limits_by_limit_id: Option<BTreeMap<String, RateLimits<'a>>>,
    /// The account's main one.
    #[serde(borrow, default)]
    rate_limits: Option<RateLimits<'a>>,
}

#[derive(Deserialize)]
struct Refused {
    message: String,
}

/// How Codex greets who asks.
#[derive(Deserialize)]
struct Greeting {
    result: Greeted,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Greeted {
    /// The name of who asks, a slash, and Codex's version before more.
    user_agent: String,
}

/// The answer to the question about the limits among the messages in `printed`, one in each line.
fn reply<'a, T: Deserialize<'a>>(printed: &'a str) -> Option<Reply<T>> {
    let lines = printed.lines();
    let mut replies = lines.filter_map(|line| serde_json::from_str::<Reply<T>>(line.trim()).ok());
    replies.find(|reply| {
        reply.id == CODEX_QUESTION && (reply.result.is_some() || reply.error.is_some())
    })
}

/// Whether the Codex that greeted in `printed` does not know the question yet.
fn older(printed: &str) -> bool {
    let mut lines = printed.lines();
    let greeting = lines.find_map(|line| serde_json::from_str::<Greeting>(line.trim()).ok());
    greeting.is_some_and(|Greeting { result }| {
        let version = result.user_agent.split_once('/');
        version.is_some_and(|(_, version)| !OwnCommand::is_since(version, CODEX_SINCE))
    })
}

fn codex(printed: &str, at: u64) -> Said {
    let Some(Reply { result, error, .. }) = reply::<Allowances<'_>>(printed) else {
        return Said::Nothing;
    };
    if let Some(Refused { message }) = error {
        let says = |any: &[&str]| any.iter().any(|words| message.contains(words));
        return if says(&["chatgpt authentication required"]) {
            Said::NoPlan
        } else if says(&["authentication required", "sign in again", "failed: 401"]) {
            Said::SignedOut
        } else if says(&["failed: 429"]) {
            Said::TooOften
        } else if older(printed) {
            Said::Outdated
        } else {
            Said::Nothing
        };
    }
    let allowances = result.map(|told| {
        let all = told.rate_limits_by_limit_id.map(BTreeMap::into_values);
        let all = all.map_or_else(Vec::new, Iterator::collect);
        let main = told.rate_limits.filter(|_| all.is_empty());
        all.into_iter().chain(main)
    });
    let limits = allowances.into_iter().flatten();
    let limits: Vec<Limits> = limits.filter_map(|allowance| allowance.told(at)).collect();
    if limits.is_empty() {
        Said::NoPlan
    } else {
        Said::Limits(limits)
    }
}

/// What the last error in `complained`, an Agent's standard error, comes to.
fn complaint(complained: &str) -> Said {
    let mut errors = complained.lines().filter_map(|line| {
        let (head, error) = line.split_once(':')?;
        head.trim().eq_ignore_ascii_case("error").then_some(error)
    });
    errors.next_back().map_or(Said::Nothing, refused)
}

/// What an Agent's own words for a failure come to.
fn refused(error: &str) -> Said {
    let words = error.to_lowercase();
    let says = |any: &[&str]| any.iter().any(|word| words.contains(word));
    if says(&["api key", "not available with", "no plan"]) {
        Said::NoPlan
    } else if says(&["sign in", "signed in", "log in", "logged in", "login"]) {
        Said::SignedOut
    } else if too_often(&words) {
        Said::TooOften
    } else {
        Said::Nothing
    }
}

/// Whether `failure` says that the provider wants to be left alone for a while.
fn too_often(failure: &str) -> bool {
    let failure = failure.to_lowercase();
    let words = [
        "429",
        "rate limit",
        "too many requests",
        "resource_exhausted",
    ];
    words.iter().any(|word| failure.contains(word))
}
