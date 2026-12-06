//! The send-once contract under every typed Client exchange, and the policy they share: one
//! request frame and its response before a deadline that the caller, the request timeout and the
//! owner's ceiling bound, with the transport's failure classes kept apart, on a connection that an
//! unknown outcome retires unless the Server closed only that request. It owns no transport, clock
//! or cancellation; an implementor of [`Exchange`] brings them.

use crate::time::Instant;
use std::{
    io::{self, Read},
    num::NonZeroU64,
    time::Duration,
};

/// A connection that carries one request frame and its response at a time.
///
/// The typed exchanges on [`Exchanges`] encode a request, run it here once and classify the
/// answer; they never replay a request whose outcome is unknown.
pub trait Exchange {
    /// The current instant of the clock that this connection's deadlines run on.
    fn now(&self) -> Instant;

    /// The longest one exchange may take, whatever its caller's deadline.
    fn request_timeout(&self) -> Duration;

    /// The instant that no exchange may end after, when the owner set one.
    fn submission_ceiling(&self) -> Option<Instant>;

    /// Whether a connection carries the next exchange; false once [`retire`](Self::retire) ran.
    fn is_connected(&self) -> bool;

    /// The generation of the connection that answered the last exchange, when the transport
    /// reports one.
    fn reply_generation(&self) -> Option<NonZeroU64>;

    /// Writes `frame` and reads its answer with `read`, both before `deadline`, and reports which
    /// stage failed.
    fn exchange_once<ResultType, ReadError>(
        &mut self,
        deadline: SubmissionDeadline,
        frame: &[u8],
        read: impl FnOnce(&mut Response<'_>) -> Result<ResultType, ReadError>,
    ) -> ExchangeAttempt<ResultType, ReadError>;

    /// Whether `write_error`, from [`ExchangeAttempt::WriteFailed`], left the connection serving:
    /// the Server closed only that request, with an unknown outcome.
    fn keeps_connection_after(&self, write_error: &io::Error) -> bool;

    /// Forgets the connection, so every later exchange finds none.
    fn retire(&mut self);
}

/// A borrowed connection is the connection it borrows, so an owner that keeps its connection lends
/// it to the typed exchanges one exchange at a time.
impl<X: Exchange + ?Sized> Exchange for &mut X {
    fn now(&self) -> Instant {
        (**self).now()
    }

    fn request_timeout(&self) -> Duration {
        (**self).request_timeout()
    }

    fn submission_ceiling(&self) -> Option<Instant> {
        (**self).submission_ceiling()
    }

    fn is_connected(&self) -> bool {
        (**self).is_connected()
    }

    fn reply_generation(&self) -> Option<NonZeroU64> {
        (**self).reply_generation()
    }

    fn exchange_once<ResultType, ReadError>(
        &mut self,
        deadline: SubmissionDeadline,
        frame: &[u8],
        read: impl FnOnce(&mut Response<'_>) -> Result<ResultType, ReadError>,
    ) -> ExchangeAttempt<ResultType, ReadError> {
        (**self).exchange_once(deadline, frame, read)
    }

    fn keeps_connection_after(&self, write_error: &io::Error) -> bool {
        (**self).keeps_connection_after(write_error)
    }

    fn retire(&mut self) {
        (**self).retire();
    }
}

/// The typed exchanges over one [`Exchange`]: each encodes its request, runs it once and keeps
/// non-submission, a known answer and an unknown outcome apart.
pub struct Exchanges<X> {
    pub(crate) connection: X,
}

impl<X: Exchange> Exchanges<X> {
    /// The typed exchanges over `connection`.
    pub fn new(connection: X) -> Self {
        Self { connection }
    }
}

/// How one exchange ended, by the stage that failed.
#[derive(Debug)]
pub enum ExchangeAttempt<ResultType, ReadError> {
    /// The answer, read before the deadline.
    Result(ResultType),
    /// Nothing reached the transport.
    NotSubmitted(io::Error),
    /// The request may have reached the Server.
    WriteFailed(io::Error),
    /// The request was written; its answer could not be read.
    ReadFailed(ReadError),
    /// The answer arrived after the deadline.
    ReadDeadline(io::Error),
}

/// The instant by which one exchange must have written its request and read the answer.
#[derive(Clone, Copy, Debug)]
pub struct SubmissionDeadline {
    expires_at: Instant,
}

impl SubmissionDeadline {
    fn start(now: Instant, timeout: Duration) -> io::Result<Self> {
        let expires_at = now.checked_add(timeout).ok_or_else(|| {
            io::Error::new(
                io::ErrorKind::InvalidInput,
                "OBCS request deadline exceeds the monotonic clock range",
            )
        })?;
        Ok(Self { expires_at })
    }

    /// The deadline `timeout` after `now`, for transport tests that run one exchange directly.
    ///
    /// # Errors
    ///
    /// An `InvalidInput` error when the deadline exceeds the monotonic clock range.
    #[cfg(any(test, feature = "test-support"))]
    pub fn after(now: Instant, timeout: Duration) -> io::Result<Self> {
        Self::start(now, timeout)
    }

    /// The instant the exchange must end by.
    #[must_use]
    pub fn expires_at(self) -> Instant {
        self.expires_at
    }

    /// The time left at `now`.
    ///
    /// # Errors
    ///
    /// A `TimedOut` error once no time is left.
    pub fn remaining(self, now: Instant) -> io::Result<Duration> {
        match self.expires_at.checked_duration_since(now) {
            Some(remaining) if !remaining.is_zero() => Ok(remaining),
            Some(_) | None => Err(deadline_elapsed()),
        }
    }
}

fn deadline_elapsed() -> io::Error {
    io::Error::new(
        io::ErrorKind::TimedOut,
        "local Client request total deadline elapsed",
    )
}

/// The bytes that answered one exchange, as its reader reads them.
pub struct Response<'a> {
    reader: &'a mut dyn Read,
}

impl<'a> Response<'a> {
    /// The answer that `reader` yields.
    pub fn new(reader: &'a mut dyn Read) -> Self {
        Self { reader }
    }
}

impl Read for Response<'_> {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        self.reader.read(buffer)
    }
}

impl<X: Exchange> Exchanges<X> {
    /// The deadline of one exchange: the caller's, bounded by the request timeout and the ceiling.
    pub(crate) fn submission_deadline_before(
        &self,
        deadline: Instant,
    ) -> io::Result<SubmissionDeadline> {
        let mut bounded =
            SubmissionDeadline::start(self.connection.now(), self.connection.request_timeout())?;
        bounded.expires_at = bounded.expires_at.min(deadline);
        if let Some(startup) = self.connection.submission_ceiling() {
            bounded.expires_at = bounded.expires_at.min(startup);
        }
        Ok(bounded)
    }

    /// The deadline of one exchange whose caller names none: the request timeout, bounded by the
    /// ceiling.
    pub(crate) fn default_submission_deadline(&self) -> io::Result<SubmissionDeadline> {
        let mut deadline =
            SubmissionDeadline::start(self.connection.now(), self.connection.request_timeout())?;
        if let Some(startup) = self.connection.submission_ceiling() {
            deadline.expires_at = deadline.expires_at.min(startup);
        }
        Ok(deadline)
    }

    /// Forgets the connection after a request whose outcome is unknown, unless the Server closed
    /// only that request as run with an unknown outcome: then the lane keeps serving and the doubt
    /// stays with the request. Every other failure after handoff, and every answer that breaks the
    /// contract, forgets the connection.
    pub(crate) fn forget_connection_after_unknown(&mut self, write_error: Option<&io::Error>) {
        if !write_error.is_some_and(|error| self.connection.keeps_connection_after(error)) {
            self.connection.retire();
        }
    }

    pub(crate) fn keep_connection_after_attempt<ResultType, ReadError>(
        &self,
        attempt: &ExchangeAttempt<ResultType, ReadError>,
    ) -> bool {
        matches!(attempt, ExchangeAttempt::WriteFailed(error) if self.connection.keeps_connection_after(error))
    }
}
