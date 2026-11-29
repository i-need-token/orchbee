//! A Session stop: one stop exchange with the Session's Server, then bounded reads of its receipt
//! and status until the Session ended, a deadline passed or the watcher was interrupted.

use orchbee_connection_handshake::{Offer, ProcessRole, RejectionReason as Refusal};
use orchbee_local_client_protocol::{
    ConnectClientError, ExitReply, SessionStopRequest, SessionStopResult, SessionStopStatus,
    StopAction, StopId,
};
use orchbee_local_ipc::LocalIo;
use orchbee_local_runtime::{
    ActivationState, Cohort, ModeCheckedLocalSessionRendezvous as Rendezvous,
    SessionLifetimeObservation,
};
use std::{
    io::{self, Write},
    path::Path,
    thread,
    time::{Duration, Instant},
};

/// What a stop learns of a Session's end.
#[derive(Clone, Copy)]
pub(crate) enum Observation {
    Stopped,
    /// The Server and its Worker ended through `exit` with no terminal open; no stop record exists.
    Exited,
    Server(SessionStopStatus),
    Unavailable(&'static str),
    Unknown(&'static str),
}

pub(crate) struct Answer {
    pub(crate) id: StopId,
    pub(crate) observation: Observation,
    pub(crate) wait: Option<&'static str>,
    pub(crate) query: bool,
    /// The Session runs as administrator and refused this standard Client; text only, the
    /// document keeps its `unavailable` reason.
    pub(crate) elevated_session: bool,
}

/// Who may end a stop's wait early: a command's console interrupt, or nobody.
pub(crate) trait StopWatch {
    /// Whether an interruption arrived since the last call.
    fn interrupted(&mut self) -> bool;
    /// What a blocking exchange also waits on, so an interruption ends it at once.
    fn wake(&self) -> Option<LocalIo<'_>>;
}

/// The watcher of a stop nothing interrupts but its deadline: the desktop window's switcher's.
pub(crate) struct Unwatched;

impl StopWatch for Unwatched {
    fn interrupted(&mut self) -> bool {
        false
    }
    fn wake(&self) -> Option<LocalIo<'_>> {
        None
    }
}

/// Submission truth survives native exchange failure so the workflow never replays a mutation.
struct ExchangeFailure {
    failure: ConnectClientError,
    submitted: bool,
}

/// How a stop of one Session ended.
pub(crate) enum SessionEnd {
    /// The Session completed its stop, or ended through `exit` with no terminal open.
    Stopped,
    /// The Session did not end; the token names why, as `server stop` reports it.
    Failed(&'static str),
}

/// Stops the Session whose runtime directory is `runtime` exactly as `session stop` does, for a
/// caller that has already admitted the request, as `uninstall` and the Session switchers have: a
/// Session of this build stops through its own stop request, and one another build started ends
/// only when it holds no terminal.
pub(crate) fn stop_session(
    runtime: &Path,
    deadline: Instant,
    watch: &mut impl StopWatch,
) -> SessionEnd {
    let mut bytes = [0; 16];
    if getrandom::fill(&mut bytes).is_err() {
        return SessionEnd::Failed("entropy");
    }
    let Ok(id) = StopId::new(bytes) else {
        return SessionEnd::Failed("entropy");
    };
    let Ok(session) = Rendezvous::from_runtime_directory(runtime) else {
        return SessionEnd::Failed("runtime");
    };
    let mut answer = Answer {
        id,
        observation: Observation::Unavailable("runtime"),
        wait: None,
        query: false,
        elevated_session: false,
    };
    observe_session(
        &session,
        StopAction::Start,
        false,
        deadline,
        &mut answer,
        watch,
        None,
    );
    match (answer.observation, answer.wait) {
        (_, Some(wait)) => SessionEnd::Failed(wait),
        (Observation::Stopped | Observation::Exited, None) => SessionEnd::Stopped,
        (Observation::Unavailable(reason) | Observation::Unknown(reason), None) => {
            SessionEnd::Failed(reason)
        }
        (Observation::Server(_), None) => SessionEnd::Failed("stop-failed"),
    }
}

/// The stop or status exchange with one resolved Session and, for a stop, the bounded wait for its
/// end. The wait begins by writing `waiting`, when given, on standard error: an interruption on
/// macOS and Linux ends the invocation with no document, and the line keeps the request identity
/// that stays the accepted stop's handle.
pub(crate) fn observe_session(
    session: &Rendezvous,
    action: StopAction,
    detached: bool,
    deadline: Instant,
    answer: &mut Answer,
    watch: &mut impl StopWatch,
    waiting: Option<&str>,
) {
    match completed(session, answer.id) {
        Ok(true) => {
            answer.observation = Observation::Stopped;
            return;
        }
        Err(_) => {
            answer.observation = Observation::Unavailable("activation-record");
            return;
        }
        Ok(false) => {}
    }
    if answer.query
        && match session.activation_state() {
            Ok(ActivationState::Absent) => true,
            Ok(ActivationState::Stopped { request_id }) => request_id != answer.id.bytes(),
            _ => false,
        }
    {
        answer.observation = Observation::Server(SessionStopStatus::NotRecorded);
        return;
    }
    let cohort = match Cohort::current(deadline) {
        Ok(cohort) => cohort,
        Err(_) => {
            answer.observation = Observation::Unavailable("cohort");
            return;
        }
    };
    let offer = crate::local_client::client_offer(Some(cohort.identity()));
    let request = SessionStopRequest {
        id: answer.id,
        action,
    };
    if watch.interrupted() {
        answer.wait = Some("cancelled");
        return;
    }
    if Instant::now() >= deadline {
        answer.wait = Some("timed-out");
        return;
    }
    let result = exchange_before(
        session.client_socket_path(),
        &offer,
        request.clone(),
        deadline.min(Instant::now() + Duration::from_secs(2)),
        watch.wake(),
    );
    match result {
        // A Server records every start while no stop exists, except while a restart holds the
        // Session: nothing was recorded, and the Session takes a stop again once the restart ends.
        Ok(result)
            if action == StopAction::Start && result.status == SessionStopStatus::NotRecorded =>
        {
            answer.observation = Observation::Unavailable("draining");
            return;
        }
        Ok(result) => answer.observation = Observation::Server(result.status),
        Err(error) => {
            answer.elevated_session = error.failure.refused_by_elevated_session();
            match &error.failure {
                // No shim speaks to a Session from before the handshake; its own build stops it.
                ConnectClientError::PredatesHandshake => {
                    answer.observation = Observation::Unavailable("predates-handshake");
                    return;
                }
                ConnectClientError::Refused(rejection)
                    if !answer.query
                        && matches!(
                            rejection.reason,
                            Refusal::InitiatorTooNew
                                | Refusal::FingerprintMismatch
                                | Refusal::Stopping
                        ) =>
                {
                    let draining = rejection.reason == Refusal::Stopping;
                    end_by_exit(session, answer, watch, deadline, draining);
                    return;
                }
                ConnectClientError::Rejected(_) | ConnectClientError::Refused(_) => {
                    answer.observation = Observation::Unavailable("rejected");
                    return;
                }
                _ => {}
            }
            if !error.submitted || answer.query {
                match completed(session, answer.id) {
                    Ok(true) => answer.observation = Observation::Stopped,
                    _ => answer.observation = Observation::Unavailable("transport"),
                }
                return;
            }
            answer.observation = Observation::Unknown("transport");
        }
    }
    if answer.query {
        return;
    }
    if Instant::now() >= deadline && unsettled(&answer.observation) {
        answer.wait = Some("timed-out");
        return;
    }
    if detached {
        if matches!(
            answer.observation,
            Observation::Server(SessionStopStatus::Pending { .. })
        ) {
            answer.wait = Some("detached");
        }
        return;
    }
    if unsettled(&answer.observation)
        && let Some(line) = waiting
    {
        let mut stderr = io::stderr().lock();
        let _ = stderr
            .write_all(line.as_bytes())
            .and_then(|()| stderr.flush());
    }
    let request = SessionStopRequest {
        action: StopAction::Status,
        ..request
    };
    while unsettled(&answer.observation) {
        if watch.interrupted() {
            answer.wait = Some("cancelled");
            return;
        }
        match completed(session, answer.id) {
            Ok(true) => {
                answer.observation = Observation::Stopped;
                return;
            }
            Err(_) => {
                answer.observation = Observation::Unknown("activation-record");
                return;
            }
            Ok(false) => {}
        }
        if Instant::now() >= deadline {
            answer.wait = Some("timed-out");
            return;
        }
        if let Ok(result) = exchange_before(
            session.client_socket_path(),
            &offer,
            request.clone(),
            deadline.min(Instant::now() + Duration::from_secs(2)),
            watch.wake(),
        ) {
            answer.observation = Observation::Server(result.status);
        }
        thread::sleep(
            deadline
                .saturating_duration_since(Instant::now())
                .min(Duration::from_millis(25)),
        );
    }
}

/// Ends a Session whose Server refused this build's offer, being too old, another development
/// build, or already draining, through the control requests every handshake build answers. `exit`
/// ends only the Server and its Worker and never a terminal, and before P1 nothing else from here
/// can end one; so only a Session with no terminal ends here, and its next start recovers it,
/// counting no crash when that Server recorded its `exit`. Any other Session is left to the build
/// that started it.
fn end_by_exit(
    session: &Rendezvous,
    answer: &mut Answer,
    watch: &mut impl StopWatch,
    deadline: Instant,
    draining: bool,
) {
    let endpoint = session.client_socket_path();
    let terminals = server_terminals_before(
        endpoint,
        deadline.min(Instant::now() + Duration::from_secs(2)),
        watch.wake(),
    );
    match terminals {
        Ok(Some(0)) => {}
        Ok(_) => {
            answer.observation = Observation::Unavailable(if draining {
                "draining"
            } else {
                "terminals-open"
            });
            return;
        }
        Err(ConnectClientError::PredatesHandshake) => {
            answer.observation = Observation::Unavailable("predates-handshake");
            return;
        }
        Err(ConnectClientError::Rejected(_) | ConnectClientError::Refused(_)) => {
            answer.observation = Observation::Unavailable("rejected");
            return;
        }
        Err(_) => {
            answer.observation = Observation::Unavailable("transport");
            return;
        }
    }
    if watch.interrupted() {
        answer.wait = Some("cancelled");
        return;
    }
    match exit_before(endpoint, deadline, watch.wake()) {
        Ok(ExitReply::Ending) => {}
        Ok(ExitReply::Unsupported) => {
            answer.observation = Observation::Unavailable("exit-unsupported");
            return;
        }
        Err(error) if !error.submitted => {
            answer.observation = Observation::Unavailable("transport");
            return;
        }
        // The request reached the Server, so it may be ending; only its released lifetime says so.
        Err(_) => answer.observation = Observation::Unknown("transport"),
    }
    loop {
        if session.observe_session_lifetime_lock().ok() == Some(SessionLifetimeObservation::Free) {
            answer.observation = Observation::Exited;
            return;
        }
        if watch.interrupted() {
            answer.observation = Observation::Unknown("session-lifetime");
            answer.wait = Some("cancelled");
            return;
        }
        if Instant::now() >= deadline {
            answer.observation = Observation::Unknown("session-lifetime");
            answer.wait = Some("timed-out");
            return;
        }
        thread::sleep(
            deadline
                .saturating_duration_since(Instant::now())
                .min(Duration::from_millis(25)),
        );
    }
}

/// Whether the stop may still end, so a wait goes on.
fn unsettled(observation: &Observation) -> bool {
    matches!(
        observation,
        Observation::Server(SessionStopStatus::Pending { .. }) | Observation::Unknown(_)
    )
}

fn completed(session: &Rendezvous, id: StopId) -> io::Result<bool> {
    Ok(
        matches!(session.activation_state()?, ActivationState::Stopped { request_id } if request_id == id.bytes())
            && session.observe_session_lifetime_lock()? == SessionLifetimeObservation::Free,
    )
}

fn exchange_before(
    endpoint: &Path,
    offer: &Offer,
    request: SessionStopRequest,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
) -> Result<SessionStopResult, ExchangeFailure> {
    orchbee_local_client_protocol::exchange_session_stop_before(
        endpoint, offer, request, deadline, wake,
    )
    .map_err(|error| ExchangeFailure {
        failure: error.failure,
        submitted: error.submitted,
    })
}

/// The terminal count the Session's Server reports through one `query` control request, which
/// the handshake answers whatever the Server's build.
fn server_terminals_before(
    endpoint: &Path,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
) -> Result<Option<u32>, ConnectClientError> {
    let result = orchbee_local_client_protocol::exchange_query_before(
        endpoint,
        orchbee_local_runtime::environment_name(),
        deadline,
        wake,
    )?;
    Ok(result
        .processes()
        .iter()
        .find(|process| process.role == ProcessRole::Server)
        .map(|process| process.terminals))
}

fn exit_before(
    endpoint: &Path,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
) -> Result<ExitReply, ExchangeFailure> {
    orchbee_local_client_protocol::exchange_exit_before(
        endpoint,
        orchbee_local_runtime::environment_name(),
        deadline,
        wake,
    )
    .map_err(|error| ExchangeFailure {
        failure: error.failure,
        submitted: error.submitted,
    })
}
