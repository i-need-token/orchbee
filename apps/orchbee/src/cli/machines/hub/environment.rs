//! The hub's one view of its environment, taken at start. Everything the hub reads comes from the
//! view, and every carrier child receives the view less Orchbee's and the terminal's variables.
//! `docs/machines.md#environment` owns the rule.

use orchbee_workbench_client::application::machine_ssh::{
    INSTALL_FEED, INSTALL_SCRIPTS, RemoteInstall, STAND_IN,
};
use std::{ffi::OsString, path::PathBuf, time::Duration};

const PREFIX: &str = "ORCHBEE_";
/// Kept unchanged: they select the data root, the store and the settings file every client shares.
const SHARED: [&str; 3] = ["ORCHBEE_HOME", "ORCHBEE_INSTALL_DIR", "ORCHBEE_CONFIG_FILE"];
/// Kept when it applies to this build, as a Session route does: the hub reads its Sessions there.
const RUNTIME_BASE: &str = "ORCHBEE_RUNTIME_BASE";
/// The development and test expiry override, in milliseconds.
const EXPIRY_OVERRIDE: &str = "ORCHBEE_MACHINE_HUB_EXPIRY_MS";
/// The development and test override of a question's bound, in milliseconds.
const QUESTION_OVERRIDE: &str = "ORCHBEE_MACHINE_HUB_QUESTION_MS";
/// The development and test folder of further releases a copy may send, one per folder in it.
const RELEASES: &str = "ORCHBEE_MACHINE_INSTALL_RELEASES";
/// The development and test feed this computer downloads a remote's release from.
const DOWNLOAD_FEED: &str = "ORCHBEE_MACHINE_DOWNLOAD_FEED";
/// Describe the terminal the client ran in, which a carrier child does not run in.
const TERMINAL: [&str; 6] = [
    "TERM",
    "COLORTERM",
    "TERM_PROGRAM",
    "TERM_PROGRAM_VERSION",
    "WT_SESSION",
    "WT_PROFILE_ID",
];

pub(super) struct Environment {
    variables: Vec<(String, String)>,
}

/// What replaces `ssh` in a development or test build.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum StandIn {
    /// None is named: carriers run the system `ssh`.
    None,
    /// An absolute program, run with `--machine-link` alone.
    Program(PathBuf),
    /// A value that is not an absolute path: every attempt fails rather than run `ssh`.
    Unusable,
}

impl Environment {
    /// The view the hub keeps of this process's environment: every variable outside Orchbee's,
    /// the three that select shared folders, the runtime base when it applies to this build, and
    /// the expiry and question overrides, the `ssh` stand-in, the releases folder, the remote's
    /// installer scripts and feed and the feed this computer downloads from in a development or
    /// test build. Names compare as the platform compares them, see [`canonical`]; a variable that
    /// is not valid Unicode is left out.
    pub(super) fn take() -> Self {
        let variables = std::env::vars_os()
            .filter_map(|(name, value)| Some((name.into_string().ok()?, value.into_string().ok()?)))
            .collect::<Vec<_>>();
        let applies =
            orchbee_local_runtime::session_route_environment(|name| lookup(&variables, name))(
                RUNTIME_BASE,
            )
            .is_some();
        let release = orchbee_local_runtime::is_release();
        let variables = variables
            .into_iter()
            .filter(|(name, _)| {
                let name = canonical(name);
                !name.starts_with(PREFIX)
                    || SHARED.contains(&name.as_str())
                    || (name == RUNTIME_BASE && applies)
                    || (!release
                        && [
                            EXPIRY_OVERRIDE,
                            QUESTION_OVERRIDE,
                            STAND_IN,
                            RELEASES,
                            INSTALL_SCRIPTS,
                            INSTALL_FEED,
                            DOWNLOAD_FEED,
                        ]
                        .contains(&name.as_str()))
            })
            .collect();
        Self { variables }
    }

    /// A variable of the view, its name compared as the platform compares it.
    pub(super) fn get(&self, name: &str) -> Option<OsString> {
        lookup(&self.variables, name)
    }

    /// The development or test expiry override, from 1,000 to 600,000 ms; a release has none.
    pub(super) fn expiry(&self) -> Option<Duration> {
        if orchbee_local_runtime::is_release() {
            return None;
        }
        self.get(EXPIRY_OVERRIDE)?
            .to_str()?
            .parse::<u64>()
            .ok()
            .filter(|milliseconds| (1_000..=600_000).contains(milliseconds))
            .map(Duration::from_millis)
    }

    /// The development or test bound of a question, from 1,000 to 120,000 ms; a release has none.
    pub(super) fn question(&self) -> Option<Duration> {
        if orchbee_local_runtime::is_release() {
            return None;
        }
        self.get(QUESTION_OVERRIDE)?
            .to_str()?
            .parse::<u64>()
            .ok()
            .filter(|milliseconds| (1_000..=120_000).contains(milliseconds))
            .map(Duration::from_millis)
    }

    /// This computer's release store, whose `versions` hold the releases of a version the hub
    /// follows for this computer's platform.
    pub(super) fn store(&self) -> Option<PathBuf> {
        orchbee_local_runtime::release_store_root(|name| self.get(name)).ok()
    }

    /// The development or test folder of further releases a copy may send; a release has none.
    pub(super) fn releases(&self) -> Option<OsString> {
        if orchbee_local_runtime::is_release() {
            return None;
        }
        self.get(RELEASES)
    }

    /// How a copy has the remote install the release itself first: a release's with orchbee.com's
    /// installer scripts, a test copy's as its variables name; a development copy, whose release
    /// `orchbee install` refuses, has none.
    pub(super) fn remote_install(&self) -> Option<RemoteInstall> {
        let value = |name| self.get(name).and_then(|value| value.into_string().ok());
        RemoteInstall::configured(
            value(INSTALL_SCRIPTS).as_deref(),
            value(INSTALL_FEED).as_deref(),
        )
    }

    /// The feed this computer downloads a remote's release from, in which `{platform}` and
    /// `{version}` are filled: a release's published feed of each version, or the development or
    /// test feed its variable names.
    pub(super) fn download_feed(&self) -> Option<String> {
        if orchbee_local_runtime::is_release() {
            return Some(crate::cli::update::RELEASE_VERSION_FEED.to_owned());
        }
        self.get(DOWNLOAD_FEED)?
            .into_string()
            .ok()
            .filter(|feed| !feed.trim().is_empty())
    }

    /// The development or test `ssh` stand-in; a release has none.
    pub(super) fn stand_in(&self) -> StandIn {
        if orchbee_local_runtime::is_release() {
            return StandIn::None;
        }
        match self.get(STAND_IN).map(PathBuf::from) {
            None => StandIn::None,
            Some(path) if path.is_absolute() => StandIn::Program(path),
            Some(_) => StandIn::Unusable,
        }
    }

    /// What every carrier child receives: the view without any `ORCHBEE_*` variable and without
    /// the terminal's.
    pub(super) fn child(&self) -> Vec<(String, String)> {
        self.variables
            .iter()
            .filter(|(name, _)| {
                let name = canonical(name);
                !name.starts_with(PREFIX) && !TERMINAL.contains(&name.as_str())
            })
            .cloned()
            .collect()
    }
}

/// The value of `name` in `variables`, comparing names as the platform compares them.
fn lookup(variables: &[(String, String)], name: &str) -> Option<OsString> {
    let name = canonical(name);
    variables
        .iter()
        .find(|(candidate, _)| canonical(candidate) == name)
        .map(|(_, value)| OsString::from(value))
}

/// A variable name as the platform compares it: without letter case on Windows, exactly elsewhere.
#[cfg(windows)]
fn canonical(name: &str) -> String {
    name.to_ascii_uppercase()
}

/// A variable name as the platform compares it: without letter case on Windows, exactly elsewhere.
#[cfg(not(windows))]
fn canonical(name: &str) -> String {
    name.to_owned()
}
