//! The Agents' own commands that say how much the account they are signed in to may still use, and
//! what they answer. Such a command asks the provider, so it is run for a person's press alone.
//! Whatever else it prints, such as whose account it is, is not read.

use super::{Limits, UsageAgent, Window, handed_over::ALL_MODELS};
use crate::{times::rfc3339_milliseconds, version::Version};
use serde::Deserialize;
use std::path::{Path, PathBuf};

const FIVE_HOURS: u32 = 5 * 60;
const WEEK: u32 = 7 * 24 * 60;

/// An Agent's own command, as it is typed for a script.
#[derive(Clone, Copy, Debug)]
pub struct OwnCommand {
    /// The name of the Agent's program.
    pub program: &'static str,
    /// What has it say how it is signed in, without a word to the provider, where it has that.
    pub sign_in: Option<&'static [&'static str]>,
    /// What has it ask the provider.
    pub question: &'static [&'static str],
    /// The first version that is asked.
    since: &'static str,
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
    /// None of this.
    Nothing,
}

impl UsageAgent {
    /// The command that asks for the limits of the Agent's account. Codex needs none: it writes
    /// down what it is told with every answer.
    #[must_use]
    pub const fn own_command(self) -> Option<OwnCommand> {
        match self {
            Self::ClaudeCode => Some(OwnCommand {
                program: "claude",
                sign_in: Some(&["auth", "status"]),
                // It makes no turn of the model, and should it ever, there is no tool to use. An
                // empty argument of its own would not reach it through PowerShell 5.1.
                question: &[
                    "-p",
                    "/usage",
                    "--output-format",
                    "stream-json",
                    "--verbose",
                    "--no-session-persistence",
                    "--tools=",
                    "--strict-mcp-config",
                ],
                // Those before could lose the sign-in when a run ended while it was renewed.
                since: "2.1.352",
                read: claude,
            }),
            Self::Antigravity => Some(OwnCommand {
                program: "agy",
                sign_in: None,
                question: &["usage", "--json"],
                // Those before could go on with a conversation of the person's.
                since: "1.6.0",
                read: antigravity,
            }),
            _ => None,
        }
    }
}

impl OwnCommand {
    /// Whether the version in `printed`, what the program's `--version` says, is one to ask.
    #[must_use]
    pub fn admits(&self, printed: &str) -> bool {
        let dotted = printed.split_whitespace().filter(|word| word.contains('.'));
        let mut versions = dotted.filter_map(|word| Version::parse(word.trim_start_matches('v')));
        versions.next() >= Version::parse(self.since)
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

/// One window of an allowance.
struct Row {
    /// The models it is for, when it is not for all.
    models: Option<String>,
    window: Window,
}

/// A message of Claude Code, as far as it matters here.
#[derive(Deserialize)]
struct Message {
    #[serde(rename = "type")]
    kind: String,
    /// What kind of failure an answer stands for.
    error: Option<String>,
    usage_report: Option<Report>,
    /// The last message holds the whole answer as text.
    result: Option<String>,
    #[serde(default)]
    is_error: bool,
    #[serde(default)]
    num_turns: u64,
}

#[derive(Deserialize)]
struct Report {
    rate_limits: Option<Meters>,
}

#[derive(Deserialize)]
struct Meters {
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

/// What Claude Code answers, a message in each line.
fn claude(printed: &str, at: u64) -> Said {
    let (mut meters, mut error, mut end) = (None, None, None);
    let lines = printed.lines();
    for message in lines.filter_map(|line| serde_json::from_str::<Message>(line.trim()).ok()) {
        match message.kind.as_str() {
            "assistant" => {
                let report = message.usage_report.and_then(|report| report.rate_limits);
                meters = report.and_then(|report| report.limits).or(meters);
                error = message.error.or(error);
            }
            "result" => end = Some(message),
            _ => {}
        }
    }
    if let Some(meters) = meters {
        let none = meters.is_empty();
        let limits = gathered(meters.into_iter().filter_map(Meter::row), at);
        return match (none, limits.is_empty()) {
            (true, _) => Said::NoPlan,
            (false, true) => Said::Nothing,
            (false, false) => Said::Limits(limits),
        };
    }
    match error.as_deref() {
        Some("authentication_failed" | "oauth_org_not_allowed") => return Said::SignedOut,
        Some("rate_limit") => return Said::TooOften,
        Some(_) => return Said::Nothing,
        None => {}
    }
    // An answer of the model is none to this question.
    let Some(end) = end.filter(|end| end.num_turns == 0) else {
        return Said::Nothing;
    };
    let text = end.result.unwrap_or_default();
    let limits = gathered(text.lines().filter_map(spelled), at);
    if !limits.is_empty() {
        return Said::Limits(limits);
    }
    let failure = text.lines().find(|line| line.contains("load usage data"));
    match failure {
        Some(failure) if too_often(failure) => Said::TooOften,
        Some(_) => Said::Nothing,
        None if end.is_error && text.contains("/login") => Said::SignedOut,
        None if end.is_error => Said::Nothing,
        // It answers without a word about limits where the account is charged by use.
        None => Said::NoPlan,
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

/// What a line of the answer's text says where Claude Code gives it as text alone, such as
/// `Current week (Fable): 12% used · resets Dec 30, 4pm (Europe/Berlin)`. Its time is in the
/// person's own words and left out.
fn spelled(line: &str) -> Option<Row> {
    let (name, said) = line.trim().strip_prefix("Current ")?.split_once(": ")?;
    let percent = said.split_once("% used")?.0.trim().parse().ok()?;
    let (minutes, models) = match name {
        "session" => (FIVE_HOURS, None),
        "week (all models)" => (WEEK, None),
        _ => {
            let model = name.strip_prefix("week (")?.strip_suffix(')')?;
            (WEEK, Some(model.to_owned()))
        }
    };
    Some(row(minutes, models, percent, None))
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
    buckets: Option<Vec<Bucket>>,
}

#[derive(Deserialize)]
struct Bucket {
    /// Such as `gemini-5h` or `3p-weekly`.
    id: Option<String>,
    window: Option<String>,
    #[serde(default)]
    disabled: bool,
    /// How much is left, where that is told as a share.
    remaining_fraction: Option<f64>,
    reset_time: Option<String>,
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
    let limits = gathered(groups.flat_map(Group::rows), at);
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
        buckets.filter_map(move |bucket| bucket.row(&name))
    }
}

impl Bucket {
    /// What it says of a window of the models `group`. Google's own are the Agent's.
    fn row(self, group: &str) -> Option<Row> {
        let id = self.id.unwrap_or_default();
        let window = self.window.unwrap_or_default();
        let lasts = |name: &str| id.ends_with(name) || window.ends_with(name);
        let minutes = if lasts("weekly") {
            WEEK
        } else if lasts("5h") {
            FIVE_HOURS
        } else {
            return None;
        };
        let left = self.remaining_fraction.filter(|_| !self.disabled)?;
        let own = id.starts_with("gemini") || id.is_empty() && group.starts_with("Gemini");
        let models = (!own).then(|| group.to_owned());
        let resets_at = self.reset_time.as_deref().and_then(rfc3339_milliseconds);
        Some(row(minutes, models, (1.0 - left) * 100.0, resets_at))
    }
}

fn row(minutes: u32, models: Option<String>, percent: f64, resets_at: Option<u64>) -> Row {
    let window = Window {
        minutes: Some(minutes),
        used: Window::hundredths(percent),
        resets_at,
    };
    Row { models, window }
}

/// Puts the windows of the same models together.
fn gathered(rows: impl Iterator<Item = Row>, at: u64) -> Vec<Limits> {
    let mut gathered: Vec<Limits> = Vec::new();
    for Row { models, window } in rows {
        if let Some(limits) = gathered.iter_mut().find(|limits| limits.models == models) {
            limits.windows.push(window);
            continue;
        }
        gathered.push(Limits {
            id: models.clone().unwrap_or_else(|| ALL_MODELS.to_owned()),
            models,
            plan: None,
            at,
            refused: false,
            windows: vec![window],
        });
    }
    gathered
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
