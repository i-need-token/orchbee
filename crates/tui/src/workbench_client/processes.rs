//! One category of what runs in the Session's terminals, over a UI-owned `workbench.processes`
//! State stream on the shared connection, without a bridge thread. The Server reads every machine
//! for as long as someone watches, so the stream is open only while this window paints a page of
//! the category, and names the other programs only while they are wanted. An ended or refused
//! stream opens again after a delay, and the last report stays meanwhile.

// module-layer: workflow

use crate::time::Clock;
use crate::workbench_port::{RecordStream, StreamEvent, WorkbenchPort};
use orchbee_client_exchange::time::Instant;
use orchbee_connection_handshake::WORKBENCH_PROCESSES;
use orchbee_workbench_protocol::{
    ProcessesAction, ProcessesOutcome, ProcessesReport, ProcessesRequest, ProcessesView,
    ProtocolVersion, SessionId, StreamMode, WorkbenchRequest, WorkbenchResponse,
    read_workbench_response,
};
use std::{io::Cursor, rc::Rc, time::Duration};

/// An ended stream opens again after this long; so does a check of a handshake that did not list
/// the capability, which a reconnect to another Server may change.
const REOPEN_DELAY: Duration = Duration::from_secs(2);

/// How long the last report outlives the page. The Server keeps its own readings as long, so a
/// page shown again within it finds the same list, and a later one starts from a fresh reading.
const KEPT: Duration = Duration::from_secs(10);

/// What the painted pages of the category want.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(super) struct Wanted {
    /// Whether the programs that hold a port and are no service are wanted as well.
    pub(super) others: bool,
}

/// The open stream and the request it answers.
struct Open {
    wanted: Wanted,
    request: ProcessesRequest,
    stream: Box<dyn RecordStream>,
}

/// The last report and the Session it is about, which a replaced Client hands to its successor.
#[derive(Clone)]
pub(super) struct Kept {
    session: SessionId,
    report: Rc<ProcessesReport>,
}

pub(super) struct Lane {
    view: ProcessesView,
    origin: Option<Rc<dyn WorkbenchPort>>,
    open: Option<Open>,
    reopen_at: Option<Instant>,
    last: Option<Kept>,
    /// When the report goes, set while no page wants it.
    forget_at: Option<Instant>,
}

impl Lane {
    pub(super) const fn new(view: ProcessesView) -> Self {
        Self {
            view,
            origin: None,
            open: None,
            reopen_at: None,
            last: None,
            forget_at: None,
        }
    }

    /// Reads from `origin` from the next poll; the list stays until its first report.
    pub(super) fn set_origin(&mut self, origin: Rc<dyn WorkbenchPort>) {
        self.close();
        self.origin = Some(origin);
    }

    /// Keeps a stream open for what the painted pages want of `session`, or none for `None`, and
    /// reads every frame that arrived. Whether the report changed.
    pub(super) fn poll(
        &mut self,
        session: Option<&SessionId>,
        wanted: Option<Wanted>,
        clock: &Clock,
    ) -> bool {
        let Some(session) = session else {
            return false;
        };
        let now = clock.now();
        let had = self.last.is_some();
        if self
            .last
            .as_ref()
            .is_some_and(|last| last.session != *session)
        {
            self.last = None;
        }
        let Some(wanted) = wanted else {
            self.open = None;
            self.reopen_at = None;
            if self.last.is_some() && now >= *self.forget_at.get_or_insert(now + KEPT) {
                self.last = None;
            }
            return had && self.last.is_none();
        };
        self.forget_at = None;
        if self
            .open
            .as_ref()
            .is_some_and(|open| open.wanted != wanted || open.request.session_id != *session)
        {
            self.open = None;
            self.reopen_at = None;
        }
        if self.open.is_none()
            && self.reopen_at.is_none_or(|at| now >= at)
            && let Some(origin) = &self.origin
        {
            self.open = origin
                .session_capabilities()
                .is_some_and(|capabilities| capabilities.contains(WORKBENCH_PROCESSES))
                .then(|| open(origin.as_ref(), session, self.view, wanted))
                .flatten();
            self.reopen_at = self.open.is_none().then(|| now + REOPEN_DELAY);
        }
        self.read(session, now) || had && self.last.is_none()
    }

    /// The last report.
    pub(super) fn report(&self) -> Option<&Rc<ProcessesReport>> {
        self.last.as_ref().map(|last| &last.report)
    }

    /// The report for a Client that replaces this one.
    pub(super) fn kept(&self) -> Option<Kept> {
        self.last.clone()
    }

    /// Shows what the replaced Client last knew until this one's first report.
    pub(super) fn inherit(&mut self, kept: Option<Kept>) {
        self.last = self.last.take().or(kept);
    }

    /// Stands in for a frame where a test has no Server.
    #[cfg(test)]
    pub(super) fn observe(&mut self, session: SessionId, report: ProcessesReport) {
        self.last = Some(Kept {
            session,
            report: Rc::new(report),
        });
    }

    /// Closes the stream and forgets the origin; the composition's connection ended.
    pub(super) fn close(&mut self) {
        self.open = None;
        self.reopen_at = None;
        self.origin = None;
    }

    /// Drains the stream. A record that does not answer it, or a refusal, ends the stream, which
    /// opens again after [`REOPEN_DELAY`]. Whether a report arrived.
    fn read(&mut self, session: &SessionId, now: Instant) -> bool {
        let mut changed = false;
        while let Some(open) = &mut self.open {
            match open.stream.poll() {
                Ok(Some(StreamEvent::Record(bytes))) => {
                    if let Some(report) = report(&open.request, &bytes) {
                        self.last = Some(Kept {
                            session: session.clone(),
                            report: Rc::new(report),
                        });
                        changed = true;
                        continue;
                    }
                }
                // The next record holds the whole report again. A lost connection comes back by
                // itself, with this stream on it.
                Ok(Some(StreamEvent::Gap | StreamEvent::Disconnected)) => continue,
                Ok(None) => break,
                Err(_) => {}
            }
            self.open = None;
            self.reopen_at = Some(now + REOPEN_DELAY);
        }
        changed
    }
}

fn open(
    origin: &dyn WorkbenchPort,
    session: &SessionId,
    view: ProcessesView,
    wanted: Wanted,
) -> Option<Open> {
    let request = ProcessesRequest {
        protocol_version: ProtocolVersion,
        request_id: origin.request_id().ok()?,
        session_id: session.clone(),
        action: ProcessesAction::Watch {
            view,
            others: wanted.others,
        },
    };
    let stream = origin
        .subscribe(
            &WorkbenchRequest::Processes(request.clone()),
            StreamMode::State,
        )
        .ok()?;
    Some(Open {
        wanted,
        request,
        stream,
    })
}

/// The report one record carries, or `None` for a refusal or a record that does not answer
/// `request`.
fn report(request: &ProcessesRequest, bytes: &[u8]) -> Option<ProcessesReport> {
    let Ok(WorkbenchResponse::Processes(result)) = read_workbench_response(&mut Cursor::new(bytes))
    else {
        return None;
    };
    if !result.answers(request) {
        return None;
    }
    match result.outcome {
        ProcessesOutcome::Current { report } => Some(report),
        _ => None,
    }
}

#[cfg(test)]
mod tests;
