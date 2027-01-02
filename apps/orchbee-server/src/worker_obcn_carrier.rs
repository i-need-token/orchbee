//! Owns one Worker wire with bounded priority admission, exact response validation, and explicit
//! queued versus uncertain-delivery failures. The Worker answers in order, so each answer belongs
//! to the oldest request written and not yet answered: one request at a time on this computer's
//! wire, and up to twelve on a remote node's, so link round trips overlap; the low and idle lanes
//! hold at most four of them, which leaves room for input behind a terminal's frame feedback. The
//! pieces of files go when nothing else may, and only so many ahead that they hardly hold input
//! back. A late, invalid, or mismatched reply fails only its own request; only lost framing or a
//! failed transport ends the wire. Nothing is written while the Worker owes a reply that missed its
//! window, so after a timeout the wire waits for the late replies and queued requests fail
//! unwritten once their window passes. Handles submit work without owning the socket, and the
//! carrier does not authorize product operations or replay effects.

use orchbee_local_ipc::AsLocalIo;
use orchbee_local_ipc::LocalStream as UnixStream;
use std::{
    collections::VecDeque,
    fmt,
    io::{self, Read, Write},
    num::NonZeroU64,
    sync::{
        Arc, Condvar, Mutex, MutexGuard,
        atomic::{AtomicBool, Ordering},
        mpsc::{self, Receiver, SyncSender},
    },
    time::{Duration, Instant},
};

use orchbee_capability_node_protocol::{
    AuthorizedTerminalLaunch, AuthorizedTerminalStart, CapabilityNodeMessage, FRAME_MAGIC,
    ProtocolError, ReadMessageError, TerminalCwdValidationRequest, TerminalCwdValidationResult,
    TerminalLaunchResult, TerminalOperationAuthorization, TerminalStartResult,
    TerminalViewerRecordPushed, TerminalViewerRecordReady, WorktreeJobRequest, WorktreeJobResult,
    encode_message, read_framed_message,
};
use orchbee_local_ipc::{PollFd, PollFlags, PollTimeout, poll};
use orchbee_local_worker_protocol::WorkerId;
use orchbee_workbench_protocol::PresentationLaunchProgram;

use crate::{terminal_titles::TerminalTitles, viewer_ready::ViewerReadyRoutes};

mod answers;
mod file_pace;
pub(crate) use file_pace::FILE_PIECE_BYTES;
use file_pace::{CHUNK_PIECES, FilePace};
mod lifecycle;
pub(crate) use lifecycle::PendingLifecycleResult;
#[cfg(any(windows, test))]
mod handoff;
mod reply_key;
use reply_key::ReplyKey;
mod wire_end;
pub(crate) use wire_end::WorkerWireEnd;

const HIGH_LANE_CAPACITY: usize = 8;
const LOW_LANE_CAPACITY: usize = 8;
/// A pushed viewer's frame feedback waits in the low lane past that lane's capacity, since the
/// Worker bounds it: each such viewer has at most `PUSHED_FRAMES_AHEAD` frames ahead and one more
/// outside. Past this many, feedback is backpressure as well.
const LOW_LANE_FEEDBACK_CAPACITY: usize = 512;
/// Eight full chunks of files, each from another Client or window.
const FILE_LANE_CAPACITY: usize = 8 * CHUNK_PIECES;
const HIGH_LANE_BURST_LIMIT: usize = 4;
const OPERATION_IO_TIMEOUT: Duration = Duration::from_secs(2);
/// How long a Worker has to answer a written request, a terminal's launch or start among them.
pub(crate) const WORKER_RESPONSE_BUDGET: Duration = Duration::from_secs(20);
// Queue changes and Worker bytes both end an idle wait, so this bounds only a missed wake.
const OWNER_POLL_INTERVAL: Duration = Duration::from_millis(250);
// Without a wake channel, an idle wait must still notice a queued request promptly.
const UNWOKEN_OWNER_POLL_INTERVAL: Duration = Duration::from_millis(2);
// A shutdown may spend its whole budget before it answers; its reply wait adds this margin.
const SHUTDOWN_REPLY_MARGIN: Duration = Duration::from_secs(5);
// A Worker answers in order, so a reply to an older failed request has almost surely been dropped
// or will never come; the bound keeps the remembered keys small.
const ABANDONED_REQUEST_LIMIT: usize = 8;
/// The largest request written behind others. Those behind the oldest wait in the link's buffers
/// while the Worker serves it, so only small ones go there; a larger one waits for an empty window,
/// when the Worker reads as it is written.
const PIPELINED_REQUEST_BYTES: usize = 64 * 1024;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum WorkerOperationRequest {
    #[cfg(any(windows, test))]
    Handoff(orchbee_capability_node_protocol::WorkerHandoffRequest),
    Shutdown(orchbee_capability_node_protocol::WorkerShutdownRequest),
    CwdValidation(TerminalCwdValidationRequest),
    Lifecycle(orchbee_capability_node_protocol::TerminalLifecycleRequest),
    Control(orchbee_capability_node_protocol::TerminalControlRequest),
    Launch(AuthorizedTerminalLaunch),
    Start(AuthorizedTerminalStart),
    Viewer(orchbee_capability_node_protocol::TerminalViewerRequest),
    GraphicsDecode(orchbee_capability_node_protocol::TerminalGraphicsDecodeRequest),
    Send(orchbee_capability_node_protocol::TerminalSendRequest),
    WorktreeJob(WorktreeJobRequest),
    PluginJob(orchbee_capability_node_protocol::PluginJobRequest),
    AgentIntegrationJob(orchbee_capability_node_protocol::AgentIntegrationJobRequest),
    AgentProbeJob(orchbee_capability_node_protocol::AgentProbeJobRequest),
    /// The start or end of the generation's one `orchbee-files` process.
    FilesProcess(orchbee_capability_node_protocol::FilesProcessRequest),
    WorktreeMutation(orchbee_capability_node_protocol::WorktreeMutationRequest),
    // The Server drain pump admits drains through admit_agent_drain.
    AgentDrain(orchbee_capability_node_protocol::AgentDrainRequest),
    Titles(orchbee_capability_node_protocol::TerminalTitlesRequest),
    TitleChanges(orchbee_capability_node_protocol::TerminalTitleChangesRequest),
    HostQuery(orchbee_capability_node_protocol::HostQueryRequest),
    /// One page of a replacement Worker's adoption of its Host, its first request.
    AdoptHost(orchbee_capability_node_protocol::AdoptHostRequest),
    /// One turn of a replacement's moves of terminals from older Hosts into its own.
    MoveTurn(orchbee_capability_node_protocol::TerminalMoveTurnRequest),
    /// One piece of a file the Worker stores on its machine for a terminal there.
    FileStage(orchbee_capability_node_protocol::TerminalFileStageRequest),
    /// One exchange with the process table of a Terminal Host the Worker serves.
    HostProcesses(orchbee_capability_node_protocol::HostProcessesRequest),
}

#[cfg(any(windows, test))]
impl From<orchbee_capability_node_protocol::WorkerHandoffRequest> for WorkerOperationRequest {
    fn from(request: orchbee_capability_node_protocol::WorkerHandoffRequest) -> Self {
        Self::Handoff(request)
    }
}

impl WorkerOperationRequest {
    const fn worker(
        &self,
    ) -> (
        orchbee_capability_node_protocol::WorkerId,
        orchbee_capability_node_protocol::WorkerGeneration,
    ) {
        match self {
            #[cfg(any(windows, test))]
            Self::Handoff(request) => (request.worker_id, request.worker_generation),
            Self::Shutdown(request) => (request.worker_id, request.worker_generation),
            Self::CwdValidation(request) => (request.worker_id, request.worker_generation),
            Self::Lifecycle(request) => (
                request.authorization.worker_id,
                request.authorization.worker_generation,
            ),
            Self::Control(request) => (request.worker_id, request.worker_generation),
            Self::Launch(request) => (
                request.authorization().worker_id(),
                request.authorization().worker_generation(),
            ),
            Self::Start(request) => (
                request.authorization().worker_id(),
                request.authorization().worker_generation(),
            ),
            Self::GraphicsDecode(request) => (request.worker_id, request.worker_generation),
            Self::Viewer(request) => (request.worker_id, request.worker_generation),
            Self::Send(request) => (request.worker_id, request.worker_generation),
            Self::WorktreeJob(request) => (request.worker_id, request.worker_generation),
            Self::PluginJob(request) => (request.worker_id, request.worker_generation),
            Self::AgentIntegrationJob(request) => (request.worker_id, request.worker_generation),
            Self::AgentProbeJob(request) => (request.worker_id, request.worker_generation),
            Self::FilesProcess(request) => (request.worker_id, request.worker_generation),
            Self::WorktreeMutation(request) => (request.worker_id, request.worker_generation),
            Self::AgentDrain(request) => (request.worker_id, request.worker_generation),
            Self::Titles(request) => (request.worker_id, request.worker_generation),
            Self::TitleChanges(request) => (request.worker_id, request.worker_generation),
            Self::HostQuery(request) => (request.worker_id, request.worker_generation),
            Self::AdoptHost(request) => (request.key().worker_id, request.key().worker_generation),
            Self::MoveTurn(request) => (request.worker_id, request.worker_generation),
            Self::FileStage(request) => (request.worker_id, request.worker_generation),
            Self::HostProcesses(request) => (request.worker_id, request.worker_generation),
        }
    }

    /// A handoff holds the admission fence and a shutdown ends the generation, so a failed one
    /// retires the wire; every other failed request ends alone.
    const fn ends_wire_on_failure(&self) -> bool {
        match self {
            #[cfg(any(windows, test))]
            Self::Handoff(_) => true,
            Self::Shutdown(_) => true,
            _ => false,
        }
    }

    /// A handoff fences admission and a shutdown ends the generation, so each is written into an
    /// empty window and nothing is written behind it until it is answered.
    const fn written_alone(&self) -> bool {
        match self {
            #[cfg(any(windows, test))]
            Self::Handoff(_) => true,
            Self::Shutdown(_) => true,
            _ => false,
        }
    }

    const fn lane(&self) -> RequestLane {
        match self {
            #[cfg(any(windows, test))]
            Self::Handoff(_) => RequestLane::High,
            Self::AgentDrain(_) | Self::Titles(_) | Self::HostQuery(_) => RequestLane::Low,
            Self::Viewer(_) | Self::GraphicsDecode(_) | Self::AgentProbeJob(_) => RequestLane::Low,
            Self::TitleChanges(_) => RequestLane::Idle,
            // A move holds every request queued behind it, so it never goes ahead of a person's.
            Self::MoveTurn(_) => RequestLane::Low,
            // What runs in the terminals never goes ahead of what a person types into one.
            Self::HostProcesses(_) => RequestLane::Low,
            // A long transfer never holds what a terminal takes or shows.
            Self::FileStage(_) => RequestLane::File,
            Self::Shutdown(_) | Self::AdoptHost(_) => RequestLane::High,
            Self::CwdValidation(_)
            | Self::Lifecycle(_)
            | Self::Control(_)
            | Self::Launch(_)
            | Self::Start(_)
            | Self::Send(_)
            | Self::PluginJob(_)
            | Self::AgentIntegrationJob(_)
            | Self::FilesProcess(_)
            | Self::WorktreeJob(_)
            | Self::WorktreeMutation(_) => RequestLane::High,
        }
    }

    fn message(&self) -> CapabilityNodeMessage {
        match self {
            #[cfg(any(windows, test))]
            Self::Handoff(request) => CapabilityNodeMessage::WorkerHandoffRequest(*request),
            Self::Shutdown(request) => CapabilityNodeMessage::WorkerShutdownRequest(*request),
            Self::CwdValidation(request) => {
                CapabilityNodeMessage::TerminalCwdValidationRequest(request.clone())
            }
            Self::Lifecycle(request) => CapabilityNodeMessage::TerminalLifecycleRequest(*request),
            Self::Control(request) => {
                CapabilityNodeMessage::TerminalControlRequest(request.clone())
            }
            Self::Launch(request) => {
                CapabilityNodeMessage::AuthorizedTerminalLaunch(request.clone())
            }
            Self::Start(request) => CapabilityNodeMessage::AuthorizedTerminalStart(*request),
            Self::GraphicsDecode(request) => {
                CapabilityNodeMessage::TerminalGraphicsDecodeRequest(request.clone())
            }
            Self::Viewer(request) => CapabilityNodeMessage::TerminalViewerRequest(*request),
            Self::Send(request) => CapabilityNodeMessage::TerminalSendRequest(request.clone()),
            Self::PluginJob(request) => CapabilityNodeMessage::PluginJobRequest(request.clone()),
            Self::AgentIntegrationJob(request) => {
                CapabilityNodeMessage::AgentIntegrationJobRequest(request.clone())
            }
            Self::AgentProbeJob(request) => {
                CapabilityNodeMessage::AgentProbeJobRequest(request.clone())
            }
            Self::FilesProcess(request) => {
                CapabilityNodeMessage::FilesProcessRequest(request.clone())
            }
            Self::WorktreeMutation(request) => {
                CapabilityNodeMessage::WorktreeMutationRequest(request.clone())
            }
            Self::WorktreeJob(request) => {
                CapabilityNodeMessage::WorktreeJobRequest(request.clone())
            }
            Self::AgentDrain(request) => CapabilityNodeMessage::AgentDrainRequest(*request),
            Self::Titles(request) => CapabilityNodeMessage::TerminalTitlesRequest(request.clone()),
            Self::TitleChanges(request) => {
                CapabilityNodeMessage::TerminalTitleChangesRequest(*request)
            }
            Self::HostQuery(request) => CapabilityNodeMessage::HostQueryRequest(*request),
            Self::AdoptHost(request) => CapabilityNodeMessage::AdoptHostRequest(request.clone()),
            Self::MoveTurn(request) => CapabilityNodeMessage::TerminalMoveTurnRequest(*request),
            Self::FileStage(request) => {
                CapabilityNodeMessage::TerminalFileStageRequest(request.clone())
            }
            Self::HostProcesses(request) => {
                CapabilityNodeMessage::HostProcessesRequest(request.clone())
            }
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum WorkerOperationResult {
    #[cfg(any(windows, test))]
    Handoff(orchbee_capability_node_protocol::WorkerHandoffResult),
    Shutdown(orchbee_capability_node_protocol::WorkerShutdownResult),
    CwdValidation(TerminalCwdValidationResult),
    Lifecycle(orchbee_capability_node_protocol::TerminalLifecycleResult),
    Control(orchbee_capability_node_protocol::TerminalControlResult),
    Launch(TerminalLaunchResult),
    Start(TerminalStartResult),
    Viewer(orchbee_capability_node_protocol::TerminalViewerResult),
    Send(orchbee_capability_node_protocol::TerminalSendResult),
    WorktreeJob(WorktreeJobResult),
    PluginJob(orchbee_capability_node_protocol::PluginJobResult),
    AgentIntegrationJob(orchbee_capability_node_protocol::AgentIntegrationJobResult),
    AgentProbeJob(orchbee_capability_node_protocol::AgentProbeJobResult),
    FilesProcess(orchbee_capability_node_protocol::FilesProcessResult),
    WorktreeMutation(orchbee_capability_node_protocol::WorktreeMutationResult),
    // Constructed by the Server drain pump's reply path.
    AgentDrain(orchbee_capability_node_protocol::AgentDrainReply),
    Titles(orchbee_capability_node_protocol::TerminalTitlesResult),
    TitleChanges(orchbee_capability_node_protocol::TerminalTitleChangesResult),
    HostQuery(orchbee_capability_node_protocol::HostQueryResult),
    AdoptHost(orchbee_capability_node_protocol::AdoptHostResult),
    MoveTurn(orchbee_capability_node_protocol::TerminalMoveTurnResult),
    FileStage(orchbee_capability_node_protocol::TerminalFileStageResult),
    HostProcesses(orchbee_capability_node_protocol::HostProcessesResult),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum WorkerTransportFailure {
    TimedOut,
    Closed,
    UnexpectedPeerData,
    Io(io::ErrorKind),
}

impl fmt::Display for WorkerTransportFailure {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::TimedOut => formatter.write_str("Worker carrier I/O timed out"),
            Self::Closed => formatter.write_str("Worker carrier connection closed"),
            Self::UnexpectedPeerData => {
                formatter.write_str("Worker sent data without an outstanding request")
            }
            Self::Io(kind) => write!(formatter, "Worker carrier I/O failed with {kind:?}"),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum WorkerResponseFailure {
    TimedOut,
    Disconnected,
    CarrierStopped,
    Io(io::ErrorKind),
    InvalidFrame(ProtocolError),
    WrongDirection,
    WrongResultKind,
    MismatchedCorrelation,
    MismatchedAuthorization,
    MismatchedTarget,
}

impl fmt::Display for WorkerResponseFailure {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::TimedOut => formatter.write_str("Worker result timed out"),
            Self::Disconnected => formatter.write_str("Worker disconnected before its result"),
            Self::CarrierStopped => {
                formatter.write_str("Worker carrier stopped before reporting completion")
            }
            Self::Io(kind) => write!(formatter, "Worker result read failed with {kind:?}"),
            Self::InvalidFrame(error) => write!(formatter, "invalid Worker result frame: {error}"),
            Self::WrongDirection => formatter.write_str("Worker sent a Server-to-Worker message"),
            Self::WrongResultKind => formatter.write_str("Worker sent the wrong result kind"),
            Self::MismatchedCorrelation => {
                formatter.write_str("Worker result operation correlation did not match")
            }
            Self::MismatchedAuthorization => {
                formatter.write_str("Worker result authorization echo did not match")
            }
            Self::MismatchedTarget => formatter.write_str("Worker result target did not match"),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum WorkerRequestError {
    Unavailable,
    Backpressure,
    WrongWorker,
    WrongGeneration,
    InvalidRequest(ProtocolError),
    NotDelivered(WorkerTransportFailure),
    PostDeliveryOutcomeUnknown(WorkerResponseFailure),
    /// The Worker answered that it does not serve this request, on its platform, before its first
    /// Launch, or because it refused the request before any effect, and did nothing for it. A
    /// caller treats it as not delivered.
    Declined,
}

impl fmt::Display for WorkerRequestError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unavailable => formatter.write_str("Worker carrier is unavailable"),
            Self::Backpressure => formatter.write_str("Worker request queue is full"),
            Self::WrongWorker => formatter.write_str("request targets a different Worker"),
            Self::WrongGeneration => formatter.write_str("request targets a different generation"),
            Self::InvalidRequest(error) => write!(formatter, "invalid Worker request: {error}"),
            Self::NotDelivered(error) => {
                write!(formatter, "Worker request was not delivered: {error}")
            }
            Self::PostDeliveryOutcomeUnknown(error) => {
                write!(
                    formatter,
                    "Worker request completed its carrier write, but its operation outcome is unknown: {error}"
                )
            }
            Self::Declined => formatter.write_str("Worker does not serve this request"),
        }
    }
}

impl std::error::Error for WorkerRequestError {}

#[derive(Debug)]
pub(crate) struct WorkerRequestHandle {
    active: Arc<AtomicBool>,
    generation: NonZeroU64,
    queue: Arc<CarrierQueue>,
    worker_id: WorkerId,
    /// The System shell file name this handle's Worker generation reported in its hello.
    system_shell: Option<PresentationLaunchProgram>,
    /// How long a connection-cleanup caller waits: the wire's response window.
    cleanup_window: Duration,
    /// Whether a piece of a file takes one of the wire's places.
    piece_place: WindowPlace,
}

impl Clone for WorkerRequestHandle {
    fn clone(&self) -> Self {
        self.queue.handle_opened();
        Self {
            active: Arc::clone(&self.active),
            generation: self.generation,
            queue: Arc::clone(&self.queue),
            worker_id: self.worker_id,
            system_shell: self.system_shell.clone(),
            cleanup_window: self.cleanup_window,
            piece_place: self.piece_place,
        }
    }
}

impl Drop for WorkerRequestHandle {
    fn drop(&mut self) {
        self.queue.handle_closed();
    }
}

impl WorkerRequestHandle {
    pub(crate) fn validate_terminal_cwd(
        &self,
        request: TerminalCwdValidationRequest,
    ) -> Result<TerminalCwdValidationResult, WorkerRequestError> {
        let result = self.submit(
            WorkerOperationRequest::CwdValidation(request),
            Admission::Try,
        )?;
        let WorkerOperationResult::CwdValidation(result) = result else {
            unreachable!("cwd validation request returned another operation result");
        };
        Ok(result)
    }

    pub(crate) fn request(
        &self,
        request: WorkerOperationRequest,
    ) -> Result<WorkerOperationResult, WorkerRequestError> {
        self.submit(request, Admission::Try)
    }

    /// Waits for `request`'s result as [`request`](Self::request) does, after `effect` has seen it
    /// on the wire owner's thread.
    pub(crate) fn request_with_effect(
        &self,
        request: WorkerOperationRequest,
        effect: CompletionEffect,
    ) -> Result<WorkerOperationResult, WorkerRequestError> {
        self.admit_with(request, Admission::Try, Some(effect))?
            .recv()
    }

    /// Admits a request of the Server's own and returns without waiting: only `effect` sees its
    /// result, on the wire owner's thread. An admission failure is returned instead, and `effect`
    /// never runs.
    pub(crate) fn request_in_background(
        &self,
        request: WorkerOperationRequest,
        effect: CompletionEffect,
    ) -> Result<(), WorkerRequestError> {
        self.admit_with(request, Admission::Try, Some(effect))
            .map(drop)
    }

    /// Admits a request of the Session's own observation of a remote node's terminal. Its
    /// requester looks for the answer and may stop looking: the wire owner still validates and
    /// consumes a later one. `answered` runs, on the wire owner's thread, once the exchange has the
    /// answer or none can come any more; it must not block. Admission never waits.
    pub(crate) fn admit_observation(
        &self,
        request: orchbee_capability_node_protocol::TerminalViewerRequest,
        answered: Option<Arc<dyn Fn() + Send + Sync>>,
    ) -> Result<PendingExchange, WorkerRequestError> {
        let request = WorkerOperationRequest::Viewer(request);
        let lane = request.lane();
        let unheard = CompletionEffect::new(|_| {});
        let (mut pending, exchange) = self.prepare(request, Admission::Try, Some(unheard))?;
        pending._settled = answered.map(lifecycle::SettledNotice);
        self.admitted(self.queue.try_admit(lane, pending))
            .map(|()| exchange)
    }

    /// Admits a pushed viewer's frame feedback, which the Server has answered itself, and returns
    /// without waiting, as [`request_in_background`](Self::request_in_background) does. It keeps
    /// its order in the low lane, but takes no place in the window: the feedback of terminals that
    /// stream output would otherwise fill the low lane's share and cap every viewer's frames at the
    /// rate that share allows.
    pub(crate) fn feedback_in_background(
        &self,
        request: WorkerOperationRequest,
        effect: CompletionEffect,
    ) -> Result<(), WorkerRequestError> {
        if !matches!(
            &request,
            WorkerOperationRequest::Viewer(viewer) if matches!(
                viewer.action,
                orchbee_capability_node_protocol::TerminalViewerAction::FrameApplied { .. }
                    | orchbee_capability_node_protocol::TerminalViewerAction::NeedSnapshot { .. }
            )
        ) {
            return Err(WorkerRequestError::InvalidRequest(
                ProtocolError::InvalidPayload,
            ));
        }
        self.admit_with(request, Admission::Feedback, Some(effect))
            .map(drop)
    }

    /// Admits the pieces of one chunk of a file, all of them or none, and returns without waiting,
    /// as [`request_in_background`](Self::request_in_background) does: the effect beside each sees
    /// its result. They go in this order once nothing else may be written.
    pub(crate) fn file_in_background(
        &self,
        pieces: impl IntoIterator<
            Item = (
                orchbee_capability_node_protocol::TerminalFileStageRequest,
                CompletionEffect,
            ),
        >,
    ) -> Result<(), WorkerRequestError> {
        let pieces = pieces
            .into_iter()
            .map(|(piece, effect)| {
                let request = WorkerOperationRequest::FileStage(piece);
                self.prepare(request, Admission::Try, Some(effect))
                    .map(|(pending, _exchange)| pending)
            })
            .collect::<Result<Vec<_>, _>>()?;
        self.admitted(self.queue.try_admit_file(pieces))
    }

    /// When a connection-cleanup caller starting now stops waiting: one response window, and no
    /// later than one window after the wire began to wait for an owed reply.
    pub(crate) fn cleanup_deadline(&self) -> Instant {
        self.queue.cleanup_deadline(self.cleanup_window)
    }

    /// Queues a controller Release ahead of later work and waits for its result until `deadline`.
    /// An elapsed wait leaves the Release queued: it is still written in order, its result is
    /// discarded, and nothing may resend it.
    pub(crate) fn cleanup_control(
        &self,
        request: orchbee_capability_node_protocol::TerminalControlRequest,
        deadline: Instant,
    ) -> ExchangeWait {
        if !matches!(
            request.action,
            orchbee_capability_node_protocol::TerminalControlAction::Release
        ) {
            return ExchangeWait::Ready(Box::new(Err(WorkerRequestError::InvalidRequest(
                ProtocolError::InvalidPayload,
            ))));
        }
        let started = Instant::now();
        let request = WorkerOperationRequest::Control(request);
        let kind = request.kind_token();
        let exchange = match self.admit(request, Admission::Cleanup(Some(deadline))) {
            Ok(exchange) => exchange,
            Err(error) => return ExchangeWait::Ready(Box::new(Err(error))),
        };
        let wait = exchange.recv_deadline(deadline);
        if matches!(wait, ExchangeWait::Elapsed) {
            record_unawaited_cleanup(kind, started);
        }
        wait
    }

    // Test flush markers take the same blocking high-lane admission as cleanup
    // producers so their response proves every earlier high-lane or waiter
    // predecessor left the queue; earlier low-lane requests may still be queued
    // when the marker dispatches — the D=4 rotation can interleave them.
    #[cfg(test)]
    pub(crate) fn blocking_admit_for_test(
        &self,
        request: WorkerOperationRequest,
    ) -> Result<WorkerOperationResult, WorkerRequestError> {
        self.submit(request, Admission::Cleanup(None))
    }

    fn submit(
        &self,
        request: WorkerOperationRequest,
        admission: Admission,
    ) -> Result<WorkerOperationResult, WorkerRequestError> {
        self.admit(request, admission)?.recv()
    }

    // The Server drain reader's admission seam: enqueue the typed
    // AgentDrain request on the LOW lane and hand back its exchange so the
    // caller can wait with its own bounded deadline instead of blocking
    // like submit.
    pub(crate) fn admit_agent_drain(
        &self,
        request: orchbee_capability_node_protocol::AgentDrainRequest,
    ) -> Result<PendingExchange, WorkerRequestError> {
        self.admit(WorkerOperationRequest::AgentDrain(request), Admission::Try)
    }

    /// Read-only discovery jobs retain their physical TTL and receipt in the
    /// Worker. A bounded Server reader may abandon this exchange; the wire owner
    /// still validates and consumes its late reply. Admission never waits.
    pub(crate) fn admit_worktree_job(
        &self,
        request: WorktreeJobRequest,
    ) -> Result<PendingExchange, WorkerRequestError> {
        self.admit(WorkerOperationRequest::WorktreeJob(request), Admission::Try)
    }

    /// A plugin-job read whose reader waits only until its own deadline, such as the count of
    /// background programs a `query` reply or a restart's `prepare` reads; the wire owner still
    /// validates and consumes a later result. Admission never waits.
    pub(crate) fn admit_plugin_job(
        &self,
        request: orchbee_capability_node_protocol::PluginJobRequest,
    ) -> Result<PendingExchange, WorkerRequestError> {
        self.admit(WorkerOperationRequest::PluginJob(request), Admission::Try)
    }

    /// The handshake `query` reader waits for its Hosts only until its reply is due; the wire
    /// owner still validates and consumes a later result. Admission never waits.
    pub(crate) fn admit_host_query(
        &self,
        request: orchbee_capability_node_protocol::HostQueryRequest,
    ) -> Result<PendingExchange, WorkerRequestError> {
        self.admit(WorkerOperationRequest::HostQuery(request), Admission::Try)
    }

    /// An exchange with a Host's process table, whose reader waits only until its own deadline;
    /// the wire owner still validates and consumes a later result. Admission never waits.
    pub(crate) fn admit_host_processes(
        &self,
        request: orchbee_capability_node_protocol::HostProcessesRequest,
    ) -> Result<PendingExchange, WorkerRequestError> {
        self.admit(
            WorkerOperationRequest::HostProcesses(request),
            Admission::Try,
        )
    }

    /// A title change read waits in the idle lane until no other request or admission waiter is
    /// queued, so it never goes ahead of input or a viewer poll. Admission never waits; a second
    /// outstanding read is backpressure. `answered` takes the result, so nobody waits for it.
    pub(crate) fn admit_title_changes(
        &self,
        request: orchbee_capability_node_protocol::TerminalTitleChangesRequest,
        answered: CompletionEffect,
    ) -> Result<PendingExchange, WorkerRequestError> {
        self.admit_with(
            WorkerOperationRequest::TitleChanges(request),
            Admission::Try,
            Some(answered),
        )
    }

    /// An Agent probe exchange waits in the low lane behind input and terminal effects. The
    /// catalog pump stops waiting when its lookup ends, its deadline passes or the Session stops;
    /// the wire owner still validates and consumes a later result. Admission never waits.
    pub(crate) fn admit_agent_probe(
        &self,
        request: orchbee_capability_node_protocol::AgentProbeJobRequest,
    ) -> Result<PendingExchange, WorkerRequestError> {
        self.admit(
            WorkerOperationRequest::AgentProbeJob(request),
            Admission::Try,
        )
    }

    /// The start or end of the generation's `orchbee-files` process, on the high lane. The File
    /// Bar's owner waits only until its own deadline; the wire owner still validates and consumes
    /// a later result. Admission never waits.
    pub(crate) fn admit_files_process(
        &self,
        request: orchbee_capability_node_protocol::FilesProcessRequest,
    ) -> Result<PendingExchange, WorkerRequestError> {
        self.admit(
            WorkerOperationRequest::FilesProcess(request),
            Admission::Try,
        )
    }

    /// Admit one request through the existing worker/generation fence and lane
    /// rules, returning the exchange that receives its result. Completion
    /// ownership is fixed by the admitted request kind and the admission.
    fn admit(
        &self,
        request: WorkerOperationRequest,
        admission: Admission,
    ) -> Result<PendingExchange, WorkerRequestError> {
        self.admit_with(request, admission, None)
    }

    fn admit_with(
        &self,
        request: WorkerOperationRequest,
        admission: Admission,
        effect: Option<CompletionEffect>,
    ) -> Result<PendingExchange, WorkerRequestError> {
        let (pending, exchange) = self.prepare(request, admission, effect)?;
        let admitted = match (&pending.request, admission) {
            #[cfg(any(windows, test))]
            (WorkerOperationRequest::Handoff(_), _) => self.queue.admit_handoff(pending),
            (WorkerOperationRequest::Shutdown(_), _) => self.queue.admit_shutdown(pending),
            (request, Admission::Try | Admission::Feedback) => {
                self.queue.try_admit(request.lane(), pending)
            }
            // A payload still waiting at the deadline stays queued; its result is the exchange's.
            (_, Admission::Cleanup(deadline)) => {
                match self.queue.block_admit_high(pending, deadline) {
                    BlockAdmit::Admitted | BlockAdmit::Waiting => AdmitOutcome::Admitted,
                    BlockAdmit::Closed => AdmitOutcome::Closed,
                }
            }
        };
        self.admitted(admitted).map(|()| exchange)
    }

    /// Checks `request` against this handle's Worker and makes it ready for the queue, with the
    /// exchange that receives its result.
    fn prepare(
        &self,
        request: WorkerOperationRequest,
        admission: Admission,
        effect: Option<CompletionEffect>,
    ) -> Result<(PendingRequest, PendingExchange), WorkerRequestError> {
        if !self.is_active() {
            return Err(WorkerRequestError::Unavailable);
        }
        let (worker_id, generation) = request.worker();
        if worker_id.as_bytes() != self.worker_id.as_bytes() {
            return Err(WorkerRequestError::WrongWorker);
        }
        if generation.get() != self.generation.get() {
            return Err(WorkerRequestError::WrongGeneration);
        }
        let encoded =
            encode_message(&request.message()).map_err(WorkerRequestError::InvalidRequest)?;
        let (completion, result) = mpsc::sync_channel(1);
        let complete_write = Arc::new(AtomicBool::new(false));
        let place = match (admission, &request) {
            (Admission::Feedback, _) => WindowPlace::Outside,
            (_, WorkerOperationRequest::FileStage(_)) => self.piece_place,
            (Admission::Try | Admission::Cleanup(_), _) => WindowPlace::Taken,
        };
        let pending = match (admission, effect) {
            (Admission::Try | Admission::Feedback, Some(effect)) => PendingRequest {
                completion: CompletionDelivery::Effect(effect, completion),
                complete_write: Arc::clone(&complete_write),
                encoded,
                request,
                wait: UnwrittenWait::Since(Instant::now()),
                place,
                _settled: None,
            },
            (Admission::Try | Admission::Feedback, None) => PendingRequest {
                completion: CompletionDelivery::for_request(&request, completion),
                complete_write: Arc::clone(&complete_write),
                encoded,
                request,
                wait: UnwrittenWait::Since(Instant::now()),
                place,
                _settled: None,
            },
            // A cleanup caller may stop waiting while its request stays queued.
            (Admission::Cleanup(_), _) => PendingRequest {
                completion: CompletionDelivery::Discardable(completion),
                complete_write: Arc::clone(&complete_write),
                encoded,
                request,
                wait: UnwrittenWait::Cleanup,
                place,
                _settled: None,
            },
        };
        Ok((
            pending,
            PendingExchange {
                result,
                complete_write,
            },
        ))
    }

    /// What the queue's answer to an admission means for its requester.
    fn admitted(&self, outcome: AdmitOutcome) -> Result<(), WorkerRequestError> {
        match outcome {
            AdmitOutcome::Admitted => Ok(()),
            AdmitOutcome::Full if self.is_active() => Err(WorkerRequestError::Backpressure),
            AdmitOutcome::Full | AdmitOutcome::Closed => Err(WorkerRequestError::Unavailable),
        }
    }

    // The retiring Client handler retains its bounded Session slot until the existing queue admits
    // this one cleanup or its window passes; a payload still waiting then stays queued and is
    // written in order. No shared service lock is held.
    pub(crate) fn enqueue_detach(
        &self,
        request: orchbee_capability_node_protocol::TerminalViewerRequest,
    ) {
        if !self.is_active()
            || !matches!(
                request.action,
                orchbee_capability_node_protocol::TerminalViewerAction::Detach
            )
            || request.worker_id.as_bytes() != self.worker_id.as_bytes()
            || request.worker_generation.get() != self.generation.get()
        {
            return;
        }
        let request = WorkerOperationRequest::Viewer(request);
        let Ok(encoded) = encode_message(&request.message()) else {
            return;
        };
        let started = Instant::now();
        let kind = request.kind_token();
        let admitted = self.queue.block_admit_high(
            PendingRequest {
                completion: CompletionDelivery::Detached,
                complete_write: Arc::new(AtomicBool::new(false)),
                encoded,
                request,
                wait: UnwrittenWait::Cleanup,
                place: WindowPlace::Taken,
                _settled: None,
            },
            Some(self.cleanup_deadline()),
        );
        if admitted == BlockAdmit::Waiting {
            record_unawaited_cleanup(kind, started);
        }
    }

    pub(crate) fn generation(&self) -> NonZeroU64 {
        self.generation
    }

    pub(crate) fn worker_id(&self) -> WorkerId {
        self.worker_id
    }

    /// The System shell file name this handle's generation reported, which names that
    /// generation's default launches.
    pub(crate) fn system_shell(&self) -> Option<&PresentationLaunchProgram> {
        self.system_shell.as_ref()
    }

    /// Attaches the System shell its generation reported. The registry calls this only after it
    /// has matched the carrier to that admitted generation.
    pub(crate) fn with_system_shell(
        mut self,
        system_shell: Option<PresentationLaunchProgram>,
    ) -> Self {
        self.system_shell = system_shell;
        self
    }

    pub(crate) fn is_active(&self) -> bool {
        self.active.load(Ordering::Acquire)
    }
}

/// Who owns the completion delivery for one admitted request. A Required
/// result must reach a live receiver or the carrier dies; a Discardable
/// result may be consumed and dropped when its bounded Server waiter abandoned
/// the wait, keeping healthy carrier traffic alive. Discovery physical jobs and
/// their TTL remain Worker-owned. Detached requests carry
/// no receiver at all.
#[derive(Debug)]
enum CompletionDelivery {
    Required(SyncSender<Result<WorkerOperationResult, WorkerRequestError>>),
    Discardable(SyncSender<Result<WorkerOperationResult, WorkerRequestError>>),
    Detached,
    /// The effect sees the result first; a requester still waiting then receives it, and one that
    /// left discards it, since the effect already took what the Server needs.
    Effect(
        CompletionEffect,
        SyncSender<Result<WorkerOperationResult, WorkerRequestError>>,
    ),
}

/// What the Server does with a request's result on the wire owner's thread, before the owner reads
/// the Worker's next frame, so it orders with everything the Worker sends after that result. It
/// may take what it keeps out of the result, and must not wait on the wire.
pub(crate) struct CompletionEffect(Box<dyn FnOnce(&mut RequestResult) + Send>);

/// One request's result, as its requester receives it.
type RequestResult = Result<WorkerOperationResult, WorkerRequestError>;

impl CompletionEffect {
    pub(crate) fn new(effect: impl FnOnce(&mut RequestResult) + Send + 'static) -> Self {
        Self(Box::new(effect))
    }
}

impl fmt::Debug for CompletionEffect {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("CompletionEffect")
    }
}

/// How a request enters the queue.
#[derive(Clone, Copy, Debug)]
enum Admission {
    /// Into its own lane at once; a full lane is backpressure.
    Try,
    /// A pushed viewer's frame feedback: into the low lane at once, past that lane's capacity, to
    /// be written without a place in the window.
    Feedback,
    /// Connection cleanup: FIFO into the high lane ahead of later try-admissions, waiting for a
    /// slot until the deadline when there is one, with discardable completion.
    Cleanup(Option<Instant>),
}

/// Where a blocking high-lane admission left its payload.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum BlockAdmit {
    Admitted,
    /// The deadline passed first; the payload stays queued as a waiter and is written in order.
    Waiting,
    /// The queue refused it, or drained it while it waited.
    Closed,
}

/// Records a connection cleanup whose caller stopped waiting while it stayed queued.
fn record_unawaited_cleanup(kind: &'static str, started: Instant) {
    crate::fault_records::worker_request_failed(
        kind,
        "unawaited.timed-out",
        "none",
        started.elapsed(),
    );
}

impl CompletionDelivery {
    /// Completion ownership is derived from the admitted request kind, never
    /// chosen by the caller: typed AgentDrain, read-only WorktreeJob, HostQuery, Agent probe,
    /// title change, process table and `orchbee-files` requests and the count of running programs
    /// get discardable completion, since the process a start whose waiter left created is ended by
    /// the link it never makes and the next read shows what an end did; effects still require a
    /// live receiver.
    /// Connection cleanup admission chooses discardable completion instead, because its caller
    /// stops waiting after one window.
    fn for_request(
        request: &WorkerOperationRequest,
        completion: SyncSender<Result<WorkerOperationResult, WorkerRequestError>>,
    ) -> Self {
        match request {
            WorkerOperationRequest::AgentDrain(_)
            | WorkerOperationRequest::WorktreeJob(_)
            | WorkerOperationRequest::HostQuery(_)
            | WorkerOperationRequest::HostProcesses(_)
            | WorkerOperationRequest::AgentProbeJob(_)
            | WorkerOperationRequest::FilesProcess(_)
            | WorkerOperationRequest::TitleChanges(_) => Self::Discardable(completion),
            WorkerOperationRequest::PluginJob(request)
                if matches!(
                    request.action,
                    orchbee_capability_node_protocol::PluginJobAction::Running
                ) =>
            {
                Self::Discardable(completion)
            }
            _ => Self::Required(completion),
        }
    }
}

#[derive(Debug)]
struct PendingRequest {
    completion: CompletionDelivery,
    complete_write: Arc<AtomicBool>,
    encoded: Vec<u8>,
    request: WorkerOperationRequest,
    wait: UnwrittenWait,
    place: WindowPlace,
    /// Dropped after `completion`, so the requester it tells finds its answer there.
    _settled: Option<lifecycle::SettledNotice>,
}

/// Whether a request holds one of the window's places from its write until its answer.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum WindowPlace {
    /// It does, and from the low or idle lane one of their share as well.
    Taken,
    /// It does not, and its few bytes wait in the link's buffers beside the window's: a pushed
    /// viewer's frame feedback, which the frames its Worker sends ahead bound, and on a node's wire
    /// a piece of a file, which [`FilePace`] bounds.
    Outside,
}

/// How long a queued request may stay unwritten while the Worker still owes an earlier reply.
#[derive(Clone, Copy, Debug)]
enum UnwrittenWait {
    /// Admitted at this instant; it fails before delivery once its window has passed.
    Since(Instant),
    /// Connection cleanup, which nothing retries, waits for the wire however long it is held.
    Cleanup,
}

impl PendingRequest {
    /// When this request may no longer be written while a reply is owed: its own window from
    /// admission, and never later than one response window after the wire began to wait.
    fn unwritten_deadline(
        &self,
        owed_since: Instant,
        response_timeout: Duration,
    ) -> Option<Instant> {
        let UnwrittenWait::Since(admitted) = self.wait else {
            return None;
        };
        let window = match &self.request {
            WorkerOperationRequest::Shutdown(request) => {
                Duration::from_millis(u64::from(request.budget.milliseconds()))
            }
            _ => response_timeout,
        };
        match (
            admitted.checked_add(window),
            owed_since.checked_add(response_timeout),
        ) {
            (Some(own), Some(held)) => Some(own.min(held)),
            (own, held) => own.or(held),
        }
    }

    /// Whether it may be written behind requests not yet answered: a small one that is not written
    /// alone.
    fn pipelines(&self) -> bool {
        !self.request.written_alone() && self.encoded.len() <= PIPELINED_REQUEST_BYTES
    }
}

/// How long the Worker has to answer `request` once it is the oldest written: the response window,
/// or a shutdown's own budget and a margin when that is longer.
fn response_window(request: &WorkerOperationRequest, response_timeout: Duration) -> Duration {
    match request {
        WorkerOperationRequest::Shutdown(request) => response_timeout.max(
            Duration::from_millis(u64::from(request.budget.milliseconds())) + SHUTDOWN_REPLY_MARGIN,
        ),
        _ => response_timeout,
    }
}

/// One admitted exchange handed back to the requester: exactly one result
/// receiver plus the shared complete-write marker used to classify a lost
/// completion channel.
#[derive(Debug)]
pub(crate) struct PendingExchange {
    result: Receiver<Result<WorkerOperationResult, WorkerRequestError>>,
    complete_write: Arc<AtomicBool>,
}

impl PendingExchange {
    /// Blocking wait used by `submit`: preserves the existing result mapping
    /// where a lost channel before a complete write is Unavailable and a lost
    /// channel after it leaves the post-delivery outcome unknown.
    fn recv(self) -> Result<WorkerOperationResult, WorkerRequestError> {
        match self.result.recv() {
            Ok(result) => result,
            Err(_disconnected) if self.complete_write.load(Ordering::Acquire) => {
                Err(WorkerRequestError::PostDeliveryOutcomeUnknown(
                    WorkerResponseFailure::CarrierStopped,
                ))
            }
            Err(_disconnected) => Err(WorkerRequestError::Unavailable),
        }
    }

    /// Bounded wait against one absolute deadline. An elapsed wait leaves the
    /// attempt alive — the exchange may be waited again; only a lost channel
    /// is terminal and is classified by the complete-write marker exactly like
    /// the blocking wait.
    pub(crate) fn recv_deadline(&self, deadline: Instant) -> ExchangeWait {
        match self
            .result
            .recv_timeout(deadline.saturating_duration_since(Instant::now()))
        {
            Ok(result) => ExchangeWait::Ready(Box::new(result)),
            Err(mpsc::RecvTimeoutError::Timeout) => ExchangeWait::Elapsed,
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                ExchangeWait::Lost(if self.complete_write.load(Ordering::Acquire) {
                    WorkerRequestError::PostDeliveryOutcomeUnknown(
                        WorkerResponseFailure::CarrierStopped,
                    )
                } else {
                    WorkerRequestError::Unavailable
                })
            }
        }
    }
}

/// Outcome of one bounded wait on a pending exchange.
#[derive(Debug)]
pub(crate) enum ExchangeWait {
    Ready(Box<Result<WorkerOperationResult, WorkerRequestError>>),
    Elapsed,
    /// The typed cause of the loss. Discovery preserves transport-loss versus
    /// unavailable; preparation readers may fold both to PreparedUnavailable.
    Lost(WorkerRequestError),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum RequestLane {
    High,
    Low,
    /// Holds the one title change read its single reader keeps outstanding, dispatched only when
    /// the high and low lanes are empty.
    Idle,
    /// Holds the pieces of files, dispatched only when no other lane's request may be.
    File,
}

/// What the wire has room for beside its places.
#[derive(Clone, Copy, Debug)]
struct Room {
    /// The low and idle lanes' requests have not filled their share of the window.
    low: bool,
    /// Fewer pieces of files are written and unanswered than may be.
    file: bool,
}

impl Room {
    const ANY: Self = Self {
        low: true,
        file: true,
    };
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum AdmitOutcome {
    Admitted,
    Full,
    Closed,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum TakeNext {
    Closed,
    Dispatched(RequestLane),
    Idle,
}

// A blocked cleanup producer deposits its bounded payload here and waits until
// the wire owner transfers it into a freed high-lane slot under the queue lock.
// Deposit order is FIFO and waiters always precede later try-admissions.
#[derive(Debug)]
struct HighWaiter {
    admitted: Arc<AtomicBool>,
    request: PendingRequest,
}

#[derive(Debug)]
struct QueueState {
    closed: bool,
    stopping: bool,
    #[cfg(any(windows, test))]
    handoff: Option<handoff::Admission>,
    consecutive_high: usize,
    high: VecDeque<PendingRequest>,
    high_waiters: VecDeque<HighWaiter>,
    low: VecDeque<PendingRequest>,
    idle: Option<PendingRequest>,
    files: VecDeque<PendingRequest>,
    open_handles: usize,
    /// When the Worker began to owe a reply that missed its window; `None` while it owes none.
    held_since: Option<Instant>,
}

impl QueueState {
    /// The lane the next dispatch takes and its request. Waiters only queue behind a full high lane,
    /// so with both lanes empty the idle lane is next, and the files' lane once that is empty too.
    /// Without low `room` the low and idle lanes wait for the wire to answer one of theirs, unless a
    /// pushed viewer's feedback, which takes no room, is next in the low lane; the high lane, which
    /// takes none of their room, then goes past its burst limit, and a piece of a file, which has
    /// room of its own, goes past them.
    fn next_lane(&self, room: Room) -> Option<(RequestLane, &PendingRequest)> {
        if self.consecutive_high < HIGH_LANE_BURST_LIMIT
            && let Some(next) = self.high.front()
        {
            return Some((RequestLane::High, next));
        }
        if let Some(next) = self.low.front()
            && (room.low || next.place == WindowPlace::Outside)
        {
            return Some((RequestLane::Low, next));
        }
        if let Some(next) = self.high.front() {
            return Some((RequestLane::High, next));
        }
        if let Some(next) = &self.idle
            && room.low
        {
            return Some((RequestLane::Idle, next));
        }
        self.files
            .front()
            .filter(|_next| room.file)
            .map(|next| (RequestLane::File, next))
    }

    /// Takes the next request in dispatch order, with its lane, if `writable` admits it. One held
    /// back keeps its place, and nothing queued behind it goes ahead.
    fn dispatch_if(
        &mut self,
        room: Room,
        writable: impl FnOnce(&PendingRequest) -> bool,
    ) -> Option<(RequestLane, PendingRequest)> {
        let (lane, next) = self.next_lane(room)?;
        if !writable(next) {
            return None;
        }
        let pending = match lane {
            // Dispatch frees the popped lane slot immediately; the oldest high waiter
            // then occupies that freed tail slot before any new try-admission can.
            RequestLane::High => {
                let pending = self.high.pop_front()?;
                self.consecutive_high += 1;
                if let Some(waiter) = self.high_waiters.pop_front() {
                    self.high.push_back(waiter.request);
                    waiter.admitted.store(true, Ordering::Release);
                }
                pending
            }
            RequestLane::Low => {
                self.consecutive_high = 0;
                self.low.pop_front()?
            }
            RequestLane::Idle => self.idle.take()?,
            RequestLane::File => self.files.pop_front()?,
        };
        Some((lane, pending))
    }

    /// Whether the queue takes new requests: no handoff fences it, and it neither stops nor closed.
    fn admits(&self) -> bool {
        #[cfg(any(windows, test))]
        if self.handoff.is_some() {
            return false;
        }
        !self.closed && !self.stopping
    }

    /// Takes every queued request and admission waiter.
    fn drain_queued(&mut self) -> Vec<PendingRequest> {
        let mut drained = Vec::with_capacity(
            self.high.len()
                + self.low.len()
                + self.high_waiters.len()
                + usize::from(self.idle.is_some())
                + self.files.len(),
        );
        drained.extend(self.high.drain(..));
        drained.extend(self.low.drain(..));
        drained.extend(self.high_waiters.drain(..).map(|waiter| waiter.request));
        drained.extend(self.idle.take());
        drained.extend(self.files.drain(..));
        drained
    }
}

/// Lets a queue change end the wire owner's wait on the Worker stream.
#[derive(Debug)]
struct OwnerWake {
    reader: UnixStream,
    writer: UnixStream,
    pending: AtomicBool,
}

impl OwnerWake {
    fn new() -> io::Result<Self> {
        let (reader, writer) = UnixStream::pair()?;
        reader.set_nonblocking(true)?;
        writer.set_nonblocking(true)?;
        Ok(Self {
            reader,
            writer,
            pending: AtomicBool::new(false),
        })
    }

    fn signal(&self) {
        // A byte the owner has not drained already ends its wait.
        if !self.pending.swap(true, Ordering::AcqRel) {
            let _written = (&self.writer).write(&[1]);
        }
    }

    /// Reads before clearing, so `pending` always promises a byte: a signal during the read is seen
    /// by the owner's next queue inspection, and one after the clear leaves its own byte.
    fn drain(&self) {
        let mut bytes = [0_u8; 64];
        while matches!((&self.reader).read(&mut bytes), Ok(count) if count == bytes.len()) {}
        self.pending.store(false, Ordering::Release);
    }
}

#[derive(Debug)]
struct CarrierQueue {
    changed: Condvar,
    state: Mutex<QueueState>,
    wake: Option<OwnerWake>,
}

impl CarrierQueue {
    fn new() -> Self {
        Self {
            changed: Condvar::new(),
            state: Mutex::new(QueueState {
                closed: false,
                stopping: false,
                #[cfg(any(windows, test))]
                handoff: None,
                consecutive_high: 0,
                high: VecDeque::new(),
                high_waiters: VecDeque::new(),
                low: VecDeque::new(),
                idle: None,
                files: VecDeque::new(),
                open_handles: 1,
                held_since: None,
            }),
            wake: OwnerWake::new().ok(),
        }
    }

    /// A change matters to admission waiters and to the owner's idle wait alike.
    fn publish_change(&self) {
        self.changed.notify_all();
        self.wake_owner();
    }

    fn wake_owner(&self) {
        if let Some(wake) = &self.wake {
            wake.signal();
        }
    }

    /// Ends on a queue change, Worker bytes, or the interval.
    fn wait_for_owner_work(
        &self,
        stream: &impl AsLocalIo,
        interval: Duration,
    ) -> Result<(), WorkerTransportFailure> {
        let interval = match self.wake {
            Some(_) => interval,
            None => interval.min(UNWOKEN_OWNER_POLL_INTERVAL),
        };
        let timeout = poll_timeout(interval).map_err(|error| classify_transport_error(&error))?;
        let mut descriptors = vec![PollFd::new(stream.as_local_io(), PollFlags::POLLIN)];
        if let Some(wake) = &self.wake {
            descriptors.push(PollFd::new(wake.reader.as_local_io(), PollFlags::POLLIN));
        }
        let waited = poll(&mut descriptors, timeout);
        drop(descriptors);
        if let Some(wake) = &self.wake {
            wake.drain();
        }
        match waited {
            Ok(_) => Ok(()),
            Err(error) if error.kind() == io::ErrorKind::Interrupted => Ok(()),
            Err(error) => Err(classify_transport_error(&error)),
        }
    }

    fn lock(&self) -> MutexGuard<'_, QueueState> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn handle_opened(&self) {
        self.lock().open_handles += 1;
    }

    fn handle_closed(&self) {
        let mut state = self.lock();
        debug_assert!(
            state.open_handles > 0,
            "carrier handle count cannot underflow"
        );
        state.open_handles = state.open_handles.saturating_sub(1);
        if state.open_handles == 0 {
            self.publish_change();
        }
    }

    fn try_admit(&self, lane: RequestLane, request: PendingRequest) -> AdmitOutcome {
        let mut state = self.lock();
        if !state.admits() {
            return AdmitOutcome::Closed;
        }
        let full = match lane {
            RequestLane::High => {
                !state.high_waiters.is_empty() || state.high.len() >= HIGH_LANE_CAPACITY
            }
            RequestLane::Low => {
                let feedback = state
                    .low
                    .iter()
                    .filter(|queued| queued.place == WindowPlace::Outside)
                    .count();
                match request.place {
                    WindowPlace::Taken => {
                        state.low.len().saturating_sub(feedback) >= LOW_LANE_CAPACITY
                    }
                    WindowPlace::Outside => feedback >= LOW_LANE_FEEDBACK_CAPACITY,
                }
            }
            RequestLane::Idle => state.idle.is_some(),
            RequestLane::File => state.files.len() >= FILE_LANE_CAPACITY,
        };
        if full {
            return AdmitOutcome::Full;
        }
        match lane {
            RequestLane::High => state.high.push_back(request),
            RequestLane::Low => state.low.push_back(request),
            RequestLane::Idle => state.idle = Some(request),
            RequestLane::File => state.files.push_back(request),
        }
        self.publish_change();
        AdmitOutcome::Admitted
    }

    /// Admits every piece of a chunk, or none when the lane has no room for them all: a chunk its
    /// machine holds a part of cannot be sent again.
    fn try_admit_file(&self, pieces: Vec<PendingRequest>) -> AdmitOutcome {
        let mut state = self.lock();
        if !state.admits() {
            return AdmitOutcome::Closed;
        }
        if state.files.len() + pieces.len() > FILE_LANE_CAPACITY {
            return AdmitOutcome::Full;
        }
        state.files.extend(pieces);
        self.publish_change();
        AdmitOutcome::Admitted
    }

    /// Admits into the high lane ahead of later try-admissions, waiting FIFO for a slot. A producer
    /// with a deadline stops waiting there and leaves its payload queued as a waiter.
    fn block_admit_high(&self, request: PendingRequest, deadline: Option<Instant>) -> BlockAdmit {
        let mut state = self.lock();
        if !state.admits() {
            return BlockAdmit::Closed;
        }
        if state.high_waiters.is_empty() && state.high.len() < HIGH_LANE_CAPACITY {
            state.high.push_back(request);
            self.publish_change();
            return BlockAdmit::Admitted;
        }
        let admitted = Arc::new(AtomicBool::new(false));
        state.high_waiters.push_back(HighWaiter {
            admitted: Arc::clone(&admitted),
            request,
        });
        loop {
            if admitted.load(Ordering::Acquire) {
                return BlockAdmit::Admitted;
            }
            if !state.admits() {
                return BlockAdmit::Closed;
            }
            state = match deadline {
                None => self
                    .changed
                    .wait(state)
                    .unwrap_or_else(|poisoned| poisoned.into_inner()),
                Some(deadline) => {
                    let Some(remaining) = deadline
                        .checked_duration_since(Instant::now())
                        .filter(|remaining| !remaining.is_zero())
                    else {
                        return BlockAdmit::Waiting;
                    };
                    self.changed
                        .wait_timeout(state, remaining)
                        .unwrap_or_else(|poisoned| poisoned.into_inner())
                        .0
                }
            };
        }
    }

    /// Dispatches the next request if `writable` admits it, from the lanes the wire has `room` for.
    /// Closed only once nothing is queued.
    fn take_next(
        &self,
        timeout: Duration,
        room: Room,
        writable: impl Fn(&PendingRequest) -> bool,
        dispatched: &mut Option<PendingRequest>,
    ) -> TakeNext {
        let deadline = Instant::now().checked_add(timeout);
        let mut state = self.lock();
        loop {
            if let Some((lane, pending)) = state.dispatch_if(room, &writable) {
                self.publish_change();
                *dispatched = Some(pending);
                return TakeNext::Dispatched(lane);
            }
            if (state.closed || state.open_handles == 0) && state.next_lane(Room::ANY).is_none() {
                return TakeNext::Closed;
            }
            let Some(remaining) = deadline
                .and_then(|deadline| deadline.checked_duration_since(Instant::now()))
                .filter(|remaining| !remaining.is_zero())
            else {
                return TakeNext::Idle;
            };
            state = self
                .changed
                .wait_timeout(state, remaining)
                .unwrap_or_else(|poisoned| poisoned.into_inner())
                .0;
        }
    }

    fn admit_shutdown(&self, request: PendingRequest) -> AdmitOutcome {
        let pending = {
            let mut state = self.lock();
            #[cfg(any(windows, test))]
            if state.handoff.is_some() {
                return AdmitOutcome::Full;
            }
            if state.closed {
                return AdmitOutcome::Closed;
            }
            if state
                .high
                .iter()
                .any(|pending| matches!(pending.request, WorkerOperationRequest::Shutdown(_)))
            {
                return AdmitOutcome::Full;
            }
            state.stopping = true;
            let pending = state.drain_queued();
            state.high.push_back(request);
            self.publish_change();
            pending
        };
        for request in pending {
            let _delivered = send_completion(request, Err(WorkerRequestError::Unavailable));
        }
        AdmitOutcome::Admitted
    }

    /// A shutdown that failed before any byte was written left the Worker serving, so admission
    /// reopens as before it.
    fn release_unwritten_shutdown(&self) {
        self.lock().stopping = false;
        self.publish_change();
    }

    /// Marks when the Worker began to owe a reply that missed its window, or that it owes none.
    fn set_held(&self, since: Option<Instant>) {
        self.lock().held_since = since;
        self.publish_change();
    }

    /// One `window` from now, and no later than one `window` after the wire began to wait.
    fn cleanup_deadline(&self, window: Duration) -> Instant {
        let now = Instant::now();
        let own = now.checked_add(window).unwrap_or(now);
        match self
            .lock()
            .held_since
            .and_then(|since| since.checked_add(window))
        {
            Some(held) => own.min(held),
            None => own,
        }
    }

    /// Whether no producer can submit any more, the queue closed or its last handle gone, and no
    /// queued request is left to offer the wire.
    fn is_closed_and_empty(&self) -> bool {
        let state = self.lock();
        (state.closed || state.open_handles == 0)
            && state.high.is_empty()
            && state.low.is_empty()
            && state.idle.is_none()
            && state.files.is_empty()
            && state.high_waiters.is_empty()
    }

    /// Takes every queued request whose deadline has passed, moves cleanup waiters into the freed
    /// high-lane slots, and returns the earliest deadline still pending.
    fn take_expired(
        &self,
        now: Instant,
        deadline: impl Fn(&PendingRequest) -> Option<Instant>,
    ) -> (Vec<PendingRequest>, Option<Instant>) {
        let mut guard = self.lock();
        let state = &mut *guard;
        let expired_at = |pending: &PendingRequest| deadline(pending).is_some_and(|at| at <= now);
        let mut expired = Vec::new();
        for lane in [&mut state.high, &mut state.low, &mut state.files] {
            let mut kept = VecDeque::with_capacity(lane.len());
            for pending in lane.drain(..) {
                if expired_at(&pending) {
                    expired.push(pending);
                } else {
                    kept.push_back(pending);
                }
            }
            *lane = kept;
        }
        if state.idle.as_ref().is_some_and(expired_at) {
            expired.extend(state.idle.take());
        }
        let mut changed = !expired.is_empty();
        while state.high.len() < HIGH_LANE_CAPACITY
            && let Some(waiter) = state.high_waiters.pop_front()
        {
            state.high.push_back(waiter.request);
            waiter.admitted.store(true, Ordering::Release);
            changed = true;
        }
        let next = state
            .high
            .iter()
            .chain(&state.low)
            .chain(&state.idle)
            .chain(&state.files)
            .filter_map(&deadline)
            .min();
        if changed {
            self.publish_change();
        }
        (expired, next)
    }

    fn close_and_drain(&self) -> Vec<PendingRequest> {
        let mut state = self.lock();
        state.closed = true;
        let drained = state.drain_queued();
        self.publish_change();
        drained
    }

    #[cfg(test)]
    fn dispatch_next(&self) -> Option<PendingRequest> {
        let dispatched = self
            .lock()
            .dispatch_if(Room::ANY, |_next| true)
            .map(|(_lane, pending)| pending);
        if dispatched.is_some() {
            self.publish_change();
        }
        dispatched
    }
}

pub(crate) struct WorkerCarrier {
    wire_owner: WorkerWireOwner,
    shutdown: WorkerCarrierShutdown,
    request_handle: WorkerRequestHandle,
}

impl WorkerCarrier {
    pub(crate) fn generation(&self) -> NonZeroU64 {
        self.request_handle.generation()
    }

    pub(crate) fn worker_id(&self) -> WorkerId {
        self.request_handle.worker_id()
    }

    pub(crate) fn is_active(&self) -> bool {
        self.request_handle.is_active()
    }

    #[cfg(test)]
    pub(crate) fn request_handle(&self) -> WorkerRequestHandle {
        self.request_handle.clone()
    }

    pub(crate) fn into_parts(
        self,
    ) -> (WorkerRequestHandle, WorkerCarrierShutdown, WorkerWireOwner) {
        (self.request_handle, self.shutdown, self.wire_owner)
    }
}

#[derive(Debug)]
pub(crate) struct WorkerCarrierShutdown {
    active: Arc<AtomicBool>,
    queue: Arc<CarrierQueue>,
}

impl Drop for WorkerCarrierShutdown {
    fn drop(&mut self) {
        self.active.store(false, Ordering::Release);
        self.queue.wake_owner();
    }
}

pub(crate) struct WorkerWireOwner {
    active: Arc<AtomicBool>,
    /// The request being written, until it is whole.
    in_flight: Option<PendingRequest>,
    /// Requests written whole and not yet answered, oldest first: the Worker's next answer is the
    /// oldest one's.
    window: VecDeque<answers::Written>,
    /// When the oldest written request's answer is due; `None` while none waits.
    head_due: Option<Instant>,
    limits: WorkerCarrierLimits,
    /// How many pieces of files may be written and unanswered.
    pace: FilePace,
    queue: Arc<CarrierQueue>,
    viewer_ready: Option<Arc<ViewerReadyRoutes>>,
    titles: Option<TitleNotes>,
    /// When the request being written left the queue.
    dispatched: Option<Instant>,
    /// The request completed in the current turn, kept only to state how the wire ended.
    ended_request: Option<wire_end::EndedRequest>,
    /// Whether the Worker answered a shutdown request.
    shutdown_answered: bool,
    /// Requests that failed while the wire kept serving, oldest first, whose replies may still
    /// come.
    abandoned: VecDeque<AbandonedRequest>,
    /// The replies that missed their window: the Worker still owes each, so nothing is written
    /// until the last of them arrives.
    owed: Option<answers::OwedReplies>,
}

/// A request that failed without ending the wire; the Worker may still answer it.
struct AbandonedRequest {
    key: ReplyKey,
    kind: &'static str,
    failed: Instant,
}

/// Where this wire's Worker notes title changes: the Session registry, for this generation.
struct TitleNotes {
    titles: Arc<TerminalTitles>,
    generation: NonZeroU64,
}

#[derive(Clone, Copy)]
struct WorkerCarrierLimits {
    io_timeout: Duration,
    response_timeout: Duration,
    poll_interval: Duration,
    window: WireWindow,
}

/// How many requests a wire holds written before their answers, and how many of them the low and
/// idle lanes may take. A pushed viewer's frame feedback takes no place.
#[derive(Clone, Copy, Debug)]
struct WireWindow {
    requests: usize,
    low_share: usize,
    /// Whether a piece of a file takes one of the places.
    pieces: WindowPlace,
}

impl WireWindow {
    /// This computer's Worker has no link round trip to overlap.
    const LOCAL: Self = Self {
        requests: 1,
        low_share: 1,
        pieces: WindowPlace::Taken,
    };
    /// A remote node's Worker still serves requests one at a time, in order; only the link's round
    /// trips overlap. Viewer observation that fills a slow link's share leaves the rest free for
    /// the high lane, where a key's Input goes: as many places as one controller may have Inputs
    /// answered ahead. The pieces of a file would hold those places for a whole transfer.
    const NODE: Self = Self {
        requests: 12,
        low_share: 4,
        pieces: WindowPlace::Outside,
    };
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum WorkerWireExit {
    Shutdown,
    PeerClosed,
    /// The Worker's bytes no longer locate the next frame.
    BrokenFraming(FramingBreak),
    Transport(WorkerTransportFailure),
    RequestFailed,
}

/// How the frame boundary on a Worker wire was lost.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum FramingBreak {
    /// A header whose magic, version, or length cannot locate the next frame.
    Header(ProtocolError),
    /// A frame that started but did not complete in time.
    Incomplete,
}

/// The carrier of a Worker on this computer, which answers one request at a time.
pub(crate) fn create_worker_carrier(worker_id: WorkerId, generation: NonZeroU64) -> WorkerCarrier {
    create_worker_carrier_with_limits(
        worker_id,
        generation,
        WorkerCarrierLimits {
            io_timeout: OPERATION_IO_TIMEOUT,
            response_timeout: WORKER_RESPONSE_BUDGET,
            poll_interval: OWNER_POLL_INTERVAL,
            window: WireWindow::LOCAL,
        },
    )
}

/// The carrier of a remote node's Worker, whose wire holds several requests written before their
/// answers, so each link round trip no longer waits for the one before it.
pub(crate) fn create_node_worker_carrier(
    worker_id: WorkerId,
    generation: NonZeroU64,
) -> WorkerCarrier {
    create_worker_carrier_with_limits(
        worker_id,
        generation,
        WorkerCarrierLimits {
            io_timeout: OPERATION_IO_TIMEOUT,
            response_timeout: WORKER_RESPONSE_BUDGET,
            poll_interval: OWNER_POLL_INTERVAL,
            window: WireWindow::NODE,
        },
    )
}

fn create_worker_carrier_with_limits(
    worker_id: WorkerId,
    generation: NonZeroU64,
    limits: WorkerCarrierLimits,
) -> WorkerCarrier {
    let active = Arc::new(AtomicBool::new(true));
    let queue = Arc::new(CarrierQueue::new());
    WorkerCarrier {
        wire_owner: WorkerWireOwner {
            active: Arc::clone(&active),
            in_flight: None,
            window: VecDeque::new(),
            head_due: None,
            limits,
            pace: FilePace::new(),
            queue: Arc::clone(&queue),
            viewer_ready: None,
            titles: None,
            dispatched: None,
            ended_request: None,
            shutdown_answered: false,
            abandoned: VecDeque::new(),
            owed: None,
        },
        shutdown: WorkerCarrierShutdown {
            active: Arc::clone(&active),
            queue: Arc::clone(&queue),
        },
        request_handle: WorkerRequestHandle {
            active: Arc::clone(&active),
            generation,
            queue,
            worker_id,
            system_shell: None,
            cleanup_window: limits.response_timeout,
            piece_place: limits.window.pieces,
        },
    }
}

impl WorkerWireOwner {
    pub(crate) fn with_viewer_ready(mut self, routes: Arc<ViewerReadyRoutes>) -> Self {
        self.viewer_ready = Some(routes);
        self
    }

    /// Routes this generation's title notes to the Session registry.
    pub(crate) fn with_titles(
        mut self,
        titles: Arc<TerminalTitles>,
        generation: NonZeroU64,
    ) -> Self {
        self.titles = Some(TitleNotes { titles, generation });
        self
    }

    /// Serves the wire until it ends and states how: the exit, the request whose completion ended
    /// it, and whether the Worker had answered a shutdown.
    pub(crate) fn run_to_end(mut self, mut stream: UnixStream) -> WorkerWireEnd {
        let exit = match configure_idle_stream(&stream) {
            Ok(()) => self.run_configured(&mut stream),
            Err(failure) => WorkerWireExit::Transport(failure),
        };
        WorkerWireEnd {
            exit,
            request: self.ended_request.take(),
            after_shutdown: self.shutdown_answered,
        }
    }

    #[cfg(test)]
    pub(crate) fn run(self, stream: UnixStream) -> WorkerWireExit {
        self.run_to_end(stream).exit
    }

    #[cfg(test)]
    pub(crate) fn run_configured_for_test<Stream>(mut self, mut stream: Stream) -> WorkerWireExit
    where
        Stream: AsLocalIo + Read + Write,
    {
        self.run_configured(&mut stream)
    }

    fn run_configured<Stream>(&mut self, stream: &mut Stream) -> WorkerWireExit
    where
        Stream: AsLocalIo + Read + Write,
    {
        loop {
            // A request completed in an earlier turn did not end the wire.
            self.ended_request = None;
            debug_assert!(self.in_flight.is_none());
            let active = self.active.load(Ordering::Acquire);
            // An inactive wire writes nothing more, but the requests it wrote still get their
            // answers.
            if !active && self.window.is_empty() {
                return WorkerWireExit::Shutdown;
            }
            let interval = if let Some(since) = self.owed.as_ref().map(|owed| owed.since) {
                // The Worker reads no request before it has delivered the replies it owes, so the
                // wire only listens until they come; hints and notes keep flowing meanwhile.
                // Queued cleanup still reaches it afterwards, as at final teardown.
                let next = self.expire_unwritten(since);
                if self.queue.is_closed_and_empty() {
                    return WorkerWireExit::Shutdown;
                }
                next.map_or(self.limits.poll_interval, |next| {
                    next.min(self.limits.poll_interval)
                })
            } else {
                if active {
                    match self.write_next(stream) {
                        Ok(Wrote::Request) => continue,
                        Ok(Wrote::Nothing) => {}
                        Ok(Wrote::Closed) => return WorkerWireExit::Shutdown,
                        Err(exit) => return exit,
                    }
                }
                self.head_due.map_or(self.limits.poll_interval, |due| {
                    due.saturating_duration_since(Instant::now())
                        .min(self.limits.poll_interval)
                })
            };
            if let Err(failure) = self.queue.wait_for_owner_work(stream, interval) {
                return self.lose(WireLoss::Transport(failure));
            }
            if let Err(exit) = self.drain_stream(stream) {
                return exit;
            }
            if self.head_due.is_some_and(|due| Instant::now() >= due)
                && let Err(exit) = self.hold()
            {
                return exit;
            }
        }
    }

    /// Writes the next queued request if the window takes it: any request into an empty window,
    /// and behind requests not yet answered only one that [pipelines](PendingRequest::pipelines),
    /// never behind a request written alone, while the window has a place for it, and from the low
    /// and idle lanes only while their share of the window has room. A pushed viewer's feedback
    /// needs neither a place nor room, and a piece of a file on a node's wire needs only that fewer
    /// than its pace allows are ahead. A request held back keeps its place in the queue; only the
    /// high lane and the files' go past low and idle requests that wait for their share.
    fn write_next<Stream>(&mut self, stream: &mut Stream) -> Result<Wrote, WorkerWireExit>
    where
        Stream: AsLocalIo + Read + Write,
    {
        let empty = self.window.is_empty();
        let after_last = self
            .window
            .back()
            .is_none_or(|last| !last.pending.request.written_alone());
        let has_place = self
            .window
            .iter()
            .filter(|written| written.takes_place())
            .count()
            < self.limits.window.requests;
        let low = self
            .window
            .iter()
            .filter(|written| written.takes_low_share())
            .count();
        let pieces = self
            .window
            .iter()
            .filter(|written| written.is_piece())
            .count();
        let room = Room {
            low: low < self.limits.window.low_share,
            file: pieces < self.pace.ahead(),
        };
        let writable = |next: &PendingRequest| {
            empty
                || (after_last
                    && next.pipelines()
                    && (has_place || next.place == WindowPlace::Outside))
        };
        let taken = self
            .queue
            .take_next(Duration::ZERO, room, writable, &mut self.in_flight);
        let lane = match taken {
            TakeNext::Dispatched(lane) => lane,
            TakeNext::Idle => return Ok(Wrote::Nothing),
            TakeNext::Closed if empty => return Ok(Wrote::Closed),
            TakeNext::Closed => return Ok(Wrote::Nothing),
        };
        self.dispatched = Some(Instant::now());
        if !self.active.load(Ordering::Acquire) {
            self.complete_in_flight(Err(WorkerRequestError::Unavailable));
            return if empty {
                Err(WorkerWireExit::Shutdown)
            } else {
                Ok(Wrote::Nothing)
            };
        }
        // Frames the Worker sent first are settled before the request is written, so one that
        // breaks the framing fails it unwritten.
        self.drain_stream(stream)?;
        self.write_in_flight(stream)?;
        let pending = self
            .in_flight
            .take()
            .unwrap_or_else(|| unreachable!("a written request was in flight"));
        pending.complete_write.store(true, Ordering::Release);
        let piece = self.pace.written(pieces);
        let written = answers::Written::new(pending, self.dispatched.take(), lane, piece);
        self.window.push_back(written);
        if self.window.len() == 1 {
            self.time_head(Instant::now());
        }
        Ok(Wrote::Request)
    }

    /// Writes the request in flight whole within one I/O window, which every whole frame the Worker
    /// sends meanwhile renews. Between requests a Worker may push a record of any size, and a
    /// Worker writing one reads nothing until it is whole, so the wire reads while it waits to
    /// write: a large request and a large record would otherwise each wait for the other.
    fn write_in_flight<Stream>(&mut self, stream: &mut Stream) -> Result<(), WorkerWireExit>
    where
        Stream: AsLocalIo + Read + Write,
    {
        let frame = std::mem::take(
            &mut self
                .in_flight
                .as_mut()
                .unwrap_or_else(|| unreachable!("a write requires one request in flight"))
                .encoded,
        );
        let mut offset = 0;
        let mut deadline = Instant::now().checked_add(self.limits.io_timeout);
        while offset < frame.len() {
            let wrote = match deadline {
                None => Err(WorkerTransportFailure::Io(io::ErrorKind::InvalidInput)),
                Some(deadline) => match remaining_until(deadline) {
                    Err(error) => Err(classify_transport_error(&error)),
                    Ok(_) => match stream.write(&frame[offset..]) {
                        Ok(0) => Err(WorkerTransportFailure::Closed),
                        Ok(written) => {
                            offset += written;
                            Ok(false)
                        }
                        Err(error) if error.kind() == io::ErrorKind::Interrupted => Ok(false),
                        Err(error) if error.kind() == io::ErrorKind::WouldBlock => {
                            wait_to_write(stream, deadline)
                                .map_err(|error| classify_transport_error(&error))
                        }
                        Err(error) => Err(classify_transport_error(&error)),
                    },
                },
            };
            match wrote {
                Ok(false) => {}
                Ok(true) => {
                    self.drain_stream(stream)?;
                    deadline = Instant::now().checked_add(self.limits.io_timeout);
                }
                // A partial frame leaves the stream out of step, so the wire ends, and this request
                // is the one that ended it.
                Err(failure) => {
                    self.fail_window(WireLoss::Transport(failure).unanswered());
                    self.complete_in_flight(Err(WorkerRequestError::NotDelivered(failure)));
                    return Err(WorkerWireExit::RequestFailed);
                }
            }
        }
        Ok(())
    }

    /// While a reply is owed, fails each queued request whose deadline has passed before it is
    /// ever written, so its requester may try again, and returns how long until the next one.
    fn expire_unwritten(&self, owed_since: Instant) -> Option<Duration> {
        let now = Instant::now();
        let response_timeout = self.limits.response_timeout;
        let (expired, next) = self.queue.take_expired(now, |pending| {
            pending.unwritten_deadline(owed_since, response_timeout)
        });
        for pending in expired {
            match &pending.request {
                #[cfg(any(windows, test))]
                WorkerOperationRequest::Handoff(request) => {
                    self.queue.release_unwritten_handoff(request);
                }
                WorkerOperationRequest::Shutdown(_) => self.queue.release_unwritten_shutdown(),
                _ => {}
            }
            let kind = pending.request.kind_token();
            let elapsed = match pending.wait {
                UnwrittenWait::Since(admitted) => admitted.elapsed(),
                UnwrittenWait::Cleanup => Duration::ZERO,
            };
            let failure = WorkerRequestError::NotDelivered(WorkerTransportFailure::TimedOut);
            let delivered = send_completion(pending, Err(failure));
            wire_end::EndedRequest {
                kind,
                failure: Some(failure),
                delivered,
                elapsed,
            }
            .record_contained();
        }
        next.map(|next| next.saturating_duration_since(now))
    }

    /// Reads every whole frame the Worker has sent, without waiting for one to begin, and settles
    /// each in order. A frame that has begun has its I/O window to finish, and while a request
    /// waits for its answer at least until that answer is due: a reply that starts late is late,
    /// not broken. Only bytes that do not begin a frame, a frame that stops arriving, or a closed
    /// or failed transport end the wire.
    fn drain_stream<Stream>(&mut self, stream: &mut Stream) -> Result<(), WorkerWireExit>
    where
        Stream: AsLocalIo + Read,
    {
        let mut byte = [0_u8; 1];
        loop {
            let loss = match stream.read(&mut byte) {
                Ok(0) => WireLoss::Closed,
                Ok(_) if byte[0] != FRAME_MAGIC[0] => {
                    WireLoss::Broken(FramingBreak::Header(ProtocolError::InvalidMagic))
                }
                Ok(_) => {
                    let Some(deadline) = Instant::now().checked_add(self.limits.io_timeout) else {
                        return Err(self.lose(WireLoss::Transport(WorkerTransportFailure::Io(
                            io::ErrorKind::InvalidInput,
                        ))));
                    };
                    let mut reader = DeadlineReader {
                        deadline: self.head_due.map_or(deadline, |due| deadline.max(due)),
                        stream: &mut *stream,
                    };
                    let read = read_framed_message(&mut (&byte[..]).chain(&mut reader));
                    match classify_frame_read(read) {
                        Ok(frame) => {
                            self.settle_frame(frame)?;
                            continue;
                        }
                        Err(FrameEnd::Broken(framing)) => WireLoss::Broken(framing),
                        Err(FrameEnd::Closed) => WireLoss::Closed,
                        Err(FrameEnd::Io(kind)) => {
                            WireLoss::Transport(WorkerTransportFailure::Io(kind))
                        }
                    }
                }
                Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
                Err(error) if error.kind() == io::ErrorKind::WouldBlock => return Ok(()),
                Err(error) => WireLoss::Transport(classify_transport_error(&error)),
            };
            return Err(self.lose(loss));
        }
    }

    /// Ends the wire on `loss`: the request being written was never delivered, and each request
    /// written and not yet answered has an unknown outcome.
    fn lose(&mut self, loss: WireLoss) -> WorkerWireExit {
        let answering = !self.window.is_empty();
        if self.in_flight.is_some() {
            self.complete_in_flight(Err(WorkerRequestError::NotDelivered(loss.unwritten())));
        }
        self.fail_window(loss.unanswered());
        loss.exit(answering)
    }

    /// Fails every request written and not yet answered with the same unknown outcome, in the
    /// order written, keeping the oldest as the one whose completion ended the wire.
    fn fail_window(&mut self, failure: WorkerResponseFailure) {
        let mut oldest = None;
        while let Some(written) = self.window.pop_front() {
            let (pending, dispatched) = written.into_parts();
            self.complete(pending, dispatched, unknown(failure));
            oldest = oldest.or(self.ended_request);
        }
        self.head_due = None;
        if oldest.is_some() {
            self.ended_request = oldest;
        }
    }

    fn complete_in_flight(
        &mut self,
        result: Result<WorkerOperationResult, WorkerRequestError>,
    ) -> bool {
        let pending = self
            .in_flight
            .take()
            .unwrap_or_else(|| unreachable!("completion requires one in-flight request"));
        let dispatched = self.dispatched.take();
        self.complete(pending, dispatched, result)
    }

    fn complete(
        &mut self,
        pending: PendingRequest,
        dispatched: Option<Instant>,
        result: Result<WorkerOperationResult, WorkerRequestError>,
    ) -> bool {
        #[cfg(any(windows, test))]
        if let WorkerOperationRequest::Handoff(request) = pending.request {
            self.queue.complete_handoff(request, &result);
            if matches!(&result, Ok(WorkerOperationResult::Handoff(result)) if result.outcome() == orchbee_capability_node_protocol::WorkerHandoffOutcome::Committed)
            {
                self.active.store(false, Ordering::Release);
            }
        }
        if matches!(&result, Ok(WorkerOperationResult::Shutdown(_))) {
            self.shutdown_answered = true;
        }
        let kind = pending.request.kind_token();
        let failure = result.as_ref().err().copied();
        let delivered = send_completion(pending, result);
        self.ended_request = Some(wire_end::EndedRequest {
            kind,
            failure,
            delivered,
            elapsed: dispatched.map_or(Duration::ZERO, |dispatched| dispatched.elapsed()),
        });
        delivered
    }

    fn drain_unavailable(&mut self) {
        for pending in self.queue.close_and_drain() {
            let _completion_delivered =
                send_completion(pending, Err(WorkerRequestError::Unavailable));
        }
    }
}

impl Drop for WorkerWireOwner {
    fn drop(&mut self) {
        self.active.store(false, Ordering::Release);
        if let Some(pending) = self.in_flight.take() {
            // Strict decoding cannot dispatch an incomplete frame. Once the complete-write marker
            // is published, however, every abandoned exchange is necessarily outcome-unknown.
            let result = if pending.complete_write.load(Ordering::Acquire) {
                Err(WorkerRequestError::PostDeliveryOutcomeUnknown(
                    WorkerResponseFailure::CarrierStopped,
                ))
            } else {
                Err(WorkerRequestError::Unavailable)
            };
            let _completion_delivered = send_completion(pending, result);
        }
        // Each was written whole, so the Worker may still carry it out.
        for written in self.window.drain(..) {
            let (pending, _dispatched) = written.into_parts();
            let _completion_delivered = send_completion(
                pending,
                Err(WorkerRequestError::PostDeliveryOutcomeUnknown(
                    WorkerResponseFailure::CarrierStopped,
                )),
            );
        }
        self.drain_unavailable();
    }
}

/// What one turn of the wire owner wrote.
enum Wrote {
    Request,
    Nothing,
    /// The queue is closed and empty, and nothing waits for an answer.
    Closed,
}

/// How the wire was lost while the owner waited, read, or wrote.
#[derive(Clone, Copy)]
enum WireLoss {
    Closed,
    Broken(FramingBreak),
    Transport(WorkerTransportFailure),
}

impl WireLoss {
    /// The failure of a request written whole and not yet answered.
    const fn unanswered(self) -> WorkerResponseFailure {
        match self {
            Self::Closed | Self::Transport(WorkerTransportFailure::Closed) => {
                WorkerResponseFailure::Disconnected
            }
            Self::Broken(FramingBreak::Header(error)) => WorkerResponseFailure::InvalidFrame(error),
            Self::Broken(FramingBreak::Incomplete)
            | Self::Transport(WorkerTransportFailure::TimedOut) => WorkerResponseFailure::TimedOut,
            Self::Transport(WorkerTransportFailure::Io(kind)) => WorkerResponseFailure::Io(kind),
            Self::Transport(WorkerTransportFailure::UnexpectedPeerData) => {
                WorkerResponseFailure::Io(io::ErrorKind::InvalidData)
            }
        }
    }

    /// The failure of a request not yet written whole.
    const fn unwritten(self) -> WorkerTransportFailure {
        match self {
            Self::Closed => WorkerTransportFailure::Closed,
            Self::Broken(_) => WorkerTransportFailure::UnexpectedPeerData,
            Self::Transport(failure) => failure,
        }
    }

    /// How the wire ended: a request awaiting its answer failed with it, unless the framing broke.
    const fn exit(self, answering: bool) -> WorkerWireExit {
        match (self, answering) {
            (Self::Broken(framing), _) => WorkerWireExit::BrokenFraming(framing),
            (Self::Closed | Self::Transport(_), true) => WorkerWireExit::RequestFailed,
            (Self::Closed, false) => WorkerWireExit::PeerClosed,
            (Self::Transport(failure), false) => WorkerWireExit::Transport(failure),
        }
    }
}

fn send_completion(
    pending: PendingRequest,
    mut result: Result<WorkerOperationResult, WorkerRequestError>,
) -> bool {
    match pending.completion {
        CompletionDelivery::Detached => true,
        CompletionDelivery::Effect(effect, completion) => {
            (effect.0)(&mut result);
            let _delivered = completion.send(result);
            true
        }
        CompletionDelivery::Required(completion) => completion.send(result).is_ok(),
        // An abandoned observation must not kill healthy carrier traffic: the
        // reply is still consumed off the wire, then discarded when its
        // receiver is gone.
        CompletionDelivery::Discardable(completion) => {
            let _delivered = completion.send(result);
            true
        }
    }
}

fn configure_idle_stream(stream: &UnixStream) -> Result<(), WorkerTransportFailure> {
    stream
        .set_nonblocking(true)
        .map_err(|error| classify_transport_error(&error))
}

/// Waits until the stream takes more bytes or has bytes, or an end, to read: true when the
/// Worker's bytes should be read first.
fn wait_to_write(stream: &impl AsLocalIo, deadline: Instant) -> io::Result<bool> {
    loop {
        let remaining = remaining_until(deadline)?;
        let timeout = poll_timeout(remaining)?;
        let mut descriptors = [PollFd::new(
            stream.as_local_io(),
            PollFlags::POLLOUT | PollFlags::POLLIN,
        )];
        match poll(&mut descriptors, timeout) {
            Ok(0) => {}
            Ok(_) => {
                return Ok(descriptors[0].revents().is_none_or(|events| {
                    events.intersects(
                        PollFlags::POLLIN
                            | PollFlags::POLLHUP
                            | PollFlags::POLLERR
                            | PollFlags::POLLNVAL,
                    )
                }));
            }
            Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
            Err(error) => return Err(error),
        }
    }
}

struct DeadlineReader<'a, Stream> {
    deadline: Instant,
    stream: &'a mut Stream,
}

impl<Stream> Read for DeadlineReader<'_, Stream>
where
    Stream: AsLocalIo + Read,
{
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        loop {
            remaining_until(self.deadline)?;
            match self.stream.read(buffer) {
                Ok(read) => return Ok(read),
                Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
                Err(error) if error.kind() == io::ErrorKind::WouldBlock => {
                    wait_for_io(self.stream, PollFlags::POLLIN, self.deadline)?;
                }
                Err(error) => return Err(error),
            }
        }
    }
}

fn wait_for_io(stream: &impl AsLocalIo, events: PollFlags, deadline: Instant) -> io::Result<()> {
    loop {
        let remaining = remaining_until(deadline)?;
        let timeout = poll_timeout(remaining)?;
        let ready = {
            let mut descriptors = [PollFd::new(stream.as_local_io(), events)];
            match poll(&mut descriptors, timeout) {
                Ok(ready) => ready,
                Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
                Err(error) => return Err(error),
            }
        };
        if ready > 0 {
            return Ok(());
        }
    }
}

fn poll_timeout(duration: Duration) -> io::Result<PollTimeout> {
    let rounded_milliseconds = duration.as_millis().saturating_add(u128::from(
        !duration.subsec_nanos().is_multiple_of(1_000_000),
    ));
    PollTimeout::try_from(rounded_milliseconds)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidInput, error))
}

fn remaining_until(deadline: Instant) -> io::Result<Duration> {
    deadline
        .checked_duration_since(Instant::now())
        .filter(|remaining| !remaining.is_zero())
        .ok_or_else(|| io::Error::new(io::ErrorKind::TimedOut, "Worker carrier deadline elapsed"))
}

/// Why a frame that began was not read whole.
enum FrameEnd {
    Closed,
    Broken(FramingBreak),
    Io(io::ErrorKind),
}

/// Classifies one frame read that began with its first byte. A whole frame may still hold invalid
/// content, but the next frame is located; a frame that stops arriving loses the boundary.
fn classify_frame_read(
    read: Result<Result<CapabilityNodeMessage, ProtocolError>, ReadMessageError>,
) -> Result<Result<CapabilityNodeMessage, ProtocolError>, FrameEnd> {
    read.map_err(|error| match error {
        ReadMessageError::Protocol(error) => FrameEnd::Broken(FramingBreak::Header(error)),
        ReadMessageError::Io(error) => match classify_transport_error(&error) {
            WorkerTransportFailure::TimedOut => FrameEnd::Broken(FramingBreak::Incomplete),
            WorkerTransportFailure::Closed => FrameEnd::Closed,
            WorkerTransportFailure::UnexpectedPeerData | WorkerTransportFailure::Io(_) => {
                FrameEnd::Io(error.kind())
            }
        },
    })
}

fn deliver_hint(routes: Option<&ViewerReadyRoutes>, hint: TerminalViewerRecordReady) {
    if let Some(routes) = routes {
        routes.deliver(hint.attachment_id);
    }
}

/// A wire without routes pushes to no viewer, so the record is dropped.
fn deliver_push(routes: Option<&ViewerReadyRoutes>, push: TerminalViewerRecordPushed) {
    if let Some(routes) = routes {
        routes.push(push.attachment_id, push.record);
    }
}

/// A wire without a registry drops the note, which costs only latency.
fn deliver_note(
    titles: Option<&TitleNotes>,
    note: orchbee_capability_node_protocol::TerminalTitlesChanged,
) {
    if let Some(route) = titles {
        route.titles.note(route.generation, note.through);
    }
}

/// A completed write whose result never arrived intact.
fn unknown(failure: WorkerResponseFailure) -> Result<WorkerOperationResult, WorkerRequestError> {
    Err(WorkerRequestError::PostDeliveryOutcomeUnknown(failure))
}

fn validate_response(
    request: &WorkerOperationRequest,
    response: CapabilityNodeMessage,
) -> Result<WorkerOperationResult, WorkerResponseFailure> {
    match (request, response) {
        // The exchange completes a decline or an unreadable answer before validation; one
        // reaching here answers nothing.
        (
            _,
            CapabilityNodeMessage::WorkerRequestDeclined(_)
            | CapabilityNodeMessage::WorkerRequestUnreadable,
        ) => Err(WorkerResponseFailure::WrongResultKind),
        #[cfg(any(windows, test))]
        (
            WorkerOperationRequest::Handoff(expected),
            CapabilityNodeMessage::WorkerHandoffResult(actual),
        ) => {
            if actual.request().operation_id != expected.operation_id {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            if actual.request() != *expected {
                return Err(WorkerResponseFailure::MismatchedAuthorization);
            }
            Ok(WorkerOperationResult::Handoff(actual))
        }
        (
            _,
            CapabilityNodeMessage::WorkerHandoffRequest(_)
            | CapabilityNodeMessage::WorkerHandoffReady(_),
        ) => Err(WorkerResponseFailure::WrongDirection),
        (
            _,
            CapabilityNodeMessage::WorkerHandoffHello(_)
            | CapabilityNodeMessage::WorkerHandoffOwned(_),
        ) => Err(WorkerResponseFailure::WrongResultKind),
        (_, CapabilityNodeMessage::WorkerHandoffResult(_)) => {
            Err(WorkerResponseFailure::WrongResultKind)
        }
        #[cfg(any(windows, test))]
        (WorkerOperationRequest::Handoff(_), _) => Err(WorkerResponseFailure::WrongResultKind),
        (
            WorkerOperationRequest::Shutdown(expected),
            CapabilityNodeMessage::WorkerShutdownResult(actual),
        ) => {
            if actual.request.operation_id != expected.operation_id {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            if actual.request != *expected {
                return Err(WorkerResponseFailure::MismatchedAuthorization);
            }
            Ok(WorkerOperationResult::Shutdown(actual))
        }
        (_, CapabilityNodeMessage::WorkerShutdownRequest(_))
        | (_, CapabilityNodeMessage::AdoptHostRequest(_))
        | (_, CapabilityNodeMessage::TerminalMoveTurnRequest(_))
        | (_, CapabilityNodeMessage::FilesProcessRequest(_))
        | (_, CapabilityNodeMessage::TerminalFileStageRequest(_)) => {
            Err(WorkerResponseFailure::WrongDirection)
        }
        (
            WorkerOperationRequest::FileStage(expected),
            CapabilityNodeMessage::TerminalFileStageResult(actual),
        ) => {
            if actual.request_id != expected.request_id {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            // Only the chunk that ends its file may name where the file is.
            let stored = matches!(
                actual.outcome,
                orchbee_capability_node_protocol::TerminalFileStageOutcome::Stored { .. }
            );
            let accepted = actual.outcome
                == orchbee_capability_node_protocol::TerminalFileStageOutcome::Accepted;
            if (stored || accepted) && stored != expected.chunk.completes() {
                return Err(WorkerResponseFailure::WrongResultKind);
            }
            Ok(WorkerOperationResult::FileStage(actual))
        }
        (_, CapabilityNodeMessage::TerminalFileStageResult(_))
        | (WorkerOperationRequest::FileStage(_), _) => Err(WorkerResponseFailure::WrongResultKind),
        (
            WorkerOperationRequest::FilesProcess(expected),
            CapabilityNodeMessage::FilesProcessResult(actual),
        ) => {
            if actual.operation_id != expected.operation_id {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            if !expected.action.admits(&actual.outcome) {
                return Err(WorkerResponseFailure::WrongResultKind);
            }
            Ok(WorkerOperationResult::FilesProcess(actual))
        }
        (_, CapabilityNodeMessage::FilesProcessResult(_))
        | (WorkerOperationRequest::FilesProcess(_), _) => {
            Err(WorkerResponseFailure::WrongResultKind)
        }
        (
            WorkerOperationRequest::MoveTurn(expected),
            CapabilityNodeMessage::TerminalMoveTurnResult(actual),
        ) => {
            if actual.request.request_id != expected.request_id {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            if actual.request != *expected {
                return Err(WorkerResponseFailure::MismatchedAuthorization);
            }
            Ok(WorkerOperationResult::MoveTurn(actual))
        }
        (_, CapabilityNodeMessage::TerminalMoveTurnResult(_)) => {
            Err(WorkerResponseFailure::WrongResultKind)
        }
        (WorkerOperationRequest::MoveTurn(_), _) => Err(WorkerResponseFailure::WrongResultKind),
        (
            WorkerOperationRequest::AdoptHost(expected),
            CapabilityNodeMessage::AdoptHostResult(actual),
        ) => {
            if actual.key() != expected.key() {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            Ok(WorkerOperationResult::AdoptHost(actual))
        }
        (_, CapabilityNodeMessage::AdoptHostResult(_))
        | (WorkerOperationRequest::AdoptHost(_), _) => Err(WorkerResponseFailure::WrongResultKind),
        (
            WorkerOperationRequest::HostQuery(expected),
            CapabilityNodeMessage::HostQueryResult(actual),
        ) => {
            if actual.request.request_id != expected.request_id {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            if actual.request != *expected {
                return Err(WorkerResponseFailure::MismatchedTarget);
            }
            Ok(WorkerOperationResult::HostQuery(actual))
        }
        (_, CapabilityNodeMessage::HostQueryRequest(_)) => {
            Err(WorkerResponseFailure::WrongDirection)
        }
        (_, CapabilityNodeMessage::HostQueryResult(_))
        | (WorkerOperationRequest::HostQuery(_), _) => Err(WorkerResponseFailure::WrongResultKind),
        (
            WorkerOperationRequest::HostProcesses(expected),
            CapabilityNodeMessage::HostProcessesResult(actual),
        ) => {
            if actual.request_id != expected.request_id {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            if actual.worker_id != expected.worker_id
                || actual.worker_generation != expected.worker_generation
            {
                return Err(WorkerResponseFailure::MismatchedTarget);
            }
            Ok(WorkerOperationResult::HostProcesses(actual))
        }
        (_, CapabilityNodeMessage::HostProcessesRequest(_)) => {
            Err(WorkerResponseFailure::WrongDirection)
        }
        (_, CapabilityNodeMessage::HostProcessesResult(_))
        | (WorkerOperationRequest::HostProcesses(_), _) => {
            Err(WorkerResponseFailure::WrongResultKind)
        }
        // The exchange consumes hints, notes and pushed records before validating a result.
        (
            _,
            CapabilityNodeMessage::TerminalViewerRecordReady(_)
            | CapabilityNodeMessage::TerminalViewerRecordPushed(_)
            | CapabilityNodeMessage::TerminalTitlesChanged(_),
        ) => Err(WorkerResponseFailure::WrongResultKind),
        (_, CapabilityNodeMessage::WorkerShutdownResult(_)) => {
            Err(WorkerResponseFailure::WrongResultKind)
        }
        (WorkerOperationRequest::Shutdown(_), _) => Err(WorkerResponseFailure::WrongResultKind),
        (
            WorkerOperationRequest::CwdValidation(expected),
            CapabilityNodeMessage::TerminalCwdValidationResult(actual),
        ) => {
            if actual.request.operation_id != expected.operation_id {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            if actual.request.worker_id != expected.worker_id
                || actual.request.worker_generation != expected.worker_generation
                || actual.request.cwd != expected.cwd
            {
                return Err(WorkerResponseFailure::MismatchedTarget);
            }
            Ok(WorkerOperationResult::CwdValidation(actual))
        }
        (_, CapabilityNodeMessage::TerminalCwdValidationRequest(_)) => {
            Err(WorkerResponseFailure::WrongDirection)
        }
        (_, CapabilityNodeMessage::TerminalCwdValidationResult(_)) => {
            Err(WorkerResponseFailure::WrongResultKind)
        }
        (
            WorkerOperationRequest::CwdValidation(_),
            CapabilityNodeMessage::TerminalLifecycleResult(_)
            | CapabilityNodeMessage::TerminalControlResult(_)
            | CapabilityNodeMessage::TerminalViewerResult(_)
            | CapabilityNodeMessage::TerminalTitlesResult(_)
            | CapabilityNodeMessage::TerminalLaunchResult(_)
            | CapabilityNodeMessage::TerminalStartResult(_)
            | CapabilityNodeMessage::TerminalSendResult(_),
        ) => Err(WorkerResponseFailure::WrongResultKind),
        (
            WorkerOperationRequest::Lifecycle(expected),
            CapabilityNodeMessage::TerminalLifecycleResult(actual),
        ) => {
            let echo = actual.request();
            if echo.request_id != expected.request_id
                || echo.close_operation_id != expected.close_operation_id
                || echo.attempt_generation != expected.attempt_generation
                || echo.step_ordinal != expected.step_ordinal
            {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            if echo.authorization != expected.authorization {
                return Err(WorkerResponseFailure::MismatchedAuthorization);
            }
            if echo.target != expected.target {
                return Err(WorkerResponseFailure::MismatchedTarget);
            }
            if echo.action != expected.action {
                return Err(WorkerResponseFailure::WrongResultKind);
            }
            Ok(WorkerOperationResult::Lifecycle(actual))
        }
        (_, CapabilityNodeMessage::TerminalLifecycleRequest(_)) => {
            Err(WorkerResponseFailure::WrongDirection)
        }
        (_, CapabilityNodeMessage::TerminalLifecycleResult(_))
        | (
            WorkerOperationRequest::Lifecycle(_),
            CapabilityNodeMessage::TerminalControlResult(_)
            | CapabilityNodeMessage::TerminalViewerResult(_)
            | CapabilityNodeMessage::TerminalTitlesResult(_)
            | CapabilityNodeMessage::TerminalLaunchResult(_)
            | CapabilityNodeMessage::TerminalStartResult(_)
            | CapabilityNodeMessage::TerminalSendResult(_),
        ) => Err(WorkerResponseFailure::WrongResultKind),
        (
            WorkerOperationRequest::Control(expected),
            CapabilityNodeMessage::TerminalControlResult(actual),
        ) => {
            if actual.request_id != expected.request_id {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            if actual.viewer_id != expected.viewer_id
                || actual.controller_id != expected.controller_id
            {
                return Err(WorkerResponseFailure::MismatchedTarget);
            }
            if !expected.action.admits(&actual.outcome) {
                return Err(WorkerResponseFailure::WrongResultKind);
            }
            Ok(WorkerOperationResult::Control(actual))
        }
        (_, CapabilityNodeMessage::TerminalControlRequest(_)) => {
            Err(WorkerResponseFailure::WrongDirection)
        }
        (_, CapabilityNodeMessage::TerminalControlResult(_))
        | (
            WorkerOperationRequest::Control(_),
            CapabilityNodeMessage::TerminalLaunchResult(_)
            | CapabilityNodeMessage::TerminalStartResult(_)
            | CapabilityNodeMessage::TerminalViewerResult(_)
            | CapabilityNodeMessage::TerminalTitlesResult(_)
            | CapabilityNodeMessage::TerminalSendResult(_),
        ) => Err(WorkerResponseFailure::WrongResultKind),
        (
            WorkerOperationRequest::GraphicsDecode(expected),
            CapabilityNodeMessage::TerminalViewerResult(actual),
        ) => {
            if actual.request_id != expected.request_id
                || actual.attachment_id != expected.attachment_id
            {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            if !matches!(
                actual.outcome,
                orchbee_capability_node_protocol::TerminalViewerOutcome::Record(_)
                    | orchbee_capability_node_protocol::TerminalViewerOutcome::Rejected(_)
            ) {
                return Err(WorkerResponseFailure::WrongResultKind);
            }
            Ok(WorkerOperationResult::Viewer(actual))
        }
        (
            WorkerOperationRequest::Viewer(expected),
            CapabilityNodeMessage::TerminalViewerResult(actual),
        ) => {
            use orchbee_capability_node_protocol::{
                TerminalViewerAction as Action, TerminalViewerOutcome as Outcome,
            };
            if actual.request_id != expected.request_id {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            if let (
                Action::ReadLifecycle { target },
                Outcome::LifecycleObserved {
                    target: observed, ..
                },
            ) = (&expected.action, &actual.outcome)
                && target != observed
            {
                return Err(WorkerResponseFailure::MismatchedTarget);
            }
            // A sample reads only its own target's lifecycle, which each answer echoes.
            if let (Action::Sample { target, .. }, Outcome::Sampled(steps)) =
                (&expected.action, &actual.outcome)
                && steps.iter().any(|step| {
                    matches!(
                        (&step.action, &step.outcome),
                        (Action::ReadLifecycle { target: read }, _) if read != target
                    ) || matches!(
                        &step.outcome,
                        Outcome::LifecycleObserved { target: observed, .. } if observed != target
                    )
                })
            {
                return Err(WorkerResponseFailure::MismatchedTarget);
            }
            if actual.attachment_id != expected.attachment_id {
                return Err(WorkerResponseFailure::MismatchedTarget);
            }
            if !expected.action.admits(&actual.outcome) {
                return Err(WorkerResponseFailure::WrongResultKind);
            }
            Ok(WorkerOperationResult::Viewer(actual))
        }
        (
            WorkerOperationRequest::Launch(expected),
            CapabilityNodeMessage::TerminalLaunchResult(actual),
        ) => {
            validate_authorization(expected.authorization(), actual.authorization())?;
            Ok(WorkerOperationResult::Launch(actual))
        }
        (
            WorkerOperationRequest::Start(expected),
            CapabilityNodeMessage::TerminalStartResult(actual),
        ) => {
            validate_authorization(expected.authorization(), actual.authorization())?;
            if actual.target() != expected.identity() {
                return Err(WorkerResponseFailure::MismatchedTarget);
            }
            Ok(WorkerOperationResult::Start(actual))
        }
        (
            WorkerOperationRequest::Send(expected),
            CapabilityNodeMessage::TerminalSendResult(actual),
        ) => {
            if actual.request_id() != expected.request_id {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            Ok(WorkerOperationResult::Send(actual))
        }
        (
            WorkerOperationRequest::Titles(expected),
            CapabilityNodeMessage::TerminalTitlesResult(actual),
        ) => {
            if !actual.answers(expected) {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            Ok(WorkerOperationResult::Titles(actual))
        }
        (
            WorkerOperationRequest::TitleChanges(expected),
            CapabilityNodeMessage::TerminalTitleChangesResult(actual),
        ) => {
            if !actual.answers(expected) {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            Ok(WorkerOperationResult::TitleChanges(actual))
        }
        (
            WorkerOperationRequest::AgentDrain(expected),
            CapabilityNodeMessage::AgentDrainReply(actual),
        ) => {
            if actual.token_echo() != expected.token
                || actual.acknowledged_echo() != expected.acknowledged
            {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            Ok(WorkerOperationResult::AgentDrain(actual))
        }
        (
            WorkerOperationRequest::PluginJob(expected),
            CapabilityNodeMessage::PluginJobResult(actual),
        ) => {
            if !actual.answers(expected) {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            Ok(WorkerOperationResult::PluginJob(actual))
        }
        (
            WorkerOperationRequest::WorktreeMutation(expected),
            CapabilityNodeMessage::WorktreeMutationResult(actual),
        ) => {
            use orchbee_capability_node_protocol::WorktreeMutationJobAction;
            if actual.operation_id != expected.operation_id {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            let expected_job = match &expected.action {
                // Start mints the Job identity: the echoed Job ID is the
                // request's own operation identity.
                WorktreeMutationJobAction::Start(_) => expected.operation_id,
                WorktreeMutationJobAction::Poll { job_id }
                | WorktreeMutationJobAction::Cancel { job_id } => *job_id,
            };
            if actual.job_id != expected_job {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            if !expected.action.admits(&actual.outcome) {
                return Err(WorkerResponseFailure::WrongResultKind);
            }
            Ok(WorkerOperationResult::WorktreeMutation(actual))
        }
        (
            _,
            CapabilityNodeMessage::AuthorizedTerminalLaunch(_)
            | CapabilityNodeMessage::AuthorizedTerminalStart(_)
            | CapabilityNodeMessage::TerminalGraphicsDecodeRequest(_)
            | CapabilityNodeMessage::TerminalViewerRequest(_)
            | CapabilityNodeMessage::TerminalSendRequest(_)
            | CapabilityNodeMessage::AgentDrainRequest(_)
            | CapabilityNodeMessage::TerminalTitlesRequest(_)
            | CapabilityNodeMessage::TerminalTitleChangesRequest(_)
            | CapabilityNodeMessage::WorktreeMutationRequest(_)
            | CapabilityNodeMessage::PluginJobRequest(_),
        ) => Err(WorkerResponseFailure::WrongDirection),
        (
            WorkerOperationRequest::Viewer(_) | WorkerOperationRequest::GraphicsDecode(_),
            CapabilityNodeMessage::TerminalLaunchResult(_)
            | CapabilityNodeMessage::TerminalStartResult(_),
        )
        | (_, CapabilityNodeMessage::TerminalViewerResult(_))
        | (WorkerOperationRequest::Launch(_), CapabilityNodeMessage::TerminalStartResult(_))
        | (WorkerOperationRequest::Start(_), CapabilityNodeMessage::TerminalLaunchResult(_))
        | (
            WorkerOperationRequest::Send(_),
            CapabilityNodeMessage::TerminalLaunchResult(_)
            | CapabilityNodeMessage::TerminalStartResult(_),
        )
        | (_, CapabilityNodeMessage::AgentDrainReply(_))
        | (_, CapabilityNodeMessage::TerminalTitlesResult(_))
        | (_, CapabilityNodeMessage::TerminalTitleChangesResult(_))
        | (_, CapabilityNodeMessage::TerminalSendResult(_))
        | (_, CapabilityNodeMessage::PluginJobResult(_))
        | (_, CapabilityNodeMessage::WorktreeMutationResult(_)) => {
            Err(WorkerResponseFailure::WrongResultKind)
        }
        (
            WorkerOperationRequest::WorktreeJob(expected),
            CapabilityNodeMessage::WorktreeJobResult(actual),
        ) => {
            use orchbee_capability_node_protocol::WorktreeJobAction;
            if actual.operation_id != expected.operation_id {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            let expected_job = match &expected.action {
                // Start mints the Job identity: the echoed Job ID is the
                // request's own operation identity.
                WorktreeJobAction::Start { .. }
                | WorktreeJobAction::StartStatus { .. }
                | WorktreeJobAction::StartStatusWithChanges { .. }
                | WorktreeJobAction::StartRemovalFacts { .. }
                | WorktreeJobAction::StartFolderStatus { .. }
                | WorktreeJobAction::StartSurvey(_) => expected.operation_id,
                WorktreeJobAction::Poll { job_id }
                | WorktreeJobAction::PollPart { job_id, .. }
                | WorktreeJobAction::Cancel { job_id } => *job_id,
            };
            if actual.job_id != expected_job {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            if !expected.action.admits(&actual.outcome) {
                return Err(WorkerResponseFailure::WrongResultKind);
            }
            Ok(WorkerOperationResult::WorktreeJob(actual))
        }
        (_, CapabilityNodeMessage::WorktreeJobRequest(_)) => {
            Err(WorkerResponseFailure::WrongDirection)
        }
        (_, CapabilityNodeMessage::AgentIntegrationJobRequest(_)) => {
            Err(WorkerResponseFailure::WrongDirection)
        }
        (
            WorkerOperationRequest::AgentIntegrationJob(expected),
            CapabilityNodeMessage::AgentIntegrationJobResult(actual),
        ) => {
            use orchbee_capability_node_protocol::AgentIntegrationJobAction;
            if actual.operation_id != expected.operation_id {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            let expected_job = match &expected.action {
                // Start mints the Job identity: the echoed Job ID is the
                // request's own operation identity.
                AgentIntegrationJobAction::Start { .. } => expected.operation_id,
                AgentIntegrationJobAction::Poll { job_id }
                | AgentIntegrationJobAction::Cancel { job_id } => *job_id,
            };
            if actual.job_id != expected_job {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            if !expected.action.admits(&actual.outcome) {
                return Err(WorkerResponseFailure::WrongResultKind);
            }
            Ok(WorkerOperationResult::AgentIntegrationJob(actual))
        }
        (_, CapabilityNodeMessage::AgentIntegrationJobResult(_)) => {
            Err(WorkerResponseFailure::WrongResultKind)
        }
        (_, CapabilityNodeMessage::AgentProbeJobRequest(_)) => {
            Err(WorkerResponseFailure::WrongDirection)
        }
        (
            WorkerOperationRequest::AgentProbeJob(expected),
            CapabilityNodeMessage::AgentProbeJobResult(actual),
        ) => {
            use orchbee_capability_node_protocol::AgentProbeJobAction;
            if actual.operation_id != expected.operation_id {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            let expected_job = match &expected.action {
                // A Start's job ID is its own operation identity.
                AgentProbeJobAction::Start { .. } | AgentProbeJobAction::StartModels { .. } => {
                    expected.operation_id
                }
                AgentProbeJobAction::Poll { job_id } | AgentProbeJobAction::Cancel { job_id } => {
                    *job_id
                }
            };
            if actual.job_id != expected_job {
                return Err(WorkerResponseFailure::MismatchedCorrelation);
            }
            if !expected.action.admits(&actual.outcome) {
                return Err(WorkerResponseFailure::WrongResultKind);
            }
            Ok(WorkerOperationResult::AgentProbeJob(actual))
        }
        (_, CapabilityNodeMessage::AgentProbeJobResult(_)) => {
            Err(WorkerResponseFailure::WrongResultKind)
        }
        (_, CapabilityNodeMessage::WorktreeJobResult(_))
        | (WorkerOperationRequest::Titles(_), _)
        | (WorkerOperationRequest::TitleChanges(_), _)
        | (WorkerOperationRequest::WorktreeJob(_), _)
        | (WorkerOperationRequest::PluginJob(_), _)
        | (WorkerOperationRequest::AgentIntegrationJob(_), _)
        | (WorkerOperationRequest::AgentProbeJob(_), _)
        | (WorkerOperationRequest::WorktreeMutation(_), _) => {
            Err(WorkerResponseFailure::WrongResultKind)
        }
        (
            WorkerOperationRequest::AgentDrain(_),
            CapabilityNodeMessage::TerminalLaunchResult(_)
            | CapabilityNodeMessage::TerminalStartResult(_),
        ) => Err(WorkerResponseFailure::WrongResultKind),
    }
}

fn validate_authorization(
    expected: TerminalOperationAuthorization,
    actual: TerminalOperationAuthorization,
) -> Result<(), WorkerResponseFailure> {
    if actual.operation_id() != expected.operation_id() {
        return Err(WorkerResponseFailure::MismatchedCorrelation);
    }
    if actual != expected {
        return Err(WorkerResponseFailure::MismatchedAuthorization);
    }
    Ok(())
}

fn classify_transport_error(error: &io::Error) -> WorkerTransportFailure {
    if matches!(
        error.kind(),
        io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock
    ) {
        WorkerTransportFailure::TimedOut
    } else if matches!(
        error.kind(),
        io::ErrorKind::UnexpectedEof
            | io::ErrorKind::ConnectionAborted
            | io::ErrorKind::ConnectionReset
            | io::ErrorKind::BrokenPipe
            | io::ErrorKind::NotConnected
    ) {
        WorkerTransportFailure::Closed
    } else {
        WorkerTransportFailure::Io(error.kind())
    }
}

#[cfg(test)]
mod tests;
