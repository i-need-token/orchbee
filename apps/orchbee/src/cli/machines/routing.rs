//! The saved machine `--machine` names where a command places or lists what runs on it, and the far
//! side of a routed native CLI command, which a machine hub of an earlier release still sends over
//! the link's `route` channel: this computer runs it in the named Session and answers the reply
//! packet. This build forwards no command.
use super::Error;
use crate::cli_text::CliText;
use crate::{
    cli::{
        self, Failure, FailureKind, Output,
        session_machines::{self, SessionMachines, Unread},
    },
    invocation::{self, OutputFormat, TerminalSendInput},
    localization::Locale,
    machines::Error as CatalogError,
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use orchbee_connection_handshake::{Delivery, Extensions, Generation};
use orchbee_local_runtime::{CommandFailure, SessionName};
use orchbee_machine_protocol::hub::MachineStateName;
use orchbee_workbench_protocol::{WorkbenchMachineId, WorkbenchPlacement};
use serde::{Deserialize, Serialize};
use std::{io, process::Command};
/// The far side's process exchange.
#[cfg(unix)]
#[path = "routing/unix.rs"]
mod platform;
#[cfg(windows)]
#[path = "routing/windows.rs"]
mod platform;

const REQUEST_LIMIT: usize = 2 * 1024 * 1024;
const REPLY_LIMIT: usize = 24 * 1024 * 1024;
const ARGUMENT_LIMIT: usize = 64 * 1024;
/// The routed command packet. `version` is its `machine-route` generation; `extensions` is the
/// only open member, whose content a receiver ignores.
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Packet {
    version: u16,
    session: String,
    arguments: Vec<String>,
    input: Option<String>,
    locale: String,
    #[serde(default, skip_serializing_if = "Extensions::is_empty")]
    extensions: Extensions,
}
/// The generation this build answers in.
fn generation() -> u16 {
    Delivery::MachineRoute
        .supported_generations()
        .highest()
        .get()
}
/// Whether a received `version` names a generation this build reads.
fn supported(version: u16) -> bool {
    Generation::new(version).is_some_and(|generation| {
        Delivery::MachineRoute
            .supported_generations()
            .contains(generation)
    })
}
#[derive(Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
enum Outcome {
    NotSubmitted,
    Completed,
    Unknown,
}
impl Outcome {
    fn token(self) -> &'static str {
        match self {
            Self::NotSubmitted => "not-submitted",
            Self::Completed => "completed",
            Self::Unknown => "unknown",
        }
    }
}
#[derive(Serialize)]
struct Reply {
    version: u16,
    outcome: Outcome,
    status: Option<u8>,
    stdout: String,
    stderr: String,
    #[serde(skip_serializing_if = "Extensions::is_empty")]
    extensions: Extensions,
}
impl Reply {
    fn failure(outcome: Outcome) -> Self {
        Self {
            version: generation(),
            outcome,
            status: None,
            stdout: String::new(),
            stderr: String::new(),
            extensions: Extensions::new(),
        }
    }
    /// The remote CLI's exit status and output, reported exactly as the remote produced them.
    fn completed(status: u8, stdout: &[u8], stderr: &[u8]) -> Self {
        Self {
            version: generation(),
            outcome: Outcome::Completed,
            status: Some(status),
            stdout: STANDARD.encode(stdout),
            stderr: STANDARD.encode(stderr),
            extensions: Extensions::new(),
        }
    }
}
/// Where `selector`, the value of `--machine`, places what a command creates: the Session's own
/// computer for `local`, else on the remote node of the saved machine it names, which must be one
/// that can be reached.
pub(crate) fn placement(selector: &str) -> Result<WorkbenchPlacement, Refusal> {
    machine(selector, true).map_err(mapped)
}

/// The machine `selector`, the value of `--machine` on a list, narrows that list to: the Session's
/// own computer for `local`, else the saved machine it names, connected or not, since a list only
/// reads.
pub(crate) fn listed(selector: &str) -> Result<WorkbenchPlacement, Refusal> {
    machine(selector, false).map_err(mapped)
}

/// The saved machine `selector` names, which must be one that can be reached, for what the
/// Session's own computer cannot be asked for, such as a port to forward to it.
pub(crate) fn node_machine(selector: &str) -> Result<WorkbenchMachineId, Refusal> {
    saved(selector, true).map_err(mapped)
}

/// The machine `selector` names. One that is to be `reached` is refused while it is disabled or of
/// a kind this build does not know.
fn machine(selector: &str, reached: bool) -> Result<WorkbenchPlacement, Error> {
    if crate::machines::names_this_computer(selector) {
        return Ok(WorkbenchPlacement::Local);
    }
    saved(selector, reached).map(WorkbenchPlacement::Machine)
}

fn saved(selector: &str, reached: bool) -> Result<WorkbenchMachineId, Error> {
    let machines = session_machines::saved().map_err(|unread| match unread {
        Unread::Catalog(error) => Error::Catalog(error),
        Unread::Unanswered => Error::Timeout,
    })?;
    select(&machines, selector, reached)
}

/// The one of `machines` that `selector` names, by the catalog's one `<id|label>` rule.
fn select(
    machines: &SessionMachines,
    selector: &str,
    reached: bool,
) -> Result<WorkbenchMachineId, Error> {
    let saved = machines.resolve(selector).map_err(|error| match error {
        CatalogError::Ambiguous => Error::Catalog(CatalogError::Ambiguous),
        _ => Error::Catalog(CatalogError::NotFound),
    })?;
    match saved.state() {
        Some(MachineStateName::Disabled) if reached => Err(Error::DisabledMachine),
        Some(MachineStateName::Unsupported) if reached => Err(Error::UnsupportedMachine),
        _ => Ok(saved.machine.clone()),
    }
}
/// Why `--machine` names no machine this command may use: its closed reason, its failure kind, and
/// the key of its standard-error message. The exit code follows from the kind alone.
pub(crate) type Refusal = (&'static str, FailureKind, &'static str);
fn mapped(error: Error) -> Refusal {
    (error.code(), kind(error), error.message())
}
/// The failure kind of a machine error that ends a command before anything was submitted. A hub
/// `cancelled`, the end of the attempt the command waited for, and an install the hub did not finish
/// leave the Machine unable to serve the command now.
fn kind(error: Error) -> FailureKind {
    match error {
        Error::Catalog(
            CatalogError::Configuration | CatalogError::InvalidCatalog | CatalogError::Storage,
        ) => FailureKind::CheckFailed,
        Error::Catalog(CatalogError::NotFound) => FailureKind::NotFound,
        Error::Catalog(CatalogError::Ambiguous) => FailureKind::Ambiguous,
        Error::Catalog(CatalogError::Reserved) | Error::DisabledMachine => FailureKind::Rejected,
        Error::AuthFailed | Error::HostUntrusted | Error::HostKeyChanged | Error::NodeTerminal => {
            FailureKind::Denied
        }
        Error::Catalog(
            CatalogError::Busy | CatalogError::Capacity | CatalogError::RevisionExhausted,
        )
        | Error::SshUnavailable
        | Error::RemoteNotInstalled
        | Error::RemoteNotReady
        | Error::UnsupportedMachine
        | Error::HubUnavailable
        | Error::HubElevated
        | Error::HostUnreachable
        | Error::AuthRequired
        | Error::AttemptEnded
        | Error::RemoteInstallFailed
        | Error::NotYetAvailable => FailureKind::ServiceUnavailable,
        Error::SshFailed => FailureKind::TransportLoss,
        Error::RemoteProtocol => FailureKind::ProtocolInvalid,
        Error::RemoteUnsupported | Error::RemoteOtherEnvironment | Error::VersionIncompatible => {
            FailureKind::Incompatible
        }
        Error::Timeout => FailureKind::Timeout,
        // Only `machine remove` releases a machine; a command that places or lists never does.
        Error::ReleaseFailed => FailureKind::InternalFailure,
        Error::Cancelled => FailureKind::Cancelled,
        Error::Internal => FailureKind::InternalFailure,
    }
}
/// The failure of a command `refusal` ended before it submitted anything.
pub(crate) fn refused(
    (code, kind, message): Refusal,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let outcome = Outcome::NotSubmitted;
    let mut result = cli::failure_output(
        Failure::new(kind)
            .failure_schema("orchbee.cli.failure.machine-route")
            .details(serde_json::Map::from_iter([
                ("stage".into(), serde_json::json!("machine-route")),
                ("reason".into(), serde_json::json!(code)),
                ("remoteOutcome".into(), serde_json::json!(outcome.token())),
            ])),
        Some(format),
        locale,
    );
    result.stderr = format!("{}\n", CliText::new(locale).cli_machine_message(message));
    result
}
fn encoded(reply: Reply) -> Output {
    // Raw streams are bounded before base64; the resulting envelope fits 24 MiB.
    match serde_json::to_vec(&reply) {
        Ok(mut stdout) if stdout.len() <= REPLY_LIMIT => {
            stdout.push(b'\n');
            Output {
                status: 0,
                stdout,
                stderr: String::new(),
                finalization: None,
            }
        }
        _ => Output {
            status: 1,
            stdout: Vec::new(),
            stderr: String::new(),
            finalization: None,
        },
    }
}
/// An admitted packet: a routable request to run, or arguments this build's grammar refuses.
enum Admission {
    Run(Packet, Vec<u8>),
    /// The ordinary usage failure for the routed arguments, rendered without running anything.
    Usage(Output),
}
/// The locale of an admitted packet. A language this build does not ship, including one a later
/// sender adds, reads as en-US rather than refusing the command.
fn packet_locale(locale: &str) -> Locale {
    if locale == "zh_CN.UTF-8" {
        Locale::ZhCn
    } else {
        Locale::EnUs
    }
}
/// The packet spelling of a locale, which the routed command also runs under.
const fn locale_name(locale: Locale) -> &'static str {
    match locale {
        Locale::EnUs => "en_US.UTF-8",
        Locale::ZhCn => "zh_CN.UTF-8",
    }
}
/// Admits one packet of a generation this build reads; `extensions` content is ignored. The
/// routed arguments are parsed under this build's own grammar: a parse failure is answered as the
/// usual usage failure, while a parsed request that is not routable is refused.
fn admit_packet(bytes: &[u8]) -> Option<Admission> {
    if bytes.len() > REQUEST_LIMIT {
        return None;
    }
    let packet: Packet = serde_json::from_slice(bytes).ok()?;
    if !supported(packet.version)
        || packet.arguments.len() > 1024
        || packet.arguments.iter().map(String::len).sum::<usize>() > ARGUMENT_LIMIT
        || SessionName::parse(&packet.session).is_err()
    {
        return None;
    }
    let parsed = match invocation::parse_selected_request(packet.arguments.iter().map(Into::into)) {
        Ok(parsed) => parsed,
        Err(failure) => {
            return Some(Admission::Usage(cli::parse_failure(
                failure,
                packet_locale(&packet.locale),
            )));
        }
    };
    if parsed.session.is_some() {
        return None;
    }
    let (_, source) = invocation::machine_routing::admit(&parsed.request)?;
    let input = match (source, &packet.input) {
        (None, None) => Vec::new(),
        (Some(TerminalSendInput::Stdin { paste, .. }), Some(value)) => {
            let bytes = STANDARD.decode(value).ok()?;
            let limit = if paste {
                invocation::MAXIMUM_SEND_PASTE_BYTES
            } else {
                invocation::MAXIMUM_SEND_BYTES_BYTES
            };
            if bytes.is_empty() || bytes.len() > limit {
                return None;
            }
            bytes
        }
        _ => return None,
    };
    Some(Admission::Run(packet, input))
}
/// One request packet answered as the `machine-link` `route` channel carries it: the reply
/// packet's JSON, at most 24 MiB. `cancelled` is
/// polled while the command runs and ends it through its process tree when it turns true.
pub(crate) fn answer_packet(bytes: &[u8], mut cancelled: impl FnMut() -> bool) -> Vec<u8> {
    let reply = serve_packet(bytes, || Ok(cancelled()));
    let mut packet = encoded(reply).stdout;
    if packet.pop() != Some(b'\n') {
        packet =
            serde_json::to_vec(&Reply::failure(Outcome::Unknown)).expect("a failure reply encodes");
    }
    packet
}
fn serve_packet(bytes: &[u8], mut interrupted: impl FnMut() -> io::Result<bool>) -> Reply {
    let (packet, input) = match admit_packet(bytes) {
        Some(Admission::Run(packet, input)) => (packet, input),
        Some(Admission::Usage(usage)) => {
            return Reply::completed(usage.status, &usage.stdout, usage.stderr.as_bytes());
        }
        None => return Reply::failure(Outcome::NotSubmitted),
    };
    let Ok(executable) = std::env::current_exe() else {
        return Reply::failure(Outcome::NotSubmitted);
    };
    let mut command = Command::new(executable);
    command
        .args(["--session", &packet.session])
        .args(&packet.arguments)
        .env("LC_ALL", locale_name(packet_locale(&packet.locale)))
        // The route already made this Session ready; a creating command must not start another.
        .env(crate::cli::server::ROUTED_COMMAND, "1")
        .env_remove("ORCHBEE_TERMINAL_ID")
        .env_remove("ORCHBEE_WORKER_ID")
        .env_remove(orchbee_local_runtime::CODEX_CONVERSATION_VARIABLE)
        // A far end that a development stand-in starts inherits the hub's askpass pairing, which a
        // far end over `ssh` never has; the command it runs must not become the askpass helper.
        .env_remove(crate::cli::machines::askpass::VARIABLE);
    let result = match platform::exchange(
        command,
        Some(&input),
        cli::output::LIMIT,
        None,
        &mut interrupted,
    ) {
        Ok(result) => result,
        Err(_) => return Reply::failure(Outcome::NotSubmitted),
    };
    if result.stdout_truncated || result.stderr_truncated {
        return Reply::failure(Outcome::Unknown);
    }
    if (result.failure.is_none() || result.failure == Some(CommandFailure::ExitFailure))
        && let Some(status) = result.exit_code.and_then(|code| u8::try_from(code).ok())
    {
        return Reply::completed(status, &result.stdout, &result.stderr);
    }
    Reply::failure(
        if matches!(
            result.failure,
            Some(CommandFailure::SpawnFailed | CommandFailure::SpawnUnavailable)
        ) {
            Outcome::NotSubmitted
        } else {
            Outcome::Unknown
        },
    )
}

#[cfg(test)]
mod tests;
