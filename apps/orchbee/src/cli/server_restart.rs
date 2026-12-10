//! `server restart`: hands this Session to a new Server and Worker of this build while every
//! terminal keeps running.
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

/// Why a restart was refused before it changed anything.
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
}

/// Where a restart failed.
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

/// `server restart` from the command line: one restart workflow under one fixed deadline, after a
/// bounded wait for the Session's managed machines that text mode reports on standard error.
/// Ctrl+C before the successor starts ends the command with nothing changed; after, it stops the
/// wait only, and the restart continues by itself.
pub(crate) fn run(format: OutputFormat, locale: Locale) -> Output {
    if let Err(failure) = super::execution::admit(super::execution::Capability::ServerRestart) {
        return failure_output(failure, Some(format), locale);
    }
    let mut signals = match ArmedSignals::arm_interrupts_or_inherit() {
        Ok(signals) => signals,
        Err(_) => {
            return failure_output(
                Failure::new(FailureKind::InternalFailure),
                Some(format),
                locale,
            );
        }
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
    let outcome = restart(&mut signals, &mut progress);
    let (interrupted, finalization) = match signals.finish() {
        Ok(Finish::Clear) => (false, None),
        Ok(Finish::Cancelled { finalization, .. }) => (true, Some(finalization)),
        Err(_) => {
            return failure_output(
                Failure::new(FailureKind::InternalFailure),
                Some(format),
                locale,
            );
        }
    };
    let mut output = reply::render(
        outcome.restart,
        outcome.machines_pending,
        interrupted,
        format,
        locale,
    );
    output.finalization = finalization;
    output
}
