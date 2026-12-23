//! The Client connection worker: owns the Client executor's serialized command, attachment,
//! projection, and cleanup exchanges with correlated UI handoffs and bounded deadlines. It reports
//! exact evidence without mutating canonical UI state directly or replaying uncertain effects. It
//! runs its exchanges over the `SessionCarrier` port and reads its clocks, diagnostic log and
//! launch directory through the `WorkerHost` that its host lends it, so it names no transport,
//! thread, clock or environment of its own. Its entries are futures: its mailbox waits suspend it,
//! and its host polls it to completion.

use super::{ClientConnectionExit, SessionCarrier};
use crate::startup_directory::ClientStartupTarget;
use crate::terminal_projection::TerminalProjection;
use crate::terminal_viewport::{
    ViewportReadRejection, ViewportStep, ViewportWindowFailure, decode_viewport_window,
};
use crate::time::Clock;
use crate::workbench_client::diagnostics_port::{ContainedCommand, Diagnostics};
use crate::workbench_client::mailbox::{
    AdmissionError, BarrierKind, CausalSettlement, CommandLease, CommandMailbox, CompanionMarker,
    ControlAction, ControlActionFailure, CreatePrecommitOutcome, EventDeadline, EventError,
    MailboxClosed, MutationResult, PollKey, QueuedCommand, ReconcileMarker, SetupPollKey, Tagged,
    UiReply, ViewportOutcome, WorkerEvent,
};
use crate::workbench_projection::{
    ClientTerminalBinding, project_native_context_tabs, project_preferred_workspace,
};
use crate::workbench_state::{
    AttachTarget, BootstrapTarget, CarrierFailure, CleanupContinuation, ControllerMode,
    CreateOperation, CreateProjectionDecision, CreateTerminalProvenance, FrameIdentity,
    OperationDeadlines, PaneFault, PaneKey, PaneRef, PendingCloseResult, PendingCreateCommit,
    ReadyDecision, ReconcileStep, ReconcileTarget, RefreshDecision, SetupEventDisposition,
};
use orchbee_client_exchange::terminal::{OutcomeUnknownReason, SubmissionError};
use orchbee_client_exchange::time::Instant;
use orchbee_client_exchange::workbench::{
    PublicationReadError, PublicationReadFailure, SnapshotReadError, SnapshotReadFailure,
    WorkbenchTabCreateNotSubmitted, WorkbenchTabCreateRequest, WorkbenchTabCreateSubmission,
};
use orchbee_client_server_protocol::{
    ControlRejectedReason, ControlUnavailableReason, Geometry, HistoryDemand, ProjectionDemand,
    SessionId as ObcsSessionId, TerminalControlAction, TerminalControlOutcome,
    TerminalControlRequest, TerminalId as ObcsTerminalId, TerminalViewerAction,
    TerminalViewerOutcome, TerminalViewerRequest, ViewerRejectedReason, ViewerUnavailableReason,
    WorkerId as ObcsWorkerId,
};
use orchbee_terminal_protocol::{AttachmentId, HostEpoch};
use orchbee_workbench_protocol::{
    DeltaRejectionReason, PanelAgentAction, PanelAgentRequest, ProtocolVersion,
    PublicationReadIntent, SessionId as WorkbenchSessionId, Snapshot, SnapshotReadIntent,
    WorkbenchDirectoryPath, WorkbenchPublicationOutcome, WorkbenchSnapshotOutcome,
    apply_workbench_publication,
};
use std::{collections::VecDeque, io, num::NonZeroU64, sync::Arc, time::Duration};

mod close_reconciliation;
mod control_takeover;
mod current_directory;
mod image_paste;
mod membership;
mod panel;
mod quick_workspace;
mod startup_directory;
mod switch_membership;
mod tab_close;
mod tab_rename;
mod workspace_close;
mod workspace_setup;
mod worktree_launch;

type Result<Value> = std::result::Result<Value, CarrierFailure>;
type ReadyResult<Value> = std::result::Result<Value, ReadyFlowError>;

enum ReadyFlowError {
    Carrier(CarrierFailure),
    ForwardDrainExpired,
}

impl From<CarrierFailure> for ReadyFlowError {
    fn from(failure: CarrierFailure) -> Self {
        Self::Carrier(failure)
    }
}

/// Runs the worker over `carrier` from its startup until the mailbox closes or the connection
/// fails, and returns the evidence it retained. The mailbox closes when the worker ends, with the
/// failure that ended it.
pub async fn run_over<C: SessionCarrier>(
    carrier: C,
    host: WorkerHost,
    initial_geometry: Geometry,
    mailbox: Arc<CommandMailbox>,
    context: Option<ClientStartupTarget>,
) -> ClientConnectionExit {
    let mut exit = WorkerExit::new(Arc::clone(&mailbox));
    let mut executor = ClientExecutor::over(carrier, host, mailbox);
    executor.initial_context = context;
    let result = executor.run(initial_geometry).await;
    let failure = result.err();
    if let Some(failure) = failure {
        exit.failure = failure;
    }
    let returned = ClientConnectionExit::new(
        executor.pending_create.take(),
        executor.pending_panel.take(),
        executor.pending_close.take(),
        executor.pending_rename.take(),
    )
    .with_setup(executor.pending_setup.take())
    .with_workspace_close(executor.pending_workspace_close.take())
    .with_takeover(executor.pending_takeover.take());
    returned.with_unavailable_poll(executor.unavailable_poll.take())
}

/// Recovers a retained close's status over `carrier`, or a retired membership when `membership`,
/// and returns the evidence it kept; `exit` closes the mailbox with the failure that ended it.
pub async fn recover_status_over<C: SessionCarrier>(
    carrier: C,
    host: WorkerHost,
    mailbox: Arc<CommandMailbox>,
    membership: bool,
    exit: &mut WorkerExit,
) -> ClientConnectionExit {
    let mut executor = ClientExecutor::over(carrier, host, mailbox);
    executor.status_only = !membership;
    executor.membership_recovery = membership;
    if let Err(failure) = executor.run_ready_queue().await {
        exit.failure = failure;
    }
    ClientConnectionExit::new(
        executor.pending_create.take(),
        executor.pending_panel.take(),
        executor.pending_close.take(),
        executor.pending_rename.take(),
    )
    .with_unavailable_poll(executor.unavailable_poll.take())
}

/// Closes the mailbox when the worker's run ends, by return or by unwinding, with the failure that
/// ended it.
pub struct WorkerExit {
    mailbox: Arc<CommandMailbox>,
    /// The failure the mailbox closes with: `WorkerExited` until the run records why it ended.
    pub failure: CarrierFailure,
}

impl WorkerExit {
    /// The guard over `mailbox`.
    pub fn new(mailbox: Arc<CommandMailbox>) -> Self {
        Self {
            mailbox,
            failure: CarrierFailure::WorkerExited,
        }
    }
}

impl Drop for WorkerExit {
    fn drop(&mut self) {
        self.mailbox.close(self.failure);
    }
}

/// What the worker reads of its host besides its carrier; it reads no clock, log, or environment
/// of its own.
pub struct WorkerHost {
    /// The carrier's clock, which every deadline of the worker runs on.
    pub clock: Clock,
    /// The clock that the ready queue's deferrals count on, which the worker sleeps by while only
    /// deferred work is queued. It runs apart from the carrier's clock, so a carrier clock that a
    /// script holds still never holds back a deferred retry.
    pub deferral_clock: Box<dyn Fn() -> Instant>,
    /// The host's diagnostic log, which records the faults that the worker contained.
    pub diagnostics: Box<dyn Diagnostics>,
    /// Where this Client was launched from, read each time a quick Workspace falls back to it.
    pub launch_directory: LaunchDirectory,
}

/// Reads the directory this Client was launched from; `None` when it names no Workbench directory.
type LaunchDirectory = fn() -> io::Result<Option<WorkbenchDirectoryPath>>;

struct ClientExecutor<C> {
    initial_context: Option<ClientStartupTarget>,
    status_only: bool,
    membership_recovery: bool,
    unavailable_poll: Option<crate::workbench_state::retired_membership::UnavailablePoll>,
    carrier: C,
    /// The carrier's clock, which every deadline of the worker runs on.
    clock: Clock,
    /// The clock that the ready queue's deferrals count on.
    deferral_clock: Box<dyn Fn() -> Instant>,
    diagnostics: Box<dyn Diagnostics>,
    launch_directory: LaunchDirectory,
    mailbox: Arc<CommandMailbox>,
    /// Live viewer attachments keyed by exact pane incarnation. The shared
    /// server-side HostViewers budget (8 slots) bounds this collection; the
    /// reconcile command is the only writer that installs new entries.
    attachments: Vec<AttachedTerminal>,
    /// The terminals whose attach the Server answered busy, with the first and the latest such
    /// answer of the stretch, so an attach it has no room for settles past [`ROOM_GRACE`].
    busy_attaches: Vec<BusyAttach>,
    workbench_baseline: Option<Snapshot>,
    pending_create: Option<PendingCreateCommit>,
    pending_panel: Option<crate::workbench_state::PendingPanelCommit>,
    pending_close: Option<PendingCloseResult>,
    pending_rename: Option<crate::workbench_state::tab_rename::RenameWorkerEvidence>,
    pending_setup: Option<crate::workbench_state::workspace_setup::SetupWorkerEvidence>,
    pending_workspace_close:
        Option<crate::workbench_state::workspace_close::WorkspaceCloseEvidence>,
    pending_takeover: Option<crate::workbench_state::control_takeover::TakeoverEvidence>,
}

/// The deferral-clock backoff before a reconcile that yielded on `ServerBusy`
/// re-enters the queue — the same slice the in-lease retry wait used, now
/// spent off the lease so queued live work runs first.
const RECONCILE_BUSY_RETRY: Duration = Duration::from_millis(10);

/// The pauses before a viewer request answered `ServerBusy` is sent again, as the window client
/// paces it. A busy answer took nothing, the viewer included; past the last pause the request
/// settles as refused, so one busy pane holds the lease, and the panes queued behind it, for about
/// half a second rather than until the operation deadline.
const VIEWER_BUSY_RETRY_PAUSES: [Duration; 7] = [
    Duration::from_millis(4),
    Duration::from_millis(8),
    Duration::from_millis(16),
    Duration::from_millis(32),
    Duration::from_millis(64),
    Duration::from_millis(128),
    Duration::from_millis(256),
];

/// How long an attach the Server keeps answering busy goes on trying before its pane settles as
/// waiting for room: about as long as a ready viewer request's busy retries last.
const ROOM_GRACE: Duration = Duration::from_millis(500);

/// How long after a busy answer for a terminal another one still continues its stretch: longer
/// than the longest pause between the tries of a pane that waits for room, so such a pane settles
/// at its first busy answer.
const BUSY_STRETCH_GAP: Duration = Duration::from_secs(10);

/// How many terminals the executor remembers a stretch of busy attach answers for.
const BUSY_ATTACHES: usize = 64;

/// A stretch of busy answers to the attaches of one terminal.
struct BusyAttach {
    action: TerminalViewerAction,
    first: Instant,
    latest: Instant,
}

/// How a ready-lease viewer request answers `ServerBusy`.
#[derive(Clone, Copy)]
enum BusyRetry {
    /// Asks again after each of [`VIEWER_BUSY_RETRY_PAUSES`], then answers the busy outcome.
    Bounded,
    /// Asks again within the operation deadline: a Detach that releases a refused viewer has no
    /// gentler settlement than the deadline's.
    UntilDeadline,
}

fn settled_record(record: &[u8]) -> bool {
    orchbee_terminal_protocol::decode_transport_envelope(record)
        .is_ok_and(|envelope| matches!(envelope.kind, 15 | 19))
}

#[derive(Clone)]
struct SetupTarget {
    key: PaneRef,
    index: usize,
    provenance: CreateTerminalProvenance,
    attach: TerminalViewerAction,
    deadlines: Option<OperationDeadlines>,
    /// The geometry this pane converges to during setup. The focus pane uses
    /// the mailbox's latest observed geometry; reconcile targets carry their
    /// own recorded geometry.
    geometry: Option<Geometry>,
    /// Reconcile targets settle attach failures as pane-local `PaneFailed`
    /// notices; operation targets use the focus-scoped `SetupWithoutAttachment`
    /// settlement, which only the Switching phase can consume.
    fault_on_failure: bool,
    expected_host: Option<Box<orchbee_agent_observation_protocol::AgentLaunchBinding>>,
}

impl SetupTarget {
    fn bootstrap(target: BootstrapTarget) -> Result<Self> {
        Ok(Self {
            key: target.pane_ref(),
            index: target.selected().index(),
            provenance: CreateTerminalProvenance::BindingOnly,
            attach: attach_binding(
                target.session_id(),
                target.binding().ok_or(CarrierFailure::Protocol)?,
            )?,
            deadlines: None,
            geometry: None,
            fault_on_failure: false,
            expected_host: None,
        })
    }

    fn operation(target: AttachTarget) -> Result<Self> {
        Ok(Self {
            key: target.pane_ref(),
            index: target.selected().index(),
            provenance: target.provenance().clone(),
            attach: attach_binding(
                target.session_id(),
                target.binding().ok_or(CarrierFailure::Protocol)?,
            )?,
            deadlines: Some(target.deadlines()),
            geometry: None,
            fault_on_failure: false,
            expected_host: target.expected_host,
        })
    }

    /// A reconcile-minted attach target: the pane's own binding and recorded
    /// geometry, with the reconcile's single absolute deadline.
    fn reconcile(target: &ReconcileTarget, deadlines: OperationDeadlines) -> Result<Self> {
        Ok(Self {
            key: target.pane_ref().clone(),
            index: target.index(),
            provenance: target.provenance().clone(),
            attach: attach_binding(target.session_id(), target.binding())?,
            deadlines: Some(deadlines),
            geometry: Some(target.geometry()),
            fault_on_failure: true,
            expected_host: None,
        })
    }
}

#[derive(Clone, Copy, Eq, PartialEq)]
enum ControlFrame {
    Request,
    Waiting,
}

struct AttachedTerminal {
    control_observation_due: Option<Instant>,
    control_frame: Option<ControlFrame>,
    key: PaneRef,
    attachment_id: orchbee_client_server_protocol::ViewerId,
    /// `Some` while the setup pipeline is unfinished — including a reconcile
    /// setup that yielded on `ServerBusy`, which leaves the half-installed
    /// viewer parked for the next reconcile pass to dispose and re-attach.
    setup: Option<SetupTarget>,
    /// Whether the `Attached` event settled `Applied` — the record learned
    /// the attachment. Disposing an announced half-setup owes the pane a
    /// `ViewerLost` notice; an unannounced one is silent.
    announced: bool,
    mode: Option<ControllerMode>,
    next_sequence: u64,
    accepted_geometry: Option<Geometry>,
    /// Outer-terminal colors this controller incarnation last reported.
    reported_host_colors: Option<crate::client_view::TerminalQueryColors>,
}

#[derive(Clone, Copy)]
enum SetupOwner<'lease> {
    Startup {
        cutoff: Instant,
    },
    Lease(&'lease CommandLease),
    /// Reconcile-owned setup: identical lease fencing to `Lease`, except a
    /// `ServerBusy` retry wait yields `Deadline` instead of holding the
    /// command lease — `run_reconcile` requeues the marker deferred so queued
    /// live work proceeds while the busy pane backs off.
    Reconcile(&'lease CommandLease),
}

/// The outcome of one bounded reconcile step. `Done` consumes the step;
/// `Retry` rotates it behind the remaining plan for a deferred retry; and
/// `Expired` ends the episode — the shared deadline is spent, so the marker
/// is dropped without requeue or a fresh budget.
enum ReconcileProgress {
    Done,
    Retry,
    Expired,
}

impl SetupOwner<'_> {
    fn forward_cutoff(self, target: &SetupTarget) -> Result<Instant> {
        match self {
            Self::Startup { cutoff } => Ok(cutoff),
            Self::Lease(_) | Self::Reconcile(_) => target
                .deadlines
                .map(OperationDeadlines::forward_cutoff)
                .ok_or(CarrierFailure::Protocol),
        }
    }
}

enum SetupCompletion {
    Ready,
    StableWithoutViewer,
    Superseded,
}

#[derive(Clone, Copy)]
enum SetupEntryExpiry {
    Retire,
    SettleSwitch,
}

enum InitialAttachResult {
    Outcome(TerminalViewerOutcome),
    Superseded,
    EntryExpired,
}

/// What the Server settled for one viewport demand leg.
#[derive(Clone, Copy, Eq, PartialEq)]
enum DemandLeg {
    Applied,
    /// A refusal or unavailability, which can leave the viewer slot under the refused demand.
    Refused,
}

impl<C: SessionCarrier> ClientExecutor<C> {
    /// The executor over `carrier`, reading the rest of its host through `host`.
    fn over(carrier: C, host: WorkerHost, mailbox: Arc<CommandMailbox>) -> Self {
        let WorkerHost {
            clock,
            deferral_clock,
            diagnostics,
            launch_directory,
        } = host;
        Self {
            carrier,
            initial_context: None,
            status_only: false,
            membership_recovery: false,
            unavailable_poll: None,
            clock,
            deferral_clock,
            diagnostics,
            launch_directory,
            mailbox,
            attachments: Vec::new(),
            busy_attaches: Vec::new(),
            workbench_baseline: None,
            pending_create: None,
            pending_panel: None,
            pending_close: None,
            pending_rename: None,
            pending_setup: None,
            pending_workspace_close: None,
            pending_takeover: None,
        }
    }

    async fn run(&mut self, initial_geometry: Geometry) -> Result<()> {
        let startup_deadline = self
            .carrier
            .submission_ceiling()
            .ok_or(CarrierFailure::Protocol)?;
        let Some(bootstrap) = self.bootstrap(initial_geometry, startup_deadline).await? else {
            self.carrier.set_submission_ceiling(None);
            return self.run_ready_queue().await;
        };
        if bootstrap.binding().is_none() {
            self.carrier.set_submission_ceiling(None);
            return self.run_ready_queue().await;
        }
        let target = SetupTarget::bootstrap(bootstrap)?;
        if !matches!(
            self.setup_target(
                target,
                SetupOwner::Startup {
                    cutoff: startup_deadline,
                },
                SetupEntryExpiry::Retire,
            )
            .await?,
            SetupCompletion::Ready | SetupCompletion::StableWithoutViewer
        ) {
            return Err(CarrierFailure::Protocol);
        }
        self.carrier.set_submission_ceiling(None);
        self.run_ready_queue().await
    }

    async fn bootstrap(
        &mut self,
        initial_geometry: Geometry,
        startup_deadline: Instant,
    ) -> Result<Option<BootstrapTarget>> {
        self.ensure_before(startup_deadline)?;
        let snapshot_request = self
            .mailbox
            .allocate_workbench_request_id()
            .map_err(closed)?;
        let WorkbenchSnapshotOutcome::Available { snapshot } =
            self.read_workbench_before(snapshot_request, startup_deadline)?
        else {
            return Err(CarrierFailure::Transport);
        };
        let (snapshot, created) =
            self.directory_startup(snapshot, initial_geometry, startup_deadline)?;

        #[allow(unused_mut)]
        let mut selection = None;
        let cache = if let Some((cache, member)) = created {
            selection = Some(member);
            Ok(cache)
        } else if let Some(target) = self
            .initial_context
            .as_ref()
            .and_then(ClientStartupTarget::context)
        {
            if target.session_id != snapshot.session_id {
                return Err(CarrierFailure::AuthorityDivergence);
            }
            project_native_context_tabs(&snapshot, &target.location)
        } else if let Some(cache) = self.remembered_startup(&snapshot, &mut selection)? {
            Ok(cache)
        } else {
            project_preferred_workspace(&snapshot)
        }
        .map_err(|_error| CarrierFailure::AuthorityDivergence)?;
        if let Some(ClientStartupTarget::Agent(target)) = &self.initial_context {
            // This read shares the startup deadline and precedes any attachment.
            confirm_agent_target(
                &mut self.carrier,
                &self.clock,
                &self.mailbox,
                &snapshot,
                target,
                startup_deadline,
            )
            .map_err(|()| CarrierFailure::AuthorityDivergence)?;
            selection = Some(crate::workbench_projection::ClientMemberTarget {
                tab: target.tab.clone(),
                panel: target.panel.clone(),
                presentation: target.member.clone(),
            });
        }
        if let Some(ClientStartupTarget::MainTerminal(_, target)) = &self.initial_context {
            let primary = cache
                .tab_index(&target.tab)
                .and_then(|index| cache.tabs().get(index))
                .and_then(|tab| tab.panel_by_id(&target.panel))
                .is_some_and(|panel| panel.is_main(&target.presentation));
            if !primary {
                return Err(CarrierFailure::AuthorityDivergence);
            }
            selection = Some(target.as_ref().clone());
        }
        self.publish_and_wait(
            WorkerEvent::Bootstrap { cache, selection },
            EventDeadline::Startup(startup_deadline),
            startup_deadline,
        )
        .await?
        .into_bootstrap()
    }

    fn remembered_startup(
        &self,
        snapshot: &orchbee_workbench_protocol::Snapshot,
        selection: &mut Option<crate::workbench_projection::ClientMemberTarget>,
    ) -> Result<Option<crate::workbench_projection::ClientContextTabs>> {
        if let Some(ClientStartupTarget::LocalDirectory {
            position, fallback, ..
        }) = &self.initial_context
        {
            let Some(position) = position else {
                let location = crate::workbench_projection::preferred_workspace_location(snapshot)
                    .map_err(|_| CarrierFailure::AuthorityDivergence)?;
                return project_native_context_tabs(snapshot, &location)
                    .map(Some)
                    .map_err(|_| CarrierFailure::AuthorityDivergence);
            };
            let (cache, member, changed) = crate::startup_preference::resolve(snapshot, position)
                .map_err(|_| CarrierFailure::AuthorityDivergence)?;
            *selection = member;
            fallback.store(changed, std::sync::atomic::Ordering::Release);
            return Ok(Some(cache));
        }

        Ok(None)
    }

    async fn setup_target(
        &mut self,
        target: SetupTarget,
        owner: SetupOwner<'_>,
        entry_expiry: SetupEntryExpiry,
    ) -> Result<SetupCompletion> {
        // Exactly one live attachment per pane incarnation; other panes coexist.
        if self.attached_ref(&target.key).is_ok() {
            return Err(CarrierFailure::Protocol);
        }
        let forward_cutoff = owner.forward_cutoff(&target)?;
        if !self.setup_is_current(owner, &target.key)? {
            return Ok(SetupCompletion::Superseded);
        }
        if !target.provenance.attachable() {
            return self
                .settle_without_attachment(&target, forward_cutoff, false)
                .await;
        }
        if let SetupOwner::Lease(lease) | SetupOwner::Reconcile(lease) = owner {
            self.release_companion_viewers(lease, &target.key, forward_cutoff)
                .await?;
        }

        let outcome = match self
            .viewer_for_initial_attach(
                owner,
                &target.key,
                target.attach.clone(),
                forward_cutoff,
                entry_expiry,
            )
            .await?
        {
            InitialAttachResult::Outcome(outcome) => outcome,
            InitialAttachResult::Superseded => return Ok(SetupCompletion::Superseded),
            InitialAttachResult::EntryExpired => {
                return self.settle_switch_entry_expired_setup(owner, &target).await;
            }
        };
        let TerminalViewerOutcome::Attached {
            attachment_id,
            host_epoch,
            host_terminal_id,
            ..
        } = outcome
        else {
            return match outcome {
                TerminalViewerOutcome::Rejected { .. }
                | TerminalViewerOutcome::Unavailable { .. } => {
                    if !self.setup_is_current(owner, &target.key)? {
                        Ok(SetupCompletion::Superseded)
                    } else if target.fault_on_failure {
                        self.settle_attach_fault(&target, &outcome, forward_cutoff)
                            .await
                    } else {
                        let no_room = matches!(
                            outcome,
                            TerminalViewerOutcome::Unavailable {
                                reason: ViewerUnavailableReason::ServerBusy
                            }
                        );
                        self.settle_without_attachment(&target, forward_cutoff, no_room)
                            .await
                    }
                }
                TerminalViewerOutcome::Empty {}
                | TerminalViewerOutcome::FeedbackAccepted {}
                | TerminalViewerOutcome::Detached {}
                | TerminalViewerOutcome::Record(_)
                | TerminalViewerOutcome::RowsRejected { .. } => Err(CarrierFailure::Protocol),
                TerminalViewerOutcome::Attached { .. } => unreachable!("matched attached outcome"),
            };
        };
        self.attachments.push(AttachedTerminal {
            control_observation_due: None,
            control_frame: None,
            key: target.key.clone(),
            attachment_id: attachment_id.clone(),
            setup: Some(target.clone()),
            announced: false,
            mode: None,
            next_sequence: 0,
            accepted_geometry: None,
            reported_host_colors: None,
        });
        if target.expected_host.as_ref().is_some_and(|expected| {
            host_epoch.as_str() != expected.host_epoch.as_str()
                || host_terminal_id.as_str() != expected.host_terminal_id.as_str()
        }) {
            // No poll or projection was admitted for this unexpected physical terminal.
            return self.cleanup_after_setup_failure(owner, &target).await;
        }
        if matches!(owner, SetupOwner::Startup { .. })
            && let Some(ClientStartupTarget::Agent(expected)) = &self.initial_context
            && (host_epoch.as_str() != expected.physical.host_epoch.as_str()
                || host_terminal_id.as_str() != expected.physical.host_terminal_id.as_str())
        {
            self.cleanup_startup_setup(owner, &target.key).await?;
            return Err(CarrierFailure::AuthorityDivergence);
        }
        let setup = self
            .finish_attached_setup(
                &target,
                owner,
                forward_cutoff,
                attachment_id.as_str(),
                host_epoch.as_str(),
                host_terminal_id,
            )
            .await;
        match setup {
            Ok(completion) => Ok(completion),
            Err(failure) if !self.carrier.is_connected() || self.mailbox.is_closed().is_some() => {
                Err(failure)
            }
            Err(failure)
                if !matches!(
                    failure,
                    CarrierFailure::Deadline | CarrierFailure::Transport
                ) =>
            {
                Err(failure)
            }
            Err(failure) if target.deadlines.is_none() => {
                self.cleanup_startup_setup(owner, &target.key).await?;
                Err(failure)
            }
            Err(_failure) => self.cleanup_after_setup_failure(owner, &target).await,
        }
    }

    async fn finish_attached_setup(
        &mut self,
        target: &SetupTarget,
        owner: SetupOwner<'_>,
        forward_cutoff: Instant,
        attachment_id: &str,
        host_epoch: &str,
        host_terminal_id: orchbee_client_server_protocol::HostTerminalId,
    ) -> Result<SetupCompletion> {
        self.finish_attached_setup_inner(
            target,
            owner,
            forward_cutoff,
            attachment_id,
            host_epoch,
            host_terminal_id,
        )
        .await
    }

    async fn finish_attached_setup_inner(
        &mut self,
        target: &SetupTarget,
        owner: SetupOwner<'_>,
        forward_cutoff: Instant,
        attachment_id: &str,
        host_epoch: &str,
        host_terminal_id: orchbee_client_server_protocol::HostTerminalId,
    ) -> Result<SetupCompletion> {
        let projection = TerminalProjection::new(
            AttachmentId::parse(attachment_id).map_err(|_error| CarrierFailure::Protocol)?,
            HostEpoch::parse(host_epoch).map_err(|_error| CarrierFailure::Protocol)?,
        )
        .with_host_terminal(host_terminal_id);
        if !self.setup_is_current(owner, &target.key)? {
            return Err(CarrierFailure::Deadline);
        }
        let installed = self
            .publish_and_wait(
                WorkerEvent::Attached {
                    key: target.key.clone(),
                    projection,
                },
                EventDeadline::Forward(forward_cutoff),
                forward_cutoff,
            )
            .await?;
        match installed {
            UiReply::AttachedSettled(SetupEventDisposition::Applied) => {}
            UiReply::AttachedSettled(SetupEventDisposition::Superseded { .. }) => {
                return Err(CarrierFailure::Deadline);
            }
            _ => return Err(CarrierFailure::Protocol),
        }
        self.attached_mut(&target.key)?.announced = true;
        if !self.setup_is_current(owner, &target.key)? {
            return Err(CarrierFailure::Deadline);
        }

        // Settled Host terminals retain readable viewers but refuse controller
        // attachment. That refusal must not retire the Client's navigation.
        let acquire = self
            .control_for_setup(
                owner,
                &target.key,
                TerminalControlAction::Acquire {
                    attachment_id: self.viewer_id_for(&target.key)?,
                },
                forward_cutoff,
            )
            .await?
            .ok_or(CarrierFailure::Deadline)?;
        let mode = match acquire {
            TerminalControlOutcome::Observed { .. } => return Err(CarrierFailure::Protocol),
            TerminalControlOutcome::Acquired { controller_id } => {
                ControllerMode::Controlling(controller_id)
            }
            TerminalControlOutcome::Rejected {
                reason: ControlRejectedReason::ControllerBusy | ControlRejectedReason::HostRejected,
            }
            | TerminalControlOutcome::Unavailable {
                reason: ControlUnavailableReason::TerminalRuntimeUnavailable,
            }
            | TerminalControlOutcome::OutcomeUnknown {} => ControllerMode::ReadOnly,
            TerminalControlOutcome::Rejected { .. }
            | TerminalControlOutcome::Unavailable { .. } => return Err(CarrierFailure::Deadline),
            TerminalControlOutcome::InputAccepted {}
            | TerminalControlOutcome::Resized { .. }
            | TerminalControlOutcome::Pasted { .. }
            | TerminalControlOutcome::HostColorsAccepted {}
            | TerminalControlOutcome::Cleared { .. }
            | TerminalControlOutcome::ResetAccepted { .. } => return Err(CarrierFailure::Protocol),
        };
        if !self.setup_is_current(owner, &target.key)? {
            return Err(CarrierFailure::Deadline);
        }
        self.set_attached_mode(&target.key, mode.clone())?;
        if let ControllerMode::Controlling(controller_id) = &mode {
            // A startup grant skips the first focus activation, so another Client can take it
            // before this one ever activates. Reading ownership keeps the local mode current,
            // so a later focus here claims the terminal instead of trusting a lost grant.
            self.attached_mut(&target.key)?.control_observation_due =
                Some(self.clock.now() + control_takeover::CONTROL_OBSERVATION_INTERVAL);
            if self
                .report_host_colors_for_setup(
                    owner,
                    &target.key,
                    controller_id.clone(),
                    forward_cutoff,
                )
                .await?
            {
                let geometry = match target.geometry {
                    Some(geometry) => geometry,
                    None => self.mailbox.latest_geometry().map_err(closed)?,
                };
                if !self
                    .resize_for_setup(
                        owner,
                        &target.key,
                        controller_id.clone(),
                        geometry,
                        forward_cutoff,
                    )
                    .await?
                {
                    return Err(CarrierFailure::Deadline);
                }
            }
        } else {
            self.publish_setup_configuration(&target.key, forward_cutoff)
                .await?;
        }

        loop {
            if !self.setup_is_current(owner, &target.key)? {
                return Err(CarrierFailure::Deadline);
            }
            let poll_key = self
                .allocate_setup_poll(owner, &target.key)?
                .ok_or(CarrierFailure::Deadline)?;
            let outcome = self
                .viewer_for_setup(
                    owner,
                    &target.key,
                    TerminalViewerAction::Poll {
                        attachment_id: self.viewer_id_for(&target.key)?,
                    },
                    forward_cutoff,
                )
                .await?
                .ok_or(CarrierFailure::Deadline)?;
            let record = match outcome {
                TerminalViewerOutcome::Empty {} => None,
                TerminalViewerOutcome::Record(record) => Some(record),
                TerminalViewerOutcome::Attached { .. }
                | TerminalViewerOutcome::FeedbackAccepted {}
                | TerminalViewerOutcome::Detached {}
                | TerminalViewerOutcome::RowsRejected { .. } => {
                    return Err(CarrierFailure::Protocol);
                }
                TerminalViewerOutcome::Rejected { .. }
                | TerminalViewerOutcome::Unavailable { .. } => {
                    return Err(CarrierFailure::Deadline);
                }
            };
            if record.as_deref().is_some_and(settled_record) {
                self.set_attached_mode(&target.key, ControllerMode::ReadOnly)?;
                self.attached_mut(&target.key)?.accepted_geometry = None;
                self.publish_setup_configuration(&target.key, forward_cutoff)
                    .await?;
            }
            self.mailbox
                .publish_poll_result_before(
                    poll_key.clone(),
                    record,
                    false,
                    forward_cutoff,
                    &self.clock,
                )
                .await
                .map_err(event)?;
            let causal = self
                .mailbox
                .take_causal_before(&poll_key, forward_cutoff, &self.clock)
                .await
                .map_err(event)?
                .ok_or(CarrierFailure::Deadline)?;
            let CausalSettlement::Feedback(feedback) = causal else {
                continue;
            };
            if !self.setup_is_current(owner, &target.key)? {
                return Err(CarrierFailure::Deadline);
            }
            let frame_applied = matches!(feedback, TerminalViewerAction::FrameApplied { .. });
            let result = self
                .viewer_for_setup(owner, &target.key, feedback, forward_cutoff)
                .await?
                .ok_or(CarrierFailure::Deadline)?;
            match result {
                TerminalViewerOutcome::FeedbackAccepted {} => {}
                TerminalViewerOutcome::Rejected { .. }
                | TerminalViewerOutcome::Unavailable { .. } => {
                    return Err(CarrierFailure::Deadline);
                }
                TerminalViewerOutcome::Attached { .. }
                | TerminalViewerOutcome::Detached {}
                | TerminalViewerOutcome::Empty {}
                | TerminalViewerOutcome::Record(_)
                | TerminalViewerOutcome::RowsRejected { .. } => {
                    return Err(CarrierFailure::Protocol);
                }
            }
            if !self.setup_is_current(owner, &target.key)? {
                return Err(CarrierFailure::Deadline);
            }
            if !frame_applied {
                continue;
            }
            let frame = FrameIdentity::new(poll_key.serial());
            match self
                .publish_and_wait(
                    WorkerEvent::FeedbackAccepted {
                        key: target.key.clone(),
                        frame,
                    },
                    EventDeadline::Forward(forward_cutoff),
                    forward_cutoff,
                )
                .await?
            {
                UiReply::FeedbackSettled(SetupEventDisposition::Applied) => {}
                UiReply::FeedbackSettled(SetupEventDisposition::Superseded { .. }) => {
                    return Err(CarrierFailure::Deadline);
                }
                _ => return Err(CarrierFailure::Protocol),
            }
            if !self.owns_global_ready(owner, &target.key)? {
                // A background pane's staged frame already converges its
                // record; the Ready phase belongs to the focus pane alone.
                self.attached_mut(&target.key)?.setup = None;
                return Ok(SetupCompletion::Ready);
            }
            let (mode, accepted_geometry) = self.attached_setup_facts(&target.key)?;
            let reply = self
                .publish_and_wait(
                    WorkerEvent::ReadyCandidate {
                        key: target.key.clone(),
                        mode: mode.clone(),
                        last_accepted_geometry: accepted_geometry,
                        frame,
                    },
                    EventDeadline::Forward(forward_cutoff),
                    forward_cutoff,
                )
                .await?;
            match reply {
                UiReply::Ready(ReadyDecision::Ready) => {
                    // Setup ordinals belong to its frozen cache. Ready work retains only identity.
                    self.attached_mut(&target.key)?.setup = None;
                    return Ok(SetupCompletion::Ready);
                }
                UiReply::Ready(ReadyDecision::Superseded) => {
                    return Err(CarrierFailure::Deadline);
                }
                UiReply::Ready(ReadyDecision::CatchUpResize(geometry)) => {
                    let ControllerMode::Controlling(controller_id) = mode else {
                        return Err(CarrierFailure::Protocol);
                    };
                    if !self
                        .resize_for_setup(
                            owner,
                            &target.key,
                            controller_id,
                            geometry,
                            forward_cutoff,
                        )
                        .await?
                    {
                        return Err(CarrierFailure::Deadline);
                    }
                }
                _ => return Err(CarrierFailure::Protocol),
            }
        }
    }

    async fn run_ready_queue(&mut self) -> Result<()> {
        loop {
            let mut lease = self
                .mailbox
                .recv(&*self.deferral_clock)
                .await
                .map_err(closed)?;
            if self.membership_recovery && !matches!(lease.record(), QueuedCommand::Refresh(_)) {
                return Err(CarrierFailure::Protocol);
            }
            if self.status_only
                && !matches!(lease.record(), QueuedCommand::ReconcileClose(marker) if marker.membership_recovery())
                && !matches!(lease.record(), QueuedCommand::Close(marker)
                if matches!(marker.operation().kind(), crate::workbench_state::CloseOperationKind::Read { .. }))
            {
                return Err(CarrierFailure::Protocol);
            }
            let create = match lease.record_mut() {
                QueuedCommand::Create(marker) => {
                    let request = marker.take_request().ok_or(CarrierFailure::Protocol)?;
                    let operation = marker.operation().clone();
                    Some((request, operation))
                }
                _ => None,
            };
            if let Some((request, operation)) = create {
                self.run_create(&lease, request, operation).await?;
            } else {
                let step = match lease.record() {
                    QueuedCommand::Input(tagged) => {
                        let deadline = self.next_operation_deadline();
                        settle_ready_flow(self.run_input(&lease, tagged, deadline).await)
                    }
                    QueuedCommand::Paste(tagged) => {
                        let deadline = self.next_operation_deadline();
                        settle_ready_flow(self.run_paste(&lease, tagged, deadline).await)
                    }
                    QueuedCommand::PasteImage(tagged) => {
                        let deadline = self.next_operation_deadline();
                        settle_ready_flow(self.run_paste_image(&lease, tagged, deadline).await)
                    }
                    QueuedCommand::Resize(tagged) => {
                        let deadline = self.next_operation_deadline();
                        settle_ready_flow(self.run_resize(&lease, tagged, deadline).await)
                    }
                    QueuedCommand::Poll(_) => {
                        let deadline = self.next_operation_deadline();
                        settle_ready_flow(self.run_poll(&lease, deadline).await)
                    }
                    QueuedCommand::Viewport(tagged) => {
                        let deadline = self.next_operation_deadline();
                        settle_ready_flow(self.run_viewport(&lease, tagged, deadline).await)
                    }
                    QueuedCommand::Selection(tagged) => {
                        let deadline = self.next_operation_deadline();
                        settle_ready_flow(self.run_selection(&lease, tagged, deadline).await)
                    }
                    QueuedCommand::ClearTerminal(tagged) => {
                        let deadline = self.next_operation_deadline();
                        settle_ready_flow(self.run_terminal_clear(&lease, tagged, deadline).await)
                    }
                    QueuedCommand::Switch(marker) => {
                        self.run_switch(&lease, marker.target().clone()).await
                    }
                    QueuedCommand::Create(_) => Err(CarrierFailure::Protocol),
                    QueuedCommand::Refresh(marker) => {
                        self.run_refresh(&lease, marker.clone()).await
                    }
                    QueuedCommand::Panel(marker) => {
                        self.run_panel(&lease, marker.operation().clone()).await
                    }
                    QueuedCommand::WorkspaceSetup(marker) => {
                        self.run_workspace_setup(&lease, marker.0.clone()).await
                    }
                    QueuedCommand::Rename(marker) => {
                        self.run_rename(&lease, marker.operation().clone()).await
                    }
                    QueuedCommand::Close(marker) => {
                        self.run_close(&lease, marker.operation().clone()).await
                    }
                    QueuedCommand::ReconcileClose(marker) => {
                        self.run_close_reconciliation(&lease, marker).await
                    }
                    QueuedCommand::ReconcilePanes(marker) => {
                        self.run_reconcile(&lease, marker).await
                    }
                    QueuedCommand::ReconcileCompanions(marker) => {
                        self.run_companion_reconcile(&lease, marker).await
                    }
                    QueuedCommand::WorkspaceCloseRead(read) => {
                        self.run_workspace_close_read(&lease, read).await
                    }
                };
                step?;
            }
            self.mailbox.finish_lease(lease).map_err(closed)?;
        }
    }

    /// Input serves the pane focused at admission; the pane must still hold a
    /// controlling lease. A focus-scoped command that arrives for a degraded
    /// or detached pane is dropped — pane-local failure never kills the
    /// session carrying unrelated panes.
    async fn run_input(
        &mut self,
        lease: &CommandLease,
        tagged: &Tagged<orchbee_client_server_protocol::ControlInput>,
        deadline: Instant,
    ) -> ReadyResult<()> {
        let (key, input) = (tagged.key(), tagged.value().clone());
        self.execution_desired(lease)?;
        // A queued input binds the exact attachment incarnation: once the pane
        // detached and re-bound, the fence drops the stale command instead of
        // replaying it against the new attachment.
        if self.attached_ref(key).is_err() {
            return Ok(());
        }
        let Some(controller) = self.controller_for(key)? else {
            return Ok(());
        };
        if !self
            .sync_host_colors_for_lease(lease, key, controller.clone(), deadline)
            .await?
        {
            return Ok(());
        }
        let sequence = self.next_control_sequence(key)?;
        let outcome = self
            .control_for_lease(
                lease,
                key,
                TerminalControlAction::Input {
                    attachment_id: self.viewer_id_for(key)?,
                    controller_id: controller,
                    sequence,
                    bytes: input,
                },
                deadline,
            )
            .await?;
        match outcome {
            TerminalControlOutcome::InputAccepted {} => Ok(()),
            outcome => {
                self.settle_control_failure(lease, key, ControlAction::Input, &outcome, deadline)
                    .await
            }
        }
    }

    /// A paste serves the pane focused at admission under the same fences as input. The Server
    /// hands it to the terminal, which writes it as one paste in the mode its program asked for.
    async fn run_paste(
        &mut self,
        lease: &CommandLease,
        tagged: &Tagged<orchbee_client_server_protocol::PasteContent>,
        deadline: Instant,
    ) -> ReadyResult<()> {
        let (key, content) = (tagged.key(), tagged.value().clone());
        self.execution_desired(lease)?;
        if self.attached_ref(key).is_err() {
            return Ok(());
        }
        let Some(controller) = self.controller_for(key)? else {
            return Ok(());
        };
        if !self
            .sync_host_colors_for_lease(lease, key, controller.clone(), deadline)
            .await?
        {
            return Ok(());
        }
        let sequence = self.next_control_sequence(key)?;
        let outcome = self
            .control_for_lease(
                lease,
                key,
                TerminalControlAction::Paste {
                    attachment_id: self.viewer_id_for(key)?,
                    controller_id: controller,
                    sequence,
                    content,
                },
                deadline,
            )
            .await?;
        match outcome {
            TerminalControlOutcome::Pasted { .. } => Ok(()),
            outcome => {
                self.settle_control_failure(lease, key, ControlAction::Paste, &outcome, deadline)
                    .await
            }
        }
    }

    async fn run_resize(
        &mut self,
        lease: &CommandLease,
        tagged: &Tagged<Geometry>,
        deadline: Instant,
    ) -> ReadyResult<()> {
        let key = tagged.key().clone();
        let geometry = *tagged.value();
        self.execution_desired(lease)?;
        // Same incarnation fence as input: a queued resize that outlived its
        // attachment is dropped, never replayed to a re-bound viewer.
        if self.attached_ref(&key).is_err() {
            return Ok(());
        }
        let Some(controller) = self.controller_for(&key)? else {
            return Ok(());
        };
        if !self
            .sync_host_colors_for_lease(lease, &key, controller.clone(), deadline)
            .await?
        {
            return Ok(());
        }
        let sequence = self.next_control_sequence(&key)?;
        let outcome = self
            .control_for_lease(
                lease,
                &key,
                TerminalControlAction::Resize {
                    attachment_id: self.viewer_id_for(&key)?,
                    controller_id: controller,
                    sequence,
                    geometry,
                },
                deadline,
            )
            .await?;
        match outcome {
            TerminalControlOutcome::Resized { geometry: actual } if actual == geometry => {}
            // The accepted geometry stays the one the Host last took. Admission compares each
            // observed layout with the last size sent, so the next layout change sends again and
            // an unchanged layout never resends the refused size.
            outcome => {
                return self
                    .settle_control_failure(lease, &key, ControlAction::Resize, &outcome, deadline)
                    .await;
            }
        }
        self.set_accepted_geometry(&key, geometry)?;
        let cutoff = self.effective_lease_cutoff(lease, deadline)?;
        self.publish_ready_setup_configuration(lease, &key, deadline, cutoff)
            .await
    }

    /// One retained-history step for a pane incarnation. Every leg runs
    /// under the ready-lease fences — the pane must still be the canonical
    /// record with a live attachment — and each step's outcome publishes as
    /// a fire-and-forget `ViewportOutcome` notice. The viewport core in the UI
    /// owns the state machine; this executor only guarantees the action ran
    /// against a still-admitted attachment and reports what the host said.
    async fn run_viewport(
        &mut self,
        lease: &CommandLease,
        tagged: &Tagged<ViewportStep>,
        deadline: Instant,
    ) -> ReadyResult<()> {
        let key = tagged.key().clone();
        let step = *tagged.value();
        if self.attached_ref(&key).is_err() || !self.pane_admitted(lease, &key)? {
            return Ok(());
        }
        if let Some(controller) = self.controller_for(&key)? {
            self.sync_host_colors_for_lease(lease, &key, controller, deadline)
                .await?;
        }
        let attachment_id = self.viewer_id_for(&key)?;
        let outcome = match step {
            ViewportStep::Enter | ViewportStep::EnterTail => {
                let demand = if step == ViewportStep::EnterTail {
                    ProjectionDemand::Active
                } else {
                    ProjectionDemand::Paused
                };
                let Some(outcome) = self
                    .viewport_enter(lease, &key, &attachment_id, demand, deadline)
                    .await?
                else {
                    return Ok(());
                };
                outcome
            }
            ViewportStep::Read {
                origin,
                row_count,
                revision,
                generation,
                request_sequence,
                maximum_bytes,
            } => {
                let Some((_, outcome)) = self
                    .viewer_for_ready_lease(
                        lease,
                        &key,
                        TerminalViewerAction::ReadViewportRows {
                            detail: orchbee_client_server_protocol::ViewerRowDetail::Render,
                            attachment_id,
                            origin,
                            row_count,
                            revision,
                            generation,
                            request_sequence,
                            maximum_bytes,
                        },
                        deadline,
                    )
                    .await?
                else {
                    return Ok(());
                };
                match outcome {
                    TerminalViewerOutcome::Record(record) => {
                        match decode_viewport_window(&record, maximum_bytes) {
                            Ok(window) => ViewportOutcome::Window {
                                request_sequence,
                                window: Box::new(window),
                            },
                            Err(ViewportWindowFailure::Invalid) => {
                                return Err(ReadyFlowError::Carrier(CarrierFailure::Protocol));
                            }
                            Err(ViewportWindowFailure::MemoryLimit) => ViewportOutcome::ReadRejected {
                                request_sequence,
                                rejection: ViewportReadRejection::Typed(
                                    orchbee_client_server_protocol::ViewerRowsRejectedReason::ResourceExhausted,
                                ),
                            },
                        }
                    }
                    TerminalViewerOutcome::RowsRejected { reason } => {
                        ViewportOutcome::ReadRejected {
                            request_sequence,
                            rejection: ViewportReadRejection::Typed(reason),
                        }
                    }
                    // The Server released the viewer whose read the Host answered this way.
                    TerminalViewerOutcome::Rejected {
                        reason: ViewerRejectedReason::HostRejected,
                    } => return self.dispose_lost_viewer(lease, &key, deadline).await,
                    // A read still busy past its retries took nothing; the viewer is as it was.
                    TerminalViewerOutcome::Rejected { .. }
                    | TerminalViewerOutcome::Unavailable {
                        reason: ViewerUnavailableReason::ServerBusy,
                    } => ViewportOutcome::ReadRejected {
                        request_sequence,
                        rejection: ViewportReadRejection::Host,
                    },
                    TerminalViewerOutcome::Unavailable {
                        reason: ViewerUnavailableReason::TerminalRuntimeUnavailable,
                    } => return self.dispose_lost_viewer(lease, &key, deadline).await,
                    TerminalViewerOutcome::Unavailable { .. } => {
                        return self.settle_pane_viewer_lost(lease, &key, deadline).await;
                    }
                    TerminalViewerOutcome::Attached { .. }
                    | TerminalViewerOutcome::FeedbackAccepted {}
                    | TerminalViewerOutcome::Detached {}
                    | TerminalViewerOutcome::Empty {} => {
                        return Err(ReadyFlowError::Carrier(CarrierFailure::Protocol));
                    }
                }
            }
            ViewportStep::Ack {
                request_sequence,
                generation,
                revision,
            } => {
                let Some((_, outcome)) = self
                    .viewer_for_ready_lease(
                        lease,
                        &key,
                        TerminalViewerAction::RowsApplied {
                            attachment_id,
                            request_sequence,
                            generation,
                            revision,
                        },
                        deadline,
                    )
                    .await?
                else {
                    return Ok(());
                };
                match outcome {
                    TerminalViewerOutcome::FeedbackAccepted {} => ViewportOutcome::Ack {
                        request_sequence,
                        accepted: true,
                    },
                    TerminalViewerOutcome::RowsRejected { .. }
                    | TerminalViewerOutcome::Rejected { .. }
                    | TerminalViewerOutcome::Unavailable {
                        reason: ViewerUnavailableReason::ServerBusy,
                    } => ViewportOutcome::Ack {
                        request_sequence,
                        accepted: false,
                    },
                    TerminalViewerOutcome::Unavailable {
                        reason: ViewerUnavailableReason::TerminalRuntimeUnavailable,
                    } => return self.dispose_lost_viewer(lease, &key, deadline).await,
                    TerminalViewerOutcome::Unavailable { .. } => {
                        return self.settle_pane_viewer_lost(lease, &key, deadline).await;
                    }
                    TerminalViewerOutcome::Attached { .. }
                    | TerminalViewerOutcome::Detached {}
                    | TerminalViewerOutcome::Empty {}
                    | TerminalViewerOutcome::Record(_) => {
                        return Err(ReadyFlowError::Carrier(CarrierFailure::Protocol));
                    }
                }
            }
            ViewportStep::Recover => {
                let Some(outcome) = self
                    .viewport_recover(lease, &key, &attachment_id, deadline)
                    .await?
                else {
                    return Ok(());
                };
                outcome
            }
        };
        let cutoff = self.effective_lease_cutoff(lease, deadline)?;
        self.mailbox
            .publish_notice_before(
                WorkerEvent::ViewportOutcome {
                    key: key.clone(),
                    outcome,
                },
                cutoff,
                &self.clock,
            )
            .await
            .map_err(|error| self.ready_event_error(lease, &key, deadline, error))?;
        Ok(())
    }

    /// Clear uses the same viewer-only, one-shot request as the CLI; it sends no program input.
    async fn run_terminal_clear(
        &mut self,
        lease: &CommandLease,
        tagged: &Tagged<()>,
        deadline: Instant,
    ) -> ReadyResult<()> {
        let key = tagged.key();
        if self.attached_ref(key).is_err() || !self.pane_admitted(lease, key)? {
            return Ok(());
        }
        let cutoff = self.effective_lease_cutoff(lease, deadline)?;
        self.ensure_ready_before(lease, key, deadline, cutoff)?;
        let action = TerminalControlAction::Clear {
            attachment_id: self.viewer_id_for(key)?,
        };
        let mut outcome = self.control_once_ready(lease, key, action, deadline, cutoff)?;
        if !matches!(
            outcome,
            TerminalControlOutcome::Cleared { .. }
                | TerminalControlOutcome::Rejected { .. }
                | TerminalControlOutcome::Unavailable { .. }
                | TerminalControlOutcome::OutcomeUnknown {}
        ) {
            // An answer to another action says nothing of this clear; the pane alone hears so.
            self.diagnostics
                .fault_contained(ContainedCommand::Clear, &outcome);
            outcome = TerminalControlOutcome::OutcomeUnknown {};
        }
        self.mailbox
            .publish_notice_before(
                WorkerEvent::TerminalClearOutcome {
                    key: key.clone(),
                    outcome,
                },
                cutoff,
                &self.clock,
            )
            .await
            .map_err(|error| self.ready_event_error(lease, key, deadline, error))?;
        Ok(())
    }

    async fn run_selection(
        &mut self,
        lease: &CommandLease,
        tagged: &Tagged<crate::workbench_client::terminal_selection::Command>,
        deadline: Instant,
    ) -> ReadyResult<()> {
        let key = tagged.key().clone();
        if self.attached_ref(&key).is_err() || !self.pane_admitted(lease, &key)? {
            return Ok(());
        }
        let command = *tagged.value();
        let action = command.viewer_action(self.viewer_id_for(&key)?);
        let Some((_, outcome)) = self
            .viewer_for_ready_lease(lease, &key, action, deadline)
            .await?
        else {
            return Ok(());
        };
        if matches!(
            outcome,
            TerminalViewerOutcome::Unavailable {
                reason: ViewerUnavailableReason::TerminalRuntimeUnavailable,
            }
        ) {
            return self.dispose_lost_viewer(lease, &key, deadline).await;
        }
        // A selection still busy past its retries took nothing and is published below, where the
        // pane hears it failed.
        if matches!(
            outcome,
            TerminalViewerOutcome::Unavailable {
                reason: ViewerUnavailableReason::WorkbenchUnavailable,
            }
        ) {
            return self.settle_pane_viewer_lost(lease, &key, deadline).await;
        }
        let cutoff = self.effective_lease_cutoff(lease, deadline)?;
        self.mailbox
            .publish_notice_before(
                WorkerEvent::SelectionOutcome {
                    key: key.clone(),
                    command,
                    outcome,
                },
                cutoff,
                &self.clock,
            )
            .await
            .map_err(|error| self.ready_event_error(lease, &key, deadline, error))?;
        Ok(())
    }

    /// One demand-setting leg: what the Server settled, or `None` when the
    /// pane left the admitted set mid-flight or its runtime was lost and the
    /// caller must drop the whole step.
    async fn viewport_leg(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        action: TerminalViewerAction,
        deadline: Instant,
    ) -> ReadyResult<Option<DemandLeg>> {
        let Some((_, outcome)) = self
            .viewer_for_ready_lease(lease, key, action, deadline)
            .await?
        else {
            return Ok(None);
        };
        match outcome {
            TerminalViewerOutcome::FeedbackAccepted {} => Ok(Some(DemandLeg::Applied)),
            TerminalViewerOutcome::Unavailable {
                reason: ViewerUnavailableReason::TerminalRuntimeUnavailable,
            } => {
                self.dispose_lost_viewer(lease, key, deadline).await?;
                Ok(None)
            }
            TerminalViewerOutcome::Rejected { .. } | TerminalViewerOutcome::Unavailable { .. } => {
                Ok(Some(DemandLeg::Refused))
            }
            TerminalViewerOutcome::Attached { .. }
            | TerminalViewerOutcome::Detached {}
            | TerminalViewerOutcome::Empty {}
            | TerminalViewerOutcome::Record(_)
            | TerminalViewerOutcome::RowsRejected { .. } => {
                Err(ReadyFlowError::Carrier(CarrierFailure::Protocol))
            }
        }
    }

    /// Entry's demand pair: `ViewingHistory` then the requested projection demand.
    /// Manual history pauses frames; automatic tail must keep them active. A refused first
    /// leg settles `applied:false` without the second; a failed second leg
    /// runs the single reset leg (`FollowingBottom`), and a reset that fails
    /// settles as a refused exit leg instead of guessing.
    async fn viewport_enter(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        attachment_id: &orchbee_client_server_protocol::ViewerId,
        projection_demand: ProjectionDemand,
        deadline: Instant,
    ) -> ReadyResult<Option<ViewportOutcome>> {
        let applied = self
            .viewport_leg(
                lease,
                key,
                TerminalViewerAction::SetHistoryDemand {
                    attachment_id: attachment_id.clone(),
                    demand: HistoryDemand::ViewingHistory,
                },
                deadline,
            )
            .await?;
        let outcome = match applied {
            None => return Ok(None),
            Some(DemandLeg::Refused) => ViewportOutcome::Enter { applied: false },
            Some(DemandLeg::Applied) => match self
                .viewport_leg(
                    lease,
                    key,
                    TerminalViewerAction::SetProjectionDemand {
                        attachment_id: attachment_id.clone(),
                        demand: projection_demand,
                    },
                    deadline,
                )
                .await?
            {
                None => return Ok(None),
                Some(DemandLeg::Applied) => ViewportOutcome::Enter { applied: true },
                Some(DemandLeg::Refused) => match self
                    .viewport_leg(
                        lease,
                        key,
                        TerminalViewerAction::SetHistoryDemand {
                            attachment_id: attachment_id.clone(),
                            demand: HistoryDemand::FollowingBottom,
                        },
                        deadline,
                    )
                    .await?
                {
                    Some(DemandLeg::Applied) => ViewportOutcome::Enter { applied: false },
                    Some(DemandLeg::Refused) => {
                        self.release_refused_viewer(lease, key, deadline).await?;
                        return Ok(None);
                    }
                    None => return Ok(None),
                },
            },
        };
        Ok(Some(outcome))
    }

    /// `Recover`'s demand pair: `FollowingBottom` then `Active`. Any leg
    /// failure settles as a refused exit leg — recovery is the exit ramp
    /// itself and has nothing left to fall back to.
    async fn viewport_recover(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        attachment_id: &orchbee_client_server_protocol::ViewerId,
        deadline: Instant,
    ) -> ReadyResult<Option<ViewportOutcome>> {
        for demand in [
            TerminalViewerAction::SetHistoryDemand {
                attachment_id: attachment_id.clone(),
                demand: HistoryDemand::FollowingBottom,
            },
            TerminalViewerAction::SetProjectionDemand {
                attachment_id: attachment_id.clone(),
                demand: ProjectionDemand::Active,
            },
        ] {
            match self.viewport_leg(lease, key, demand, deadline).await? {
                Some(DemandLeg::Applied) => {}
                Some(DemandLeg::Refused) => {
                    self.release_refused_viewer(lease, key, deadline).await?;
                    return Ok(None);
                }
                None => return Ok(None),
            }
        }
        Ok(Some(ViewportOutcome::Recovered))
    }

    /// A refused viewer request can leave the Server's slot under a demand or frame flight the
    /// Client can no longer name: a refused exit leg leaves the viewer outside live following, and
    /// refused frame feedback leaves frames waiting for it. The viewer is released first; once the
    /// Server proves the slot gone, the pane takes the typed loss path, which parks a quiescent
    /// focus and leaves every other Panel and the connection as they were. A release the Server
    /// does not prove keeps the non-typed loss boundary.
    async fn release_refused_viewer(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        deadline: Instant,
    ) -> ReadyResult<()> {
        let Some((_, outcome)) = self
            .paced_viewer_for_ready_lease(
                lease,
                key,
                TerminalViewerAction::Detach {
                    attachment_id: self.viewer_id_for(key)?,
                },
                deadline,
                BusyRetry::UntilDeadline,
            )
            .await?
        else {
            return Ok(());
        };
        match outcome {
            TerminalViewerOutcome::Detached {}
            | TerminalViewerOutcome::Unavailable {
                reason: ViewerUnavailableReason::TerminalRuntimeUnavailable,
            } => self.dispose_lost_viewer(lease, key, deadline).await,
            TerminalViewerOutcome::Rejected { .. } | TerminalViewerOutcome::Unavailable { .. } => {
                self.settle_pane_viewer_lost(lease, key, deadline).await
            }
            TerminalViewerOutcome::Attached { .. }
            | TerminalViewerOutcome::Empty {}
            | TerminalViewerOutcome::FeedbackAccepted {}
            | TerminalViewerOutcome::Record(_)
            | TerminalViewerOutcome::RowsRejected { .. } => {
                Err(ReadyFlowError::Carrier(CarrierFailure::Protocol))
            }
        }
    }

    /// Polls run per pane incarnation: any exact member of the reconciled set
    /// polls continuously, focused or not. A Poll still busy past its retries
    /// took nothing and reads as empty. A viewer the Server holds no slot for,
    /// or one it released after a Host-rejected answer, is lost, and any other
    /// refusal releases the viewer first; either way the state owner decides
    /// whether the focus may park or must retire an active structural operation.
    async fn run_poll(&mut self, lease: &CommandLease, deadline: Instant) -> ReadyResult<()> {
        let poll_key = lease.poll_key().ok_or(CarrierFailure::Protocol)?;
        let key = poll_key.pane_ref().clone();
        if self.attached_ref(&key).is_err() || !self.pane_admitted(lease, &key)? {
            return Ok(());
        }
        if let Some(controller) = self.controller_for(&key)? {
            self.sync_host_colors_for_lease(lease, &key, controller, deadline)
                .await?;
        }
        self.prepare_control_frame(lease, &key, deadline).await?;
        let Some((request_id, outcome)) = self
            .viewer_for_ready_lease(
                lease,
                &key,
                TerminalViewerAction::Poll {
                    attachment_id: self.viewer_id_for(&key)?,
                },
                deadline,
            )
            .await?
        else {
            return Ok(());
        };
        let current = self.pane_admitted(lease, &key)?;
        if current {
            self.observe_controller(lease, &key, deadline).await?;
        }
        if current
            && matches!(
                outcome,
                TerminalViewerOutcome::Unavailable {
                    reason: ViewerUnavailableReason::TerminalRuntimeUnavailable
                }
            )
        {
            self.unavailable_poll = Some(
                crate::workbench_state::retired_membership::UnavailablePoll {
                    request_id,
                    poll: poll_key.clone(),
                },
            );
        }
        let record = match outcome {
            TerminalViewerOutcome::Empty {} => None,
            TerminalViewerOutcome::Record(record) => Some(record),
            TerminalViewerOutcome::Rejected { .. } | TerminalViewerOutcome::Unavailable { .. }
                if !current =>
            {
                return Ok(());
            }
            TerminalViewerOutcome::Unavailable {
                reason: ViewerUnavailableReason::TerminalRuntimeUnavailable,
            }
            | TerminalViewerOutcome::Rejected {
                reason:
                    ViewerRejectedReason::TerminalUnavailable | ViewerRejectedReason::HostRejected,
            } => return self.dispose_lost_viewer(lease, &key, deadline).await,
            TerminalViewerOutcome::Unavailable {
                reason: ViewerUnavailableReason::ServerBusy,
            } => None,
            refused @ (TerminalViewerOutcome::Rejected { .. }
            | TerminalViewerOutcome::Unavailable { .. }) => {
                self.diagnostics
                    .viewer_fault_contained(ContainedCommand::Poll, &refused);
                return self.release_refused_viewer(lease, &key, deadline).await;
            }
            TerminalViewerOutcome::Attached { .. }
            | TerminalViewerOutcome::FeedbackAccepted {}
            | TerminalViewerOutcome::Detached {}
            | TerminalViewerOutcome::RowsRejected { .. } => {
                return Err(ReadyFlowError::Carrier(CarrierFailure::Protocol));
            }
        };
        if current && record.as_deref().is_some_and(settled_record) {
            self.settle_pane_control_lost(lease, &key, deadline).await?;
        }
        // Publish even a now-stale Record/Empty result so the mailbox retains its exact discard.
        // The publication probe rides on the poll so a peer Client's committed Workbench changes
        // surface through the ordinary refresh path without a separate event loop.
        let publication_hint = self.probe_workbench_publication(deadline)?;
        let cutoff = self.effective_lease_cutoff(lease, deadline)?;
        self.mailbox
            .publish_poll_result_before(
                poll_key.clone(),
                record,
                publication_hint,
                cutoff,
                &self.clock,
            )
            .await
            .map_err(|error| self.ready_event_error(lease, &key, deadline, error))?;
        let Some(causal) = self
            .mailbox
            .take_causal_before(&poll_key, cutoff, &self.clock)
            .await
            .map_err(|error| self.ready_event_error(lease, &key, deadline, error))?
        else {
            return Ok(());
        };
        let CausalSettlement::Feedback(feedback) = causal else {
            return Ok(());
        };
        if !self.pane_admitted(lease, &key)? {
            self.mailbox.discard_taken_switch_causal(lease, &poll_key)?;
            return Ok(());
        }
        let frame_applied = matches!(feedback, TerminalViewerAction::FrameApplied { .. });
        let Some((_request_id, result)) = self
            .viewer_for_ready_lease(lease, &key, feedback, deadline)
            .await?
        else {
            self.mailbox.discard_taken_switch_causal(lease, &poll_key)?;
            return Ok(());
        };
        let current = self.pane_admitted(lease, &key)?;
        match result {
            TerminalViewerOutcome::FeedbackAccepted {} => {}
            TerminalViewerOutcome::Rejected { .. } | TerminalViewerOutcome::Unavailable { .. }
                if !current =>
            {
                self.mailbox.discard_taken_switch_causal(lease, &poll_key)?;
                return Ok(());
            }
            TerminalViewerOutcome::Unavailable {
                reason: ViewerUnavailableReason::TerminalRuntimeUnavailable,
            }
            | TerminalViewerOutcome::Rejected {
                reason:
                    ViewerRejectedReason::TerminalUnavailable | ViewerRejectedReason::HostRejected,
            } => {
                self.mailbox.discard_taken_switch_causal(lease, &poll_key)?;
                return self.dispose_lost_viewer(lease, &key, deadline).await;
            }
            // Refused feedback, a busy one past its retries included, leaves the frame flight
            // waiting for it.
            refused @ (TerminalViewerOutcome::Rejected { .. }
            | TerminalViewerOutcome::Unavailable { .. }) => {
                self.diagnostics
                    .viewer_fault_contained(ContainedCommand::FrameFeedback, &refused);
                self.mailbox.discard_taken_switch_causal(lease, &poll_key)?;
                return self.release_refused_viewer(lease, &key, deadline).await;
            }
            TerminalViewerOutcome::Attached { .. }
            | TerminalViewerOutcome::Detached {}
            | TerminalViewerOutcome::Empty {}
            | TerminalViewerOutcome::Record(_)
            | TerminalViewerOutcome::RowsRejected { .. } => {
                return Err(ReadyFlowError::Carrier(CarrierFailure::Protocol));
            }
        }
        if frame_applied && !current {
            self.mailbox.discard_taken_switch_causal(lease, &poll_key)?;
        }
        if frame_applied && current {
            let cutoff = self.effective_lease_cutoff(lease, deadline)?;
            let reply = self
                .publish_and_wait_ready(
                    lease,
                    &key,
                    deadline,
                    WorkerEvent::FeedbackAccepted {
                        key: key.clone(),
                        frame: FrameIdentity::new(poll_key.serial()),
                    },
                    cutoff,
                )
                .await?;
            match reply {
                UiReply::FeedbackSettled(SetupEventDisposition::Applied) => {}
                UiReply::FeedbackSettled(SetupEventDisposition::Superseded { .. }) => {
                    return Ok(());
                }
                _ => return Err(ReadyFlowError::Carrier(CarrierFailure::Protocol)),
            }
            self.finish_control_frame(lease, &key, deadline).await?;
        }
        Ok(())
    }

    async fn run_switch(&mut self, lease: &CommandLease, target: AttachTarget) -> Result<()> {
        self.run_switch_membership(lease, target).await
    }

    async fn continue_switch_without_viewer(
        &mut self,
        lease: &CommandLease,
        target: AttachTarget,
    ) -> Result<()> {
        let target_key = target.selected().key().clone();
        let actual_desired = self.execution_desired(lease)?;
        if actual_desired != Some(target_key.clone()) {
            return Ok(());
        }
        if self.clock.now() >= target.deadlines().forward_cutoff() {
            return self.settle_switch_entry_expired(lease, &target).await;
        }
        self.setup_target(
            SetupTarget::operation(target)?,
            SetupOwner::Lease(lease),
            SetupEntryExpiry::SettleSwitch,
        )
        .await
        .map(|_completion| ())
    }

    async fn settle_switch_entry_expired(
        &self,
        lease: &CommandLease,
        target: &AttachTarget,
    ) -> Result<()> {
        let total = target.deadlines().total();
        let target_key = target.selected().key().clone();
        if self.execution_desired(lease)? != Some(target_key.clone()) {
            return Ok(());
        }
        self.settle_switch_entry_expired_parts(
            lease,
            &target.pane_ref(),
            target.selected().index(),
            target.provenance(),
            total,
        )
        .await
        .map(|_completion| ())
    }

    async fn settle_switch_entry_expired_setup(
        &self,
        owner: SetupOwner<'_>,
        target: &SetupTarget,
    ) -> Result<SetupCompletion> {
        let SetupOwner::Lease(lease) = owner else {
            return Err(CarrierFailure::Protocol);
        };
        let total = target
            .deadlines
            .map(OperationDeadlines::total)
            .ok_or(CarrierFailure::Protocol)?;
        self.settle_switch_entry_expired_parts(
            lease,
            &target.key,
            target.index,
            &target.provenance,
            total,
        )
        .await
    }

    async fn settle_switch_entry_expired_parts(
        &self,
        lease: &CommandLease,
        target_key: &PaneRef,
        target_index: usize,
        target_provenance: &CreateTerminalProvenance,
        total: Instant,
    ) -> Result<SetupCompletion> {
        if self.execution_desired(lease)?.as_ref() != Some(target_key.pane()) {
            return Ok(SetupCompletion::Superseded);
        }
        let reply = self
            .publish_and_wait(
                WorkerEvent::SwitchEntryExpired {
                    key: target_key.clone(),
                    target_index,
                    target_provenance: target_provenance.clone(),
                },
                EventDeadline::TotalCleanup(total),
                total,
            )
            .await?;
        match reply {
            UiReply::SwitchEntryExpiredApplied(CleanupContinuation::Stable) => {
                Ok(SetupCompletion::StableWithoutViewer)
            }
            UiReply::SwitchEntryExpiredApplied(CleanupContinuation::Superseded { .. }) => {
                Ok(SetupCompletion::Superseded)
            }
            _ => Err(CarrierFailure::Protocol),
        }
    }

    async fn run_create(
        &mut self,
        lease: &CommandLease,
        request: WorkbenchTabCreateRequest,
        operation: CreateOperation,
    ) -> Result<()> {
        let cutoff = self.effective_lease_cutoff(lease, operation.deadlines().forward_cutoff())?;
        self.ensure_before(cutoff)?;
        let submission = self
            .carrier
            .exchanges()
            .submit_workbench_tab_create(request, cutoff);
        match submission {
            WorkbenchTabCreateSubmission::DefinitelyNotSubmitted(reason) => {
                if matches!(
                    reason,
                    WorkbenchTabCreateNotSubmitted::ConnectionUnavailable
                ) || !self.carrier.is_connected()
                {
                    return Err(CarrierFailure::Transport);
                }
                self.restore_create_precommit(
                    lease,
                    &operation,
                    CreatePrecommitOutcome::NotSubmitted,
                )
                .await
            }
            WorkbenchTabCreateSubmission::DefinitePrecommit(outcome) => {
                self.restore_create_precommit(
                    lease,
                    &operation,
                    CreatePrecommitOutcome::Returned(outcome),
                )
                .await
            }
            // No new identity can replay it; the UI returns to where it stood and reads the Tabs
            // again.
            WorkbenchTabCreateSubmission::OutcomeUnknown { .. } => {
                self.ensure_unknown_is_request_scoped()?;
                self.restore_create_precommit(
                    lease,
                    &operation,
                    CreatePrecommitOutcome::OutcomeUnknown,
                )
                .await
            }
            WorkbenchTabCreateSubmission::Committed(commit) => {
                if self.pending_create.is_some() {
                    return Err(CarrierFailure::Protocol);
                }
                self.pending_create =
                    Some(PendingCreateCommit::new(operation.clone(), commit.clone()));
                self.continue_committed_create(lease, operation, commit)
                    .await
            }
        }
    }

    /// A request whose outcome is unknown stays with that request only while the connection keeps
    /// serving, which means the Server closed that request alone as run with an unknown outcome.
    /// Without a connection the doubt covers the whole Client, and it retires.
    fn ensure_unknown_is_request_scoped(&self) -> Result<()> {
        if self.carrier.is_connected() {
            Ok(())
        } else {
            Err(CarrierFailure::OutcomeUnknown)
        }
    }

    async fn restore_create_precommit(
        &mut self,
        lease: &CommandLease,
        operation: &CreateOperation,
        outcome: CreatePrecommitOutcome,
    ) -> Result<()> {
        let applied_geometry = match operation.origin() {
            // A pre-marker command that found the focus runtime gone disposed its viewer and
            // parked the focus; the UI then holds the unattached anchor, which takes no geometry.
            crate::workbench_state::CreateOriginKind::Ready => {
                let focus = self
                    .execution_desired(lease)?
                    .ok_or(CarrierFailure::Protocol)?;
                self.attachments
                    .iter()
                    .find(|attached| attached.key.pane() == &focus)
                    .and_then(|attached| attached.accepted_geometry)
            }
            crate::workbench_state::CreateOriginKind::Unattached => None,
            crate::workbench_state::CreateOriginKind::Empty => {
                if self.focus_lane_attached(lease) {
                    return Err(CarrierFailure::Protocol);
                }
                None
            }
        };
        let cutoff = self.effective_lease_cutoff(lease, operation.deadlines().forward_cutoff())?;
        let reply = self
            .publish_and_wait(
                WorkerEvent::CreatePrecommit {
                    operation: operation.key().clone(),
                    outcome,
                    applied_geometry,
                },
                EventDeadline::Forward(cutoff),
                cutoff,
            )
            .await?;
        if matches!(reply, UiReply::PrecommitRestored) {
            Ok(())
        } else {
            Err(CarrierFailure::Protocol)
        }
    }

    async fn continue_committed_create(
        &mut self,
        lease: &CommandLease,
        operation: CreateOperation,
        commit: orchbee_client_exchange::workbench::WorkbenchTabCreateCommit,
    ) -> Result<()> {
        let total = operation.deadlines().total();
        let reply = self
            .publish_and_wait(
                WorkerEvent::CreateCommittedKnown {
                    operation: operation.key().clone(),
                    commit,
                },
                EventDeadline::TotalCleanup(total),
                total,
            )
            .await?;
        if !matches!(reply, UiReply::CommitRetained) {
            return Err(CarrierFailure::Protocol);
        }
        if self
            .pending_create
            .as_ref()
            .is_none_or(|pending| pending.operation() != &operation)
        {
            return Err(CarrierFailure::Protocol);
        }
        self.pending_create = None;

        let cutoff = self.effective_lease_cutoff(lease, operation.deadlines().forward_cutoff())?;
        self.ensure_before(cutoff)?;
        let request_id = self
            .mailbox
            .allocate_workbench_request_id()
            .map_err(closed)?;
        let outcome = self.read_workbench_before(request_id, cutoff)?;
        let cutoff = self.effective_lease_cutoff(lease, operation.deadlines().forward_cutoff())?;
        let wait = self
            .mailbox
            .publish_event_before(
                WorkerEvent::CreateSnapshotResult {
                    operation: operation.key().clone(),
                    outcome,
                },
                EventDeadline::PlacementOnly(cutoff),
                &self.clock,
            )
            .await
            .map_err(event)?;
        let reply = self
            .mailbox
            .await_ui_reply(&wait)
            .await
            .map_err(closed)?
            .ok_or(CarrierFailure::Protocol)?;
        match reply {
            UiReply::CreateProjection(CreateProjectionDecision::Cleanup(cleanup)) => {
                self.run_membership_cleanup(lease, cleanup).await
            }
            UiReply::CreateProjection(CreateProjectionDecision::Attach(target)) => self
                .setup_target(
                    SetupTarget::operation(target)?,
                    SetupOwner::Lease(lease),
                    SetupEntryExpiry::Retire,
                )
                .await
                .map(|_completion| ()),
            UiReply::CreateProjection(
                CreateProjectionDecision::SettledWithoutAttachment
                | CreateProjectionDecision::ProjectionUnavailable,
            ) => Ok(()),
            UiReply::CreateProjection(CreateProjectionDecision::Retire) => {
                Err(CarrierFailure::AuthorityDivergence)
            }
            _ => Err(CarrierFailure::Protocol),
        }
    }

    async fn run_refresh(
        &mut self,
        lease: &CommandLease,
        marker: crate::workbench_client::mailbox::RefreshMarker,
    ) -> Result<()> {
        if let Some(preparation) = marker.worktree_preparation().cloned() {
            return self
                .run_worktree_preparation(lease, &marker, preparation)
                .await;
        }
        if let Some(operation) = marker.takeover().cloned() {
            return self.run_takeover(lease, marker, operation).await;
        }
        if let Some(operation) = marker.workspace_close().cloned() {
            return self.run_workspace_close(lease, marker, operation).await;
        }
        if self
            .mailbox
            .mark_refresh_in_flight(marker.generation())
            .map_err(closed)?
            != MutationResult::Applied
        {
            return Err(CarrierFailure::Protocol);
        }
        let snapshot_deadline = marker
            .context_deadlines()
            .map_or(marker.deadline(), OperationDeadlines::forward_cutoff);
        self.ensure_before(snapshot_deadline)?;
        let request_id = self
            .mailbox
            .allocate_workbench_request_id()
            .map_err(closed)?;
        let outcome = self.read_workbench_before(request_id, snapshot_deadline)?;
        let wait = if let Some(preparation) = marker.quick_preparation() {
            let (cwd, home) = self
                .prepare_quick_cwd(preparation, &outcome)?
                .map_or((None, None), |beside| (Some(beside.directory), beside.home));
            self.mailbox
                .publish_event_before(
                    WorkerEvent::QuickWorkspacePrepared {
                        preparation: Box::new(preparation.clone()),
                        cwd,
                        home,
                        outcome: Box::new(outcome),
                    },
                    EventDeadline::PlacementOnly(snapshot_deadline),
                    &self.clock,
                )
                .await
                .map_err(event)?
        } else {
            self.mailbox
                .publish_refresh_result_before(
                    marker.generation(),
                    outcome,
                    snapshot_deadline,
                    &self.clock,
                )
                .await
                .map_err(event)?
        };
        self.finish_refresh(lease, &marker, &wait).await
    }

    async fn finish_refresh(
        &mut self,
        lease: &CommandLease,
        marker: &crate::workbench_client::mailbox::RefreshMarker,
        wait: &crate::workbench_client::mailbox::UiWaitKey,
    ) -> Result<()> {
        let bounded_recovery = self.membership_recovery;
        let reply = if bounded_recovery || marker.context_deadlines().is_some() {
            self.mailbox
                .await_ui_reply_before(wait, marker.deadline(), &self.clock)
                .await
        } else {
            self.mailbox
                .await_ui_reply(wait)
                .await
                .map_err(EventError::Closed)
        }
        .map_err(event)?
        .ok_or(CarrierFailure::Protocol)?;
        let UiReply::Refresh(settlement) = reply else {
            return Err(CarrierFailure::Protocol);
        };
        if self.membership_recovery {
            if matches!(
                settlement.decision(),
                RefreshDecision::Continue | RefreshDecision::Cleanup(_)
            ) {
                return Err(CarrierFailure::Protocol);
            }
            self.membership_recovery = false;
        }
        match settlement.decision() {
            RefreshDecision::Cleanup(cleanup) => {
                self.run_membership_cleanup(lease, cleanup.clone()).await
            }
            RefreshDecision::Continue | RefreshDecision::SettledWithoutAttachment => Ok(()),
            RefreshDecision::Retire => Err(CarrierFailure::AuthorityDivergence),
            RefreshDecision::AttachRecovered(target) => self
                .setup_target(
                    SetupTarget::operation(target.clone())?,
                    SetupOwner::Lease(lease),
                    SetupEntryExpiry::Retire,
                )
                .await
                .and_then(|completion| {
                    if bounded_recovery && !matches!(completion, SetupCompletion::Ready) {
                        Err(CarrierFailure::Transport)
                    } else {
                        Ok(())
                    }
                }),
        }
    }

    /// Reads the committed Workbench projection for `request_id` before `deadline`. With a retained
    /// baseline the read is a cursor-based `publication.read` folded into a single snapshot;
    /// without one it falls back to a full `snapshot.read`. Every accepted result replaces the
    /// baseline, and the wire-level `WorkbenchSnapshotOutcome` shape is preserved for callers.
    fn read_workbench_before(
        &mut self,
        request_id: orchbee_workbench_protocol::WorkbenchRequestId,
        deadline: Instant,
    ) -> Result<WorkbenchSnapshotOutcome> {
        let Some(baseline) = self.workbench_baseline.clone() else {
            let result = match self
                .carrier
                .exchanges()
                .submit_workbench_snapshot_read_before(
                    SnapshotReadIntent {
                        protocol_version: ProtocolVersion,
                        request_id,
                    },
                    deadline,
                ) {
                Ok(result) => result,
                Err(SnapshotReadError::Failed {
                    reason: SnapshotReadFailure::Write(_),
                    ..
                }) if self.carrier.is_connected() => {
                    return Ok(WorkbenchSnapshotOutcome::Unavailable {
                        reason: orchbee_workbench_protocol::WorkbenchSnapshotUnavailableReason::ServiceUnavailable,
                    });
                }
                Err(error) => return Err(snapshot(error)),
            };
            if let WorkbenchSnapshotOutcome::Available { snapshot: accepted } = &result.outcome {
                self.workbench_baseline = Some(accepted.clone());
            }
            return Ok(result.outcome);
        };
        let result = match self
            .carrier
            .exchanges()
            .submit_workbench_publication_read_before(
                PublicationReadIntent {
                    protocol_version: ProtocolVersion,
                    request_id,
                    known_revision: baseline.revision,
                },
                deadline,
            ) {
            Ok(result) => result,
            Err(PublicationReadError::Failed {
                reason: PublicationReadFailure::Write(_),
                ..
            }) if self.carrier.is_connected() => {
                return Ok(WorkbenchSnapshotOutcome::Unavailable {
                    reason: orchbee_workbench_protocol::WorkbenchSnapshotUnavailableReason::ServiceUnavailable,
                });
            }
            Err(error) => return Err(publication(error)),
        };
        match result.outcome {
            WorkbenchPublicationOutcome::Current { .. } => {
                Ok(WorkbenchSnapshotOutcome::Available { snapshot: baseline })
            }
            WorkbenchPublicationOutcome::Published { publications } => {
                let accepted = apply_workbench_publication(&baseline, &publications)
                    .map_err(publication_fold_failure)?;
                self.workbench_baseline = Some(accepted.clone());
                Ok(WorkbenchSnapshotOutcome::Available { snapshot: accepted })
            }
            WorkbenchPublicationOutcome::Denied {} => Ok(WorkbenchSnapshotOutcome::Denied {}),
            WorkbenchPublicationOutcome::Unavailable { reason } => {
                Ok(WorkbenchSnapshotOutcome::Unavailable { reason })
            }
        }
    }

    /// Probes committed Workbench publications on top of an ordinary poll. A `published` outcome
    /// is folded into the retained baseline and reported as a hint; `current`, `denied` and
    /// `unavailable` stay silent so a transient read failure never disturbs terminal polling.
    fn probe_workbench_publication(&mut self, deadline: Instant) -> ReadyResult<bool> {
        let Some(baseline) = self.workbench_baseline.clone() else {
            return Ok(false);
        };
        match self.carrier.poll_publication() {
            Ok(true) => {}
            Ok(false) => return Ok(false),
            // The stream fails only when its carrier stops or closes, or when the Server still
            // refuses it for capacity after the carrier's pauses, so the failure keeps the
            // carrier's class, as a request on that carrier would.
            Err(error) => return Err(ReadyFlowError::Carrier(io_failure(&error))),
        }
        let request_id = self
            .mailbox
            .allocate_workbench_request_id()
            .map_err(|error| ReadyFlowError::Carrier(closed(error)))?;
        let result = match self
            .carrier
            .exchanges()
            .submit_workbench_publication_read_before(
                PublicationReadIntent {
                    protocol_version: ProtocolVersion,
                    request_id,
                    known_revision: baseline.revision,
                },
                deadline,
            ) {
            Ok(result) => result,
            Err(PublicationReadError::Failed {
                reason: PublicationReadFailure::Write(_),
                ..
            }) if self.carrier.is_connected() => {
                // Consume-then-stream-unknown on the live carrier still indicates a pending
                // publication that the ordinary refresh path should read without retiring.
                return Ok(true);
            }
            Err(error) => return Err(ReadyFlowError::Carrier(publication(error))),
        };
        match result.outcome {
            WorkbenchPublicationOutcome::Published { publications } => {
                let accepted = apply_workbench_publication(&baseline, &publications)
                    .map_err(|reason| ReadyFlowError::Carrier(publication_fold_failure(reason)))?;
                self.workbench_baseline = Some(accepted);
                Ok(true)
            }
            WorkbenchPublicationOutcome::Current { .. }
            | WorkbenchPublicationOutcome::Denied {}
            | WorkbenchPublicationOutcome::Unavailable { .. } => Ok(false),
        }
    }

    async fn publish_setup_configuration(&mut self, key: &PaneRef, cutoff: Instant) -> Result<()> {
        let (mode, applied_geometry) = self.attached_setup_facts(key)?;
        let reply = self
            .publish_and_wait(
                WorkerEvent::SetupConfigured {
                    key: key.clone(),
                    mode,
                    applied_geometry,
                },
                EventDeadline::Forward(cutoff),
                cutoff,
            )
            .await?;
        match reply {
            UiReply::SetupConfigurationSettled(SetupEventDisposition::Applied) => Ok(()),
            UiReply::SetupConfigurationSettled(SetupEventDisposition::Superseded { .. }) => {
                Err(CarrierFailure::Deadline)
            }
            _ => Err(CarrierFailure::Protocol),
        }
    }

    async fn publish_ready_setup_configuration(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        deadline: Instant,
        cutoff: Instant,
    ) -> ReadyResult<()> {
        let (mode, applied_geometry) = self.attached_setup_facts(key)?;
        let reply = self
            .publish_and_wait_ready(
                lease,
                key,
                deadline,
                WorkerEvent::SetupConfigured {
                    key: key.clone(),
                    mode,
                    applied_geometry,
                },
                cutoff,
            )
            .await?;
        match reply {
            UiReply::SetupConfigurationSettled(
                SetupEventDisposition::Applied | SetupEventDisposition::Superseded { .. },
            ) => Ok(()),
            _ => Err(ReadyFlowError::Carrier(CarrierFailure::Protocol)),
        }
    }

    async fn publish_and_wait(
        &self,
        event_value: WorkerEvent,
        deadline: EventDeadline,
        cutoff: Instant,
    ) -> Result<UiReply> {
        let key = self
            .mailbox
            .publish_event_before(event_value, deadline, &self.clock)
            .await
            .map_err(event)?;
        let reply = self
            .mailbox
            .await_ui_reply_before(&key, cutoff, &self.clock)
            .await
            .map_err(event)?;
        match reply {
            Some(reply) => Ok(reply),
            None if self.clock.now() >= cutoff => Err(CarrierFailure::Deadline),
            None => Err(CarrierFailure::Protocol),
        }
    }

    async fn publish_and_wait_ready(
        &self,
        lease: &CommandLease,
        key: &PaneRef,
        deadline: Instant,
        event_value: WorkerEvent,
        cutoff: Instant,
    ) -> ReadyResult<UiReply> {
        let wait = self
            .mailbox
            .publish_event_before(event_value, EventDeadline::Forward(cutoff), &self.clock)
            .await
            .map_err(|error| self.ready_event_error(lease, key, deadline, error))?;
        let reply = self
            .mailbox
            .await_ui_reply_before(&wait, cutoff, &self.clock)
            .await
            .map_err(|error| self.ready_event_error(lease, key, deadline, error))?;
        match reply {
            Some(reply) => Ok(reply),
            None => Err(self.ready_missing_reply(lease, key, deadline)),
        }
    }

    async fn settle_without_attachment(
        &self,
        target: &SetupTarget,
        cutoff: Instant,
        no_room: bool,
    ) -> Result<SetupCompletion> {
        let reply = self
            .publish_and_wait(
                WorkerEvent::SetupWithoutAttachment {
                    key: target.key.clone(),
                    target_index: target.index,
                    target_provenance: target.provenance.clone(),
                    no_room,
                },
                EventDeadline::Forward(cutoff),
                cutoff,
            )
            .await?;
        match reply {
            UiReply::SetupWithoutAttachmentApplied(CleanupContinuation::Stable) => {
                Ok(SetupCompletion::StableWithoutViewer)
            }
            UiReply::SetupWithoutAttachmentApplied(CleanupContinuation::Superseded { .. }) => {
                Ok(SetupCompletion::Superseded)
            }
            _ => Err(CarrierFailure::Protocol),
        }
    }

    /// A definite attach refusal or carrier loss before any viewer existed:
    /// pane-local fault, published as a notice — never a session error.
    async fn settle_attach_fault(
        &self,
        target: &SetupTarget,
        outcome: &TerminalViewerOutcome,
        cutoff: Instant,
    ) -> Result<SetupCompletion> {
        let fault = match outcome {
            TerminalViewerOutcome::Rejected { reason } => match reason {
                // The binding is occupied by another attachment — definite,
                // parked until the selection changes.
                ViewerRejectedReason::AlreadyAttached => PaneFault::CapacityExceeded,
                ViewerRejectedReason::TerminalUnavailable
                | ViewerRejectedReason::FeedbackMismatch
                | ViewerRejectedReason::HostRejected => PaneFault::AttachRejected,
            },
            // The Server had no room for the viewer, past a short wait.
            TerminalViewerOutcome::Unavailable {
                reason: ViewerUnavailableReason::ServerBusy,
            } => PaneFault::NoRoom,
            TerminalViewerOutcome::Unavailable { .. } => PaneFault::AttachUnavailable,
            TerminalViewerOutcome::Attached { .. }
            | TerminalViewerOutcome::Empty {}
            | TerminalViewerOutcome::FeedbackAccepted {}
            | TerminalViewerOutcome::Detached {}
            | TerminalViewerOutcome::Record(_)
            | TerminalViewerOutcome::RowsRejected { .. } => {
                return Err(CarrierFailure::Protocol);
            }
        };
        self.mailbox
            .publish_notice_before(
                WorkerEvent::PaneFailed {
                    key: target.key.clone(),
                    fault,
                },
                cutoff,
                &self.clock,
            )
            .await
            .map_err(event)?;
        Ok(SetupCompletion::StableWithoutViewer)
    }

    async fn cleanup_after_setup_failure(
        &mut self,
        owner: SetupOwner<'_>,
        target: &SetupTarget,
    ) -> Result<SetupCompletion> {
        let Some(deadlines) = target.deadlines else {
            return Err(CarrierFailure::Deadline);
        };
        if self.attached_ref(&target.key).is_err() {
            return Err(CarrierFailure::Deadline);
        }
        let outcome = self
            .viewer_for_cleanup(
                owner,
                TerminalViewerAction::Detach {
                    attachment_id: self.viewer_id_for(&target.key)?,
                },
                deadlines.total(),
            )
            .await?;
        if !matches!(outcome, TerminalViewerOutcome::Detached {}) {
            return Err(CarrierFailure::Protocol);
        }
        self.remove_attachment(&target.key)?;
        if target.fault_on_failure {
            // The pane's attach pipeline died mid-way; the viewer is disposed
            // and the pane parks with a transient fault the next reconcile
            // may retry.
            self.mailbox
                .publish_notice_before(
                    WorkerEvent::PaneFailed {
                        key: target.key.clone(),
                        fault: PaneFault::ViewerLost,
                    },
                    deadlines.total(),
                    &self.clock,
                )
                .await
                .map_err(event)?;
            return Ok(SetupCompletion::StableWithoutViewer);
        }
        let wait = self
            .mailbox
            .publish_event_before(
                WorkerEvent::CleanupSettled {
                    key: target.key.clone(),
                    target_index: target.index,
                    target_provenance: target.provenance.clone(),
                },
                EventDeadline::TotalCleanup(deadlines.total()),
                &self.clock,
            )
            .await
            .map_err(event)?;
        let reply = self
            .mailbox
            .await_ui_reply_before(&wait, deadlines.total(), &self.clock)
            .await
            .map_err(event)?
            .ok_or(CarrierFailure::Protocol)?;
        match reply {
            UiReply::CleanupApplied(CleanupContinuation::Stable) => {
                Ok(SetupCompletion::StableWithoutViewer)
            }
            UiReply::CleanupApplied(CleanupContinuation::Superseded { .. }) => {
                Ok(SetupCompletion::Superseded)
            }
            _ => Err(CarrierFailure::Protocol),
        }
    }

    async fn cleanup_startup_setup(&mut self, owner: SetupOwner<'_>, key: &PaneRef) -> Result<()> {
        let SetupOwner::Startup { cutoff } = owner else {
            return Err(CarrierFailure::Protocol);
        };
        if self.attached_ref(key).is_err() {
            return Err(CarrierFailure::Protocol);
        }
        let outcome = self
            .viewer_for_cleanup(
                owner,
                TerminalViewerAction::Detach {
                    attachment_id: self.viewer_id_for(key)?,
                },
                cutoff,
            )
            .await?;
        if !matches!(outcome, TerminalViewerOutcome::Detached {}) {
            return Err(CarrierFailure::Protocol);
        }
        self.remove_attachment(key)?;
        Ok(())
    }

    /// The first answer to a setup's attach of `key` other than a busy Server's, which is asked
    /// again: a reconcile's after it yields the lease for a deferred retry. Busy answers that go
    /// on past [`ROOM_GRACE`] for the terminal settle as the last of them, so its pane waits for
    /// room without holding the lease or failing at the deadline.
    async fn viewer_for_initial_attach(
        &mut self,
        owner: SetupOwner<'_>,
        key: &PaneRef,
        action: TerminalViewerAction,
        cutoff: Instant,
        entry_expiry: SetupEntryExpiry,
    ) -> Result<InitialAttachResult> {
        let mut attempted = false;
        loop {
            if !self.setup_is_current(owner, key)? {
                return Ok(InitialAttachResult::Superseded);
            }
            if self.clock.now() >= cutoff {
                return if !attempted && matches!(entry_expiry, SetupEntryExpiry::SettleSwitch) {
                    Ok(InitialAttachResult::EntryExpired)
                } else {
                    Err(CarrierFailure::Deadline)
                };
            }
            let request_id = self.mailbox.allocate_obcs_request_id().map_err(closed)?;
            let outcome = match self.carrier.exchanges().submit_terminal_viewer_before(
                TerminalViewerRequest::new(request_id, action.clone()),
                cutoff,
            ) {
                Ok(result) => result.into_outcome(),
                Err(SubmissionError::RequestNotSubmitted(error)) if !attempted => {
                    if !self.setup_is_current(owner, key)? {
                        return Ok(InitialAttachResult::Superseded);
                    }
                    if matches!(entry_expiry, SetupEntryExpiry::SettleSwitch)
                        && error.kind() == std::io::ErrorKind::TimedOut
                        && self.clock.now() >= cutoff
                    {
                        return Ok(InitialAttachResult::EntryExpired);
                    }
                    return Err(viewer_submission(SubmissionError::RequestNotSubmitted(
                        error,
                    )));
                }
                Err(error) => return Err(viewer_submission(error)),
            };
            attempted = true;
            if !matches!(
                outcome,
                TerminalViewerOutcome::Unavailable {
                    reason: ViewerUnavailableReason::ServerBusy
                }
            ) {
                self.busy_attaches.retain(|busy| busy.action != action);
                return Ok(InitialAttachResult::Outcome(outcome));
            }
            if self.no_room_for(&action) {
                return Ok(InitialAttachResult::Outcome(outcome));
            }
            self.await_setup_retry(owner, key, cutoff).await?;
        }
    }

    /// Notes the Server's busy answer to an attach of `action`'s terminal, and answers whether
    /// its stretch of busy answers went on past [`ROOM_GRACE`]. A stretch ends at an answer other
    /// than busy, or once no busy answer came for [`BUSY_STRETCH_GAP`].
    fn no_room_for(&mut self, action: &TerminalViewerAction) -> bool {
        let now = self.clock.now();
        if let Some(busy) = self
            .busy_attaches
            .iter_mut()
            .find(|busy| &busy.action == action)
        {
            if now.saturating_duration_since(busy.latest) >= BUSY_STRETCH_GAP {
                busy.first = now;
            }
            busy.latest = now;
            return now.saturating_duration_since(busy.first) >= ROOM_GRACE;
        }
        if self.busy_attaches.len() == BUSY_ATTACHES {
            self.busy_attaches.remove(0);
        }
        self.busy_attaches.push(BusyAttach {
            action: action.clone(),
            first: now,
            latest: now,
        });
        false
    }

    async fn viewer_for_setup(
        &mut self,
        owner: SetupOwner<'_>,
        key: &PaneRef,
        action: TerminalViewerAction,
        cutoff: Instant,
    ) -> Result<Option<TerminalViewerOutcome>> {
        loop {
            if !self.setup_is_current(owner, key)? {
                return Ok(None);
            }
            self.ensure_before(cutoff)?;
            let outcome = self.viewer_once(action.clone(), cutoff)?;
            if !matches!(
                outcome,
                TerminalViewerOutcome::Unavailable {
                    reason: ViewerUnavailableReason::ServerBusy
                }
            ) {
                return Ok(Some(outcome));
            }
            self.await_setup_retry(owner, key, cutoff).await?;
        }
    }

    async fn control_for_setup(
        &mut self,
        owner: SetupOwner<'_>,
        key: &PaneRef,
        action: TerminalControlAction,
        cutoff: Instant,
    ) -> Result<Option<TerminalControlOutcome>> {
        let mut action = action;
        loop {
            if !self.setup_is_current(owner, key)? {
                return Ok(None);
            }
            self.ensure_before(cutoff)?;
            let outcome = self.control_once(action.clone(), cutoff)?;
            if !matches!(
                outcome,
                TerminalControlOutcome::Unavailable {
                    reason: ControlUnavailableReason::ServerBusy
                }
            ) {
                return Ok(Some(outcome));
            }
            self.await_setup_retry(owner, key, cutoff).await?;
            if !self.setup_is_current(owner, key)? {
                return Ok(None);
            }
            action = self.refresh_control_sequence(key, action)?;
        }
    }

    async fn resize_for_setup(
        &mut self,
        owner: SetupOwner<'_>,
        key: &PaneRef,
        controller_id: orchbee_client_server_protocol::ControllerId,
        geometry: Geometry,
        cutoff: Instant,
    ) -> Result<bool> {
        let action = TerminalControlAction::Resize {
            attachment_id: self.viewer_id_for(key)?,
            controller_id,
            sequence: self.next_control_sequence(key)?,
            geometry,
        };
        let Some(outcome) = self.control_for_setup(owner, key, action, cutoff).await? else {
            return Ok(false);
        };
        match outcome {
            TerminalControlOutcome::Observed { .. } => return Err(CarrierFailure::Protocol),
            TerminalControlOutcome::Resized { geometry: actual } if actual == geometry => {}
            TerminalControlOutcome::Rejected {
                reason: ControlRejectedReason::HostRejected,
            }
            | TerminalControlOutcome::Unavailable {
                reason: ControlUnavailableReason::TerminalRuntimeUnavailable,
            }
            | TerminalControlOutcome::OutcomeUnknown {} => {
                if matches!(outcome, TerminalControlOutcome::OutcomeUnknown {}) {
                    self.diagnostics
                        .fault_contained(ContainedCommand::Resize, &outcome);
                }
                self.set_attached_mode(key, ControllerMode::ReadOnly)?;
                self.attached_mut(key)?.accepted_geometry = None;
                self.publish_setup_configuration(key, cutoff).await?;
                return Ok(true);
            }
            TerminalControlOutcome::Rejected { .. }
            | TerminalControlOutcome::Unavailable { .. } => return Ok(false),
            TerminalControlOutcome::Acquired { .. }
            | TerminalControlOutcome::InputAccepted {}
            | TerminalControlOutcome::Resized { .. }
            | TerminalControlOutcome::Pasted { .. }
            | TerminalControlOutcome::HostColorsAccepted {}
            | TerminalControlOutcome::Cleared { .. }
            | TerminalControlOutcome::ResetAccepted { .. } => {
                return Err(CarrierFailure::Protocol);
            }
        }
        if !self.setup_is_current(owner, key)? {
            return Ok(false);
        }
        self.set_accepted_geometry(key, geometry)?;
        self.publish_setup_configuration(key, cutoff).await?;
        Ok(true)
    }

    async fn control_for_lease(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        action: TerminalControlAction,
        deadline: Instant,
    ) -> ReadyResult<TerminalControlOutcome> {
        let mut action = action;
        loop {
            let cutoff = self.effective_lease_cutoff(lease, deadline)?;
            self.ensure_ready_before(lease, key, deadline, cutoff)?;
            let outcome = self.control_once_ready(lease, key, action.clone(), deadline, cutoff)?;
            if !matches!(
                outcome,
                TerminalControlOutcome::Unavailable {
                    reason: ControlUnavailableReason::ServerBusy
                }
            ) {
                return Ok(outcome);
            }
            self.mailbox
                .await_execution_change_before(lease, cutoff, &self.clock)
                .await
                .map_err(closed)?;
            action = self.refresh_control_sequence(key, action)?;
        }
    }

    async fn viewer_for_cleanup(
        &mut self,
        owner: SetupOwner<'_>,
        action: TerminalViewerAction,
        total: Instant,
    ) -> Result<TerminalViewerOutcome> {
        loop {
            self.ensure_before(total)?;
            let outcome = self.viewer_once(action.clone(), total)?;
            if !matches!(
                outcome,
                TerminalViewerOutcome::Unavailable {
                    reason: ViewerUnavailableReason::ServerBusy
                }
            ) {
                return Ok(outcome);
            }
            match owner {
                SetupOwner::Startup { .. } => {
                    let key = self
                        .attachments
                        .first()
                        .map(|attached| attached.key.clone())
                        .ok_or(CarrierFailure::Protocol)?;
                    self.mailbox
                        .await_startup_change_before(&key, total, &self.clock)
                        .await
                        .map_err(event)?;
                }
                SetupOwner::Lease(lease) => {
                    self.mailbox
                        .await_execution_change_before(lease, total, &self.clock)
                        .await
                        .map_err(closed)?;
                }
                // Same yield contract as `await_setup_retry`: background
                // cleanup never sleeps on the lease. The half-disposed
                // attachment keeps `setup.is_some()`, so the requeued
                // reconcile picks it up as stale and retries the Detach.
                SetupOwner::Reconcile(_) => return Err(CarrierFailure::Deadline),
            }
        }
    }

    /// Viewer work for a live pane: admitted while the pane stays in the
    /// reconciled set — focus is irrelevant here, so background viewers keep
    /// polling and applying frames. A busy Server is asked again after each of
    /// [`VIEWER_BUSY_RETRY_PAUSES`]; past the last the busy outcome is the
    /// answer, which its caller settles like a refusal.
    async fn viewer_for_ready_lease(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        action: TerminalViewerAction,
        deadline: Instant,
    ) -> ReadyResult<
        Option<(
            orchbee_client_server_protocol::RequestId,
            TerminalViewerOutcome,
        )>,
    > {
        self.paced_viewer_for_ready_lease(lease, key, action, deadline, BusyRetry::Bounded)
            .await
    }

    async fn paced_viewer_for_ready_lease(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        action: TerminalViewerAction,
        deadline: Instant,
        busy: BusyRetry,
    ) -> ReadyResult<
        Option<(
            orchbee_client_server_protocol::RequestId,
            TerminalViewerOutcome,
        )>,
    > {
        let mut pauses = VIEWER_BUSY_RETRY_PAUSES.into_iter();
        loop {
            if !self.pane_admitted(lease, key)? {
                return Ok(None);
            }
            let cutoff = self.effective_lease_cutoff(lease, deadline)?;
            self.ensure_ready_before(lease, key, deadline, cutoff)?;
            let Some((request_id, outcome)) =
                self.viewer_once_ready(lease, key, action.clone(), deadline, cutoff)?
            else {
                return Ok(None);
            };
            if !matches!(
                outcome,
                TerminalViewerOutcome::Unavailable {
                    reason: ViewerUnavailableReason::ServerBusy
                }
            ) {
                return Ok(Some((request_id, outcome)));
            }
            let resume = match busy {
                BusyRetry::UntilDeadline => None,
                BusyRetry::Bounded => match pauses.next() {
                    Some(pause) => Some((self.clock.now() + pause).min(cutoff)),
                    None => return Ok(Some((request_id, outcome))),
                },
            };
            if !self.pane_admitted(lease, key)? {
                return Ok(None);
            }
            loop {
                let fence = self
                    .mailbox
                    .await_execution_change_before(lease, resume.unwrap_or(cutoff), &self.clock)
                    .await
                    .map_err(closed)?;
                if !fence.lease_current() {
                    return Err(ReadyFlowError::Carrier(CarrierFailure::Protocol));
                }
                if !fence.desired().admits(key) {
                    return Ok(None);
                }
                if resume.is_none_or(|resume| self.clock.now() >= resume) {
                    break;
                }
            }
        }
    }

    fn viewer_once_ready(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        action: TerminalViewerAction,
        deadline: Instant,
        cutoff: Instant,
    ) -> ReadyResult<
        Option<(
            orchbee_client_server_protocol::RequestId,
            TerminalViewerOutcome,
        )>,
    > {
        if action.attachment_id() != Some(&self.attached_ref(key)?.attachment_id) {
            return Err(CarrierFailure::Protocol.into());
        }
        let request_id = self.mailbox.allocate_obcs_request_id().map_err(closed)?;
        match self.carrier.exchanges().submit_terminal_viewer_before(
            TerminalViewerRequest::new(request_id.clone(), action),
            cutoff,
        ) {
            Ok(result) => Ok(Some((request_id, result.into_outcome()))),
            Err(SubmissionError::RequestNotSubmitted(_)) if !self.pane_admitted(lease, key)? => {
                Ok(None)
            }
            Err(error) => {
                Err(self.ready_submission_error(lease, key, deadline, error, viewer_submission))
            }
        }
    }

    fn control_once_ready(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        action: TerminalControlAction,
        deadline: Instant,
        cutoff: Instant,
    ) -> ReadyResult<TerminalControlOutcome> {
        if action.attachment_id() != &self.attached_ref(key)?.attachment_id {
            return Err(CarrierFailure::Protocol.into());
        }
        let request_id = self.mailbox.allocate_obcs_request_id().map_err(closed)?;
        let settle = control_submission(&action);
        let result = self.carrier.exchanges().submit_terminal_control_before(
            TerminalControlRequest::new(request_id, action),
            cutoff,
        );
        self.request_scoped_control(result)
            .map_err(|error| self.ready_submission_error(lease, key, deadline, error, settle))
    }

    fn ensure_ready_before(
        &self,
        lease: &CommandLease,
        key: &PaneRef,
        deadline: Instant,
        cutoff: Instant,
    ) -> ReadyResult<()> {
        if self.clock.now() < cutoff {
            Ok(())
        } else {
            Err(self.ready_deadline_error(lease, key, deadline))
        }
    }

    fn ready_submission_error(
        &self,
        lease: &CommandLease,
        key: &PaneRef,
        deadline: Instant,
        error: SubmissionError,
        settle: fn(SubmissionError) -> CarrierFailure,
    ) -> ReadyFlowError {
        match error {
            SubmissionError::RequestNotSubmitted(error)
                if error.kind() == std::io::ErrorKind::TimedOut =>
            {
                self.ready_deadline_error(lease, key, deadline)
            }
            error => ReadyFlowError::Carrier(settle(error)),
        }
    }

    fn ready_event_error(
        &self,
        lease: &CommandLease,
        key: &PaneRef,
        deadline: Instant,
        error: EventError,
    ) -> ReadyFlowError {
        match error {
            EventError::ForwardExpired => self.ready_deadline_error(lease, key, deadline),
            EventError::Closed(closed) => ReadyFlowError::Carrier(closed.failure()),
        }
    }

    fn ready_missing_reply(
        &self,
        lease: &CommandLease,
        key: &PaneRef,
        deadline: Instant,
    ) -> ReadyFlowError {
        match self.effective_lease_cutoff(lease, deadline) {
            Ok(cutoff) if self.clock.now() >= cutoff => {
                self.ready_deadline_error(lease, key, deadline)
            }
            Ok(_) => ReadyFlowError::Carrier(CarrierFailure::Protocol),
            Err(failure) => ReadyFlowError::Carrier(failure),
        }
    }

    fn ready_deadline_error(
        &self,
        lease: &CommandLease,
        key: &PaneRef,
        deadline: Instant,
    ) -> ReadyFlowError {
        if let Some(failure) = self.mailbox.is_closed() {
            return ReadyFlowError::Carrier(failure);
        }
        let fence = self.mailbox.execution_fence(lease);
        if !fence.lease_current() {
            return ReadyFlowError::Carrier(CarrierFailure::Protocol);
        }
        let switch_cutoff = fence.barrier().filter(|barrier| {
            barrier.kind() == BarrierKind::Switch && barrier.forward_cutoff() <= deadline
        });
        if self.attached_ref(key).is_ok()
            && switch_cutoff.is_some_and(|barrier| self.clock.now() >= barrier.forward_cutoff())
        {
            ReadyFlowError::ForwardDrainExpired
        } else {
            ReadyFlowError::Carrier(CarrierFailure::Deadline)
        }
    }

    fn viewer_once(
        &mut self,
        action: TerminalViewerAction,
        cutoff: Instant,
    ) -> Result<TerminalViewerOutcome> {
        if let Some(attachment_id) = action.attachment_id() {
            self.ensure_attachment_id(attachment_id)?;
        }
        let request_id = self.mailbox.allocate_obcs_request_id().map_err(closed)?;
        self.carrier
            .exchanges()
            .submit_terminal_viewer_before(TerminalViewerRequest::new(request_id, action), cutoff)
            .map(orchbee_client_server_protocol::TerminalViewerResult::into_outcome)
            .map_err(viewer_submission)
    }

    fn control_once(
        &mut self,
        action: TerminalControlAction,
        cutoff: Instant,
    ) -> Result<TerminalControlOutcome> {
        self.ensure_attachment_id(action.attachment_id())?;
        let request_id = self.mailbox.allocate_obcs_request_id().map_err(closed)?;
        let settle = control_submission(&action);
        let result = self.carrier.exchanges().submit_terminal_control_before(
            TerminalControlRequest::new(request_id, action),
            cutoff,
        );
        self.request_scoped_control(result).map_err(settle)
    }

    /// A control request the Server closed alone as run with an unknown outcome reads as the
    /// Server's own unknown answer: the lane keeps serving, so the doubt is that action's and its
    /// caller settles it as one. Any other submission failure stays a failure.
    fn request_scoped_control(
        &self,
        result: std::result::Result<
            orchbee_client_server_protocol::TerminalControlResult,
            SubmissionError,
        >,
    ) -> std::result::Result<TerminalControlOutcome, SubmissionError> {
        match result {
            Ok(result) => Ok(result.into_outcome()),
            Err(SubmissionError::OutcomeUnknown { .. }) if self.carrier.is_connected() => {
                Ok(TerminalControlOutcome::OutcomeUnknown {})
            }
            Err(error) => Err(error),
        }
    }

    /// Whether the mailbox still admits setup work for this exact pane
    /// incarnation: the focus pane (logical fencing — its incarnation is
    /// minted state-side) or any member of the latest reconcile snapshot.
    fn setup_is_current(&self, owner: SetupOwner<'_>, key: &PaneRef) -> Result<bool> {
        match owner {
            // Native admission remains closed throughout Starting. The startup-specific poll
            // allocator and Busy wait validate the exact desired key under the mailbox gate.
            SetupOwner::Startup { .. } => Ok(true),
            SetupOwner::Lease(lease) | SetupOwner::Reconcile(lease) => {
                let fence = self.mailbox.execution_fence(lease);
                if !fence.lease_current() {
                    return Err(CarrierFailure::Protocol);
                }
                Ok(fence.desired().admits(key))
            }
        }
    }

    async fn await_setup_retry(
        &self,
        owner: SetupOwner<'_>,
        key: &PaneRef,
        cutoff: Instant,
    ) -> Result<()> {
        match owner {
            SetupOwner::Startup { .. } => {
                let desired = self
                    .mailbox
                    .await_startup_change_before(key, cutoff, &self.clock)
                    .await
                    .map_err(event)?;
                if desired.key() != Some(key.pane()) {
                    return Err(CarrierFailure::Protocol);
                }
            }
            SetupOwner::Lease(lease) => {
                self.mailbox
                    .await_execution_change_before(lease, cutoff, &self.clock)
                    .await
                    .map_err(closed)?;
            }
            // A reconcile-owned step is background work: its ServerBusy wait
            // must not pin the command lease, so the retry wait reports as a
            // step yield. `attach_reconcile_pane` turns it into a deferred
            // requeue instead of an in-lease sleep.
            SetupOwner::Reconcile(_) => return Err(CarrierFailure::Deadline),
        }
        Ok(())
    }

    fn allocate_setup_poll(&self, owner: SetupOwner<'_>, key: &PaneRef) -> Result<Option<PollKey>> {
        match owner {
            SetupOwner::Startup { .. } => self
                .mailbox
                .allocate_startup_poll_key(key)
                .map(Some)
                .map_err(closed),
            SetupOwner::Lease(lease) | SetupOwner::Reconcile(lease) => match self
                .mailbox
                .allocate_setup_poll_key(lease, key)
                .map_err(closed)?
            {
                SetupPollKey::Allocated(key) => Ok(Some(key)),
                SetupPollKey::Superseded(_) => Ok(None),
            },
        }
    }

    fn effective_lease_cutoff(&self, lease: &CommandLease, deadline: Instant) -> Result<Instant> {
        let fence = self.mailbox.execution_fence(lease);
        if !fence.lease_current() {
            return Err(CarrierFailure::Protocol);
        }
        Ok(fence
            .barrier()
            .map_or(deadline, |barrier| deadline.min(barrier.forward_cutoff())))
    }

    /// The mailbox's admitted-pane snapshot for `lease` — exact incarnation
    /// membership for background-pane work.
    fn pane_admitted(&self, lease: &CommandLease, key: &PaneRef) -> ReadyResult<bool> {
        let fence = self.mailbox.execution_fence(lease);
        if !fence.lease_current() {
            return Err(ReadyFlowError::Carrier(CarrierFailure::Protocol));
        }
        Ok(fence.desired().admits(key))
    }

    /// The focus pane the mailbox admits, if any.
    fn execution_desired(&self, lease: &CommandLease) -> Result<Option<PaneKey>> {
        let fence = self.mailbox.execution_fence(lease);
        if !fence.lease_current() {
            return Err(CarrierFailure::Protocol);
        }
        Ok(fence.desired().key().cloned())
    }

    /// Whether this setup completion may publish the session's global
    /// `ReadyCandidate`: Startup and operation-Lease setups whose target
    /// still holds focus own the Ready phase. A Reconcile setup is background
    /// convergence — it completes its own record's chain and returns, never
    /// publishing the global candidate even when its target currently holds
    /// focus, so an already-Ready session is not pushed into a second Ready.
    fn owns_global_ready(&self, owner: SetupOwner<'_>, key: &PaneRef) -> Result<bool> {
        match owner {
            SetupOwner::Startup { .. } => Ok(true),
            SetupOwner::Reconcile(_) => Ok(false),
            SetupOwner::Lease(lease) => {
                Ok(self.execution_desired(lease)?.as_ref() == Some(key.pane()))
            }
        }
    }

    fn ensure_before(&self, cutoff: Instant) -> Result<()> {
        if self.clock.now() < cutoff {
            Ok(())
        } else {
            Err(CarrierFailure::Deadline)
        }
    }

    /// The deadline of one ready-queue operation: the carrier's request timeout from now, under its
    /// ceiling while one is set.
    fn next_operation_deadline(&self) -> Instant {
        let deadline = self.carrier.now() + self.carrier.request_timeout();
        self.carrier
            .submission_ceiling()
            .map_or(deadline, |ceiling| deadline.min(ceiling))
    }

    fn viewer_id_for(&self, key: &PaneRef) -> Result<orchbee_client_server_protocol::ViewerId> {
        Ok(self.attached_ref(key)?.attachment_id.clone())
    }

    fn ensure_attachment_id(
        &self,
        attachment_id: &orchbee_client_server_protocol::ViewerId,
    ) -> Result<()> {
        if !self
            .attachments
            .iter()
            .any(|attached| &attached.attachment_id == attachment_id)
        {
            return Err(CarrierFailure::Protocol);
        }
        Ok(())
    }

    fn set_attached_mode(&mut self, key: &PaneRef, mode: ControllerMode) -> Result<()> {
        let attached = self.attached_mut(key)?;
        if attached.mode.as_ref() != Some(&mode) {
            // Another controller may have installed its palette while this Client was read-only.
            attached.reported_host_colors = None;
        }
        attached.mode = Some(mode);
        Ok(())
    }

    fn set_accepted_geometry(&mut self, key: &PaneRef, geometry: Geometry) -> Result<()> {
        let attached = self.attached_mut(key)?;
        attached.accepted_geometry = Some(geometry);
        Ok(())
    }

    fn attached_setup_facts(&self, key: &PaneRef) -> Result<(ControllerMode, Option<Geometry>)> {
        let attached = self.attached_ref(key)?;
        let mode = attached.mode.clone().ok_or(CarrierFailure::Protocol)?;
        let geometry = match mode {
            ControllerMode::Controlling(_) => {
                Some(attached.accepted_geometry.ok_or(CarrierFailure::Protocol)?)
            }
            ControllerMode::ReadOnly => None,
        };
        Ok((mode, geometry))
    }

    /// The pane's live controller id, or `None` when the pane is degraded
    /// (view-only or not attached): focus-scoped commands to a degraded pane
    /// are dropped rather than retired the session.
    fn controller_for(
        &self,
        key: &PaneRef,
    ) -> Result<Option<orchbee_client_server_protocol::ControllerId>> {
        let Some(ControllerMode::Controlling(controller)) = self.attached_ref(key)?.mode.as_ref()
        else {
            return Ok(None);
        };
        Ok(Some(controller.clone()))
    }

    fn next_control_sequence(&mut self, key: &PaneRef) -> Result<NonZeroU64> {
        let attached = self.attached_mut(key)?;
        attached.next_sequence = attached
            .next_sequence
            .checked_add(1)
            .ok_or(CarrierFailure::IdentityExhausted)?;
        NonZeroU64::new(attached.next_sequence).ok_or(CarrierFailure::IdentityExhausted)
    }

    fn refresh_control_sequence(
        &mut self,
        key: &PaneRef,
        action: TerminalControlAction,
    ) -> Result<TerminalControlAction> {
        match action {
            TerminalControlAction::Input {
                attachment_id,
                controller_id,
                bytes,
                ..
            } => Ok(TerminalControlAction::Input {
                attachment_id,
                controller_id,
                sequence: self.next_control_sequence(key)?,
                bytes,
            }),
            TerminalControlAction::SemanticInput {
                attachment_id,
                controller_id,
                input_kind,
                payload,
                ..
            } => Ok(TerminalControlAction::SemanticInput {
                attachment_id,
                controller_id,
                sequence: self.next_control_sequence(key)?,
                input_kind,
                payload,
            }),
            TerminalControlAction::Resize {
                attachment_id,
                controller_id,
                geometry,
                ..
            } => Ok(TerminalControlAction::Resize {
                attachment_id,
                controller_id,
                sequence: self.next_control_sequence(key)?,
                geometry,
            }),
            TerminalControlAction::Paste {
                attachment_id,
                controller_id,
                content,
                ..
            } => Ok(TerminalControlAction::Paste {
                attachment_id,
                controller_id,
                sequence: self.next_control_sequence(key)?,
                content,
            }),
            TerminalControlAction::PasteFile {
                attachment_id,
                controller_id,
                path,
                media_type,
                ..
            } => Ok(TerminalControlAction::PasteFile {
                attachment_id,
                controller_id,
                sequence: self.next_control_sequence(key)?,
                path,
                media_type,
            }),
            TerminalControlAction::HostColors {
                attachment_id,
                controller_id,
                foreground,
                background,
                cursor,
                palette,
                ..
            } => Ok(TerminalControlAction::HostColors {
                attachment_id,
                controller_id,
                sequence: self.next_control_sequence(key)?,
                foreground,
                background,
                cursor,
                palette,
            }),
            action @ (TerminalControlAction::Observe { .. }
            | TerminalControlAction::Activate { .. }
            | TerminalControlAction::Acquire { .. }
            | TerminalControlAction::Takeover { .. }
            | TerminalControlAction::Clear { .. }
            | TerminalControlAction::Reset { .. }) => Ok(action),
        }
    }

    /// The next effective palette report for this controller incarnation, when it differs from
    /// the last report under the same grant.
    fn host_colors_action(
        &mut self,
        key: &PaneRef,
        controller_id: orchbee_client_server_protocol::ControllerId,
    ) -> Result<
        Option<(
            TerminalControlAction,
            crate::client_view::TerminalQueryColors,
        )>,
    > {
        let Some(colors) = self.mailbox.host_colors().map_err(closed)? else {
            return Ok(None);
        };
        if self.attached_ref(key)?.reported_host_colors == Some(colors) {
            return Ok(None);
        }
        let (Ok(foreground), Ok(background)) = (
            orchbee_client_server_protocol::TerminalRgb::new(colors.foreground),
            orchbee_client_server_protocol::TerminalRgb::new(colors.background),
        ) else {
            return Ok(None);
        };
        Ok(Some((
            TerminalControlAction::HostColors {
                attachment_id: self.viewer_id_for(key)?,
                controller_id,
                sequence: self.next_control_sequence(key)?,
                foreground,
                background,
                cursor: colors.cursor.map(|color| {
                    orchbee_client_server_protocol::TerminalRgb::new(color)
                        .expect("catalog and observed query colors are RGB")
                }),
                palette: colors.palette.map(|color| {
                    color.map(|color| {
                        orchbee_client_server_protocol::TerminalRgb::new(color)
                            .expect("catalog and observed query colors are RGB")
                    })
                }),
            },
            colors,
        )))
    }

    /// Best effort: an unknown outcome on a live carrier releases the Client's control grant
    /// without retiring the session, matching ready-state host color synchronization. Any settled
    /// outcome marks the colors reported so a refused report is not retried on every command.
    async fn report_host_colors_for_setup(
        &mut self,
        owner: SetupOwner<'_>,
        key: &PaneRef,
        controller_id: orchbee_client_server_protocol::ControllerId,
        cutoff: Instant,
    ) -> Result<bool> {
        let Some((action, colors)) = self.host_colors_action(key, controller_id)? else {
            return Ok(true);
        };
        match self.control_for_setup(owner, key, action, cutoff).await? {
            Some(TerminalControlOutcome::Observed { .. }) => Err(CarrierFailure::Protocol),
            Some(outcome @ TerminalControlOutcome::OutcomeUnknown {}) => {
                self.diagnostics
                    .fault_contained(ContainedCommand::HostColors, &outcome);
                if let Ok(attached) = self.attached_mut(key) {
                    attached.reported_host_colors = Some(colors);
                }
                if !self.setup_is_current(owner, key)? {
                    return Err(CarrierFailure::Deadline);
                }
                self.set_attached_mode(key, ControllerMode::ReadOnly)?;
                self.attached_mut(key)?.accepted_geometry = None;
                // As on the ready path: the Server may have released the grant, so the pane
                // shows that control was lost.
                self.mailbox
                    .publish_notice_before(
                        WorkerEvent::PaneFailed {
                            key: key.clone(),
                            fault: PaneFault::ControlLost,
                        },
                        cutoff,
                        &self.clock,
                    )
                    .await
                    .map_err(event)?;
                self.publish_setup_configuration(key, cutoff).await?;
                Ok(false)
            }
            Some(
                TerminalControlOutcome::Acquired { .. }
                | TerminalControlOutcome::InputAccepted {}
                | TerminalControlOutcome::Resized { .. }
                | TerminalControlOutcome::Pasted { .. }
                | TerminalControlOutcome::HostColorsAccepted {}
                | TerminalControlOutcome::Cleared { .. }
                | TerminalControlOutcome::ResetAccepted { .. }
                | TerminalControlOutcome::Rejected { .. }
                | TerminalControlOutcome::Unavailable { .. },
            ) => {
                self.attached_mut(key)?.reported_host_colors = Some(colors);
                Ok(true)
            }
            None => Ok(true),
        }
    }

    /// Covers an outer-terminal probe that settled after this pane acquired control, and returns
    /// whether the pane still holds it. The report is best effort: any settled answer marks the
    /// colors reported so a refused report is not retried on every command. An unknown outcome
    /// released the Server's grant, so the pane parks view-only and the caller sends nothing.
    async fn sync_host_colors_for_lease(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        controller_id: orchbee_client_server_protocol::ControllerId,
        deadline: Instant,
    ) -> ReadyResult<bool> {
        let Some((action, colors)) = self.host_colors_action(key, controller_id)? else {
            return Ok(true);
        };
        let outcome = self.control_for_lease(lease, key, action, deadline).await?;
        if !matches!(outcome, TerminalControlOutcome::HostColorsAccepted {}) {
            self.diagnostics
                .fault_contained(ContainedCommand::HostColors, &outcome);
        }
        if let Ok(attached) = self.attached_mut(key) {
            attached.reported_host_colors = Some(colors);
        }
        if matches!(outcome, TerminalControlOutcome::OutcomeUnknown {}) {
            self.settle_pane_control_lost(lease, key, deadline).await?;
            return Ok(false);
        }
        Ok(true)
    }

    /// One input or resize was not accepted. Only that action is lost, and it is never replayed;
    /// no answer ends the connection or touches another Panel.
    ///
    /// - A refusal that leaves the Server's grant in place keeps the pane controlling and shows
    ///   the action's notice.
    /// - An answer that says the grant is gone parks the pane view-only.
    /// - An unknown outcome does both, because the Server releases the grant on it.
    /// - An intact success that does not answer the action keeps control and shows that the
    ///   outcome is not known.
    ///
    /// Every answer but another Client's takeover writes a contained-fault record.
    async fn settle_control_failure(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        action: ControlAction,
        outcome: &TerminalControlOutcome,
        deadline: Instant,
    ) -> ReadyResult<()> {
        let command = match action {
            ControlAction::Input => ContainedCommand::Input,
            ControlAction::Paste => ContainedCommand::Paste,
            ControlAction::Resize => ContainedCommand::Resize,
        };
        if !matches!(
            outcome,
            TerminalControlOutcome::Rejected {
                reason: ControlRejectedReason::NotController
            }
        ) {
            self.diagnostics.fault_contained(command, outcome);
        }
        let failure = match outcome {
            TerminalControlOutcome::Rejected {
                reason:
                    ControlRejectedReason::NotController | ControlRejectedReason::ViewerUnavailable,
            }
            | TerminalControlOutcome::Unavailable {
                reason: ControlUnavailableReason::TerminalRuntimeUnavailable,
            } => return self.settle_pane_control_lost(lease, key, deadline).await,
            TerminalControlOutcome::OutcomeUnknown {} => {
                self.publish_control_action_failure(
                    lease,
                    key,
                    action,
                    ControlActionFailure::Unknown,
                    deadline,
                )
                .await?;
                return self.settle_pane_control_lost(lease, key, deadline).await;
            }
            TerminalControlOutcome::Rejected { .. }
            | TerminalControlOutcome::Unavailable { .. } => ControlActionFailure::NotDone,
            TerminalControlOutcome::Observed { .. }
            | TerminalControlOutcome::Acquired { .. }
            | TerminalControlOutcome::InputAccepted {}
            | TerminalControlOutcome::Resized { .. }
            | TerminalControlOutcome::Pasted { .. }
            | TerminalControlOutcome::HostColorsAccepted {}
            | TerminalControlOutcome::Cleared { .. }
            | TerminalControlOutcome::ResetAccepted { .. } => ControlActionFailure::Unknown,
        };
        self.publish_control_action_failure(lease, key, action, failure, deadline)
            .await
    }

    async fn publish_control_action_failure(
        &self,
        lease: &CommandLease,
        key: &PaneRef,
        action: ControlAction,
        failure: ControlActionFailure,
        deadline: Instant,
    ) -> ReadyResult<()> {
        let cutoff = self.effective_lease_cutoff(lease, deadline)?;
        self.mailbox
            .publish_notice_before(
                WorkerEvent::ControlActionFailed {
                    key: key.clone(),
                    action,
                    failure,
                },
                cutoff,
                &self.clock,
            )
            .await
            .map_err(|error| self.ready_event_error(lease, key, deadline, error))?;
        Ok(())
    }

    /// The pane's controller grant ended or was refused: the viewer stays
    /// live but the pane is parked view-only. `ControlLost` is a definite
    /// fact — no automatic re-acquire — so the local mode is pinned ReadOnly
    /// and the notice parks the record.
    async fn settle_pane_control_lost(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        deadline: Instant,
    ) -> ReadyResult<()> {
        if let Ok(attached) = self.attached_mut(key) {
            attached.mode = Some(ControllerMode::ReadOnly);
            attached.accepted_geometry = None;
        }
        self.publish_pane_fault(lease, key, PaneFault::ControlLost, deadline)
            .await
    }

    /// The pane's viewer carrier is gone: local removal plus a `ViewerLost`
    /// notice parks the pane until an explicit selection re-arms it — the dead
    /// carrier makes any wire detach meaningless, so disposal is canonical
    /// here. The focus pane is the session's terminal: its loss retires the
    /// session exactly like a protocol failure.
    async fn settle_pane_viewer_lost(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        deadline: Instant,
    ) -> ReadyResult<()> {
        if self.execution_desired(lease)?.as_ref() == Some(key.pane()) {
            return Err(ReadyFlowError::Carrier(CarrierFailure::Protocol));
        }
        self.dispose_lost_viewer(lease, key, deadline).await
    }

    /// Only a typed runtime-loss outcome reaches this path for the focus. The
    /// state parks a Ready focus beside whatever owns the Client; a takeover
    /// queued behind this lease finds no viewer and settles as refused.
    async fn dispose_lost_viewer(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        deadline: Instant,
    ) -> ReadyResult<()> {
        self.execution_desired(lease)?;
        if self.attached_ref(key).is_ok() {
            self.remove_attachment(key)?;
        }
        self.publish_pane_fault(lease, key, PaneFault::ViewerLost, deadline)
            .await
    }

    async fn publish_pane_fault(
        &self,
        lease: &CommandLease,
        key: &PaneRef,
        fault: PaneFault,
        deadline: Instant,
    ) -> ReadyResult<()> {
        let cutoff = self.effective_lease_cutoff(lease, deadline)?;
        self.mailbox
            .publish_notice_before(
                WorkerEvent::PaneFailed {
                    key: key.clone(),
                    fault,
                },
                cutoff,
                &self.clock,
            )
            .await
            .map_err(|error| self.ready_event_error(lease, key, deadline, error))?;
        Ok(())
    }

    /// One reconcile execution performs at most one pane-progress action —
    /// a single stale disposal or a single target setup — then returns the
    /// lease and requeues the remaining plan under the marker's unchanged
    /// absolute deadline. The plan is computed once (the first execution
    /// diffs live attachments against the snapshot) and travels with the
    /// marker: a step that cannot finish rotates to the back so a busy or
    /// refused first target never starves the steps behind it, and queued
    /// live work always runs after at most one bounded background action.
    /// Reaching the shared deadline ends the episode: the marker is dropped
    /// without requeue and the state side settles the expiry as the terminal
    /// fact — no fresh budget is minted here.
    async fn run_reconcile(
        &mut self,
        lease: &CommandLease,
        marker: &ReconcileMarker,
    ) -> Result<()> {
        let desired = self.execution_desired(lease)?;
        if desired.as_ref().map(PaneKey::anchor) != Some(marker.anchor()) {
            return Ok(());
        }
        if self.clock.now() >= marker.deadlines().total() {
            return Ok(());
        }
        let mut marker = marker.clone();
        if marker.pending().is_none() {
            let plan = self.plan_reconcile_steps(&marker);
            marker.set_pending(plan);
        }
        let mut pending = marker.take_pending().unwrap_or_default();
        let Some(step) = pending.pop_front() else {
            return Ok(());
        };
        let progress = self
            .run_reconcile_step(
                lease,
                (marker.targets(), marker.deadlines()),
                &step,
                desired.as_ref(),
            )
            .await?;
        let deferred = match progress {
            ReconcileProgress::Done => false,
            ReconcileProgress::Retry => {
                pending.push_back(step);
                true
            }
            ReconcileProgress::Expired => return Ok(()),
        };
        if pending.is_empty() {
            return Ok(());
        }
        marker.set_pending(pending);
        let retry_at = if deferred {
            (self.deferral_clock)() + RECONCILE_BUSY_RETRY
        } else {
            (self.deferral_clock)()
        };
        match self.mailbox.requeue_reconcile(marker, retry_at) {
            // A full queue keeps the pending marker in state — the next
            // observation re-derives and re-admits it — and a superseded
            // anchor means a newer reconcile already owns the diff.
            Ok(()) | Err(AdmissionError::Full | AdmissionError::StaleAttachment) => {}
            Err(AdmissionError::Closed(closed)) => return Err(closed.failure()),
            Err(_) => return Err(CarrierFailure::Protocol),
        }
        Ok(())
    }

    /// Plans the reconcile once from the live attachment view: every held
    /// attachment the snapshot does not name — plus a named target whose
    /// setup was abandoned mid-way (`setup.is_some()`), which is disposed and
    /// re-attached rather than resumed — becomes a `Detach` step, followed by
    /// an `Attach` step for every target not already fully installed.
    fn plan_reconcile_steps(&self, marker: &ReconcileMarker) -> VecDeque<ReconcileStep> {
        let mut steps: VecDeque<ReconcileStep> = self
            .attachments
            .iter()
            .filter(|attached| attached.key.anchor() == marker.anchor())
            .filter_map(|attached| {
                let targeted = marker
                    .targets()
                    .iter()
                    .any(|target| target.pane_ref() == &attached.key);
                if targeted && attached.setup.is_none() {
                    return None;
                }
                Some(ReconcileStep::Detach {
                    key: attached.key.clone(),
                    announced: attached.announced,
                })
            })
            .collect();
        for (index, target) in marker.targets().iter().enumerate() {
            let converged = self
                .attachments
                .iter()
                .any(|attached| &attached.key == target.pane_ref() && attached.setup.is_none());
            if !converged {
                steps.push_back(ReconcileStep::Attach(index));
            }
        }
        steps
    }

    /// Runs the companion lane's reconcile: its disposals all in this lease, so a focus move that
    /// follows it in the queue finds their terminals released, then one attach per lease. A step
    /// under the anchor the focus has since moved to belongs to the focus lane and is skipped.
    async fn run_companion_reconcile(
        &mut self,
        lease: &CommandLease,
        marker: &CompanionMarker,
    ) -> Result<()> {
        let desired = self.execution_desired(lease)?;
        if self.clock.now() >= marker.deadlines().total() {
            return Ok(());
        }
        let mut marker = marker.clone();
        if marker.pending().is_none() {
            let focus = desired.as_ref().map(PaneKey::anchor);
            let mut steps: VecDeque<ReconcileStep> = self
                .attachments
                .iter()
                .filter(|attached| {
                    Some(attached.key.anchor()) != focus
                        && marker.anchors().contains(attached.key.anchor())
                })
                .filter(|attached| {
                    attached.setup.is_some()
                        || !marker
                            .targets()
                            .iter()
                            .any(|target| target.pane_ref() == &attached.key)
                })
                .map(|attached| ReconcileStep::Detach {
                    key: attached.key.clone(),
                    announced: attached.announced,
                })
                .collect();
            for (index, target) in marker.targets().iter().enumerate() {
                let converged = self
                    .attachments
                    .iter()
                    .any(|attached| &attached.key == target.pane_ref() && attached.setup.is_none());
                if !converged {
                    steps.push_back(ReconcileStep::Attach(index));
                }
            }
            marker.set_pending(steps);
        }
        let mut pending = marker.take_pending().unwrap_or_default();
        let mut deferred = false;
        while let Some(step) = pending.pop_front() {
            let focus = self.execution_desired(lease)?;
            let anchor = match &step {
                ReconcileStep::Detach { key, .. } => Some(key.anchor().clone()),
                ReconcileStep::Attach(index) => marker
                    .targets()
                    .get(*index)
                    .map(|target| target.pane_ref().anchor().clone()),
            };
            if anchor.is_none() || anchor.as_ref() == focus.as_ref().map(PaneKey::anchor) {
                continue;
            }
            let attach = matches!(step, ReconcileStep::Attach(_));
            let progress = self
                .run_reconcile_step(
                    lease,
                    (marker.targets(), marker.deadlines()),
                    &step,
                    focus.as_ref(),
                )
                .await?;
            match progress {
                ReconcileProgress::Done => {}
                ReconcileProgress::Retry => {
                    pending.push_back(step);
                    deferred = true;
                }
                ReconcileProgress::Expired => return Ok(()),
            }
            if attach || deferred {
                break;
            }
        }
        if pending.is_empty() {
            return Ok(());
        }
        marker.set_pending(pending);
        let retry_at = if deferred {
            (self.deferral_clock)() + RECONCILE_BUSY_RETRY
        } else {
            (self.deferral_clock)()
        };
        match self.mailbox.requeue_companion_reconcile(marker, retry_at) {
            Ok(()) | Err(AdmissionError::Full | AdmissionError::StaleAttachment) => {}
            Err(AdmissionError::Closed(closed)) => return Err(closed.failure()),
            Err(_) => return Err(CarrierFailure::Protocol),
        }
        Ok(())
    }

    /// Whether an attachment outside the companion lane's anchors is held: the focus lane's
    /// gates read only its own viewers.
    fn focus_lane_attached(&self, lease: &CommandLease) -> bool {
        let fence = self.mailbox.execution_fence(lease);
        self.attachments
            .iter()
            .any(|attached| !fence.desired().companion_anchor(attached.key.anchor()))
    }

    /// Executes one planned step. Every step re-validates against live
    /// attachments so interleaved changes between executions stay correct:
    /// an evaporated disposal or an already-converged target is consumed
    /// without a wire action; an attach blocked by a half-installed zombie
    /// rotates behind the disposal step that still owns it; and the `focus`
    /// pane is never attached here (see the Attach arm).
    async fn run_reconcile_step(
        &mut self,
        lease: &CommandLease,
        (targets, deadlines): (&[ReconcileTarget], OperationDeadlines),
        step: &ReconcileStep,
        focus: Option<&PaneKey>,
    ) -> Result<ReconcileProgress> {
        let total = deadlines.total();
        match step {
            ReconcileStep::Detach { key, announced } => {
                self.detach_reconcile_pane(lease, key, *announced, total)
                    .await
            }
            ReconcileStep::Attach(index) => {
                let Some(target) = targets.get(*index) else {
                    return Ok(ReconcileProgress::Done);
                };
                if let Some(attached) = self
                    .attachments
                    .iter()
                    .find(|held| &held.key == target.pane_ref())
                {
                    return if attached.setup.is_none() {
                        Ok(ReconcileProgress::Done)
                    } else {
                        // A half-installed zombie still occupies the pane:
                        // its Detach step owns the disposal — rotate.
                        Ok(ReconcileProgress::Retry)
                    };
                }
                // Only its own setup — startup, a switch or a refresh
                // recovery — attaches the focus pane; the Client state never
                // installs a reconcile-attached focus. An unheld focus is
                // parked, typically on the viewer loss this executor just
                // disposed, and this snapshot predates the UI settling it. An
                // attach here would retire the Client: an attachment the state
                // cannot install at once, or a refusal later, because it
                // replaces the parked loss that membership repair requires
                // when the Panel's removal lands.
                if focus == Some(target.pane_ref().pane()) {
                    return Ok(ReconcileProgress::Done);
                }
                match self.attach_reconcile_pane(lease, deadlines, target).await {
                    Ok(()) => Ok(ReconcileProgress::Done),
                    Err(CarrierFailure::Deadline) => Ok(self.reconcile_deadline_progress(total)),
                    Err(failure) => Err(failure),
                }
            }
        }
    }

    /// One disposal of a reconcile plan: the viewer of `key`, which its record was told of while
    /// `announced`, leaves by `total`, and its record hears how.
    async fn detach_reconcile_pane(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        announced: bool,
        total: Instant,
    ) -> Result<ReconcileProgress> {
        if self.attachments.iter().all(|held| &held.key != key) {
            return Ok(ReconcileProgress::Done);
        }
        match self.detach_pane(key, total) {
            Ok(true) => {}
            Ok(false) => return Ok(ReconcileProgress::Retry),
            Err(CarrierFailure::Deadline) => {
                return Ok(self.reconcile_deadline_progress(total));
            }
            Err(failure) => return Err(failure),
        }
        // The disposal notice follows the *newest* snapshot
        // membership, not this marker's targets: a pane re-admitted
        // by a fresher reconcile is live, so its disposal is a
        // `ViewerLost` the record survives — `PaneDetached` on a
        // non-departing record is a protocol violation. A pane the
        // newest snapshot dropped is departing and retired by the
        // canonical proof. A half-setup the record never learned is
        // silent either way.
        let fence = self.mailbox.execution_fence(lease);
        if !fence.lease_current() {
            return Ok(ReconcileProgress::Done);
        }
        match (fence.desired().contains(key), announced) {
            (true, true) => {
                self.mailbox
                    .publish_notice_before(
                        WorkerEvent::PaneFailed {
                            key: key.clone(),
                            fault: PaneFault::ViewerLost,
                        },
                        total,
                        &self.clock,
                    )
                    .await
                    .map_err(event)?;
            }
            (true, false) => {}
            (false, _) => self.publish_pane_detached(key, total).await?,
        }
        Ok(ReconcileProgress::Done)
    }

    /// Lets go of the viewers the companion lane still holds in the Tab the focus lane sets `key`
    /// up in: a terminal takes one viewer of a window. That lane knows nothing of the focus yet
    /// when the Session took the focused Area away, as when another Client empties a floating one,
    /// and the focus lands on an Area the window draws beside it.
    async fn release_companion_viewers(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        cutoff: Instant,
    ) -> Result<()> {
        let fence = self.mailbox.execution_fence(lease);
        if fence.desired().companion_anchor(key.anchor()) {
            return Ok(());
        }
        let held: Vec<(PaneRef, bool)> = self
            .attachments
            .iter()
            .filter(|attached| {
                let anchor = attached.key.anchor();
                anchor.tab_id() == key.anchor().tab_id() && fence.desired().companion_anchor(anchor)
            })
            .map(|attached| (attached.key.clone(), attached.announced))
            .collect();
        for (held, announced) in held {
            self.detach_reconcile_pane(lease, &held, announced, cutoff)
                .await?;
        }
        Ok(())
    }

    /// `Deadline` from a bounded step is overloaded: before the shared total
    /// it is a `ServerBusy` yield or a submission that timed out unsent —
    /// the step rotates and retries deferred; at or past the total it is the
    /// episode's real expiry — terminal, no requeue, no fresh budget.
    fn reconcile_deadline_progress(&self, total: Instant) -> ReconcileProgress {
        if self.clock.now() >= total {
            ReconcileProgress::Expired
        } else {
            ReconcileProgress::Retry
        }
    }

    /// One bounded disposal step for one pane attachment: `Detached` is the
    /// only canonical proof — the wire protocol already answers `Detached`
    /// for a previously disposed viewer, so `Rejected` means the request was
    /// genuinely refused and `Unavailable` means the server never decided.
    /// Neither releases local state: the attachment survives and the caller
    /// marks the reconcile for a deferred retry.
    fn detach_pane(&mut self, key: &PaneRef, total: Instant) -> Result<bool> {
        let viewer_id = self.viewer_id_for(key)?;
        let outcome = self.viewer_once(
            TerminalViewerAction::Detach {
                attachment_id: viewer_id,
            },
            total,
        )?;
        match outcome {
            TerminalViewerOutcome::Detached {} => {}
            TerminalViewerOutcome::Rejected { .. } | TerminalViewerOutcome::Unavailable { .. } => {
                return Ok(false);
            }
            TerminalViewerOutcome::Attached { .. }
            | TerminalViewerOutcome::Empty {}
            | TerminalViewerOutcome::FeedbackAccepted {}
            | TerminalViewerOutcome::Record(_)
            | TerminalViewerOutcome::RowsRejected { .. } => {
                return Err(CarrierFailure::Protocol);
            }
        }
        self.remove_attachment(key)?;
        Ok(true)
    }

    /// Publishes the canonical disposal proof for one pane incarnation — the
    /// fire-and-forget notice that retires the departing `PaneRecord`.
    async fn publish_pane_detached(&self, key: &PaneRef, cutoff: Instant) -> Result<()> {
        self.mailbox
            .publish_notice_before(
                WorkerEvent::PaneDetached { key: key.clone() },
                cutoff,
                &self.clock,
            )
            .await
            .map_err(event)?;
        Ok(())
    }

    /// Attaches one reconcile target through the ordinary setup pipeline —
    /// one bounded step under the shared deadline. A `ServerBusy` wait yields
    /// the lease instead of sleeping on it: it surfaces as `Deadline` and the
    /// caller decides whether that is a pre-total retry or the episode's real
    /// expiry. Definite attach failures (`Rejected`, non-`ServerBusy`
    /// `Unavailable`) are pane-local faults reported by notice; unknown or
    /// submitted-but-uncertain outcomes stay carrier failures.
    async fn attach_reconcile_pane(
        &mut self,
        lease: &CommandLease,
        deadlines: OperationDeadlines,
        target: &ReconcileTarget,
    ) -> Result<()> {
        let setup = SetupTarget::reconcile(target, deadlines)?;
        self.setup_target(
            setup,
            SetupOwner::Reconcile(lease),
            SetupEntryExpiry::Retire,
        )
        .await
        .map(|_| ())
    }

    fn attached_ref(&self, key: &PaneRef) -> Result<&AttachedTerminal> {
        self.attachments
            .iter()
            .find(|attached| &attached.key == key)
            .ok_or(CarrierFailure::Protocol)
    }

    fn attached_mut(&mut self, key: &PaneRef) -> Result<&mut AttachedTerminal> {
        self.attachments
            .iter_mut()
            .find(|attached| &attached.key == key)
            .ok_or(CarrierFailure::Protocol)
    }

    /// Removes the attachment slot for `key`; canonical worker-side disposal
    /// — the caller publishes `PaneDetached`/`PaneFailed` as the proof.
    fn remove_attachment(&mut self, key: &PaneRef) -> Result<AttachedTerminal> {
        let position = self
            .attachments
            .iter()
            .position(|attached| &attached.key == key)
            .ok_or(CarrierFailure::Protocol)?;
        Ok(self.attachments.remove(position))
    }
}

trait BootstrapReply {
    fn into_bootstrap(self) -> Result<Option<BootstrapTarget>>;
}

impl BootstrapReply for UiReply {
    fn into_bootstrap(self) -> Result<Option<BootstrapTarget>> {
        match self {
            Self::BootstrapApplied(target) => Ok(target),
            _ => Err(CarrierFailure::Protocol),
        }
    }
}

fn settle_ready_flow(result: ReadyResult<()>) -> Result<()> {
    match result {
        Ok(()) | Err(ReadyFlowError::ForwardDrainExpired) => Ok(()),
        Err(ReadyFlowError::Carrier(failure)) => Err(failure),
    }
}

/// Confirms before `deadline` that `snapshot` still places the startup Agent `target` and that its
/// terminal still runs that Agent, with one `states` read over `carrier`.
fn confirm_agent_target<C: SessionCarrier>(
    carrier: &mut C,
    clock: &Clock,
    mailbox: &CommandMailbox,
    snapshot: &Snapshot,
    target: &crate::machine_agents::Target,
    deadline: Instant,
) -> std::result::Result<(), ()> {
    if !crate::machine_agents::places(snapshot, target) || clock.now() >= deadline {
        return Err(());
    }
    let presentation_ids = vec![target.member.clone()];
    let result = carrier
        .exchanges()
        .panel_agent(
            PanelAgentRequest {
                protocol_version: ProtocolVersion,
                request_id: mailbox.allocate_workbench_request_id().map_err(|_| ())?,
                session_id: snapshot.session_id.clone(),
                action: PanelAgentAction::States {
                    presentation_ids: presentation_ids.clone(),
                },
            },
            deadline,
        )
        .map_err(|_| ())?;
    let (_, rows) =
        crate::machine_agents::settled_states(snapshot, &presentation_ids, result.outcome)?;
    if !target.runs_in(rows.first()) || clock.now() >= deadline {
        return Err(());
    }
    Ok(())
}

fn closed(error: MailboxClosed) -> CarrierFailure {
    error.failure()
}

fn event(error: EventError) -> CarrierFailure {
    error.closed_failure().unwrap_or(CarrierFailure::Deadline)
}

fn attach_binding(
    session_id: &WorkbenchSessionId,
    binding: &ClientTerminalBinding,
) -> Result<TerminalViewerAction> {
    Ok(TerminalViewerAction::AttachBinding {
        session_id: ObcsSessionId::parse(session_id.as_str())
            .map_err(|_error| CarrierFailure::Protocol)?,
        worker_id: ObcsWorkerId::parse(binding.worker_id().as_str())
            .map_err(|_error| CarrierFailure::Protocol)?,
        terminal_id: ObcsTerminalId::parse(binding.terminal_id().as_str())
            .map_err(|_error| CarrierFailure::Protocol)?,
    })
}

/// How a request a person sent fails: one cut off in flight may have taken effect.
fn submission(error: SubmissionError) -> CarrierFailure {
    match error {
        SubmissionError::ConnectionUnavailable => CarrierFailure::Transport,
        SubmissionError::RequestEncoding(_) => CarrierFailure::Protocol,
        SubmissionError::RequestNotSubmitted(error) => io_failure(&error),
        SubmissionError::OutcomeUnknown { .. } => CarrierFailure::OutcomeUnknown,
    }
}

/// How a viewer request fails. It reads the terminal or keeps this viewer's own place, which ends
/// with the connection, so one cut off in flight leaves nothing in doubt: it fails as the
/// connection did.
fn viewer_submission(error: SubmissionError) -> CarrierFailure {
    match error {
        SubmissionError::OutcomeUnknown { reason, .. } => match reason {
            OutcomeUnknownReason::Write(error) | OutcomeUnknownReason::Read(error) => {
                io_failure(&error)
            }
            OutcomeUnknownReason::InvalidResult(_)
            | OutcomeUnknownReason::UnexpectedResult { .. }
            | OutcomeUnknownReason::CorrelationMismatch { .. } => CarrierFailure::Protocol,
        },
        error => submission(error),
    }
}

/// How `action` fails: as a viewer request where it only reads the controller or keeps this
/// viewer's grant, size and colors, and in doubt where a person sent it.
const fn control_submission(
    action: &TerminalControlAction,
) -> fn(SubmissionError) -> CarrierFailure {
    match action {
        TerminalControlAction::Observe { .. }
        | TerminalControlAction::Acquire { .. }
        | TerminalControlAction::Resize { .. }
        | TerminalControlAction::HostColors { .. } => viewer_submission,
        // An activation opens a takeover, which settles its doubt itself.
        TerminalControlAction::Activate { .. }
        | TerminalControlAction::Takeover { .. }
        | TerminalControlAction::Clear { .. }
        | TerminalControlAction::Reset { .. }
        | TerminalControlAction::Input { .. }
        | TerminalControlAction::SemanticInput { .. }
        | TerminalControlAction::Paste { .. }
        | TerminalControlAction::PasteFile { .. } => submission,
    }
}

fn snapshot(error: SnapshotReadError) -> CarrierFailure {
    match error {
        SnapshotReadError::ConnectionUnavailable => CarrierFailure::Transport,
        SnapshotReadError::RequestEncoding(_) => CarrierFailure::Protocol,
        SnapshotReadError::RequestNotSubmitted(error) => io_failure(&error),
        SnapshotReadError::Failed { reason, .. } => match reason {
            SnapshotReadFailure::Response(orchbee_workbench_protocol::WorkbenchWireError::Io(
                error,
            )) => io_failure(&error),
            SnapshotReadFailure::Response(_)
            | SnapshotReadFailure::UnexpectedResponse
            | SnapshotReadFailure::CorrelationMismatch { .. } => CarrierFailure::Protocol,
            SnapshotReadFailure::Write(error) | SnapshotReadFailure::ResponseDeadline(error) => {
                io_failure(&error)
            }
        },
    }
}

fn publication(error: PublicationReadError) -> CarrierFailure {
    match error {
        PublicationReadError::ConnectionUnavailable => CarrierFailure::Transport,
        PublicationReadError::RequestEncoding(_) => CarrierFailure::Protocol,
        PublicationReadError::RequestNotSubmitted(error) => io_failure(&error),
        PublicationReadError::Failed { reason, .. } => match reason {
            PublicationReadFailure::Response(
                orchbee_workbench_protocol::WorkbenchWireError::Io(error),
            ) => io_failure(&error),
            PublicationReadFailure::Response(_)
            | PublicationReadFailure::UnexpectedResponse
            | PublicationReadFailure::CorrelationMismatch { .. } => CarrierFailure::Protocol,
            PublicationReadFailure::Write(error)
            | PublicationReadFailure::ResponseDeadline(error) => io_failure(&error),
        },
    }
}

/// A publication that cannot fold onto the retained baseline either contradicts the committed
/// history the baseline came from (authority divergence) or is malformed on the wire (protocol).
fn publication_fold_failure(reason: DeltaRejectionReason) -> CarrierFailure {
    match reason {
        DeltaRejectionReason::SessionMismatch
        | DeltaRejectionReason::BaseRevisionMismatch
        | DeltaRejectionReason::NonIncreasingRevision => CarrierFailure::AuthorityDivergence,
        DeltaRejectionReason::InvalidProjection | DeltaRejectionReason::DuplicateChangeTarget => {
            CarrierFailure::Protocol
        }
    }
}

fn io_failure(error: &std::io::Error) -> CarrierFailure {
    if error.kind() == std::io::ErrorKind::TimedOut {
        CarrierFailure::Deadline
    } else {
        CarrierFailure::Transport
    }
}

#[cfg(test)]
mod tests;
