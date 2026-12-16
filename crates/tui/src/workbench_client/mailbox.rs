//! Owns bounded command and event queues, exact execution and UI-reply correlation, causal
//! handoffs, and atomic admission with Client state. It performs no protocol I/O and does not
//! let stale replies or expired leases authorize a different attachment or operation.

// module-layer: state

use crate::workbench_projection::ClientContextTabs;
use crate::workbench_state::{
    AttachTarget, AttachmentKey, BootstrapTarget, CarrierFailure, CleanupContinuation,
    CloseFlightKey, CloseLeaseAcknowledgement, CloseOperation, CloseReconciliationMarker,
    CloseResult, ControllerMode, CreateOperation, CreateOperationKey, CreateProjectionDecision,
    CreateTerminalProvenance, FocusLanding, FrameIdentity, MembershipCleanup, MembershipResultKey,
    OperationDeadlines, PaneKey, PaneRef, PendingRefreshStage, ReadyDecision, ReconcileStep,
    ReconcileTarget, RefreshDecision, SetupEventDisposition,
};
use crate::{
    terminal_projection::TerminalProjection,
    terminal_viewport::{ViewportReadRejection, ViewportStep},
};
use orchbee_client_exchange::time::Instant;
use orchbee_client_server_protocol::{
    ControlInput, Geometry, MAXIMUM_CONTROL_INPUT_BYTES, PasteContent, RequestId,
    TerminalViewerAction,
};
use orchbee_workbench_protocol::exchange::{
    WorkbenchTabCreateCommit, WorkbenchTabCreatePrecommit, WorkbenchTabCreateRequest,
};
use orchbee_workbench_protocol::{WorkbenchRequestId, WorkbenchSnapshotOutcome};
use std::{
    collections::VecDeque,
    panic::Location,
    sync::{Mutex, MutexGuard, TryLockError},
    time::Duration,
};

#[cfg(any(test, feature = "test-support"))]
use std::sync::atomic::{AtomicUsize, Ordering};

const COMMAND_CAPACITY: usize = 8;
// Host viewer Empty responses have no output-ready notification; only the two Host retry
// waits use this sampling interval. Mailbox/UI waits use their real condition and deadline.
const CONDITION_WAIT_SLICE: Duration = Duration::from_millis(10);
#[cfg(any(test, feature = "test-support"))]
const UI_REPLY_DEPOSIT_SAMPLE_BOUND: Duration = Duration::from_secs(5);

mod tab_close;
mod workspace_setup;
mod worktree_launch;
use crate::workbench_state::workspace_setup::{SetupOperation, SetupResult};
use workspace_setup::SetupFlight;
mod workspace_close;
use workspace_close::WorkspaceCloseFlight;
mod control_takeover;
use control_takeover::TakeoverFlight;
pub(super) use workspace_setup::WorkspaceSetupMarker;
mod tab_rename;
use crate::workbench_state::tab_rename::{RenameOperation, RenameResult};
use tab_rename::RenameFlight;
pub(super) use tab_rename::{RenameMarker, RenameSettlement};
mod tab_close_reconciliation;
use tab_close::CloseFlight;
pub(super) use tab_close::RetiredMailboxSeed;
pub(super) use tab_close::{CloseAdmissionError, CloseMarker};
use tab_close_reconciliation::CloseReconciliationFlight;
pub(super) use tab_close_reconciliation::CloseReconciliationSettlement;
mod membership;
pub(super) use membership::DesiredInstall;
#[cfg(test)]
pub(super) use membership::PreparedDesiredInstall;
mod panel;
use panel::PanelFlight;
pub(super) use panel::{PanelMarker, PanelSettlement};
mod switch_membership;
pub(super) use switch_membership::{SwitchAdmissionFacts, SwitchExpiryPermit};
use switch_membership::{SwitchAnchorInvalidation, SwitchHandoffRecord};
mod suspension;
use suspension::{Change, Changes};
pub use suspension::{block_on_with, poll_once};
#[cfg(any(test, feature = "test-support"))]
pub(super) mod test_support;

/// The monotonic clock the mailbox samples for admission deadlines. The composition supplies the
/// Client Connection's operation clock, so the mailbox never reaches the transport.
pub(super) trait MailboxClock {
    fn now(&self) -> Instant;

    #[cfg(test)]
    fn after_mailbox_contention(&self) {}
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Tagged<Value> {
    key: PaneRef,
    value: Value,
}

impl<Value> Tagged<Value> {
    pub(super) const fn new(key: PaneRef, value: Value) -> Self {
        Self { key, value }
    }

    pub(super) const fn key(&self) -> &PaneRef {
        &self.key
    }

    pub(super) const fn value(&self) -> &Value {
        &self.value
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct SwitchMarker {
    target: AttachTarget,
}

impl SwitchMarker {
    pub(super) const fn new(target: AttachTarget) -> Self {
        Self { target }
    }

    pub(super) const fn target(&self) -> &AttachTarget {
        &self.target
    }

    fn barrier(&self) -> BarrierFence {
        BarrierFence::from_deadlines(BarrierKind::Switch, self.target.deadlines())
    }
}

#[derive(Debug)]
pub(super) struct CreateMarker {
    request: Option<WorkbenchTabCreateRequest>,
    operation: CreateOperation,
}

impl CreateMarker {
    pub(super) const fn new(
        request: WorkbenchTabCreateRequest,
        operation: CreateOperation,
    ) -> Self {
        Self {
            request: Some(request),
            operation,
        }
    }

    pub(super) fn take_request(&mut self) -> Option<WorkbenchTabCreateRequest> {
        self.request.take()
    }

    pub(super) const fn operation(&self) -> &CreateOperation {
        &self.operation
    }

    fn barrier(&self) -> BarrierFence {
        BarrierFence::from_deadlines(BarrierKind::Create, self.operation.deadlines())
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct RefreshMarker {
    generation: u64,
    deadline: Instant,
    context_deadlines: Option<OperationDeadlines>,
    purpose: RefreshPurpose,
}

#[derive(Clone, Debug, Eq, PartialEq)]
enum RefreshPurpose {
    Snapshot,
    Quick(Box<crate::workbench_state::workspace_setup::quick::QuickPreparation>),
    Worktree(Box<crate::workbench_state::worktree_launch::Preparation>),
    WorkspaceClose(Box<crate::workbench_state::workspace_close::WorkspaceCloseOperation>),
    Takeover(Box<crate::workbench_state::control_takeover::TakeoverOperation>),
}

impl RefreshMarker {
    pub(super) const fn new(generation: u64, deadline: Instant) -> Self {
        Self {
            generation,
            deadline,
            context_deadlines: None,
            purpose: RefreshPurpose::Snapshot,
        }
    }

    pub(super) const fn context_deadlines(&self) -> Option<OperationDeadlines> {
        self.context_deadlines
    }

    pub(super) const fn generation(&self) -> u64 {
        self.generation
    }

    pub(super) const fn deadline(&self) -> Instant {
        self.deadline
    }

    pub(super) fn quick_preparation(
        &self,
    ) -> Option<&crate::workbench_state::workspace_setup::quick::QuickPreparation> {
        match &self.purpose {
            RefreshPurpose::Quick(preparation) => Some(preparation),
            _ => None,
        }
    }

    pub(super) fn worktree_preparation(
        &self,
    ) -> Option<&crate::workbench_state::worktree_launch::Preparation> {
        match &self.purpose {
            RefreshPurpose::Worktree(p) => Some(p),
            _ => None,
        }
    }

    pub(super) fn workspace_close(
        &self,
    ) -> Option<&crate::workbench_state::workspace_close::WorkspaceCloseOperation> {
        match &self.purpose {
            RefreshPurpose::WorkspaceClose(operation) => Some(operation),
            _ => None,
        }
    }

    pub(super) fn takeover(
        &self,
    ) -> Option<&crate::workbench_state::control_takeover::TakeoverOperation> {
        match &self.purpose {
            RefreshPurpose::Takeover(operation) => Some(operation),
            _ => None,
        }
    }

    const fn barrier(&self) -> BarrierFence {
        match &self.purpose {
            RefreshPurpose::WorkspaceClose(operation) => {
                return BarrierFence::from_deadlines(BarrierKind::Refresh, operation.deadlines);
            }
            RefreshPurpose::Takeover(operation) => {
                return BarrierFence::from_deadlines(BarrierKind::Refresh, operation.deadlines);
            }
            _ => {}
        }
        BarrierFence {
            kind: BarrierKind::Refresh,
            forward_cutoff: self.deadline,
            total: self.deadline,
        }
    }
}

#[derive(Debug)]
pub(super) enum QueuedCommand {
    Input(Tagged<ControlInput>),
    /// One paste for the focus pane, which its terminal writes as one paste in the mode its
    /// program asked for. It never joins the typed input around it.
    Paste(Tagged<PasteContent>),
    /// The next chunk of a pasted image on its way to the machine the pane's terminal runs on,
    /// whose path is pasted once it has all arrived. Each chunk is one record, so typing and
    /// other work go on between chunks.
    PasteImage(Tagged<super::image_transfer::ImageTransfer>),
    Resize(Tagged<Geometry>),
    Poll(Tagged<()>),
    /// One logical retained-history step for a pane incarnation — the
    /// viewport's ordered demand legs, reads, acknowledgements, and
    /// recovery rides the ordinary FIFO so recovery always precedes the
    /// input that follows it.
    Viewport(Tagged<ViewportStep>),
    /// One Host selection or export command for this exact pane incarnation.
    Selection(Tagged<super::terminal_selection::Command>),
    ClearTerminal(Tagged<()>),
    /// Set-level pane reconciliation: the executor attaches the listed pane
    /// incarnations and canonically disposes every attachment of the anchor it
    /// holds that the list does not name — one absolute deadline, bounded steps.
    ReconcilePanes(ReconcileMarker),
    /// Set-level reconciliation of the visible Areas this window does not focus: the executor
    /// attaches the listed incarnations and disposes every attachment under the companion anchors
    /// the list does not name.
    ReconcileCompanions(CompanionMarker),
    Switch(SwitchMarker),
    Create(CreateMarker),
    Refresh(RefreshMarker),
    Panel(PanelMarker),
    Rename(RenameMarker),
    WorkspaceSetup(Box<WorkspaceSetupMarker>),
    Close(CloseMarker),
    ReconcileClose(CloseReconciliationMarker),
    /// One settlement read of an accepted Workspace or Project close. It never holds the refresh
    /// slot, so Context selection and publication reads run between reads.
    WorkspaceCloseRead(crate::workbench_state::workspace_close::WorkspaceCloseSettlementRead),
}

impl QueuedCommand {
    /// The command's kind, as the diagnostic log names the command a failure interrupted.
    const fn kind(&self) -> &'static str {
        match self {
            Self::Input(_) => "input",
            Self::Paste(_) => "paste",
            Self::PasteImage(_) => "paste-image",
            Self::Resize(_) => "resize",
            Self::Poll(_) => "poll",
            Self::Viewport(_) => "viewport",
            Self::Selection(_) => "selection",
            Self::ClearTerminal(_) => "clear-terminal",
            Self::ReconcilePanes(_) => "reconcile-panes",
            Self::ReconcileCompanions(_) => "reconcile-companions",
            Self::Switch(_) => "switch",
            Self::Create(_) => "create",
            Self::Refresh(_) => "refresh",
            Self::Panel(_) => "panel",
            Self::Rename(_) => "rename",
            Self::WorkspaceSetup(_) => "workspace-setup",
            Self::Close(_) => "close",
            Self::ReconcileClose(_) => "reconcile-close",
            Self::WorkspaceCloseRead(_) => "workspace-close-read",
        }
    }
}

/// The desired pane set for one epoch, as the state last reported it. The
/// executor re-diffs this snapshot against its live attachments; panes already
/// live at the right incarnation are free, everything else is attached or
/// detached in bounded steps under `deadlines`. `pending` is the executor's
/// private plan cursor: `None` until the first execution plans the stale
/// disposals and pending attaches, then the remaining steps travel with the
/// marker across requeues so one lease execution never performs more than
/// one pane-progress action and a deferred step rotates behind the rest.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct ReconcileMarker {
    anchor: AttachmentKey,
    targets: Vec<ReconcileTarget>,
    deadlines: OperationDeadlines,
    pending: Option<VecDeque<ReconcileStep>>,
}

impl ReconcileMarker {
    pub(super) const fn new(
        anchor: AttachmentKey,
        targets: Vec<ReconcileTarget>,
        deadlines: OperationDeadlines,
    ) -> Self {
        Self {
            anchor,
            targets,
            deadlines,
            pending: None,
        }
    }

    pub(super) const fn anchor(&self) -> &AttachmentKey {
        &self.anchor
    }

    pub(super) fn targets(&self) -> &[ReconcileTarget] {
        &self.targets
    }

    pub(super) const fn deadlines(&self) -> OperationDeadlines {
        self.deadlines
    }

    /// The executor-owned remaining plan: `None` until the first execution
    /// derives it from the live attachment view.
    pub(super) const fn pending(&self) -> Option<&VecDeque<ReconcileStep>> {
        self.pending.as_ref()
    }

    pub(super) fn set_pending(&mut self, pending: VecDeque<ReconcileStep>) {
        self.pending = Some(pending);
    }

    pub(super) fn take_pending(&mut self) -> Option<VecDeque<ReconcileStep>> {
        self.pending.take()
    }
}

/// The companion lane's desired pane set, as the state last reported it: the executor re-diffs
/// it against its attachments under `anchors`, the visible unfocused Areas' anchors and those of
/// Areas no longer shown whose viewers still wait for disposal. `pending` is the executor's plan
/// cursor, as for [`ReconcileMarker`].
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct CompanionMarker {
    anchors: Vec<AttachmentKey>,
    targets: Vec<ReconcileTarget>,
    deadlines: OperationDeadlines,
    pending: Option<VecDeque<ReconcileStep>>,
}

impl CompanionMarker {
    pub(super) fn anchors(&self) -> &[AttachmentKey] {
        &self.anchors
    }

    pub(super) fn targets(&self) -> &[ReconcileTarget] {
        &self.targets
    }

    pub(super) const fn deadlines(&self) -> OperationDeadlines {
        self.deadlines
    }

    pub(super) const fn pending(&self) -> Option<&VecDeque<ReconcileStep>> {
        self.pending.as_ref()
    }

    pub(super) fn set_pending(&mut self, pending: VecDeque<ReconcileStep>) {
        self.pending = Some(pending);
    }

    pub(super) fn take_pending(&mut self) -> Option<VecDeque<ReconcileStep>> {
        self.pending.take()
    }
}

/// The companion lane's admission: the anchors whose attachments it manages, and the pane
/// incarnations its latest reconcile snapshot desired, which polls, resizes and setups may serve.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(super) struct CompanionAdmission {
    anchors: Vec<AttachmentKey>,
    panes: Vec<PaneRef>,
}

impl QueuedCommand {
    fn barrier(&self) -> Option<BarrierFence> {
        match self {
            Self::Switch(marker) => Some(marker.barrier()),
            Self::Create(marker) => Some(marker.barrier()),
            Self::Refresh(marker) => Some(marker.barrier()),
            Self::Panel(marker) => Some(marker.barrier()),
            Self::Rename(marker) => Some(marker.barrier()),
            Self::WorkspaceSetup(marker) => Some(marker.barrier()),
            Self::Close(marker) => Some(marker.barrier()),
            Self::ReconcilePanes(_) | Self::ReconcileCompanions(_) => None,
            Self::ReconcileClose(marker) => Some(BarrierFence {
                kind: BarrierKind::Close,
                forward_cutoff: marker.deadline(),
                total: marker.deadline(),
            }),
            Self::Input(_)
            | Self::Paste(_)
            | Self::PasteImage(_)
            | Self::Resize(_)
            | Self::Poll(_)
            | Self::Viewport(_)
            | Self::Selection(_) => None,
            Self::ClearTerminal(_) | Self::WorkspaceCloseRead(_) => None,
        }
    }
}

struct QueuedRecord {
    serial: u64,
    command: QueuedCommand,
    /// Wall-clock instant before which the record must not be leased.
    /// Background work that met a `ServerBusy` re-enters the queue deferred
    /// instead of holding the executor lease through the retry window, so
    /// live commands behind it keep progressing; the wait itself is the
    /// lease wait's timeout, which any admission wakes early.
    retry_at: Option<Instant>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum BarrierKind {
    WorkspaceSetup,
    Switch,
    Create,
    Refresh,
    Panel,
    Rename,
    Close,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) struct BarrierFence {
    kind: BarrierKind,
    forward_cutoff: Instant,
    total: Instant,
}

impl BarrierFence {
    const fn from_deadlines(kind: BarrierKind, deadlines: OperationDeadlines) -> Self {
        Self {
            kind,
            forward_cutoff: deadlines.forward_cutoff(),
            total: deadlines.total(),
        }
    }

    pub(super) const fn kind(self) -> BarrierKind {
        self.kind
    }

    pub(super) const fn forward_cutoff(self) -> Instant {
        self.forward_cutoff
    }

    #[cfg(test)]
    pub(super) const fn total(self) -> Instant {
        self.total
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct DesiredFence {
    key: Option<PaneKey>,
    /// The pane incarnations admitted by the latest reconcile snapshot: the
    /// executor's "still desired" probe for background-pane setup and polls.
    panes: Vec<PaneRef>,
    companions: CompanionAdmission,
}

impl DesiredFence {
    /// The focus pane the mailbox currently admits commands for. Anchor-level
    /// staleness for pane-scoped work goes through `key().map(PaneKey::anchor)`;
    /// exact incarnation fencing lives in the Client state's pane records.
    pub(super) const fn key(&self) -> Option<&PaneKey> {
        self.key.as_ref()
    }

    /// Whether `key` may carry work under this fence — same rule as
    /// `MailboxMembership::admits`: the focus pane matches logically, every
    /// other pane needs exact-incarnation membership.
    pub(super) fn admits(&self, key: &PaneRef) -> bool {
        self.key.as_ref() == Some(key.pane())
            || self.panes.contains(key)
            || self.companions.panes.contains(key)
    }

    /// Whether the newest reconcile snapshot names this exact incarnation —
    /// the executor's "still a live target" probe when choosing a disposal
    /// notice. The focus pane's logical admission is deliberately not enough:
    /// a departing focus record still satisfies it.
    pub(super) fn contains(&self, key: &PaneRef) -> bool {
        self.panes.contains(key) || self.companions.panes.contains(key)
    }

    /// Whether the companion lane manages the attachments under `anchor`; the focus lane's gates
    /// read every other attachment as its own.
    pub(super) fn companion_anchor(&self, anchor: &AttachmentKey) -> bool {
        self.key.as_ref().map(PaneKey::anchor) != Some(anchor)
            && self.companions.anchors.contains(anchor)
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
enum MailboxMembership {
    AwaitingBootstrap,
    Live {
        /// The focus pane — Input/Resize/setup fencing is exact against it.
        desired: Option<PaneKey>,
        /// The pane incarnations the last reconcile snapshot desired. Ordinary
        /// polls are admitted only for exact members; a reconcile replaces this
        /// set atomically with the command that carries it.
        panes: Vec<PaneRef>,
        /// The visible unfocused Areas' admission, which every focus-lane change keeps.
        companions: CompanionAdmission,
    },
}

impl MailboxMembership {
    const fn key(&self) -> Option<&PaneKey> {
        match self {
            Self::AwaitingBootstrap => None,
            Self::Live { desired, .. } => desired.as_ref(),
        }
    }

    fn panes(&self) -> &[PaneRef] {
        match self {
            Self::AwaitingBootstrap => &[],
            Self::Live { panes, .. } => panes,
        }
    }

    /// Whether `key` may carry work under this membership. The focus pane is
    /// admitted by logical key — the Client state mints its incarnation, so
    /// the mailbox never sees it before the next reconcile snapshot; every
    /// other pane needs exact-incarnation membership from that snapshot.
    fn admits(&self, key: &PaneRef) -> bool {
        self.key() == Some(key.pane())
            || self.panes().contains(key)
            || self.companions().panes.contains(key)
    }

    fn companions(&self) -> CompanionAdmission {
        match self {
            Self::AwaitingBootstrap => CompanionAdmission::default(),
            Self::Live { companions, .. } => companions.clone(),
        }
    }

    /// Any admitted incarnation of the pane under `anchor` — test fixtures
    /// tag commands with the exact reference the real state minted.
    #[cfg(test)]
    fn pane_ref_for_anchor(&self, anchor: &AttachmentKey) -> Option<PaneRef> {
        self.panes()
            .iter()
            .find(|pane| pane.pane().anchor() == anchor)
            .cloned()
    }

    /// The focus pane's exact incarnation — test fixtures tag commands with it.
    #[cfg(test)]
    fn focus_pane_ref(&self) -> Option<PaneRef> {
        let desired = self.key()?;
        self.panes()
            .iter()
            .find(|pane| pane.pane() == desired)
            .cloned()
    }

    const fn awaiting_bootstrap(&self) -> bool {
        matches!(self, Self::AwaitingBootstrap)
    }

    fn fence(&self) -> DesiredFence {
        DesiredFence {
            key: self.key().cloned(),
            panes: self.panes().to_vec(),
            companions: self.companions(),
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct ExecutionFence {
    desired: DesiredFence,
    barrier: Option<BarrierFence>,
    lease_current: bool,
}

impl ExecutionFence {
    pub(super) const fn desired(&self) -> &DesiredFence {
        &self.desired
    }

    pub(super) const fn barrier(&self) -> Option<BarrierFence> {
        self.barrier
    }

    pub(super) const fn lease_current(&self) -> bool {
        self.lease_current
    }
}

pub(super) struct CommandLease {
    serial: u64,
    record: QueuedCommand,
}

impl CommandLease {
    #[cfg(test)]
    pub(super) const fn serial(&self) -> u64 {
        self.serial
    }

    pub(super) const fn record(&self) -> &QueuedCommand {
        &self.record
    }

    pub(super) const fn record_mut(&mut self) -> &mut QueuedCommand {
        &mut self.record
    }

    pub(super) fn poll_key(&self) -> Option<PollKey> {
        let QueuedCommand::Poll(tagged) = &self.record else {
            return None;
        };
        Some(PollKey::new(self.serial, tagged.key.clone()))
    }

    fn active_lease(&self) -> ActiveLease {
        ActiveLease::of(self.serial, &self.record)
    }
}

pub(super) use crate::workbench_state::PollKey;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum SetupPollKey {
    Allocated(PollKey),
    Superseded(DesiredFence),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum EventDeadline {
    Startup(Instant),
    Forward(Instant),
    TotalCleanup(Instant),
    PlacementOnly(Instant),
    Unbounded,
}

impl EventDeadline {
    const fn placement(self) -> Option<Instant> {
        match self {
            Self::Startup(deadline)
            | Self::Forward(deadline)
            | Self::TotalCleanup(deadline)
            | Self::PlacementOnly(deadline) => Some(deadline),
            Self::Unbounded => None,
        }
    }

    const fn ui_settlement(self) -> Option<Instant> {
        match self {
            Self::Startup(deadline) | Self::Forward(deadline) | Self::TotalCleanup(deadline) => {
                Some(deadline)
            }
            Self::PlacementOnly(_) | Self::Unbounded => None,
        }
    }

    const fn for_ui(self) -> Self {
        match self {
            Self::PlacementOnly(_) => Self::Unbounded,
            deadline => deadline,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
enum UiCorrelation {
    Switch(PaneKey),
    Membership(MembershipResultKey, AttachmentKey),
    Bootstrap,
    Attachment(PaneRef),
    Create(CreateOperationKey),
    Refresh(u64),
    Panel(WorkbenchRequestId),
    Rename(WorkbenchRequestId),
    Close(CloseFlightKey),
    CloseReconciliation(CloseFlightKey, WorkbenchRequestId),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum UiReplyKind {
    SwitchExpired,
    Switch,
    Membership,
    BootstrapApplied,
    SetupConfigurationSettled,
    SwitchEntryExpiredApplied,
    SetupWithoutAttachmentApplied,
    PrecommitRestored,
    CommitRetained,
    CreateProjection,
    Refresh,
    Panel,
    Rename,
    Close,
    CloseReconciliation,
    AttachedSettled,
    FeedbackSettled,
    Ready,
    CleanupApplied,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct UiWaitKey {
    serial: u64,
    correlation: UiCorrelation,
    reply_kind: UiReplyKind,
}

impl UiWaitKey {
    #[cfg(test)]
    pub(super) const fn serial(&self) -> u64 {
        self.serial
    }
}

pub(super) enum WorkerEvent {
    ControlTakeoverResult {
        evidence: crate::workbench_state::control_takeover::TakeoverEvidence,
    },
    /// `request_unknown` is set only when the close's own submission was closed as unknown on a
    /// live carrier; only then does its retained Unknown evidence settle without a Server answer.
    WorkspaceCloseResult {
        evidence: crate::workbench_state::workspace_close::WorkspaceCloseEvidence,
        outcome: Box<WorkbenchSnapshotOutcome>,
        request_unknown: bool,
    },
    /// What one settlement read of the close with refresh `generation` observed. The read has no
    /// effect, so the UI drops a stale one.
    WorkspaceCloseObserved {
        generation: u64,
        observation: crate::workbench_state::workspace_close::WorkspaceCloseObservation,
    },
    WorktreePrepared {
        preparation: Box<crate::workbench_state::worktree_launch::Preparation>,
        source: Option<orchbee_workbench_protocol::WorktreeSource>,
        outcome: Box<WorkbenchSnapshotOutcome>,
    },
    QuickWorkspacePrepared {
        preparation: Box<crate::workbench_state::workspace_setup::quick::QuickPreparation>,
        cwd: Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
        /// The home of the new Workspace's machine where that is another machine than this
        /// computer and the Server named it.
        home: Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
        outcome: Box<WorkbenchSnapshotOutcome>,
    },
    WorkspaceSetupResult {
        operation: Box<SetupOperation>,
        outcome: SetupResult,
    },
    RenameResult {
        operation: RenameOperation,
        outcome: RenameResult,
    },
    CloseReconciliationSnapshot {
        marker: CloseReconciliationMarker,
        outcome: WorkbenchSnapshotOutcome,
    },
    MembershipGone {
        cleanup: MembershipCleanup,
        proof: std::sync::Arc<crate::workbench_state::DefinitiveClosedAttachment>,
    },
    SwitchForwardExpired {
        permit: SwitchExpiryPermit,
    },
    SwitchSnapshotResult {
        marker: PaneKey,
        outcome: WorkbenchSnapshotOutcome,
    },
    MembershipCleanupSkipped {
        cleanup: MembershipCleanup,
    },
    MembershipDetached {
        cleanup: MembershipCleanup,
        detached: AttachmentKey,
    },
    CloseResult {
        operation: CloseOperation,
        outcome: CloseResult,
    },
    PanelResult {
        operation: crate::workbench_state::PanelOperation,
        outcome: crate::workbench_state::PanelResult,
    },
    Bootstrap {
        cache: ClientContextTabs,
        selection: Option<crate::workbench_projection::ClientMemberTarget>,
    },
    SetupConfigured {
        key: PaneRef,
        mode: ControllerMode,
        applied_geometry: Option<Geometry>,
    },
    ControllerObserved {
        key: PaneRef,
        mode: ControllerMode,
        geometry: Option<Geometry>,
    },
    SwitchEntryExpired {
        key: PaneRef,
        target_index: usize,
        target_provenance: CreateTerminalProvenance,
    },
    SetupWithoutAttachment {
        key: PaneRef,
        target_index: usize,
        target_provenance: CreateTerminalProvenance,
        /// The Server had no room for the viewer, past a short wait.
        no_room: bool,
    },
    CreatePrecommit {
        operation: CreateOperationKey,
        outcome: CreatePrecommitOutcome,
        applied_geometry: Option<Geometry>,
    },
    CreateCommittedKnown {
        operation: CreateOperationKey,
        commit: WorkbenchTabCreateCommit,
    },
    CreateSnapshotResult {
        operation: CreateOperationKey,
        outcome: WorkbenchSnapshotOutcome,
    },
    RefreshSnapshotResult {
        generation: u64,
        outcome: WorkbenchSnapshotOutcome,
    },
    Attached {
        key: PaneRef,
        projection: TerminalProjection,
    },
    FeedbackAccepted {
        key: PaneRef,
        frame: FrameIdentity,
    },
    ReadyCandidate {
        key: PaneRef,
        mode: ControllerMode,
        last_accepted_geometry: Option<Geometry>,
        frame: FrameIdentity,
    },
    CleanupSettled {
        key: PaneRef,
        target_index: usize,
        target_provenance: CreateTerminalProvenance,
    },
    /// One pane incarnation was canonically disposed on the worker side — the
    /// proof that retires a departing `PaneRecord`.
    PaneDetached {
        key: PaneRef,
    },
    /// A pane-local failure: the viewer or its control path is gone for this
    /// incarnation. The state layer decides retryable vs definite handling.
    PaneFailed {
        key: PaneRef,
        fault: crate::workbench_state::PaneFault,
    },
    PollResult {
        poll_key: PollKey,
        record: Option<Vec<u8>>,
    },
    /// One `QueuedCommand::Viewport` step resolved — the viewport core's
    /// connection-task-to-UI channel. Fire-and-forget like `PaneDetached`: the UI's
    /// incarnation check drops stale outcomes.
    ViewportOutcome {
        key: PaneRef,
        outcome: ViewportOutcome,
    },
    SelectionOutcome {
        key: PaneRef,
        command: super::terminal_selection::Command,
        outcome: orchbee_client_server_protocol::TerminalViewerOutcome,
    },
    TerminalClearOutcome {
        key: PaneRef,
        outcome: orchbee_client_server_protocol::TerminalControlOutcome,
    },
    /// A pasted image reached the machine of `key`'s terminal and its path was pasted there, or
    /// `failure` says why nothing was.
    ImagePasteSettled {
        key: PaneRef,
        failure: Option<super::image_transfer::ImagePasteFailure>,
    },
    /// One controller action did not take effect, or may not have; the pane's control follows its
    /// own fact, and only this action is lost.
    ControlActionFailed {
        key: PaneRef,
        action: ControlAction,
        failure: ControlActionFailure,
    },
}

/// A controller action the person caused, named for its failure notice.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum ControlAction {
    Input,
    Paste,
    Resize,
}

/// What became of a controller action that was not accepted.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum ControlActionFailure {
    /// The Server or Host answered that the action was not carried out.
    NotDone,
    /// The action may or may not have reached the terminal.
    Unknown,
}

/// The outcome of one `QueuedCommand::Viewport` step as the executor
/// observed it. The core — not the worker — decides what each outcome
/// means; the worker only guarantees the pane's incarnation was still
/// admitted when the action ran.
#[derive(Debug)]
pub(super) enum ViewportOutcome {
    /// The Enter demand legs settled. `applied:false` means the pane is
    /// back at the live demand pair: the first leg refused, or the second
    /// leg failed and its reset leg succeeded.
    Enter { applied: bool },
    /// The worker validated the response envelope and decoded its OBRW
    /// payload. The UI never interprets transport bytes as bare row data.
    Window {
        request_sequence: std::num::NonZeroU64,
        window: Box<crate::terminal_viewport::ViewportWindow>,
    },
    /// The read was refused: a typed `rows-rejected` reason, or the opaque
    /// host rejection that also covers pending-pin blockage.
    ReadRejected {
        request_sequence: std::num::NonZeroU64,
        rejection: ViewportReadRejection,
    },
    /// The `RowsApplied` acknowledgement outcome.
    Ack {
        request_sequence: std::num::NonZeroU64,
        accepted: bool,
    },
    /// The recovery demand pair was applied.
    Recovered,
}

pub(super) enum CreatePrecommitOutcome {
    Returned(WorkbenchTabCreatePrecommit),
    NotSubmitted,
    /// The Server ran the create and cannot say how it ended, while the connection keeps serving.
    /// The Client returns to where it stood and reads the Session's Tabs again.
    OutcomeUnknown,
}

impl WorkerEvent {
    fn is_notice(&self) -> bool {
        matches!(
            self,
            Self::PaneDetached { .. }
                | Self::PaneFailed { .. }
                | Self::ViewportOutcome { .. }
                | Self::SelectionOutcome { .. }
                | Self::TerminalClearOutcome { .. }
                | Self::ImagePasteSettled { .. }
                | Self::ControlActionFailed { .. }
                | Self::ControllerObserved { .. }
                | Self::WorkspaceCloseObserved { .. }
        )
    }

    fn wait_key(&self, serial: u64) -> Option<UiWaitKey> {
        let (correlation, reply_kind) = match self {
            Self::CloseReconciliationSnapshot { marker, .. } => (
                UiCorrelation::CloseReconciliation(
                    marker.origin().key().clone(),
                    marker.snapshot_request_id().clone(),
                ),
                UiReplyKind::CloseReconciliation,
            ),
            Self::MembershipGone { cleanup, .. } => {
                let marker = cleanup.close_marker()?;
                (
                    UiCorrelation::CloseReconciliation(
                        marker.origin().key().clone(),
                        marker.snapshot_request_id().clone(),
                    ),
                    UiReplyKind::CloseReconciliation,
                )
            }
            Self::SwitchForwardExpired { permit } => (
                UiCorrelation::Switch(permit.target().selected().key().clone()),
                UiReplyKind::SwitchExpired,
            ),
            Self::SwitchSnapshotResult { marker, .. } => {
                (UiCorrelation::Switch(marker.clone()), UiReplyKind::Switch)
            }
            Self::MembershipCleanupSkipped { cleanup } => (
                UiCorrelation::Membership(cleanup.result().clone(), cleanup.old().clone()),
                UiReplyKind::Switch,
            ),
            Self::MembershipDetached { cleanup, detached } => (
                cleanup.close_marker().map_or_else(
                    || UiCorrelation::Membership(cleanup.result().clone(), detached.clone()),
                    |marker| {
                        UiCorrelation::CloseReconciliation(
                            marker.origin().key().clone(),
                            marker.snapshot_request_id().clone(),
                        )
                    },
                ),
                match cleanup.result() {
                    MembershipResultKey::Close(_) => UiReplyKind::CloseReconciliation,
                    MembershipResultKey::Refresh(_)
                    | MembershipResultKey::Create(_)
                    | MembershipResultKey::Panel(_) => UiReplyKind::Membership,
                    MembershipResultKey::Switch(_) => UiReplyKind::Switch,
                    MembershipResultKey::Rename(_) => UiReplyKind::Rename,
                },
            ),
            Self::CloseResult { operation, .. } => (
                UiCorrelation::Close(operation.key().clone()),
                UiReplyKind::Close,
            ),
            Self::PanelResult { operation, .. } => (
                UiCorrelation::Panel(operation.request_id().clone()),
                UiReplyKind::Panel,
            ),
            Self::WorktreePrepared { preparation, .. } => (
                UiCorrelation::Refresh(preparation.generation),
                UiReplyKind::Refresh,
            ),
            Self::QuickWorkspacePrepared { preparation, .. } => (
                UiCorrelation::Refresh(preparation.generation),
                UiReplyKind::Refresh,
            ),
            Self::WorkspaceCloseResult { evidence, .. } => (
                UiCorrelation::Refresh(evidence.operation.generation),
                UiReplyKind::Refresh,
            ),
            Self::ControlTakeoverResult { evidence } => (
                UiCorrelation::Refresh(evidence.operation.generation),
                UiReplyKind::Refresh,
            ),
            Self::WorkspaceSetupResult { operation, .. } => (
                UiCorrelation::Refresh(operation.generation),
                UiReplyKind::Refresh,
            ),
            Self::RenameResult { operation, .. } => (
                UiCorrelation::Rename(operation.request_id().clone()),
                UiReplyKind::Rename,
            ),
            Self::Bootstrap { .. } => (UiCorrelation::Bootstrap, UiReplyKind::BootstrapApplied),
            Self::SetupConfigured { key, .. } => (
                UiCorrelation::Attachment(key.clone()),
                UiReplyKind::SetupConfigurationSettled,
            ),
            Self::SwitchEntryExpired { key, .. } => (
                UiCorrelation::Attachment(key.clone()),
                UiReplyKind::SwitchEntryExpiredApplied,
            ),
            Self::SetupWithoutAttachment { key, .. } => (
                UiCorrelation::Attachment(key.clone()),
                UiReplyKind::SetupWithoutAttachmentApplied,
            ),
            Self::CreatePrecommit { operation, .. } => (
                UiCorrelation::Create(operation.clone()),
                UiReplyKind::PrecommitRestored,
            ),
            Self::CreateCommittedKnown { operation, .. } => (
                UiCorrelation::Create(operation.clone()),
                UiReplyKind::CommitRetained,
            ),
            Self::CreateSnapshotResult { operation, .. } => (
                UiCorrelation::Create(operation.clone()),
                UiReplyKind::CreateProjection,
            ),
            Self::RefreshSnapshotResult { generation, .. } => {
                (UiCorrelation::Refresh(*generation), UiReplyKind::Refresh)
            }
            Self::Attached { key, .. } => (
                UiCorrelation::Attachment(key.clone()),
                UiReplyKind::AttachedSettled,
            ),
            Self::FeedbackAccepted { key, .. } => (
                UiCorrelation::Attachment(key.clone()),
                UiReplyKind::FeedbackSettled,
            ),
            Self::ReadyCandidate { key, .. } => {
                (UiCorrelation::Attachment(key.clone()), UiReplyKind::Ready)
            }
            Self::CleanupSettled { key, .. } => (
                UiCorrelation::Attachment(key.clone()),
                UiReplyKind::CleanupApplied,
            ),
            Self::PaneDetached { .. }
            | Self::ControllerObserved { .. }
            | Self::PaneFailed { .. }
            | Self::PollResult { .. }
            | Self::ViewportOutcome { .. }
            | Self::SelectionOutcome { .. } => {
                return None;
            }
            Self::TerminalClearOutcome { .. }
            | Self::ImagePasteSettled { .. }
            | Self::ControlActionFailed { .. }
            | Self::WorkspaceCloseObserved { .. } => return None,
        };
        Some(UiWaitKey {
            serial,
            correlation,
            reply_kind,
        })
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum UiReply {
    Rename(RenameSettlement),
    CloseReconciliation(Box<CloseReconciliationSettlement>),
    SwitchExpired(RefreshSettlement),
    Switch(RefreshSettlement),
    Membership(RefreshSettlement),
    Close(CloseFlightKey),
    Panel(PanelSettlement),
    BootstrapApplied(Option<BootstrapTarget>),
    SetupConfigurationSettled(SetupEventDisposition),
    SwitchEntryExpiredApplied(CleanupContinuation),
    SetupWithoutAttachmentApplied(CleanupContinuation),
    PrecommitRestored,
    CommitRetained,
    CreateProjection(CreateProjectionDecision),
    Refresh(RefreshSettlement),
    AttachedSettled(SetupEventDisposition),
    FeedbackSettled(SetupEventDisposition),
    Ready(ReadyDecision),
    CleanupApplied(CleanupContinuation),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct RefreshSettlement {
    decision: RefreshDecision,
    desired: Option<PaneKey>,
}

impl RefreshSettlement {
    pub(super) fn new(decision: RefreshDecision, desired: impl Into<Option<PaneKey>>) -> Self {
        Self {
            decision,
            desired: desired.into(),
        }
    }

    pub(super) const fn decision(&self) -> &RefreshDecision {
        &self.decision
    }

    pub(super) const fn desired(&self) -> Option<&PaneKey> {
        self.desired.as_ref()
    }
}

impl UiReply {
    const fn kind(&self) -> UiReplyKind {
        match self {
            Self::CloseReconciliation(_) => UiReplyKind::CloseReconciliation,
            Self::SwitchExpired(_) => UiReplyKind::SwitchExpired,
            Self::Switch(_) => UiReplyKind::Switch,
            Self::Membership(_) => UiReplyKind::Membership,
            Self::Close(_) => UiReplyKind::Close,
            Self::Panel(_) => UiReplyKind::Panel,
            Self::Rename(_) => UiReplyKind::Rename,
            Self::BootstrapApplied(_) => UiReplyKind::BootstrapApplied,
            Self::SetupConfigurationSettled(_) => UiReplyKind::SetupConfigurationSettled,
            Self::SwitchEntryExpiredApplied(_) => UiReplyKind::SwitchEntryExpiredApplied,
            Self::SetupWithoutAttachmentApplied(_) => UiReplyKind::SetupWithoutAttachmentApplied,
            Self::PrecommitRestored => UiReplyKind::PrecommitRestored,
            Self::CommitRetained => UiReplyKind::CommitRetained,
            Self::CreateProjection(_) => UiReplyKind::CreateProjection,
            Self::Refresh(_) => UiReplyKind::Refresh,
            Self::AttachedSettled(_) => UiReplyKind::AttachedSettled,
            Self::FeedbackSettled(_) => UiReplyKind::FeedbackSettled,
            Self::Ready(_) => UiReplyKind::Ready,
            Self::CleanupApplied(_) => UiReplyKind::CleanupApplied,
        }
    }
}

pub(super) struct TakenEvent {
    wait_key: Option<UiWaitKey>,
    event: WorkerEvent,
}

impl TakenEvent {
    #[cfg(test)]
    pub(super) const fn wait_key(&self) -> Option<&UiWaitKey> {
        self.wait_key.as_ref()
    }

    #[cfg(test)]
    pub(super) const fn event(&self) -> &WorkerEvent {
        &self.event
    }

    #[cfg(test)]
    pub(super) fn into_event(self) -> WorkerEvent {
        self.event
    }

    pub(super) fn into_parts(self) -> (Option<UiWaitKey>, WorkerEvent) {
        (self.wait_key, self.event)
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum UiReplyAdmission {
    Current,
    Stale,
}

enum EventCell {
    Empty,
    Event(Box<WorkerEvent>),
    AwaitingUi(UiWaitKey),
    Reply(UiWaitKey, Box<UiReply>),
    ForwardExpired(UiWaitKey),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum CausalSettlement {
    NoFeedback,
    Feedback(TerminalViewerAction),
}

enum CausalCell {
    Empty,
    Awaiting(PollKey),
    Settled(PollKey, CausalSettlement),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum MutationResult {
    Applied,
    Stale,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) struct MailboxClosed {
    failure: CarrierFailure,
}

impl MailboxClosed {
    pub(super) const fn failure(self) -> CarrierFailure {
        self.failure
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum EventError {
    Closed(MailboxClosed),
    ForwardExpired,
}

impl From<MailboxClosed> for EventError {
    fn from(closed: MailboxClosed) -> Self {
        Self::Closed(closed)
    }
}

impl EventError {
    pub(super) const fn closed_failure(self) -> Option<CarrierFailure> {
        match self {
            Self::Closed(closed) => Some(closed.failure()),
            Self::ForwardExpired => None,
        }
    }
}

#[derive(Debug, Eq, PartialEq)]
pub(super) enum AdmissionError<BuildError> {
    Closed(MailboxClosed),
    BootstrapPending,
    /// An obligation of the same kind is already queued or executing. Refusal is a local
    /// no-op: it does not retire the session and a later fair admission may succeed.
    Busy,
    Full,
    StaleAttachment,
    AttachmentGenerationExhausted,
    RefreshGenerationExhausted,
    Build(BuildError),
}

#[derive(Debug, Eq, PartialEq)]
pub(super) enum MutationAdmissionError<BuildError> {
    Closed(MailboxClosed),
    Deadline,
    Busy,
    Full,
    IdentityExhausted,
    InvalidTarget,
    Build(BuildError),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct ActiveLease {
    serial: u64,
    /// Derived from the received `QueuedCommand`: exactly one ordinary Poll may be queued
    /// or active per Client, so the canonical lease must remember whether it owns one.
    ordinary_poll: bool,
    /// Whether the lease carries a chunk of a pasted image, which the UI waits on.
    paste_image: bool,
    /// The leased command's kind, which a failure closing the mailbox meanwhile interrupted.
    command: &'static str,
}

impl ActiveLease {
    fn of(serial: u64, command: &QueuedCommand) -> Self {
        Self {
            serial,
            ordinary_poll: matches!(command, QueuedCommand::Poll(_)),
            paste_image: matches!(command, QueuedCommand::PasteImage(_)),
            command: command.kind(),
        }
    }
}

/// Where the first failure closed the mailbox: the source location of the check or Client step
/// that hit it, and the kind of the command the worker held then, if any.
#[derive(Clone, Copy, Debug)]
pub struct ClosedSite {
    pub location: &'static Location<'static>,
    pub command: Option<&'static str>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct RefreshFlight {
    generation: u64,
    stage: PendingRefreshStage,
}

enum StructuralMutationFlight {
    Panel(Box<PanelFlight>),
    Rename(Box<RenameFlight>),
    Setup(Box<SetupFlight>),
}

struct MailboxState {
    switch_anchor_invalidation: Option<SwitchAnchorInvalidation>,
    switch_handoff: Option<SwitchHandoffRecord>,
    queue: VecDeque<QueuedRecord>,
    active_lease: Option<ActiveLease>,
    next_command_serial: u64,
    desired: MailboxMembership,
    attachment_generation: u64,
    latest_geometry: Geometry,
    /// The Client's complete effective defaults and known query palette.
    host_colors: Option<crate::client_view::TerminalQueryColors>,
    refresh_generation: u64,
    identity_cursor: u128,
    next_ui_wait_serial: u64,
    event: EventCell,
    event_deadline: EventDeadline,
    event_anchor_serial: Option<u64>,
    event_wait_key: Option<UiWaitKey>,
    causal: CausalCell,
    refresh_flight: Option<RefreshFlight>,
    structural_mutation_pending: Option<StructuralMutationFlight>,
    workspace_close_flight: Option<WorkspaceCloseFlight>,
    takeover_flight: Option<TakeoverFlight>,
    close_flight: Option<CloseFlight>,
    close_reconciliation: Option<CloseReconciliationFlight>,
    close_acknowledgement: Option<CloseLeaseAcknowledgement>,
    close_queued_key: Option<CloseFlightKey>,
    close_deposited_result: Option<crate::workbench_state::PendingCloseResult>,
    /// Coalescing ingress latch: the Worker executor sets it once a committed peer
    /// publication has been folded into the baseline, before any stale/wait branch can
    /// drop the hint. The native UI captures it into canonical refresh debt; it is never
    /// cleared by event, causal, or selection bookkeeping.
    publication_hint_pending: bool,
    closed: Option<CarrierFailure>,
    closed_site: Option<ClosedSite>,
    /// The change epoch and the waits suspended on it.
    changes: Changes,
}

pub(super) struct UiReplyTransaction<'a> {
    state: &'a mut MailboxState,
    observed_at: Instant,
}

impl UiReplyTransaction<'_> {
    pub(super) const fn observed_at(&self) -> Instant {
        self.observed_at
    }

    pub(super) const fn latest_geometry(&self) -> Geometry {
        self.state.latest_geometry
    }

    pub(super) fn enqueue_catch_up_resize(
        &mut self,
        key: PaneRef,
        geometry: Geometry,
    ) -> Result<(), CarrierFailure> {
        if self.state.desired.key() != Some(key.pane())
            || !self.state.queue.is_empty()
            || self.state.queue.len() == COMMAND_CAPACITY
        {
            return Err(CarrierFailure::Protocol);
        }
        let serial = self
            .state
            .next_command_serial
            .checked_add(1)
            .ok_or(CarrierFailure::IdentityExhausted)?;
        self.state.next_command_serial = serial;
        self.state.queue.push_back(QueuedRecord {
            serial,
            command: QueuedCommand::Resize(Tagged::new(key, geometry)),
            retry_at: None,
        });
        Ok(())
    }
}

/// More distinct viewers than one Session attaches. Hints only advise, so the fallback poll
/// recovers any this bound drops.
const MAXIMUM_READY_VIEWERS: usize = 64;

/// Viewers the Server reported holding something to Poll, for the UI's next scheduling pass.
#[derive(Default)]
struct ViewerHints {
    seen: bool,
    ready: Vec<u128>,
}

/// Wakes the UI loop that owns a mailbox, from whichever thread published its work. The host
/// signals its own loop; repeated wakes may coalesce.
pub trait UiWake: Send + Sync {
    fn wake(&self);
}

pub struct CommandMailbox {
    state: Mutex<MailboxState>,
    ui_wakeup: Mutex<Option<Box<dyn UiWake>>>,
    viewer_hints: Mutex<ViewerHints>,
    #[cfg(any(test, feature = "test-support"))]
    waiting_threads: AtomicUsize,
    #[cfg(test)]
    ui_reply_resume_checkpoint: AtomicUsize,
    #[cfg(test)]
    causal_take_resume_checkpoint: AtomicUsize,
    #[cfg(test)]
    switch_snapshot_wait_checkpoint: AtomicUsize,
    // One-shot test gates covering the two native forward-expiry boundaries; each boundary
    // test forces one of the two legal same-tick orders and asserts that order's outcome:
    //   UI-first: `ui_reply_await_sample_checkpoint` parks the worker inside
    //     `await_ui_reply_before` after it re-samples but before it evaluates, so the UI
    //     deposit marks the cell `ForwardExpired` while the worker is parked; releasing the
    //     guard lets the worker consume the mark and retire.
    //   worker-first: `ui_reply_deposit_sample_checkpoint` parks the UI inside
    //     `deposit_ui_reply_before` at its clock sample (mailbox mutex released) until the
    //     guard is dropped, the worker closes the mailbox, or a wall bound elapses; the
    //     F1 owning test additionally parks the worker at `ui_reply_await_sample_checkpoint`
    //     until that deposit checkpoint is reached, so the worker's expiry runs first and
    //     the resumed same-tick deposit then observes `Closed` or `Stale` rather than
    //     `ForwardExpired`.
    #[cfg(any(test, feature = "test-support"))]
    ui_reply_await_sample_checkpoint: AtomicUsize,
    #[cfg(any(test, feature = "test-support"))]
    ui_reply_deposit_sample_checkpoint: AtomicUsize,
}

#[cfg(any(test, feature = "test-support"))]
pub(super) struct WorkerResumeCheckpoint<'a> {
    checkpoint: &'a AtomicUsize,
}

#[cfg(any(test, feature = "test-support"))]
impl WorkerResumeCheckpoint<'_> {
    pub(super) fn await_reached_before(&self, wall_deadline: Instant) -> bool {
        while Instant::now() < wall_deadline {
            if self.checkpoint.load(Ordering::SeqCst) == 2 {
                return true;
            }
            std::thread::yield_now();
        }
        self.checkpoint.load(Ordering::SeqCst) == 2
    }
}

#[cfg(any(test, feature = "test-support"))]
impl Drop for WorkerResumeCheckpoint<'_> {
    fn drop(&mut self) {
        self.checkpoint.store(0, Ordering::SeqCst);
    }
}

impl CommandMailbox {
    pub(super) fn set_ui_wakeup(&self, wakeup: Option<Box<dyn UiWake>>) {
        *self
            .ui_wakeup
            .lock()
            .unwrap_or_else(|error| error.into_inner()) = wakeup;
        // Work may have been published before the UI bound its waiter.
        self.wake_ui();
    }

    /// Called on the connection actor. A viewer appears once, and a hint for a viewer the UI no
    /// longer owns is discarded with the next take.
    pub fn note_viewer_ready(&self, viewer: u128) {
        {
            let mut hints = self
                .viewer_hints
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            hints.seen = true;
            if hints.ready.len() < MAXIMUM_READY_VIEWERS && !hints.ready.contains(&viewer) {
                hints.ready.push(viewer);
            }
        }
        self.wake_ui();
    }

    pub(super) fn take_ready_viewers(&self) -> Vec<u128> {
        std::mem::take(
            &mut self
                .viewer_hints
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .ready,
        )
    }

    /// Only an observed hint proves this connection's Server sends them.
    pub(super) fn viewer_hints_seen(&self) -> bool {
        self.viewer_hints
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .seen
    }

    pub(super) fn wake_ui(&self) {
        if let Some(wakeup) = &*self
            .ui_wakeup
            .lock()
            .unwrap_or_else(|error| error.into_inner())
        {
            wakeup.wake();
        }
    }

    pub fn new(identity_seed: u128, initial_geometry: Geometry) -> Self {
        Self {
            state: Mutex::new(MailboxState {
                switch_anchor_invalidation: None,
                switch_handoff: None,
                queue: VecDeque::with_capacity(COMMAND_CAPACITY),
                active_lease: None,
                next_command_serial: 0,
                desired: MailboxMembership::AwaitingBootstrap,
                attachment_generation: 0,
                latest_geometry: initial_geometry,
                host_colors: None,
                refresh_generation: 0,
                identity_cursor: identity_seed,
                next_ui_wait_serial: 0,
                event: EventCell::Empty,
                event_deadline: EventDeadline::Unbounded,
                event_anchor_serial: None,
                event_wait_key: None,
                causal: CausalCell::Empty,
                refresh_flight: None,
                structural_mutation_pending: None,
                workspace_close_flight: None,
                takeover_flight: None,
                close_flight: None,
                close_reconciliation: None,
                close_acknowledgement: None,
                close_queued_key: None,
                close_deposited_result: None,
                publication_hint_pending: false,
                closed: None,
                closed_site: None,
                changes: Changes::default(),
            }),
            ui_wakeup: Mutex::new(None),
            viewer_hints: Mutex::default(),
            #[cfg(any(test, feature = "test-support"))]
            waiting_threads: AtomicUsize::new(0),
            #[cfg(test)]
            ui_reply_resume_checkpoint: AtomicUsize::new(0),
            #[cfg(test)]
            causal_take_resume_checkpoint: AtomicUsize::new(0),
            #[cfg(test)]
            switch_snapshot_wait_checkpoint: AtomicUsize::new(0),
            #[cfg(any(test, feature = "test-support"))]
            ui_reply_await_sample_checkpoint: AtomicUsize::new(0),
            #[cfg(any(test, feature = "test-support"))]
            ui_reply_deposit_sample_checkpoint: AtomicUsize::new(0),
        }
    }

    pub(super) fn observe_geometry(&self, geometry: Geometry) -> Result<(), MailboxClosed> {
        let mut state = self.lock();
        Self::ensure_open(&state)?;
        state.latest_geometry = geometry;
        Ok(())
    }

    pub(super) fn observe_host_colors(
        &self,
        colors: Option<crate::client_view::TerminalQueryColors>,
    ) -> Result<(), MailboxClosed> {
        let mut state = self.lock();
        Self::ensure_open(&state)?;
        state.host_colors = colors;
        Ok(())
    }

    pub(super) fn host_colors(
        &self,
    ) -> Result<Option<crate::client_view::TerminalQueryColors>, MailboxClosed> {
        let state = self.lock();
        Self::ensure_open(&state)?;
        Ok(state.host_colors)
    }

    pub(super) fn latest_geometry(&self) -> Result<Geometry, MailboxClosed> {
        let state = self.lock();
        Self::ensure_open(&state)?;
        Ok(state.latest_geometry)
    }

    /// Enqueues one command and returns the identity of its queue record.
    /// Consecutive `Input` calls can append to the same bounded record and
    /// therefore return the same serial; the serial is not a per-call receipt.
    pub(super) fn try_enqueue(
        &self,
        command: QueuedCommand,
    ) -> Result<u64, AdmissionError<std::convert::Infallible>> {
        match command {
            QueuedCommand::Input(input) => self.try_enqueue_input(input),
            // A paste shares the Input close scope: only a close of the pane's own Tab refuses it.
            QueuedCommand::Paste(paste) => {
                let pane = paste.key().clone();
                self.try_enqueue_scoped(Some(&pane), || Ok(QueuedCommand::Paste(paste)))
            }
            QueuedCommand::PasteImage(image) => {
                let pane = image.key().clone();
                self.try_enqueue_scoped(Some(&pane), || Ok(QueuedCommand::PasteImage(image)))
            }
            // Typing into a scrolled-back pane first admits `Recover`, so viewport steps share
            // the Input close scope: only a close of the pane's own Tab refuses them.
            QueuedCommand::Viewport(step) => {
                let pane = step.key().clone();
                self.try_enqueue_scoped(Some(&pane), || Ok(QueuedCommand::Viewport(step)))
            }
            command => self.try_enqueue_with(|| Ok(command)),
        }
    }

    /// Consecutive bytes for one exact pane share the already-queued input
    /// record. Windows console records can arrive faster than the serialized
    /// Host round trip consumes them; retaining one bounded tail prevents
    /// transport latency from turning the eight-record mailbox into dropped
    /// keystrokes. The active lease and every non-input record remain hard
    /// ordering boundaries. A close of another Tab queues ahead of the input
    /// instead of refusing it; only a close of the pane's own Tab refuses.
    fn try_enqueue_input(
        &self,
        input: Tagged<ControlInput>,
    ) -> Result<u64, AdmissionError<std::convert::Infallible>> {
        let mut state = self.lock();
        Self::ensure_open_for_admission(&state)?;
        Self::ensure_bootstrapped_for_admission(&state)?;
        if state.close_targets(input.key()) {
            return Err(AdmissionError::Full);
        }
        if state.desired.key() != Some(input.key().pane()) {
            return Err(AdmissionError::StaleAttachment);
        }
        let merged = state.queue.back().and_then(|record| {
            let QueuedCommand::Input(queued) = &record.command else {
                return None;
            };
            let length = queued
                .value()
                .as_bytes()
                .len()
                .checked_add(input.value().as_bytes().len())?;
            (record.retry_at.is_none()
                && queued.key() == input.key()
                && length <= MAXIMUM_CONTROL_INPUT_BYTES)
                .then(|| {
                    let mut bytes = Vec::with_capacity(length);
                    bytes.extend_from_slice(queued.value().as_bytes());
                    bytes.extend_from_slice(input.value().as_bytes());
                    (record.serial, bytes)
                })
        });
        if let Some((serial, bytes)) = merged {
            let combined = ControlInput::new(bytes)
                .map_err(|_error| self.close_admission(&mut state, CarrierFailure::Protocol))?;
            let Some(QueuedRecord {
                command: QueuedCommand::Input(queued),
                ..
            }) = state.queue.back_mut()
            else {
                return Err(self.close_admission(&mut state, CarrierFailure::Protocol));
            };
            queued.value = combined;
            state.changes.note();
            return Ok(serial);
        }
        if state.queue.len() == COMMAND_CAPACITY {
            return Err(AdmissionError::Full);
        }
        let serial = match state.next_command_serial.checked_add(1) {
            Some(serial) => serial,
            None => {
                return Err(self.close_admission(&mut state, CarrierFailure::IdentityExhausted));
            }
        };
        state.next_command_serial = serial;
        state.queue.push_back(QueuedRecord {
            serial,
            command: QueuedCommand::Input(input),
            retry_at: None,
        });
        state.changes.note();
        Ok(serial)
    }

    pub(super) fn try_enqueue_with<BuildError>(
        &self,
        build: impl FnOnce() -> Result<QueuedCommand, BuildError>,
    ) -> Result<u64, AdmissionError<BuildError>> {
        self.try_enqueue_scoped(None, build)
    }

    /// `close_scope` names the pane a record serves when it may queue behind a
    /// close of another Tab; without one, any outstanding close step refuses
    /// the record before `build` runs.
    fn try_enqueue_scoped<BuildError>(
        &self,
        close_scope: Option<&PaneRef>,
        build: impl FnOnce() -> Result<QueuedCommand, BuildError>,
    ) -> Result<u64, AdmissionError<BuildError>> {
        let mut state = self.lock();
        Self::ensure_open_for_admission(&state)?;
        Self::ensure_bootstrapped_for_admission(&state)?;
        let close_refuses =
            close_scope.map_or_else(|| state.close_pending(), |pane| state.close_targets(pane));
        if close_refuses {
            return Err(AdmissionError::Full);
        }
        if state.queue.len() == COMMAND_CAPACITY {
            return Err(AdmissionError::Full);
        }
        let serial = match state.next_command_serial.checked_add(1) {
            Some(serial) => serial,
            None => {
                return Err(self.close_admission(&mut state, CarrierFailure::IdentityExhausted));
            }
        };
        let command = build().map_err(AdmissionError::Build)?;
        let current = match &command {
            // Focus-scoped input is admitted only for the focus pane itself.
            QueuedCommand::Input(tagged) => state.desired.key() == Some(tagged.key().pane()),
            QueuedCommand::Paste(tagged) => state.desired.key() == Some(tagged.key().pane()),
            // An image goes to the pane it was pasted into while that pane stays reconciled, even
            // once focus moved on.
            QueuedCommand::PasteImage(tagged) => state.desired.admits(tagged.key()),
            // Geometry serves each visible controlling pane. The state owner
            // gates zoom and controller mode; the mailbox fences incarnation.
            QueuedCommand::Resize(tagged) => state.desired.admits(tagged.key()),
            // Ordinary polls may serve any pane in the last reconciled set —
            // exact incarnation membership, so background viewers keep polling.
            QueuedCommand::Poll(tagged) => state.desired.admits(tagged.key()),
            // Viewport steps ride the same exact-incarnation admission: a
            // non-Live pane keeps its membership until reconcile disposes
            // it, and recovery must stay admissible even if focus moved.
            QueuedCommand::Viewport(tagged) => state.desired.admits(tagged.key()),
            QueuedCommand::Selection(tagged) => state.desired.admits(tagged.key()),
            QueuedCommand::ClearTerminal(tagged) => state.desired.admits(tagged.key()),
            // A settlement read names a Server close, not a pane.
            QueuedCommand::WorkspaceCloseRead(_) => true,
            QueuedCommand::Switch(_)
            | QueuedCommand::Create(_)
            | QueuedCommand::Refresh(_)
            | QueuedCommand::Panel(_)
            | QueuedCommand::Rename(_)
            | QueuedCommand::WorkspaceSetup(_)
            | QueuedCommand::Close(_)
            | QueuedCommand::ReconcilePanes(_)
            | QueuedCommand::ReconcileCompanions(_)
            | QueuedCommand::ReconcileClose(_) => {
                return Err(self.close_admission(&mut state, CarrierFailure::Protocol));
            }
        };
        if !current {
            return Err(AdmissionError::StaleAttachment);
        }
        if matches!(command, QueuedCommand::Poll(_))
            && Self::ordinary_poll_outstanding_locked(&state)
        {
            return Err(AdmissionError::Busy);
        }
        state.next_command_serial = serial;
        state.queue.push_back(QueuedRecord {
            serial,
            command,
            retry_at: None,
        });
        state.changes.note();
        Ok(serial)
    }

    /// Enqueue the desired-pane-set snapshot the state layer computed. The
    /// admitted pane set is replaced atomically with the command so polling
    /// follows exactly the snapshot the executor will install. A queued
    /// reconcile for the same anchor is replaced in place: an older snapshot
    /// could only over-detach or re-attach incarnations the newer one dropped.
    /// Returns the command serial and any in-flight poll the shrink abandoned.
    pub(super) fn try_enqueue_reconcile(
        &self,
        anchor: AttachmentKey,
        targets: Vec<ReconcileTarget>,
        deadlines: OperationDeadlines,
    ) -> Result<(u64, Option<PaneKey>), AdmissionError<std::convert::Infallible>> {
        let mut state = self.lock();
        Self::ensure_open_for_admission(&state)?;
        Self::ensure_bootstrapped_for_admission(&state)?;
        if state.desired.key().map(PaneKey::anchor) != Some(&anchor) {
            return Err(AdmissionError::StaleAttachment);
        }
        let marker = ReconcileMarker::new(anchor, targets, deadlines);
        if let Some(record) = state.queue.iter_mut().find(|record| {
            matches!(
                &record.command,
                QueuedCommand::ReconcilePanes(queued) if queued.anchor() == marker.anchor()
            )
        }) {
            let serial = record.serial;
            record.command = QueuedCommand::ReconcilePanes(marker);
            let QueuedCommand::ReconcilePanes(queued) = &record.command else {
                return Err(self.close_admission(&mut state, CarrierFailure::Protocol));
            };
            let admitted: Vec<PaneRef> = queued
                .targets()
                .iter()
                .map(|target| target.pane_ref().clone())
                .collect();
            if let MailboxMembership::Live { panes, .. } = &mut state.desired {
                *panes = admitted;
            }
            let discarded = self
                .abandon_stale_poll_locked(&mut state)
                .map_err(|failure| self.close_admission(&mut state, failure))?;
            state.changes.note();
            return Ok((serial, discarded));
        }
        if state.queue.len() == COMMAND_CAPACITY {
            return Err(AdmissionError::Full);
        }
        let serial = match state.next_command_serial.checked_add(1) {
            Some(serial) => serial,
            None => {
                return Err(self.close_admission(&mut state, CarrierFailure::IdentityExhausted));
            }
        };
        state.next_command_serial = serial;
        if let MailboxMembership::Live { panes, .. } = &mut state.desired {
            *panes = marker
                .targets()
                .iter()
                .map(|target| target.pane_ref().clone())
                .collect();
        }
        state.queue.push_back(QueuedRecord {
            serial,
            command: QueuedCommand::ReconcilePanes(marker),
            retry_at: None,
        });
        let discarded = self
            .abandon_stale_poll_locked(&mut state)
            .map_err(|failure| self.close_admission(&mut state, failure))?;
        state.changes.note();
        Ok((serial, discarded))
    }

    /// Re-enqueues the reconcile the executor just ran after a bounded step
    /// yielded on `ServerBusy`: the lease is already being returned, so the
    /// marker re-enters deferred at `retry_at` — queued live work runs first
    /// and the retry keeps the original shared deadline. A reconcile already
    /// queued for the anchor is a newer snapshot and wins; the stale marker
    /// is dropped. Admission fences are untouched — the marker's targets were
    /// admitted with it and a newer admission would already be queued.
    pub(super) fn requeue_reconcile(
        &self,
        marker: ReconcileMarker,
        retry_at: Instant,
    ) -> Result<(), AdmissionError<std::convert::Infallible>> {
        let mut state = self.lock();
        Self::ensure_open_for_admission(&state)?;
        Self::ensure_bootstrapped_for_admission(&state)?;
        if state.desired.key().map(PaneKey::anchor) != Some(marker.anchor()) {
            return Err(AdmissionError::StaleAttachment);
        }
        if state.queue.iter().any(|record| {
            matches!(
                &record.command,
                QueuedCommand::ReconcilePanes(queued) if queued.anchor() == marker.anchor()
            )
        }) {
            return Ok(());
        }
        if state.queue.len() == COMMAND_CAPACITY {
            return Err(AdmissionError::Full);
        }
        let serial = match state.next_command_serial.checked_add(1) {
            Some(serial) => serial,
            None => {
                return Err(self.close_admission(&mut state, CarrierFailure::IdentityExhausted));
            }
        };
        state.next_command_serial = serial;
        state.queue.push_back(QueuedRecord {
            serial,
            command: QueuedCommand::ReconcilePanes(marker),
            retry_at: Some(retry_at),
        });
        state.changes.note();
        Ok(())
    }

    /// Enqueue the companion lane's desired pane set. Its admission is replaced atomically with
    /// the command, and a companion reconcile already queued takes the newer snapshot in place.
    pub(super) fn try_enqueue_companion_reconcile(
        &self,
        anchors: Vec<AttachmentKey>,
        targets: Vec<ReconcileTarget>,
        deadlines: OperationDeadlines,
    ) -> Result<(u64, Option<PaneKey>), AdmissionError<std::convert::Infallible>> {
        let mut state = self.lock();
        Self::ensure_open_for_admission(&state)?;
        Self::ensure_bootstrapped_for_admission(&state)?;
        let admitted = CompanionAdmission {
            anchors: anchors.clone(),
            panes: targets
                .iter()
                .map(|target| target.pane_ref().clone())
                .collect(),
        };
        let marker = CompanionMarker {
            anchors,
            targets,
            deadlines,
            pending: None,
        };
        let queued = state
            .queue
            .iter()
            .position(|record| matches!(&record.command, QueuedCommand::ReconcileCompanions(_)));
        let serial = if let Some(position) = queued {
            let record = &mut state.queue[position];
            record.command = QueuedCommand::ReconcileCompanions(marker);
            record.serial
        } else {
            if state.queue.len() == COMMAND_CAPACITY {
                return Err(AdmissionError::Full);
            }
            let serial = match state.next_command_serial.checked_add(1) {
                Some(serial) => serial,
                None => {
                    return Err(self.close_admission(&mut state, CarrierFailure::IdentityExhausted));
                }
            };
            state.next_command_serial = serial;
            state.queue.push_back(QueuedRecord {
                serial,
                command: QueuedCommand::ReconcileCompanions(marker),
                retry_at: None,
            });
            serial
        };
        if let MailboxMembership::Live { companions, .. } = &mut state.desired {
            *companions = admitted;
        }
        let discarded = self
            .abandon_stale_poll_locked(&mut state)
            .map_err(|failure| self.close_admission(&mut state, failure))?;
        state.changes.note();
        Ok((serial, discarded))
    }

    /// Re-enqueues the companion reconcile the executor just ran, as [`Self::requeue_reconcile`]
    /// does for the focus lane's: a companion reconcile already queued is newer and wins.
    pub(super) fn requeue_companion_reconcile(
        &self,
        marker: CompanionMarker,
        retry_at: Instant,
    ) -> Result<(), AdmissionError<std::convert::Infallible>> {
        let mut state = self.lock();
        Self::ensure_open_for_admission(&state)?;
        Self::ensure_bootstrapped_for_admission(&state)?;
        if state
            .queue
            .iter()
            .any(|record| matches!(&record.command, QueuedCommand::ReconcileCompanions(_)))
        {
            return Ok(());
        }
        if state.queue.len() == COMMAND_CAPACITY {
            return Err(AdmissionError::Full);
        }
        let serial = match state.next_command_serial.checked_add(1) {
            Some(serial) => serial,
            None => {
                return Err(self.close_admission(&mut state, CarrierFailure::IdentityExhausted));
            }
        };
        state.next_command_serial = serial;
        state.queue.push_back(QueuedRecord {
            serial,
            command: QueuedCommand::ReconcileCompanions(marker),
            retry_at: Some(retry_at),
        });
        state.changes.note();
        Ok(())
    }

    /// The generation the mailbox minted last: a companion anchor takes it without advancing it,
    /// so the focus lane's generation order is never disturbed.
    pub(super) fn attachment_generation(&self) -> u64 {
        self.lock().attachment_generation
    }

    /// Installs a focus move between visible Areas that kept every viewer: the focus lane's new
    /// focus pane and admitted incarnations, and the companion lane's admission, together.
    pub(super) fn swap_area_focus(
        &self,
        swap: crate::workbench_state::AreaSwap,
    ) -> Result<(), MailboxClosed> {
        let mut state = self.lock();
        Self::ensure_open(&state)?;
        if state.desired.awaiting_bootstrap()
            || swap.desired.anchor().generation() > state.attachment_generation
        {
            return Err(self.close_locked(&mut state, CarrierFailure::Protocol));
        }
        state.desired = MailboxMembership::Live {
            desired: Some(swap.desired),
            panes: swap.focus_panes,
            companions: CompanionAdmission {
                anchors: swap.companion_anchors,
                panes: swap.companion_panes,
            },
        };
        self.abandon_stale_poll_locked(&mut state)
            .map_err(|failure| self.close_locked(&mut state, failure))?;
        state.changes.note();
        Ok(())
    }

    /// Queues the rest of the image a leased chunk belonged to behind the work queued meanwhile.
    /// It continues a record admitted earlier, so the queue's bound does not refuse it; one image
    /// travels at a time.
    pub(super) fn requeue_paste_image(
        &self,
        image: Tagged<super::image_transfer::ImageTransfer>,
    ) -> Result<(), AdmissionError<std::convert::Infallible>> {
        let mut state = self.lock();
        Self::ensure_open_for_admission(&state)?;
        Self::ensure_bootstrapped_for_admission(&state)?;
        if state.close_targets(image.key()) {
            return Err(AdmissionError::Full);
        }
        if !state.desired.admits(image.key()) {
            return Err(AdmissionError::StaleAttachment);
        }
        let serial = match state.next_command_serial.checked_add(1) {
            Some(serial) => serial,
            None => {
                return Err(self.close_admission(&mut state, CarrierFailure::IdentityExhausted));
            }
        };
        state.next_command_serial = serial;
        state.queue.push_back(QueuedRecord {
            serial,
            command: QueuedCommand::PasteImage(image),
            retry_at: None,
        });
        state.changes.note();
        Ok(())
    }

    /// Whether a pasted image is still on its way: queued, leased, or settled in an event the UI
    /// has not taken yet. The worker publishes a settlement before it returns the lease, so once
    /// this is false with no settlement taken, the image was dropped without one.
    pub(super) fn image_paste_continues(&self) -> Result<bool, MailboxClosed> {
        let state = self.lock();
        Self::ensure_open(&state)?;
        Ok(state
            .queue
            .iter()
            .any(|record| matches!(record.command, QueuedCommand::PasteImage(_)))
            || state.active_lease.is_some_and(|lease| lease.paste_image)
            || matches!(&state.event, EventCell::Event(event)
                if matches!(**event, WorkerEvent::ImagePasteSettled { .. })))
    }

    /// Whether an ordinary Poll is queued or executing. Setup and bootstrap polls never
    /// enter the command queue, so this is the canonical ordinary-Poll occupancy check.
    fn ordinary_poll_outstanding_locked(state: &MailboxState) -> bool {
        state
            .queue
            .iter()
            .any(|record| matches!(record.command, QueuedCommand::Poll(_)))
            || state.active_lease.is_some_and(|lease| lease.ordinary_poll)
    }

    /// Whether the exact ordinary Poll obligation the UI observed still exists in the
    /// canonical queue or active lease. UI bookkeeping (`ordinary_poll_serial`) may only
    /// be cleared when this reports `false`; any other serial, leaf, or Client state is
    /// never consulted.
    pub(super) fn ordinary_poll_continues(&self, serial: u64) -> Result<bool, MailboxClosed> {
        let state = self.lock();
        Self::ensure_open(&state)?;
        Ok(state.queue.iter().any(|record| {
            record.serial == serial && matches!(record.command, QueuedCommand::Poll(_))
        }) || state
            .active_lease
            .is_some_and(|lease| lease.serial == serial && lease.ordinary_poll))
    }

    /// Atomically captures a queued peer-publication hint into canonical session debt.
    /// Returns whether a hint was pending. The latch is only consumed while this Client
    /// still owns a live canonical state to receive it.
    pub(super) fn capture_publication_hint_for<Canonical>(
        &self,
        canonical: &mut Canonical,
        apply: impl FnOnce(&mut Canonical),
    ) -> Result<bool, MailboxClosed> {
        let mut state = self.lock();
        Self::ensure_open(&state)?;
        if !state.publication_hint_pending {
            return Ok(false);
        }
        state.publication_hint_pending = false;
        apply(canonical);
        Ok(true)
    }

    pub(super) fn apply_local_for<Canonical, Output>(
        &self,
        canonical: &mut Canonical,
        apply: impl FnOnce(&mut Canonical) -> Output,
    ) -> Output {
        let _state = self.lock();
        apply(canonical)
    }

    #[cfg(test)]
    pub(super) fn try_enqueue_switch<BuildError>(
        &self,
        build: impl FnOnce(u64) -> Result<SwitchMarker, BuildError>,
    ) -> Result<u64, AdmissionError<BuildError>> {
        self.try_enqueue_switch_for(
            &mut (),
            |_unit, generation| build(generation),
            |_unit, _result, _facts| {},
        )
    }

    pub(super) fn try_enqueue_switch_for<Canonical, BuildError>(
        &self,
        canonical: &mut Canonical,
        build: impl FnOnce(&mut Canonical, u64) -> Result<SwitchMarker, BuildError>,
        finish: impl FnOnce(
            &mut Canonical,
            &Result<u64, AdmissionError<BuildError>>,
            SwitchAdmissionFacts,
        ),
    ) -> Result<u64, AdmissionError<BuildError>> {
        let mut state = self.lock();
        let mut abandoned_causal = None;
        let mut inherited_abandon = None;
        let result = (|| {
            Self::ensure_open_for_admission(&state)?;
            Self::ensure_bootstrapped_for_admission(&state)?;
            if state.structural_mutation_pending.is_some() || state.close_pending() {
                return Err(AdmissionError::Full);
            }
            if state.queue.len() == COMMAND_CAPACITY {
                return Err(AdmissionError::Full);
            }
            let generation = state
                .attachment_generation
                .checked_add(1)
                .ok_or(AdmissionError::AttachmentGenerationExhausted)?;
            let serial = match state.next_command_serial.checked_add(1) {
                Some(serial) => serial,
                None => {
                    return Err(self.close_admission(&mut state, CarrierFailure::IdentityExhausted));
                }
            };
            let marker = build(canonical, generation).map_err(AdmissionError::Build)?;
            if marker.target().selected().key().anchor().generation() != generation {
                return Err(self.close_admission(&mut state, CarrierFailure::Protocol));
            }
            if state
                .switch_anchor_invalidation
                .as_ref()
                .is_some_and(|fact| state.desired.key() != Some(&fact.marker))
            {
                return Err(AdmissionError::Closed(
                    self.close_locked(&mut state, CarrierFailure::Protocol),
                ));
            }
            state.attachment_generation = generation;
            state.next_command_serial = serial;
            state.desired = MailboxMembership::Live {
                desired: Some(marker.target().selected().key().clone()),
                panes: vec![marker.target().pane_ref()],
                companions: state.desired.companions(),
            };
            abandoned_causal = self
                .abandon_stale_poll_locked(&mut state)
                .map_err(|failure| self.close_admission(&mut state, failure))?;
            state.queue.push_back(QueuedRecord {
                serial,
                command: QueuedCommand::Switch(marker),
                retry_at: None,
            });
            inherited_abandon = state
                .switch_anchor_invalidation
                .take()
                .map(|fact| fact.discarded);
            state.changes.note();
            Ok(generation)
        })();
        let facts = SwitchAdmissionFacts::new(
            abandoned_causal,
            inherited_abandon,
            state
                .switch_handoff
                .as_ref()
                .is_some_and(SwitchHandoffRecord::is_cleanup),
        );
        finish(canonical, &result, facts);
        result
    }

    #[cfg(test)]
    pub(super) fn try_enqueue_create<BuildError>(
        &self,
        build: impl FnOnce(u64, WorkbenchRequestId) -> Result<CreateMarker, BuildError>,
    ) -> Result<CreateOperationKey, AdmissionError<BuildError>> {
        self.try_enqueue_create_for(
            &mut (),
            |_unit, generation, request_id| build(generation, request_id),
            |_unit, _result| {},
        )
    }

    pub(super) fn try_enqueue_create_for<Canonical, BuildError>(
        &self,
        canonical: &mut Canonical,
        build: impl FnOnce(&mut Canonical, u64, WorkbenchRequestId) -> Result<CreateMarker, BuildError>,
        finish: impl FnOnce(&mut Canonical, &Result<CreateOperationKey, AdmissionError<BuildError>>),
    ) -> Result<CreateOperationKey, AdmissionError<BuildError>> {
        self.enqueue_create_using(canonical, build, finish)
    }

    fn enqueue_create_using<Canonical, BuildError>(
        &self,
        canonical: &mut Canonical,
        build: impl FnOnce(&mut Canonical, u64, WorkbenchRequestId) -> Result<CreateMarker, BuildError>,
        finish: impl FnOnce(&mut Canonical, &Result<CreateOperationKey, AdmissionError<BuildError>>),
    ) -> Result<CreateOperationKey, AdmissionError<BuildError>> {
        let mut state = self.lock();
        let result = (|| {
            Self::ensure_open_for_admission(&state)?;
            Self::ensure_bootstrapped_for_admission(&state)?;
            if state.structural_mutation_pending.is_some() || state.close_pending() {
                return Err(AdmissionError::Full);
            }
            if state.queue.len() == COMMAND_CAPACITY {
                return Err(AdmissionError::Full);
            }
            let generation = state
                .attachment_generation
                .checked_add(1)
                .ok_or(AdmissionError::AttachmentGenerationExhausted)?;
            let (next_identity, request_id) =
                match workbench_identity_candidate(state.identity_cursor) {
                    Some(candidate) => candidate,
                    None => {
                        let closed =
                            self.close_locked(&mut state, CarrierFailure::IdentityExhausted);
                        return Err(AdmissionError::Closed(closed));
                    }
                };
            let serial = match state.next_command_serial.checked_add(1) {
                Some(serial) => serial,
                None => {
                    return Err(self.close_admission(&mut state, CarrierFailure::IdentityExhausted));
                }
            };
            let marker =
                build(canonical, generation, request_id.clone()).map_err(AdmissionError::Build)?;
            let operation_key = marker.operation().key().clone();
            if operation_key.reserved_generation() != generation
                || operation_key.request_id() != &request_id
            {
                return Err(self.close_admission(&mut state, CarrierFailure::Protocol));
            }
            state.attachment_generation = generation;
            state.identity_cursor = next_identity;
            state.next_command_serial = serial;
            state.queue.push_back(QueuedRecord {
                serial,
                command: QueuedCommand::Create(marker),
                retry_at: None,
            });
            state.changes.note();
            Ok(operation_key)
        })();
        finish(canonical, &result);
        result
    }

    #[cfg(test)]
    pub(super) fn try_enqueue_refresh<BuildError>(
        &self,
        deadline: Instant,
        prepare: impl FnOnce(u64) -> Result<(), BuildError>,
    ) -> Result<u64, AdmissionError<BuildError>> {
        self.try_enqueue_refresh_for(
            &mut (),
            deadline,
            |_unit, generation| prepare(generation),
            |_unit, _result| {},
        )
    }

    pub(super) fn try_enqueue_refresh_for<Canonical, BuildError>(
        &self,
        canonical: &mut Canonical,
        deadline: Instant,
        prepare: impl FnOnce(&mut Canonical, u64) -> Result<(), BuildError>,
        finish: impl FnOnce(&mut Canonical, &Result<u64, AdmissionError<BuildError>>),
    ) -> Result<u64, AdmissionError<BuildError>> {
        self.try_enqueue_refresh_intent_for(
            self.lock(),
            canonical,
            deadline,
            None,
            |canonical, generation| {
                prepare(canonical, generation).map(|()| RefreshPurpose::Snapshot)
            },
            finish,
        )
    }

    pub(super) fn try_enqueue_context_selection_for<Canonical, BuildError>(
        &self,
        canonical: &mut Canonical,
        deadlines: OperationDeadlines,
        clock: &dyn MailboxClock,
        prepare: impl FnOnce(&mut Canonical, u64) -> Result<(), BuildError>,
        finish: impl FnOnce(&mut Canonical, &Result<u64, AdmissionError<BuildError>>),
    ) -> Result<Option<u64>, AdmissionError<BuildError>> {
        self.try_enqueue_context_selection_using(canonical, deadlines, clock, prepare, finish)
    }

    fn try_enqueue_context_selection_using<Canonical, BuildError>(
        &self,
        canonical: &mut Canonical,
        deadlines: OperationDeadlines,
        clock: &dyn MailboxClock,
        prepare: impl FnOnce(&mut Canonical, u64) -> Result<(), BuildError>,
        finish: impl FnOnce(&mut Canonical, &Result<u64, AdmissionError<BuildError>>),
    ) -> Result<Option<u64>, AdmissionError<BuildError>> {
        let Some((state, _)) = self.lock_before(deadlines.forward_cutoff(), clock) else {
            return Ok(None);
        };
        if clock.now() >= deadlines.forward_cutoff() {
            return Ok(None);
        }
        self.try_enqueue_refresh_intent_for(
            state,
            canonical,
            deadlines.total(),
            Some(deadlines),
            |canonical, generation| {
                prepare(canonical, generation).map(|()| RefreshPurpose::Snapshot)
            },
            finish,
        )
        .map(Some)
    }

    fn try_enqueue_refresh_intent_for<Canonical, BuildError>(
        &self,
        mut state: MutexGuard<'_, MailboxState>,
        canonical: &mut Canonical,
        deadline: Instant,
        context_deadlines: Option<OperationDeadlines>,
        prepare: impl FnOnce(&mut Canonical, u64) -> Result<RefreshPurpose, BuildError>,
        finish: impl FnOnce(&mut Canonical, &Result<u64, AdmissionError<BuildError>>),
    ) -> Result<u64, AdmissionError<BuildError>> {
        let result = (|| {
            Self::ensure_open_for_admission(&state)?;
            Self::ensure_bootstrapped_for_admission(&state)?;
            if state.queue.len() == COMMAND_CAPACITY
                || state.refresh_flight.is_some()
                || state.structural_mutation_pending.is_some()
                || state.close_pending()
            {
                return Err(AdmissionError::Full);
            }
            let generation = state
                .refresh_generation
                .checked_add(1)
                .ok_or(AdmissionError::RefreshGenerationExhausted)?;
            let serial = match state.next_command_serial.checked_add(1) {
                Some(serial) => serial,
                None => {
                    return Err(self.close_admission(&mut state, CarrierFailure::IdentityExhausted));
                }
            };
            let purpose = prepare(canonical, generation).map_err(AdmissionError::Build)?;
            state.refresh_generation = generation;
            state.next_command_serial = serial;
            state.refresh_flight = Some(RefreshFlight {
                generation,
                stage: PendingRefreshStage::Queued,
            });
            let mut marker = RefreshMarker::new(generation, deadline);
            marker.context_deadlines = context_deadlines;
            marker.purpose = purpose;
            state.queue.push_back(QueuedRecord {
                serial,
                command: QueuedCommand::Refresh(marker),
                retry_at: None,
            });
            state.changes.note();
            Ok(generation)
        })();
        finish(canonical, &result);
        result
    }

    /// The position of the first queue record whose deferral has expired —
    /// deferred background work never blocks ready live work behind it.
    fn ready_position(state: &MailboxState, now: Instant) -> Option<usize> {
        state
            .queue
            .iter()
            .position(|record| record.retry_at.is_none_or(|retry_at| retry_at <= now))
    }

    /// Leases the next ready record, waiting while none is ready. `clock` reads the time that the
    /// records' deferrals count on.
    pub(super) async fn recv(
        &self,
        clock: impl Fn() -> Instant,
    ) -> Result<CommandLease, MailboxClosed> {
        loop {
            let change = {
                let mut state = self.lock();
                Self::ensure_open(&state)?;
                let mut within = None;
                if !state.desired.awaiting_bootstrap() && state.active_lease.is_none() {
                    let now = clock();
                    if let Some(position) = Self::ready_position(&state, now)
                        && let Some(record) = state.queue.remove(position)
                    {
                        state.active_lease = Some(ActiveLease::of(record.serial, &record.command));
                        return Ok(CommandLease {
                            serial: record.serial,
                            record: record.command,
                        });
                    }
                    // Only deferred background work remains: sleep until the
                    // earliest retry; any admission wakes the wait early.
                    within = state
                        .queue
                        .iter()
                        .filter_map(|record| record.retry_at)
                        .min()
                        .map(|earliest| earliest.saturating_duration_since(now));
                }
                self.change_after(state, within)
            };
            change.await;
        }
    }

    #[cfg(any(test, feature = "test-support"))]
    pub(super) fn try_recv(&self) -> Result<Option<CommandLease>, MailboxClosed> {
        let mut state = self.lock();
        Self::ensure_open(&state)?;
        if state.desired.awaiting_bootstrap() {
            return Ok(None);
        }
        if state.active_lease.is_some() {
            return Ok(None);
        }
        let Some(position) = Self::ready_position(&state, Instant::now()) else {
            return Ok(None);
        };
        let Some(record) = state.queue.remove(position) else {
            return Ok(None);
        };
        state.active_lease = Some(ActiveLease::of(record.serial, &record.command));
        Ok(Some(CommandLease {
            serial: record.serial,
            record: record.command,
        }))
    }

    pub(super) fn finish_lease(&self, lease: CommandLease) -> Result<(), MailboxClosed> {
        let mut state = self.lock();
        Self::ensure_open(&state)?;
        if state.active_lease != Some(lease.active_lease()) {
            return Err(self.close_locked(&mut state, CarrierFailure::Protocol));
        }
        let close_ack = match lease.record() {
            QueuedCommand::Close(marker) => Some(CloseLeaseAcknowledgement::Exchange(
                marker.operation().key().clone(),
            )),
            QueuedCommand::ReconcileClose(marker) => Some(
                CloseLeaseAcknowledgement::Reconciliation(Box::new(marker.clone())),
            ),
            _ => None,
        };
        drop(lease);
        if close_ack.is_some() {
            if state.close_acknowledgement.is_some() {
                return Err(self.close_locked(&mut state, CarrierFailure::Protocol));
            }
            state.close_acknowledgement = close_ack;
        }
        state.active_lease = None;
        state.changes.note();
        self.wake_ui();
        Ok(())
    }

    pub(super) fn allocate_startup_poll_key(
        &self,
        key: &PaneRef,
    ) -> Result<PollKey, MailboxClosed> {
        let mut state = self.lock();
        Self::ensure_open(&state)?;
        if state.desired.key() != Some(key.pane())
            || state.active_lease.is_some()
            || !state.queue.is_empty()
        {
            return Err(self.close_locked(&mut state, CarrierFailure::Protocol));
        }
        self.allocate_poll_key_locked(&mut state, key.clone())
    }

    pub(super) fn allocate_setup_poll_key(
        &self,
        parent: &CommandLease,
        key: &PaneRef,
    ) -> Result<SetupPollKey, MailboxClosed> {
        let mut state = self.lock();
        Self::ensure_open(&state)?;
        let marker_parent = matches!(
            &parent.record,
            QueuedCommand::Switch(_)
                | QueuedCommand::Create(_)
                | QueuedCommand::Refresh(_)
                | QueuedCommand::ReconcileClose(_)
                | QueuedCommand::ReconcilePanes(_)
                | QueuedCommand::ReconcileCompanions(_)
                | QueuedCommand::Panel(_)
                | QueuedCommand::Rename(_)
                | QueuedCommand::WorkspaceSetup(_)
        );
        if !marker_parent || state.active_lease != Some(parent.active_lease()) {
            return Err(self.close_locked(&mut state, CarrierFailure::Protocol));
        }
        // Setup polls serve the focus pane (logical fencing — its incarnation
        // is minted by the state, not the mailbox) or any exact incarnation the
        // last reconcile snapshot admitted (background-pane attach pipelines).
        if !state.desired.admits(key) {
            return Ok(SetupPollKey::Superseded(state.desired.fence()));
        }
        self.allocate_poll_key_locked(&mut state, key.clone())
            .map(SetupPollKey::Allocated)
    }

    pub(super) async fn await_startup_change_before(
        &self,
        key: &PaneRef,
        cutoff: Instant,
        clock: &dyn MailboxClock,
    ) -> Result<DesiredFence, EventError> {
        self.await_startup_change_before_using(key, cutoff, clock)
            .await
    }

    async fn await_startup_change_before_using(
        &self,
        key: &PaneRef,
        cutoff: Instant,
        clock: &dyn MailboxClock,
    ) -> Result<DesiredFence, EventError> {
        let (backoff_end, mut change) = {
            let (mut state, observed_at) = self.lock_with_fresh_sample(clock);
            Self::ensure_open(&state).map_err(EventError::Closed)?;
            if state.desired.key() != Some(key.pane()) {
                return Ok(state.desired.fence());
            }
            if observed_at >= cutoff {
                return Err(self.close_deadline(&mut state));
            }
            let backoff_end = observed_at
                .checked_add(CONDITION_WAIT_SLICE)
                .map_or(cutoff, |end| end.min(cutoff));
            let remaining = backoff_end.saturating_duration_since(observed_at);
            (backoff_end, self.change_after(state, Some(remaining)))
        };
        loop {
            change.await;
            change = {
                let (mut state, observed_at) = self.lock_with_fresh_sample(clock);
                Self::ensure_open(&state).map_err(EventError::Closed)?;
                if state.desired.key() != Some(key.pane()) || observed_at >= backoff_end {
                    if state.desired.key() == Some(key.pane()) && observed_at >= cutoff {
                        return Err(self.close_deadline(&mut state));
                    }
                    return Ok(state.desired.fence());
                }
                let remaining = backoff_end.saturating_duration_since(observed_at);
                self.change_after(state, Some(remaining))
            };
        }
    }

    pub(super) fn execution_fence(&self, lease: &CommandLease) -> ExecutionFence {
        let state = self.lock();
        Self::execution_fence_locked(&state, lease)
    }

    pub(super) async fn await_execution_change_before(
        &self,
        lease: &CommandLease,
        cutoff: Instant,
        clock: &dyn MailboxClock,
    ) -> Result<ExecutionFence, MailboxClosed> {
        self.await_execution_change_before_using(lease, cutoff, clock)
            .await
    }

    async fn await_execution_change_before_using(
        &self,
        lease: &CommandLease,
        cutoff: Instant,
        clock: &dyn MailboxClock,
    ) -> Result<ExecutionFence, MailboxClosed> {
        let (initial, backoff_end, mut change) = {
            let (state, observed_at) = self.lock_with_fresh_sample(clock);
            Self::ensure_open(&state)?;
            let initial = Self::execution_fence_locked(&state, lease);
            if observed_at >= cutoff {
                return Ok(initial);
            }
            let backoff_end = observed_at
                .checked_add(CONDITION_WAIT_SLICE)
                .map_or(cutoff, |end| end.min(cutoff));
            let remaining = backoff_end.saturating_duration_since(observed_at);
            (
                initial,
                backoff_end,
                self.change_after(state, Some(remaining)),
            )
        };
        loop {
            change.await;
            change = {
                let (state, observed_at) = self.lock_with_fresh_sample(clock);
                Self::ensure_open(&state)?;
                let current = Self::execution_fence_locked(&state, lease);
                if current != initial || observed_at >= backoff_end {
                    return Ok(current);
                }
                let remaining = backoff_end.saturating_duration_since(observed_at);
                self.change_after(state, Some(remaining))
            };
        }
    }

    pub(super) fn allocate_obcs_request_id(&self) -> Result<RequestId, MailboxClosed> {
        let mut state = self.lock();
        Self::ensure_open(&state)?;
        let Some((next, request_id)) = obcs_identity_candidate(state.identity_cursor) else {
            return Err(self.close_locked(&mut state, CarrierFailure::IdentityExhausted));
        };
        state.identity_cursor = next;
        Ok(request_id)
    }

    pub(super) fn allocate_workbench_request_id(
        &self,
    ) -> Result<WorkbenchRequestId, MailboxClosed> {
        let mut state = self.lock();
        Self::ensure_open(&state)?;
        let Some((next, request_id)) = workbench_identity_candidate(state.identity_cursor) else {
            return Err(self.close_locked(&mut state, CarrierFailure::IdentityExhausted));
        };
        state.identity_cursor = next;
        Ok(request_id)
    }

    /// Republishes the focus pane after a local panel focus move: the anchor
    /// generation is unchanged, so admission is proven against the admitted
    /// pane set rather than a fresh membership install. A move onto an unbound
    /// member keeps that set: focus-scoped input finds no pane to reach while
    /// the live siblings keep polling and resizing.
    pub(super) fn publish_desired(
        &self,
        key: PaneKey,
        landing: FocusLanding,
    ) -> Result<(), MailboxClosed> {
        let mut state = self.lock();
        Self::ensure_open(&state)?;
        if let Err(failure) = Self::publish_desired_locked(&mut state, key, landing) {
            return Err(self.close_locked(&mut state, failure));
        }
        self.abandon_stale_poll_locked(&mut state)
            .map_err(|failure| self.close_locked(&mut state, failure))?;
        state.changes.note();
        Ok(())
    }

    pub(super) async fn publish_event_before(
        &self,
        event: WorkerEvent,
        deadline: EventDeadline,
        clock: &dyn MailboxClock,
    ) -> Result<UiWaitKey, EventError> {
        self.publish_event_before_using(event, deadline, clock)
            .await
    }

    async fn publish_event_before_using(
        &self,
        event: WorkerEvent,
        deadline: EventDeadline,
        clock: &dyn MailboxClock,
    ) -> Result<UiWaitKey, EventError> {
        let is_bootstrap = matches!(&event, WorkerEvent::Bootstrap { .. });
        let mut first = true;
        let mut event_anchor_serial = None;
        let (mut state, observed_at) = loop {
            let change = {
                let (mut state, observed_at) = self.lock_with_fresh_sample(clock);
                if first {
                    first = false;
                    event_anchor_serial = state.active_lease.map(|lease| lease.serial);
                    if is_bootstrap != state.desired.awaiting_bootstrap() {
                        return Err(self.close_protocol(&mut state));
                    }
                }
                Self::ensure_open(&state).map_err(EventError::Closed)?;
                if matches!(state.event, EventCell::Empty) {
                    break (state, observed_at);
                }
                let effective =
                    Self::forward_event_deadline_locked(&state, deadline, event_anchor_serial);
                self.wait_for_event_deadline_observed(state, effective, observed_at)?
            };
            change.await;
        };
        let effective = Self::forward_event_deadline_locked(&state, deadline, event_anchor_serial);
        self.ensure_event_before_locked(&mut state, effective, observed_at, false)?;
        let Some(serial) = state.next_ui_wait_serial.checked_add(1) else {
            return Err(self.close_identity_exhausted(&mut state));
        };
        let Some(wait_key) = event.wait_key(serial) else {
            return Err(self.close_protocol(&mut state));
        };
        if !Self::switch_event_matches_receipt(&state, &event, deadline, event_anchor_serial) {
            return Err(self.close_protocol(&mut state));
        }
        let refresh_generation = match &event {
            WorkerEvent::RefreshSnapshotResult { generation, .. } => Some(*generation),
            WorkerEvent::WorktreePrepared { preparation, .. } => Some(preparation.generation),
            WorkerEvent::QuickWorkspacePrepared { preparation, .. } => Some(preparation.generation),
            WorkerEvent::WorkspaceCloseResult { evidence, .. } => {
                Some(evidence.operation.generation)
            }
            WorkerEvent::ControlTakeoverResult { evidence } => Some(evidence.operation.generation),
            _ => None,
        };
        if let Some(generation) = refresh_generation {
            if let WorkerEvent::ControlTakeoverResult { evidence } = &event
                && !Self::takeover_event_matches(&state, evidence)
            {
                return Err(self.close_protocol(&mut state));
            }
            if let WorkerEvent::WorkspaceCloseResult { evidence, .. } = &event
                && !Self::workspace_close_event_matches(&state, evidence)
            {
                return Err(self.close_protocol(&mut state));
            }
            if matches!(
                state.structural_mutation_pending,
                Some(StructuralMutationFlight::Setup(_))
            ) || !matches!(deadline, EventDeadline::PlacementOnly(_))
                || !matches!(
                    state.refresh_flight,
                    Some(RefreshFlight {
                        generation: current,
                        stage: PendingRefreshStage::InFlight,
                    }) if current == generation
                )
            {
                return Err(self.close_protocol(&mut state));
            }
            state.refresh_flight = Some(RefreshFlight {
                generation,
                stage: PendingRefreshStage::AwaitingUi,
            });
        }
        if let WorkerEvent::PanelResult { operation, .. } = &event
            && !state.place_panel_result(operation, deadline, event_anchor_serial)
        {
            return Err(self.close_protocol(&mut state));
        }
        if let WorkerEvent::CloseReconciliationSnapshot { marker, .. } = &event
            && !state.place_close_reconciliation(marker, deadline, event_anchor_serial)
        {
            return Err(self.close_protocol(&mut state));
        }
        if let WorkerEvent::CloseResult { operation, .. } = &event
            && !state.place_close_result(operation, deadline, event_anchor_serial)
        {
            return Err(self.close_protocol(&mut state));
        }
        if let WorkerEvent::WorkspaceSetupResult { operation, outcome } = &event
            && !state.place_setup_result(operation, outcome, deadline, event_anchor_serial)
        {
            return Err(self.close_protocol(&mut state));
        }
        if let WorkerEvent::RenameResult { operation, outcome } = &event
            && !state.place_rename_result(operation, outcome, deadline, event_anchor_serial)
        {
            return Err(self.close_protocol(&mut state));
        }
        if let WorkerEvent::CloseResult { operation, outcome } = &event {
            state.close_deposited_result = Some(crate::workbench_state::PendingCloseResult::new(
                operation.clone(),
                outcome.clone(),
            ));
        }
        state.next_ui_wait_serial = serial;
        state.event_wait_key = Some(wait_key.clone());
        state.event_deadline = deadline;
        state.event_anchor_serial = event_anchor_serial;
        state.event = EventCell::Event(Box::new(event));
        state.changes.note();
        self.wake_ui();
        Ok(wait_key)
    }

    /// Deposits a fire-and-forget pane notice (`PaneDetached`/`PaneFailed`/
    /// `ViewportOutcome`/`ControllerObserved`): no wait key is minted and no UI reply is expected —
    /// the UI settles the notice straight into the state on take. Stale
    /// notices are still delivered; the state's settle functions discard
    /// non-matching incarnations, so the worker never has to guess whether the
    /// UI raced ahead of the reconcile that produced the notice.
    pub(super) async fn publish_notice_before(
        &self,
        event: WorkerEvent,
        cutoff: Instant,
        clock: &dyn MailboxClock,
    ) -> Result<MutationResult, EventError> {
        debug_assert!(event.is_notice());
        let mut first = true;
        let mut anchor_serial = None;
        let (mut state, observed_at) = loop {
            let change = {
                let (mut state, observed_at) = self.lock_with_fresh_sample(clock);
                if first {
                    first = false;
                    if state.desired.awaiting_bootstrap() {
                        return Err(self.close_protocol(&mut state));
                    }
                    anchor_serial = state.active_lease.map(|lease| lease.serial);
                }
                Self::ensure_open(&state).map_err(EventError::Closed)?;
                if matches!(state.event, EventCell::Empty) {
                    break (state, observed_at);
                }
                let effective = Self::forward_event_deadline_locked(
                    &state,
                    EventDeadline::Forward(cutoff),
                    anchor_serial,
                );
                self.wait_for_event_deadline_observed(state, effective, observed_at)?
            };
            change.await;
        };
        let effective = Self::forward_event_deadline_locked(
            &state,
            EventDeadline::Forward(cutoff),
            anchor_serial,
        );
        self.ensure_event_before_locked(&mut state, effective, observed_at, false)?;
        state.event_wait_key = None;
        state.event_deadline = effective;
        state.event_anchor_serial = anchor_serial;
        state.event = EventCell::Event(Box::new(event));
        state.changes.note();
        self.wake_ui();
        Ok(MutationResult::Applied)
    }

    pub(super) async fn publish_refresh_result_before(
        &self,
        generation: u64,
        outcome: WorkbenchSnapshotOutcome,
        deadline: Instant,
        clock: &dyn MailboxClock,
    ) -> Result<UiWaitKey, EventError> {
        self.publish_event_before(
            WorkerEvent::RefreshSnapshotResult {
                generation,
                outcome,
            },
            EventDeadline::PlacementOnly(deadline),
            clock,
        )
        .await
    }

    pub(super) async fn publish_poll_result_before(
        &self,
        poll_key: PollKey,
        record: Option<Vec<u8>>,
        publication_hint: bool,
        cutoff: Instant,
        clock: &dyn MailboxClock,
    ) -> Result<MutationResult, EventError> {
        self.publish_poll_result_with_hint_using(poll_key, record, publication_hint, cutoff, clock)
            .await
    }

    /// The admitted incarnation of the pane under `anchor` — UI tests tag
    /// commands with the exact reference the real session minted.
    #[cfg(test)]
    pub(super) fn pane_ref_for_anchor(&self, anchor: &AttachmentKey) -> Option<PaneRef> {
        self.lock().desired.pane_ref_for_anchor(anchor)
    }

    #[cfg(test)]
    async fn publish_poll_result_before_using(
        &self,
        poll_key: PollKey,
        record: Option<Vec<u8>>,
        cutoff: Instant,
        clock: &dyn MailboxClock,
    ) -> Result<MutationResult, EventError> {
        self.publish_poll_result_with_hint_using(poll_key, record, false, cutoff, clock)
            .await
    }

    #[cfg(test)]
    async fn publish_poll_result_hint_before_using(
        &self,
        poll_key: PollKey,
        record: Option<Vec<u8>>,
        publication_hint: bool,
        cutoff: Instant,
        clock: &dyn MailboxClock,
    ) -> Result<MutationResult, EventError> {
        self.publish_poll_result_with_hint_using(poll_key, record, publication_hint, cutoff, clock)
            .await
    }

    async fn publish_poll_result_with_hint_using(
        &self,
        poll_key: PollKey,
        record: Option<Vec<u8>>,
        publication_hint: bool,
        cutoff: Instant,
        clock: &dyn MailboxClock,
    ) -> Result<MutationResult, EventError> {
        let mut first = true;
        let (mut state, observed_at) = loop {
            let change = {
                let (mut state, observed_at) = self.lock_with_fresh_sample(clock);
                Self::ensure_open(&state).map_err(EventError::Closed)?;
                if first {
                    first = false;
                    if publication_hint {
                        // The executor already folded the publication into its baseline; register
                        // the hint once, before stale/wait branches, so it survives every later
                        // drop.
                        state.publication_hint_pending = true;
                    }
                }
                if !state.desired.admits(poll_key.pane_ref()) {
                    Self::record_switch_discard_locked(&mut state, poll_key.pane())
                        .map_err(|failure| self.close_failure(&mut state, failure))?;
                    return Ok(MutationResult::Stale);
                }
                if matches!(state.event, EventCell::Empty) {
                    break (state, observed_at);
                }
                let deadline = Self::forward_event_deadline_locked(
                    &state,
                    EventDeadline::Forward(cutoff),
                    Some(poll_key.serial()),
                );
                self.wait_for_event_deadline_observed(state, deadline, observed_at)?
            };
            change.await;
        };
        let deadline = Self::forward_event_deadline_locked(
            &state,
            EventDeadline::Forward(cutoff),
            Some(poll_key.serial()),
        );
        self.ensure_event_before_locked(&mut state, deadline, observed_at, false)?;
        if !matches!(state.causal, CausalCell::Empty) {
            return Err(self.close_protocol(&mut state));
        }
        state.event_wait_key = None;
        state.event_deadline = deadline;
        state.event_anchor_serial = Some(poll_key.serial());
        state.causal = CausalCell::Awaiting(poll_key.clone());
        state.event = EventCell::Event(Box::new(WorkerEvent::PollResult { poll_key, record }));
        state.changes.note();
        self.wake_ui();
        Ok(MutationResult::Applied)
    }

    pub(super) fn take_event_before(
        &self,
        clock: &dyn MailboxClock,
    ) -> Result<Option<TakenEvent>, EventError> {
        self.take_event_before_using(clock)
    }

    #[cfg(test)]
    pub(super) async fn await_event_before(
        &self,
        clock: &dyn MailboxClock,
        wall_deadline: Instant,
    ) -> Result<Option<TakenEvent>, EventError> {
        self.await_event_before_using(clock, wall_deadline).await
    }

    #[cfg(test)]
    async fn await_event_before_using(
        &self,
        clock: &dyn MailboxClock,
        wall_deadline: Instant,
    ) -> Result<Option<TakenEvent>, EventError> {
        loop {
            let change = {
                let state = self.lock();
                Self::ensure_open(&state).map_err(EventError::Closed)?;
                if matches!(state.event, EventCell::Event(_)) {
                    drop(state);
                    return self.take_event_before_using(clock);
                }
                let observed_at = Instant::now();
                if observed_at >= wall_deadline {
                    return Ok(None);
                }
                let remaining = wall_deadline.saturating_duration_since(observed_at);
                self.change_after(state, Some(remaining))
            };
            change.await;
        }
    }

    fn take_event_before_using(
        &self,
        clock: &dyn MailboxClock,
    ) -> Result<Option<TakenEvent>, EventError> {
        let (mut state, observed_at) = self.lock_with_fresh_sample(clock);
        Self::ensure_open(&state).map_err(EventError::Closed)?;
        if !matches!(state.event, EventCell::Event(_)) {
            return Ok(None);
        }
        let deadline = match &state.event {
            EventCell::Event(_) => Self::forward_event_deadline_locked(
                &state,
                state.event_deadline.for_ui(),
                state.event_anchor_serial,
            ),
            EventCell::Empty
            | EventCell::AwaitingUi(_)
            | EventCell::Reply(_, _)
            | EventCell::ForwardExpired(_) => unreachable!("only a published event can be taken"),
        };
        self.ensure_event_before_locked(&mut state, deadline, observed_at, true)?;
        let event = std::mem::replace(&mut state.event, EventCell::Empty);
        let EventCell::Event(event) = event else {
            return Err(self.close_protocol(&mut state));
        };
        if let WorkerEvent::PollResult { poll_key, .. } = &*event {
            if !matches!(&state.causal, CausalCell::Awaiting(current) if current == poll_key) {
                return Err(self.close_protocol(&mut state));
            }
            state.event_wait_key = None;
            state.event_deadline = EventDeadline::Unbounded;
            state.event_anchor_serial = None;
            state.changes.note();
            return Ok(Some(TakenEvent {
                wait_key: None,
                event: *event,
            }));
        }
        let Some(wait_key) = state.event_wait_key.clone() else {
            // Fire-and-forget pane notices carry no wait key: the UI settles
            // them directly and no reply exists. `ViewportOutcome` rides the
            // same publication arm — `run_viewport` deposits it through
            // `publish_notice_before` — so a taken outcome is as legitimate as
            // a detach/failure notice.
            if !event.is_notice() {
                return Err(self.close_protocol(&mut state));
            }
            state.event_deadline = EventDeadline::Unbounded;
            state.event_anchor_serial = None;
            state.changes.note();
            return Ok(Some(TakenEvent {
                wait_key: None,
                event: *event,
            }));
        };
        state.event = EventCell::AwaitingUi(wait_key.clone());
        state.changes.note();
        Ok(Some(TakenEvent {
            wait_key: Some(wait_key),
            event: *event,
        }))
    }

    fn admit_ui_reply_locked(
        &self,
        state: &mut MailboxState,
        wait_key: &UiWaitKey,
    ) -> Result<UiReplyAdmission, EventError> {
        match &state.event {
            EventCell::AwaitingUi(current) if current == wait_key => Ok(UiReplyAdmission::Current),
            EventCell::Event(_)
                if state
                    .event_wait_key
                    .as_ref()
                    .is_some_and(|current| wait_key.serial < current.serial) =>
            {
                Ok(UiReplyAdmission::Stale)
            }
            EventCell::Event(_) if state.event_wait_key.as_ref() == Some(wait_key) => {
                Err(self.close_protocol(state))
            }
            EventCell::AwaitingUi(current) if wait_key.serial < current.serial => {
                Ok(UiReplyAdmission::Stale)
            }
            EventCell::Reply(current, _) | EventCell::ForwardExpired(current)
                if current == wait_key || wait_key.serial < current.serial =>
            {
                Ok(UiReplyAdmission::Stale)
            }
            EventCell::Event(event)
                if matches!(&**event, WorkerEvent::PollResult { .. })
                    && wait_key.serial <= state.next_ui_wait_serial =>
            {
                Ok(UiReplyAdmission::Stale)
            }
            EventCell::Empty if wait_key.serial <= state.next_ui_wait_serial => {
                Ok(UiReplyAdmission::Stale)
            }
            EventCell::AwaitingUi(_)
            | EventCell::Empty
            | EventCell::Event(_)
            | EventCell::Reply(_, _)
            | EventCell::ForwardExpired(_) => Err(self.close_protocol(state)),
        }
    }

    fn ensure_reply_current_locked(
        &self,
        state: &mut MailboxState,
        wait_key: &UiWaitKey,
    ) -> Result<(), EventError> {
        if wait_key.reply_kind == UiReplyKind::BootstrapApplied {
            return Err(self.close_protocol(state));
        }
        // Validate the exact answered receipt before the caller can commit either owner plan.
        if wait_key.reply_kind == UiReplyKind::Switch
            && !Self::switch_ui_matches_receipt(state, wait_key)
        {
            return Err(self.close_protocol(state));
        }
        if wait_key.reply_kind == UiReplyKind::SwitchExpired
            && (state.switch_handoff.is_some()
                || state.event_anchor_serial != state.active_lease.map(|lease| lease.serial))
        {
            return Err(self.close_protocol(state));
        }
        if matches!(wait_key.correlation, UiCorrelation::CloseReconciliation(..))
            && !state.exact_close_reconciliation(&wait_key.correlation)
        {
            return Err(self.close_protocol(state));
        }
        if !state.rename_reply_current(&wait_key.correlation)
            || !state.setup_reply_current(&wait_key.correlation)
            || !state.panel_reply_current(&wait_key.correlation)
        {
            return Err(self.close_protocol(state));
        }
        Ok(())
    }

    fn settle_reply_locked(
        &self,
        state: &mut MailboxState,
        wait_key: &UiWaitKey,
        reply: &UiReply,
    ) -> Result<(), EventError> {
        match reply {
            UiReply::Rename(settlement) => {
                let exact = match &wait_key.correlation {
                    UiCorrelation::Rename(id)
                    | UiCorrelation::Membership(MembershipResultKey::Rename(id), _) => {
                        id == settlement.request_id()
                    }
                    _ => false,
                };
                if !exact || state.desired.key() != settlement.desired() {
                    return Err(self.close_protocol(state));
                }
                if !matches!(settlement.decision(), RefreshDecision::Cleanup(_)) {
                    state.structural_mutation_pending = None;
                }
            }
            UiReply::CloseReconciliation(settlement) => {
                if !state.settle_close_reconciliation(&wait_key.correlation, settlement) {
                    return Err(self.close_protocol(state));
                }
            }
            UiReply::Close(key) => {
                if !state.settle_close_result(&wait_key.correlation, key) {
                    return Err(self.close_protocol(state));
                }
            }
            UiReply::Switch(_) => {
                // Publication and the pre-closure check already sealed this exact UI settlement.
                state.switch_handoff = None;
            }
            UiReply::Panel(settlement) => {
                let valid = matches!(&wait_key.correlation, UiCorrelation::Panel(request_id)
                if matches!(&state.structural_mutation_pending, Some(StructuralMutationFlight::Panel(flight))
                    if flight.operation.request_id() == request_id
                        && flight.stage == PendingRefreshStage::AwaitingUi));
                // A committed panel move legitimately relocates the focus to a
                // different panel of the same anchor — compare anchors (the
                // single-attachment check) and then track the settled pane.
                let anchor_matches = state.desired.key().map(PaneKey::anchor)
                    == settlement.desired().map(PaneKey::anchor);
                if !valid || !anchor_matches {
                    return Err(self.close_protocol(state));
                }
                if let MailboxMembership::Live { desired, .. } = &mut state.desired {
                    *desired = settlement.desired().cloned();
                }
                if !matches!(
                    settlement.decision(),
                    crate::workbench_state::PanelDecision::Cleanup(_)
                ) {
                    state.structural_mutation_pending = None;
                }
            }
            UiReply::Membership(settlement)
                if matches!(
                    &wait_key.correlation,
                    UiCorrelation::Membership(MembershipResultKey::Create(_), _)
                ) =>
            {
                if state.desired.key() != settlement.desired()
                    || matches!(settlement.decision(), RefreshDecision::Cleanup(_))
                    || matches!(settlement.decision(), RefreshDecision::AttachRecovered(target)
                        if Some(target.selected().key()) != settlement.desired())
                {
                    return Err(self.close_protocol(state));
                }
                self.abandon_stale_poll_locked(state)
                    .map_err(|failure| self.close_failure(state, failure))?;
            }
            UiReply::Refresh(settlement) | UiReply::Membership(settlement) => {
                let generation = match &wait_key.correlation {
                    UiCorrelation::Refresh(generation) => Some(*generation),
                    UiCorrelation::Membership(MembershipResultKey::Refresh(generation), _) => {
                        Some(*generation)
                    }
                    UiCorrelation::Membership(MembershipResultKey::Panel(_), _) => None,
                    _ => {
                        return Err(self.close_protocol(state));
                    }
                };
                if generation.is_some_and(|generation| {
                    !matches!(
                        state.refresh_flight,
                        Some(RefreshFlight {
                            generation: current,
                            stage: PendingRefreshStage::AwaitingUi,
                        }) if current == generation
                    )
                }) {
                    return Err(self.close_protocol(state));
                }
                if let RefreshDecision::AttachRecovered(target) = settlement.decision()
                    && Some(target.selected().key()) != settlement.desired()
                {
                    return Err(self.close_protocol(state));
                }
                if state.desired.key() != settlement.desired() {
                    return Err(self.close_protocol(state));
                }
                if !matches!(settlement.decision(), RefreshDecision::Cleanup(_)) {
                    if generation.is_some() {
                        state.refresh_flight = None;
                        state.workspace_close_flight = None;
                        state.takeover_flight = None;
                        if matches!(
                            state.structural_mutation_pending,
                            Some(StructuralMutationFlight::Setup(_))
                        ) {
                            state.structural_mutation_pending = None;
                        }
                    } else {
                        state.structural_mutation_pending = None;
                    }
                }
            }
            UiReply::BootstrapApplied(_)
            | UiReply::SwitchExpired(_)
            | UiReply::SetupConfigurationSettled(_)
            | UiReply::SwitchEntryExpiredApplied(_)
            | UiReply::SetupWithoutAttachmentApplied(_)
            | UiReply::PrecommitRestored
            | UiReply::CommitRetained
            | UiReply::CreateProjection(_)
            | UiReply::AttachedSettled(_)
            | UiReply::FeedbackSettled(_)
            | UiReply::Ready(_)
            | UiReply::CleanupApplied(_) => {}
        }
        Ok(())
    }

    pub(super) fn deposit_ui_reply_before<Settle>(
        &self,
        wait_key: &UiWaitKey,
        clock: &dyn MailboxClock,
        settle: Settle,
    ) -> Result<MutationResult, EventError>
    where
        Settle: FnOnce(&mut UiReplyTransaction<'_>) -> Result<UiReply, CarrierFailure>,
    {
        self.deposit_ui_reply_before_using(wait_key, clock, settle)
    }

    fn deposit_ui_reply_before_using<Settle>(
        &self,
        wait_key: &UiWaitKey,
        clock: &dyn MailboxClock,
        settle: Settle,
    ) -> Result<MutationResult, EventError>
    where
        Settle: FnOnce(&mut UiReplyTransaction<'_>) -> Result<UiReply, CarrierFailure>,
    {
        #[cfg(not(any(test, feature = "test-support")))]
        let (mut state, observed_at) = self.lock_with_fresh_sample(clock);
        #[cfg(any(test, feature = "test-support"))]
        let (mut state, observed_at) = {
            let (state, observed_at) = self.lock_with_fresh_sample(clock);
            self.hold_at_ui_reply_deposit_sample(state, observed_at, clock)
        };
        Self::ensure_open(&state).map_err(EventError::Closed)?;
        if let UiReplyAdmission::Stale = self.admit_ui_reply_locked(&mut state, wait_key)? {
            return Ok(MutationResult::Stale);
        }
        let deadline = Self::forward_event_deadline_locked(
            &state,
            state.event_deadline.for_ui(),
            state.event_anchor_serial,
        );
        self.ensure_event_before_locked(&mut state, deadline, observed_at, true)?;
        self.ensure_reply_current_locked(&mut state, wait_key)?;
        let reply = match settle(&mut UiReplyTransaction {
            state: &mut state,
            observed_at,
        }) {
            Ok(reply) => reply,
            Err(failure) => {
                return Err(self.close_failure(&mut state, failure));
            }
        };
        if wait_key.reply_kind != reply.kind() {
            return Err(self.close_protocol(&mut state));
        }
        self.settle_reply_locked(&mut state, wait_key, &reply)?;
        state.event = EventCell::Reply(wait_key.clone(), Box::new(reply));
        state.changes.note();
        Ok(MutationResult::Applied)
    }

    pub(super) fn deposit_bootstrap_reply_before<Settle>(
        &self,
        wait_key: &UiWaitKey,
        clock: &dyn MailboxClock,
        settle: Settle,
    ) -> Result<MutationResult, EventError>
    where
        Settle: FnOnce(u64, Geometry) -> Result<Option<BootstrapTarget>, CarrierFailure>,
    {
        self.deposit_bootstrap_reply_before_using(wait_key, clock, settle)
    }

    fn deposit_bootstrap_reply_before_using<Settle>(
        &self,
        wait_key: &UiWaitKey,
        clock: &dyn MailboxClock,
        settle: Settle,
    ) -> Result<MutationResult, EventError>
    where
        Settle: FnOnce(u64, Geometry) -> Result<Option<BootstrapTarget>, CarrierFailure>,
    {
        let (mut state, observed_at) = self.lock_with_fresh_sample(clock);
        Self::ensure_open(&state).map_err(EventError::Closed)?;
        if let UiReplyAdmission::Stale = self.admit_ui_reply_locked(&mut state, wait_key)? {
            return Ok(MutationResult::Stale);
        }
        if wait_key.reply_kind != UiReplyKind::BootstrapApplied
            || wait_key.correlation != UiCorrelation::Bootstrap
            || !state.desired.awaiting_bootstrap()
        {
            return Err(self.close_protocol(&mut state));
        }
        let deadline = state.event_deadline.for_ui();
        self.ensure_event_before_locked(&mut state, deadline, observed_at, true)?;
        let Some(generation) = state.attachment_generation.checked_add(1) else {
            return Err(self.close_identity_exhausted(&mut state));
        };
        let target = match settle(generation, state.latest_geometry) {
            Ok(target) => target,
            Err(failure) => {
                return Err(self.close_failure(&mut state, failure));
            }
        };
        if target
            .as_ref()
            .is_some_and(|target| target.selected().key().anchor().generation() != generation)
        {
            return Err(self.close_protocol(&mut state));
        }
        state.attachment_generation = generation;
        state.desired = MailboxMembership::Live {
            desired: target
                .as_ref()
                .map(|target| target.selected().key().clone()),
            panes: target
                .as_ref()
                .filter(|target| target.binding().is_some())
                .map(|target| target.pane_ref())
                .into_iter()
                .collect(),
            companions: CompanionAdmission::default(),
        };
        state.event = EventCell::Reply(
            wait_key.clone(),
            Box::new(UiReply::BootstrapApplied(target)),
        );
        state.changes.note();
        Ok(MutationResult::Applied)
    }

    #[cfg(any(test, feature = "test-support"))]
    pub(super) fn take_deposited_reply(
        &self,
        wait_key: &UiWaitKey,
    ) -> Result<Option<UiReply>, MailboxClosed> {
        let mut state = self.lock();
        Self::ensure_open(&state)?;
        self.take_deposited_reply_locked(&mut state, wait_key)
    }

    pub(super) async fn await_ui_reply_before(
        &self,
        wait_key: &UiWaitKey,
        deadline: Instant,
        clock: &dyn MailboxClock,
    ) -> Result<Option<UiReply>, EventError> {
        self.await_ui_reply_before_using(wait_key, deadline, clock)
            .await
    }

    async fn await_ui_reply_before_using(
        &self,
        wait_key: &UiWaitKey,
        deadline: Instant,
        clock: &dyn MailboxClock,
    ) -> Result<Option<UiReply>, EventError> {
        loop {
            let change = {
                #[cfg(not(any(test, feature = "test-support")))]
                let (mut state, observed_at) = self.lock_with_fresh_sample(clock);
                #[cfg(any(test, feature = "test-support"))]
                let (mut state, observed_at) = {
                    let (state, observed_at) = self.lock_with_fresh_sample(clock);
                    self.hold_at_ui_reply_await_sample(state, observed_at, clock)
                };
                Self::ensure_open(&state).map_err(EventError::Closed)?;
                if matches!(&state.event, EventCell::Reply(current, _) if current == wait_key) {
                    #[cfg(test)]
                    if self.ui_reply_resume_checkpoint.load(Ordering::SeqCst) == 1 {
                        drop(state);
                        self.stop_at_ui_reply_resume_checkpoint();
                        continue;
                    }
                    return self
                        .take_deposited_reply_locked(&mut state, wait_key)
                        .map_err(EventError::Closed);
                }
                if matches!(&state.event, EventCell::ForwardExpired(current) if current == wait_key)
                {
                    Self::clear_event_locked(&mut state);
                    state.changes.note();
                    return Err(EventError::ForwardExpired);
                }
                let exact_pending = matches!(&state.event, EventCell::AwaitingUi(current) if current == wait_key)
                    || matches!(state.event, EventCell::Event(_))
                        && state.event_wait_key.as_ref() == Some(wait_key);
                if !exact_pending {
                    return self
                        .take_deposited_reply_locked(&mut state, wait_key)
                        .map_err(EventError::Closed);
                }
                let effective = match state.event_deadline {
                    EventDeadline::Startup(event_deadline) => {
                        EventDeadline::Startup(event_deadline.min(deadline))
                    }
                    EventDeadline::Forward(event_deadline) => {
                        EventDeadline::Forward(event_deadline.min(deadline))
                    }
                    EventDeadline::TotalCleanup(event_deadline) => {
                        EventDeadline::TotalCleanup(event_deadline.min(deadline))
                    }
                    EventDeadline::PlacementOnly(_) | EventDeadline::Unbounded => {
                        EventDeadline::Forward(deadline)
                    }
                };
                let effective = Self::forward_event_deadline_locked(
                    &state,
                    effective,
                    state.event_anchor_serial,
                );
                if let Err(error) =
                    self.ensure_event_before_locked(&mut state, effective, observed_at, true)
                {
                    if error == EventError::ForwardExpired
                        && matches!(&state.event, EventCell::ForwardExpired(current) if current == wait_key)
                    {
                        Self::clear_event_locked(&mut state);
                        state.changes.note();
                    }
                    return Err(error);
                }
                let remaining = effective
                    .placement()
                    .unwrap_or(deadline)
                    .saturating_duration_since(observed_at);
                self.change_after(state, Some(remaining))
            };
            change.await;
        }
    }

    pub(super) async fn await_ui_reply(
        &self,
        wait_key: &UiWaitKey,
    ) -> Result<Option<UiReply>, MailboxClosed> {
        loop {
            let change = {
                let mut state = self.lock();
                Self::ensure_open(&state)?;
                if matches!(&state.event, EventCell::Reply(current, _) if current == wait_key) {
                    #[cfg(test)]
                    if self.ui_reply_resume_checkpoint.load(Ordering::SeqCst) == 1 {
                        drop(state);
                        self.stop_at_ui_reply_resume_checkpoint();
                        continue;
                    }
                    return self.take_deposited_reply_locked(&mut state, wait_key);
                }
                let exact_pending = matches!(&state.event, EventCell::AwaitingUi(current) if current == wait_key)
                    || matches!(state.event, EventCell::Event(_))
                        && state.event_wait_key.as_ref() == Some(wait_key);
                if !exact_pending {
                    return self.take_deposited_reply_locked(&mut state, wait_key);
                }
                if state.event_deadline.ui_settlement().is_some() {
                    return Err(self.close_locked(&mut state, CarrierFailure::Protocol));
                }
                self.change_after(state, None)
            };
            change.await;
        }
    }

    pub(super) fn complete_empty_poll(
        &self,
        poll_key: &PollKey,
    ) -> Result<MutationResult, MailboxClosed> {
        self.deposit_causal(poll_key, CausalSettlement::NoFeedback)
    }

    pub(super) fn deposit_causal(
        &self,
        poll_key: &PollKey,
        settlement: CausalSettlement,
    ) -> Result<MutationResult, MailboxClosed> {
        let mut state = self.lock();
        Self::ensure_open(&state)?;
        match &state.causal {
            CausalCell::Awaiting(current) if current == poll_key => {
                state.causal = CausalCell::Settled(poll_key.clone(), settlement);
                state.changes.note();
                Ok(MutationResult::Applied)
            }
            CausalCell::Awaiting(current) | CausalCell::Settled(current, _)
                if poll_key.serial() < current.serial() =>
            {
                Ok(MutationResult::Stale)
            }
            CausalCell::Empty if poll_key.serial() <= state.next_command_serial => {
                Ok(MutationResult::Stale)
            }
            CausalCell::Settled(current, _) if current == poll_key => Ok(MutationResult::Stale),
            CausalCell::Empty | CausalCell::Awaiting(_) | CausalCell::Settled(_, _) => {
                Err(self.close_locked(&mut state, CarrierFailure::Protocol))
            }
        }
    }

    pub(super) async fn take_causal_before(
        &self,
        poll_key: &PollKey,
        cutoff: Instant,
        clock: &dyn MailboxClock,
    ) -> Result<Option<CausalSettlement>, EventError> {
        let settlement = self.take_causal_before_using(poll_key, cutoff, clock).await;
        #[cfg(test)]
        if matches!(&settlement, Ok(Some(CausalSettlement::Feedback(_)))) {
            Self::stop_at_resume_checkpoint(&self.causal_take_resume_checkpoint);
        }
        settlement
    }

    async fn take_causal_before_using(
        &self,
        poll_key: &PollKey,
        cutoff: Instant,
        clock: &dyn MailboxClock,
    ) -> Result<Option<CausalSettlement>, EventError> {
        loop {
            let change = {
                let (mut state, observed_at) = self.lock_with_fresh_sample(clock);
                Self::ensure_open(&state).map_err(EventError::Closed)?;
                if !state.desired.admits(poll_key.pane_ref()) {
                    if matches!(&state.causal, CausalCell::Awaiting(current) | CausalCell::Settled(current, _) if current == poll_key)
                    {
                        Self::record_switch_discard_locked(&mut state, poll_key.pane())
                            .map_err(|failure| self.close_failure(&mut state, failure))?;
                        state.causal = CausalCell::Empty;
                        state.changes.note();
                    }
                    return Ok(None);
                }
                let effective_cutoff = state
                    .queue
                    .iter()
                    .filter(|record| record.serial > poll_key.serial())
                    .filter_map(|record| record.command.barrier())
                    .map(BarrierFence::forward_cutoff)
                    .fold(cutoff, Instant::min);
                match &state.causal {
                    CausalCell::Settled(current, _) if current == poll_key => {
                        let cell = std::mem::replace(&mut state.causal, CausalCell::Empty);
                        let CausalCell::Settled(_, settlement) = cell else {
                            return Err(self.close_protocol(&mut state));
                        };
                        state.changes.note();
                        return Ok(Some(settlement));
                    }
                    CausalCell::Awaiting(current) if current == poll_key => {
                        if observed_at >= effective_cutoff {
                            Self::clear_poll_event_locked(&mut state, poll_key);
                            state.causal = CausalCell::Empty;
                            state.changes.note();
                            return Err(EventError::ForwardExpired);
                        }
                        let remaining = effective_cutoff.saturating_duration_since(observed_at);
                        self.change_after(state, Some(remaining))
                    }
                    CausalCell::Empty if poll_key.serial() <= state.next_command_serial => {
                        return if observed_at >= effective_cutoff {
                            Err(EventError::ForwardExpired)
                        } else {
                            Ok(None)
                        };
                    }
                    CausalCell::Awaiting(current) | CausalCell::Settled(current, _)
                        if poll_key.serial() < current.serial() =>
                    {
                        return Ok(None);
                    }
                    CausalCell::Empty | CausalCell::Awaiting(_) | CausalCell::Settled(_, _) => {
                        return Err(self.close_protocol(&mut state));
                    }
                }
            };
            change.await;
        }
    }

    pub(super) fn mark_refresh_in_flight(
        &self,
        generation: u64,
    ) -> Result<MutationResult, MailboxClosed> {
        self.transition_refresh(
            generation,
            PendingRefreshStage::Queued,
            PendingRefreshStage::InFlight,
        )
    }

    #[cfg(test)]
    pub(super) fn pending_refresh_stage(&self) -> Option<(u64, PendingRefreshStage)> {
        self.lock()
            .refresh_flight
            .map(|flight| (flight.generation, flight.stage))
    }

    #[track_caller]
    pub(super) fn close(&self, failure: CarrierFailure) -> MailboxClosed {
        let mut state = self.lock();
        self.close_locked(&mut state, failure)
    }

    /// Waits sleep until their real deadline, so a scripted clock advance or an armed sample
    /// checkpoint wakes them under the mutex. A waiter samples the clock before it takes the
    /// mutex, so one wake can fall between a stale sample and the wait that sample starts: a
    /// scripted clock advance repeats the wake until it observes its outcome.
    #[cfg(any(test, feature = "test-support"))]
    pub(super) fn wake_waiters(&self) {
        self.lock().changes.note();
    }

    pub(super) fn is_closed(&self) -> Option<CarrierFailure> {
        self.lock().closed
    }

    /// Where the first failure closed the mailbox.
    pub(super) fn closed_site(&self) -> Option<ClosedSite> {
        self.lock().closed_site
    }

    fn transition_refresh(
        &self,
        generation: u64,
        from: PendingRefreshStage,
        to: PendingRefreshStage,
    ) -> Result<MutationResult, MailboxClosed> {
        let mut state = self.lock();
        Self::ensure_open(&state)?;
        match state.refresh_flight {
            Some(flight) if flight.generation == generation && flight.stage == from => {
                state.refresh_flight = Some(RefreshFlight {
                    generation,
                    stage: to,
                });
                state.changes.note();
                Ok(MutationResult::Applied)
            }
            Some(flight) if generation < flight.generation => Ok(MutationResult::Stale),
            None if generation <= state.refresh_generation => Ok(MutationResult::Stale),
            Some(_) | None => Err(self.close_locked(&mut state, CarrierFailure::Protocol)),
        }
    }

    fn execution_fence_locked(state: &MailboxState, lease: &CommandLease) -> ExecutionFence {
        let lease_current = state.active_lease == Some(lease.active_lease());
        let barrier = state
            .queue
            .iter()
            .find_map(|record| record.command.barrier());
        ExecutionFence {
            desired: state.desired.fence(),
            barrier,
            lease_current,
        }
    }

    fn forward_event_deadline_locked(
        state: &MailboxState,
        deadline: EventDeadline,
        anchor_serial: Option<u64>,
    ) -> EventDeadline {
        let EventDeadline::Forward(cutoff) = deadline else {
            return deadline;
        };
        let effective_cutoff = state
            .queue
            .iter()
            .filter(|record| anchor_serial.is_none_or(|serial| record.serial > serial))
            .filter_map(|record| record.command.barrier())
            .map(BarrierFence::forward_cutoff)
            .fold(cutoff, Instant::min);
        EventDeadline::Forward(effective_cutoff)
    }

    fn allocate_poll_key_locked(
        &self,
        state: &mut MailboxState,
        key: PaneRef,
    ) -> Result<PollKey, MailboxClosed> {
        let Some(serial) = state.next_command_serial.checked_add(1) else {
            return Err(self.close_locked(state, CarrierFailure::IdentityExhausted));
        };
        state.next_command_serial = serial;
        Ok(PollKey::new(serial, key))
    }

    fn abandon_stale_poll_locked(
        &self,
        state: &mut MailboxState,
    ) -> Result<Option<PaneKey>, CarrierFailure> {
        let event = match &state.event {
            EventCell::Event(event) => match &**event {
                WorkerEvent::PollResult { poll_key, .. } => Some(poll_key),
                _ => None,
            },
            _ => None,
        };
        let causal = match &state.causal {
            CausalCell::Awaiting(poll_key) | CausalCell::Settled(poll_key, _) => Some(poll_key),
            CausalCell::Empty => None,
        };
        if event.is_some() && event != causal {
            return Err(CarrierFailure::Protocol);
        }
        let discarded = event
            .or(causal)
            .filter(|poll| !state.desired.admits(poll.pane_ref()))
            .map(|poll| poll.pane().clone());
        if discarded.is_some() {
            if event.is_some() {
                Self::clear_event_locked(state);
            }
            state.causal = CausalCell::Empty;
        }
        Ok(discarded)
    }

    fn publish_desired_locked(
        state: &mut MailboxState,
        key: PaneKey,
        landing: FocusLanding,
    ) -> Result<(), CarrierFailure> {
        let Some(current) = state.desired.key() else {
            return Err(CarrierFailure::Protocol);
        };
        if &key == current {
            return Ok(());
        }
        if key.anchor().generation() < current.anchor().generation() {
            return Ok(());
        }
        if key.anchor() == current.anchor() {
            // Local panel focus move inside one epoch: a live viewer must be an
            // admitted pane incarnation, and an unbound member, which owns no
            // incarnation, must not be one. A terminal its machine stopped holds
            // no viewer either way.
            let admitted = match &state.desired {
                MailboxMembership::Live { panes, .. } => {
                    panes.iter().any(|pane| pane.pane() == &key)
                }
                MailboxMembership::AwaitingBootstrap => false,
            };
            let consistent = match landing {
                FocusLanding::Viewer => admitted,
                FocusLanding::Unbound => !admitted,
                FocusLanding::Stopped => true,
            };
            if !consistent {
                return Err(CarrierFailure::Protocol);
            }
        } else if key.anchor().generation() == current.anchor().generation()
            || key.anchor().generation() > state.attachment_generation
        {
            return Err(CarrierFailure::Protocol);
        }
        // The pane set belongs to the anchor's epoch: a same-anchor focus move
        // keeps the admitted incarnations, while a generation change retires
        // them — the next reconcile snapshot rebuilds the set.
        let same_anchor = key.anchor() == current.anchor();
        let panes = if same_anchor {
            match &state.desired {
                MailboxMembership::Live { panes, .. } => panes.clone(),
                MailboxMembership::AwaitingBootstrap => Vec::new(),
            }
        } else {
            Vec::new()
        };
        state.desired = MailboxMembership::Live {
            desired: Some(key),
            panes,
            companions: state.desired.companions(),
        };
        Ok(())
    }

    fn take_deposited_reply_locked(
        &self,
        state: &mut MailboxState,
        wait_key: &UiWaitKey,
    ) -> Result<Option<UiReply>, MailboxClosed> {
        match &state.event {
            EventCell::Reply(current, _) if current == wait_key => {
                let cell = std::mem::replace(&mut state.event, EventCell::Empty);
                let EventCell::Reply(_, reply) = cell else {
                    return Err(self.close_locked(state, CarrierFailure::Protocol));
                };
                state.event_wait_key = None;
                state.event_deadline = EventDeadline::Unbounded;
                state.event_anchor_serial = None;
                state.changes.note();
                Ok(Some(*reply))
            }
            EventCell::AwaitingUi(current) if current == wait_key => Ok(None),
            EventCell::Event(_) if state.event_wait_key.as_ref() == Some(wait_key) => Ok(None),
            EventCell::Reply(current, _) | EventCell::AwaitingUi(current)
                if wait_key.serial < current.serial =>
            {
                Ok(None)
            }
            EventCell::Event(_)
                if state
                    .event_wait_key
                    .as_ref()
                    .is_some_and(|current| wait_key.serial < current.serial) =>
            {
                Ok(None)
            }
            EventCell::ForwardExpired(current)
                if current == wait_key || wait_key.serial < current.serial =>
            {
                Ok(None)
            }
            EventCell::Event(event)
                if matches!(&**event, WorkerEvent::PollResult { .. })
                    && wait_key.serial <= state.next_ui_wait_serial =>
            {
                Ok(None)
            }
            EventCell::Empty if wait_key.serial <= state.next_ui_wait_serial => Ok(None),
            EventCell::Empty
            | EventCell::Event(_)
            | EventCell::Reply(_, _)
            | EventCell::AwaitingUi(_)
            | EventCell::ForwardExpired(_) => {
                Err(self.close_locked(state, CarrierFailure::Protocol))
            }
        }
    }

    fn ensure_event_before_locked(
        &self,
        state: &mut MailboxState,
        deadline: EventDeadline,
        observed_at: Instant,
        invalidate_current: bool,
    ) -> Result<(), EventError> {
        let Some(expires_at) = deadline.placement() else {
            return Ok(());
        };
        if observed_at < expires_at {
            return Ok(());
        }
        if matches!(deadline, EventDeadline::Forward(_)) {
            if invalidate_current {
                Self::expire_forward_event_locked(state);
                state.changes.note();
            }
            return Err(EventError::ForwardExpired);
        }
        Err(EventError::Closed(
            self.close_locked(state, CarrierFailure::Deadline),
        ))
    }

    /// Releases `state` and returns the wait for the event cell to change before `deadline`, as
    /// observed at `observed_at`; past it, a forward deadline expires and any other closes.
    fn wait_for_event_deadline_observed<'a>(
        &'a self,
        state: MutexGuard<'a, MailboxState>,
        deadline: EventDeadline,
        observed_at: Instant,
    ) -> Result<Change<'a>, EventError> {
        let Some(expires_at) = deadline.placement() else {
            return Ok(self.change_after(state, None));
        };
        if observed_at >= expires_at {
            let mut state = state;
            return if matches!(deadline, EventDeadline::Forward(_)) {
                Err(EventError::ForwardExpired)
            } else {
                Err(EventError::Closed(
                    self.close_locked(&mut state, CarrierFailure::Deadline),
                ))
            };
        }
        let remaining = expires_at.saturating_duration_since(observed_at);
        Ok(self.change_after(state, Some(remaining)))
    }

    fn clear_event_locked(state: &mut MailboxState) {
        if let EventCell::Event(event) = &state.event
            && let WorkerEvent::PollResult { poll_key, .. } = &**event
            && matches!(
                &state.causal,
                CausalCell::Awaiting(current) | CausalCell::Settled(current, _)
                    if current == poll_key
            )
        {
            state.causal = CausalCell::Empty;
        }
        state.event = EventCell::Empty;
        state.event_wait_key = None;
        state.event_deadline = EventDeadline::Unbounded;
        state.event_anchor_serial = None;
    }

    fn expire_forward_event_locked(state: &mut MailboxState) {
        if let EventCell::Event(event) = &state.event
            && matches!(&**event, WorkerEvent::PollResult { .. })
        {
            Self::clear_event_locked(state);
            return;
        }
        let wait_key = match &state.event {
            EventCell::Event(_) => state.event_wait_key.clone(),
            EventCell::AwaitingUi(wait_key) => Some(wait_key.clone()),
            EventCell::Empty | EventCell::Reply(_, _) | EventCell::ForwardExpired(_) => None,
        };
        let Some(wait_key) = wait_key else {
            Self::clear_event_locked(state);
            return;
        };
        state.event = EventCell::ForwardExpired(wait_key.clone());
        state.event_wait_key = Some(wait_key);
        state.event_deadline = EventDeadline::Unbounded;
        state.event_anchor_serial = None;
    }

    fn clear_poll_event_locked(state: &mut MailboxState, poll_key: &PollKey) {
        let exact = matches!(
            &state.event,
            EventCell::Event(event)
                if matches!(&**event, WorkerEvent::PollResult { poll_key: current, .. } if current == poll_key)
        );
        if exact {
            Self::clear_event_locked(state);
        }
    }

    fn ensure_open_for_admission<BuildError>(
        state: &MailboxState,
    ) -> Result<(), AdmissionError<BuildError>> {
        Self::ensure_open(state).map_err(AdmissionError::Closed)
    }

    fn ensure_bootstrapped_for_admission<BuildError>(
        state: &MailboxState,
    ) -> Result<(), AdmissionError<BuildError>> {
        if state.desired.awaiting_bootstrap() {
            Err(AdmissionError::BootstrapPending)
        } else {
            Ok(())
        }
    }

    fn ensure_open(state: &MailboxState) -> Result<(), MailboxClosed> {
        match state.closed {
            Some(failure) => Err(MailboxClosed { failure }),
            None => Ok(()),
        }
    }

    #[track_caller]
    fn close_locked(&self, state: &mut MailboxState, failure: CarrierFailure) -> MailboxClosed {
        if state.closed.is_none() {
            state.closed_site = Some(ClosedSite {
                location: Location::caller(),
                command: state.active_lease.map(|lease| lease.command),
            });
        }
        let failure = *state.closed.get_or_insert(failure);
        state.queue.clear();
        state.active_lease = None;
        state.event = EventCell::Empty;
        state.event_wait_key = None;
        state.event_deadline = EventDeadline::Unbounded;
        state.causal = CausalCell::Empty;
        state.refresh_flight = None;
        // Keep exact Rename handoff/result evidence until the current worker's join is settled.
        if !matches!(
            state.structural_mutation_pending,
            Some(StructuralMutationFlight::Rename(_) | StructuralMutationFlight::Setup(_))
        ) {
            state.structural_mutation_pending = None;
        }
        state.close_flight = None;
        state.close_reconciliation = None;
        state.changes.note();
        self.wake_ui();
        MailboxClosed { failure }
    }

    #[track_caller]
    fn close_admission<BuildError>(
        &self,
        state: &mut MailboxState,
        failure: CarrierFailure,
    ) -> AdmissionError<BuildError> {
        AdmissionError::Closed(self.close_locked(state, failure))
    }

    #[track_caller]
    fn close_protocol(&self, state: &mut MailboxState) -> EventError {
        EventError::Closed(self.close_locked(state, CarrierFailure::Protocol))
    }

    #[track_caller]
    fn close_identity_exhausted(&self, state: &mut MailboxState) -> EventError {
        EventError::Closed(self.close_locked(state, CarrierFailure::IdentityExhausted))
    }

    #[track_caller]
    fn close_deadline(&self, state: &mut MailboxState) -> EventError {
        EventError::Closed(self.close_locked(state, CarrierFailure::Deadline))
    }

    #[track_caller]
    fn close_failure(&self, state: &mut MailboxState, failure: CarrierFailure) -> EventError {
        EventError::Closed(self.close_locked(state, failure))
    }

    fn lock(&self) -> MutexGuard<'_, MailboxState> {
        self.state
            .lock()
            .unwrap_or_else(|poison| poison.into_inner())
    }

    fn lock_with_fresh_sample(
        &self,
        clock: &dyn MailboxClock,
    ) -> (MutexGuard<'_, MailboxState>, Instant) {
        loop {
            let observed_at = clock.now();
            match self.state.try_lock() {
                Ok(state) => return (state, observed_at),
                Err(TryLockError::Poisoned(poison)) => {
                    return (poison.into_inner(), observed_at);
                }
                Err(TryLockError::WouldBlock) => {
                    #[cfg(test)]
                    clock.after_mailbox_contention();
                    std::thread::yield_now();
                }
            }
        }
    }

    fn lock_before(
        &self,
        deadline: Instant,
        clock: &dyn MailboxClock,
    ) -> Option<(MutexGuard<'_, MailboxState>, Instant)> {
        loop {
            let observed_at = clock.now();
            if observed_at >= deadline {
                return None;
            }
            match self.state.try_lock() {
                Ok(state) => return Some((state, observed_at)),
                Err(TryLockError::Poisoned(poison)) => {
                    return Some((poison.into_inner(), observed_at));
                }
                Err(TryLockError::WouldBlock) => {
                    #[cfg(test)]
                    clock.after_mailbox_contention();
                    std::thread::yield_now();
                }
            }
        }
    }

    #[cfg(any(test, feature = "test-support"))]
    pub(super) fn await_condition_waiter_before(&self, wall_deadline: Instant) -> bool {
        while Instant::now() < wall_deadline {
            if self.waiting_threads.load(Ordering::SeqCst) != 0 {
                return true;
            }
            std::thread::yield_now();
        }
        self.waiting_threads.load(Ordering::SeqCst) != 0
    }

    #[cfg(any(test, feature = "test-support"))]
    pub(super) fn event_waiting_for_test(&self) -> bool {
        matches!(self.lock().event, EventCell::Event(_))
    }

    #[cfg(test)]
    /// Park before consuming an exact reply, whether it preceded the await or
    /// woke a suspended wait. Always release the mutex and revalidate after it.
    pub(super) fn pause_next_ui_reply_resume_for_test(&self) -> WorkerResumeCheckpoint<'_> {
        Self::arm_resume_checkpoint(&self.ui_reply_resume_checkpoint)
    }

    #[cfg(test)]
    pub(super) fn pause_next_causal_take_resume_for_test(&self) -> WorkerResumeCheckpoint<'_> {
        Self::arm_resume_checkpoint(&self.causal_take_resume_checkpoint)
    }

    #[cfg(test)]
    pub(super) fn pause_next_switch_snapshot_wait_for_test(&self) -> WorkerResumeCheckpoint<'_> {
        Self::arm_resume_checkpoint(&self.switch_snapshot_wait_checkpoint)
    }

    /// Arms the one-shot worker park inside `await_ui_reply_before`: after the worker
    /// locks or re-locks with a fresh clock sample it drops the mailbox mutex and parks until
    /// this guard is dropped, so the test can run the UI side of a forward-expiry boundary first.
    #[cfg(any(test, feature = "test-support"))]
    pub(super) fn pause_next_ui_reply_await_sample_for_test(&self) -> WorkerResumeCheckpoint<'_> {
        let checkpoint = Self::arm_resume_checkpoint(&self.ui_reply_await_sample_checkpoint);
        self.wake_waiters();
        checkpoint
    }

    /// Arms the one-shot UI park inside `deposit_ui_reply_before` at its clock sample: the
    /// deposit drops the mailbox mutex and waits until this guard is dropped, the worker
    /// closes the mailbox, or `UI_REPLY_DEPOSIT_SAMPLE_BOUND` elapses — letting the worker
    /// side of a forward-expiry boundary run first within the same logical tick.
    #[cfg(any(test, feature = "test-support"))]
    pub(super) fn pause_next_ui_reply_deposit_for_test(&self) -> WorkerResumeCheckpoint<'_> {
        Self::arm_resume_checkpoint(&self.ui_reply_deposit_sample_checkpoint)
    }

    #[cfg(test)]
    pub(super) fn stop_at_switch_snapshot_wait_for_test(&self) {
        Self::stop_at_resume_checkpoint(&self.switch_snapshot_wait_checkpoint);
    }

    #[cfg(any(test, feature = "test-support"))]
    fn arm_resume_checkpoint(checkpoint: &AtomicUsize) -> WorkerResumeCheckpoint<'_> {
        assert_eq!(
            checkpoint.compare_exchange(0, 1, Ordering::SeqCst, Ordering::SeqCst),
            Ok(0),
            "only one worker resume checkpoint may be armed"
        );
        WorkerResumeCheckpoint { checkpoint }
    }

    #[cfg(test)]
    fn stop_at_ui_reply_resume_checkpoint(&self) {
        Self::stop_at_resume_checkpoint(&self.ui_reply_resume_checkpoint);
    }

    /// `pause_next_ui_reply_await_sample_for_test` hook, entered after each lock with a fresh
    /// clock sample inside `await_ui_reply_before_using`. When armed it drops the guard, parks
    /// until the test releases it, and re-locks with a fresh sample.
    #[cfg(any(test, feature = "test-support"))]
    fn hold_at_ui_reply_await_sample<'a>(
        &'a self,
        state: MutexGuard<'a, MailboxState>,
        observed_at: Instant,
        clock: &dyn MailboxClock,
    ) -> (MutexGuard<'a, MailboxState>, Instant) {
        if self.ui_reply_await_sample_checkpoint.load(Ordering::SeqCst) != 1 {
            return (state, observed_at);
        }
        drop(state);
        Self::stop_at_resume_checkpoint(&self.ui_reply_await_sample_checkpoint);
        self.lock_with_fresh_sample(clock)
    }

    /// `pause_next_ui_reply_deposit_for_test` hook, entered right after the deposit clock
    /// sample inside `deposit_ui_reply_before_using`. When armed it drops the just-acquired
    /// mailbox guard, marks the sample reached, and spins outside the mutex until the guard
    /// is dropped, the worker closes the mailbox — a worker-originated close must resume the
    /// same deposit so it observes `Closed` — or the wall bound elapses. The resumed deposit
    /// re-locks and re-samples, so no state observed before the pause is reused.
    #[cfg(any(test, feature = "test-support"))]
    fn hold_at_ui_reply_deposit_sample<'a>(
        &'a self,
        state: MutexGuard<'a, MailboxState>,
        observed_at: Instant,
        clock: &dyn MailboxClock,
    ) -> (MutexGuard<'a, MailboxState>, Instant) {
        if self
            .ui_reply_deposit_sample_checkpoint
            .load(Ordering::SeqCst)
            != 1
        {
            return (state, observed_at);
        }
        drop(state);
        if self
            .ui_reply_deposit_sample_checkpoint
            .compare_exchange(1, 2, Ordering::SeqCst, Ordering::SeqCst)
            .is_ok()
        {
            self.lock().changes.note();
            let bound = Instant::now() + UI_REPLY_DEPOSIT_SAMPLE_BOUND;
            while self
                .ui_reply_deposit_sample_checkpoint
                .load(Ordering::SeqCst)
                == 2
                && self.lock().closed.is_none()
                && Instant::now() < bound
            {
                std::thread::yield_now();
            }
        }
        self.lock_with_fresh_sample(clock)
    }

    #[cfg(any(test, feature = "test-support"))]
    fn stop_at_resume_checkpoint(checkpoint: &AtomicUsize) {
        if checkpoint
            .compare_exchange(1, 2, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return;
        }
        while checkpoint.load(Ordering::SeqCst) == 2 {
            std::thread::yield_now();
        }
    }

    #[cfg(test)]
    pub(super) fn cursors(&self) -> (u64, u64, u128) {
        let state = self.lock();
        (
            state.attachment_generation,
            state.refresh_generation,
            state.identity_cursor,
        )
    }

    #[cfg(test)]
    pub(super) fn switch_anchor_invalidation_for_test(
        &self,
    ) -> Option<(AttachmentKey, AttachmentKey)> {
        self.lock().switch_anchor_invalidation.as_ref().map(|fact| {
            (
                fact.marker.anchor().clone(),
                fact.discarded.anchor().clone(),
            )
        })
    }

    #[cfg(test)]
    pub(super) fn cells(&self) -> (&'static str, &'static str) {
        let state = self.lock();
        let event = match state.event {
            EventCell::Empty => "empty",
            EventCell::Event(_) => "event",
            EventCell::AwaitingUi(_) => "awaiting-ui",
            EventCell::Reply(_, _) => "reply",
            EventCell::ForwardExpired(_) => "forward-expired",
        };
        let causal = match state.causal {
            CausalCell::Empty => "empty",
            CausalCell::Awaiting(_) => "awaiting",
            CausalCell::Settled(_, _) => "settled",
        };
        (event, causal)
    }
}

fn obcs_identity_candidate(cursor: u128) -> Option<(u128, RequestId)> {
    let next = cursor.checked_add(1)?;
    let request_id = RequestId::parse(&format!("{next:032x}")).ok()?;
    Some((next, request_id))
}

fn workbench_identity_candidate(cursor: u128) -> Option<(u128, WorkbenchRequestId)> {
    let next = cursor.checked_add(1)?;
    let request_id = WorkbenchRequestId::parse(&format!("{next:032x}")).ok()?;
    Some((next, request_id))
}

#[cfg(test)]
mod tests;
