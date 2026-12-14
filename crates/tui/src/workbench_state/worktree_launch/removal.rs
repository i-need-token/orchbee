//! Exact linked-checkout confirmation and explicit generation-fenced recovery; the Server owns deletion.
use super::addressed::{SidebarDiscovery, SidebarWorktreeTarget};
use super::{
    Launcher, Operation, Phase, Plan, WorktreeNotice, WorktreeStage, WorktreeToken, WorktreeView,
};
use crate::localization::WorktreeDiscarded;
use orchbee_workbench_protocol::{
    MAXIMUM_WORKTREE_OPERATION_ATTEMPTS, SessionId, WorkbenchDirectoryPath, WorkbenchRequestId,
    WorkbenchWorkspaceId, WorkbenchWorktreeOutcome, WorktreeBranchDeletion, WorktreeBranchOutcome,
    WorktreeEntryText, WorktreeGitError, WorktreeIntent, WorktreeOperationFailure,
    WorktreeOperationStatus, WorktreeProgress, WorktreeRemovalBranch, WorktreeUncommittedFiles,
    WorktreeWorkspaceDisposition, same_directory_spelling,
};

/// The Workspace directory and complete terminal scope shown before destructive submission.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Removal {
    pub(crate) workspace_id: WorkbenchWorkspaceId,
    pub(crate) path: WorkbenchDirectoryPath,
    label: String,
    branch: Option<String>,
    terminals: usize,
}
impl Removal {
    pub fn capture(sidebar: &SidebarDiscovery) -> Option<Self> {
        let SidebarWorktreeTarget::Workspace(workspace_id) = &sidebar.addressed.target else {
            return None;
        };
        let cache = &sidebar.addressed.cache;
        let workspace = cache
            .canonical_snapshot()
            .navigation
            .workspace(workspace_id)?;
        let directory = cache.directory()?;
        let entry = sidebar.discovery.entries.iter().find(|entry| {
            entry.linked
                && !entry.checkout.bare
                && matches!(&entry.checkout.path, WorktreeEntryText::Utf8(path)
                    if same_directory_spelling(directory.path.as_str(), path))
                && entry
                    .workspaces
                    .iter()
                    .any(|workspace| &workspace.workspace_id == workspace_id)
        })?;
        if directory.worker_id != sidebar.discovery.worker {
            return None;
        }
        let branch = match &entry.checkout.branch {
            Some(WorktreeEntryText::Utf8(branch)) => Some(branch.clone()),
            None => None,
            // This operation needs UTF-8 text operands; opaque path bytes cannot supply them.
            _ => return None,
        };
        let terminals = cache
            .tabs()
            .iter()
            .map(|tab| {
                (0..tab.panel_count())
                    .filter_map(|index| tab.panel(index))
                    .flat_map(|panel| panel.presentations())
                    .filter(|presentation| presentation.binding().is_some())
                    .count()
            })
            .sum();
        Some(Self {
            workspace_id: workspace_id.clone(),
            path: directory.path.clone(),
            label: workspace.label.clone(),
            branch,
            terminals,
        })
    }
}

/// What the Session said removing the checkout would discard.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) enum RemovalFacts {
    /// Not asked yet.
    #[default]
    Unasked,
    Reading,
    /// The Session cannot say: it lacks `worktree-branch-removal`, or its read failed. The
    /// decision asks as one without it always did, and keeps the branch.
    Unavailable,
    Known {
        uncommitted: WorktreeUncommittedFiles,
        branch: Option<WorktreeRemovalBranch>,
    },
}

/// A control of the removal decision that its keys act on, in reading order.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) enum RemoveControl {
    /// The box that also deletes the branch.
    Branch,
    Cancel,
    #[default]
    Remove,
}

/// What the removal decision reads from the draft's edits.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum DecisionKey {
    /// `Tab`: the next of the box and the buttons, wrapping.
    Next,
    Left,
    Right,
    /// `Space`, which turns the box over only while it holds the focus.
    Space,
    /// A press on the box, which turns it over wherever the keys are.
    Press,
}

/// The removal decision beside its target: what Git says it would discard, the branch it offers
/// to delete, and where its keys act.
#[derive(Clone, Debug, Default)]
pub(super) struct Decision {
    pub(super) facts: RemovalFacts,
    focus: RemoveControl,
    /// The person moved the focus, or the facts placed it; it no longer follows them.
    focus_settled: bool,
    /// The person's own answer to the box; until they give one it follows whether the branch is
    /// merged.
    delete_branch: Option<bool>,
    /// Git refused the last removal for uncommitted changes, so this one overrides it.
    refused: bool,
}

impl Decision {
    /// A decision asked again after Git refused the checkout's changes: its keys start and stay on
    /// Cancel, and the box keeps the answer the refused removal carried.
    pub(super) fn asked_again(deleted_branch: bool) -> Self {
        Self {
            facts: RemovalFacts::Unasked,
            focus: RemoveControl::Cancel,
            focus_settled: true,
            delete_branch: Some(deleted_branch),
            refused: true,
        }
    }

    fn discarded(&self) -> Option<WorktreeDiscarded> {
        match &self.facts {
            RemovalFacts::Known {
                uncommitted: WorktreeUncommittedFiles::Counted { changed, untracked },
                ..
            } if *changed > 0 || *untracked > 0 => Some(WorktreeDiscarded::Counted {
                changed: *changed,
                untracked: *untracked,
            }),
            RemovalFacts::Known {
                uncommitted: WorktreeUncommittedFiles::Many {},
                ..
            } => Some(WorktreeDiscarded::Many),
            _ => self.refused.then_some(WorktreeDiscarded::Uncounted),
        }
    }

    /// The branch Git lets the removal delete.
    fn offered(&self) -> Option<&WorktreeRemovalBranch> {
        match &self.facts {
            RemovalFacts::Known {
                branch: Some(branch),
                ..
            } if branch.deletable => Some(branch),
            _ => None,
        }
    }

    fn deletes_branch(&self) -> bool {
        self.offered()
            .is_some_and(|branch| self.delete_branch.unwrap_or(branch.merged))
    }

    /// Whether the removal overrides Git's refusal of uncommitted changes: only one whose decision
    /// named them does.
    pub(super) fn force(&self) -> bool {
        self.discarded().is_some()
    }

    /// The branch the removal deletes once the checkout is gone, at the commit Git named.
    pub(super) fn branch_deletion(&self) -> Option<WorktreeBranchDeletion> {
        let branch = self.offered().filter(|_| self.deletes_branch())?;
        Some(WorktreeBranchDeletion {
            branch: branch.name.clone(),
            tip: branch.tip.clone(),
        })
    }

    /// Tab moves through the box and the buttons, `←` and `→` between the buttons, and Space or a
    /// press turns the box over.
    pub(super) fn edit(&mut self, key: DecisionKey) -> bool {
        let stops: &[RemoveControl] = if self.offered().is_some() {
            &[
                RemoveControl::Branch,
                RemoveControl::Cancel,
                RemoveControl::Remove,
            ]
        } else {
            &[RemoveControl::Cancel, RemoveControl::Remove]
        };
        let focus = match key {
            DecisionKey::Next => stops
                .iter()
                .position(|stop| *stop == self.focus)
                .and_then(|index| stops.get(index + 1))
                .or(stops.first())
                .copied()
                .unwrap_or_default(),
            DecisionKey::Left if self.focus == RemoveControl::Remove => RemoveControl::Cancel,
            DecisionKey::Right if self.focus == RemoveControl::Cancel => RemoveControl::Remove,
            DecisionKey::Press | DecisionKey::Space
                if key == DecisionKey::Press || self.focus == RemoveControl::Branch =>
            {
                let Some(branch) = self.offered() else {
                    return false;
                };
                self.delete_branch = Some(!self.delete_branch.unwrap_or(branch.merged));
                return true;
            }
            _ => return false,
        };
        self.focus_settled = true;
        let changed = focus != self.focus;
        self.focus = focus;
        changed
    }
}

/// The removal decision as its dialog shows it.
pub(crate) struct RemovalDecision<'a> {
    /// Git is still being asked what the removal would discard.
    pub(crate) reading: bool,
    pub(crate) discarded: Option<WorktreeDiscarded>,
    /// The branch the box offers to delete, and whether it is ticked.
    pub(crate) offered: Option<(&'a WorktreeRemovalBranch, bool)>,
    /// The branch the removal keeps, said as before: the listing's branch while Git said nothing
    /// more, the branch Git read where it cannot be deleted. None while reading or where the box
    /// asks.
    pub(crate) kept: Option<Option<&'a str>>,
    pub(crate) focus: RemoveControl,
    pub(crate) refused: bool,
}

fn resumable(op: &Operation) -> bool {
    op.plan.removal.is_some()
        && op.attempt < MAXIMUM_WORKTREE_OPERATION_ATTEMPTS
        && matches!(&op.outcome, Some(WorkbenchWorktreeOutcome::Available {
            project_id, attempt, status,
        }) if project_id == &op.plan.project && *attempt == op.attempt
            && matches!(status.as_ref(), WorktreeOperationStatus::Failed {
                reason, progress, resumable: true,
            } if !matches!(reason, WorktreeOperationFailure::PhysicalUnknown { .. }
                    | WorktreeOperationFailure::TransportUnknown { .. })
                && progress.restoration.as_ref().is_none_or(|receipt| receipt.unknown == 0)))
}

/// The explicit decision a retained removal result is waiting for.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Recovery {
    /// Send one Resume for the failed attempt.
    Resume,
    /// Forget the local receipt; Server work and its status remain.
    Abandon,
}

impl Launcher {
    /// The removal draft still waiting to be asked what it would discard: its Session and
    /// Workspace.
    pub(crate) fn removal_facts_wanted(&self) -> Option<(SessionId, WorkbenchWorkspaceId)> {
        match &self.phase {
            Phase::Draft(draft)
                if draft.stage() == WorktreeStage::Remove
                    && draft.decision.facts == RemovalFacts::Unasked =>
            {
                Some((
                    draft.origin.cache.session_id().clone(),
                    draft.removal.as_ref()?.workspace_id.clone(),
                ))
            }
            _ => None,
        }
    }

    /// The removal draft's read went out. Until it answers, the keys start on Cancel.
    pub(crate) fn reading_removal_facts(&mut self) -> bool {
        let Phase::Draft(draft) = &mut self.phase else {
            return false;
        };
        if draft.decision.facts != RemovalFacts::Unasked {
            return false;
        }
        draft.decision.facts = RemovalFacts::Reading;
        if !draft.decision.focus_settled {
            draft.decision.focus = RemoveControl::Cancel;
        }
        self.revise_draft();
        true
    }

    /// What Git said removing `workspace`'s checkout would discard, or `None` when it said
    /// nothing. Facts that came `promptly`, before the person could act on the reading dialog,
    /// still place the keys: on Remove only when nothing uncommitted would be lost. Later facts
    /// never move them.
    pub(crate) fn settle_removal_facts(
        &mut self,
        workspace: &WorkbenchWorkspaceId,
        facts: Option<(WorktreeUncommittedFiles, Option<WorktreeRemovalBranch>)>,
        promptly: bool,
    ) -> bool {
        let Phase::Draft(draft) = &mut self.phase else {
            return false;
        };
        if draft.stage() != WorktreeStage::Remove
            || !matches!(
                draft.decision.facts,
                RemovalFacts::Unasked | RemovalFacts::Reading
            )
            || draft
                .removal
                .as_ref()
                .is_none_or(|target| &target.workspace_id != workspace)
        {
            return false;
        }
        let decision = &mut draft.decision;
        decision.facts = match facts {
            Some((uncommitted, branch)) => RemovalFacts::Known {
                uncommitted,
                branch,
            },
            None => RemovalFacts::Unavailable,
        };
        if !decision.focus_settled {
            if promptly {
                decision.focus = if decision.force() {
                    RemoveControl::Cancel
                } else {
                    RemoveControl::Remove
                };
            }
            decision.focus_settled = true;
        }
        self.revise_draft();
        true
    }

    /// The draft changed under its drawn frame, so the next key waits for the frame that shows it.
    fn revise_draft(&mut self) {
        let next = self.advance_token();
        if let (Some(next), Phase::Draft(draft)) = (next, &mut self.phase) {
            draft.token = next;
        }
    }

    /// Git refused a removal for the checkout's uncommitted changes before closing anything: the
    /// open dialog asks again, naming what would be lost, and its Remove Anyway forces a new
    /// removal. A refusal that settled with the dialog closed keeps its receipt and Resume.
    pub(crate) fn ask_again_for_changes(&mut self) -> bool {
        let Phase::Result(op) = &self.phase else {
            return false;
        };
        let WorktreeIntent::Remove {
            force: false,
            delete_branch,
            ..
        } = &op.plan.intent
        else {
            return false;
        };
        let refused = matches!(&op.outcome, Some(WorkbenchWorktreeOutcome::Available {
            attempt, status, ..
        }) if *attempt == op.attempt && matches!(status.as_ref(), WorktreeOperationStatus::Failed {
            reason: WorktreeOperationFailure::Git { error: WorktreeGitError::Dirty, .. },
            progress,
            ..
        } if matches!(progress.workspace, WorktreeWorkspaceDisposition::Open { .. })));
        if !self.visible || !refused || op.plan.sidebar.is_none() {
            return false;
        }
        let decision = Decision::asked_again(delete_branch.is_some());
        let plan = op.plan.clone();
        self.redraft_removal(&plan, decision)
    }

    /// What became of the branch a finished removal was asked to delete, with its name.
    pub(crate) fn removed_branch(&self) -> Option<(&str, &WorktreeBranchOutcome)> {
        let op = self.operation()?;
        let WorktreeIntent::Remove {
            delete_branch: Some(deletion),
            ..
        } = &op.plan.intent
        else {
            return None;
        };
        let Some(WorkbenchWorktreeOutcome::Available { status, .. }) = op.outcome.as_ref() else {
            return None;
        };
        match status.as_ref() {
            WorktreeOperationStatus::Removed {
                branch: Some(outcome),
                ..
            } => Some((deletion.branch.as_str(), outcome)),
            _ => None,
        }
    }

    /// Close keeps these settled receipts so W, O or the sidebar can reopen their recovery.
    pub(crate) fn retains_removal(&self) -> bool {
        matches!(&self.phase, Phase::Result(op) if op.plan.removal.is_some()
            && (self.notice == WorktreeNotice::Unknown
                || (matches!(self.notice, WorktreeNotice::Failed | WorktreeNotice::NotSubmitted)
                    && resumable(op))))
    }

    /// A settled removal receipt has no local recovery left once its Workspace is
    /// absent from the canonical snapshot, so it never blocks a new request.
    pub(crate) fn forget_stale_removal(
        &mut self,
        snapshot: &orchbee_workbench_protocol::Snapshot,
    ) -> bool {
        if !matches!(&self.phase, Phase::Result(op) if op.plan.removal.as_ref().is_some_and(
            |target| snapshot.navigation.workspace(&target.workspace_id).is_none()))
        {
            return false;
        }
        self.forget_terminal();
        self.shown = None;
        self.input_frame_live = false;
        true
    }

    fn prepare_recovery(&mut self, token: WorktreeToken, recovery: Recovery) -> bool {
        let eligible = match recovery {
            Recovery::Resume => {
                matches!(
                    self.notice,
                    WorktreeNotice::Failed | WorktreeNotice::NotSubmitted
                ) && matches!(&self.phase, Phase::Result(op) if resumable(op))
            }
            Recovery::Abandon => self.retains_removal(),
        };
        if self.token() != Some(token)
            || self.shown != Some(token)
            || !self.presentation.interactive()
            || !eligible
            || self.advance_token().is_none()
        {
            return false;
        }
        let Phase::Result(op) = std::mem::replace(&mut self.phase, Phase::Idle) else {
            return false;
        };
        self.phase = Phase::Confirm(op, recovery);
        true
    }

    pub(crate) fn prepare_remove_resume(&mut self, token: WorktreeToken) -> bool {
        self.prepare_recovery(token, Recovery::Resume)
    }

    pub(crate) fn prepare_remove_abandon(&mut self, token: WorktreeToken) -> bool {
        self.prepare_recovery(token, Recovery::Abandon)
    }

    pub(crate) fn confirm_remove_resume(&mut self, token: WorktreeToken) -> Option<(Plan, u32)> {
        if self.token() != Some(token)
            || self.shown != Some(token)
            || !self.presentation.interactive()
        {
            return None;
        }
        let Phase::Confirm(op, Recovery::Resume) = &self.phase else {
            return None;
        };
        if !resumable(op) {
            return None;
        }
        let result = (op.plan.clone(), op.attempt);
        let Phase::Confirm(mut op, _) = std::mem::replace(&mut self.phase, Phase::Idle) else {
            return None;
        };
        op.focus_allowed = false;
        self.notice = WorktreeNotice::Pending;
        self.phase = Phase::Resuming(op);
        Some(result)
    }

    /// Forgets only this Client's receipt; `orchbee operation status` still reads the operation.
    pub(crate) fn confirm_remove_abandon(&mut self, token: WorktreeToken) -> bool {
        if self.token() != Some(token)
            || self.shown != Some(token)
            || !self.presentation.interactive()
            || !matches!(self.phase, Phase::Confirm(_, Recovery::Abandon))
        {
            return false;
        }
        self.phase = Phase::Idle;
        self.visible = false;
        self.shown = None;
        self.input_frame_live = false;
        true
    }

    pub(crate) fn cancel_remove_recovery(&mut self) -> bool {
        if !matches!(self.phase, Phase::Confirm(..)) {
            return false;
        }
        let Phase::Confirm(op, _) = std::mem::replace(&mut self.phase, Phase::Idle) else {
            return false;
        };
        self.phase = Phase::Result(op);
        // Cancel ended the modal decoder's input lease. The restored result is
        // a new incarnation, so its fresh token lets input capture restart.
        if self.advance_token().is_none() {
            self.shown = None;
            self.input_frame_live = false;
        }
        true
    }

    pub(crate) fn resume_settled(
        &mut self,
        operation: &WorkbenchRequestId,
        result: Result<WorkbenchWorktreeOutcome, bool>,
    ) -> bool {
        let Phase::Resuming(op) = &self.phase else {
            return false;
        };
        if &op.plan.operation_id != operation {
            return false;
        }
        let Phase::Resuming(mut op) = std::mem::replace(&mut self.phase, Phase::Idle) else {
            return false;
        };
        if matches!(result, Err(false)) {
            self.notice = WorktreeNotice::NotSubmitted;
            self.phase = Phase::Result(op);
            return true;
        }
        // A possibly handed-off Resume expects the next attempt. Its old failure
        // remains evidence, but cannot authorize another Resume until Read settles it.
        op.attempt += 1;
        self.phase = Phase::Observing(op);
        self.observed(operation, result.map_err(|_| true))
    }
}

impl<'a> WorktreeView<'a> {
    /// The removal decision while it asks.
    pub(crate) fn removal_decision(&self) -> Option<RemovalDecision<'a>> {
        let Phase::Draft(draft) = &self.launcher.phase else {
            return None;
        };
        if draft.stage() != WorktreeStage::Remove {
            return None;
        }
        let decision = &draft.decision;
        let offered = decision.offered();
        Some(RemovalDecision {
            reading: decision.facts == RemovalFacts::Reading,
            discarded: decision.discarded(),
            offered: offered.map(|branch| (branch, decision.deletes_branch())),
            kept: match &decision.facts {
                RemovalFacts::Unasked | RemovalFacts::Unavailable => Some(
                    draft
                        .removal
                        .as_ref()
                        .and_then(|target| target.branch.as_deref()),
                ),
                RemovalFacts::Reading => None,
                RemovalFacts::Known { branch, .. } => offered
                    .is_none()
                    .then(|| branch.as_ref().map(|branch| branch.name.as_str())),
            },
            focus: decision.focus,
            refused: decision.refused,
        })
    }
    /// What became of the branch a finished removal was asked to delete, with its name.
    pub(crate) fn removed_branch(&self) -> Option<(&'a str, &'a WorktreeBranchOutcome)> {
        self.launcher.removed_branch()
    }
    fn removal(&self) -> Option<&'a Removal> {
        match &self.launcher.phase {
            Phase::Draft(draft) => draft.removal.as_ref(),
            Phase::Starting(plan) => plan.removal.as_ref(),
            _ => self.launcher.operation()?.plan.removal.as_ref(),
        }
    }
    /// Exact label, full checkout path, retained branch and affected terminal count.
    pub(crate) fn removal_target(&self) -> Option<(&'a str, &'a str, Option<&'a str>, usize)> {
        let target = self.removal()?;
        Some((
            &target.label,
            target.path.as_str(),
            target.branch.as_deref(),
            target.terminals,
        ))
    }
    /// Only a known current failed attempt can offer explicit recovery.
    pub(crate) fn can_resume_remove(&self) -> bool {
        matches!(
            self.launcher.notice,
            WorktreeNotice::Failed | WorktreeNotice::NotSubmitted
        ) && matches!(&self.launcher.phase, Phase::Result(op) if resumable(op))
    }
    /// A settled receipt that Close would retain can instead be explicitly abandoned.
    pub(crate) fn can_abandon_remove(&self) -> bool {
        self.launcher.retains_removal()
    }
    /// The Workspace a settled, nonresumable failure still holds closing.
    pub(crate) fn held_close(&self) -> Option<&'a str> {
        if self.launcher.notice != WorktreeNotice::Failed || self.can_resume_remove() {
            return None;
        }
        self.removal_failure()?;
        match &self.removal_progress()?.workspace {
            WorktreeWorkspaceDisposition::Closing { workspace_id, .. } => {
                Some(workspace_id.as_str())
            }
            WorktreeWorkspaceDisposition::Unassociated {}
            | WorktreeWorkspaceDisposition::Open { .. }
            | WorktreeWorkspaceDisposition::Closed { .. } => None,
        }
    }
    /// Typed canonical failure; raw Git diagnostics stay outside product copy.
    pub(crate) fn removal_failure(&self) -> Option<&'a WorktreeOperationFailure> {
        let WorkbenchWorktreeOutcome::Available {
            attempt, status, ..
        } = self.launcher.operation()?.outcome.as_ref()?
        else {
            return None;
        };
        if *attempt != self.launcher.operation()?.attempt {
            return None;
        }
        match status.as_ref() {
            WorktreeOperationStatus::Failed { reason, .. } => Some(reason),
            WorktreeOperationStatus::Pending { .. }
            | WorktreeOperationStatus::Opened { .. }
            | WorktreeOperationStatus::Removed { .. } => None,
        }
    }
    /// Retained Workspace and shell-restoration facts for this exact Remove attempt.
    pub(crate) fn removal_progress(&self) -> Option<&'a WorktreeProgress> {
        self.removal()?;
        let op = self.launcher.operation()?;
        let WorkbenchWorktreeOutcome::Available {
            attempt, status, ..
        } = op.outcome.as_ref()?
        else {
            return None;
        };
        if *attempt != op.attempt {
            return None;
        }
        match status.as_ref() {
            WorktreeOperationStatus::Pending { progress, .. }
            | WorktreeOperationStatus::Failed { progress, .. } => Some(progress),
            WorktreeOperationStatus::Opened { .. } | WorktreeOperationStatus::Removed { .. } => {
                None
            }
        }
    }
}
