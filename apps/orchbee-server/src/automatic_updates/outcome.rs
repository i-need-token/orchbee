//! The outcome record of one helper run: how the run ended and, from the helper's `orchbee.update`
//! document, the version, phase and error code and whether it left a version ready to install or
//! brought a window along, written to the diagnostic log as static tokens, counts and flags; the
//! phase a Client names when the run failed; and the newer version a run that only checked found,
//! which a Client shows. The document is the helper's untrusted output: only its closed members are
//! read, a value outside the log's token grammar is never written, and a version outside the
//! protocol's is no version.
use crate::update_job::Stage;
use orchbee_local_runtime::{CommandFailure, CommandOutput, LogField, LogLevel, LogValue};
use orchbee_workbench_protocol::UpdateCheckFinish;
use std::sync::{Mutex, PoisonError};

/// The diagnostic record of one helper run.
const EVENT: &str = "automatic-update";
/// The most distinct document values a process writes; later ones read `other`.
const MAXIMUM_TOKENS: usize = 32;
const MAXIMUM_TOKEN_BYTES: usize = 64;

/// How one scheduled run ended.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum Outcome {
    /// No helper started; the token names why.
    NotStarted(&'static str),
    /// The helper exited and answered its document.
    Answered {
        status: Option<i32>,
        version: Option<&'static str>,
        /// The window part's phase when that part failed, else the runtime part's.
        phase: &'static str,
        /// The error of the same part; `none` when the run succeeded.
        error: &'static str,
        /// The run changed nothing: neither part was offered anything newer.
        up_to_date: bool,
        /// The document names the version the run staged and recorded as ready to install.
        ready: bool,
        /// The newer version the document of a run that only checked names.
        available: Option<String>,
        /// The document says the run made a newer version active, as a helper that predates
        /// staging does.
        activated: bool,
        /// The document says the run made a newer window version active, for a window older than
        /// the runtime that was current already.
        window_activated: bool,
        /// The phase that `phase` belongs to; `None` for one this Server does not know.
        stopped_in: Option<Phase>,
    },
    /// The helper exited without a readable `orchbee.update` document, such as the refusal of a
    /// version that does not know the helper.
    Unanswered { status: Option<i32> },
    /// The run did not end by itself; the token names how it ended: `cancelled` by the Server's
    /// stop, `timeout` at the run limit, `unsettled` when its Job's end is unknown, `failed` when it
    /// could not be watched.
    Ended(&'static str),
}

impl Outcome {
    /// The outcome of a helper whose bounded exchange ended with `output`.
    pub(super) fn from_output(output: &CommandOutput) -> Self {
        match output.failure {
            None | Some(CommandFailure::ExitFailure) => {}
            Some(CommandFailure::SpawnUnavailable | CommandFailure::SpawnFailed) => {
                return Self::NotStarted("spawn-failed");
            }
            Some(CommandFailure::Cancelled) => return Self::Ended("cancelled"),
            Some(CommandFailure::Timeout) => return Self::Ended("timeout"),
            Some(CommandFailure::PhysicalUnknown) => return Self::Ended("unsettled"),
            Some(CommandFailure::Io) => return Self::Ended("failed"),
        }
        let status = output.exit_code;
        if output.stdout_truncated {
            return Self::Unanswered { status };
        }
        let Ok(document) = serde_json::from_slice::<serde_json::Value>(&output.stdout) else {
            return Self::Unanswered { status };
        };
        let result = &document["result"];
        let window = &result["desktop"];
        // The window part runs last and only once the runtime part ended without an error.
        let last = if result["error"].is_null() && window["error"].is_string() {
            window
        } else {
            result
        };
        let (Some("orchbee.update"), Some(phase)) =
            (document["schema"].as_str(), last["phase"].as_str())
        else {
            return Self::Unanswered { status };
        };
        let error = match &last["error"] {
            serde_json::Value::Null => "none",
            serde_json::Value::String(code) => token(code),
            _ => return Self::Unanswered { status },
        };
        let says = |part: &serde_json::Value, member| part[member].as_bool().unwrap_or(false);
        let window_activated = says(window, "activated") && !says(window, "upToDate");
        Self::Answered {
            status,
            version: result["releaseVersion"].as_str().map(token),
            phase: token(phase),
            error,
            up_to_date: says(result, "upToDate") && !window_activated,
            ready: result["ready"].is_string(),
            available: result["available"]
                .as_str()
                .filter(|version| {
                    (1..=MAXIMUM_TOKEN_BYTES).contains(&version.len())
                        && version.bytes().all(|byte| byte.is_ascii_graphic())
                })
                .map(str::to_owned),
            activated: says(result, "activated"),
            window_activated,
            stopped_in: Phase::of(phase),
        }
    }

    /// How a Client reads this run's end: only a helper that exited cleanly and answered no error
    /// completed it, as `available` once it only checked and names a newer version, as up to date,
    /// or as `installed` once it left a newer version ready to install or made one active, the
    /// window's or, predating staging, the runtime's; a Client then reads the store. Any other end
    /// failed in the phase the document names, or else in the one the run's progress last
    /// `reached`.
    pub(super) fn finish(&self, reached: Phase) -> UpdateCheckFinish {
        match *self {
            Self::Answered {
                status: Some(0),
                error: "none",
                available: Some(_),
                ..
            } => UpdateCheckFinish::Available,
            Self::Answered {
                status: Some(0),
                error: "none",
                up_to_date: true,
                ..
            } => UpdateCheckFinish::UpToDate,
            Self::Answered {
                status: Some(0),
                error: "none",
                ready,
                activated,
                window_activated,
                ..
            } if ready || activated || window_activated => UpdateCheckFinish::Installed,
            Self::Answered { stopped_in, .. } => stopped_in.unwrap_or(reached).failed(),
            Self::NotStarted(_) | Self::Unanswered { .. } | Self::Ended(_) => reached.failed(),
        }
    }

    /// The newer version this run found and did not download.
    pub(super) fn available(&self) -> Option<String> {
        match self {
            Self::Answered { available, .. } => available.clone(),
            _ => None,
        }
    }

    /// The record's level and fields. A failed or unfinished run is a warning; a run that answered
    /// without an error is information.
    pub(super) fn fields(&self) -> (LogLevel, Vec<LogField>) {
        match *self {
            Self::NotStarted(reason) => (
                LogLevel::Warning,
                vec![
                    ("run", LogValue::Token("not-started")),
                    ("reason", LogValue::Token(reason)),
                ],
            ),
            Self::Answered {
                status,
                version,
                phase,
                error,
                up_to_date,
                ready,
                ref available,
                activated: _,
                window_activated,
                stopped_in: _,
            } => {
                let mut fields = vec![("run", LogValue::Token("answered"))];
                fields.extend(status_field(status));
                fields.extend(version.map(|version| ("version", LogValue::Token(version))));
                fields.extend([
                    ("phase", LogValue::Token(phase)),
                    ("error", LogValue::Token(error)),
                    ("upToDate", LogValue::Flag(up_to_date)),
                    ("ready", LogValue::Flag(ready)),
                ]);
                if available.is_some() {
                    fields.push(("available", LogValue::Flag(true)));
                }
                if window_activated {
                    fields.push(("windowActivated", LogValue::Flag(true)));
                }
                let level = if error == "none" {
                    LogLevel::Info
                } else {
                    LogLevel::Warning
                };
                (level, fields)
            }
            Self::Unanswered { status } => {
                let mut fields = vec![("run", LogValue::Token("unanswered"))];
                fields.extend(status_field(status));
                (LogLevel::Warning, fields)
            }
            Self::Ended(how) => (LogLevel::Warning, vec![("run", LogValue::Token(how))]),
        }
    }

    /// Writes this outcome's record to the diagnostic log.
    pub(super) fn record(&self) {
        let (level, fields) = self.fields();
        orchbee_local_runtime::log_event(level, EVENT, &fields);
    }
}

/// The phase of a run a Client names when the run fails.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Phase {
    /// Before any archive transfer: the settings, the feed, its signature and the store's state.
    Check,
    /// An archive's transfer, its size and SHA-256 check, and its unpacking.
    Download,
    /// Verifying, publishing and activating what was downloaded or already stored.
    Install,
}

impl Phase {
    /// The phase an `orchbee.update` document's `phase`, of either part, belongs to.
    fn of(phase: &str) -> Option<Self> {
        match phase {
            "configuration" | "source" | "manifest" => Some(Self::Check),
            "download" => Some(Self::Download),
            "verify" | "copy" | "publish" | "activate" | "complete" => Some(Self::Install),
            _ => None,
        }
    }

    /// The phase a run that last reported `stage` has reached; a run that reported nothing has
    /// only checked.
    pub(super) fn reached(stage: Option<&Stage>) -> Self {
        match stage {
            None | Some(Stage::Checking) => Self::Check,
            Some(Stage::Downloading { .. }) => Self::Download,
            Some(Stage::Installing { .. }) => Self::Install,
        }
    }

    const fn failed(self) -> UpdateCheckFinish {
        match self {
            Self::Check => UpdateCheckFinish::CheckFailed,
            Self::Download => UpdateCheckFinish::DownloadFailed,
            Self::Install => UpdateCheckFinish::InstallFailed,
        }
    }
}

fn status_field(status: Option<i32>) -> Option<LogField> {
    status
        .and_then(|code| u64::try_from(code).ok())
        .map(|code| ("status", LogValue::Count(code)))
}

static TOKENS: Mutex<Vec<&'static str>> = Mutex::new(Vec::new());

/// A static copy of a document value for the log. A value outside the log's token grammar is
/// `invalid`, and every distinct value after the first [`MAXIMUM_TOKENS`] is `other`, so a helper
/// cannot grow the table. The table's lock guards only this lookup.
pub(crate) fn token(text: &str) -> &'static str {
    let admitted = (1..=MAXIMUM_TOKEN_BYTES).contains(&text.len())
        && text
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'));
    if !admitted {
        return "invalid";
    }
    let mut tokens = TOKENS.lock().unwrap_or_else(PoisonError::into_inner);
    if let Some(known) = tokens.iter().find(|known| **known == text) {
        return known;
    }
    if tokens.len() >= MAXIMUM_TOKENS {
        return "other";
    }
    // Bounded by MAXIMUM_TOKENS short values for the life of the process.
    let interned: &'static str = Box::leak(text.to_owned().into_boxed_str());
    tokens.push(interned);
    interned
}
