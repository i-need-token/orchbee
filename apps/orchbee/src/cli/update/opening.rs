//! What an opening of Orchbee installs by itself. An automatic run only downloads and stages a
//! version, which then waits for a person's action; opening Orchbee is one, so the version is
//! installed before anything of the older one shows. Desktop Main asks through the hidden helper
//! `--install-on-opening`, run as its own bundled Client before its first window, and `orchbee`
//! itself asks before its TUI takes the terminal. No other command installs a version this way.
//!
//! An opening asks nothing and never waits for long. It leaves the version to Update where a press
//! would ask something first, where the person's own choice or a fallback keeps the version back,
//! and where an earlier opening tried it, which the store's pointer records ([`Opening`]). All that
//! the install needs is verified before anything becomes active, within [`CHECK`], so an opening
//! that gives up leaves the store as it was.
use super::{
    Context, Error, Output, Report, answer, engine, install, installed,
    manifest::Component,
    output, platform,
    restart_tier::{self, Restart, Tier},
    settle_with, signature, start, window,
};
use crate::{
    cli::{console_interrupt::ArmedSignals, execution::Capability, server_query},
    invocation::OutputFormat,
    localization::Locale,
    session_control,
};
use orchbee_connection_handshake::QueryResult;
use orchbee_local_client_protocol::ConnectClientError;
use orchbee_local_ipc::LocalIo;
use orchbee_local_runtime::{
    DataRoot, EnvironmentKind, ModeCheckedLocalSessionRendezvous as Rendezvous, NamedSessionEntry,
    RendezvousError, automatic_updates_live, compare_product_versions, environment_kind,
};
use orchbee_release_records::Opening;
use serde_json::json;
use std::{
    cmp::Ordering,
    io,
    path::PathBuf,
    time::{Duration, Instant},
};

/// How long an opening may take before anything becomes active. It reads every staged file once,
/// several hundred megabytes with the window: a few seconds from an SSD, and some twenty from a slow
/// disk that a computer which just started keeps busy. One that takes longer opens the version
/// there is, and no later opening tries that version, so a person waits this long at most once for
/// each version.
const CHECK: Duration = Duration::from_secs(30);
/// How long the rest may take once everything is verified. It moves two pointers and removes what
/// the store no longer keeps, a second or two, and has its own bound so that [`CHECK`] never cuts
/// an install in half.
const ACTIVATION: Duration = Duration::from_secs(60);
/// How long reading every Session may take together; one that answers in time does so at once.
const SESSIONS: Duration = Duration::from_secs(5);

/// The version that opens: the helper is the window's own bundled Client.
const OWN: &str = env!("CARGO_PKG_VERSION");

/// Who opens Orchbee.
#[derive(Clone, Copy, Eq, PartialEq)]
enum Opener {
    /// Desktop's first window, which needs the window version staged as well.
    Window,
    /// `orchbee` on a terminal. Beside another Client it is a further window, not an opening.
    Terminal,
}

/// Why an opening goes on as the version that opens.
#[derive(Clone, Copy)]
enum Stay {
    /// The store offers nothing newer.
    Nothing,
    /// "Download updates automatically" is off.
    AutomaticOff,
    /// The person went down to the active version, which holds until they press Update.
    Downgraded,
    /// An earlier opening tried this version.
    Tried,
    /// A Session could not go on without a question, or its state cannot be told.
    Session,
    /// The install was refused, failed or took too long.
    Failed(Error),
}

impl Stay {
    fn code(self) -> &'static str {
        match self {
            Self::Nothing => "nothing",
            Self::AutomaticOff => "automatic-off",
            Self::Downgraded => "downgraded",
            Self::Tried => "tried",
            Self::Session => "session",
            Self::Failed(error) => error.code(),
        }
    }
}

impl From<Error> for Stay {
    fn from(error: Error) -> Self {
        Self::Failed(error)
    }
}

/// What an opening reads of the store and the settings about the version the store offers.
#[derive(Clone, Copy)]
struct Facts<'a> {
    /// The version that opens.
    own: &'a str,
    /// The ready version, which the store offers only above its active one and never while a
    /// fallback holds it.
    ready: &'a str,
    /// Whether "Download updates automatically" is on.
    automatic: bool,
    /// Whether the person went down to the active version.
    downgraded: bool,
    /// The version an opening last set out to install.
    tried: Option<&'a str>,
}

/// Whether an opening installs the ready version, as far as the store and the settings say.
fn admit(facts: &Facts<'_>) -> Result<(), Stay> {
    if compare_product_versions(facts.ready, facts.own) != Ordering::Greater {
        Err(Stay::Nothing)
    } else if !facts.automatic {
        Err(Stay::AutomaticOff)
    } else if facts.downgraded {
        Err(Stay::Downgraded)
    } else if facts.tried == Some(facts.ready) {
        Err(Stay::Tried)
    } else {
        Ok(())
    }
}

/// The ready version an opening installs.
struct Plan {
    root: PathBuf,
    version: String,
    /// Whether its window version is staged too.
    window: bool,
}

/// What this opening installs, read without a lock from the store's records and the settings file.
fn plan(opener: Opener) -> Result<Plan, Stay> {
    if !automatic_updates_live() || environment_kind() == EnvironmentKind::Development {
        return Err(Stay::Nothing);
    }
    let root = platform::install_root().map_err(|_| Stay::Nothing)?;
    let ready = orchbee_local_runtime::ready_release(&root)
        .ok()
        .flatten()
        .filter(|ready| ready.window || opener == Opener::Terminal)
        .ok_or(Stay::Nothing)?;
    let standing = orchbee_local_runtime::store_standing(&root)
        .ok()
        .flatten()
        .ok_or(Stay::Nothing)?;
    let tried = install::last_opening(&root).map(|opening| opening.version);
    // Settings that cannot be read leave the version to a press.
    let automatic = orchbee_local_runtime::read_user_settings(|name| std::env::var_os(name))
        .is_ok_and(|load| load.settings.values.automatic_updates);
    admit(&Facts {
        own: OWN,
        ready: &ready.version,
        automatic,
        downgraded: standing.left.is_some(),
        tried: tried.as_deref(),
    })?;
    Ok(Plan {
        root,
        version: ready.version,
        window: ready.window,
    })
}

/// Installs what `plan` names, as `install <version>` does but with everything verified before
/// anything becomes active; `begun` hears the version once the install begins.
fn install_ready(
    plan: &Plan,
    opener: Opener,
    begun: &mut dyn FnMut(&str),
    context: &mut Context,
) -> Result<(), Stay> {
    context.deadline = Instant::now() + CHECK;
    let Plan { root, version, .. } = plan;
    let inputs = engine::StagedInputs {
        version,
        keys: signature::TRUSTED_KEYS,
        install_root: Ok(root.clone()),
        probe: install::version_probe,
        activation: install::run_completion,
        no_path: false,
        allow_downgrade: false,
    };
    let mut report = Report::new();
    let staged = engine::admit_staged(&inputs, context, &mut report)?;
    let alone = opener == Opener::Terminal;
    if !sessions_go_on(&staged.release.components, alone, context) {
        return Err(Stay::Session);
    }
    let mut opening = Opening {
        version: version.clone(),
        installed: false,
    };
    install::record_opening(root, &opening, context)?;
    begun(version);
    context.progress.install(version, 0);
    let path = engine::verify_staged(&inputs, &staged, context, &mut report)?;
    let window = if plan.window {
        window::verify_staged(root, version, context)?;
        window::Goal::VerifiedActive
    } else {
        window::Goal::Active
    };
    context.check()?;
    context.deadline = Instant::now() + ACTIVATION;
    engine::activate_staged(&inputs, &staged, &path, window, context, &mut report)?;
    opening.installed = true;
    // Without this the update is as good; only no window says that it happened.
    let _ignored = install::record_opening(root, &opening, context);
    match report.desktop.and_then(|window| window.error) {
        Some(error) if opener == Opener::Window => Err(error.into()),
        _ => Ok(()),
    }
}

/// The store's active window version where it is newer than the one that opens, as it is for a
/// macOS application once `orchbee` updated the store, and for an AppImage from its first update
/// on. The opening goes on with it at once where every Session does too.
fn active_window(context: &Context) -> Option<String> {
    let root = platform::install_root().ok()?;
    let version = window::active_version(&root)
        .filter(|version| compare_product_versions(version, OWN) == Ordering::Greater)?;
    let active = orchbee_local_runtime::active_release(&root).ok()??;
    let release = installed::bound_release(&active.directory).ok()??;
    sessions_go_on(&release.components, false, context).then_some(version)
}

/// Whether every Session of this computer goes on under the release that lists `components` with
/// nothing to ask first and, when the opener must be `alone`, without a connected Client. A Session
/// whose state cannot be told does not.
fn sessions_go_on(components: &[Component], alone: bool, context: &Context) -> bool {
    let deadline = context.deadline.min(Instant::now() + SESSIONS);
    let wake = context.signals.as_ref().and_then(ArmedSignals::poll_fd);
    let (Ok(entries), Ok(root)) = (
        session_control::entries(deadline),
        session_control::data_root(),
    ) else {
        return false;
    };
    entries
        .iter()
        // Nothing starts such a Session, so an update ends nothing of it.
        .filter(|entry| !entry.deleting && !entry.unreadable && !entry.conflicted)
        .all(|entry| match running(entry, &root, deadline, wake) {
            Ok(Some(query)) => {
                goes_on(&restart_tier::evaluate(components, &query))
                    && !(alone && has_clients(&query))
            }
            Ok(None) => true,
            Err(()) => false,
        })
}

/// What the Server of the Session `entry` names answers, or none when the Session does not run. A
/// Session whose terminals outlived their Server, or whose Server does not answer, is an error.
fn running(
    entry: &NamedSessionEntry,
    root: &DataRoot,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
) -> Result<Option<QueryResult>, ()> {
    let session = match Rendezvous::from_runtime_directory(&entry.runtime) {
        Ok(session) => session,
        Err(RendezvousError::System { source, .. }) if source.kind() == io::ErrorKind::NotFound => {
            return Ok(None);
        }
        Err(_) => return Err(()),
    };
    match server_query::read(session.client_socket_path(), deadline, wake) {
        Ok(query) => Ok(Some(query)),
        Err(ConnectClientError::ConnectFailed(error))
            if matches!(
                error.kind(),
                io::ErrorKind::NotFound | io::ErrorKind::ConnectionRefused
            ) =>
        {
            match orchbee_local_runtime::session_interrupted(root, &entry.runtime) {
                Ok(false) => Ok(None),
                Ok(true) | Err(_) => Err(()),
            }
        }
        Err(_) => Err(()),
    }
}

/// Whether a Session with this decision keeps every terminal and lets the new version join it as it
/// runs. A press on Update asks before it ends terminals that cannot be kept, and restarts a
/// Session that the new version could not join, both with a window there to say so.
fn goes_on(restart: &Restart) -> bool {
    restart.tier != Tier::Required
        && restart
            .hosts
            .iter()
            .all(|host| host.tier != Tier::Required || host.moves)
}

/// Whether the Session `query` describes has a connected Client. A Server that does not say counts
/// as having one.
fn has_clients(query: &QueryResult) -> bool {
    query
        .extensions()
        .get("clients")
        .and_then(serde_json::Value::as_array)
        .is_none_or(|clients| !clients.is_empty())
}

/// The helper `--install-on-opening`, which Desktop Main runs as its own bundled Client when its
/// first window is about to open and the store names a newer version. It answers one
/// `orchbee.opening` document, whose `opens` names the version the opening goes on with, or is null
/// where it stays at the one that opens; the diagnostic log says why. An install says that it began
/// by the record automatic runs write on standard error ([`super::progress`]).
pub(crate) fn run(locale: Locale) -> Output {
    let mut context = match start(Capability::ReleaseInstall, OutputFormat::Json, locale) {
        Ok(context) => context,
        Err(output) => return *output,
    };
    context.progress.report_to(Box::new(io::stderr()));
    let installed = plan(Opener::Window).and_then(|plan| {
        install_ready(&plan, Opener::Window, &mut |_| {}, &mut context).map(|()| plan.version)
    });
    let (opens, outcome) = match installed {
        Ok(version) => (Some(version), "installed"),
        Err(stay) => (active_window(&context), stay.code()),
    };
    crate::diagnostic_events::opening_settled("desktop", outcome);
    let encoded = output::encode_document(&json!({
        "schema": "orchbee.opening", "version": 1, "result": { "opens": opens },
    }));
    let settled = settle_with(context, None, false, Ok(()));
    answer(encoded, String::new(), settled, OutputFormat::Json, locale)
}

/// The version `orchbee` installs before its TUI takes the terminal.
pub(crate) struct TerminalOpening(Plan);

/// How `orchbee` goes on after [`TerminalOpening::install`].
pub(crate) enum TerminalOpened {
    /// As the version that opens.
    Own,
    /// As the version it installed.
    Installed(String),
    /// Not at all: the person interrupted the install.
    Interrupted,
}

impl TerminalOpening {
    /// The version that waits to be installed, if one does; it reads the store's records and the
    /// settings file, nothing else.
    pub(crate) fn offered() -> Option<Self> {
        plan(Opener::Terminal).ok().map(Self)
    }

    /// Installs it; `begun` hears the version once the install begins.
    pub(crate) fn install(self, begun: &mut dyn FnMut(&str), locale: Locale) -> TerminalOpened {
        let Ok(mut context) = start(Capability::ReleaseInstall, OutputFormat::Text, locale) else {
            return TerminalOpened::Own;
        };
        let installed = install_ready(&self.0, Opener::Terminal, begun, &mut context);
        let outcome = match installed {
            Ok(()) => "installed",
            Err(stay) => stay.code(),
        };
        crate::diagnostic_events::opening_settled("tui", outcome);
        let settled = settle_with(context, None, false, Ok(()));
        if settled.interrupted {
            // The command ends here, so a signal mask that was not restored changes nothing.
            let _ignored = settled
                .finalization
                .map(super::super::SourceFinalization::release);
            return TerminalOpened::Interrupted;
        }
        match installed {
            Ok(()) => TerminalOpened::Installed(self.0.version),
            Err(_) => TerminalOpened::Own,
        }
    }
}

#[cfg(test)]
mod tests;
