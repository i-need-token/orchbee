//! Same-user Client connection admission and control exchanges, each opened by one `OBHS` offer or
//! control request. Each attempt owns its candidate stream until failure or transfer; callers
//! retain the offer, deadline, endpoint, cancellation arbitration and service-lifecycle policy.

use orchbee_connection_handshake::{
    CANDIDATE_DEADLINE, CapabilitySet, Generation, Offer, ProductVersion, Rejection,
};
use orchbee_local_ipc::LocalStream as UnixStream;
#[cfg(windows)]
use orchbee_local_ipc::{AsLocalIo, LocalIo};
#[cfg(unix)]
use std::os::fd::{AsFd, BorrowedFd};
use std::{
    fmt,
    io::{self, Read, Write},
    path::Path,
};

#[cfg(unix)]
use orchbee_local_peer_credentials::require_same_effective_user;

use crate::{ProtocolError, ReadMessageError, RejectionReason, WriteMessageError};

mod handshake;

/// Asks the same-user Server for its processes with one `query` control request. The connection
/// never enters the Client phase and closes before returning.
#[cfg(any(target_os = "linux", target_os = "macos", windows))]
pub fn exchange_query_before(
    endpoint: &Path,
    environment: orchbee_connection_handshake::EnvironmentName,
    deadline: std::time::Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<orchbee_connection_handshake::QueryResult, ConnectClientError> {
    #[cfg(windows)]
    return windows_admission::query(endpoint, environment, deadline, wake);
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    return admission_deadline::query_before_cancellable(endpoint, environment, deadline, wake);
}

/// Retains whether a complete stop control record, or an `exit` request, was submitted before
/// exchange failure.
#[cfg(any(target_os = "linux", target_os = "macos", windows))]
#[derive(Debug)]
pub struct SessionStopExchangeError {
    pub failure: ConnectClientError,
    pub submitted: bool,
}

/// One same-user stop/status control exchange after a handshake answer, with no activation or
/// mutation retry.
#[cfg(any(target_os = "linux", target_os = "macos", windows))]
pub fn exchange_session_stop_before(
    endpoint: &Path,
    offer: &Offer,
    request: crate::SessionStopRequest,
    deadline: std::time::Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<crate::SessionStopResult, SessionStopExchangeError> {
    #[cfg(windows)]
    return windows_admission::session_stop(endpoint, offer, request, deadline, wake);
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    return admission_deadline::session_stop_before_cancellable(
        endpoint, offer, request, deadline, wake,
    );
}

/// The same stop/status exchange over `transport`, a byte stream the caller already joined to a
/// Session's Client endpoint and bounds itself: the `offer`, then, once answered, `request` and its
/// result. `admitted` runs between the answer and the request's write, so a caller can set the
/// bounds that apply once the request may be sent.
#[cfg(any(target_os = "linux", target_os = "macos", windows))]
fn exchange_session_stop_over<T: Read + Write>(
    transport: &mut T,
    offer: &Offer,
    request: crate::SessionStopRequest,
    admitted: impl FnOnce(&mut T),
) -> Result<crate::SessionStopResult, SessionStopExchangeError> {
    let mut submitted = false;
    let exchange = (|| {
        handshake::offer(transport, offer)?;
        admitted(transport);
        let id = request.id;
        crate::write_message(
            transport,
            &crate::LocalClientMessage::SessionStopRequest(request),
        )?;
        submitted = true;
        match crate::read_message(transport)? {
            crate::LocalClientMessage::SessionStopResult(result) if result.id == id => Ok(result),
            crate::LocalClientMessage::Rejected { reason } => {
                Err(ConnectClientError::Rejected(reason))
            }
            crate::LocalClientMessage::ClientHello
            | crate::LocalClientMessage::ClientAccepted { .. }
            | crate::LocalClientMessage::SessionStopRequest(..)
            | crate::LocalClientMessage::SessionStopResult(..) => {
                Err(ConnectClientError::UnexpectedResponse)
            }
        }
    })();
    exchange.map_err(|failure| SessionStopExchangeError { failure, submitted })
}

/// What a Server answered an `exit` request.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ExitReply {
    /// The Server settled its work, ended its Worker and ends next; Windows terminals keep running,
    /// while a Linux or macOS Server ends its terminals first, since no later Server adopts them.
    Ending,
    /// The Server serves no `exit`.
    Unsupported,
}

/// Asks the same-user Server to end itself and its Worker with one `exit` control request, which
/// never ends a Windows terminal. The connection never enters the Client phase; the reply arrives
/// after the Server settles, inside `deadline`.
#[cfg(any(target_os = "linux", target_os = "macos", windows))]
pub fn exchange_exit_before(
    endpoint: &Path,
    environment: orchbee_connection_handshake::EnvironmentName,
    deadline: std::time::Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<ExitReply, SessionStopExchangeError> {
    #[cfg(windows)]
    return windows_admission::exit(endpoint, environment, deadline, wake);
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    return admission_deadline::exit_before_cancellable(endpoint, environment, deadline, wake);
}

/// One `handover` request: its step, its ticket and its extensions.
type HandoverRequest = (
    orchbee_connection_handshake::HandoverStep,
    orchbee_connection_handshake::HandoverTicket,
    orchbee_connection_handshake::Extensions,
);

/// What a Server answered one `handover` step.
#[derive(Clone, Debug, PartialEq)]
pub enum HandoverReply {
    /// The step's `handover-result`.
    Result(orchbee_connection_handshake::HandoverOutcome),
    /// The Server serves no `handover`.
    Unsupported,
}

/// Sends one step of a Server restart that keeps terminals, for the successor `ticket` names, with
/// one `handover` control request. The connection never enters the Client phase; the reply arrives
/// once the Server has done the step, inside `deadline`: a `prepare` is answered after the Server
/// released the Session store and its Worker.
pub fn exchange_handover_before(
    endpoint: &Path,
    environment: orchbee_connection_handshake::EnvironmentName,
    step: orchbee_connection_handshake::HandoverStep,
    ticket: orchbee_connection_handshake::HandoverTicket,
    deadline: std::time::Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<HandoverReply, SessionStopExchangeError> {
    let request = (
        step,
        ticket,
        orchbee_connection_handshake::Extensions::new(),
    );
    #[cfg(windows)]
    return windows_admission::handover(endpoint, environment, request, deadline, wake);
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    return admission_deadline::handover_before_cancellable(
        endpoint,
        environment,
        request,
        deadline,
        wake,
    );
}

/// Asks the Server to run the Session's restart that keeps terminals as its helper, with the
/// Client at the absolute path `client`, under the request identity `ticket`, with one `handover`
/// control request whose step is `restart`. The Server answers `started` once the helper runs, or
/// once it found one running that now runs this request too; a Server that cannot start `client`
/// answers `refused` with `unavailable`, and an older one `unknown-step`.
pub fn exchange_restart_relay_before(
    endpoint: &Path,
    environment: orchbee_connection_handshake::EnvironmentName,
    ticket: orchbee_connection_handshake::HandoverTicket,
    client: &str,
    deadline: std::time::Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<HandoverReply, SessionStopExchangeError> {
    let mut extensions = orchbee_connection_handshake::Extensions::new();
    // The name is a valid capability name, and a string member fits any extensions map.
    if let Ok(name) = orchbee_connection_handshake::CapabilityName::new(
        orchbee_connection_handshake::RESTART_CLIENT,
    ) {
        let _ = extensions.insert(name, client.into());
    }
    let request = (
        orchbee_connection_handshake::HandoverStep::Restart,
        ticket,
        extensions,
    );
    #[cfg(windows)]
    return windows_admission::handover(endpoint, environment, request, deadline, wake);
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    return admission_deadline::handover_before_cancellable(
        endpoint,
        environment,
        request,
        deadline,
        wake,
    );
}

/// Byte capacity of a filesystem-path Unix socket address on this platform's
/// socket ABI: `sockaddr_un.sun_path` minus the trailing NUL a pathname
/// address requires. Derived from the ABI struct, not assumed portable —
/// Linux yields 107 while BSD/Darwin layouts yield 103.
#[cfg(unix)]
pub const UNIX_SOCKET_PATH_CAPACITY: usize = std::mem::size_of::<nix::libc::sockaddr_un>()
    - std::mem::offset_of!(nix::libc::sockaddr_un, sun_path)
    - 1;

/// Whether `path` fits inside one `sockaddr_un` filesystem address on this
/// platform — the same `UnixAddr` construction admission performs before it
/// ever connects, so inspection and startup share one production judgment.
#[cfg(unix)]
pub fn unix_socket_path_fits(path: &Path) -> bool {
    nix::sys::socket::UnixAddr::new(path).is_ok()
}

#[cfg(target_os = "linux")]
const _: () = assert!(UNIX_SOCKET_PATH_CAPACITY == 107);

#[cfg(any(target_os = "linux", target_os = "macos"))]
mod admission_deadline;

#[derive(Debug)]
pub struct ClientConnection {
    generation: std::num::NonZeroU64,
    /// The `client-server` generation the Server's answer chose for this connection.
    negotiated: Generation,
    /// The capabilities the Server's answer listed for this connection.
    capabilities: CapabilitySet,
    /// The product version the Server's answer named.
    server_version: ProductVersion,
    stream: UnixStream,
}

impl ClientConnection {
    /// Admits one Unix connection within the caller's existing monotonic deadline: the offer, its
    /// answer, then the Client phase. This neither selects a timeout nor activates, retries, or
    /// supervises a Session.
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    pub fn connect_before(
        endpoint: &Path,
        offer: &Offer,
        deadline: std::time::Instant,
    ) -> Result<Self, ConnectClientError> {
        Self::connect_before_cancellable(endpoint, offer, deadline, None)
    }

    /// The same admission plus one optional borrowed wake descriptor observed
    /// during connect and handshake waits. The descriptor is a wake-up
    /// capability only: it is never owned, duplicated, read, drained, or
    /// closed here, no signal mask or disposition is touched, and what made it
    /// readable is never interpreted. `None` is exactly `connect_before`.
    /// `POLLIN` is a wake candidate; `POLLERR`/`POLLHUP`/`POLLNVAL` report a
    /// broken wake channel. Both surface as `CancellationReady` or
    /// `CancellationSourceFault` — provisional facts, not a cancellation
    /// verdict; the caller's own signal owner performs the sole arbitration
    /// read and decides the outcome.
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    pub fn connect_before_cancellable(
        endpoint: &Path,
        offer: &Offer,
        deadline: std::time::Instant,
        wake: Option<BorrowedFd<'_>>,
    ) -> Result<Self, ConnectClientError> {
        admission_deadline::connect_before_cancellable(endpoint, offer, deadline, wake)
    }

    #[cfg(unix)]
    pub fn connect(endpoint: &Path, offer: &Offer) -> Result<Self, ConnectClientError> {
        let mut stream = UnixStream::connect(endpoint)?;
        require_same_effective_user(&stream)?;
        stream.set_read_timeout(Some(CANDIDATE_DEADLINE))?;
        stream.set_write_timeout(Some(CANDIDATE_DEADLINE))?;
        let (negotiated, capabilities, server_version) = handshake::offer(&mut stream, offer)?;
        let generation = handshake::enter_client_phase(&mut stream)?;
        stream.set_read_timeout(None)?;
        stream.set_write_timeout(None)?;
        Ok(Self {
            generation,
            negotiated,
            capabilities,
            server_version,
            stream,
        })
    }

    #[must_use]
    pub const fn generation(&self) -> std::num::NonZeroU64 {
        self.generation
    }

    /// The `client-server` generation the Server's answer chose: the highest both sides support.
    #[must_use]
    pub const fn negotiated_generation(&self) -> Generation {
        self.negotiated
    }

    /// The capabilities both this Client and the Server listed in the handshake. A request that
    /// needs one the Server did not list is refused locally, never sent in a weaker form.
    #[must_use]
    pub const fn capabilities(&self) -> &CapabilitySet {
        &self.capabilities
    }

    /// The product version the Server named in its handshake answer.
    #[must_use]
    pub const fn server_version(&self) -> &ProductVersion {
        &self.server_version
    }

    /// Releases the admitted stream for a caller that relays its bytes unchanged.
    #[must_use]
    pub fn into_stream(self) -> UnixStream {
        self.stream
    }

    pub fn set_nonblocking(&self, nonblocking: bool) -> io::Result<()> {
        self.stream.set_nonblocking(nonblocking)
    }

    pub fn wait_for_server_loss(&mut self) -> io::Result<()> {
        let mut byte = [0_u8; 1];
        loop {
            match self.read(&mut byte) {
                Ok(0) => return Ok(()),
                Ok(_) => {
                    return Err(io::Error::new(
                        io::ErrorKind::InvalidData,
                        "local Client received a message after admission",
                    ));
                }
                Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
                Err(error)
                    if matches!(
                        error.kind(),
                        io::ErrorKind::ConnectionAborted
                            | io::ErrorKind::ConnectionReset
                            | io::ErrorKind::BrokenPipe
                    ) =>
                {
                    return Ok(());
                }
                Err(error) => return Err(error),
            }
        }
    }
}

#[cfg(unix)]
impl AsFd for ClientConnection {
    fn as_fd(&self) -> BorrowedFd<'_> {
        self.stream.as_fd()
    }
}

impl Read for ClientConnection {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        self.stream.read(buffer)
    }
}

impl Write for ClientConnection {
    fn write(&mut self, buffer: &[u8]) -> io::Result<usize> {
        self.stream.write(buffer)
    }

    fn flush(&mut self) -> io::Result<()> {
        self.stream.flush()
    }
}

#[derive(Debug)]
pub enum ConnectClientError {
    /// The transport failed before any handshake byte was exchanged.
    ConnectFailed(io::Error),
    Io(io::Error),
    Protocol(ProtocolError),
    /// The Server refused the offer or control request in the handshake. The rejection carries
    /// the Server's product version and generations, which name the older side.
    Refused(Box<Rejection>),
    /// The reply did not start with `OBHS`: the Server predates the handshake and is the older
    /// side, with no version to report.
    PredatesHandshake,
    /// The Server refused the Client phase or Session stop after answering the offer.
    Rejected(RejectionReason),
    UnexpectedResponse,
    /// The borrowed wake descriptor became readable during admission — a
    /// provisional wake fact, not a cancellation verdict. The descriptor was
    /// never read here; the caller's own signal owner performs the sole
    /// arbitration read and decides the outcome.
    CancellationReady,
    /// The borrowed wake descriptor reported `POLLERR`, `POLLHUP`, or
    /// `POLLNVAL` — the wake channel itself is broken. The caller decides
    /// whether this counts toward its cancellation outcome.
    CancellationSourceFault(io::Error),
}

impl fmt::Display for ConnectClientError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::ConnectFailed(error) | Self::Io(error) | Self::CancellationSourceFault(error) => {
                error.fmt(formatter)
            }
            Self::Protocol(error) => error.fmt(formatter),
            Self::Refused(rejection) => write!(
                formatter,
                "local Client was refused in the handshake: {}",
                rejection.reason.as_str()
            ),
            Self::PredatesHandshake => {
                formatter.write_str("local Server predates the connection handshake")
            }
            Self::Rejected(reason) => write!(formatter, "local Client was rejected: {reason:?}"),
            Self::UnexpectedResponse => {
                formatter.write_str("local Client received an unexpected handshake response")
            }
            Self::CancellationReady => {
                formatter.write_str("local Client admission observed a cancellation wake")
            }
        }
    }
}

impl ConnectClientError {
    /// Whether this Client runs below High integrity and its own Session's endpoint refused it with
    /// OS error 5 at the pipe open or the peer check: on Windows, a Session started as
    /// administrator. Never true on other platforms.
    pub fn refused_by_elevated_session(&self) -> bool {
        #[cfg(windows)]
        return windows_admission::refused_by_elevated_session(self);
        #[cfg(not(windows))]
        false
    }
}

impl std::error::Error for ConnectClientError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::ConnectFailed(error) | Self::Io(error) | Self::CancellationSourceFault(error) => {
                Some(error)
            }
            Self::Protocol(error) => Some(error),
            Self::Refused(_)
            | Self::PredatesHandshake
            | Self::Rejected(_)
            | Self::UnexpectedResponse
            | Self::CancellationReady => None,
        }
    }
}

impl From<io::Error> for ConnectClientError {
    fn from(error: io::Error) -> Self {
        Self::Io(error)
    }
}

impl From<ProtocolError> for ConnectClientError {
    fn from(error: ProtocolError) -> Self {
        Self::Protocol(error)
    }
}

impl From<ReadMessageError> for ConnectClientError {
    fn from(error: ReadMessageError) -> Self {
        match error {
            ReadMessageError::Io(error) => Self::Io(error),
            ReadMessageError::Protocol(error) => Self::Protocol(error),
        }
    }
}

impl From<WriteMessageError> for ConnectClientError {
    fn from(error: WriteMessageError) -> Self {
        match error {
            WriteMessageError::Io(error) => Self::Io(error),
            WriteMessageError::Protocol(error) => Self::Protocol(error),
        }
    }
}

#[cfg(windows)]
mod windows_admission;
#[cfg(windows)]
pub const UNIX_SOCKET_PATH_CAPACITY: usize = 200;
#[cfg(windows)]
pub fn unix_socket_path_fits(path: &Path) -> bool {
    path.to_str()
        .is_some_and(|path| path.starts_with(r"\\.\pipe\") && path.len() <= 209)
}
#[cfg(windows)]
impl ClientConnection {
    pub fn connect(endpoint: &Path, offer: &Offer) -> Result<Self, ConnectClientError> {
        Self::connect_before(
            endpoint,
            offer,
            std::time::Instant::now() + CANDIDATE_DEADLINE,
        )
    }
    pub fn connect_before(
        endpoint: &Path,
        offer: &Offer,
        deadline: std::time::Instant,
    ) -> Result<Self, ConnectClientError> {
        Self::connect_before_cancellable(endpoint, offer, deadline, None)
    }
    pub fn connect_before_cancellable(
        endpoint: &Path,
        offer: &Offer,
        deadline: std::time::Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<Self, ConnectClientError> {
        windows_admission::connect(endpoint, offer, deadline, wake)
    }
    pub fn shutdown_stream(&self) -> io::Result<UnixStream> {
        self.stream.try_clone()
    }
}
#[cfg(windows)]
impl AsLocalIo for ClientConnection {
    fn as_local_io(&self) -> LocalIo<'_> {
        self.stream.as_local_io()
    }
}
