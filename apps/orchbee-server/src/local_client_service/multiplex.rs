//! Three-thread admitted carrier: bounded input, one dispatch/output owner, one owner of reads
//! that wait on a Worker job, and event wakeups. Terminals that start again on another machine do so
//! on threads of their own, a few at a time, which end once none waits. A file's chunk and a
//! question of what a machine's Agents used or what one of them offers are handed on and answered
//! once that machine answered, while every other stream is served. A stream the connection cannot
//! take now, or a request or read that fails, closes only its own stream; only the carrier's own
//! input, output, and limits end the connection. File Bar streams, on a connection that negotiated
//! `files`, go to the File Bar's relay, and their records go out only when no other record waits, but
//! at least one every 100 milliseconds. A request whose answer waits on the page host is asked again
//! each time the page registry changes, until it answers.
use super::application_connection::{ApplicationConnectionError, ApplicationRequest, Effect};
use crate::file_bar::{Outbound, Relay};
use orchbee_files_protocol::is_files_record;
use orchbee_local_ipc::LocalStream;
use orchbee_server::SessionChangeSignal;
use orchbee_workbench_protocol::{
    MAXIMUM_MULTIPLEX_BYTES, MAXIMUM_MULTIPLEX_LANES, MAXIMUM_MULTIPLEX_STREAMS,
    MAXIMUM_STREAM_RECORD_BYTES, MultiplexCapabilities, MultiplexDisconnectReason, MultiplexLaneId,
    MultiplexMessage, MultiplexStreamId, MultiplexViewerId, StreamCloseReason, StreamFrameKind,
    StreamMode, read_multiplex_message_admitting, write_multiplex_message,
};
use std::{
    collections::{BTreeMap, BTreeSet, VecDeque},
    io::{self, Cursor, Read, Write},
    num::NonZeroU64,
    sync::{
        Arc, Condvar, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

/// Queued input at which the reader refuses each new stream until the dispatcher drains it.
const INPUT_RECORDS: usize = 64;
/// Queued input, refused streams and control frames included, at which the connection ends: a
/// Client that keeps sending while every new stream is refused has stopped reading its answers.
const INPUT_ENTRIES: usize = 1_024;
const PERSISTENT_OVERRUN: u8 = 3;
/// How many terminals of one connection start again on another machine at the same time.
const TERMINAL_MOVES: usize = 3;

/// The budget a record of `len` bytes reserves: three times its length, which conservatively
/// includes its encoded copies. The bound is the connection budget, `MAXIMUM_MULTIPLEX_BYTES`.
/// `Claim::reserve` admits against that budget, so no reservation above it can ever be admitted,
/// and a length that overflows or exceeds it has no reservation (`None`).
fn reservation(len: usize) -> Option<usize> {
    len.checked_mul(3)
        .filter(|bytes| *bytes <= MAXIMUM_MULTIPLEX_BYTES)
}

struct Claim {
    budget: Arc<AtomicUsize>,
    bytes: usize,
    streams: Option<Arc<AtomicUsize>>,
}
impl Claim {
    /// Reserves the budget of one record of `len` bytes. A length with no reservation is refused
    /// with the same error as a full budget.
    fn reserve(budget: &Arc<AtomicUsize>, len: usize) -> io::Result<Self> {
        let bytes = reservation(len).ok_or(io::ErrorKind::OutOfMemory)?;
        budget
            .fetch_update(Ordering::AcqRel, Ordering::Acquire, |current| {
                current
                    .checked_add(bytes)
                    .filter(|next| *next <= MAXIMUM_MULTIPLEX_BYTES)
            })
            .map_err(|_| io::ErrorKind::OutOfMemory)?;
        Ok(Self {
            budget: Arc::clone(budget),
            bytes,
            streams: None,
        })
    }
    /// Reserves one input frame's budget and, for a stream open, one of the connection's streams.
    /// A refusal names what was full: `budget` or `streams`.
    fn message(
        budget: &Arc<AtomicUsize>,
        streams: &Arc<AtomicUsize>,
        message: &MultiplexMessage,
    ) -> Result<Self, &'static str> {
        let mut claim = Self::reserve(budget, size(message)).map_err(|_| "budget")?;
        if matches!(message, MultiplexMessage::StreamOpen { .. }) {
            streams
                .fetch_update(Ordering::AcqRel, Ordering::Acquire, |count| {
                    (count < MAXIMUM_MULTIPLEX_STREAMS).then_some(count + 1)
                })
                .map_err(|_| "streams")?;
            claim.streams = Some(Arc::clone(streams));
        }
        Ok(claim)
    }
}
impl Drop for Claim {
    fn drop(&mut self) {
        self.budget.fetch_sub(self.bytes, Ordering::AcqRel);
        if let Some(streams) = &self.streams {
            streams.fetch_sub(1, Ordering::AcqRel);
        }
    }
}
/// One input frame in arrival order. A stream open the reader refused keeps no request bytes; the
/// dispatcher closes that stream with the refusal's name.
struct Queued {
    message: MultiplexMessage,
    admission: Result<Claim, &'static str>,
}

/// Admits one input frame behind `queued` others. A stream open that finds the backlog
/// (`backlog`), the connection's streams (`streams`), or its budget (`budget`) full is refused
/// alone, and the connection keeps serving. Any other frame the budget cannot take, or input past
/// [`INPUT_ENTRIES`], ends the connection (`None`).
fn admit(
    queued: usize,
    budget: &Arc<AtomicUsize>,
    streams: &Arc<AtomicUsize>,
    mut message: MultiplexMessage,
) -> Option<Queued> {
    if queued >= INPUT_ENTRIES {
        return None;
    }
    let open = matches!(message, MultiplexMessage::StreamOpen { .. });
    let admission = if open && queued >= INPUT_RECORDS {
        Err("backlog")
    } else {
        Claim::message(budget, streams, &message)
    };
    if admission.is_err() {
        let MultiplexMessage::StreamOpen { request, .. } = &mut message else {
            return None;
        };
        *request = Vec::new();
    }
    Some(Queued { message, admission })
}

/// How the carrier answers an intent that ran but whose outcome it cannot report: it failed after
/// it ran, or its result cannot be delivered.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum IntentUnknown {
    /// The Client's handshake answer lists `stream-outcome-unknown`: only that stream closes, as
    /// `OutcomeUnknown`, and the connection keeps serving.
    ClosesStream,
    /// It does not: such a Client reads every other close as a request that never ran, so the
    /// connection ends, which it reads as unknown.
    EndsConnection,
}

/// Why the dispatcher closes one stream while its connection keeps serving.
#[derive(Clone, Copy, Debug)]
enum StreamFailure {
    /// A drain refused the request before it ran; nothing failed.
    Drained,
    /// The request record inside an intact frame did not decode.
    InvalidRequest,
    /// The read's record is larger than one frame (`record-size`) or than the connection's
    /// remaining budget (`budget`).
    Undeliverable(&'static str),
    /// The read failed at this connection stage.
    Execution(&'static str),
    /// The intent ran, then failed at this connection stage, or its record could not be delivered
    /// (`record-size`, `budget`).
    OutcomeUnknown(&'static str),
    /// The reader refused the stream before it ran: the backlog (`backlog`), the connection's
    /// streams (`streams`), or its budget (`budget`) could not take it.
    Refused(&'static str),
}

impl StreamFailure {
    /// The stream failure of one failed execution, or the error that ends the connection. A
    /// Session stop ends every connection.
    fn execution(
        effect: Effect,
        error: ApplicationConnectionError,
        unknown: IntentUnknown,
    ) -> io::Result<Self> {
        match error {
            ApplicationConnectionError::Draining => Ok(Self::Drained),
            ApplicationConnectionError::Stopping => Err(io::Error::other(error)),
            error if effect == Effect::Read => Ok(Self::Execution(error.stage())),
            error => match unknown {
                IntentUnknown::ClosesStream => Ok(Self::OutcomeUnknown(error.stage())),
                IntentUnknown::EndsConnection => Err(io::Error::other(error)),
            },
        }
    }

    /// The stream failure of an awaited request asked again: a page operation already ran, so a
    /// failure leaves an intent's outcome unknown, while a drain refuses a command that waited for
    /// its pages' leave checks before it runs. A Session stop ends every connection.
    fn awaited(
        effect: Effect,
        error: ApplicationConnectionError,
        unknown: IntentUnknown,
    ) -> io::Result<Self> {
        match error {
            ApplicationConnectionError::Draining => Ok(Self::Drained),
            ApplicationConnectionError::Stopping => Err(io::Error::other(error)),
            error if effect == Effect::Read => Ok(Self::Execution(error.stage())),
            error => match unknown {
                IntentUnknown::ClosesStream => Ok(Self::OutcomeUnknown(error.stage())),
                IntentUnknown::EndsConnection => Err(io::Error::other(error)),
            },
        }
    }

    /// Closes the stream with a reason its Client handles, and keeps the failure's class in the
    /// Server log rather than on the Client's screen.
    fn close(
        self,
        writer: &mut impl Write,
        stream_id: MultiplexStreamId,
        stage: &'static str,
    ) -> io::Result<()> {
        let (reason, failure) = match self {
            Self::Drained => (StreamCloseReason::Stopping, None),
            Self::InvalidRequest => (StreamCloseReason::InvalidRequest, Some("invalid-request")),
            Self::Undeliverable(failure) | Self::Execution(failure) | Self::Refused(failure) => {
                (StreamCloseReason::Capacity, Some(failure))
            }
            Self::OutcomeUnknown(failure) => (StreamCloseReason::OutcomeUnknown, Some(failure)),
        };
        if let Some(failure) = failure {
            crate::fault_records::client_stream_failed(stage, failure, close_token(reason));
        }
        write_multiplex_message(writer, &MultiplexMessage::StreamClose { stream_id, reason })
    }
}

/// The close reason a `client-stream-failed` record names.
const fn close_token(reason: StreamCloseReason) -> &'static str {
    match reason {
        StreamCloseReason::Complete => "complete",
        StreamCloseReason::Cancelled => "cancelled",
        StreamCloseReason::Unsupported => "unsupported",
        StreamCloseReason::Capacity => "capacity",
        StreamCloseReason::InvalidRequest => "invalid-request",
        StreamCloseReason::Stopping => "stopping",
        StreamCloseReason::OutcomeUnknown => "outcome-unknown",
    }
}

/// Claims budget for a record the connection can deliver in one frame. A read's record it cannot
/// deliver fails only its stream. An intent's has already run, so its stream closes as unknown, or,
/// for a Client that cannot read that close, the connection ends with `Capacity` as before.
fn deliverable(
    effect: Effect,
    budget: &Arc<AtomicUsize>,
    record: &[u8],
    unknown: IntentUnknown,
) -> io::Result<Result<Claim, StreamFailure>> {
    let failure = if record.is_empty() || record.len() > MAXIMUM_STREAM_RECORD_BYTES {
        "record-size"
    } else if let Ok(claim) = Claim::reserve(budget, record.len()) {
        return Ok(Ok(claim));
    } else {
        "budget"
    };
    match (effect, unknown) {
        (Effect::Read, _) => Ok(Err(StreamFailure::Undeliverable(failure))),
        (Effect::Intent | Effect::RuntimeIntent, IntentUnknown::ClosesStream) => {
            Ok(Err(StreamFailure::OutcomeUnknown(failure)))
        }
        (Effect::Intent | Effect::RuntimeIntent, IntentUnknown::EndsConnection) => {
            Err(io::ErrorKind::OutOfMemory.into())
        }
    }
}

#[derive(Default)]
struct Inbox {
    messages: VecDeque<Queued>,
    closed: bool,
    failure: Option<MultiplexDisconnectReason>,
}
struct Subscription {
    lane: MultiplexLaneId,
    request: ApplicationRequest,
    continuation: ApplicationRequest,
    more: bool,
    mode: StreamMode,
    sequence: u64,
    last: Vec<u8>,
    observed: u64,
    overruns: u8,
    last_overrun: Option<Instant>,
    _request_claim: Claim,
    last_claim: Claim,
}

/// A one-shot request whose answer waits on the page host; it keeps its open's claim until it
/// answers or closes.
struct Awaiting {
    lane: MultiplexLaneId,
    request: ApplicationRequest,
    _claim: Claim,
}

/// Input and frames must not queue behind a Git process or another machine, so these requests run on
/// owners of their own. A one-shot request has no order against its lane; its result returns through
/// the dispatcher.
struct JobRead {
    stream_id: MultiplexStreamId,
    request: ApplicationRequest,
    claim: Claim,
}
/// The outcome of a request that ran beside the dispatcher.
struct Finished {
    stream_id: MultiplexStreamId,
    effect: Effect,
    /// The stage a failure's record names.
    stage: &'static str,
    outcome: Result<Vec<u8>, ApplicationConnectionError>,
    _claim: Claim,
}
/// Gives the answer to a request that was handed on, from whichever thread learns it. The dispatcher
/// writes it.
pub(super) struct LateAnswer {
    stream_id: MultiplexStreamId,
    effect: Effect,
    claim: Claim,
    reads: Arc<JobReads>,
    signal: Arc<SessionChangeSignal>,
}
impl LateAnswer {
    pub(super) fn give(self, outcome: Result<Vec<u8>, ApplicationConnectionError>) {
        self.reads.state().finished.push_back(Finished {
            stream_id: self.stream_id,
            effect: self.effect,
            stage: "open",
            outcome,
            _claim: self.claim,
        });
        self.signal.wake();
    }
}
#[derive(Default)]
struct JobReadState {
    waiting: VecDeque<JobRead>,
    /// Terminals that start again on another machine, and the threads that work them off.
    moves: VecDeque<JobRead>,
    moving: usize,
    finished: VecDeque<Finished>,
    closed: bool,
}
#[derive(Default)]
struct JobReads {
    state: Mutex<JobReadState>,
    ready: Condvar,
}
impl JobReads {
    fn state(&self) -> std::sync::MutexGuard<'_, JobReadState> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
    fn close(&self) {
        self.state().closed = true;
        self.ready.notify_all();
    }
    fn run(
        &self,
        signal: &SessionChangeSignal,
        execute: &impl Fn(&ApplicationRequest) -> Result<Vec<u8>, ApplicationConnectionError>,
    ) {
        loop {
            let mut state = self.state();
            let read = loop {
                if state.closed {
                    return;
                }
                if let Some(read) = state.waiting.pop_front() {
                    break read;
                }
                // Only a move no thread could start for waits while none runs.
                if state.moving == 0
                    && let Some(read) = state.moves.pop_front()
                {
                    break read;
                }
                state = self
                    .ready
                    .wait(state)
                    .unwrap_or_else(|poisoned| poisoned.into_inner());
            };
            drop(state);
            self.finish(read, signal, execute);
        }
    }
    /// Takes one more terminal to move, and has `start` begin a thread for it while fewer than
    /// [`TERMINAL_MOVES`] run. Where none can begin, those that run do it, or else the owner of the
    /// reads.
    fn take_move(&self, read: JobRead, start: impl FnOnce() -> bool) {
        let mut state = self.state();
        state.moves.push_back(read);
        if state.moving == TERMINAL_MOVES {
            return;
        }
        state.moving += 1;
        drop(state);
        if !start() {
            self.state().moving -= 1;
            self.ready.notify_one();
        }
    }
    /// Works off the terminals that wait to move, then ends.
    fn run_moves(
        &self,
        signal: &SessionChangeSignal,
        execute: &impl Fn(&ApplicationRequest) -> Result<Vec<u8>, ApplicationConnectionError>,
    ) {
        loop {
            let mut state = self.state();
            let next = if state.closed {
                None
            } else {
                state.moves.pop_front()
            };
            let Some(read) = next else {
                state.moving -= 1;
                return;
            };
            drop(state);
            self.finish(read, signal, execute);
        }
    }
    fn finish(
        &self,
        read: JobRead,
        signal: &SessionChangeSignal,
        execute: &impl Fn(&ApplicationRequest) -> Result<Vec<u8>, ApplicationConnectionError>,
    ) {
        let outcome = execute(&read.request);
        self.state().finished.push_back(Finished {
            stream_id: read.stream_id,
            effect: read.request.effect(),
            stage: "job-read",
            outcome,
            _claim: read.claim,
        });
        signal.wake();
    }
}

#[expect(
    clippy::too_many_arguments,
    reason = "each callback is a distinct Server authority the carrier must not own"
)]
pub(super) fn run<Permit>(
    stream: &LocalStream,
    first: MultiplexMessage,
    unknown: IntentUnknown,
    signal: Arc<SessionChangeSignal>,
    mut execute: impl FnMut(
        MultiplexLaneId,
        &ApplicationRequest,
    ) -> Result<Vec<u8>, ApplicationConnectionError>,
    mut viewer_ready: impl FnMut() -> Vec<MultiplexViewerId>,
    execute_job_read: impl Fn(&ApplicationRequest) -> Result<Vec<u8>, ApplicationConnectionError> + Sync,
    mut hand_on: impl FnMut(MultiplexLaneId, ApplicationRequest, LateAnswer) -> Permit,
    mut close_lane: impl FnMut(MultiplexLaneId),
    mut cancel: impl FnMut(&ApplicationRequest),
    mut maintenance: impl FnMut() -> io::Result<Option<Instant>>,
    mut files: Option<Relay>,
) -> io::Result<()> {
    let capabilities = MultiplexCapabilities {
        files: files.is_some(),
        ..MultiplexCapabilities::default()
    };
    if let Some(relay) = &files {
        relay.bind(&signal);
    }
    let inbox = Arc::new(Mutex::new(Inbox::default()));
    let budget = Arc::new(AtomicUsize::new(0));
    let streams = Arc::new(AtomicUsize::new(0));
    let first = admit(0, &budget, &streams, first).ok_or(io::ErrorKind::OutOfMemory)?;
    let reader = stream.try_clone()?;
    let mut writer = super::record_stream::ClientRecordStream::new(stream)?;
    let job_reads = Arc::new(JobReads::default());
    thread::scope(|scope| {
        let read_inbox = Arc::clone(&inbox);
        let read_signal = Arc::clone(&signal);
        let read_budget = Arc::clone(&budget);
        let reader_task = thread::Builder::new()
            .name("orchbee-client-read".into())
            .spawn_scoped(scope, move || {
                let outcome = read_loop(
                    &reader,
                    &read_inbox,
                    &read_signal,
                    &read_budget,
                    &streams,
                    capabilities,
                );
                let mut state = read_inbox
                    .lock()
                    .unwrap_or_else(|poisoned| poisoned.into_inner());
                state.closed = true;
                if outcome.is_err() && state.failure.is_none() {
                    state.failure = Some(MultiplexDisconnectReason::InvalidStream);
                }
                drop(state);
                read_signal.wake();
            })?;
        let job_task = thread::Builder::new()
            .name("orchbee-client-job-read".into())
            .spawn_scoped(scope, || job_reads.run(&signal, &execute_job_read))?;
        let (moves, wake, execute_move) = (&job_reads, &signal, &execute_job_read);
        let start_moving = move || {
            thread::Builder::new()
                .name("orchbee-client-move".into())
                .spawn_scoped(scope, move || moves.run_moves(wake, execute_move))
                .is_ok()
        };
        let result = dispatch(
            &mut writer,
            first,
            unknown,
            &inbox,
            &signal,
            &job_reads,
            &start_moving,
            &mut execute,
            &mut hand_on,
            &mut viewer_ready,
            &mut cancel,
            &mut close_lane,
            &budget,
            &mut maintenance,
            &mut files,
        );
        if let Err(error) = &result {
            let reason = match error.kind() {
                io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock => {
                    MultiplexDisconnectReason::SlowConsumer
                }
                io::ErrorKind::OutOfMemory => MultiplexDisconnectReason::Capacity,
                io::ErrorKind::InvalidData => MultiplexDisconnectReason::InvalidStream,
                _ => MultiplexDisconnectReason::Unavailable,
            };
            // The peer receives a typed reason if it resumes draining within the final bounded
            // write window; an unresponsive socket is then closed regardless of delivery.
            let _notice =
                write_multiplex_message(&mut writer, &MultiplexMessage::Disconnect { reason });
        }
        // This owner closes both before joining; no detached bridge or lane thread exists. A read
        // or move in progress returns by its own Worker job deadline, and the scope waits for the
        // threads that move terminals.
        let shutdown = stream.shutdown(std::net::Shutdown::Both);
        job_reads.close();
        let joined = reader_task
            .join()
            .map_err(|_| io::Error::other("Client reader panicked"));
        let job_joined = job_task
            .join()
            .map_err(|_| io::Error::other("Client job reader panicked"));
        result.and(shutdown).and(joined).and(job_joined)
    })
}

fn size(message: &MultiplexMessage) -> usize {
    match message {
        MultiplexMessage::StreamOpen { request, .. } => request.len() + 32,
        _ => 32,
    }
}

fn read_loop(
    stream: &LocalStream,
    inbox: &Mutex<Inbox>,
    signal: &SessionChangeSignal,
    budget: &Arc<AtomicUsize>,
    streams: &Arc<AtomicUsize>,
    capabilities: MultiplexCapabilities,
) -> io::Result<()> {
    let mut records = super::record_stream::ClientRecordStream::new(stream)?;
    loop {
        records.begin_read();
        let message = read_multiplex_message_admitting(&mut records, capabilities)?;
        if !matches!(
            message,
            MultiplexMessage::StreamOpen { .. }
                | MultiplexMessage::Resnapshot { .. }
                | MultiplexMessage::LaneOpen { .. }
                | MultiplexMessage::LaneClose { .. }
                | MultiplexMessage::StreamClose {
                    reason: StreamCloseReason::Cancelled,
                    ..
                }
        ) {
            return Err(io::ErrorKind::InvalidData.into());
        }
        let mut state = inbox.lock().map_err(|_| io::ErrorKind::BrokenPipe)?;
        let Some(queued) = admit(state.messages.len(), budget, streams, message) else {
            state.failure = Some(MultiplexDisconnectReason::Capacity);
            drop(state);
            signal.wake();
            return Ok(());
        };
        state.messages.push_back(queued);
        drop(state);
        signal.wake();
    }
}

#[expect(
    clippy::too_many_arguments,
    reason = "the dispatcher borrows the connection loop's callbacks and shared state without owning them"
)]
fn dispatch<Permit>(
    writer: &mut impl Write,
    first: Queued,
    unknown: IntentUnknown,
    inbox: &Mutex<Inbox>,
    signal: &Arc<SessionChangeSignal>,
    job_reads: &Arc<JobReads>,
    start_moving: &impl Fn() -> bool,
    execute: &mut impl FnMut(
        MultiplexLaneId,
        &ApplicationRequest,
    ) -> Result<Vec<u8>, ApplicationConnectionError>,
    hand_on: &mut impl FnMut(MultiplexLaneId, ApplicationRequest, LateAnswer) -> Permit,
    viewer_ready: &mut impl FnMut() -> Vec<MultiplexViewerId>,
    cancel: &mut impl FnMut(&ApplicationRequest),
    close_lane: &mut impl FnMut(MultiplexLaneId),
    budget: &Arc<AtomicUsize>,
    maintenance: &mut impl FnMut() -> io::Result<Option<Instant>>,
    files: &mut Option<Relay>,
) -> io::Result<()> {
    let mut subscriptions = BTreeMap::new();
    // Each open File Bar stream keeps its open's claim, so it counts toward the connection's
    // streams and budget until it closes.
    let mut file_streams: BTreeMap<MultiplexStreamId, Claim> = BTreeMap::new();
    let mut high_water = 0;
    let mut lanes = BTreeSet::from([MultiplexLaneId::ROOT]);
    let mut lane_high_water = 1;
    let mut pending = Some(first);
    // Job reads and requests handed on. Closing a stream or lane withdraws interest; its request
    // finishes unobserved.
    let mut open_job_reads: BTreeMap<MultiplexStreamId, MultiplexLaneId> = BTreeMap::new();
    // What admitted each request that was handed on, until its answer is written.
    let mut handed_on: BTreeMap<MultiplexStreamId, Permit> = BTreeMap::new();
    // Closing a stream or lane cancels what it awaits.
    let mut awaiting: BTreeMap<MultiplexStreamId, Awaiting> = BTreeMap::new();
    let mut awaited_pages = signal.pages_revision();
    loop {
        let wake_revision = signal.wake_revision();
        // A hint delivered after this take wakes the signal this pass waits on below.
        for viewer_id in viewer_ready() {
            write_multiplex_message(writer, &MultiplexMessage::ViewerRecordReady { viewer_id })?;
        }
        // Take bounded work out of the mailbox before semantic execution or socket I/O.
        let (messages, failure, closed) = {
            let mut state = inbox.lock().map_err(|_| io::ErrorKind::BrokenPipe)?;
            (
                std::mem::take(&mut state.messages),
                state.failure,
                state.closed,
            )
        };
        if let Some(reason) = failure {
            return write_multiplex_message(writer, &MultiplexMessage::Disconnect { reason });
        }
        if closed {
            return Ok(());
        }
        let finished = std::mem::take(&mut job_reads.state().finished);
        for read in finished {
            let _permit = handed_on.remove(&read.stream_id);
            if open_job_reads.remove(&read.stream_id).is_none() {
                continue;
            }
            let record = match read.outcome {
                Ok(record) => record,
                Err(error) => {
                    StreamFailure::execution(read.effect, error, unknown)?.close(
                        writer,
                        read.stream_id,
                        read.stage,
                    )?;
                    continue;
                }
            };
            let _frame_claim = match deliverable(read.effect, budget, &record, unknown)? {
                Ok(claim) => claim,
                Err(failure) => {
                    failure.close(writer, read.stream_id, read.stage)?;
                    continue;
                }
            };
            write_multiplex_message(
                writer,
                &MultiplexMessage::StreamFrame {
                    stream_id: read.stream_id,
                    sequence: NonZeroU64::MIN,
                    kind: StreamFrameKind::Result,
                    record,
                },
            )?;
        }
        for Queued { message, admission } in pending.take().into_iter().chain(messages) {
            match message {
                MultiplexMessage::StreamOpen {
                    stream_id,
                    lane_id,
                    mode,
                    request,
                } => {
                    if stream_id.value() <= high_water || !lanes.contains(&lane_id) {
                        return write_multiplex_message(
                            writer,
                            &MultiplexMessage::Disconnect {
                                reason: MultiplexDisconnectReason::InvalidStream,
                            },
                        );
                    }
                    high_water = stream_id.value();
                    let claim = match admission {
                        Ok(claim) => claim,
                        Err(failure) => {
                            StreamFailure::Refused(failure).close(writer, stream_id, "admit")?;
                            continue;
                        }
                    };
                    if is_files_record(&request) {
                        let opened = files
                            .as_mut()
                            .map_or(Err(StreamCloseReason::Unsupported), |relay| {
                                relay.open(stream_id, lane_id, mode, request)
                            });
                        match opened {
                            Ok(()) => {
                                file_streams.insert(stream_id, claim);
                            }
                            Err(reason) => write_multiplex_message(
                                writer,
                                &MultiplexMessage::StreamClose { stream_id, reason },
                            )?,
                        }
                        continue;
                    }
                    if subscriptions.len() >= MAXIMUM_MULTIPLEX_STREAMS {
                        write_multiplex_message(
                            writer,
                            &MultiplexMessage::StreamClose {
                                stream_id,
                                reason: StreamCloseReason::Capacity,
                            },
                        )?;
                        continue;
                    }
                    let Ok(parsed) = ApplicationRequest::decode(&request) else {
                        StreamFailure::InvalidRequest.close(writer, stream_id, "open")?;
                        continue;
                    };
                    if !parsed.multiplex_safe()
                        || (mode != StreamMode::Request && !parsed.subscribable())
                        || (mode == StreamMode::Request && parsed.stream_only())
                    {
                        write_multiplex_message(
                            writer,
                            &MultiplexMessage::StreamClose {
                                stream_id,
                                reason: StreamCloseReason::Unsupported,
                            },
                        )?;
                        continue;
                    }
                    // A stream owns its event cursor until cancellation. Another stream or
                    // one-shot Read/Close must not advance or destroy that cursor underneath it.
                    // One stream at a time awaits a page operation or a command's leave checks.
                    if subscriptions
                        .values()
                        .any(|current: &Subscription| current.request.shares_event_cursor(&parsed))
                        || awaiting
                            .values()
                            .any(|current| current.request.same_awaited(&parsed))
                    {
                        write_multiplex_message(
                            writer,
                            &MultiplexMessage::StreamClose {
                                stream_id,
                                reason: StreamCloseReason::InvalidRequest,
                            },
                        )?;
                        continue;
                    }
                    // These listeners belong to the authenticated Client, not to independent
                    // foreground identities. Replacement retires the old evaluation first.
                    if mode != StreamMode::Request {
                        subscriptions.retain(|_, current: &mut Subscription| {
                            !current.request.same_subscription_owner(&parsed)
                        });
                    }
                    if mode == StreamMode::Request && parsed.waits_for_worker_job() {
                        open_job_reads.insert(stream_id, lane_id);
                        job_reads.state().waiting.push_back(JobRead {
                            stream_id,
                            request: parsed,
                            claim,
                        });
                        job_reads.ready.notify_one();
                        continue;
                    }
                    if mode == StreamMode::Request && parsed.moves_terminal() {
                        open_job_reads.insert(stream_id, lane_id);
                        let read = JobRead {
                            stream_id,
                            request: parsed,
                            claim,
                        };
                        job_reads.take_move(read, start_moving);
                        continue;
                    }
                    if mode == StreamMode::Request && parsed.is_handed_on() {
                        open_job_reads.insert(stream_id, lane_id);
                        let answer = LateAnswer {
                            stream_id,
                            effect: parsed.effect(),
                            claim,
                            reads: Arc::clone(job_reads),
                            signal: Arc::clone(signal),
                        };
                        handed_on.insert(stream_id, hand_on(lane_id, parsed, answer));
                        continue;
                    }
                    // Registration precedes capture: publication during capture changes the signal
                    // revision and forces another evaluation before this connection can sleep.
                    let captured_at = stream_revision(signal, mode, &parsed);
                    let effect = parsed.effect();
                    // A drain refuses this intent alone and a failed read closes only its stream;
                    // the connection keeps serving. A listener a failed stream may have registered
                    // is released, since no other stream of its owner remains.
                    let failure = match execute(lane_id, &parsed) {
                        Ok(record) => match deliverable(effect, budget, &record, unknown)? {
                            Ok(claim) => Ok((record, claim)),
                            Err(failure) => Err(failure),
                        },
                        Err(ApplicationConnectionError::Pending) if mode == StreamMode::Request => {
                            awaiting.insert(
                                stream_id,
                                Awaiting {
                                    lane: lane_id,
                                    request: parsed.awaited(),
                                    _claim: claim,
                                },
                            );
                            continue;
                        }
                        Err(error) => Err(StreamFailure::execution(effect, error, unknown)?),
                    };
                    let (record, last_claim) = match failure {
                        Ok(delivered) => delivered,
                        Err(failure) => {
                            failure.close(writer, stream_id, "open")?;
                            if mode != StreamMode::Request {
                                cancel(&parsed);
                            }
                            continue;
                        }
                    };
                    let kind = if mode == StreamMode::Request {
                        StreamFrameKind::Result
                    } else {
                        StreamFrameKind::Snapshot
                    };
                    write_multiplex_message(
                        writer,
                        &MultiplexMessage::StreamFrame {
                            stream_id,
                            sequence: NonZeroU64::MIN,
                            kind,
                            record: record.clone(),
                        },
                    )?;
                    if mode != StreamMode::Request {
                        subscriptions.insert(
                            stream_id,
                            Subscription {
                                lane: lane_id,
                                continuation: parsed.continuation(),
                                request: parsed,
                                more: ApplicationRequest::event_page(&record).0,
                                mode,
                                sequence: 1,
                                last: record,
                                observed: captured_at,
                                overruns: 0,
                                last_overrun: None,
                                _request_claim: claim,
                                last_claim,
                            },
                        );
                    }
                }
                MultiplexMessage::StreamClose { stream_id, .. } => {
                    if files.as_mut().is_some_and(|relay| relay.cancel(stream_id)) {
                        file_streams.remove(&stream_id);
                        continue;
                    }
                    open_job_reads.remove(&stream_id);
                    if let Some(awaited) = awaiting.remove(&stream_id) {
                        cancel(&awaited.request);
                    }
                    remove_subscription(&mut subscriptions, stream_id, cancel);
                }
                MultiplexMessage::Resnapshot { stream_id } => {
                    if let Some(subscription) = subscriptions.get_mut(&stream_id) {
                        let now = Instant::now();
                        if subscription
                            .last_overrun
                            .is_none_or(|last| now.duration_since(last) >= Duration::from_secs(30))
                        {
                            subscription.overruns = 0;
                        }
                        subscription.last_overrun = Some(now);
                        subscription.overruns = subscription.overruns.saturating_add(1);
                        if subscription.overruns >= PERSISTENT_OVERRUN {
                            return write_multiplex_message(
                                writer,
                                &MultiplexMessage::Disconnect {
                                    reason: MultiplexDisconnectReason::SlowConsumer,
                                },
                            );
                        }
                        if let Err(failure) = resnapshot(
                            writer,
                            stream_id,
                            subscription,
                            execute,
                            cancel,
                            signal,
                            budget,
                            unknown,
                        )? {
                            failure.close(writer, stream_id, "resnapshot")?;
                            remove_subscription(&mut subscriptions, stream_id, cancel);
                        }
                    }
                }
                MultiplexMessage::LaneOpen { lane_id } => {
                    if lane_id.value() <= lane_high_water || lanes.len() > MAXIMUM_MULTIPLEX_LANES {
                        return write_multiplex_message(
                            writer,
                            &MultiplexMessage::Disconnect {
                                reason: MultiplexDisconnectReason::Capacity,
                            },
                        );
                    }
                    lane_high_water = lane_id.value();
                    lanes.insert(lane_id);
                }
                MultiplexMessage::LaneClose { lane_id } => {
                    if lane_id == MultiplexLaneId::ROOT {
                        return Err(io::ErrorKind::InvalidData.into());
                    }
                    if lanes.remove(&lane_id) {
                        if let Some(relay) = files.as_mut() {
                            for stream_id in relay.close_lane(lane_id) {
                                file_streams.remove(&stream_id);
                            }
                        }
                        open_job_reads.retain(|_, lane| *lane != lane_id);
                        awaiting.retain(|_, awaited| {
                            if awaited.lane == lane_id {
                                cancel(&awaited.request);
                                false
                            } else {
                                true
                            }
                        });
                        subscriptions.retain(|_, subscription| {
                            if subscription.lane == lane_id {
                                cancel(&subscription.request);
                                false
                            } else {
                                true
                            }
                        });
                        close_lane(lane_id);
                    }
                }
                _ => return Err(io::ErrorKind::InvalidData.into()),
            }
        }
        // Maintenance publishes expired metadata before evaluating subscriptions. Its lock is
        // released before any write/wait, and reports wake this owner to recompute the deadline.
        let expiry = maintenance()?;
        // The revision is read before the requests are asked again, so a change while they are
        // asked brings another pass.
        let pages = signal.pages_revision();
        if pages != awaited_pages {
            awaited_pages = pages;
            answer_awaited(writer, &mut awaiting, execute, cancel, budget, unknown)?;
        }
        let mut retained = 0usize;
        // A subscription that fails is closed here and removed once the pass is over.
        let mut failed = Vec::new();
        for (stream_id, subscription) in &mut subscriptions {
            // Domain journals retain ordered events and report their own cursor gaps. A commit
            // count is only invalidation: unrelated commits must never imply event loss.
            let observed = stream_revision(signal, subscription.mode, &subscription.request);
            let backlog = observed.wrapping_sub(subscription.observed);
            if backlog > 0 || subscription.more || subscription.request.requires_sampling() {
                let record = if subscription.mode == StreamMode::Invalidations {
                    observed.to_be_bytes().to_vec()
                } else {
                    match execute(subscription.lane, &subscription.continuation) {
                        Ok(record) => record,
                        Err(error) => {
                            StreamFailure::execution(
                                subscription.continuation.effect(),
                                error,
                                unknown,
                            )?
                            .close(writer, *stream_id, "update")?;
                            failed.push(*stream_id);
                            continue;
                        }
                    }
                };
                let (more, gap) = ApplicationRequest::event_page(&record);
                subscription.more = more;
                if gap {
                    if let Err(failure) = resnapshot(
                        writer,
                        *stream_id,
                        subscription,
                        execute,
                        cancel,
                        signal,
                        budget,
                        unknown,
                    )? {
                        failure.close(writer, *stream_id, "resnapshot")?;
                        failed.push(*stream_id);
                    }
                    continue;
                }
                if record != subscription.last
                    || (subscription.mode == StreamMode::Events
                        && ApplicationRequest::has_event(&record))
                {
                    let last_claim = match deliverable(
                        subscription.continuation.effect(),
                        budget,
                        &record,
                        unknown,
                    )? {
                        Ok(claim) => claim,
                        Err(failure) => {
                            failure.close(writer, *stream_id, "update")?;
                            failed.push(*stream_id);
                            continue;
                        }
                    };
                    subscription.sequence = subscription
                        .sequence
                        .checked_add(1)
                        .ok_or(io::ErrorKind::InvalidData)?;
                    write_multiplex_message(
                        writer,
                        &MultiplexMessage::StreamFrame {
                            stream_id: *stream_id,
                            sequence: NonZeroU64::new(subscription.sequence)
                                .ok_or(io::ErrorKind::InvalidData)?,
                            kind: StreamFrameKind::Update,
                            record: record.clone(),
                        },
                    )?;
                    subscription.last = record;
                    subscription.last_claim = last_claim;
                }
            }
            subscription.observed = observed;
            retained = retained
                .saturating_add(subscription.last.len())
                .saturating_add(subscription.request.encoded_length());
        }
        for stream_id in failed {
            remove_subscription(&mut subscriptions, stream_id, cancel);
        }
        if retained > MAXIMUM_MULTIPLEX_BYTES {
            return write_multiplex_message(
                writer,
                &MultiplexMessage::Disconnect {
                    reason: MultiplexDisconnectReason::Capacity,
                },
            );
        }
        let more = subscriptions.values().any(|subscription| subscription.more);
        if let Some(relay) = files.as_mut() {
            let others_wait = more
                || !job_reads.state().finished.is_empty()
                || !inbox
                    .lock()
                    .map_err(|_| io::ErrorKind::BrokenPipe)?
                    .messages
                    .is_empty();
            for outbound in relay.take(Instant::now(), others_wait) {
                write_multiplex_message(writer, &file_message(outbound, &mut file_streams))?;
            }
        }
        // OS/Host probes retain their existing cadence.
        let sampling = subscriptions
            .values()
            .any(|subscription| subscription.request.requires_sampling())
            .then_some(Duration::from_millis(100));
        if !more {
            let now = Instant::now();
            let timeout = sampling
                .into_iter()
                .chain(expiry.map(|at| at.saturating_duration_since(now)))
                .chain(files.as_ref().and_then(|relay| relay.due(now)))
                .min();
            signal.wait(wake_revision, timeout);
        }
    }
}

/// Asks each awaited request again and sends the answers that came, as each one's result.
fn answer_awaited(
    writer: &mut impl Write,
    awaiting: &mut BTreeMap<MultiplexStreamId, Awaiting>,
    execute: &mut impl FnMut(
        MultiplexLaneId,
        &ApplicationRequest,
    ) -> Result<Vec<u8>, ApplicationConnectionError>,
    cancel: &mut impl FnMut(&ApplicationRequest),
    budget: &Arc<AtomicUsize>,
    unknown: IntentUnknown,
) -> io::Result<()> {
    let answered = awaiting
        .iter()
        .filter_map(
            |(stream_id, awaited)| match execute(awaited.lane, &awaited.request) {
                Err(ApplicationConnectionError::Pending) => None,
                outcome => Some((*stream_id, outcome)),
            },
        )
        .collect::<Vec<_>>();
    for (stream_id, outcome) in answered {
        let Some(awaited) = awaiting.remove(&stream_id) else {
            continue;
        };
        let effect = awaited.request.effect();
        let delivered = match outcome {
            Ok(record) => {
                deliverable(effect, budget, &record, unknown)?.map(|claim| (record, claim))
            }
            Err(error) => Err(StreamFailure::awaited(effect, error, unknown)?),
        };
        match delivered {
            Ok((record, _frame_claim)) => write_multiplex_message(
                writer,
                &MultiplexMessage::StreamFrame {
                    stream_id,
                    sequence: NonZeroU64::MIN,
                    kind: StreamFrameKind::Result,
                    record,
                },
            )?,
            Err(failure) => {
                failure.close(writer, stream_id, "awaited")?;
                cancel(&awaited.request);
            }
        }
    }
    Ok(())
}

/// The multiplex message of one File Bar frame or close; a close releases its stream's claim.
fn file_message(
    outbound: Outbound,
    file_streams: &mut BTreeMap<MultiplexStreamId, Claim>,
) -> MultiplexMessage {
    match outbound {
        Outbound::Frame {
            stream,
            sequence,
            kind,
            record,
        } => MultiplexMessage::StreamFrame {
            stream_id: stream,
            sequence,
            kind,
            record,
        },
        Outbound::Close { stream, reason } => {
            file_streams.remove(&stream);
            MultiplexMessage::StreamClose {
                stream_id: stream,
                reason,
            }
        }
    }
}

/// Invalidation streams count commits. A terminal output frame only concerns the streams that
/// deliver semantic values, so a printing terminal cannot make one Client reread its checkpoints.
/// A published-title read follows commits, which move bindings, and title changes, never output;
/// no other stream follows title changes. A read of confirmations or quota resumes follows commits
/// and the Server's decisions about them, never output. An Agent catalog read follows only the
/// catalog's own changes, a terminal-runtime read only that state's, a watch of the Session's
/// processes only the readings', and the page registry and the page host's inbox only theirs, which
/// the registry advances after the commits it reads.
fn stream_revision(
    signal: &SessionChangeSignal,
    mode: StreamMode,
    request: &ApplicationRequest,
) -> u64 {
    if request.follows_agent_catalog() {
        signal.agent_catalog_revision()
    } else if request.follows_terminal_runtime() {
        signal.terminal_runtime_revision()
    } else if request.follows_processes() {
        signal.processes_revision()
    } else if request.follows_pages() {
        signal.pages_revision()
    } else if request.follows_navigation_icons() {
        signal.navigation_icons_revision()
    } else if request.follows_titles() {
        signal
            .commit_revision()
            .wrapping_add(signal.titles_revision())
    } else if request.follows_agent_confirmations() {
        signal
            .commit_revision()
            .wrapping_add(signal.agent_confirmations_revision())
    } else if mode == StreamMode::Invalidations {
        signal.commit_revision()
    } else {
        signal.revision()
    }
}

/// Removes one subscription and cancels its listener unless another stream of the same owner still
/// holds it.
fn remove_subscription(
    subscriptions: &mut BTreeMap<MultiplexStreamId, Subscription>,
    stream_id: MultiplexStreamId,
    cancel: &mut impl FnMut(&ApplicationRequest),
) {
    if let Some(removed) = subscriptions.remove(&stream_id)
        && !subscriptions
            .values()
            .any(|current| current.request.same_subscription_owner(&removed.request))
    {
        cancel(&removed.request);
    }
}

/// Sends a gap and a fresh snapshot. The inner error fails only this subscription; the outer one
/// ends the connection.
#[expect(
    clippy::too_many_arguments,
    reason = "the resnapshot borrows the dispatcher's callbacks and shared state without owning them"
)]
fn resnapshot(
    writer: &mut impl Write,
    stream_id: MultiplexStreamId,
    subscription: &mut Subscription,
    execute: &mut impl FnMut(
        MultiplexLaneId,
        &ApplicationRequest,
    ) -> Result<Vec<u8>, ApplicationConnectionError>,
    cancel: &mut impl FnMut(&ApplicationRequest),
    signal: &SessionChangeSignal,
    budget: &Arc<AtomicUsize>,
    unknown: IntentUnknown,
) -> io::Result<Result<(), StreamFailure>> {
    write_multiplex_message(
        writer,
        &MultiplexMessage::Gap {
            stream_id,
            through: NonZeroU64::new(subscription.sequence).ok_or(io::ErrorKind::InvalidData)?,
        },
    )?;
    // The event journal owns its cursor. Reset only this subscription, then capture its new
    // baseline while the connection's commit signal remains registered.
    if matches!(
        subscription.request.workbench(),
        Some(orchbee_workbench_protocol::WorkbenchRequest::Events(_))
    ) {
        cancel(&subscription.request);
    }
    let observed = stream_revision(signal, subscription.mode, &subscription.request);
    let fresh = subscription.request.fresh_snapshot();
    let effect = fresh.effect();
    let record = match execute(subscription.lane, &fresh) {
        Ok(record) => record,
        Err(error) => return StreamFailure::execution(effect, error, unknown).map(Err),
    };
    let last_claim = match deliverable(effect, budget, &record, unknown)? {
        Ok(claim) => claim,
        Err(failure) => return Ok(Err(failure)),
    };
    subscription.sequence = subscription
        .sequence
        .checked_add(1)
        .ok_or(io::ErrorKind::InvalidData)?;
    write_multiplex_message(
        writer,
        &MultiplexMessage::StreamFrame {
            stream_id,
            sequence: NonZeroU64::new(subscription.sequence).ok_or(io::ErrorKind::InvalidData)?,
            kind: StreamFrameKind::Snapshot,
            record: record.clone(),
        },
    )?;
    subscription.continuation = fresh.continuation();
    subscription.more = ApplicationRequest::event_page(&record).0;
    subscription.last = record;
    subscription.last_claim = last_claim;
    subscription.observed = observed;
    Ok(Ok(()))
}

pub(super) struct PrefixedStream<'a, S> {
    pub(super) prefix: Cursor<Vec<u8>>,
    pub(super) stream: &'a mut S,
}
impl<S: Read> Read for PrefixedStream<'_, S> {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        if self.prefix.position() < self.prefix.get_ref().len() as u64 {
            self.prefix.read(buffer)
        } else {
            self.stream.read(buffer)
        }
    }
}
impl<S: Write> Write for PrefixedStream<'_, S> {
    fn write(&mut self, buffer: &[u8]) -> io::Result<usize> {
        self.stream.write(buffer)
    }
    fn flush(&mut self) -> io::Result<()> {
        self.stream.flush()
    }
}

#[cfg(test)]
mod tests;
