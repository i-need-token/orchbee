//! Owns Client close confirmation presentation and retained status records across Tab, Panel and
//! Workspace closure. It follows each close the Server continues by itself to its end, without
//! deciding physical disposal or implicitly replaying an unknown close.

use super::{AttachmentKey, PaneKey, WorkbenchClientNotice};
use crate::localization::CloseImpact;
use crate::tui_presentation::{GeometrySettlement, PresentationPhase};
use crate::workbench_projection::ClientTerminalBinding;
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::exchange::{
    WorkbenchPanelCloseAccepted, WorkbenchTabCloseAccepted,
};
use orchbee_workbench_protocol::{
    SessionId, WorkbenchLabel, WorkbenchPanelId, WorkbenchRequestId, WorkbenchRevision,
    WorkbenchTabCloseAttemptGeneration, WorkbenchTabClosePublicationReason,
    WorkbenchTabCloseStatus, WorkbenchTabId, WorkbenchTerminalContextId,
};
use std::time::Duration;

mod flight;
mod reconciliation;
mod set;
#[cfg(test)]
pub(crate) use flight::CloseReadMode;
pub use flight::CloseWorkerReturn;
pub(crate) use flight::{CloseOperation, CloseOperationKind, CloseResult, PendingCloseResult};
pub(crate) use reconciliation::CloseLeaseAcknowledgement;
pub(super) use reconciliation::PreparedCloseConsumption;
pub(crate) use reconciliation::{
    CloseReconciliationMarker, CloseReconciliationOrigin, DefinitiveClosedAttachment,
};
pub(crate) use set::CloseSetCapture;
pub(crate) use set::CloseSetStatus;
pub(crate) use set::{CloseSetKind, CloseSetScope, close_set_targets};

pub(crate) const MAXIMUM_CLOSE_RECORDS: usize = 256;
const DISPOSED_AUTO_ADMISSIONS: u8 = 32;
/// The Tab leaving its strip reports an ordinary close, so a progressing close stays off the status
/// line this long after its submission. A real PowerShell Tab closes within about 0.15 s; this
/// leaves room for a slower shell, so the indication appears only for a close that is really slow,
/// such as one waiting out the Server's five-second grace.
const CLOSE_PENDING_DELAY: Duration = Duration::from_secs(1);

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct CloseConfirmationToken(u64);

impl CloseConfirmationToken {
    #[cfg(test)]
    pub(crate) const fn for_test(value: u64) -> Self {
        Self(value)
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct CloseStatusToken(u64);

pub(crate) use crate::localization::CloseStatusKind;

/// What one retained close ends: a Tab, a Panel in a split, or a child terminal.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct CloseTarget {
    session_id: SessionId,
    terminal_context_id: WorkbenchTerminalContextId,
    tab_id: WorkbenchTabId,
    panel_id: Option<WorkbenchPanelId>,
    child: Option<orchbee_workbench_protocol::TerminalPresentationId>,
}

impl CloseTarget {
    pub(crate) const fn new(
        session_id: SessionId,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
    ) -> Self {
        Self {
            session_id,
            terminal_context_id,
            tab_id,
            panel_id: None,
            child: None,
        }
    }

    /// The close of one Panel that leaves its Tab's split, not the Tab.
    pub(crate) const fn panel(
        session_id: SessionId,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
    ) -> Self {
        Self {
            session_id,
            terminal_context_id,
            tab_id,
            panel_id: Some(panel_id),
            child: None,
        }
    }

    pub(crate) const fn session_id(&self) -> &SessionId {
        &self.session_id
    }
    pub(crate) const fn terminal_context_id(&self) -> &WorkbenchTerminalContextId {
        &self.terminal_context_id
    }
    pub(crate) const fn tab_id(&self) -> &WorkbenchTabId {
        &self.tab_id
    }
    pub(super) const fn child(
        &self,
    ) -> Option<&orchbee_workbench_protocol::TerminalPresentationId> {
        self.child.as_ref()
    }

    pub(crate) const fn panel_id(&self) -> Option<&WorkbenchPanelId> {
        self.panel_id.as_ref()
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CloseFlightKey {
    request_id: WorkbenchRequestId,
    target: CloseTarget,
}

impl CloseFlightKey {
    pub(crate) const fn new(request_id: WorkbenchRequestId, target: CloseTarget) -> Self {
        Self { request_id, target }
    }
    pub(crate) const fn request_id(&self) -> &WorkbenchRequestId {
        &self.request_id
    }
    pub(crate) const fn target(&self) -> &CloseTarget {
        &self.target
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct CloseSelection {
    target: CloseTarget,
    label: WorkbenchLabel,
    binding: Option<ClientTerminalBinding>,
    attachment: Option<AttachmentKey>,
    base_revision: WorkbenchRevision,
}

impl CloseSelection {
    pub(crate) fn new(
        target: CloseTarget,
        label: WorkbenchLabel,
        binding: impl Into<Option<ClientTerminalBinding>>,
        attachment: Option<AttachmentKey>,
        base_revision: WorkbenchRevision,
    ) -> Self {
        Self {
            target,
            label,
            binding: binding.into(),
            attachment,
            base_revision,
        }
    }
    pub(crate) const fn target(&self) -> &CloseTarget {
        &self.target
    }
    pub(crate) const fn base_revision(&self) -> WorkbenchRevision {
        self.base_revision
    }

    pub(crate) const fn binding(&self) -> Option<&ClientTerminalBinding> {
        self.binding.as_ref()
    }

    pub(crate) const fn attachment(&self) -> Option<&AttachmentKey> {
        self.attachment.as_ref()
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum CloseIntent {
    Close(Box<CloseSelection>),
    Set(Box<CloseSetCapture>),
}

impl CloseIntent {
    pub(crate) fn selection(&self) -> &CloseSelection {
        match self {
            Self::Close(selection) => selection,
            Self::Set(capture) => capture.first(),
        }
    }
}

struct CloseConfirmation {
    token: CloseConfirmationToken,
    intent: CloseIntent,
    presentation: PresentationPhase,
    shown: bool,
}

struct CloseRecord {
    selection: CloseSelection,
    operation: Option<WorkbenchRequestId>,
    accepted_revision: Option<WorkbenchRevision>,
    generation: Option<WorkbenchTabCloseAttemptGeneration>,
    status: Option<WorkbenchTabCloseStatus>,
    disposed: bool,
    closed_revision: Option<WorkbenchRevision>,
    uncertain: bool,
    uncertain_exchange: Option<CloseOperation>,
    unavailable: bool,
    /// Set when an exchange ends in a request-scoped unknown outcome: an Ambiguous Close
    /// submission, conditional or not (a lost worker synthesizes one too), or an observation that
    /// failed as the Client saw it. The shown Tab stays interactive until keypress. Typed Server
    /// answers never set it.
    request_scoped_unknown: bool,
    disposed_auto_admissions: u8,
    status_token: Option<CloseStatusToken>,
    displayed: bool,
    report_dismissed: bool,
    submitted_at: Instant,
    /// The pending delay passed, or this record already reached the status line. It stays there,
    /// so a recovered read never turns a reported close silent again.
    announced: bool,
    initial_read_pending: bool,
    reconciliation: Option<reconciliation::RetainedReconciliation>,
}

impl CloseRecord {
    fn new(selection: CloseSelection, submitted_at: Instant) -> Self {
        Self {
            selection,
            operation: None,
            accepted_revision: None,
            generation: None,
            status: None,
            disposed: false,
            closed_revision: None,
            uncertain: false,
            uncertain_exchange: None,
            unavailable: false,
            request_scoped_unknown: false,
            disposed_auto_admissions: 0,
            status_token: None,
            displayed: false,
            report_dismissed: false,
            submitted_at,
            announced: false,
            initial_read_pending: false,
            reconciliation: None,
        }
    }

    /// Whether the status line reports this close: every failure, unknown and recovery at once,
    /// and a close still progressing normally only after the pending delay. A stopped close closed
    /// again waits for its first read as a new one does: its Tab stays, and its report returns only
    /// should that read find it still stopped.
    fn announced(&self) -> bool {
        (self.announced || (!self.initial_read_pending && self.stopped())) && !self.report_dismissed
    }

    /// Whether the close is on its ordinary way out: submitted, accepted, closing or closed, with
    /// no failure, unknown outcome or lost observation.
    fn progressing(&self) -> bool {
        match &self.status {
            None
            | Some(
                WorkbenchTabCloseStatus::Closing { .. } | WorkbenchTabCloseStatus::Closed { .. },
            ) => true,
            Some(WorkbenchTabCloseStatus::DisposedAwaitingPublication { .. }) => {
                self.bounded_disposed_observation()
            }
            Some(
                WorkbenchTabCloseStatus::CleanupBlocked { .. }
                | WorkbenchTabCloseStatus::OutcomeUnknown { .. },
            ) => false,
        }
    }

    /// Whether the close stopped on its way: the Server gave up on it, its outcome is unknown, or
    /// its observation was lost. While the Server still retries or renews a close by itself it
    /// reads `closing`, so any other status is final. What it removes shows again with its report.
    fn stopped(&self) -> bool {
        self.unavailable || self.uncertain || !self.progressing()
    }

    /// Restarts the follow of a stopped close submitted or accepted again: unreported for the
    /// pending delay from `submitted_at`, what it removes still shown, until its first read finds
    /// the close on its way again or still stopped.
    fn restart_follow(&mut self, submitted_at: Instant) {
        self.submitted_at = submitted_at;
        self.announced = false;
        self.initial_read_pending = true;
        self.displayed = false;
        self.report_dismissed = false;
        self.request_scoped_unknown = false;
    }

    /// Whether this is a stopped close closed again that waits for its first read.
    fn restarted_awaiting_read(&self) -> bool {
        self.initial_read_pending && self.stopped()
    }

    fn leaving(&self, tab_id: &WorkbenchTabId) -> bool {
        self.selection.target.panel_id.is_none()
            && self.selection.target.tab_id() == tab_id
            && !self.stopped()
    }

    fn bounded_disposed_observation(&self) -> bool {
        matches!(
            self.status,
            Some(WorkbenchTabCloseStatus::DisposedAwaitingPublication {
                reason: WorkbenchTabClosePublicationReason::TargetCleanupPending
                    | WorkbenchTabClosePublicationReason::Preparing,
                resumable: false,
            })
        )
    }

    fn kind(&self) -> CloseStatusKind {
        match self.status {
            None => CloseStatusKind::AwaitingStatus,
            Some(WorkbenchTabCloseStatus::Closing { .. }) => CloseStatusKind::Closing,
            Some(WorkbenchTabCloseStatus::CleanupBlocked { .. }) => CloseStatusKind::CleanupBlocked,
            Some(WorkbenchTabCloseStatus::OutcomeUnknown { .. }) => CloseStatusKind::OutcomeUnknown,
            Some(WorkbenchTabCloseStatus::DisposedAwaitingPublication { .. }) => {
                CloseStatusKind::DisposedAwaitingPublication
            }
            Some(WorkbenchTabCloseStatus::Closed { .. }) => CloseStatusKind::Closed,
        }
    }
}

#[derive(Clone, Copy)]
pub(crate) struct CloseStatusView<'a> {
    record: &'a CloseRecord,
    token: CloseStatusToken,
}

impl<'a> CloseStatusView<'a> {
    pub(crate) const fn token(self) -> CloseStatusToken {
        self.token
    }
    pub(crate) fn target_label(self) -> &'a str {
        self.record.selection.label.as_str()
    }
    pub(crate) fn target_tab_id(self) -> &'a WorkbenchTabId {
        &self.record.selection.target.tab_id
    }
    pub(crate) fn status(self) -> CloseStatusKind {
        self.record.kind()
    }
    /// Whether the close ended without removing what it closes, which then shows again.
    pub(crate) fn stopped(self) -> bool {
        self.record.stopped()
    }
    pub(crate) fn observation_paused(self) -> bool {
        self.record.bounded_disposed_observation()
            && self.record.disposed_auto_admissions == DISPOSED_AUTO_ADMISSIONS
    }
    pub(crate) const fn unavailable(self) -> bool {
        self.record.unavailable
    }
    /// Whether this close ends one Panel of a split, which the status names instead of a Tab.
    pub(crate) const fn panel(self) -> bool {
        self.record.selection.target.panel_id.is_some()
    }
}

pub(crate) struct CloseConfirmationView<'a> {
    confirmation: &'a CloseConfirmation,
}

impl<'a> CloseConfirmationView<'a> {
    pub(crate) fn set(&self) -> Option<&'a CloseSetCapture> {
        match &self.confirmation.intent {
            CloseIntent::Set(capture) => Some(capture),
            _ => None,
        }
    }
    pub(crate) const fn token(&self) -> CloseConfirmationToken {
        self.confirmation.token
    }
    /// The exact Tabs this confirmation closes.
    fn tab_ids(&self) -> &'a [WorkbenchTabId] {
        match &self.confirmation.intent {
            CloseIntent::Set(capture) => capture.tabs(),
            CloseIntent::Close(selection) => std::slice::from_ref(&selection.target.tab_id),
        }
    }
    pub(crate) fn target_label(&self) -> &'a str {
        self.confirmation.intent.selection().label.as_str()
    }
    pub(crate) fn target_tab_id(&self) -> &'a WorkbenchTabId {
        &self.confirmation.intent.selection().target.tab_id
    }
    pub(crate) const fn interactive(&self) -> bool {
        self.confirmation.shown && self.confirmation.presentation.interactive()
    }
    pub(crate) const fn presentation(&self) -> PresentationPhase {
        self.confirmation.presentation
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum CloseStateError {
    Busy,
    NotDisplayed,
    StaleConfirmation,
    UnknownTarget,
    OperationMismatch,
    GenerationRegression,
    FactRegression,
    RevisionMismatch,
}

#[derive(Default)]
enum CloseCarrier {
    #[default]
    Client,
    StatusOnly,
    MembershipRecoveryPending(Box<CloseReconciliationOrigin>),
}

#[derive(Default)]
pub(crate) struct CloseState {
    set: Option<set::TabSetFollow>,
    records: Vec<CloseRecord>,
    confirmation: Option<CloseConfirmation>,
    next_display_token: u64,
    pending: Option<CloseOperation>,
    completed_handoff: Option<PendingCloseResult>,
    last_read_admission: Option<orchbee_client_exchange::time::Instant>,
    /// A Workbench publication arrived while a close was retained. The Server publishes a closed
    /// Tab as it finishes, so the next status read goes out without waiting for `READ_INTERVAL`.
    publication_wake: bool,
    observation_cursor: usize,
    manual_pass: std::collections::VecDeque<CloseTarget>,
    carrier: CloseCarrier,
}

impl CloseState {
    /// No close work holds the membership of the Areas of Tabs `holds` names. Retained Panel
    /// closes between their reads are none, however many: each follows its own leaf, which a
    /// membership that no longer draws that leaf ends, so none holds navigation or structure. Nor
    /// is the close of a Tab in any other Area, as of one this window left while the close the
    /// Server accepted took its Tabs away.
    pub(super) fn permits_membership_of(
        &self,
        holds: impl Fn(&WorkbenchTerminalContextId) -> bool,
    ) -> bool {
        let held = |target: &CloseTarget| holds(&target.terminal_context_id);
        self.records.iter().all(|record| {
            !held(&record.selection.target)
                || record.selection.target.panel_id.is_some()
                || (record.reconciliation.is_none()
                    && record.closed_revision.is_none()
                    && (record.uncertain || record.request_scoped_unknown))
        }) && self.confirmation.is_none()
            && self
                .pending
                .as_ref()
                .is_none_or(|operation| !held(operation.key().target()))
            && self.completed_handoff.is_none()
            && self.manual_pass.iter().all(|target| !held(target))
            && matches!(self.carrier, CloseCarrier::Client)
    }

    /// Whether a Tab close or set for `ids` may open now without waiting on unrelated Tabs
    /// whose closes continue concurrently on the Server.
    pub(super) fn permits_tab_close_set(&self, ids: &[WorkbenchTabId]) -> bool {
        let overlaps_active = self.records.iter().any(|record| {
            !record.stopped()
                && record.selection.target.panel_id.is_none()
                && ids.contains(&record.selection.target.tab_id)
        });
        if overlaps_active {
            return false;
        }
        if let [single] = ids {
            let reuses_stopped_slot = self.records.iter().any(|record| {
                &record.selection.target.tab_id == single
                    && record.selection.target.panel_id.is_none()
                    && record.stopped()
            });
            return reuses_stopped_slot || self.records.len() < MAXIMUM_CLOSE_RECORDS;
        }
        true
    }

    fn token(&mut self) -> Option<u64> {
        self.next_display_token = self.next_display_token.checked_add(1)?;
        Some(self.next_display_token)
    }

    /// Whether this Tab has already left the Client's view: its close is progressing normally, or
    /// it is a member of a set the Server is closing, so the strip and navigation leave it out at
    /// once instead of when the Server's publication lands. A close that fails, turns unknown or
    /// loses its observation, and a set member left open, shows the Tab again with its report.
    pub(crate) fn tab_leaving(&self, tab_id: &WorkbenchTabId) -> bool {
        self.set_leaving(tab_id) || self.records.iter().any(|record| record.leaving(tab_id))
    }

    /// Whether this child terminal is leaving its Panel: the Server accepted its close, which is
    /// progressing normally. A close that stops shows the child again with its report.
    pub(super) fn child_leaving(
        &self,
        panel_id: &WorkbenchPanelId,
        child: &orchbee_workbench_protocol::TerminalPresentationId,
    ) -> bool {
        self.records.iter().any(|record| {
            let target = &record.selection.target;
            target.panel_id.as_ref() == Some(panel_id)
                && target.child.as_ref() == Some(child)
                && record.operation.is_some()
                && !record.stopped()
        })
    }

    /// Whether the Server accepted the close of this leaving Tab, so the selection may move off it.
    pub(crate) fn tab_close_accepted(&self, tab_id: &WorkbenchTabId) -> bool {
        self.set_leaving(tab_id)
            || self
                .records
                .iter()
                .any(|record| record.leaving(tab_id) && record.operation.is_some())
    }

    fn record_index(&self, target: &CloseTarget) -> Option<usize> {
        self.records
            .iter()
            .position(|record| record.selection.target == *target)
    }

    fn install_confirmation(&mut self, intent: CloseIntent) -> Result<(), CloseStateError> {
        let token = CloseConfirmationToken(self.token().ok_or(CloseStateError::Busy)?);
        self.confirmation = Some(CloseConfirmation {
            token,
            intent,
            presentation: PresentationPhase::Pending,
            shown: false,
        });
        Ok(())
    }

    pub(crate) fn open_confirmation(
        &mut self,
        selection: CloseSelection,
    ) -> Result<(), CloseStateError> {
        if self.confirmation.is_some() || self.pending.is_some() || self.set_active() {
            return Err(CloseStateError::Busy);
        }
        // A Tab with a retained close shows only once that close stopped. Closing it again is the
        // ordinary close, which the Server joins to the close it keeps.
        if let Some(index) = self.record_index(&selection.target) {
            if !self.records[index].stopped() {
                return Err(CloseStateError::Busy);
            }
        } else if self.records.len() == MAXIMUM_CLOSE_RECORDS {
            return Err(CloseStateError::Busy);
        }
        self.install_confirmation(CloseIntent::Close(Box::new(selection)))
    }

    pub(crate) fn cancel_confirmation(&mut self) {
        self.confirmation = None;
    }

    pub(crate) fn confirmation(&self) -> Option<CloseConfirmationView<'_>> {
        Some(CloseConfirmationView {
            confirmation: self.confirmation.as_ref()?,
        })
    }

    pub(crate) fn status(&self, target: &CloseTarget) -> Option<CloseStatusView<'_>> {
        let record = &self.records[self.record_index(target)?];
        Some(CloseStatusView {
            token: record.status_token?,
            record,
        })
    }

    fn latest_status(&self, admit: impl Fn(&CloseRecord) -> bool) -> Option<CloseStatusView<'_>> {
        self.records
            .iter()
            .filter(|record| admit(record))
            .filter_map(|record| {
                Some(CloseStatusView {
                    record,
                    token: record.status_token?,
                })
            })
            .max_by_key(|status| status.token.0)
    }

    pub(crate) fn invalidate_display(&mut self) {
        for record in &mut self.records {
            record.displayed = false;
        }
        if let Some(confirmation) = &mut self.confirmation {
            confirmation.shown = false;
        }
    }

    pub(crate) fn acknowledge_draw(
        &mut self,
        prompt: Option<CloseConfirmationToken>,
        status: Option<CloseStatusToken>,
    ) {
        for record in &mut self.records {
            record.displayed = status.is_some() && record.status_token == status;
            record.announced |= record.displayed;
        }
        if let Some(confirmation) = &mut self.confirmation {
            confirmation.shown = prompt == Some(confirmation.token);
            if confirmation.shown {
                confirmation.presentation.presented();
            }
        }
    }

    /// Lets the armed confirmation `token` close undrawn, for the one submission that follows at
    /// once; [`Self::invalidate_display`] takes it back when that submission cannot go out.
    fn waive_question(&mut self, token: CloseConfirmationToken) {
        if let Some(prompt) = &mut self.confirmation
            && prompt.token == token
        {
            prompt.shown = true;
        }
    }

    pub(crate) fn confirmed_intent(
        &self,
        token: CloseConfirmationToken,
    ) -> Result<CloseIntent, CloseStateError> {
        let prompt = self
            .confirmation
            .as_ref()
            .filter(|prompt| prompt.token == token && prompt.shown)
            .ok_or(CloseStateError::NotDisplayed)?;
        Ok(prompt.intent.clone())
    }

    /// Retains the close of `selection` from its submission. Submitted again over a close that
    /// stopped, the record restarts its follow: unreported for the pending delay from now, its Tab
    /// still shown, until its first read finds the close on its way again or still stopped.
    pub(crate) fn retain_submission(
        &mut self,
        selection: CloseSelection,
        submitted_at: Instant,
    ) -> Result<(), CloseStateError> {
        if let Some(index) = self.record_index(&selection.target) {
            let record = &mut self.records[index];
            if record.stopped() {
                record.restart_follow(submitted_at);
            }
            return Ok(());
        }
        if self.records.len() == MAXIMUM_CLOSE_RECORDS {
            return Err(CloseStateError::Busy);
        }
        self.records.push(CloseRecord::new(selection, submitted_at));
        Ok(())
    }

    /// Retains a close the Server accepted from a request this Client sent as a Panel action, and
    /// follows it from its first status read as a submitted Tab close is followed: the close of a
    /// Tab's last Panel as the close of that Tab, any other as the close of its Panel. A target
    /// whose retained close stopped restarts that record's follow, as a stopped Tab closed again
    /// does; a target whose retained close is still on its way keeps that record.
    fn retain_accepted(
        &mut self,
        selection: CloseSelection,
        accepted: &WorkbenchTabCloseAccepted,
        submitted_at: Instant,
    ) -> Result<(), CloseStateError> {
        if let Some(index) = self.record_index(&selection.target) {
            if !self.records[index].stopped() {
                return Err(CloseStateError::Busy);
            }
            self.record_acceptance(&selection.target, accepted)?;
            self.records[index].restart_follow(submitted_at);
            return Ok(());
        }
        if self.records.len() == MAXIMUM_CLOSE_RECORDS {
            return Err(CloseStateError::Busy);
        }
        let target = selection.target.clone();
        self.records.push(CloseRecord::new(selection, submitted_at));
        if let Err(error) = self.record_acceptance(&target, accepted) {
            self.records.pop();
            return Err(error);
        }
        if let Some(record) = self.records.last_mut() {
            record.initial_read_pending = true;
        }
        Ok(())
    }

    pub(crate) fn record_acceptance(
        &mut self,
        target: &CloseTarget,
        accepted: &WorkbenchTabCloseAccepted,
    ) -> Result<(), CloseStateError> {
        let index = self
            .record_index(target)
            .ok_or(CloseStateError::UnknownTarget)?;
        let record = &self.records[index];
        if accepted.terminal_context_id != target.terminal_context_id
            || accepted.tab_id != target.tab_id
            || record
                .operation
                .as_ref()
                .is_some_and(|operation| operation != &accepted.close_request_id)
        {
            return Err(CloseStateError::OperationMismatch);
        }
        if record
            .accepted_revision
            .is_some_and(|revision| revision != accepted.accepted_revision)
            || record
                .closed_revision
                .is_some_and(|revision| revision <= accepted.accepted_revision)
        {
            return Err(CloseStateError::RevisionMismatch);
        }
        let token = self.token().map(CloseStatusToken);
        let record = &mut self.records[index];
        record.operation = Some(accepted.close_request_id.clone());
        record.accepted_revision = Some(accepted.accepted_revision);
        record.uncertain = false;
        record.uncertain_exchange = None;
        record.request_scoped_unknown = false;
        record.status_token = token;
        record.displayed = false;
        record.report_dismissed = false;
        Ok(())
    }

    pub(crate) fn observe_available(
        &mut self,
        target: &CloseTarget,
        operation: WorkbenchRequestId,
        generation: WorkbenchTabCloseAttemptGeneration,
        status: WorkbenchTabCloseStatus,
    ) -> Result<(), CloseStateError> {
        let index = self
            .record_index(target)
            .ok_or(CloseStateError::UnknownTarget)?;
        let record = &self.records[index];
        if record
            .operation
            .as_ref()
            .is_some_and(|known| known != &operation)
        {
            return Err(CloseStateError::OperationMismatch);
        }
        if record.generation.is_some_and(|known| generation < known) {
            return Err(CloseStateError::GenerationRegression);
        }
        if record.closed_revision.is_some() && record.generation != Some(generation) {
            return Err(CloseStateError::FactRegression);
        }
        let disposed = matches!(
            status,
            WorkbenchTabCloseStatus::DisposedAwaitingPublication { .. }
                | WorkbenchTabCloseStatus::Closed { .. }
        );
        if record.disposed && !disposed {
            return Err(CloseStateError::FactRegression);
        }
        if matches!(
            record.status,
            Some(WorkbenchTabCloseStatus::OutcomeUnknown { .. })
        ) && (record.status.as_ref() != Some(&status) || record.generation != Some(generation))
        {
            return Err(CloseStateError::FactRegression);
        }
        let closed = match &status {
            WorkbenchTabCloseStatus::Closed { revision } => Some(*revision),
            WorkbenchTabCloseStatus::Closing { .. }
            | WorkbenchTabCloseStatus::CleanupBlocked { .. }
            | WorkbenchTabCloseStatus::OutcomeUnknown { .. }
            | WorkbenchTabCloseStatus::DisposedAwaitingPublication { .. } => None,
        };
        if record
            .closed_revision
            .is_some_and(|known| closed != Some(known))
            || closed.is_some_and(|revision| {
                record
                    .accepted_revision
                    .is_some_and(|accepted| revision <= accepted)
            })
        {
            return Err(CloseStateError::RevisionMismatch);
        }
        let token = self.token().map(CloseStatusToken);
        let record = &mut self.records[index];
        if record.generation.is_none_or(|known| generation > known) {
            record.disposed_auto_admissions = 0;
        }
        record.operation = Some(operation);
        record.generation = Some(generation);
        record.status = Some(status);
        record.disposed |= disposed;
        record.closed_revision = closed.or(record.closed_revision);
        record.uncertain = false;
        record.uncertain_exchange = None;
        record.unavailable = false;
        record.request_scoped_unknown = false;
        record.status_token = token;
        record.displayed = false;
        record.report_dismissed = false;
        Ok(())
    }

    /// Whether the retained close of this Panel stopped; `None` when none is retained.
    pub(super) fn panel_close_stopped(&self, target: &CloseTarget) -> Option<bool> {
        Some(self.records[self.record_index(target)?].stopped())
    }

    /// Ends the follow of every Panel close whose Panel `drawn` no longer holds: the publication
    /// that removed it settled the close. A read in flight keeps its record until it settles.
    pub(super) fn prune_departed_panel_closes(&mut self, drawn: impl Fn(&CloseTarget) -> bool) {
        let pending = self
            .pending
            .as_ref()
            .map(|operation| operation.key().target().clone());
        let departed = |target: &CloseTarget| {
            target.panel_id.is_some() && !drawn(target) && pending.as_ref() != Some(target)
        };
        self.records
            .retain(|record| !departed(&record.selection.target));
        self.manual_pass.retain(|target| !departed(target));
    }

    pub(crate) fn charge_disposed_auto_admission(
        &mut self,
        target: &CloseTarget,
    ) -> Result<(), CloseStateError> {
        let index = self
            .record_index(target)
            .ok_or(CloseStateError::UnknownTarget)?;
        let record = &mut self.records[index];
        if !record.bounded_disposed_observation()
            || record.disposed_auto_admissions == DISPOSED_AUTO_ADMISSIONS
        {
            return Err(CloseStateError::Busy);
        }
        record.disposed_auto_admissions += 1;
        Ok(())
    }

    /// An observation the Server could not make, as the Client saw it: its report shows again.
    pub(crate) fn live_observation_failed(&mut self, target: &CloseTarget) {
        if let Some(index) = self.record_index(target) {
            self.records[index].request_scoped_unknown = true;
        }
        self.observation_failed(target);
    }

    pub(crate) fn observation_failed(&mut self, target: &CloseTarget) {
        if let Some(index) = self.record_index(target) {
            let record = &mut self.records[index];
            record.unavailable = true;
            record.displayed = false;
            record.report_dismissed = false;
        }
        if self
            .confirmation
            .as_ref()
            .is_some_and(|prompt| prompt.intent.selection().target == *target)
        {
            self.confirmation = None;
        }
    }
}

impl super::WorkbenchClientState {
    /// Follows the accepted close of a Tab's last Panel as the close of that Tab, which it is on the
    /// Server: from this acceptance the Tab leaves the Client's view, the selection follows it, and
    /// its status reads and report are those of any accepted Tab close. A Tab whose retained close
    /// stopped restarts that close's follow; one whose close is still on its way keeps its record.
    pub(super) fn retain_last_panel_close(
        &mut self,
        accepted: &WorkbenchTabCloseAccepted,
        submitted_at: Instant,
    ) -> Result<(), CloseStateError> {
        if !matches!(self.close.carrier, CloseCarrier::Client) {
            return Err(CloseStateError::Busy);
        }
        let selection = self.close_set_selection(&accepted.tab_id)?;
        self.close
            .retain_accepted(selection, accepted, submitted_at)
    }

    /// Follows the accepted close of one Panel of several as the close of that Panel, by its
    /// operation: a read that sees it stop shows the Panel again with its report, and a completed
    /// close or the publication removing the Panel ends the follow. A Panel whose retained close
    /// stopped restarts that close's follow; one whose close is still on its way keeps its record.
    pub(super) fn retain_panel_close(
        &mut self,
        accepted: &WorkbenchPanelCloseAccepted,
        child: Option<&orchbee_workbench_protocol::TerminalPresentationId>,
        submitted_at: Instant,
    ) -> Result<(), CloseStateError> {
        if !matches!(self.close.carrier, CloseCarrier::Client) {
            return Err(CloseStateError::Busy);
        }
        let tab = self
            .cache
            .tab_index(&accepted.tab_id)
            .and_then(|index| self.cache.tabs().get(index))
            .ok_or(CloseStateError::UnknownTarget)?;
        let panel = tab
            .panel_index(&accepted.panel_id)
            .and_then(|index| tab.panel(index))
            .ok_or(CloseStateError::UnknownTarget)?;
        let (label, binding) = match child {
            Some(child) => {
                let member = panel
                    .presentation_index(child)
                    .and_then(|index| panel.presentation(index))
                    .ok_or(CloseStateError::UnknownTarget)?;
                (member.display_label(), member.binding())
            }
            None => {
                let shown = self
                    .shown_content(panel)
                    .ok_or(CloseStateError::UnknownTarget)?;
                (
                    shown.label().unwrap_or_default(),
                    shown
                        .member()
                        .and_then(crate::workbench_projection::ClientPresentation::binding),
                )
            }
        };
        let mut target = CloseTarget::panel(
            self.cache.session_id().clone(),
            accepted.terminal_context_id.clone(),
            accepted.tab_id.clone(),
            accepted.panel_id.clone(),
        );
        target.child = child.cloned();
        let selection = CloseSelection::new(
            target,
            WorkbenchLabel::parse(label).map_err(|_| CloseStateError::UnknownTarget)?,
            binding.cloned(),
            None,
            self.cache.revision(),
        );
        self.close.retain_accepted(
            selection,
            &WorkbenchTabCloseAccepted {
                close_request_id: accepted.close_request_id.clone(),
                terminal_context_id: accepted.terminal_context_id.clone(),
                tab_id: accepted.tab_id.clone(),
                accepted_revision: accepted.accepted_revision,
            },
            submitted_at,
        )
    }

    /// Ends the follow of each Panel close whose Panel the drawn membership no longer holds, and
    /// shows each leaving Panel again once its own close stopped. Runs after every settled close
    /// step.
    pub(super) fn settle_panel_close_follow(&mut self) {
        let cache = &self.cache;
        self.close
            .prune_departed_panel_closes(|target| panel_drawn(cache, target));
        self.reveal_stopped_panel_closes();
    }

    /// Whether this Tab has left the Client's view: its own close is progressing, alone or in a
    /// set, or every Panel it holds is leaving with its accepted close.
    pub(crate) fn tab_leaving(&self, tab_id: &WorkbenchTabId) -> bool {
        self.close.tab_leaving(tab_id) || self.every_panel_leaving(tab_id)
    }

    /// Whether the Tab at `index` is still in the Client's view, not leaving with its close.
    pub(crate) fn tab_shown(&self, index: usize) -> bool {
        self.cache
            .tabs()
            .get(index)
            .is_some_and(|tab| !self.tab_leaving(tab.tab_id()))
    }

    /// Where the selection goes once the Server accepts the selected Tab's close, alone or in a
    /// set, or the close of every Panel it holds: the next Tab still shown, else the previous one,
    /// the survivor the removal itself would select. The Panel then leaves at the next Tab's first
    /// frame instead of when the publication lands. There is none when every Tab leaves; the last
    /// removal then empties the Client. A set member left open, or a Tab one of whose Panel closes
    /// stopped, comes back unselected.
    pub(crate) fn leaving_selection_successor(&self) -> Option<usize> {
        let selected = self.active()?.index();
        let tab_id = self.cache.tabs().get(selected)?.tab_id();
        if !self.close.tab_close_accepted(tab_id) && !self.every_panel_leaving(tab_id) {
            return None;
        }
        (selected + 1..self.cache.tabs().len())
            .find(|index| self.tab_shown(*index))
            .or_else(|| (0..selected).rev().find(|index| self.tab_shown(*index)))
    }

    /// Whether the Server accepted the close of the selected Tab itself. Closing its last Panel
    /// alone does not count, so that close keeps the post-close landing.
    pub(crate) fn selected_tab_close_accepted(&self) -> bool {
        self.active()
            .and_then(|active| self.cache.tabs().get(active.index()))
            .is_some_and(|tab| self.close.tab_close_accepted(tab.tab_id()))
    }

    pub(super) fn close_confirmation_scope_available(&self) -> bool {
        matches!(self.close.carrier, CloseCarrier::Client)
            && self.pending_refresh.is_none()
            && self.pending_membership.is_none()
            && !self.rename_draft_blocks_structure()
            && !self.mutation_blocks_structure()
            && self.panel_close.confirmation().is_none()
            && matches!(
                self.phase,
                super::ClientPhase::Ready(_)
                    | super::ClientPhase::SelectedWithoutAttachment(_)
                    | super::ClientPhase::RetryableAttachUnavailable(_)
            )
    }

    fn close_confirmation_deciding(&self) -> bool {
        self.close.set_deciding()
            || self.close.pending.as_ref().is_some_and(|operation| {
                matches!(operation.kind(), CloseOperationKind::CloseIfIdle { .. })
            })
    }

    pub(crate) fn permits_held_close_scope(&self) -> bool {
        matches!(self.close.carrier, CloseCarrier::Client)
            && (self.close.confirmation.is_none() || self.close_confirmation_deciding())
            && (self.panel_close.confirmation().is_none()
                || self.panel_close_confirmation_deciding())
            && self.pending_membership.is_none()
            && !self.rename_draft_blocks_structure()
            && !self.setup_blocks_structure()
            && !self.workspace_close_blocks_structure()
            && !self.takeover_pending()
            && (self.pending_mutation.is_none() || self.panel_close_on_its_way())
            && matches!(
                self.phase,
                super::ClientPhase::Ready(_)
                    | super::ClientPhase::Switching(_)
                    | super::ClientPhase::SelectedWithoutAttachment(_)
                    | super::ClientPhase::RetryableAttachUnavailable(_)
            )
    }

    /// Whether a close initiation only waits for an active close set, refresh, recovery fence,
    /// leaving selection, a Panel close the Server has yet to answer, or (when idle-close needs the
    /// worker slot) an in-flight close exchange.
    pub(crate) fn close_wait_pending(&self, wait_for_close_slot: bool) -> bool {
        self.permits_held_close_scope()
            && (self.pending_refresh.is_some()
                || self.leaving_selection_successor().is_some()
                || self.recovery_fences(super::recovery_fence::RecoveryFence::Mutation)
                || self.close.set_active()
                || self.panel_close_on_its_way()
                || (wait_for_close_slot
                    && (self.close.pending.is_some() || self.close_confirmation_deciding())))
    }

    /// Whether `ids` may open now or wait behind transient settling instead of failing immediately.
    pub(crate) fn can_hold_close_set(&self, ids: &[WorkbenchTabId]) -> bool {
        !ids.is_empty() && self.permits_held_close_scope() && self.close.permits_tab_close_set(ids)
    }

    /// Whether a Tab close for the focused Tab may open or wait behind transient settling.
    pub(crate) fn can_hold_tab_close_confirmation(&self) -> bool {
        if !self.permits_held_close_scope() {
            return false;
        }
        if matches!(self.phase, super::ClientPhase::Switching(_)) {
            return true;
        }
        let Some(selected) = self.active() else {
            return false;
        };
        let Some(tab) = self.cache.tabs().get(selected.index()) else {
            return false;
        };
        self.close
            .permits_tab_close_set(std::slice::from_ref(tab.tab_id()))
    }

    /// Whether a Panel close for the focused Panel may open or wait behind transient settling.
    pub(crate) fn can_hold_panel_close_confirmation(&self) -> bool {
        if !self.permits_held_close_scope() {
            return false;
        }
        if matches!(self.phase, super::ClientPhase::Switching(_)) {
            return true;
        }
        let Some(selected) = self.active() else {
            return false;
        };
        let Some(terminal_context_id) = self.cache.terminal_context_id() else {
            return false;
        };
        let Some(tab) = self.cache.tabs().get(selected.index()) else {
            return false;
        };
        let Some(panel_id) = tab
            .panel(selected.panel_index())
            .map(crate::workbench_projection::ClientPanel::panel_id)
        else {
            return false;
        };
        let target = CloseTarget::panel(
            self.cache.session_id().clone(),
            terminal_context_id.clone(),
            tab.tab_id().clone(),
            panel_id.clone(),
        );
        let stopped = self.close.panel_close_stopped(&target);
        stopped != Some(false)
            && (stopped == Some(true) || self.close.records.len() < MAXIMUM_CLOSE_RECORDS)
    }

    /// Whether a refused close initiation belongs to an active Client and should report `LocalBusy`.
    pub(crate) fn reports_close_busy_notice(&self) -> bool {
        matches!(self.close.carrier, CloseCarrier::Client)
            && !matches!(
                self.phase,
                super::ClientPhase::Retired(_)
                    | super::ClientPhase::Empty
                    | super::ClientPhase::Starting(_)
            )
    }

    pub(crate) fn open_close_confirmation(&mut self) -> Result<(), CloseStateError> {
        if !self.close_confirmation_scope_available() {
            return Err(CloseStateError::Busy);
        }
        let selected = self.active().ok_or(CloseStateError::Busy)?;
        let tab = self
            .cache
            .tabs()
            .get(selected.index())
            .ok_or(CloseStateError::UnknownTarget)?;
        let panel = tab
            .panel(selected.panel_index())
            .ok_or(CloseStateError::UnknownTarget)?;
        let target = CloseTarget::new(
            self.cache.session_id().clone(),
            self.cache
                .terminal_context_id()
                .ok_or(CloseStateError::UnknownTarget)?
                .clone(),
            tab.tab_id().clone(),
        );
        let selection = CloseSelection::new(
            target,
            WorkbenchLabel::parse(&tab.display_label(selected.index()))
                .map_err(|_| CloseStateError::UnknownTarget)?,
            self.selected_presentation(panel)
                .and_then(crate::workbench_projection::ClientPresentation::binding)
                .cloned(),
            self.desired.as_ref().map(|key| key.anchor().clone()),
            self.cache.revision(),
        );
        self.close.open_confirmation(selection)
    }

    pub(crate) fn cancel_close_confirmation(&mut self) {
        self.close.cancel_confirmation();
    }

    /// Lets the armed Close go out undrawn, as the person's settings ask for no question.
    pub(crate) fn waive_close_question(&mut self, token: CloseConfirmationToken) {
        self.close.waive_question(token);
    }

    pub(crate) fn invalidate_close_display(&mut self) {
        self.close.invalidate_display();
    }

    /// Announces each close still progressing at the end of its pending delay.
    pub(crate) fn settle_close_pending(&mut self, now: Instant) -> bool {
        let mut changed = false;
        for record in &mut self.close.records {
            if !record.announced() && now >= record.submitted_at + CLOSE_PENDING_DELAY {
                record.announced = true;
                changed = true;
            }
        }
        changed
    }

    pub(crate) fn close_pending_deadline(&self) -> Option<Instant> {
        self.close
            .records
            .iter()
            .filter(|record| !record.announced())
            .map(|record| record.submitted_at + CLOSE_PENDING_DELAY)
            .min()
    }

    /// The same frozen premise governs UI retirement, planning and mailbox admission.
    fn close_confirmation_current(&self, confirmation: &CloseConfirmation) -> bool {
        if let CloseIntent::Set(capture) = &confirmation.intent {
            return self.close_set_capture_current(capture);
        }
        if !matches!(self.close.carrier, CloseCarrier::Client) {
            return true;
        }
        let selection = confirmation.intent.selection();
        let Some(selected) = self.active() else {
            return false;
        };
        let Some(tab) = self.cache.tabs().get(selected.index()) else {
            return false;
        };
        let Some(panel) = tab.panel(selected.panel_index()) else {
            return false;
        };
        self.cache.session_id() == selection.target().session_id()
            && self.cache.terminal_context_id() == Some(selection.target().terminal_context_id())
            && self.cache.revision() == selection.base_revision()
            && tab.tab_id() == selection.target().tab_id()
            && self
                .selected_presentation(panel)
                .and_then(crate::workbench_projection::ClientPresentation::binding)
                == selection.binding()
            && self.desired.as_ref().map(PaneKey::anchor) == selection.attachment()
    }

    /// Whether the armed confirmation's frozen facts no longer match live
    /// state. Display flags are deliberately excluded — a transient
    /// not-yet-redrawn state is recoverable, a drifted identity is not.
    /// While the Server decides an if-idle set, the set owns its hidden
    /// confirmation: the Server's answer, or a resend's own check, settles it.
    fn close_confirmation_stale(&self) -> bool {
        let Some(confirmation) = &self.close.confirmation else {
            return false;
        };
        if self.close.set_deciding() {
            return false;
        }
        !self.close_confirmation_current(confirmation)
    }

    /// Settle armed close-family confirmations whose frozen premises no longer
    /// match live state: cancel them and post a bounded localized notice.
    /// Runs after every applied mutation and before any captured key is
    /// decided, so a stale capture never lingers armed swallowing input.
    pub(crate) fn settle_stale_close_confirmations(&mut self) -> bool {
        let mut settled = false;
        if self.close_confirmation_stale() {
            self.close.cancel_confirmation();
            self.set_notice(WorkbenchClientNotice::ConfirmationCancelled);
            settled = true;
        }
        if self.armed_panel_close_stale() {
            self.cancel_panel_close_confirmation();
            self.set_notice(WorkbenchClientNotice::ConfirmationCancelled);
            settled = true;
        }
        settled
    }

    /// Settles a geometry-blocked draw without conflating temporary suspension
    /// with cancellation. A new prompt is refused; an admitted prompt keeps its
    /// frozen target and can be presented again with the same token.
    pub(crate) fn settle_close_confirmation_not_presented(&mut self) -> Option<GeometrySettlement> {
        let confirmation = self.close.confirmation.as_mut()?;
        confirmation.shown = false;
        let settlement = confirmation.presentation.geometry_blocked();
        if settlement == GeometrySettlement::Refused {
            self.close.cancel_confirmation();
            self.set_notice(WorkbenchClientNotice::DialogRefused);
        }
        Some(settlement)
    }

    pub(crate) fn acknowledge_close_draw(
        &mut self,
        prompt: Option<CloseConfirmationToken>,
        status: Option<CloseStatusToken>,
    ) {
        self.close.acknowledge_draw(prompt, status);
    }
}

impl<'a> super::WorkbenchClientView<'a> {
    /// Whether closes are reported without a Tab list, which the navigator's refresh restores.
    pub(crate) const fn close_status_only(&self) -> bool {
        self.state.close_status_only()
    }
    pub(crate) fn close_set_status(&self) -> Option<CloseSetStatus> {
        self.state.close_set_display_status()
    }
    pub(crate) fn close_confirmation(&self) -> Option<CloseConfirmationView<'a>> {
        self.state.close.confirmation()
    }
    /// Whether the Server is deciding if the armed Close needs asking; its confirmation stays
    /// hidden until the answer.
    pub(crate) fn close_deciding(&self) -> bool {
        self.state.close.set_deciding()
            || self.state.close.pending.as_ref().is_some_and(|operation| {
                matches!(operation.kind(), CloseOperationKind::CloseIfIdle { .. })
            })
    }
    /// What `confirmation` ends, from the ends this Client observed.
    pub(crate) fn close_impact(
        &self,
        confirmation: &CloseConfirmationView<'a>,
        ends: super::ObservedEnds<'_>,
    ) -> CloseImpact {
        self.state.tabs_close_impact(confirmation.tab_ids(), ends)
    }
    /// The close a Client control request addresses, reported or not.
    pub(crate) fn close_status(&self) -> Option<CloseStatusView<'a>> {
        self.select_close_status(|_| true)
    }
    /// The close the status line reports now.
    pub(crate) fn announced_close_status(&self) -> Option<CloseStatusView<'a>> {
        self.select_close_status(CloseRecord::announced)
    }
    /// Whether the selected Tab, or its focused Panel, is closing unreported, so its terminal
    /// ending is no news.
    pub(crate) fn close_quiet_on_selected(&self) -> bool {
        let Some(selected) = self.state.active() else {
            return false;
        };
        let focus = self.state.focus_panel_id();
        self.state.close.records.iter().any(|record| {
            let target = &record.selection.target;
            target.tab_id() == selected.key().anchor().tab_id()
                && target
                    .panel_id
                    .as_ref()
                    .is_none_or(|panel| Some(panel) == focus)
                && !record.announced()
        })
    }
    fn select_close_status(
        &self,
        admit: impl Fn(&CloseRecord) -> bool,
    ) -> Option<CloseStatusView<'a>> {
        if let Some(status) = self
            .state
            .close
            .set
            .as_ref()
            .and_then(set::TabSetFollow::halted_target)
            .and_then(|target| self.state.close.status(target))
        {
            return Some(status);
        }
        if let Some(selected) = self.state.active() {
            let target = CloseTarget::new(
                self.state.cache.session_id().clone(),
                self.state.cache.terminal_context_id()?.clone(),
                selected.key().anchor().tab_id().clone(),
            );
            if let Some(status) = self
                .state
                .close
                .status(&target)
                .filter(|status| !status.record.report_dismissed && admit(status.record))
            {
                return Some(status);
            }
        }
        self.state
            .close
            .latest_status(|record| !record.report_dismissed && admit(record))
    }
}

impl super::WorkbenchClientState {
    pub(super) fn dismiss_unknown_outcome_closes(&mut self) {
        if matches!(self.phase, super::ClientPhase::Retired(_))
            || !matches!(self.close.carrier, CloseCarrier::Client)
        {
            return;
        }
        let pending = self
            .close
            .pending
            .as_ref()
            .map(|operation| operation.key().target().clone());
        let handed = self
            .close
            .completed_handoff
            .as_ref()
            .map(|receipt| receipt.operation().key().target().clone());
        let confirmation = self
            .close
            .confirmation
            .as_ref()
            .map(|prompt| prompt.intent.selection().target().clone());
        self.close.records.retain(|record| {
            let target = &record.selection.target;
            let settled_ambiguous = record.operation.is_none()
                && record.uncertain
                && record.reconciliation.is_none()
                && pending.as_ref() != Some(target)
                && handed.as_ref() != Some(target)
                && confirmation.as_ref() != Some(target)
                && !self.close.manual_pass.contains(target);
            !settled_ambiguous
        });
        for record in &mut self.close.records {
            if record.request_scoped_unknown && record.stopped() {
                record.report_dismissed = true;
            }
        }
        self.dismiss_lost_close_set_summary();
    }
}

/// Whether `tabs` draws the Panel that the Panel close `target` names, in its Session and Context.
pub(super) fn panel_drawn(
    tabs: &crate::workbench_projection::ClientContextTabs,
    target: &CloseTarget,
) -> bool {
    tabs.session_id() == target.session_id()
        && tabs.terminal_context_id() == Some(target.terminal_context_id())
        && target.panel_id().is_some_and(|panel| {
            tabs.tab_index(target.tab_id())
                .and_then(|index| tabs.tabs().get(index))
                .and_then(|tab| tab.panel_by_id(panel))
                .is_some_and(|panel| {
                    target
                        .child()
                        .is_none_or(|child| panel.presentation_index(child).is_some())
                })
        })
}
