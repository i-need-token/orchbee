//! `server stop` and its status reads for the Session this invocation selects; the exchange and
//! the wait belong to [`crate::session_control`].
use super::{Locale, Output, OutputFormat, ServerStopCommand, StopId, render};
use crate::cli::console_interrupt::{ArmedSignals, Finish};
use crate::cli_text::CliText;
use crate::session_control::{Answer, Observation, observe_session};
use orchbee_local_client_protocol::{SessionStopStatus, StopAction};
use orchbee_local_runtime::{
    ModeCheckedLocalSessionRendezvous as Rendezvous, RendezvousError, SessionScope,
};
use std::{
    io,
    time::{Duration, Instant},
};

pub(super) fn run(
    command: &ServerStopCommand,
    id: StopId,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let mut answer = Answer {
        id,
        observation: Observation::Unavailable("runtime"),
        wait: None,
        query: matches!(command, ServerStopCommand::Status { .. }),
        elevated_session: false,
    };
    let mut signals = match ArmedSignals::arm_interrupts_or_inherit() {
        Ok(signals) => signals,
        Err(_) => {
            answer.observation = Observation::Unavailable("signal-registration");
            return render(answer, format, locale);
        }
    };
    let waiting = CliText::new(locale).cli_server_stop_waiting(&super::id_text(id));
    observe(command, &mut answer, &mut signals, &waiting);
    let finalization = match signals.finish() {
        Ok(Finish::Clear) => None,
        Ok(Finish::Cancelled { finalization, .. }) => {
            if matches!(
                answer.observation,
                Observation::Unavailable(_)
                    | Observation::Unknown(_)
                    | Observation::Server(SessionStopStatus::Pending { .. })
            ) {
                answer.wait = Some("cancelled");
            }
            Some(finalization)
        }
        Err(_) => {
            answer.observation = Observation::Unavailable("signal-finalization");
            None
        }
    };
    let mut output = render(answer, format, locale);
    output.finalization = finalization;
    output
}

fn observe(
    command: &ServerStopCommand,
    answer: &mut Answer,
    signals: &mut ArmedSignals,
    waiting: &str,
) {
    let (action, detached, timeout) = match command {
        ServerStopCommand::Stop {
            retry,
            detach,
            timeout_ms,
            ..
        } => (
            if *retry {
                StopAction::Retry
            } else {
                StopAction::Start
            },
            *detach,
            *timeout_ms,
        ),
        ServerStopCommand::Status { .. } => (StopAction::Status, false, 5_000),
    };
    let deadline = Instant::now() + Duration::from_millis(u64::from(timeout));
    let Ok((base, scope)) = crate::local_activation::runtime_location() else {
        return;
    };
    let Ok(scope) = SessionScope::parse(&scope) else {
        return;
    };
    let session = match Rendezvous::validate_mode_checked(&base, scope) {
        Ok(session) => session,
        Err(RendezvousError::System { source, .. })
            if source.kind() == io::ErrorKind::NotFound && answer.query =>
        {
            answer.observation = Observation::Server(SessionStopStatus::NotRecorded);
            return;
        }
        Err(_) => return,
    };
    observe_session(
        &session,
        action,
        detached,
        deadline,
        answer,
        signals,
        Some(waiting),
    );
}
