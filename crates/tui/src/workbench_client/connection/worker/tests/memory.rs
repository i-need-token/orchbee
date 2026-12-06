//! An in-memory Session connection for the connection worker's tests: a carrier whose request
//! frames reach a scripted Server thread through in-memory byte pipes, a clock the test moves, and
//! a host that keeps no log. The carrier keeps the native transport's send-once stages and their
//! deadline checks around the write and the read, so each exchange fails at the stage it would fail
//! at over a socket.

use super::super::{ClientExecutor, SessionCarrier, WorkerHost};
use crate::workbench_client::connection::polled::PolledConnection;
use crate::workbench_client::diagnostics_port::{ContainedCommand, Diagnostics, RecordContainment};
use crate::workbench_client::mailbox::test_support::BlockOn;
use crate::workbench_client::mailbox::{ClosedSite, CommandMailbox, MailboxClock};
use crate::workbench_state::CarrierFailure;
use orchbee_client_exchange::{Exchange, ExchangeAttempt, Response, SubmissionDeadline};
use orchbee_client_server_protocol::{TerminalControlOutcome, TerminalViewerOutcome};
use orchbee_connection_handshake::{CapabilitySet, ConnectionKind};
use orchbee_workbench_protocol::WorkbenchDirectoryPath;
use std::{
    cell::Cell,
    collections::VecDeque,
    io::{self, Read, Write},
    net::Shutdown,
    num::NonZeroU64,
    sync::{
        Arc, Condvar, Mutex, MutexGuard, PoisonError,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

/// The native Client's request timeout, which the scripted deadlines count from.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(50);

/// How long the scripted Server waits for the worker's next bytes before it fails the test.
const SERVER_GUARD: Duration = Duration::from_secs(1);

/// The directory the test host reports this Client was launched from.
pub(super) const LAUNCH_DIRECTORY: &str = "C:/launch";

/// One direction of an in-memory connection: bytes in the order written, until either end closes
/// it. A closed pipe still yields the bytes written before the close, then reads as ended.
#[derive(Default)]
struct Pipe {
    state: Mutex<PipeState>,
    changed: Condvar,
}

#[derive(Default)]
struct PipeState {
    bytes: VecDeque<u8>,
    closed: bool,
}

impl Pipe {
    fn lock(&self) -> MutexGuard<'_, PipeState> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn write(&self, bytes: &[u8]) -> io::Result<usize> {
        let mut state = self.lock();
        if state.closed {
            return Err(io::ErrorKind::BrokenPipe.into());
        }
        state.bytes.extend(bytes);
        self.changed.notify_all();
        Ok(bytes.len())
    }

    fn close(&self) {
        self.lock().closed = true;
        self.changed.notify_all();
    }

    /// Waits at most `timeout` of real time for bytes or the close; whether either came.
    fn wait_readable(&self, timeout: Duration) -> bool {
        let state = self.lock();
        let (state, _timeout) = self
            .changed
            .wait_timeout_while(state, timeout, |state| {
                state.bytes.is_empty() && !state.closed
            })
            .unwrap_or_else(PoisonError::into_inner);
        !state.bytes.is_empty() || state.closed
    }

    /// Moves the bytes that came into `buffer`; none once the pipe is closed and drained.
    fn take(&self, buffer: &mut [u8]) -> usize {
        let mut state = self.lock();
        let count = buffer.len().min(state.bytes.len());
        for (slot, byte) in buffer.iter_mut().zip(state.bytes.drain(..count)) {
            *slot = byte;
        }
        count
    }
}

/// Both directions of one in-memory connection, which either end closes.
#[derive(Clone)]
struct Pipes {
    to_server: Arc<Pipe>,
    to_client: Arc<Pipe>,
}

impl Pipes {
    fn close(&self) {
        self.to_server.close();
        self.to_client.close();
    }
}

/// The scripted Server's end of an in-memory connection. A read fails once the worker has sent
/// nothing for a second, so a script that waits for bytes the worker never sends fails its test.
pub(super) struct ServerStream {
    pipes: Pipes,
}

impl ServerStream {
    /// Closes both directions, as a socket shutdown does.
    pub(super) fn shutdown(&self, _how: Shutdown) -> io::Result<()> {
        self.pipes.close();
        Ok(())
    }
}

impl Read for ServerStream {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        if buffer.is_empty() {
            return Ok(0);
        }
        if !self.pipes.to_server.wait_readable(SERVER_GUARD) {
            return Err(io::ErrorKind::TimedOut.into());
        }
        Ok(self.pipes.to_server.take(buffer))
    }
}

impl Write for ServerStream {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        self.pipes.to_client.write(bytes)
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

impl Drop for ServerStream {
    fn drop(&mut self) {
        self.pipes.close();
    }
}

/// A scripted Server on its own thread, serving one in-memory connection.
pub(super) struct MemoryServer {
    client: Cell<Option<Pipes>>,
    thread: JoinHandle<io::Result<()>>,
}

impl MemoryServer {
    /// Starts `serve` on the Server's end of a new connection.
    pub(super) fn start(
        serve: impl FnOnce(ServerStream) -> io::Result<()> + Send + 'static,
    ) -> io::Result<Self> {
        let pipes = Pipes {
            to_server: Arc::default(),
            to_client: Arc::default(),
        };
        let stream = ServerStream {
            pipes: pipes.clone(),
        };
        let thread = thread::Builder::new()
            .name("memory-server".into())
            .spawn(move || serve(stream))?;
        Ok(Self {
            client: Cell::new(Some(pipes)),
            thread,
        })
    }

    /// The worker's end of the connection, timed by `clock`. A Server serves one connection.
    pub(super) fn connect(&self, clock: TestClock) -> io::Result<MemoryCarrier> {
        let pipes = self
            .client
            .take()
            .ok_or_else(|| io::Error::other("the memory Server serves one connection"))?;
        Ok(MemoryCarrier {
            connection: Some(Connection(pipes)),
            clock,
            ceiling: None,
            capabilities: ConnectionKind::ClientServer.capabilities(),
        })
    }

    /// Waits for the script to end and returns how it ended.
    pub(super) fn finish(self) -> io::Result<()> {
        self.thread
            .join()
            .map_err(|_panic| io::Error::other("memory Server panicked"))?
    }
}

/// The worker's end of a connection, which closes both directions when the worker forgets it.
struct Connection(Pipes);

impl Drop for Connection {
    fn drop(&mut self) {
        self.0.close();
    }
}

/// The worker's end of an in-memory connection. Like the native Client's own connection, it
/// serves every capability a Client offers, answers on the one generation its Server accepted,
/// carries no publication stream, and keeps no connection after a failed write.
pub(super) struct MemoryCarrier {
    connection: Option<Connection>,
    clock: TestClock,
    ceiling: Option<Instant>,
    capabilities: CapabilitySet,
}

impl MemoryCarrier {
    /// A handle that closes this connection from another thread, as the native Client's shutdown
    /// handle does.
    pub(super) fn shutdown_handle(&self) -> io::Result<CarrierShutdown> {
        let connection = self
            .connection
            .as_ref()
            .ok_or_else(|| io::Error::from(io::ErrorKind::NotConnected))?;
        Ok(CarrierShutdown(connection.0.clone()))
    }

    /// The clock this carrier's exchanges run on, for the UI that shares it.
    pub(super) fn clock(&self) -> TestClock {
        self.clock.clone()
    }

    /// The worker's host in a test: this carrier's clock, real time for the deferrals, no log, and
    /// [`LAUNCH_DIRECTORY`].
    fn host(&self) -> WorkerHost {
        WorkerHost {
            clock: self.clock.time(),
            deferral_clock: Box::new(Instant::now),
            diagnostics: Box::new(NoLog),
            launch_directory: || Ok(WorkbenchDirectoryPath::parse(LAUNCH_DIRECTORY).ok()),
        }
    }
}

/// The worker over `carrier`, with the test host.
pub(super) fn executor(
    carrier: MemoryCarrier,
    mailbox: Arc<CommandMailbox>,
) -> ClientExecutor<MemoryCarrier> {
    let host = carrier.host();
    ClientExecutor::over(carrier, host, mailbox)
}

/// Runs the worker over `carrier`, with the test host, from its startup to its exit.
pub(super) fn run(
    carrier: MemoryCarrier,
    initial_geometry: orchbee_client_server_protocol::Geometry,
    mailbox: Arc<CommandMailbox>,
    context: Option<crate::startup_directory::ClientStartupTarget>,
) -> super::super::ClientConnectionExit {
    let host = carrier.host();
    super::super::run_over(carrier, host, initial_geometry, mailbox, context).block_on()
}

/// The worker over `carrier`, with the test host, as a connection that runs on its caller's turns.
pub(super) fn polled(
    carrier: MemoryCarrier,
    initial_geometry: orchbee_client_server_protocol::Geometry,
    mailbox: Arc<CommandMailbox>,
) -> PolledConnection {
    let host = carrier.host();
    let worker =
        super::super::run_over(carrier, host, initial_geometry, Arc::clone(&mailbox), None);
    PolledConnection::new(mailbox, worker)
}

impl Exchange for MemoryCarrier {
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
        self.connection.is_some()
    }

    fn reply_generation(&self) -> Option<NonZeroU64> {
        self.connection.as_ref().map(|_connection| NonZeroU64::MIN)
    }

    fn exchange_once<ResultType, ReadError>(
        &mut self,
        deadline: SubmissionDeadline,
        frame: &[u8],
        read: impl FnOnce(&mut Response<'_>) -> Result<ResultType, ReadError>,
    ) -> ExchangeAttempt<ResultType, ReadError> {
        let Some(connection) = &self.connection else {
            return ExchangeAttempt::NotSubmitted(io::ErrorKind::NotConnected.into());
        };
        let mut io = DeadlineIo {
            pipes: &connection.0,
            clock: &self.clock,
            deadline,
            write_began: false,
        };
        self.clock.before_request_write();
        if let Err(error) = io.write_all(frame) {
            return if io.write_began {
                ExchangeAttempt::WriteFailed(error)
            } else {
                ExchangeAttempt::NotSubmitted(error)
            };
        }
        if let Err(error) = deadline.remaining(self.clock.now()) {
            return ExchangeAttempt::WriteFailed(error);
        }
        self.clock.after_request_write();
        match read(&mut Response::new(&mut io)) {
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
        self.connection = None;
    }
}

impl SessionCarrier for MemoryCarrier {
    fn set_submission_ceiling(&mut self, ceiling: Option<Instant>) {
        self.ceiling = ceiling;
    }

    fn server_serves(&self, capability: &str) -> bool {
        self.connection.is_some() && self.capabilities.contains(capability)
    }

    fn poll_publication(&mut self) -> io::Result<bool> {
        Ok(false)
    }
}

/// One exchange's I/O on the worker's end, bounded like the native transport's: each wait samples
/// the scripted clock against the deadline, sleeps the remaining time in real time, and samples
/// again, so a clock that the test moves takes effect at the worker's next sample.
struct DeadlineIo<'a> {
    pipes: &'a Pipes,
    clock: &'a TestClock,
    deadline: SubmissionDeadline,
    write_began: bool,
}

impl Read for DeadlineIo<'_> {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        if buffer.is_empty() {
            return Ok(0);
        }
        loop {
            let remaining = self.deadline.remaining(self.clock.now())?;
            if self.pipes.to_client.wait_readable(remaining) {
                break;
            }
        }
        self.deadline.remaining(self.clock.now())?;
        Ok(self.pipes.to_client.take(buffer))
    }
}

impl Write for DeadlineIo<'_> {
    fn write(&mut self, buffer: &[u8]) -> io::Result<usize> {
        if buffer.is_empty() {
            return Ok(0);
        }
        self.deadline.remaining(self.clock.now())?;
        self.write_began = true;
        self.pipes.to_server.write(buffer)
    }

    fn flush(&mut self) -> io::Result<()> {
        self.deadline.remaining(self.clock.now())?;
        Ok(())
    }
}

/// Closes the worker's connection from another thread.
pub(super) struct CarrierShutdown(Pipes);

impl CarrierShutdown {
    /// Closes both directions; the worker's waiting read ends and its next write fails.
    pub(super) fn close(&self) -> io::Result<()> {
        self.0.close();
        Ok(())
    }
}

/// The operation clock of a connection test: real time, or an origin that the test moves by whole
/// milliseconds and may switch to an instant near the end of the monotonic range. It also holds the
/// stops that a test sets around a request's write. Its clones read the same instants.
#[derive(Clone)]
pub(super) struct TestClock {
    now: Arc<dyn Fn() -> Instant + Send + Sync>,
    prewrite_gate: Option<Arc<PrewriteGate>>,
    response_wait: Option<Arc<ResponseWaitLatch>>,
}

impl TestClock {
    /// Real time.
    pub(super) fn real() -> Self {
        Self::reading(Instant::now)
    }

    /// The instant `elapsed_millis` after this clock's creation.
    pub(super) fn adjustable(elapsed_millis: Arc<AtomicU64>) -> Self {
        let origin = Instant::now();
        Self::reading(move || {
            origin
                .checked_add(Duration::from_millis(elapsed_millis.load(Ordering::SeqCst)))
                .expect("adjustable test clock must remain inside the monotonic clock range")
        })
    }

    /// The adjustable clock until `at_ceiling` is set, then an instant so near the end of the
    /// monotonic range that no request timeout fits after it.
    pub(super) fn switchable_ceiling(
        elapsed_millis: Arc<AtomicU64>,
        at_ceiling: Arc<AtomicBool>,
    ) -> io::Result<Self> {
        let origin = Instant::now();
        let near_ceiling = near_ceiling_from(origin, REQUEST_TIMEOUT).ok_or_else(|| {
            io::Error::other("platform Instant range cannot provide the required test ceiling")
        })?;
        Ok(Self::reading(move || {
            if at_ceiling.load(Ordering::SeqCst) {
                near_ceiling
            } else {
                origin
                    .checked_add(Duration::from_millis(elapsed_millis.load(Ordering::SeqCst)))
                    .expect("switchable test clock must remain below its ceiling before the switch")
            }
        }))
    }

    fn reading(now: impl Fn() -> Instant + Send + Sync + 'static) -> Self {
        Self {
            now: Arc::new(now),
            prewrite_gate: None,
            response_wait: None,
        }
    }

    /// This clock, holding each request before its write while `gate` is armed.
    pub(super) fn gated_before_write(mut self, gate: Arc<PrewriteGate>) -> Self {
        self.prewrite_gate = Some(gate);
        self
    }

    /// This clock, reaching `latch` after each request is written inside its deadline.
    pub(super) fn reaching_after_write(mut self, latch: Arc<ResponseWaitLatch>) -> Self {
        self.response_wait = Some(latch);
        self
    }

    pub(super) fn now(&self) -> Instant {
        (self.now)()
    }

    /// The clocks a worker or a UI reads on one thread: this clock's instants and the real wall
    /// clock.
    pub(super) fn time(&self) -> crate::time::Clock {
        let clock = self.clone();
        crate::time::Clock::new(
            move || clock.now(),
            || {
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .ok()
                    .and_then(|elapsed| u64::try_from(elapsed.as_millis()).ok())
            },
        )
    }

    fn before_request_write(&self) {
        if let Some(gate) = &self.prewrite_gate {
            gate.block_if_armed();
        }
    }

    fn after_request_write(&self) {
        if let Some(latch) = &self.response_wait {
            latch.reach_if_armed();
        }
    }
}

impl MailboxClock for TestClock {
    fn now(&self) -> Instant {
        Self::now(self)
    }
}

fn near_ceiling_from(origin: Instant, required_overflow: Duration) -> Option<Instant> {
    let mut lower = 0_u64;
    let mut upper = u64::MAX;
    while lower < upper {
        let width = upper - lower;
        let midpoint = lower + width / 2 + width % 2;
        if origin.checked_add(Duration::from_secs(midpoint)).is_some() {
            lower = midpoint;
        } else {
            upper = midpoint - 1;
        }
    }
    let near_ceiling = origin.checked_add(Duration::from_secs(lower))?;
    (near_ceiling > origin && near_ceiling.checked_add(required_overflow).is_none())
        .then_some(near_ceiling)
}

#[derive(Debug, Default)]
struct ResponseWaitState {
    armed: bool,
    reached: bool,
}

/// Reached by the next exchange that has written its request inside its deadline and reads its
/// response. A test that moves the clock before it delivers a response arms the latch before the
/// request is written and awaits it after: an exchange still checking its write deadline would
/// otherwise observe the moved clock as a write failure instead of a response deadline.
#[derive(Debug, Default)]
pub(super) struct ResponseWaitLatch {
    state: Mutex<ResponseWaitState>,
    changed: Condvar,
}

impl ResponseWaitLatch {
    pub(super) fn arm(&self) -> io::Result<()> {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        if state.armed {
            return Err(io::Error::other("response wait latch is already armed"));
        }
        state.armed = true;
        state.reached = false;
        Ok(())
    }

    pub(super) fn await_reached_before(&self, wall_deadline: Instant) -> bool {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        while !state.reached {
            let remaining = wall_deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return false;
            }
            state = match self.changed.wait_timeout(state, remaining) {
                Ok((state, _timeout)) => state,
                Err(poison) => poison.into_inner().0,
            };
        }
        true
    }

    fn reach_if_armed(&self) {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        if state.armed {
            state.armed = false;
            state.reached = true;
            self.changed.notify_all();
        }
    }
}

#[derive(Debug, Default)]
struct PrewriteGateState {
    armed: bool,
    blocked: bool,
    released: bool,
}

#[derive(Debug, Default)]
pub(super) struct PrewriteGate {
    state: Mutex<PrewriteGateState>,
    changed: Condvar,
}

impl PrewriteGate {
    pub(super) fn arm(&self) -> io::Result<()> {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        if state.armed || state.blocked {
            return Err(io::Error::other("prewrite gate is already armed"));
        }
        state.armed = true;
        state.released = false;
        Ok(())
    }

    pub(super) fn await_blocked_before(&self, wall_deadline: Instant) -> bool {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        while !state.blocked {
            let remaining = wall_deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return false;
            }
            let (next, timed_out) = match self.changed.wait_timeout(state, remaining) {
                Ok((state, result)) => (state, result.timed_out()),
                Err(poison) => {
                    let (state, result) = poison.into_inner();
                    (state, result.timed_out())
                }
            };
            state = next;
            if timed_out && !state.blocked {
                return false;
            }
        }
        true
    }

    pub(super) fn release(&self) {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        state.released = true;
        self.changed.notify_all();
    }

    fn block_if_armed(&self) {
        let mut state = self
            .state
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        if !state.armed {
            return;
        }
        state.blocked = true;
        self.changed.notify_all();
        while !state.released {
            state = self
                .changed
                .wait(state)
                .unwrap_or_else(|poison| poison.into_inner());
        }
        state.armed = false;
        state.blocked = false;
        state.released = false;
        self.changed.notify_all();
    }
}

/// A diagnostic log that keeps nothing: the tests read the worker's evidence, not its log.
struct NoLog;

impl Diagnostics for NoLog {
    fn record_contained(
        &self,
        _operation: &'static str,
        _stage: &'static str,
        _containment: RecordContainment,
    ) {
    }

    fn connection_retired(&self, _failure: CarrierFailure, _site: ClosedSite) {}

    fn fault_contained(&self, _command: ContainedCommand, _outcome: &TerminalControlOutcome) {}

    fn viewer_fault_contained(&self, _command: ContainedCommand, _outcome: &TerminalViewerOutcome) {
    }
}
