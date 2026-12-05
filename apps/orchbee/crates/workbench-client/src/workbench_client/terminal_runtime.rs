//! The Session's terminal-runtime state over one UI-owned `workbench.terminal-runtime` State
//! stream on the shared connection, without a bridge thread: the Server sends the state as it
//! stands first, then one frame per revision, and to this Client one per change of the machines
//! whose remote node serves no terminal or of the Presentations a machine stopped for good, which
//! keeps the revision. Only a Session whose handshake answer lists `terminal-runtime` is asked.
//! While no stream answers, the state is serving and no machine or stop is named, so each terminal
//! keeps its own recovery as it would without the read; an ended or refused stream opens again
//! after a delay.
use crate::local_client::LocalOperationClock;
use crate::workbench_port::{RecordStream, StreamEvent, WorkbenchPort};
use orchbee_connection_handshake::TERMINAL_RUNTIME;
use orchbee_workbench_protocol::{
    ProtocolVersion, SessionId, StreamMode, TerminalRuntimeMachine, TerminalRuntimeOutcome,
    TerminalRuntimeRequest, TerminalRuntimeState, TerminalRuntimeStop, WorkbenchRequest,
    WorkbenchResponse, WorkbenchRevision, read_workbench_response,
};
use std::{
    io::Cursor,
    rc::Rc,
    time::{Duration, Instant},
};

/// An ended stream opens again after this long; so does a check of a handshake that did not list
/// the capability, which a reconnect to another Server may change.
const REOPEN_DELAY: Duration = Duration::from_secs(2);

/// The open stream, the request it answers, and the revision it last adopted.
struct Open {
    request: TerminalRuntimeRequest,
    stream: Box<dyn RecordStream>,
    revision: Option<WorkbenchRevision>,
}

pub(super) struct Lane {
    origin: Option<Rc<dyn WorkbenchPort>>,
    /// The Session the stream follows, once one is known.
    session: Option<SessionId>,
    open: Option<Open>,
    reopen_at: Option<Instant>,
    state: TerminalRuntimeState,
    /// A later serving revision arrived on the open stream. The revision advances only when the
    /// state changes, so the Worker was replaced even when the frames between were never seen.
    served_again: bool,
    /// Each machine whose remote node serves none of the Session's terminals, as the last frame
    /// named them.
    machines: Vec<TerminalRuntimeMachine>,
    /// A machine the open stream named was left out of a later frame: its node serves again.
    machine_returned: bool,
    /// Each Presentation whose terminal a machine stopped for good, as the last frame named them.
    stops: Vec<TerminalRuntimeStop>,
    /// The shared connection lost its Server since the last call. It reconnects by itself, maybe
    /// to another Server that holds none of this Client's viewers or registration.
    carrier_lost: bool,
}

impl Default for Lane {
    fn default() -> Self {
        Self {
            origin: None,
            session: None,
            open: None,
            reopen_at: None,
            state: TerminalRuntimeState::Serving,
            served_again: false,
            machines: Vec::new(),
            machine_returned: false,
            stops: Vec::new(),
            carrier_lost: false,
        }
    }
}

impl Lane {
    /// Follows the state on `origin` from the next poll; nothing the old origin sent stays.
    pub(super) fn set_origin(&mut self, origin: Rc<dyn WorkbenchPort>) {
        self.close();
        self.origin = Some(origin);
    }

    /// Follows `session`'s state, opening the stream when it is closed and due, and returns the
    /// state as of every frame received so far.
    pub(super) fn poll(
        &mut self,
        session: Option<&SessionId>,
        clock: &LocalOperationClock,
    ) -> TerminalRuntimeState {
        let (Some(origin), Some(session)) = (&self.origin, session) else {
            return self.state;
        };
        let now = clock.now();
        if self.session.as_ref() != Some(session) {
            self.session = Some(session.clone());
            self.open = None;
            self.state = TerminalRuntimeState::Serving;
            self.machines.clear();
            self.stops.clear();
            self.reopen_at = Some(now);
        }
        if self.open.is_none() && self.reopen_at.is_some_and(|at| now >= at) {
            self.open = origin
                .session_capabilities()
                .is_some_and(|capabilities| capabilities.contains(TERMINAL_RUNTIME))
                .then(|| open(origin.as_ref(), session))
                .flatten();
            self.reopen_at = self.open.is_none().then(|| now + REOPEN_DELAY);
        }
        self.read(now);
        self.state
    }

    /// Whether a serving revision followed an earlier one since the last call.
    pub(super) fn take_served_again(&mut self) -> bool {
        std::mem::take(&mut self.served_again)
    }

    /// Each machine whose remote node serves none of the Session's terminals, as of every frame
    /// received so far.
    pub(super) fn machines(&self) -> &[TerminalRuntimeMachine] {
        &self.machines
    }

    /// Each Presentation whose terminal a machine stopped for good, as of every frame received so
    /// far.
    pub(super) fn stops(&self) -> &[TerminalRuntimeStop] {
        &self.stops
    }

    /// Whether a machine's node served again since the last call.
    pub(super) fn take_machine_returned(&mut self) -> bool {
        std::mem::take(&mut self.machine_returned)
    }

    /// Whether the shared connection lost its Server since the last call.
    pub(super) fn take_carrier_lost(&mut self) -> bool {
        std::mem::take(&mut self.carrier_lost)
    }

    /// Stands in for the stream's frames in a harness without a Server.
    #[cfg(test)]
    pub(super) fn observe(&mut self, state: TerminalRuntimeState) {
        self.state = state;
    }

    /// Stands in for the stops the stream's frames name in a harness without a Server.
    #[cfg(test)]
    pub(super) fn observe_stops(&mut self, stops: Vec<TerminalRuntimeStop>) {
        self.stops = stops;
    }

    /// Stands in for the machines the stream's frames name in a harness without a Server.
    #[cfg(test)]
    pub(super) fn observe_machines(&mut self, machines: Vec<TerminalRuntimeMachine>) {
        self.machine_returned |= self
            .machines
            .iter()
            .any(|named| !machines.iter().any(|now| now.machine == named.machine));
        self.machines = machines;
    }

    /// Closes the stream and forgets the origin; the composition's connection ended.
    pub(super) fn close(&mut self) {
        self.open = None;
        self.session = None;
        self.reopen_at = None;
        self.origin = None;
        self.state = TerminalRuntimeState::Serving;
        self.machines.clear();
        self.stops.clear();
    }

    /// Drains the stream. A record that does not answer it, or a refusal, ends the stream, which
    /// counts as serving and opens again after [`REOPEN_DELAY`].
    fn read(&mut self, now: Instant) {
        while let Some(open) = &mut self.open {
            let ended = match open.stream.poll() {
                Ok(Some(StreamEvent::Record(bytes))) => match runtime(&open.request, &bytes) {
                    Some((revision, state, machines, stops)) => {
                        if open.revision.is_none_or(|adopted| revision > adopted) {
                            self.served_again |=
                                open.revision.is_some() && state == TerminalRuntimeState::Serving;
                            open.revision = Some(revision);
                            self.state = state;
                        }
                        // A change of the machines alone keeps the revision, so each frame names
                        // them as they stand.
                        self.machine_returned |= self
                            .machines
                            .iter()
                            .any(|named| !machines.iter().any(|now| now.machine == named.machine));
                        self.machines = machines;
                        self.stops = stops;
                        false
                    }
                    None => true,
                },
                Ok(Some(StreamEvent::Gap)) => false,
                Ok(Some(StreamEvent::Disconnected)) => {
                    self.carrier_lost = true;
                    false
                }
                Ok(None) => break,
                Err(_) => true,
            };
            if ended {
                self.open = None;
                self.state = TerminalRuntimeState::Serving;
                self.machines.clear();
                self.stops.clear();
                self.reopen_at = Some(now + REOPEN_DELAY);
            }
        }
    }
}

impl Drop for Lane {
    fn drop(&mut self) {
        self.close();
    }
}

fn open(origin: &dyn WorkbenchPort, session: &SessionId) -> Option<Open> {
    let request = TerminalRuntimeRequest {
        protocol_version: ProtocolVersion,
        request_id: crate::machine_observation::request_id().ok()?,
        session_id: session.clone(),
    };
    let stream = origin
        .subscribe(
            &WorkbenchRequest::TerminalRuntime(request.clone()),
            StreamMode::State,
        )
        .ok()?;
    Some(Open {
        request,
        stream,
        revision: None,
    })
}

/// The revision, state, machines and stops one record carries, or `None` for a refusal or a record
/// that does not answer `request`.
fn runtime(
    request: &TerminalRuntimeRequest,
    bytes: &[u8],
) -> Option<(
    WorkbenchRevision,
    TerminalRuntimeState,
    Vec<TerminalRuntimeMachine>,
    Vec<TerminalRuntimeStop>,
)> {
    let Ok(WorkbenchResponse::TerminalRuntime(result)) =
        read_workbench_response(&mut Cursor::new(bytes))
    else {
        return None;
    };
    if !result.answers(request) {
        return None;
    }
    match result.outcome {
        TerminalRuntimeOutcome::Current { runtime } => Some((
            runtime.revision,
            runtime.state,
            runtime.machines.unwrap_or_default(),
            runtime.stops.unwrap_or_default(),
        )),
        TerminalRuntimeOutcome::Failed { .. } => None,
    }
}
