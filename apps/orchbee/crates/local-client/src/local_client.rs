//! Owns the admitted Client connection that the shared typed exchanges run over: its transport and
//! lanes, the monotonic clock, chunked I/O under each exchange's absolute deadline, and the caller's
//! cancellation wake. It does not activate a Session, authorize Server effects, or treat local
//! cancellation as retraction of a delivered operation.

pub(crate) mod cancellation;

#[cfg(any(target_os = "linux", target_os = "macos", windows))]
use std::path::PathBuf;
use std::{
    fmt,
    io::{self, Read, Write},
    path::Path,
    sync::Arc,
    time::{Duration, Instant},
};

use orchbee_local_ipc::{AsLocalIo, LocalIo as BorrowedFd, PollFd, PollFlags, PollTimeout, poll};
#[cfg(unix)]
use std::os::fd::AsFd;

use orchbee_connection_handshake::Offer;
use orchbee_local_client_protocol::{ClientConnection, ConnectClientError};

pub use orchbee_client_exchange::terminal::{OutcomeUnknownReason, ResultKind, SubmissionError};
use orchbee_client_exchange::{Exchange, ExchangeAttempt, Exchanges, Response, SubmissionDeadline};

const REQUEST_TOTAL_TIMEOUT: Duration = Duration::from_secs(50);

pub struct LocalClientShutdown(ShutdownTarget);
enum ShutdownTarget {
    Direct(orchbee_local_ipc::LocalStream),
    /// One surface's lane plus its claim on the carrier it may share with another surface.
    Carrier {
        owner: multiplex::Owner,
        lane: Arc<multiplex::Lane>,
        stream: orchbee_local_ipc::LocalStream,
    },
    Lane(Arc<multiplex::Lane>, orchbee_local_ipc::LocalStream),
}
impl LocalClientShutdown {
    pub fn close(&self) -> io::Result<()> {
        match &self.0 {
            ShutdownTarget::Direct(stream) => stream.shutdown(std::net::Shutdown::Both),
            ShutdownTarget::Carrier {
                owner,
                lane,
                stream,
            } => {
                lane.close();
                let woken = stream.shutdown(std::net::Shutdown::Both);
                owner.release().and(woken)
            }
            ShutdownTarget::Lane(lane, stream) => {
                lane.close();
                stream.shutdown(std::net::Shutdown::Both)
            }
        }
    }
}

pub(crate) mod multiplex;
pub(crate) mod subscription;
#[derive(Debug)]
enum ClientTransport {
    Direct(ClientConnection),
    Lane(ClientLane),
}
#[derive(Debug)]
struct ClientLane {
    connection: Arc<multiplex::Connection>,
    cancel: orchbee_local_ipc::LocalStream,
    shutdown: orchbee_local_ipc::LocalStream,
    owner: Arc<multiplex::Lane>,
    reply_generation: Option<std::num::NonZeroU64>,
}
impl ClientLane {
    fn new(connection: Arc<multiplex::Connection>) -> io::Result<Self> {
        let (cancel, shutdown) = orchbee_local_ipc::LocalStream::pair()?;
        Ok(Self {
            owner: connection.lane()?,
            reply_generation: None,
            connection,
            cancel,
            shutdown,
        })
    }
}
impl ClientTransport {
    fn generation(&self) -> std::num::NonZeroU64 {
        match self {
            Self::Direct(connection) => connection.generation(),
            Self::Lane(lane) => lane.connection.generation(),
        }
    }
    fn serves(&self, capability: &str) -> bool {
        match self {
            Self::Direct(connection) => connection.capabilities().contains(capability),
            Self::Lane(lane) => lane.connection.serves(capability),
        }
    }
    fn capabilities(&self) -> orchbee_connection_handshake::CapabilitySet {
        match self {
            Self::Direct(connection) => connection.capabilities().clone(),
            Self::Lane(lane) => lane.connection.capabilities(),
        }
    }
    fn server_version(&self) -> orchbee_connection_handshake::ProductVersion {
        match self {
            Self::Direct(connection) => connection.server_version().clone(),
            Self::Lane(lane) => lane.connection.server_version(),
        }
    }
    fn reply_generation(&self) -> Option<std::num::NonZeroU64> {
        match self {
            Self::Direct(connection) => Some(connection.generation()),
            Self::Lane(lane) => lane.reply_generation,
        }
    }
    fn as_local_io(&self) -> BorrowedFd<'_> {
        match self {
            Self::Direct(connection) => connection.as_local_io(),
            Self::Lane(_) => unreachable!("lane I/O is owned by the connection actor"),
        }
    }
}
impl Read for ClientTransport {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        match self {
            Self::Direct(connection) => connection.read(buffer),
            Self::Lane(_) => Err(io::ErrorKind::Unsupported.into()),
        }
    }
}
impl Write for ClientTransport {
    fn write(&mut self, buffer: &[u8]) -> io::Result<usize> {
        match self {
            Self::Direct(connection) => connection.write(buffer),
            Self::Lane(_) => Err(io::ErrorKind::Unsupported.into()),
        }
    }
    fn flush(&mut self) -> io::Result<()> {
        match self {
            Self::Direct(connection) => connection.flush(),
            Self::Lane(_) => Ok(()),
        }
    }
}

#[derive(Debug)]
pub struct LocalClient {
    #[cfg(any(target_os = "linux", target_os = "macos", windows))]
    origin: LocalClientOrigin,
    connection: Option<ClientTransport>,
    request_timeout: Duration,
    submission_deadline: Option<Instant>,
    clock: LocalOperationClock,
    io_chunk_limits: IoChunkLimits,
}

#[cfg(any(target_os = "linux", target_os = "macos", windows))]
#[derive(Clone, Debug)]
pub struct LocalClientOrigin {
    endpoint: PathBuf,
    // Shared, so origins stay small inside the enums that carry them.
    offer: Arc<Offer>,
    local: bool,
    multiplex: Option<Arc<multiplex::Connection>>,
}

#[cfg(any(target_os = "linux", target_os = "macos", windows))]
impl LocalClientOrigin {
    /// A promoted carrier bounds silence by one shared application-progress probe.
    pub fn is_current(&self, now: Instant) -> bool {
        self.multiplex
            .as_ref()
            .is_none_or(|connection| connection.is_current(now))
    }
    /// Collector identity includes the carrier, so replacing an origin retires old read jobs.
    pub fn shares_connection(&self, other: &Self) -> bool {
        match (&self.multiplex, &other.multiplex) {
            (Some(left), Some(right)) => Arc::ptr_eq(left, right),
            (None, None) => self.endpoint == other.endpoint && self.offer == other.offer,
            _ => false,
        }
    }
    /// Locality belongs to the logical origin; OS transport ownership is separate.
    pub fn is_local(&self) -> bool {
        self.local
    }
    /// The capabilities the Session's handshake answer listed on the promoted connection's
    /// current carrier; a reconnect replaces them. `None` for an origin without a promoted
    /// connection, whose next connection negotiates afresh.
    pub fn session_capabilities(&self) -> Option<orchbee_connection_handshake::CapabilitySet> {
        self.multiplex
            .as_ref()
            .map(|connection| connection.capabilities())
    }
    /// The `client-server` generation the Session's handshake answer chose on the promoted
    /// connection's current carrier; a reconnect replaces it. `None` without a promoted connection.
    pub fn session_generation(&self) -> Option<orchbee_connection_handshake::Generation> {
        self.multiplex
            .as_ref()
            .map(|connection| connection.negotiated_generation())
    }
    /// The product version the Session's handshake answer named on the promoted connection's
    /// current carrier; a reconnect replaces it. `None` without a promoted connection.
    pub fn session_version(&self) -> Option<orchbee_connection_handshake::ProductVersion> {
        self.multiplex
            .as_ref()
            .map(|connection| connection.server_version())
    }

    pub fn lane_before(
        &self,
        deadline: Instant,
        clock: LocalOperationClock,
    ) -> Result<LocalClient, LocalClientConnectError> {
        self.lane_before_cancellable(deadline, clock, None)
    }

    /// Creates a cancellable logical lane on a promoted TUI connection. Direct CLI origins
    /// retain their bounded admission adapter; TUI reconnect belongs exclusively to the actor.
    pub fn lane_before_cancellable(
        &self,
        deadline: Instant,
        clock: LocalOperationClock,
        wake: Option<BorrowedFd<'_>>,
    ) -> Result<LocalClient, LocalClientConnectError> {
        if let Some(connection) = &self.multiplex {
            if clock.now() >= deadline {
                return Err(LocalClientConnectError::RequestIoConfiguration(
                    io::ErrorKind::TimedOut.into(),
                ));
            }
            return Ok(LocalClient {
                origin: self.clone(),
                connection: Some(ClientTransport::Lane(
                    ClientLane::new(Arc::clone(connection))
                        .map_err(LocalClientConnectError::RequestIoConfiguration)?,
                )),
                request_timeout: REQUEST_TOTAL_TIMEOUT,
                submission_deadline: None,
                clock,
                io_chunk_limits: IoChunkLimits::UNBOUNDED,
            });
        }
        let mut client =
            LocalClient::connect_before_cancellable(&self.endpoint, &self.offer, deadline, wake)?;
        client.origin = self.clone();
        client.clock = clock;
        Ok(client)
    }
}

impl LocalClient {
    /// Transfers the bootstrap stream once. Every derived lane shares this connection owner.
    pub fn into_multiplexed(mut self) -> io::Result<Self> {
        if let Some(transport) = self.connection.take() {
            let ClientTransport::Direct(connection) = transport else {
                self.connection = Some(transport);
                return Ok(self);
            };
            let connection = multiplex::Connection::start(connection, self.origin.clone())?;
            self.origin.multiplex = Some(Arc::clone(&connection));
            self.connection = Some(ClientTransport::Lane(ClientLane::new(connection)?));
        }
        Ok(self)
    }
    /// Releases the admitted bootstrap stream in blocking mode for a byte relay. A connection
    /// already upgraded to a multiplexed carrier has no single stream to release.
    pub fn into_admitted_stream(mut self) -> io::Result<orchbee_local_ipc::LocalStream> {
        let Some(ClientTransport::Direct(connection)) = self.connection.take() else {
            return Err(io::ErrorKind::Unsupported.into());
        };
        connection.set_nonblocking(false)?;
        Ok(connection.into_stream())
    }
    #[cfg(any(target_os = "linux", target_os = "macos", windows))]
    /// Runs the handshake with `offer`, then the Client phase, before `deadline`.
    pub fn connect_before(
        endpoint: &Path,
        offer: &Offer,
        deadline: Instant,
    ) -> Result<Self, LocalClientConnectError> {
        Self::connect_before_cancellable(endpoint, offer, deadline, None)
    }

    /// `connect_before` with the signal owner's borrowed wake descriptor
    /// joined into the admission wait set: the protocol only polls it and
    /// reports provisional wake observations; the caller performs the sole
    /// arbitration read after the session is dropped.
    #[cfg(any(target_os = "linux", target_os = "macos", windows))]
    pub fn connect_before_cancellable(
        endpoint: &Path,
        offer: &Offer,
        deadline: Instant,
        wake: Option<BorrowedFd<'_>>,
    ) -> Result<Self, LocalClientConnectError> {
        let connection =
            ClientConnection::connect_before_cancellable(endpoint, offer, deadline, wake)
                .map_err(LocalClientConnectError::Admission)?;
        Self::from_connection(
            connection,
            #[cfg(any(target_os = "linux", target_os = "macos", windows))]
            LocalClientOrigin {
                endpoint: endpoint.to_path_buf(),
                offer: Arc::new(offer.clone()),
                local: true,
                multiplex: None,
            },
            REQUEST_TOTAL_TIMEOUT,
            Box::new(SystemMonotonicClock),
            IoChunkLimits::UNBOUNDED,
        )
    }

    fn from_connection(
        connection: ClientConnection,
        #[cfg(any(target_os = "linux", target_os = "macos", windows))] origin: LocalClientOrigin,
        request_timeout: Duration,
        clock: Box<dyn MonotonicClock>,
        io_chunk_limits: IoChunkLimits,
    ) -> Result<Self, LocalClientConnectError> {
        connection
            .set_nonblocking(true)
            .map_err(LocalClientConnectError::RequestIoConfiguration)?;
        Ok(Self {
            #[cfg(any(target_os = "linux", target_os = "macos", windows))]
            origin,
            connection: Some(ClientTransport::Direct(connection)),
            request_timeout,
            submission_deadline: None,
            clock: LocalOperationClock(Arc::from(clock)),
            io_chunk_limits,
        })
    }

    pub fn submission_deadline(&self) -> Option<Instant> {
        self.submission_deadline
    }

    #[cfg(any(target_os = "linux", target_os = "macos", windows))]
    pub fn origin(&self) -> LocalClientOrigin {
        self.origin.clone()
    }

    pub fn operation_clock(&self) -> LocalOperationClock {
        self.clock.clone()
    }

    pub fn set_submission_deadline(&mut self, deadline: Option<Instant>) {
        self.submission_deadline = deadline;
    }

    /// Claims this Client's carrier for one surface. Closing the handle closes this lane and
    /// releases the claim; the carrier stops only with its last claim, so a surface derived from
    /// this origin keeps the carrier when this surface retires.
    pub fn connection_shutdown_handle(&self) -> io::Result<LocalClientShutdown> {
        match &self.connection {
            Some(ClientTransport::Lane(lane)) => Ok(LocalClientShutdown(ShutdownTarget::Carrier {
                owner: lane.connection.own()?,
                lane: Arc::clone(&lane.owner),
                stream: lane.shutdown.try_clone()?,
            })),
            _ => self.shutdown_handle(),
        }
    }

    pub fn shutdown_handle(&self) -> io::Result<LocalClientShutdown> {
        let connection = self
            .connection
            .as_ref()
            .ok_or_else(|| io::Error::other("Client Connection unavailable"))?;
        let ClientTransport::Direct(connection) = connection else {
            let ClientTransport::Lane(connection) = connection else {
                unreachable!()
            };
            return Ok(LocalClientShutdown(ShutdownTarget::Lane(
                Arc::clone(&connection.owner),
                connection.shutdown.try_clone()?,
            )));
        };
        #[cfg(unix)]
        {
            Ok(LocalClientShutdown(ShutdownTarget::Direct(
                std::os::unix::net::UnixStream::from(connection.as_fd().try_clone_to_owned()?),
            )))
        }
        #[cfg(windows)]
        {
            Ok(LocalClientShutdown(ShutdownTarget::Direct(
                connection.shutdown_stream()?,
            )))
        }
    }

    #[must_use]
    pub fn generation(&self) -> Option<std::num::NonZeroU64> {
        self.connection.as_ref().map(ClientTransport::generation)
    }

    /// Whether the Session's handshake answer on the current connection listed `capability`. A
    /// request that needs a capability the Session did not list must be refused, never sent in a
    /// weaker form; without a connection the answer is no.
    #[must_use]
    pub fn server_serves(&self, capability: &str) -> bool {
        self.connection
            .as_ref()
            .is_some_and(|connection| connection.serves(capability))
    }

    /// Every capability the Session's handshake answer listed on the current connection, as
    /// `server start` reports them; empty without a connection.
    #[must_use]
    pub fn server_capabilities(&self) -> orchbee_connection_handshake::CapabilitySet {
        self.connection
            .as_ref()
            .map(ClientTransport::capabilities)
            .unwrap_or_default()
    }

    /// The product version the Session's handshake answer named on the current connection, as
    /// `server start` reports it; `None` without a connection.
    #[must_use]
    pub fn server_version(&self) -> Option<orchbee_connection_handshake::ProductVersion> {
        self.connection
            .as_ref()
            .map(ClientTransport::server_version)
    }

    /// The typed exchanges over this client, with `wake`, when the caller passes one, joined to
    /// every wait.
    fn exchanges<'w>(&mut self, wake: Option<BorrowedFd<'w>>) -> Exchanges<ClientExchange<'_, 'w>> {
        Exchanges::new(ClientExchange { client: self, wake })
    }
}

/// The client is the shared exchanges' connection, with no caller's wake: its operation clock and
/// request timeout bound each exchange, under the submission deadline while one is set.
impl Exchange for LocalClient {
    fn now(&self) -> Instant {
        self.clock.now()
    }

    fn request_timeout(&self) -> Duration {
        self.request_timeout
    }

    fn submission_ceiling(&self) -> Option<Instant> {
        self.submission_deadline
    }

    fn is_connected(&self) -> bool {
        self.connection.is_some()
    }

    fn reply_generation(&self) -> Option<std::num::NonZeroU64> {
        self.connection
            .as_ref()
            .and_then(ClientTransport::reply_generation)
    }

    fn exchange_once<ResultType, ReadError>(
        &mut self,
        deadline: SubmissionDeadline,
        frame: &[u8],
        read: impl FnOnce(&mut Response<'_>) -> Result<ResultType, ReadError>,
    ) -> ExchangeAttempt<ResultType, ReadError> {
        self.exchange_once_with(None, deadline, frame, read)
    }

    fn keeps_connection_after(&self, write_error: &io::Error) -> bool {
        multiplex::outcome_unknown(write_error)
    }

    fn retire(&mut self) {
        self.connection = None;
    }
}

impl LocalClient {
    /// Runs one exchange whose waits also poll `wake`, when there is one.
    fn exchange_once_with<ResultType, ReadError>(
        &mut self,
        wake: Option<BorrowedFd<'_>>,
        deadline: SubmissionDeadline,
        frame: &[u8],
        read: impl FnOnce(&mut Response<'_>) -> Result<ResultType, ReadError>,
    ) -> ExchangeAttempt<ResultType, ReadError> {
        let Some(connection) = self.connection.as_mut() else {
            return ExchangeAttempt::NotSubmitted(io::ErrorKind::NotConnected.into());
        };
        exchange_once(
            connection,
            &self.clock,
            deadline,
            self.io_chunk_limits,
            wake,
            frame,
            read,
        )
    }
}

/// The client as the shared exchanges' connection for one caller. Its waits also poll the signal
/// owner's borrowed wake descriptor, when there is one, and report a provisional wake marker inside
/// the returned `io::Error`; the owner performs the sole arbitration read.
struct ClientExchange<'c, 'w> {
    client: &'c mut LocalClient,
    wake: Option<BorrowedFd<'w>>,
}

impl Exchange for ClientExchange<'_, '_> {
    fn now(&self) -> Instant {
        self.client.now()
    }

    fn request_timeout(&self) -> Duration {
        self.client.request_timeout()
    }

    fn submission_ceiling(&self) -> Option<Instant> {
        self.client.submission_ceiling()
    }

    fn is_connected(&self) -> bool {
        self.client.is_connected()
    }

    fn reply_generation(&self) -> Option<std::num::NonZeroU64> {
        self.client.reply_generation()
    }

    fn exchange_once<ResultType, ReadError>(
        &mut self,
        deadline: SubmissionDeadline,
        frame: &[u8],
        read: impl FnOnce(&mut Response<'_>) -> Result<ResultType, ReadError>,
    ) -> ExchangeAttempt<ResultType, ReadError> {
        self.client
            .exchange_once_with(self.wake, deadline, frame, read)
    }

    fn keeps_connection_after(&self, write_error: &io::Error) -> bool {
        self.client.keeps_connection_after(write_error)
    }

    fn retire(&mut self) {
        self.client.retire();
    }
}

#[derive(Debug)]
pub enum LocalClientConnectError {
    Admission(ConnectClientError),
    RequestIoConfiguration(io::Error),
}

impl fmt::Display for LocalClientConnectError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Admission(error) => write!(formatter, "local Client admission failed: {error}"),
            Self::RequestIoConfiguration(error) => {
                write!(formatter, "local Client request I/O setup failed: {error}")
            }
        }
    }
}

impl std::error::Error for LocalClientConnectError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Admission(error) => Some(error),
            Self::RequestIoConfiguration(error) => Some(error),
        }
    }
}

trait MonotonicClock: fmt::Debug + Send + Sync {
    fn now(&self) -> Instant;

    #[cfg(any(test, feature = "test-support"))]
    fn before_request_write(&self) {}

    /// The request is written and its deadline still holds, so the exchange now reads its
    /// response.
    #[cfg(any(test, feature = "test-support"))]
    fn after_request_write(&self) {}
}

#[derive(Clone, Debug)]
pub struct LocalOperationClock(Arc<dyn MonotonicClock>);

impl LocalOperationClock {
    #[must_use]
    pub fn now(&self) -> Instant {
        self.0.now()
    }
}

impl MonotonicClock for LocalOperationClock {
    fn now(&self) -> Instant {
        self.0.now()
    }

    #[cfg(any(test, feature = "test-support"))]
    fn before_request_write(&self) {
        self.0.before_request_write();
    }

    #[cfg(any(test, feature = "test-support"))]
    fn after_request_write(&self) {
        self.0.after_request_write();
    }
}

#[derive(Debug)]
struct SystemMonotonicClock;

impl MonotonicClock for SystemMonotonicClock {
    fn now(&self) -> Instant {
        Instant::now()
    }
}

#[derive(Clone, Copy, Debug)]
struct IoChunkLimits {
    maximum_read: usize,
    maximum_write: usize,
}

impl IoChunkLimits {
    const UNBOUNDED: Self = Self {
        maximum_read: usize::MAX,
        maximum_write: usize::MAX,
    };

    #[cfg(test)]
    const fn new(maximum_read: usize, maximum_write: usize) -> Self {
        Self {
            maximum_read,
            maximum_write,
        }
    }
}

fn exchange_once<ResultType, ReadError>(
    connection: &mut ClientTransport,
    clock: &dyn MonotonicClock,
    deadline: SubmissionDeadline,
    io_chunk_limits: IoChunkLimits,
    wake: Option<BorrowedFd<'_>>,
    frame: &[u8],
    read_result: impl FnOnce(&mut Response<'_>) -> Result<ResultType, ReadError>,
) -> ExchangeAttempt<ResultType, ReadError> {
    let buffered = if let ClientTransport::Lane(lane) = connection {
        // The queued-to-handoff CAS owns definite refusal versus possible delivery. Cancellation
        // never replays a request, and only the connection actor can write the physical stream.
        match lane.connection.exchange(
            lane.owner.id(),
            frame,
            deadline.expires_at(),
            clock,
            wake,
            Some(lane.cancel.as_local_io()),
        ) {
            Ok((bytes, generation)) => {
                lane.reply_generation = Some(generation);
                Some(io::Cursor::new(bytes))
            }
            Err((false, error)) => return ExchangeAttempt::NotSubmitted(error),
            Err((true, error)) => return ExchangeAttempt::WriteFailed(error),
        }
    } else {
        None
    };
    let mut io = DeadlineIo {
        connection,
        clock,
        deadline,
        io_chunk_limits,
        wake,
        write_began: false,
        buffered,
    };

    #[cfg(any(test, feature = "test-support"))]
    clock.before_request_write();
    if io.buffered.is_none()
        && let Err(error) = io.write_all(frame)
    {
        return if io.write_began {
            ExchangeAttempt::WriteFailed(error)
        } else {
            ExchangeAttempt::NotSubmitted(error)
        };
    }
    if let Err(error) = deadline.remaining(clock.now()) {
        return ExchangeAttempt::WriteFailed(error);
    }
    #[cfg(any(test, feature = "test-support"))]
    clock.after_request_write();

    match read_result(&mut Response::new(&mut io)) {
        Ok(result) => match deadline.remaining(clock.now()) {
            Ok(_remaining) => ExchangeAttempt::Result(result),
            Err(error) => ExchangeAttempt::ReadDeadline(error),
        },
        Err(error) => ExchangeAttempt::ReadFailed(error),
    }
}

struct DeadlineIo<'a> {
    connection: &'a mut ClientTransport,
    buffered: Option<io::Cursor<Vec<u8>>>,
    clock: &'a dyn MonotonicClock,
    deadline: SubmissionDeadline,
    io_chunk_limits: IoChunkLimits,
    /// The signal owner's borrowed wake descriptor — only ever polled, never
    /// owned, read, drained, or closed here.
    wake: Option<BorrowedFd<'a>>,
    write_began: bool,
}

/// Provisional wake observation private to the Client exchange path: the
/// borrowed descriptor reported readable data. The armed signal owner still
/// performs the sole arbitration read — this marker is never a verdict.
#[derive(Debug)]
struct ExchangeWakeReady;

impl fmt::Display for ExchangeWakeReady {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("the borrowed wake descriptor is readable")
    }
}

impl std::error::Error for ExchangeWakeReady {}

/// The borrowed wake descriptor reported a fault flag with no readable data
/// left — the owner's arbitration read could never observe a capture, so
/// the observation is a source fault, not readiness.
#[derive(Debug)]
struct ExchangeWakeFault(PollFlags);

impl fmt::Display for ExchangeWakeFault {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            formatter,
            "the borrowed wake descriptor faulted: {:?}",
            self.0
        )
    }
}

impl std::error::Error for ExchangeWakeFault {}

/// Whether an exchange I/O error carries the private wake-ready marker —
/// the armed owner's discriminator for "descriptor readable, no signal
/// read yet" once the span ends clear.
pub fn exchange_wake_ready(error: &io::Error) -> bool {
    error
        .get_ref()
        .is_some_and(|inner| inner.is::<ExchangeWakeReady>())
}

/// Whether an exchange I/O error carries the private wake-fault marker.
pub fn exchange_wake_fault(error: &io::Error) -> bool {
    error
        .get_ref()
        .is_some_and(|inner| inner.is::<ExchangeWakeFault>())
}

/// Test-only marker constructors: the query classifiers are provable only
/// against the real private marker payloads.
#[cfg(any(test, feature = "test-support"))]
pub fn wake_ready_io() -> io::Error {
    io::Error::other(ExchangeWakeReady)
}

#[cfg(any(test, feature = "test-support"))]
pub fn wake_fault_io() -> io::Error {
    io::Error::other(ExchangeWakeFault(PollFlags::POLLHUP))
}

impl DeadlineIo<'_> {
    fn wait_until_ready(&self, interest: PollFlags) -> io::Result<()> {
        loop {
            let remaining = self.deadline.remaining(self.clock.now())?;
            let timeout = poll_timeout(remaining);
            let Some(wake) = self.wake else {
                let mut descriptors = [PollFd::new(self.connection.as_local_io(), interest)];
                match poll(&mut descriptors, timeout) {
                    Ok(0) => {}
                    Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
                    Ok(_ready) => {
                        self.deadline.remaining(self.clock.now())?;
                        return Ok(());
                    }
                    Err(error) => return Err(error),
                }
                continue;
            };
            // The borrowed wake descriptor joins the same deadline-bounded
            // wait set; its readiness is decided before simultaneous socket
            // readiness so the owner observes it first.
            let mut descriptors = [
                PollFd::new(self.connection.as_local_io(), interest),
                PollFd::new(wake, PollFlags::POLLIN),
            ];
            match poll(&mut descriptors, timeout) {
                Ok(0) => {}
                Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
                Ok(_ready) => {
                    let observed = descriptors[1].revents().unwrap_or(PollFlags::empty());
                    // Readable data still wins over simultaneous fault flags:
                    // the owner's arbitration read can still consume it.
                    if cancellation::wake_has_data(wake, observed) {
                        return Err(io::Error::other(ExchangeWakeReady));
                    }
                    if observed
                        .intersects(PollFlags::POLLERR | PollFlags::POLLHUP | PollFlags::POLLNVAL)
                    {
                        return Err(io::Error::other(ExchangeWakeFault(observed)));
                    }
                    if descriptors[0]
                        .revents()
                        .unwrap_or(PollFlags::empty())
                        .is_empty()
                    {
                        continue;
                    }
                    self.deadline.remaining(self.clock.now())?;
                    return Ok(());
                }
                Err(error) => return Err(error),
            }
        }
    }
}

fn poll_timeout(remaining: Duration) -> PollTimeout {
    let rounded_milliseconds = remaining.as_millis().saturating_add(u128::from(
        !remaining.subsec_nanos().is_multiple_of(1_000_000),
    ));
    PollTimeout::try_from(rounded_milliseconds).unwrap_or(PollTimeout::MAX)
}

impl Read for DeadlineIo<'_> {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        if let Some(buffered) = &mut self.buffered {
            return buffered.read(buffer);
        }
        if buffer.is_empty() {
            return Ok(0);
        }
        self.wait_until_ready(PollFlags::POLLIN)?;
        let chunk_length = buffer.len().min(self.io_chunk_limits.maximum_read);
        self.connection.read(&mut buffer[..chunk_length])
    }
}

impl Write for DeadlineIo<'_> {
    fn write(&mut self, buffer: &[u8]) -> io::Result<usize> {
        if buffer.is_empty() {
            return Ok(0);
        }
        self.wait_until_ready(PollFlags::POLLOUT)?;
        let chunk_length = buffer.len().min(self.io_chunk_limits.maximum_write);
        self.write_began = true;
        self.connection.write(&buffer[..chunk_length])
    }

    fn flush(&mut self) -> io::Result<()> {
        self.wait_until_ready(PollFlags::POLLOUT)?;
        self.connection.flush()
    }
}

pub(crate) mod agent_integration_job;
mod typed_exchanges;

#[cfg(any(test, feature = "test-support"))]
pub mod test_support;
#[cfg(test)]
pub(crate) mod tests;
