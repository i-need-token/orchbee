//! Owns one target's bounded close progression, exact lifecycle-step tokens, in-attempt retries
//! of known step failures, resume preparation, and unknown or blocked settlement. It chooses the
//! next authorized step without executing I/O or replaying an uncertain mutation.

use std::{
    num::NonZeroU64,
    sync::Arc,
    time::{Duration, Instant},
};

use orchbee_capability_node_protocol::{
    LifecycleHostFailure, LifecycleInventoryCursor, LifecycleInventoryFailure,
    LifecycleInventoryPage, LifecycleRejection, LifecycleStepOrdinal, LifecycleTargetObservation,
    LifecycleTerminalPhase, LifecycleUnknownReason, TerminalLifecycleAction,
    TerminalLifecycleOutcome, TerminalLifecycleRequest, TerminalLifecycleResult,
};
use orchbee_workbench_protocol::{
    WorkbenchRevision, WorkbenchTabCloseBlockedReason as BlockedReason, WorkbenchTabClosePhase,
    WorkbenchTabClosePublicationReason as PublicationReason, WorkbenchTabCloseStatus,
    WorkbenchTabCloseUnknownPhase as UnknownPhase, WorkbenchTabCloseUnknownReason as UnknownReason,
};

const ATTEMPT_DURATION: Duration = Duration::from_secs(30);
const QUERY_SPACING: Duration = Duration::from_millis(250);
/// Spacing of the queries that follow an accepted Terminate. A shell at its prompt exits within
/// about 50 ms, so querying at 40, 80 and 150 ms lets its Tab leave without waiting out a whole
/// `QUERY_SPACING`; the fourth query lands on the 250 ms grid, which continues from there. The
/// three extra queries come out of the same step budget.
const GRACE_SPACING: [Duration; 4] = [
    Duration::from_millis(40),
    Duration::from_millis(40),
    Duration::from_millis(70),
    Duration::from_millis(100),
];
const TERMINATE_GRACE: Duration = Duration::from_secs(5);
const MAXIMUM_STEPS: u8 = 32;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum LifecycleStage {
    Observe,
    Terminate,
    Grace,
    Outcome,
    Dispose,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum LocalStage {
    TargetCleanup,
    Publication,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Progress {
    Running(LifecycleStage),
    Blocked {
        resume: LifecycleStage,
        reason: BlockedReason,
        resumable: bool,
    },
    Unknown {
        phase: UnknownPhase,
        reason: UnknownReason,
    },
    Disposed {
        stage: LocalStage,
        parked: Option<(PublicationReason, bool)>,
    },
    Closed(WorkbenchRevision),
}

#[derive(Clone, Copy, Debug, Default)]
struct InventoryWalk {
    incomplete: bool,
    cursor: Option<LifecycleInventoryCursor>,
    found: Option<LifecycleTargetObservation>,
}

struct PendingStep {
    seal: Arc<TerminalLifecycleRequest>,
    admitted: bool,
}

/// An origin-bound prepared step; dropping it does not cancel retained work.
pub struct CloseStepToken {
    seal: Arc<TerminalLifecycleRequest>,
}

impl CloseStepToken {
    #[must_use]
    pub fn request(&self) -> TerminalLifecycleRequest {
        *self.seal
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct CloseStepTokenMismatch;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CloseStepPrequeueFailure {
    Backpressure,
    Unavailable,
    IdentityConflict,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CloseStepObservation<'result> {
    Result(&'result TerminalLifecycleResult),
    NotDelivered,
    OutcomeUnknown(LifecycleUnknownReason),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CloseContinuationNext {
    Outstanding,
    Parked,
    WaitUntil(Instant),
    Lifecycle {
        action: TerminalLifecycleAction,
        step_ordinal: LifecycleStepOrdinal,
    },
    TargetCleanup,
    Publication,
    Closed,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum CloseContinuationResumeError {
    NotResumable,
    ClockUnavailable,
}

pub(super) struct PreparedCloseContinuationResume {
    deadline: Instant,
    progress: Progress,
}

/// The number of one step: the attempt it belongs to and its place there.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) struct CloseStepNumber {
    pub(super) attempt: NonZeroU64,
    pub(super) ordinal: LifecycleStepOrdinal,
}

/// Retained inside the one primary Workbench Close record. Generation, identity,
/// receipt and ledger capacity belong to that enclosing record, not this value.
pub(super) struct CloseContinuation {
    progress: Progress,
    deadline: Instant,
    /// The steps of this attempt the Worker's queue took, which its allowance counts.
    submitted_steps: u8,
    /// The attempt of the next step. The Worker takes the steps of one terminal in order: a later
    /// one of the same attempt, or the first of a later attempt, and to begin with only the first
    /// of the first. So neither number moves past a step the Worker does not hold, and one that
    /// moves with another terminal's would leave this one's next step out of order.
    attempt: NonZeroU64,
    /// The last step the Worker may hold.
    held: Option<CloseStepNumber>,
    last_query_at: Option<Instant>,
    /// The earliest next step after backpressure or a retryable step failure. It never renews
    /// the attempt's deadline.
    retry_not_before: Option<Instant>,
    /// The cause of the last retryable step failure in this attempt. A budget park reports it.
    retry_reason: Option<BlockedReason>,
    terminate_acknowledged: bool,
    /// Queries admitted since Terminate was accepted, choosing the next `GRACE_SPACING`.
    grace_queries: u8,
    grace_deadline: Option<Instant>,
    force_acknowledged: bool,
    settled_observed: bool,
    inventory: InventoryWalk,
    pending: Option<PendingStep>,
}

impl CloseContinuation {
    pub(super) fn confirmed(&mut self) {
        if !self.settled_observed
            && matches!(self.progress, Progress::Running(LifecycleStage::Dispose))
        {
            self.progress = Progress::Running(LifecycleStage::Observe);
        }
    }
    pub(super) fn prepare_uncreated(now: Instant) -> Option<Self> {
        let mut continuation = Self::prepare(now, None)?;
        continuation.progress = Progress::Disposed {
            stage: LocalStage::Publication,
            parked: None,
        };
        Some(continuation)
    }

    pub(super) fn prepare(
        now: Instant,
        initial_phase: Option<LifecycleTerminalPhase>,
    ) -> Option<Self> {
        Some(Self {
            progress: Progress::Running(
                initial_phase.map_or(LifecycleStage::Observe, initial_stage),
            ),
            deadline: now.checked_add(ATTEMPT_DURATION)?,
            submitted_steps: 0,
            attempt: NonZeroU64::MIN,
            held: None,
            last_query_at: None,
            retry_not_before: None,
            retry_reason: None,
            terminate_acknowledged: false,
            grace_queries: 0,
            grace_deadline: None,
            force_acknowledged: false,
            settled_observed: initial_phase.is_some_and(is_settled),
            inventory: InventoryWalk::default(),
            pending: None,
        })
    }

    pub(super) fn status(&self) -> WorkbenchTabCloseStatus {
        match self.progress {
            Progress::Running(stage) => WorkbenchTabCloseStatus::Closing {
                phase: public_phase(stage),
            },
            Progress::Blocked {
                reason, resumable, ..
            } => WorkbenchTabCloseStatus::CleanupBlocked { reason, resumable },
            Progress::Unknown { phase, reason } => {
                WorkbenchTabCloseStatus::OutcomeUnknown { phase, reason }
            }
            Progress::Disposed { stage, parked } => {
                let (reason, resumable) = parked.unwrap_or((
                    match stage {
                        LocalStage::TargetCleanup => PublicationReason::TargetCleanupPending,
                        LocalStage::Publication => PublicationReason::Preparing,
                    },
                    false,
                ));
                WorkbenchTabCloseStatus::DisposedAwaitingPublication { reason, resumable }
            }
            Progress::Closed(revision) => WorkbenchTabCloseStatus::Closed { revision },
        }
    }

    pub(super) fn has_outstanding(&self) -> bool {
        self.pending.is_some()
    }

    /// The attempt the next step belongs to.
    pub(super) const fn attempt(&self) -> NonZeroU64 {
        self.attempt
    }

    /// The last step the Worker may hold, and whether a step's effect is unknown: one is still
    /// outstanding, or the last settled as unknown. None before the first.
    pub(super) fn issued(&self) -> Option<(CloseStepNumber, bool)> {
        let pending = self.pending.as_ref().map(|pending| CloseStepNumber {
            attempt: pending.seal.attempt_generation,
            ordinal: pending.seal.step_ordinal,
        });
        Some((
            pending.or(self.held)?,
            pending.is_some() || self.is_unknown(),
        ))
    }

    pub(super) fn is_unknown(&self) -> bool {
        matches!(self.progress, Progress::Unknown { .. })
    }

    pub(super) fn is_resumable(&self) -> bool {
        !self.has_outstanding()
            && matches!(
                self.progress,
                Progress::Blocked {
                    resumable: true,
                    ..
                } | Progress::Disposed {
                    parked: Some((_, true)),
                    ..
                }
            )
    }

    pub(super) fn prepare_resume(
        &self,
        now: Instant,
    ) -> Result<PreparedCloseContinuationResume, CloseContinuationResumeError> {
        if !self.is_resumable() {
            return Err(CloseContinuationResumeError::NotResumable);
        }
        let progress = match self.progress {
            Progress::Blocked { resume, .. } => Progress::Running(resume),
            Progress::Disposed { stage, .. } => Progress::Disposed {
                stage,
                parked: None,
            },
            _ => return Err(CloseContinuationResumeError::NotResumable),
        };
        Ok(PreparedCloseContinuationResume {
            deadline: now
                .checked_add(ATTEMPT_DURATION)
                .ok_or(CloseContinuationResumeError::ClockUnavailable)?,
            progress,
        })
    }

    /// The terminal's Host no longer runs it, so nothing is left to end: what remains is the local
    /// cleanup and the publication, in a fresh attempt budget. A step still outstanding settles
    /// first and changes nothing.
    pub(super) fn terminal_gone(&mut self, now: Instant) {
        if matches!(
            self.progress,
            Progress::Disposed { .. } | Progress::Closed(_)
        ) {
            return;
        }
        self.progress = Progress::Disposed {
            stage: LocalStage::TargetCleanup,
            parked: None,
        };
        self.submitted_steps = 0;
        self.retry_not_before = None;
        if let Some(deadline) = now.checked_add(ATTEMPT_DURATION) {
            self.deadline = deadline;
        }
    }

    // Parent prepares and commits under the same owner gate alongside generation/receipt.
    pub(super) fn commit_resume(&mut self, prepared: PreparedCloseContinuationResume) {
        self.deadline = prepared.deadline;
        self.progress = prepared.progress;
        self.submitted_steps = 0;
        if self.held.is_some_and(|held| held.attempt == self.attempt) {
            self.attempt = self.attempt.saturating_add(1);
        }
        self.retry_not_before = None;
        self.retry_reason = None;
    }

    pub(super) fn generation_exhausted(&mut self) {
        match &mut self.progress {
            Progress::Blocked {
                reason, resumable, ..
            } => {
                *reason = BlockedReason::ResumeGenerationExhausted;
                *resumable = false;
            }
            Progress::Disposed {
                parked: Some((_, resumable)),
                ..
            } => *resumable = false,
            _ => {}
        }
    }

    pub(super) fn next(&mut self, now: Instant) -> CloseContinuationNext {
        if self.pending.is_some() {
            return CloseContinuationNext::Outstanding;
        }
        if matches!(self.progress, Progress::Closed(_)) {
            return CloseContinuationNext::Closed;
        }
        if !matches!(
            self.progress,
            Progress::Running(_) | Progress::Disposed { parked: None, .. }
        ) {
            return CloseContinuationNext::Parked;
        }
        if now >= self.deadline || self.submitted_steps >= MAXIMUM_STEPS {
            self.park_budget();
            return CloseContinuationNext::Parked;
        }
        if let Some(until) = self.retry_not_before.filter(|until| now < *until) {
            return CloseContinuationNext::WaitUntil(until.min(self.deadline));
        }
        let stage = match self.progress {
            Progress::Disposed {
                stage: LocalStage::TargetCleanup,
                ..
            } => return CloseContinuationNext::TargetCleanup,
            Progress::Disposed {
                stage: LocalStage::Publication,
                ..
            } => return CloseContinuationNext::Publication,
            Progress::Running(stage) => stage,
            _ => return CloseContinuationNext::Parked,
        };
        let action = match stage {
            LifecycleStage::Terminate => TerminalLifecycleAction::Terminate,
            LifecycleStage::Dispose => TerminalLifecycleAction::Dispose,
            LifecycleStage::Grace
                if !self.settled_observed
                    && self.grace_deadline.is_some_and(|deadline| now >= deadline) =>
            {
                TerminalLifecycleAction::Force
            }
            LifecycleStage::Observe | LifecycleStage::Grace | LifecycleStage::Outcome => {
                if let Some(last) = self.last_query_at {
                    let spacing = if stage == LifecycleStage::Grace {
                        GRACE_SPACING
                            .get(usize::from(self.grace_queries))
                            .copied()
                            .unwrap_or(QUERY_SPACING)
                    } else {
                        QUERY_SPACING
                    };
                    let Some(until) = last.checked_add(spacing) else {
                        self.park_lifecycle(BlockedReason::InventoryIncomplete, false);
                        return CloseContinuationNext::Parked;
                    };
                    if now < until {
                        return CloseContinuationNext::WaitUntil(until.min(self.deadline));
                    }
                }
                TerminalLifecycleAction::InventoryPage {
                    cursor: self.inventory.cursor,
                }
            }
        };
        let held = self
            .held
            .filter(|held| held.attempt == self.attempt)
            .map_or(0, |held| held.ordinal.get());
        let Ok(step_ordinal) = LifecycleStepOrdinal::new(held + 1) else {
            self.park_budget();
            return CloseContinuationNext::Parked;
        };
        CloseContinuationNext::Lifecycle {
            action,
            step_ordinal,
        }
    }

    // Parent validates the complete target, binding fence and canonical operation first.
    pub(super) fn reserve_step(
        &mut self,
        now: Instant,
        request: TerminalLifecycleRequest,
    ) -> Result<CloseStepToken, CloseStepTokenMismatch> {
        if request.attempt_generation != self.attempt {
            return Err(CloseStepTokenMismatch);
        }
        if self.next(now)
            != (CloseContinuationNext::Lifecycle {
                action: request.action,
                step_ordinal: request.step_ordinal,
            })
        {
            return Err(CloseStepTokenMismatch);
        }
        let seal = Arc::new(request);
        self.pending = Some(PendingStep {
            seal: Arc::clone(&seal),
            admitted: false,
        });
        Ok(CloseStepToken { seal })
    }

    pub(super) fn confirm_admitted(
        &mut self,
        token: &CloseStepToken,
        admitted_observed_at: Instant,
    ) -> Result<(), CloseStepTokenMismatch> {
        let Some(pending) = self.pending.as_mut() else {
            return Err(CloseStepTokenMismatch);
        };
        if !Arc::ptr_eq(&pending.seal, &token.seal) || pending.admitted {
            return Err(CloseStepTokenMismatch);
        }
        // Prepared storage and allowance exist before transport. Late confirmation
        // must account for admission even when the attempt has since expired.
        pending.admitted = true;
        self.submitted_steps = self.submitted_steps.saturating_add(1);
        if matches!(
            token.seal.action,
            TerminalLifecycleAction::InventoryPage { .. }
        ) {
            self.last_query_at = Some(admitted_observed_at);
            if self.terminate_acknowledged && !self.force_acknowledged {
                self.grace_queries = self.grace_queries.saturating_add(1);
            }
            self.inventory.incomplete = true;
        }
        self.retry_not_before = None;
        Ok(())
    }

    pub(super) fn reject_prequeue(
        &mut self,
        token: CloseStepToken,
        now: Instant,
        failure: CloseStepPrequeueFailure,
    ) -> Result<(), CloseStepTokenMismatch> {
        self.take_pending(&token, false)?;
        match failure {
            CloseStepPrequeueFailure::Backpressure => self.retry_after_spacing(now),
            CloseStepPrequeueFailure::Unavailable => {
                self.retry_step(now, BlockedReason::WorkerUnavailable)
            }
            CloseStepPrequeueFailure::IdentityConflict => {
                self.park_lifecycle(BlockedReason::IdentityConflict, false)
            }
        }
        Ok(())
    }

    pub(super) fn settle_step(
        &mut self,
        token: CloseStepToken,
        now: Instant,
        observation: CloseStepObservation<'_>,
    ) -> Result<(), CloseStepTokenMismatch> {
        self.take_pending(&token, true)?;
        let request = *token.seal;
        if may_hold(observation) {
            self.held = Some(CloseStepNumber {
                attempt: request.attempt_generation,
                ordinal: request.step_ordinal,
            });
        }
        // A retryable failure of this step records its own cause again below.
        self.retry_reason = None;
        // The terminal was found gone meanwhile, which outweighs what this step still tells.
        if matches!(self.progress, Progress::Disposed { .. }) {
            return Ok(());
        }
        match observation {
            CloseStepObservation::NotDelivered => {
                self.retry_step(now, BlockedReason::WorkerUnavailable)
            }
            CloseStepObservation::OutcomeUnknown(reason) => {
                self.unknown(now, request.action, reason)
            }
            CloseStepObservation::Result(result) if result.request() != request => {
                self.unknown(now, request.action, LifecycleUnknownReason::InvalidResponse)
            }
            CloseStepObservation::Result(result) => {
                self.settle_outcome(now, request.action, result.outcome())
            }
        }
        // Settle known facts first. Expiry cannot turn a Disposed receipt into
        // a pre-effect refusal or leave room for a second termination.
        if now >= self.deadline || self.submitted_steps >= MAXIMUM_STEPS {
            self.park_budget();
        }
        Ok(())
    }

    fn take_pending(
        &mut self,
        token: &CloseStepToken,
        admitted: bool,
    ) -> Result<(), CloseStepTokenMismatch> {
        if !self.pending.as_ref().is_some_and(|pending| {
            pending.admitted == admitted && Arc::ptr_eq(&pending.seal, &token.seal)
        }) {
            return Err(CloseStepTokenMismatch);
        }
        self.pending = None;
        Ok(())
    }

    fn settle_outcome(
        &mut self,
        now: Instant,
        action: TerminalLifecycleAction,
        outcome: TerminalLifecycleOutcome,
    ) {
        match outcome {
            TerminalLifecycleOutcome::HostUnavailableBeforeHandoff => {
                self.retry_step(now, BlockedReason::WorkerUnavailable);
            }
            TerminalLifecycleOutcome::TerminateAccepted => {
                self.terminate_acknowledged = true;
                self.grace_deadline = now.checked_add(TERMINATE_GRACE);
                self.progress = Progress::Running(LifecycleStage::Grace);
                if self.grace_deadline.is_none() {
                    self.park_lifecycle(BlockedReason::CleanupIncomplete, false);
                }
            }
            TerminalLifecycleOutcome::ForceAccepted => {
                self.force_acknowledged = true;
                self.inventory = InventoryWalk::default();
                self.progress = Progress::Running(LifecycleStage::Outcome);
            }
            TerminalLifecycleOutcome::Disposed => {
                self.progress = Progress::Disposed {
                    stage: LocalStage::TargetCleanup,
                    parked: None,
                }
            }
            // No Close step retires; result validation pairs Retired only with Retire.
            TerminalLifecycleOutcome::Retired => {
                self.unknown(now, action, LifecycleUnknownReason::InvalidResponse);
            }
            TerminalLifecycleOutcome::InventoryPage(page) => self.inventory_page(now, action, page),
            TerminalLifecycleOutcome::TargetObserved(target) => self.finish_observation(target),
            TerminalLifecycleOutcome::Rejected(reason) => match reason {
                LifecycleRejection::LeaseExpired | LifecycleRejection::BindingUnavailable => {
                    self.retry_step(now, BlockedReason::WorkerUnavailable);
                }
                LifecycleRejection::WrongWorker
                | LifecycleRejection::StaleWorkerGeneration
                | LifecycleRejection::UnsupportedCapability
                | LifecycleRejection::BindingFenceMismatch
                | LifecycleRejection::HostIdentityMismatch
                | LifecycleRejection::LifecycleConflict => {
                    self.park_lifecycle(BlockedReason::IdentityConflict, false);
                }
            },
            TerminalLifecycleOutcome::HostFailure(reason) => self.retry_step(
                now,
                match reason {
                    LifecycleHostFailure::HostRefused => BlockedReason::HostRefused,
                    LifecycleHostFailure::CleanupIncomplete => BlockedReason::CleanupIncomplete,
                },
            ),
            TerminalLifecycleOutcome::InventoryFailure(LifecycleInventoryFailure::StaleCursor) => {
                self.inventory = InventoryWalk {
                    incomplete: true,
                    ..InventoryWalk::default()
                }
            }
            TerminalLifecycleOutcome::InventoryFailure(
                LifecycleInventoryFailure::IdentityConflict,
            ) => self.park_lifecycle(BlockedReason::IdentityConflict, false),
            TerminalLifecycleOutcome::InventoryFailure(
                LifecycleInventoryFailure::PageRejected | LifecycleInventoryFailure::InvalidPage,
            ) => self.retry_step(now, BlockedReason::InventoryIncomplete),
            TerminalLifecycleOutcome::OutcomeUnknown(reason) => self.unknown(now, action, reason),
        }
    }

    fn inventory_page(
        &mut self,
        now: Instant,
        action: TerminalLifecycleAction,
        page: LifecycleInventoryPage,
    ) {
        let TerminalLifecycleAction::InventoryPage { cursor } = action else {
            self.unknown(now, action, LifecycleUnknownReason::InvalidResponse);
            return;
        };
        if cursor != self.inventory.cursor
            || (self.inventory.found.is_some() && page.target.is_some())
        {
            self.park_lifecycle(BlockedReason::IdentityConflict, false);
            return;
        }
        self.inventory.found = self.inventory.found.or(page.target);
        // Exact Exited/Failed cannot restart under this retained Host identity.
        // Inventory membership churn may reset the walk, but never this fact.
        self.settled_observed |= page.target.is_some_and(|target| is_settled(target.phase));
        if let Some(next) = page.next_cursor {
            self.inventory.cursor = Some(next);
            return;
        }
        self.finish_observation(self.inventory.found);
    }

    fn finish_observation(&mut self, found: Option<LifecycleTargetObservation>) {
        self.inventory = InventoryWalk::default();
        self.settled_observed |= found.is_some_and(|target| is_settled(target.phase));
        let stage = match found {
            None => LifecycleStage::Dispose,
            Some(observed)
                if matches!(
                    observed.phase,
                    LifecycleTerminalPhase::AwaitingStart
                        | LifecycleTerminalPhase::Exited { .. }
                        | LifecycleTerminalPhase::Failed
                ) =>
            {
                LifecycleStage::Dispose
            }
            Some(_) if self.force_acknowledged => LifecycleStage::Outcome,
            Some(_) if self.terminate_acknowledged => LifecycleStage::Grace,
            Some(_) => LifecycleStage::Terminate,
        };
        self.progress = Progress::Running(stage);
    }

    fn unknown(
        &mut self,
        now: Instant,
        action: TerminalLifecycleAction,
        reason: LifecycleUnknownReason,
    ) {
        let phase = match action {
            // A query changes nothing, so its lost reply is only a failed read. No Close step
            // retires a binding.
            TerminalLifecycleAction::InventoryPage { .. }
            | TerminalLifecycleAction::InspectInventoryPage { .. }
            | TerminalLifecycleAction::Retire => {
                self.retry_step(now, BlockedReason::InventoryIncomplete);
                return;
            }
            TerminalLifecycleAction::Terminate => UnknownPhase::Terminate,
            TerminalLifecycleAction::Force => UnknownPhase::Force,
            TerminalLifecycleAction::Dispose => UnknownPhase::Dispose,
        };
        self.progress = Progress::Unknown {
            phase,
            reason: match reason {
                LifecycleUnknownReason::TransportLost => UnknownReason::TransportLost,
                LifecycleUnknownReason::Deadline => UnknownReason::Deadline,
                LifecycleUnknownReason::InvalidResponse => UnknownReason::InvalidResponse,
            },
        };
    }

    /// A known step failure that a later try can heal keeps the stage and takes it again after
    /// the spacing. The attempt's own deadline and step allowance end the retries, and its budget
    /// park reports this cause.
    fn retry_step(&mut self, now: Instant, reason: BlockedReason) {
        if matches!(self.progress, Progress::Running(_)) {
            self.retry_reason = Some(reason);
            self.retry_after_spacing(now);
        }
    }

    fn retry_after_spacing(&mut self, now: Instant) {
        self.retry_not_before = now.checked_add(QUERY_SPACING);
        if self.retry_not_before.is_none() || now >= self.deadline {
            self.park_budget();
        }
    }

    fn park_lifecycle(&mut self, reason: BlockedReason, resumable: bool) {
        if let Progress::Running(resume) = self.progress {
            self.progress = Progress::Blocked {
                resume,
                reason,
                resumable,
            };
        }
    }

    fn park_budget(&mut self) {
        match self.progress {
            Progress::Running(resume) => {
                self.progress = Progress::Blocked {
                    resume,
                    reason: self.retry_reason.unwrap_or(
                        if self.inventory.incomplete || resume == LifecycleStage::Observe {
                            BlockedReason::InventoryIncomplete
                        } else {
                            BlockedReason::ContinuationBudgetExhausted
                        },
                    ),
                    resumable: true,
                }
            }
            Progress::Disposed {
                stage,
                parked: None,
            } => {
                self.progress = Progress::Disposed {
                    stage,
                    parked: Some((
                        match stage {
                            LocalStage::TargetCleanup => PublicationReason::TargetCleanupPending,
                            LocalStage::Publication => PublicationReason::Preparing,
                        },
                        true,
                    )),
                }
            }
            _ => {}
        }
    }

    pub(super) fn target_cleanup_failed(&mut self) -> bool {
        if matches!(
            self.progress,
            Progress::Disposed {
                stage: LocalStage::TargetCleanup,
                parked: None
            }
        ) {
            self.progress = Progress::Disposed {
                stage: LocalStage::TargetCleanup,
                parked: Some((PublicationReason::TargetCleanupPending, true)),
            };
            true
        } else {
            false
        }
    }

    pub(super) fn target_cleanup_complete(&mut self) -> bool {
        if matches!(
            self.progress,
            Progress::Disposed {
                stage: LocalStage::TargetCleanup,
                parked: None
            }
        ) {
            self.progress = Progress::Disposed {
                stage: LocalStage::Publication,
                parked: None,
            };
            true
        } else {
            false
        }
    }

    pub(super) fn publication_ready(&self) -> bool {
        matches!(
            self.progress,
            Progress::Disposed {
                stage: LocalStage::Publication,
                parked: None
            }
        ) && self.pending.is_none()
    }

    /// Something held this ready publication back, so its attempt budget starts now that nothing
    /// does.
    pub(super) fn renew_publication(&mut self, now: Instant) {
        if let Some(deadline) = now
            .checked_add(ATTEMPT_DURATION)
            .filter(|_| self.publication_ready())
        {
            self.deadline = deadline;
        }
    }

    pub(super) fn publication_failed(&mut self, reason: PublicationReason) {
        if let Progress::Disposed { stage, .. } = self.progress {
            self.progress = Progress::Disposed {
                stage,
                parked: Some((
                    reason,
                    !matches!(
                        reason,
                        PublicationReason::AuthorityRetired | PublicationReason::WorkspaceRetained
                    ),
                )),
            };
        }
    }

    // Parent holds the prepared projection/credit/status together at this no-fail cut.
    pub(super) fn commit_closed(&mut self, revision: WorkbenchRevision) {
        self.progress = Progress::Closed(revision);
    }
}

/// Whether the Worker may hold the step `observation` settles. It holds none that never reached it
/// and none it refused, but for one out of order, which it refuses for a step it holds.
fn may_hold(observation: CloseStepObservation<'_>) -> bool {
    match observation {
        CloseStepObservation::NotDelivered => false,
        CloseStepObservation::OutcomeUnknown(_) => true,
        CloseStepObservation::Result(result) => !matches!(
            result.outcome(),
            TerminalLifecycleOutcome::Rejected(reason)
                if reason != LifecycleRejection::LifecycleConflict
        ),
    }
}

fn is_settled(phase: LifecycleTerminalPhase) -> bool {
    matches!(
        phase,
        LifecycleTerminalPhase::Exited { .. } | LifecycleTerminalPhase::Failed
    )
}

fn initial_stage(phase: LifecycleTerminalPhase) -> LifecycleStage {
    match phase {
        LifecycleTerminalPhase::AwaitingStart
        | LifecycleTerminalPhase::Exited { .. }
        | LifecycleTerminalPhase::Failed => LifecycleStage::Dispose,
        LifecycleTerminalPhase::Running { .. }
        | LifecycleTerminalPhase::Finishing { .. }
        | LifecycleTerminalPhase::ContainingFailure => LifecycleStage::Terminate,
    }
}

fn public_phase(stage: LifecycleStage) -> WorkbenchTabClosePhase {
    match stage {
        LifecycleStage::Observe | LifecycleStage::Terminate => WorkbenchTabClosePhase::Queued,
        LifecycleStage::Grace => WorkbenchTabClosePhase::WaitingGrace,
        LifecycleStage::Outcome => WorkbenchTabClosePhase::WaitingOutcome,
        LifecycleStage::Dispose => WorkbenchTabClosePhase::Disposing,
    }
}

#[cfg(test)]
mod tests;
