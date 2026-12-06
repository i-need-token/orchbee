//! The page host's Session connection: the connection worker's exchanges, carried to the page. An
//! OBWP request reaches the page as its JSON payload, and the page's answer comes back framed as a
//! Server frames it; an OBCS viewer or control request is answered from the page's terminals. The
//! page answers before an exchange returns, so no exchange waits for time, and an answer that is
//! not a response reads as one that could not be read.

mod terminals;

use super::page::{Page, PageStream};
use crate::time::Clock;
use crate::workbench_client::connection::SessionCarrier;
use orchbee_client_exchange::time::Instant;
use orchbee_client_exchange::{Exchange, ExchangeAttempt, Response, SubmissionDeadline};
use orchbee_client_server_protocol::{decode_client_frame, encode_server_frame};
use orchbee_connection_handshake::CapabilitySet;
use orchbee_workbench_protocol::{StreamMode, WORKBENCH_MAGIC, read_workbench_request};
use std::{io, num::NonZeroU64, rc::Rc, time::Duration};
use terminals::Terminals;

/// The longest one exchange may take. The page answers at once, so it bounds only the deadlines
/// the worker sets.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(50);
/// How long the Client may take from its start to its first Workspace's first frame, as long as
/// the native Client's startup may take.
const STARTUP: Duration = Duration::from_secs(20);

/// The connection over a page, until an answer that breaks the contract retires it.
pub(super) struct PageCarrier {
    page: Rc<dyn Page>,
    /// The page's clock, which every deadline runs on.
    clock: Clock,
    /// The capabilities the page's Session serves.
    session: CapabilitySet,
    terminals: Terminals,
    /// The Session's Workbench publications; each record says the snapshot changed.
    publications: Option<Box<dyn PageStream>>,
    /// The deadline every exchange keeps while one is set; the startup's until it ends.
    ceiling: Option<Instant>,
    retired: bool,
}

impl PageCarrier {
    /// The connection to the Session that `page` plays, which serves `session`.
    pub(super) fn new(page: Rc<dyn Page>, clock: Clock, session: CapabilitySet) -> Self {
        let publications = super::snapshot_read(super::CARRIER_PUBLICATIONS)
            .ok()
            .and_then(|request| page.subscribe(&request, StreamMode::State));
        Self {
            terminals: Terminals::new(Rc::clone(&page)),
            page,
            ceiling: clock.now().checked_add(STARTUP),
            clock,
            session,
            publications,
            retired: false,
        }
    }

    /// The page's answer to the request `frame` carries, framed as a Server answers it; empty
    /// when the page's answer is not a response. `Err` before the page saw the request.
    fn answer(&mut self, frame: &[u8]) -> io::Result<Vec<u8>> {
        if frame.starts_with(&WORKBENCH_MAGIC) {
            let request = read_workbench_request(&mut &*frame).map_err(io::Error::other)?;
            let answer = self.page.workbench(&super::request_payload(&request)?);
            return Ok(super::framed_response(&answer).unwrap_or_default());
        }
        let message = decode_client_frame(frame).map_err(io::Error::other)?;
        Ok(self
            .terminals
            .answer(&message)
            .and_then(|reply| encode_server_frame(&reply).ok())
            .unwrap_or_default())
    }
}

impl Exchange for PageCarrier {
    fn now(&self) -> Instant {
        self.clock.now()
    }

    fn request_timeout(&self) -> Duration {
        REQUEST_TIMEOUT
    }

    fn submission_ceiling(&self) -> Option<Instant> {
        self.ceiling
    }

    fn is_connected(&self) -> bool {
        !self.retired
    }

    fn reply_generation(&self) -> Option<NonZeroU64> {
        (!self.retired).then_some(NonZeroU64::MIN)
    }

    fn exchange_once<ResultType, ReadError>(
        &mut self,
        deadline: SubmissionDeadline,
        frame: &[u8],
        read: impl FnOnce(&mut Response<'_>) -> Result<ResultType, ReadError>,
    ) -> ExchangeAttempt<ResultType, ReadError> {
        if self.retired {
            return ExchangeAttempt::NotSubmitted(io::ErrorKind::NotConnected.into());
        }
        if let Err(error) = deadline.remaining(self.clock.now()) {
            return ExchangeAttempt::NotSubmitted(error);
        }
        let answer = match self.answer(frame) {
            Ok(answer) => answer,
            Err(error) => return ExchangeAttempt::NotSubmitted(error),
        };
        match read(&mut Response::new(&mut answer.as_slice())) {
            Ok(result) => match deadline.remaining(self.clock.now()) {
                Ok(_remaining) => ExchangeAttempt::Result(result),
                Err(error) => ExchangeAttempt::ReadDeadline(error),
            },
            Err(error) => ExchangeAttempt::ReadFailed(error),
        }
    }

    fn keeps_connection_after(&self, _write_error: &io::Error) -> bool {
        false
    }

    fn retire(&mut self) {
        self.retired = true;
    }
}

impl SessionCarrier for PageCarrier {
    fn set_submission_ceiling(&mut self, ceiling: Option<Instant>) {
        self.ceiling = ceiling;
    }

    fn server_serves(&self, capability: &str) -> bool {
        !self.retired && self.session.contains(capability)
    }

    fn poll_publication(&mut self) -> io::Result<bool> {
        let Some(publications) = &mut self.publications else {
            return Ok(false);
        };
        // Publications that arrived together ask for one refresh.
        let mut published = false;
        while publications.next().is_some() {
            published = true;
        }
        Ok(published)
    }
}
