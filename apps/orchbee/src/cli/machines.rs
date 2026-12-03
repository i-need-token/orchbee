//! Saved-machine commands; remote readiness and local publication have separate outcomes.
use crate::cli_text::CliText;
pub(crate) mod askpass;
mod capacity;
pub(crate) mod change;
mod connect;
pub(crate) mod desktop;
pub(crate) mod desktop_session;
pub(crate) mod hub;
pub(crate) mod link;
mod list;
pub(crate) mod other_lists;
mod release;
pub(crate) mod routing;
mod shared_carrier;
use super::{
    Failure, FailureKind, Output,
    console_interrupt::{ArmedSignals, Finish},
    destructive_request::{RemoteTarget, admit_remove_stop},
    failure_output, output,
};
use crate::{
    invocation::{MachineCommand, OutputFormat},
    localization::Locale,
    machines::{Catalog, Edit, Error as CatalogError, ProfileId, Store},
};
use serde_json::json;
use std::{
    io,
    time::{Duration, Instant},
};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Error {
    Catalog(CatalogError),
    SshUnavailable,
    SshFailed,
    RemoteProtocol,
    /// The remote runs a system or architecture this build cannot serve.
    RemoteUnsupported,
    /// The remote has no usable Orchbee installation.
    RemoteNotInstalled,
    RemoteOtherEnvironment,
    RemoteNotReady,
    /// The record is disabled.
    DisabledMachine,
    /// The record's connection kind is one this build does not know.
    UnsupportedMachine,
    /// The machine hub of this data root could not be reached or started.
    HubUnavailable,
    /// A machine hub started as administrator serves this data root and refused this standard
    /// process; it reads as `hub-unavailable` with its own message.
    HubElevated,
    HostUnreachable,
    /// Signing in needs an answer and nobody gave one.
    AuthRequired,
    AuthFailed,
    HostUntrusted,
    HostKeyChanged,
    /// One side is too old for the other, or another build's hub serves this data root.
    VersionIncompatible,
    RemoteInstallFailed,
    /// An interrupt ended the command.
    Cancelled,
    /// A `disconnect`, or a reload that changed the record, ended the connection attempt this
    /// command waited for; the hub's reply does not say which.
    AttemptEnded,
    Timeout,
    PhysicalUnknown,
    /// The remote Session did not stop, so the record stays.
    SessionStopFailed,
    /// The Session did not release the machine, so the record stays.
    ReleaseFailed,
    /// A verb or option this release parses but does not perform yet.
    NotYetAvailable,
    Internal,
}
impl Error {
    fn code(self) -> &'static str {
        match self {
            Self::Catalog(e) => match e {
                CatalogError::Configuration => "configuration",
                CatalogError::InvalidCatalog => "invalid-catalog",
                CatalogError::Storage => "storage",
                CatalogError::Busy => "busy",
                CatalogError::NotFound => "not-found",
                CatalogError::Ambiguous => "ambiguous-machine",
                CatalogError::Reserved => "reserved-name",
                CatalogError::Capacity => "capacity",
                CatalogError::RevisionExhausted => "revision-exhausted",
            },
            Self::SshUnavailable => "ssh-unavailable",
            Self::SshFailed => "ssh-failed",
            Self::RemoteProtocol => "remote-protocol",
            Self::RemoteUnsupported => "remote-unsupported",
            Self::RemoteNotInstalled => "remote-not-installed",
            Self::RemoteOtherEnvironment => "remote-other-environment",
            Self::RemoteNotReady => "remote-not-ready",
            Self::DisabledMachine => "disabled-machine",
            Self::UnsupportedMachine => "unsupported-machine",
            Self::HubUnavailable | Self::HubElevated => "hub-unavailable",
            Self::HostUnreachable => "host-unreachable",
            Self::AuthRequired => "auth-required",
            Self::AuthFailed => "auth-failed",
            Self::HostUntrusted => "host-untrusted",
            Self::HostKeyChanged => "host-key-changed",
            Self::VersionIncompatible => "version-incompatible",
            Self::RemoteInstallFailed => "remote-install-failed",
            Self::Cancelled | Self::AttemptEnded => "cancelled",
            Self::Timeout => "timeout",
            Self::PhysicalUnknown => "physical-unknown",
            Self::SessionStopFailed => "session-stop-failed",
            Self::ReleaseFailed => "release-failed",
            Self::NotYetAvailable => "not-yet-available",
            Self::Internal => "internal",
        }
    }
    /// The standard-error message: a `cancelled` the hub gave reads differently from an interrupt,
    /// and a hub started as administrator differently from one that cannot be reached.
    fn message(self) -> &'static str {
        match self {
            Self::AttemptEnded => "attempt-ended",
            Self::HubElevated => "hub-elevated",
            _ => self.code(),
        }
    }
    fn status(self) -> u8 {
        match self {
            Self::Catalog(
                CatalogError::NotFound | CatalogError::Ambiguous | CatalogError::Reserved,
            )
            | Self::DisabledMachine
            | Self::AuthFailed
            | Self::HostUntrusted
            | Self::HostKeyChanged => 3,
            Self::Catalog(
                CatalogError::Busy | CatalogError::Capacity | CatalogError::RevisionExhausted,
            )
            | Self::SshUnavailable
            | Self::RemoteNotInstalled
            | Self::RemoteNotReady
            | Self::UnsupportedMachine
            | Self::HubUnavailable
            | Self::HubElevated
            | Self::HostUnreachable
            | Self::AuthRequired
            | Self::NotYetAvailable => 4,
            Self::SshFailed | Self::RemoteProtocol => 5,
            Self::RemoteUnsupported | Self::RemoteOtherEnvironment | Self::VersionIncompatible => 6,
            Self::Cancelled => 130,
            Self::Timeout | Self::AttemptEnded => 7,
            Self::PhysicalUnknown => 8,
            Self::RemoteInstallFailed | Self::SessionStopFailed | Self::ReleaseFailed => 9,
            _ => 1,
        }
    }
}
struct Context {
    signals: ArmedSignals,
    deadline: Instant,
}
impl Context {
    fn interrupted(&mut self) -> io::Result<bool> {
        self.signals.take().map(|v| v.is_some())
    }
    fn check(&mut self) -> Result<(), Error> {
        if self.interrupted().map_err(|_| Error::Internal)? {
            return Err(Error::Cancelled);
        }
        if Instant::now() >= self.deadline {
            return Err(Error::Timeout);
        }
        Ok(())
    }
}
#[derive(Clone, Copy)]
enum Remote {
    NotContacted,
    Unchanged,
    PossiblyStarted,
    Ready,
}
impl Remote {
    /// What the remote may hold once `connect` was sent: the Session the hub starts there, where a
    /// saved machine still joins that computer's own Session; otherwise nothing that outlives the
    /// link.
    fn sent() -> Self {
        if orchbee_machine_hub_client::joins_remote_sessions() {
            Self::PossiblyStarted
        } else {
            Self::Unchanged
        }
    }
    fn token(self) -> &'static str {
        match self {
            Self::NotContacted => "not-contacted",
            Self::Unchanged => "unchanged",
            Self::PossiblyStarted => "possibly-started",
            Self::Ready => "ready",
        }
    }
}
struct Report {
    catalog: Option<Catalog>,
    id: Option<ProfileId>,
    changed: bool,
    committed: bool,
    remote: Remote,
    /// The remote product version an add admitted; shown, never compared.
    remote_version: Option<String>,
    /// The Machine's state when the hub answered a `connect` that did not reach `online`.
    machine_state: Option<&'static str>,
    /// Why installing failed, with `remote-install-failed`: the failure of the last way tried.
    install_failure: Option<&'static str>,
    /// Each way that install tried, in order, with why it did not install.
    install_tried: Vec<(&'static str, &'static str)>,
    /// A removed Machine's remembered answers could not all be deleted.
    unforgotten: bool,
    /// `machine list`: this computer, then each saved machine.
    machines: Option<Vec<list::Listed>>,
    /// What the Session said when it released the machine a `remove` removed.
    released: Option<release::Released>,
}
impl Report {
    const fn new() -> Self {
        Self {
            catalog: None,
            id: None,
            changed: false,
            committed: false,
            remote: Remote::NotContacted,
            remote_version: None,
            machine_state: None,
            install_failure: None,
            install_tried: Vec::new(),
            unforgotten: false,
            machines: None,
            released: None,
        }
    }
}
pub(crate) fn run(command: &MachineCommand, format: OutputFormat, locale: Locale) -> Output {
    if crate::tui_capabilities::Capability::SavedMachines
        .require()
        .is_err()
    {
        return super::unsupported_platform(Some(format), locale);
    }
    // Stopping the remote Session ends its terminals: the Machine is resolved once and confirmed
    // before the hub is asked anything, and the stop and the removal act on that Machine alone.
    let confirmed = match command {
        MachineCommand::Remove {
            machine,
            stop_session: true,
            confirm,
        } => match admit_stop(command, machine, *confirm, format, locale) {
            Ok(confirmed) => Some(confirmed),
            Err(refusal) => return *refusal,
        },
        _ => None,
    };
    let signals = match ArmedSignals::arm_interrupts_latched() {
        Ok(s) => s,
        Err(_) => {
            return failure_output(
                Failure::new(FailureKind::InternalFailure),
                Some(format),
                locale,
            );
        }
    };
    let mut context = Context {
        signals,
        deadline: Instant::now()
            + Duration::from_secs(match command {
                // An install may copy for many minutes; the hub ends a copy that stops moving.
                MachineCommand::Add { install: true, .. }
                | MachineCommand::Connect { install: true, .. } => 1800,
                // A hub start, then the hub's own 60-second attempt; a remote stop sets its own.
                MachineCommand::Add { .. } | MachineCommand::Connect { .. } => 90,
                MachineCommand::Disconnect(_) => 15,
                // The Session's release ends the terminals there first.
                MachineCommand::Remove { .. } if orchbee_machine_hub_client::nodes() => 30,
                _ => 5,
            }),
    };
    let mut report = Report::new();
    let mut error = execute(command, confirmed, &mut context, &mut report, locale).err();
    let mut finalization = None;
    let interrupted = match context.signals.finish() {
        Ok(Finish::Clear) => matches!(error, Some(Error::Cancelled)),
        Ok(Finish::Cancelled {
            finalization: owed, ..
        }) => {
            finalization = Some(owed);
            if error.is_none() {
                error = Some(Error::Cancelled);
            }
            true
        }
        Err(_) => {
            if error.is_none() {
                error = Some(Error::Internal);
            }
            false
        }
    };
    let mut result = emit(command, &report, error, interrupted, format, locale);
    result.finalization = finalization;
    result
}
/// The saved Machine of `machine remove --stop-session` and the catalog it was read from, resolved
/// once and confirmed as a remote `server stop` confirms it. A catalog that cannot be read or a
/// `selector` that names no Machine refuses the command before anything is stopped.
fn admit_stop(
    command: &MachineCommand,
    selector: &str,
    confirm: bool,
    format: OutputFormat,
    locale: Locale,
) -> Result<(Catalog, ProfileId), Box<Output>> {
    let resolved = Store::configured()
        .and_then(|store| store.read())
        .and_then(|catalog| {
            let profile = catalog.resolve(selector)?.clone();
            Ok((catalog, profile))
        });
    let (catalog, profile) = resolved.map_err(|error| {
        let refusal = Some(Error::Catalog(error));
        Box::new(emit(
            command,
            &Report::new(),
            refusal,
            false,
            format,
            locale,
        ))
    })?;
    let target = RemoteTarget {
        selector,
        id: profile.id.as_str(),
        label: &profile.draft.label,
        session: profile.draft.session.as_str(),
    };
    admit_remove_stop(confirm, &target, format, locale)?;
    Ok((catalog, profile.id))
}
fn execute(
    command: &MachineCommand,
    confirmed: Option<(Catalog, ProfileId)>,
    context: &mut Context,
    report: &mut Report,
    locale: Locale,
) -> Result<(), Error> {
    context.check()?;
    if matches!(command, MachineCommand::NotYetAvailable(_)) {
        return Err(Error::NotYetAvailable);
    }
    let store = Store::configured().map_err(Error::Catalog)?;
    match command {
        MachineCommand::NotYetAvailable(_) => Err(Error::NotYetAvailable),
        MachineCommand::List => list::list(store.read().map_err(Error::Catalog)?, context, report),
        MachineCommand::Add {
            draft,
            color,
            install,
        } => connect::add(&store, draft, *color, *install, context, report, locale),
        MachineCommand::SetColor { machine, color } => {
            commit_selected(&store, machine, context, report, |id| Edit::SetColor {
                id,
                color: *color,
            })
        }
        MachineCommand::Rename { machine, label } => {
            commit_selected(&store, machine, context, report, |id| Edit::Rename {
                id,
                label: label.clone(),
            })
        }
        MachineCommand::Remove { machine, .. } => {
            match confirmed {
                // The confirmed Machine's remote Session stops first, and only its record goes; a
                // stop that fails keeps the record.
                Some((catalog, id)) => {
                    connect::stop_session(&id, catalog, context, report, locale)?;
                    context.check()?;
                    let removed = store
                        .commit(&Edit::Remove(id.clone()))
                        .map(|(catalog, changed)| (catalog, changed, id));
                    settle(removed, context, report)?;
                }
                // Where remote nodes run, the Session releases the machine first.
                None if orchbee_machine_hub_client::nodes() => {
                    release::remove(&store, machine, context, report)?;
                }
                None => commit_selected(&store, machine, context, report, Edit::Remove)?,
            }
            report.unforgotten = !forget_removed(report);
            Ok(())
        }
        MachineCommand::Enable { machine, enabled } => {
            commit_selected(&store, machine, context, report, |id| Edit::Enable {
                id,
                enabled: *enabled,
            })
        }
        // Where remote nodes run, connect and disconnect save the machine first as Settings'
        // Connect and Disconnect do, so a machine a person disconnected stays disconnected,
        // whatever needs it, until someone connects it.
        MachineCommand::Connect {
            machine,
            remember,
            install,
        } => {
            if orchbee_machine_hub_client::nodes() {
                save_enabled(&store, machine, true, context, report)?;
            }
            connect::connect(
                &store,
                machine,
                (*remember, *install),
                context,
                report,
                locale,
            )
        }
        MachineCommand::Disconnect(machine) => {
            if orchbee_machine_hub_client::nodes() {
                save_enabled(&store, machine, false, context, report)?;
            }
            connect::disconnect(&store, machine, context, report)
        }
    }
}
/// Saves the machine an `<id|label>` operand names `enabled` before a connect or disconnect asks
/// the hub, which takes the catalog before it acts, so this asks no hub itself. A save that fails
/// ends the command before the hub is asked.
fn save_enabled(
    store: &Store,
    machine: &str,
    enabled: bool,
    context: &mut Context,
    report: &mut Report,
) -> Result<(), Error> {
    context.check()?;
    let (catalog, changed, id) = store
        .commit_selected(machine, |id| Edit::Enable { id, enabled })
        .map_err(Error::Catalog)?;
    report.id = Some(id);
    report.catalog = Some(catalog);
    report.changed = changed;
    report.committed = changed;
    Ok(())
}
/// Applies an edit to the machine an `<id|label>` operand names when the catalog is committed.
fn commit_selected(
    store: &Store,
    machine: &str,
    context: &mut Context,
    report: &mut Report,
    edit: impl FnOnce(ProfileId) -> Edit,
) -> Result<(), Error> {
    context.check()?;
    let selected = store.commit_selected(machine, edit);
    settle(selected, context, report)
}
/// Records a commit's outcome for the Machine it changed and tells a running hub.
fn settle(
    commit: Result<(Catalog, bool, ProfileId), CatalogError>,
    context: &mut Context,
    report: &mut Report,
) -> Result<(), Error> {
    let (catalog, changed, id) = commit.map_err(Error::Catalog)?;
    report.id = Some(id);
    report.catalog = Some(catalog);
    report.changed = changed;
    report.committed = changed;
    committed(context, report)
}
/// A removed Machine's remembered answers go with it, unless another Session still saves it, as
/// a copy made by `session create --copy` does; false when they could not all be deleted.
/// The removal stands either way: a store that cannot be reached or refuses keeps them under the
/// removed id, where nothing reads them, and the person is told. A platform without a store saved
/// nothing.
fn forget_removed(report: &Report) -> bool {
    use orchbee_workbench_client::application::machine_credentials::Store;
    if !report.committed {
        return true;
    }
    let store = Store::select();
    report
        .id
        .as_ref()
        .and_then(|id| orchbee_machine_protocol::MachineId::new(id.as_str()).ok())
        .is_none_or(|machine| {
            !store.exists()
                || crate::machines::still_saved(machine.as_str())
                || store.forget(&machine).is_ok()
        })
}
/// A committed edit reaches a running machine hub, which would otherwise carry the record as it
/// was; an unchanged catalog has nothing to tell.
fn committed(context: &mut Context, report: &Report) -> Result<(), Error> {
    if report.committed {
        connect::reload_running(context)?;
    }
    Ok(())
}
fn emit(
    command: &MachineCommand,
    report: &Report,
    error: Option<Error>,
    interrupted: bool,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let status = error.map_or(if interrupted { 130 } else { 0 }, Error::status);
    let document = json!({"schema":"orchbee.machine","version":1,"source":{"kind":"saved-machines"},
        "result":{"operation":command.operation(),
            "profileId":report.id.as_ref().map(ProfileId::as_str),
            "revision":report.catalog.as_ref().map(|c| c.revision),
            "profiles":report.catalog.as_ref().map(|c| c.profiles.iter().map(crate::machines::Profile::json).collect::<Vec<_>>()),
            "changed":report.changed,"committed":report.committed,"remote":report.remote.token(),
            "remoteVersion":report.remote_version,
            "machineState":report.machine_state,"installFailure":report.install_failure,
            "installTried":(!report.install_tried.is_empty()).then(|| report.install_tried.iter()
                .map(|(method, failure)| json!({"method":method,"failure":failure}))
                .collect::<Vec<_>>()),
            "machines":report.machines.as_ref().map(|machines| machines.iter().map(list::Listed::json).collect::<Vec<_>>()),
            "release":report.released.as_ref().map(|released| json!({"terminals":released.terminals,"ended":released.ended})),
            "error":error.map(Error::code),"interrupted":interrupted }});
    let encoded = match format {
        OutputFormat::Json => output::encode_document(&document),
        OutputFormat::Text if error.is_some() => output::encode_text(""),
        OutputFormat::Text => {
            let mut text = String::new();
            if let MachineCommand::Connect { .. } | MachineCommand::Disconnect(_) = command {
                let message = if matches!(command, MachineCommand::Connect { .. }) {
                    "connected"
                } else {
                    "disconnected"
                };
                text.push_str(CliText::new(locale).cli_machine_message(message));
                if let Some(id) = &report.id {
                    text.push(' ');
                    text.push_str(id.as_str());
                }
                text.push('\n');
                if let Some(version) = &report.remote_version {
                    text.push_str(CliText::new(locale).cli_machine_message("remote-version"));
                    text.push(' ');
                    text.push_str(&crate::cli_text::escape::escape(version));
                    text.push('\n');
                }
            } else if let Some(machines) = &report.machines {
                text.push_str(&list::text(machines, locale));
            } else if report.catalog.is_some() {
                text.push_str(CliText::new(locale).cli_machine_message(if report.changed {
                    "saved"
                } else {
                    "unchanged"
                }));
                if let Some(id) = &report.id {
                    text.push(' ');
                    text.push_str(id.as_str());
                }
                text.push('\n');
                if let Some(version) = &report.remote_version {
                    text.push_str(CliText::new(locale).cli_machine_message("remote-version"));
                    text.push(' ');
                    text.push_str(&crate::cli_text::escape::escape(version));
                    text.push('\n');
                }
            }
            output::encode_text(&text)
        }
    };
    match encoded {
        Ok(stdout) => {
            let mut stderr = String::new();
            if let Some(error) = error {
                stderr.push_str(CliText::new(locale).cli_machine_message(error.message()));
                stderr.push('\n');
                // Which side is older, and why each way of an install failed and how to install
                // by hand, where the hub said.
                let text = CliText::new(locale);
                let details = match error {
                    Error::VersionIncompatible => report
                        .machine_state
                        .and_then(|code| text.cli_machine_detail(code))
                        .map(str::to_owned)
                        .into_iter()
                        .collect(),
                    Error::RemoteInstallFailed => {
                        text.cli_machine_install_details(&report.install_tried)
                    }
                    _ => Vec::new(),
                };
                for line in details {
                    stderr.push_str(&line);
                    stderr.push('\n');
                }
                if report.committed {
                    stderr.push_str(CliText::new(locale).cli_machine_message("already-committed"));
                    stderr.push('\n');
                }
                if orchbee_machine_hub_client::joins_remote_sessions()
                    && matches!(report.remote, Remote::PossiblyStarted | Remote::Ready)
                {
                    stderr.push_str(CliText::new(locale).cli_machine_message("remote-retained"));
                    stderr.push('\n');
                }
            }
            if report.unforgotten {
                stderr.push_str(CliText::new(locale).cli_machine_message("password-kept"));
                stderr.push('\n');
            }
            // Terminals that still run there are the unusual outcome of a removal.
            if let Some(released) = report
                .released
                .as_ref()
                .filter(|released| released.terminals > 0 && !released.ended)
            {
                let label = crate::cli_text::escape::escape(&released.label);
                stderr.push_str(&CliText::new(locale).cli_machine_unreleased(&label));
                stderr.push('\n');
            }
            Output {
                status,
                stdout,
                stderr,
                finalization: None,
            }
        }
        Err(_) => failure_output(
            Failure::new(FailureKind::OutputTooLarge),
            Some(format),
            locale,
        ),
    }
}
#[cfg(test)]
mod tests;
