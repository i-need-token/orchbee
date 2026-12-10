//! `server restart`: hands this Session to a new Server and Worker of this build while every
//! terminal keeps running. A person's restart is relayed to the Session's own Server, which runs it
//! as the restart helper; the helper runs the same workflow from the Server's place.
mod reply;
#[cfg(test)]
mod tests;
mod workflow;

use super::{Failure, FailureKind, Output, failure_output};
use crate::cli::console_interrupt::{ArmedSignals, Finish};
use crate::cli_text::CliText;
use crate::{invocation::OutputFormat, localization::Locale};
use std::{io::Write, time::Duration};
use workflow::restart;

/// The `query` member that lists the restart helper's runs, which only a Server that runs a
/// person's restart itself lists.
const RESTARTS: &str = "restarts";

/// Whether the Server whose `query` answered `result` runs a person's restart itself, so that
/// `server restart` relays the restart to it rather than run it from where it was typed.
pub(super) fn relays(result: &orchbee_connection_handshake::QueryResult) -> bool {
    result.extensions().get(RESTARTS).is_some()
}

/// How long one `server restart` waits for its outcome, after any wait for managed machines.
const DEADLINE: Duration = Duration::from_secs(150);

/// How one `server restart` ended, before a cancelled wait is classified.
pub(super) enum Restart {
    /// The new Server serves the Session; every terminal kept running.
    Restarted,
    /// Nothing changed; the reason says why.
    Refused(Refusal),
    /// The running Server cannot hand its terminals to a new Server.
    SessionTooOld,
    /// The restart failed in `phase`; the running Server keeps serving, or, for `Open`, no Server
    /// serves and the next start brings the Session back with every terminal.
    Failed(FailedPhase),
    /// The fixed deadline elapsed; the restart may still finish by itself.
    TimedOut,
    /// A signal ended the command before its successor started; nothing changed.
    Cancelled,
}

/// Who asks for a restart.
#[derive(Clone, Copy)]
pub(super) enum Requester {
    /// A person's `server restart`, which relays the restart to the Session's own Server first.
    Person,
    /// The restart helper the Session's Server runs; `automatic` marks the Server's own move after
    /// an activation.
    Helper { automatic: bool },
}

/// Why a restart was refused before it changed anything.
#[derive(Clone, Copy)]
pub(super) enum Refusal {
    NotRunning,
    Busy,
    BackgroundPrograms,
    Clients,
    WorkerUnavailable,
    Host,
    /// Every Terminal Host slot holds a Host, and the new Worker needs one of its own: terminals on
    /// older Hosts must end first.
    HostsFull,
    Records,
    /// The running Server did not find this restart recorded as its successor.
    NotRecorded,
    /// A person's restart this program would run itself, from inside a Job that keeps its
    /// processes, such as an Orchbee terminal's, which would end the new Server with it.
    Job,
}

/// Where a restart failed.
#[derive(Clone, Copy)]
pub(super) enum FailedPhase {
    /// The new Server could not be started.
    Start,
    /// The new Server ended in its Check, before it started its Worker.
    Check,
    /// The restart ended after the new Server started its Worker; the running Server keeps the
    /// Session or took it back.
    Takeover,
    /// No Server serves the Session.
    Open,
}

/// What the restart a TUI start runs for a Session too old to join leaves that start to do.
pub(crate) enum StartRestart {
    /// The new Server serves the Session; every terminal kept running.
    Moved,
    /// No Server of this build can take the Session's terminals over, as the Desktop's
    /// `host-required` reads it, so only a stop moves the Session.
    HostRequired,
    /// Anything else, which a later try may clear.
    Stayed,
}

/// `server restart` from the command line: one restart workflow under one fixed deadline, after a
/// bounded wait for the Session's managed machines that text mode reports on standard error.
/// Ctrl+C before the successor starts ends the command with nothing changed; after, it stops the
/// wait only, and the restart continues by itself.
pub(crate) fn run(format: OutputFormat, locale: Locale) -> Output {
    run_as(Requester::Person, format, locale).0
}

/// The restart helper a Session's Server runs: the same restart, from the Server's place and
/// without the relay, answering with the `orchbee.server.restart` document.
pub(crate) fn run_helper(automatic: bool, locale: Locale) -> Output {
    run_as(Requester::Helper { automatic }, OutputFormat::Json, locale).0
}

/// `server restart` as a TUI start runs it for a Session too old to join.
pub(crate) fn run_for_start(locale: Locale) -> StartRestart {
    run_as(Requester::Person, OutputFormat::Json, locale).1
}

fn run_as(requester: Requester, format: OutputFormat, locale: Locale) -> (Output, StartRestart) {
    let failed = |failure| {
        (
            failure_output(failure, Some(format), locale),
            StartRestart::Stayed,
        )
    };
    if let Err(failure) = super::execution::admit(super::execution::Capability::ServerRestart) {
        return failed(failure);
    }
    let mut signals = match ArmedSignals::arm_interrupts_or_inherit() {
        Ok(signals) => signals,
        Err(_) => return failed(Failure::new(FailureKind::InternalFailure)),
    };
    let mut progress = |pending: u32| {
        if format == OutputFormat::Text {
            let line = CliText::new(locale).cli_server_restart_machines(pending);
            let mut stderr = std::io::stderr().lock();
            // A failed write changes nothing.
            let _ = stderr
                .write_all(line.as_bytes())
                .and_then(|()| stderr.flush());
        }
    };
    let outcome = restart(requester, &mut signals, &mut progress);
    let (interrupted, finalization) = match signals.finish() {
        Ok(Finish::Clear) => (false, None),
        Ok(Finish::Cancelled { finalization, .. }) => (true, Some(finalization)),
        Err(_) => return failed(Failure::new(FailureKind::InternalFailure)),
    };
    let start = match outcome.restart {
        Restart::Restarted => StartRestart::Moved,
        Restart::SessionTooOld | Restart::Refused(Refusal::Host | Refusal::HostsFull) => {
            StartRestart::HostRequired
        }
        _ => StartRestart::Stayed,
    };
    let mut output = reply::render(
        outcome.restart,
        outcome.machines_pending,
        interrupted,
        format,
        locale,
    );
    output.finalization = finalization;
    (output, start)
}
