//! The question before a Workspace closes with its worktrees, or before those that a closed one left
//! are deleted, and explicit generation-fenced recovery; the Server owns deletion.
use super::addressed::AddressedWorktreeSource;
use super::survey::Survey;
use super::{
    Launcher, Operation, Origin, Phase, Plan, Recovery, WorktreeEdit, WorktreeNotice,
    WorktreeSubject, WorktreeToken, WorktreeView, WorktreeWork,
};
use crate::confirmation_control::ConfirmationControl;
use crate::localization::WorktreeDiscarded;
use orchbee_workbench_protocol::{
    MAXIMUM_WORKTREE_OPERATION_ATTEMPTS, SessionId, Snapshot, SurveyedRepository,
    WorkbenchDirectoryPath, WorkbenchRequestId, WorkbenchWorkspaceId, WorkbenchWorktreeOutcome,
    WorkspaceWorktrees, WorktreeBranchDeletion, WorktreeBranchOutcome, WorktreeGitError,
    WorktreeIntent, WorktreeOperationFailure, WorktreeOperationStatus, WorktreeProgress,
    WorktreeReference, WorktreeRemovalBranch, WorktreeSetRemoval, WorktreeUncommittedFiles,
    WorktreeWorkspaceDisposition, same_directory_spelling, workspace_worktrees,
};

/// The worktrees a Workspace closes with, and the terminals that end with it, as the question names
/// them before destructive submission; or those that a Workspace left when it closed.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Removal {
    /// The Workspace that closes first; none where it closed before.
    pub(crate) workspace_id: Option<WorkbenchWorkspaceId>,
    /// The Workspace's own folder: its only worktree, or the one that holds them.
    pub(crate) path: WorkbenchDirectoryPath,
    pub(crate) label: String,
    pub(crate) terminals: usize,
    pub(crate) worktrees: Vec<RemovedWorktree>,
    /// The folder holds the worktrees, and goes with the last of them.
    pub(crate) together: bool,
}

/// One worktree that the removal deletes.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct RemovedWorktree {
    /// Its repository's name.
    pub(crate) repository: String,
    pub(crate) path: WorkbenchDirectoryPath,
    /// The branch the listing showed there.
    pub(crate) branch: Option<WorktreeReference>,
}

impl Removal {
    /// What the addressed Workspace may remove as it closes; `None` where its own folder is no
    /// worktree and holds none.
    pub(crate) fn capture(survey: &Survey) -> Option<Self> {
        let addressed = &survey.addressed;
        let (worktrees, together) = named(survey.repositories(), &survey.worktrees()?, false)?;
        Some(Self {
            workspace_id: Some(addressed.workspace_id().clone()),
            path: addressed.own_directory()?.clone(),
            label: addressed.label().to_owned(),
            terminals: addressed.terminal_count(),
            worktrees,
            together,
        })
    }

    /// What the Workspace left that closed as `addressed` names it, by the repositories that its own
    /// folder holds since; `None` where that is no worktree and holds none, or a Workspace has one
    /// of them.
    pub(crate) fn left(
        addressed: &AddressedWorktreeSource,
        repositories: &[SurveyedRepository],
    ) -> Option<Self> {
        let path = addressed.own_directory()?;
        let found = workspace_worktrees(repositories, path)?;
        let (worktrees, together) = named(repositories, &found, true)?;
        Some(Self {
            workspace_id: None,
            path: path.clone(),
            label: addressed.label().to_owned(),
            terminals: 0,
            worktrees,
            together,
        })
    }

    /// Whether a Workspace closes with them.
    pub(crate) const fn closes(&self) -> bool {
        self.workspace_id.is_some()
    }

    /// Whether more than one worktree goes.
    pub(crate) fn several(&self) -> bool {
        self.worktrees.len() > 1
    }

    /// The folder that the question names: the only worktree's, or the one that holds several.
    pub(crate) fn folder(&self) -> &WorkbenchDirectoryPath {
        match self.worktrees.as_slice() {
            [only] => &only.path,
            _ => &self.path,
        }
    }

    /// Whether the Workspace as `addressed` reads it now ends just what the question named.
    pub(super) fn stands_for(&self, addressed: &AddressedWorktreeSource) -> bool {
        self.workspace_id.as_ref() == Some(addressed.workspace_id())
            && addressed.own_directory() == Some(&self.path)
            && addressed.terminal_count() == self.terminals
    }
}

/// The worktrees `found` in `repositories`, as the question names them, and whether they lie in one
/// folder; `None` where they must be `free` and a Workspace has one.
fn named(
    repositories: &[SurveyedRepository],
    found: &WorkspaceWorktrees,
    free: bool,
) -> Option<(Vec<RemovedWorktree>, bool)> {
    let worktrees = found
        .members
        .iter()
        .map(|(repository, checkout)| {
            let repository = repositories.get(*repository)?;
            let checkout = repository.checkouts.get(*checkout)?;
            (!free || checkout.workspaces.is_empty()).then(|| RemovedWorktree {
                repository: repository.name.clone(),
                path: checkout.path.clone(),
                branch: checkout.branch.clone(),
            })
        })
        .collect::<Option<_>>()?;
    Some((worktrees, found.together))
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

/// What the removal decision reads from the question's edits.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum DecisionKey {
    /// `Tab`: the next of the boxes and the buttons, wrapping.
    Next,
    /// `↑`, to the worktree before, with its box where it has one.
    Up,
    /// `↓`, to the worktree after, or the buttons under the last one.
    Down,
    Left,
    Right,
    /// `Space`, which turns a box over only while it holds the focus.
    Space,
    /// A press on the box of the worktree in this place, which turns it over wherever the keys are.
    Press(usize),
}

/// What Git said of one worktree, and the person's answer about its branch.
#[derive(Clone, Debug, Default)]
struct Answer {
    facts: RemovalFacts,
    /// The person's own answer to the box; until they give one it follows whether the branch is
    /// merged.
    delete_branch: Option<bool>,
}

impl Answer {
    /// The uncommitted files Git counted there.
    fn counted(&self) -> Option<WorktreeDiscarded> {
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
            _ => None,
        }
    }

    /// Whether Git counted none there.
    const fn clean(&self) -> bool {
        matches!(
            self.facts,
            RemovalFacts::Known {
                uncommitted: WorktreeUncommittedFiles::Counted {
                    changed: 0,
                    untracked: 0
                },
                ..
            }
        )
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

    /// The branch the removal deletes once the worktree is gone, at the commit Git named.
    fn deletion(&self) -> Option<WorktreeBranchDeletion> {
        let branch = self.offered().filter(|_| self.deletes_branch())?;
        Some(WorktreeBranchDeletion {
            branch: branch.name.clone(),
            tip: branch.tip.clone(),
        })
    }
}

/// The removal decision beside its target: what Git says each worktree would lose, the branches it
/// offers to delete, and where its keys act.
#[derive(Clone, Debug, Default)]
struct Decision {
    /// One for each worktree of the removal, in its order.
    answers: Vec<Answer>,
    /// Where the keys act; on a box, that of the worktree at `place`.
    focus: ConfirmationControl,
    /// The worktree the keys walked to; none on the buttons.
    place: Option<usize>,
    /// The worktree that a list too short for all of them keeps in sight: the last one the keys
    /// walked to or the wheel turned to.
    seen: usize,
    /// The person moved the focus, or the facts placed it; it no longer follows them.
    focus_settled: bool,
    /// Git refused the last removal for uncommitted changes, so this one overrides it.
    refused: bool,
}

impl Decision {
    fn new(worktrees: usize) -> Self {
        Self {
            answers: vec![Answer::default(); worktrees],
            ..Self::default()
        }
    }

    /// A decision asked again after Git refused a worktree's changes: its keys start and stay on
    /// Cancel, and each box keeps the answer the refused removal carried.
    fn asked_again(deleted: Vec<bool>) -> Self {
        Self {
            answers: deleted
                .into_iter()
                .map(|deleted| Answer {
                    facts: RemovalFacts::Unasked,
                    delete_branch: Some(deleted),
                })
                .collect(),
            focus: ConfirmationControl::Cancel,
            place: None,
            seen: 0,
            focus_settled: true,
            refused: true,
        }
    }

    /// Git is still being asked what the removal would discard.
    fn reading(&self) -> bool {
        self.answers
            .iter()
            .any(|answer| matches!(answer.facts, RemovalFacts::Unasked | RemovalFacts::Reading))
    }

    /// What removing the worktree at `place` would discard. Git may have refused for changes it
    /// counted nowhere, which every worktree then says.
    fn discarded(&self, place: usize) -> Option<WorktreeDiscarded> {
        let answer = self.answers.get(place)?;
        answer.counted().or_else(|| {
            (self.refused && (!answer.clean() || self.answers.iter().all(Answer::clean)))
                .then_some(WorktreeDiscarded::Uncounted)
        })
    }

    /// Whether the removal overrides Git's refusal of uncommitted changes: only one whose decision
    /// named them does.
    fn force(&self) -> bool {
        (0..self.answers.len()).any(|place| self.discarded(place).is_some())
    }

    /// The place of the first box after `place`, or of the first one at all.
    fn box_from(&self, place: Option<usize>) -> Option<usize> {
        let from = place.map_or(0, |place| place + 1);
        (from..self.answers.len()).find(|index| self.answers[*index].offered().is_some())
    }

    /// Where the keys act once they walked to `place`: on its box, or on a button where it has
    /// none.
    fn walked(&self, place: usize) -> (ConfirmationControl, Option<usize>) {
        use ConfirmationControl::{Cancel, Choice, Confirm};
        let focus = match self.focus {
            _ if self.answers[place].offered().is_some() => Choice,
            Confirm => Confirm,
            Choice | Cancel => Cancel,
        };
        (focus, Some(place))
    }

    /// Tab moves through the boxes and the buttons, `↑` and `↓` through the worktrees, `←` and `→`
    /// between the buttons, and Space or a press turns a box over.
    fn edit(&mut self, key: DecisionKey) -> bool {
        use ConfirmationControl::{Cancel, Choice, Confirm};
        let boxed = |place: Option<usize>| place.map_or((Cancel, None), |at| (Choice, Some(at)));
        let next = match key {
            DecisionKey::Next => Some(match self.focus {
                Choice => boxed(self.box_from(self.place)),
                Cancel => (Confirm, None),
                Confirm => boxed(self.box_from(None)),
            }),
            // The only worktree is in sight, so nothing but its box is worth a step.
            DecisionKey::Up if self.answers.len() == 1 => {
                self.box_from(None).map(|place| (Choice, Some(place)))
            }
            DecisionKey::Up => match self.place {
                Some(place) => place.checked_sub(1),
                None => self.answers.len().checked_sub(1),
            }
            .map(|place| self.walked(place)),
            DecisionKey::Down => self.place.map(|place| {
                if place + 1 < self.answers.len() {
                    self.walked(place + 1)
                } else {
                    (Cancel, None)
                }
            }),
            DecisionKey::Left => self.focus.left().map(|focus| (focus, None)),
            DecisionKey::Right => self.focus.right().map(|focus| (focus, None)),
            DecisionKey::Space => {
                return match self.place {
                    Some(place) if self.focus == Choice => self.turn(place),
                    _ => false,
                };
            }
            DecisionKey::Press(place) => return self.turn(place),
        };
        let Some((focus, place)) = next else {
            return false;
        };
        self.focus_settled = true;
        let changed = (focus, place) != (self.focus, self.place);
        (self.focus, self.place) = (focus, place);
        self.seen = place.unwrap_or(self.seen);
        changed
    }

    /// A turn of the wheel over the worktrees: the one before or after, with the keys where they
    /// are on one.
    fn scroll(&mut self, up: bool) -> bool {
        let next = if up {
            self.seen.checked_sub(1)
        } else {
            Some(self.seen + 1)
        };
        let Some(next) = next.filter(|next| *next < self.answers.len()) else {
            return false;
        };
        self.seen = next;
        if self.place.is_some() {
            (self.focus, self.place) = self.walked(next);
        }
        true
    }

    fn turn(&mut self, place: usize) -> bool {
        let Some(answer) = self.answers.get_mut(place) else {
            return false;
        };
        let ticked = answer.deletes_branch();
        if answer.offered().is_none() {
            return false;
        }
        answer.delete_branch = Some(!ticked);
        true
    }
}

/// The removal question while it waits for its answer.
pub(super) struct Question {
    addressed: AddressedWorktreeSource,
    pub(super) removal: Removal,
    decision: Decision,
}

impl Question {
    fn ask(addressed: AddressedWorktreeSource, removal: Removal) -> Self {
        Self {
            addressed,
            decision: Decision::new(removal.worktrees.len()),
            removal,
        }
    }

    fn subject(&self) -> WorktreeSubject {
        if self.removal.closes() {
            WorktreeSubject::Removed {
                worktrees: self.removal.worktrees.len(),
            }
        } else {
            WorktreeSubject::Deleted {
                workspace: self.removal.label.clone(),
            }
        }
    }

    /// Where the keys are; on a box, with the place of its worktree.
    pub(super) fn focus(&self) -> (ConfirmationControl, Option<usize>) {
        (self.decision.focus, self.decision.place)
    }

    pub(super) fn edit(&mut self, edit: WorktreeEdit<'_>) -> bool {
        self.decision.edit(match edit {
            WorktreeEdit::NextField => DecisionKey::Next,
            WorktreeEdit::Previous => DecisionKey::Up,
            WorktreeEdit::Next => DecisionKey::Down,
            WorktreeEdit::Left => DecisionKey::Left,
            WorktreeEdit::Right => DecisionKey::Right,
            WorktreeEdit::Append(" ") => DecisionKey::Space,
            WorktreeEdit::Choose(place) => DecisionKey::Press(place),
            _ => return false,
        })
    }

    pub(super) fn scroll(&mut self, up: bool) -> bool {
        self.decision.scroll(up)
    }

    pub(super) fn plan(&self, operation_id: WorkbenchRequestId, origin: Origin) -> Plan {
        let Self {
            removal, decision, ..
        } = self;
        let force = decision.force();
        let (delete_branch, members) = if removal.together {
            let members = removal.worktrees.iter().zip(&decision.answers);
            (
                None,
                members
                    .map(|(worktree, answer)| WorktreeSetRemoval {
                        path: worktree.path.clone(),
                        delete_branch: answer.deletion(),
                    })
                    .collect(),
            )
        } else {
            (
                decision.answers.first().and_then(Answer::deletion),
                Vec::new(),
            )
        };
        let (intent, work) = match &removal.workspace_id {
            Some(workspace_id) => (
                WorktreeIntent::Remove {
                    workspace_id: workspace_id.clone(),
                    force,
                    trust_repository: false,
                    delete_branch,
                    members,
                    leave_confirmed: false,
                },
                WorktreeWork::Removing,
            ),
            None => (
                WorktreeIntent::Delete {
                    path: removal.path.clone(),
                    force,
                    trust_repository: false,
                    delete_branch,
                    members,
                },
                WorktreeWork::Deleting,
            ),
        };
        Plan {
            operation_id,
            origin,
            addressed: self.addressed.clone(),
            intent,
            subject: self.subject(),
            work,
            removal: Some(removal.clone()),
            new_defaults: Vec::new(),
        }
    }
}

/// The removal decision as its dialog shows it.
pub(crate) struct RemovalDecision<'a> {
    /// Git is still being asked what the removal would discard.
    pub(crate) reading: bool,
    pub(crate) parts: Vec<RemovalPart<'a>>,
    pub(crate) focus: ConfirmationControl,
    /// The worktree the keys walked to, whose box holds them where they are on a box.
    pub(crate) place: Option<usize>,
    /// The worktree that a list too short for all of them keeps in sight.
    pub(crate) seen: usize,
    pub(crate) refused: bool,
}

/// What the decision says of one worktree.
pub(crate) struct RemovalPart<'a> {
    pub(crate) worktree: &'a RemovedWorktree,
    pub(crate) discarded: Option<WorktreeDiscarded>,
    /// The branch its box offers to delete, and whether it is ticked.
    pub(crate) offered: Option<(&'a WorktreeRemovalBranch, bool)>,
    /// The branch the removal keeps, said as before: the listing's branch while Git said nothing
    /// more, the branch Git read where it cannot be deleted. None while reading or where the box
    /// asks.
    pub(crate) kept: Option<Option<&'a str>>,
}

/// Only a removal goes on where it stopped, as its Workspace may be closed by then. Of a stopped
/// deletion the folder is read again, and what is left is asked about anew.
fn resumable(op: &Operation) -> bool {
    op.plan.removal.as_ref().is_some_and(Removal::closes)
        && op.attempt < MAXIMUM_WORKTREE_OPERATION_ATTEMPTS
        && matches!(&op.outcome, Some(WorkbenchWorktreeOutcome::Available {
            attempt, status, ..
        }) if *attempt == op.attempt
            && matches!(status.as_ref(), WorktreeOperationStatus::Failed {
                reason, progress, resumable: true,
            } if !matches!(reason, WorktreeOperationFailure::PhysicalUnknown { .. }
                    | WorktreeOperationFailure::TransportUnknown { .. })
                && progress.restoration.as_ref().is_none_or(|receipt| receipt.unknown == 0)))
}

impl Launcher {
    /// Opens the question over what the Workspace has as its own worktrees.
    pub(crate) fn ask_removal(&mut self, snapshot: &Snapshot, survey: &Survey) -> bool {
        if !self.takes_new() || !survey.addressed.current(snapshot) {
            return false;
        }
        let Some(removal) = Removal::capture(survey) else {
            return false;
        };
        let question = Question::ask(survey.addressed.clone(), removal);
        self.begin(question.subject(), Phase::Question(Box::new(question)))
    }

    /// Opens the question over what the Workspace `left` that closed as `addressed` names it.
    pub(crate) fn ask_deletion(
        &mut self,
        addressed: AddressedWorktreeSource,
        left: Removal,
    ) -> bool {
        if !self.takes_new() {
            return false;
        }
        let question = Question::ask(addressed, left);
        self.begin(question.subject(), Phase::Question(Box::new(question)))
    }

    /// Whether what a closed Workspace left is gone, once the question about it is answered and its
    /// deletion settled; `None` until then. One that nobody hears of any more is settled too.
    pub(crate) fn deletion_ended(&self) -> Option<bool> {
        let deletes = |removal: Option<&Removal>| removal.is_some_and(|removal| !removal.closes());
        match &self.phase {
            Phase::Question(question) if deletes(Some(&question.removal)) => None,
            Phase::Starting(starting) if deletes(starting.plan.removal.as_ref()) => None,
            Phase::Observing(op)
                if deletes(op.plan.removal.as_ref()) && self.notice != WorktreeNotice::Unknown =>
            {
                None
            }
            Phase::Result(op) if deletes(op.plan.removal.as_ref()) => {
                Some(self.notice == WorktreeNotice::Removed)
            }
            _ => Some(false),
        }
    }

    /// The next worktree of the open question that Git was not asked about yet, while it is asked
    /// about none: its Session, the Workspace that closes with it, and its path where that alone
    /// does not name it.
    pub(crate) fn removal_facts_wanted(
        &self,
    ) -> Option<(
        SessionId,
        Option<WorkbenchWorkspaceId>,
        Option<WorkbenchDirectoryPath>,
    )> {
        let Phase::Question(question) = &self.phase else {
            return None;
        };
        let answers = &question.decision.answers;
        if answers
            .iter()
            .any(|answer| answer.facts == RemovalFacts::Reading)
        {
            return None;
        }
        let place = answers
            .iter()
            .position(|answer| answer.facts == RemovalFacts::Unasked)?;
        let removal = &question.removal;
        Some((
            question.addressed.cache.session_id().clone(),
            removal.workspace_id.clone(),
            (removal.together || !removal.closes()).then(|| removal.worktrees[place].path.clone()),
        ))
    }

    /// The question's next read went out. Until all have answered, the keys start on Cancel.
    pub(crate) fn reading_removal_facts(&mut self) -> bool {
        let Phase::Question(question) = &mut self.phase else {
            return false;
        };
        let decision = &mut question.decision;
        let Some(answer) = decision
            .answers
            .iter_mut()
            .find(|answer| answer.facts == RemovalFacts::Unasked)
        else {
            return false;
        };
        answer.facts = RemovalFacts::Reading;
        if !decision.focus_settled {
            decision.focus = ConfirmationControl::Cancel;
        }
        self.revise();
        true
    }

    /// What Git said removing a worktree would discard, or `None` when it said nothing; `workspace`
    /// and `worktree` name it as [`Self::removal_facts_wanted`] did. Facts that came `promptly`,
    /// before the person could act on the reading dialog, still place the keys once the last of them
    /// is there: on Remove only when nothing uncommitted would be lost. Later facts never move them.
    pub(crate) fn settle_removal_facts(
        &mut self,
        workspace: Option<&WorkbenchWorkspaceId>,
        worktree: Option<&WorkbenchDirectoryPath>,
        facts: Option<(WorktreeUncommittedFiles, Option<WorktreeRemovalBranch>)>,
        promptly: bool,
    ) -> bool {
        let Phase::Question(question) = &mut self.phase else {
            return false;
        };
        let removal = &question.removal;
        let place = match worktree {
            Some(path) => removal
                .worktrees
                .iter()
                .position(|worktree| worktree.path == *path),
            None => Some(0),
        };
        let decision = &mut question.decision;
        let Some(answer) = place
            .filter(|_| removal.workspace_id.as_ref() == workspace)
            .and_then(|place| decision.answers.get_mut(place))
            .filter(|answer| matches!(answer.facts, RemovalFacts::Unasked | RemovalFacts::Reading))
        else {
            return false;
        };
        answer.facts = match facts {
            Some((uncommitted, branch)) => RemovalFacts::Known {
                uncommitted,
                branch,
            },
            None => RemovalFacts::Unavailable,
        };
        if !decision.focus_settled && !decision.reading() {
            if promptly {
                decision.focus = if decision.force() {
                    ConfirmationControl::Cancel
                } else {
                    ConfirmationControl::Confirm
                };
            }
            decision.focus_settled = true;
        }
        self.revise();
        true
    }

    /// Git refused a removal for uncommitted changes before closing anything: the open dialog asks
    /// again, naming what would be lost, and its Remove Anyway forces a new removal. A refusal that
    /// settled with the dialog closed keeps its receipt and Resume.
    pub(crate) fn ask_again_for_changes(&mut self) -> bool {
        let Phase::Result(op) = &self.phase else {
            return false;
        };
        let (Some(asked), Some(removal)) = (op.plan.intent.removal(), &op.plan.removal) else {
            return false;
        };
        // A Workspace that closes with them must still be open.
        let refused = op.failed().is_some_and(|(reason, progress)| {
            matches!(
                reason,
                WorktreeOperationFailure::Git {
                    error: WorktreeGitError::Dirty,
                    ..
                }
            ) && (!removal.closes()
                || matches!(
                    progress.workspace,
                    WorktreeWorkspaceDisposition::Open { .. }
                ))
        });
        if !self.visible || asked.force || !refused {
            return false;
        }
        let deleted = if removal.together {
            asked
                .members
                .iter()
                .map(|member| member.delete_branch.is_some())
                .collect()
        } else {
            vec![asked.delete_branch.is_some()]
        };
        let removal = removal.clone();
        let mut question = Question::ask(op.plan.addressed.clone(), removal);
        question.decision = Decision::asked_again(deleted);
        self.put(question.subject(), Phase::Question(Box::new(question)))
    }

    /// The Workspace of a removal that stopped partway through several worktrees, while what is
    /// left of them was not read since.
    pub(crate) fn left_wanted(&self) -> Option<&AddressedWorktreeSource> {
        let Phase::Result(op) = &self.phase else {
            return None;
        };
        let stopped = op
            .plan
            .removal
            .as_ref()
            .is_some_and(|removal| removal.together && removal.closes())
            && self.notice == WorktreeNotice::Failed
            && !op.left_read;
        stopped.then_some(&op.plan.addressed)
    }

    /// What was found around `source` since, which is not asked for again after this attempt: the
    /// result names only the worktrees that are still there.
    pub(crate) fn settle_left(
        &mut self,
        source: &AddressedWorktreeSource,
        survey: Option<&Survey>,
    ) -> bool {
        if self
            .left_wanted()
            .is_none_or(|wanted| !wanted.stands_with(source))
        {
            return false;
        }
        let Phase::Result(op) = &mut self.phase else {
            return false;
        };
        op.left_read = true;
        let (Some(removal), Some(left)) = (&mut op.plan.removal, survey.and_then(Removal::capture))
        else {
            return false;
        };
        if left.worktrees == removal.worktrees {
            return false;
        }
        removal.worktrees = left.worktrees;
        true
    }

    /// What became of a branch that a finished removal was asked to delete, with its name: of one
    /// it kept where there is any.
    pub(crate) fn removed_branch(&self) -> Option<(&str, &WorktreeBranchOutcome)> {
        let op = self.operation()?;
        let asked = op.plan.intent.removal()?;
        let Some(WorkbenchWorktreeOutcome::Available { status, .. }) = op.outcome.as_ref() else {
            return None;
        };
        let (WorktreeOperationStatus::Removed {
            branch,
            members: removed,
            ..
        }
        | WorktreeOperationStatus::Deleted {
            branch,
            members: removed,
            ..
        }) = status.as_ref()
        else {
            return None;
        };
        let several = removed.iter().filter_map(|worktree| {
            let asked = asked
                .members
                .iter()
                .find(|member| {
                    same_directory_spelling(member.path.as_str(), worktree.path.as_str())
                })?
                .delete_branch
                .as_ref()?;
            Some((asked.branch.as_str(), worktree.branch.as_ref()?))
        });
        let mut outcomes: Vec<_> = asked
            .delete_branch
            .zip(branch.as_ref())
            .map(|(deletion, outcome)| (deletion.branch.as_str(), outcome))
            .into_iter()
            .chain(several)
            .collect();
        let kept = outcomes
            .iter()
            .position(|(_, outcome)| !matches!(outcome, WorktreeBranchOutcome::Deleted {}));
        (!outcomes.is_empty()).then(|| outcomes.swap_remove(kept.unwrap_or(0)))
    }

    /// The folder that a finished removal left behind, as something else is in it.
    pub(crate) fn kept_folder(&self) -> Option<&str> {
        let Some(WorkbenchWorktreeOutcome::Available { status, .. }) =
            self.operation()?.outcome.as_ref()
        else {
            return None;
        };
        match status.as_ref() {
            WorktreeOperationStatus::Removed {
                path,
                folder_kept: true,
                ..
            }
            | WorktreeOperationStatus::Deleted {
                path,
                folder_kept: true,
                ..
            } => Some(path.as_str()),
            _ => None,
        }
    }

    /// Close keeps these settled receipts so W, O or the sidebar can reopen their recovery.
    pub(crate) fn retains_removal(&self) -> bool {
        matches!(&self.phase, Phase::Result(op)
            if op.plan.removal.as_ref().is_some_and(Removal::closes)
            && (self.notice == WorktreeNotice::Unknown
                || (matches!(self.notice, WorktreeNotice::Failed | WorktreeNotice::NotSubmitted)
                    && resumable(op))))
    }

    /// A settled removal receipt has no local recovery left once its Workspace is
    /// absent from the canonical snapshot, so it never blocks a new request.
    pub(crate) fn forget_stale_removal(&mut self, snapshot: &Snapshot) -> bool {
        let gone = |removal: &Removal| {
            removal
                .workspace_id
                .as_ref()
                .is_none_or(|workspace| snapshot.navigation.workspace(workspace).is_none())
        };
        if !matches!(&self.phase, Phase::Result(op) if op.plan.removal.as_ref().is_some_and(gone)) {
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
        self.notice = WorktreeNotice::Pending(op.plan.work);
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
        op.left_read = false;
        self.phase = Phase::Observing(op);
        self.observed(operation, result.map_err(|_| true))
    }
}

impl<'a> WorktreeView<'a> {
    /// The removal decision while it asks.
    pub(crate) fn removal_decision(&self) -> Option<RemovalDecision<'a>> {
        let Phase::Question(question) = &self.launcher.phase else {
            return None;
        };
        let decision = &question.decision;
        let parts = question
            .removal
            .worktrees
            .iter()
            .zip(&decision.answers)
            .enumerate()
            .map(|(place, (worktree, answer))| {
                let offered = answer.offered();
                RemovalPart {
                    worktree,
                    discarded: decision.discarded(place),
                    offered: offered.map(|branch| (branch, answer.deletes_branch())),
                    kept: match &answer.facts {
                        RemovalFacts::Unasked | RemovalFacts::Reading => None,
                        RemovalFacts::Unavailable => {
                            Some(worktree.branch.as_ref().map(WorktreeReference::as_str))
                        }
                        RemovalFacts::Known { branch, .. } => offered
                            .is_none()
                            .then(|| branch.as_ref().map(|branch| branch.name.as_str())),
                    },
                }
            })
            .collect();
        Some(RemovalDecision {
            reading: decision.reading(),
            parts,
            focus: decision.focus,
            place: decision.place,
            seen: decision.seen,
            refused: decision.refused,
        })
    }
    /// What became of the branch a finished removal was asked to delete, with its name.
    pub(crate) fn removed_branch(&self) -> Option<(&'a str, &'a WorktreeBranchOutcome)> {
        self.launcher.removed_branch()
    }
    /// The folder that a finished removal left behind.
    pub(crate) fn kept_folder(&self) -> Option<&'a str> {
        self.launcher.kept_folder()
    }
    /// The branches of the worktrees that the running or stopped removal keeps.
    pub(crate) fn kept_branches(&self) -> Vec<Option<&'a str>> {
        let Some(op) = self.launcher.operation() else {
            return Vec::new();
        };
        let (Some(asked), Some(removal)) = (op.plan.intent.removal(), &op.plan.removal) else {
            return Vec::new();
        };
        removal
            .worktrees
            .iter()
            .filter(|worktree| {
                asked.delete_branch.is_none()
                    && !asked.members.iter().any(|member| {
                        member.delete_branch.is_some()
                            && same_directory_spelling(member.path.as_str(), worktree.path.as_str())
                    })
            })
            .map(|worktree| worktree.branch.as_ref().map(WorktreeReference::as_str))
            .collect()
    }
    /// What the removal closes and deletes; after one that stopped partway, what is left.
    pub(crate) fn removal(&self) -> Option<&'a Removal> {
        match &self.launcher.phase {
            Phase::Question(question) => Some(&question.removal),
            Phase::Starting(starting) => starting.plan.removal.as_ref(),
            _ => self.launcher.operation()?.plan.removal.as_ref(),
        }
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
    /// The Workspace a settled failure still holds closing, which its own Close releases.
    pub(crate) fn held_close(&self) -> Option<&'a str> {
        if self.launcher.notice != WorktreeNotice::Failed {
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
            | WorktreeOperationStatus::Removed { .. }
            | WorktreeOperationStatus::Deleted { .. } => None,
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
            WorktreeOperationStatus::Opened { .. }
            | WorktreeOperationStatus::Removed { .. }
            | WorktreeOperationStatus::Deleted { .. } => None,
        }
    }
}
