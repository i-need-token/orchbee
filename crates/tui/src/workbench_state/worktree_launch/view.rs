//! What the Worktree surface shows of the launcher, for the renderer and the input adapters.
use super::{
    FormView, Launcher, Operation, Phase, Placement, Recovery, RepositoryDefault, WorktreeNotice,
    WorktreeStage, WorktreeSubject, WorktreeToken, WorktreeWork,
};
use crate::localization::{WorktreeAttempt, WorktreeDefaultBase, WorktreeFiles, WorktreeSubmit};
use crate::tui_presentation::PresentationPhase;
use orchbee_workbench_protocol::{WorkbenchDirectoryPath, WorktreeIntent, WorktreeSelector};

/// Read-only projection consumed by renderer and input adapters.
#[derive(Clone, Copy)]
pub(crate) struct WorktreeView<'a> {
    pub(super) launcher: &'a Launcher,
}

/// Where the worktrees of the open form go, before they exist.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum WorktreeLocationPreview {
    /// The folder, with a leading `~` as its pattern has it.
    At(String),
    /// A pattern that these repositories cannot resolve.
    Unusable,
}

impl Launcher {
    /// How many files of one worktree the running operation has written or deleted, once the
    /// Server counts them.
    pub(crate) fn files(&self) -> Option<WorktreeFiles<'_>> {
        let Phase::Observing(op) = &self.phase else {
            return None;
        };
        let progress = op.running()?;
        Some(WorktreeFiles {
            removing: op.plan.removal.is_some(),
            repository: progress.repository.as_deref(),
            count: progress.files.filter(|files| files.total > 0)?,
        })
    }
}

/// What an accepted operation opens.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum WorktreeTarget<'a> {
    Branch(&'a str),
    /// A checkout, by its folder.
    Checkout(&'a str),
}

impl<'a> WorktreeTarget<'a> {
    fn of(intent: &'a WorktreeIntent) -> Option<Self> {
        match intent {
            WorktreeIntent::Create { branch, .. } => {
                branch.as_ref().map(|branch| Self::Branch(branch.as_str()))
            }
            WorktreeIntent::Open { selector, .. } => Some(match selector {
                WorktreeSelector::Path { path } => Self::Checkout(path.as_str()),
                WorktreeSelector::Branch { branch } => Self::Branch(branch.as_str()),
            }),
            WorktreeIntent::Remove { .. } | WorktreeIntent::Delete { .. } => None,
        }
    }

    pub(crate) const fn branch(self) -> Option<&'a str> {
        match self {
            Self::Branch(branch) => Some(branch),
            Self::Checkout(_) => None,
        }
    }
}

impl<'a> WorktreeView<'a> {
    pub(crate) fn token(&self) -> WorktreeToken {
        WorktreeToken(self.launcher.last_token)
    }
    pub(crate) const fn presentation(&self) -> PresentationPhase {
        self.launcher.presentation
    }
    pub(crate) fn stage(&self) -> WorktreeStage {
        match &self.launcher.phase {
            Phase::Preparing(..) | Phase::Reading(_) => WorktreeStage::Preparing,
            Phase::Form(_) => WorktreeStage::Form,
            Phase::Question(_) => WorktreeStage::Remove,
            Phase::Confirm(_, Recovery::Resume) => WorktreeStage::ResumeRemove,
            Phase::Confirm(_, Recovery::Abandon) => WorktreeStage::AbandonRemove,
            Phase::Starting(_) | Phase::Observing(_) | Phase::Resuming(_) => WorktreeStage::Waiting,
            Phase::Idle | Phase::Result(_) => WorktreeStage::Result,
        }
    }
    /// What the surface is about, as its title names it.
    pub(crate) fn subject(&self) -> &'a WorktreeSubject {
        match &self.launcher.phase {
            Phase::Starting(starting) => &starting.plan.subject,
            _ => self
                .launcher
                .operation()
                .map_or(&self.launcher.requested, |op| &op.plan.subject),
        }
    }
    pub(crate) fn stated_notice(&self) -> Option<WorktreeNotice> {
        self.launcher.stated_notice()
    }
    /// How many files of one worktree the running operation has written or deleted.
    pub(crate) fn files(&self) -> Option<WorktreeFiles<'a>> {
        self.launcher.files()
    }
    /// What an accepted operation opens; none for a removal, which names its worktrees.
    pub(crate) fn target(&self) -> Option<WorktreeTarget<'a>> {
        WorktreeTarget::of(match &self.launcher.phase {
            Phase::Starting(starting) => &starting.plan.intent,
            _ => &self.launcher.operation()?.plan.intent,
        })
    }
    /// What the button did that started the operation.
    pub(crate) fn submits(&self) -> WorktreeSubmit {
        self.launcher
            .submitted
            .as_ref()
            .map_or(WorktreeSubmit::Open, |form| {
                form.view(WorktreeNotice::Preparing).submits()
            })
    }
    /// What the operation was asked to do, for the words that say why it was refused.
    pub(crate) fn attempt(&self) -> WorktreeAttempt<'a> {
        WorktreeAttempt {
            branch: self.target().and_then(WorktreeTarget::branch),
            repository: self
                .launcher
                .operation()
                .and_then(Operation::failed)
                .and_then(|(_, progress)| progress.repository.as_deref()),
            opening: self
                .launcher
                .operation()
                .is_some_and(|op| op.plan.work == WorktreeWork::Opening),
        }
    }
    /// The worktree that has the branch a create just asked for, which the surface offers to open.
    pub(crate) fn checked_out(&self) -> Option<&'a WorkbenchDirectoryPath> {
        match &self.launcher.phase {
            Phase::Result(op) => op.checked_out(),
            _ => None,
        }
    }
    pub(crate) fn form(&self) -> Option<FormView<'a>> {
        match &self.launcher.phase {
            Phase::Form(form) => Some(form.view(self.launcher.notice)),
            _ => None,
        }
    }
    /// How many more bytes the field that holds the keys takes.
    pub(crate) fn remaining_bytes(&self) -> usize {
        match &self.launcher.phase {
            Phase::Form(form) => form.remaining_bytes(),
            _ => 0,
        }
    }
    /// What a blank base takes in the repository in `place`: a Server with `worktree-sets` names it,
    /// and of another the settings say as much as they can.
    pub(crate) fn default_base(&self, place: usize) -> WorktreeDefaultBase {
        let Phase::Form(form) = &self.launcher.phase else {
            return WorktreeDefaultBase::Unknown;
        };
        match form.survey.repositories().get(place) {
            Some(repository) if form.survey.sets() => {
                WorktreeDefaultBase::Own(repository.base.as_str().to_owned())
            }
            Some(repository) => self.configured_base(repository.root.as_str()),
            None => WorktreeDefaultBase::Unknown,
        }
    }
    /// The base that the settings give the repository whose main checkout is `root`.
    fn configured_base(&self, root: &str) -> WorktreeDefaultBase {
        self.launcher
            .repositories
            .find(root)
            .and_then(|own| own.base.as_ref())
            .map_or_else(
                || self.launcher.default_base.clone(),
                |base| WorktreeDefaultBase::Own(base.as_str().to_owned()),
            )
    }
    /// What the typed bases would change for their repositories, which the form's box offers to
    /// keep: nothing for one that is blank, invalid or what a create there takes anyway, and
    /// nothing where the repositories' settings cannot be changed.
    pub(crate) fn new_defaults(&self) -> Vec<RepositoryDefault> {
        use WorktreeDefaultBase as Base;
        let Phase::Form(form) = &self.launcher.phase else {
            return Vec::new();
        };
        if !self.launcher.repositories.changeable() {
            return Vec::new();
        }
        form.survey
            .repositories()
            .iter()
            .enumerate()
            .filter_map(|(place, repository)| {
                let base = form.changed_base(place)?;
                let configured = match self.configured_base(repository.root.as_str()) {
                    Base::Unknown => return None,
                    Base::Head => "HEAD".to_owned(),
                    Base::Named(base) | Base::Own(base) => base,
                };
                (base.as_str() != configured && base != repository.base).then(|| {
                    RepositoryDefault {
                        repository: repository.root.clone(),
                        base,
                    }
                })
            })
            .collect()
    }
    /// Where the form's worktrees will be: the folder that several share, or the only one's own.
    /// Absent before the Server's configuration arrives, and from a Server without
    /// `worktrees-path`, which publishes no rule.
    pub(crate) fn location(&self) -> Option<WorktreeLocationPreview> {
        let Phase::Form(form) = &self.launcher.phase else {
            return None;
        };
        if let Some(folder) = form.standing_folder() {
            return Some(WorktreeLocationPreview::At(folder.as_str().to_owned()));
        }
        let Some(Placement::Rule(rule)) = &self.launcher.placement else {
            return None;
        };
        let taking_part = form.taking_part();
        let repository = form.survey.repositories().get(*taking_part.first()?)?;
        let own = self
            .launcher
            .repositories
            .find(repository.root.as_str())
            .and_then(|own| own.path.as_ref());
        let branch = form.branch_text();
        let branch = Some(branch.as_ref());
        let example = match (form.survey.shares_folder(), own) {
            // A repository alone that has a rule of its own goes where that puts it.
            (true, Some(own)) if taking_part.len() == 1 => own.example(&repository.root, branch),
            (true, _) => rule.group_example(
                &repository.root,
                form.survey.group_name().unwrap_or_default(),
                branch,
            ),
            (false, own) => own.unwrap_or(rule).example(&repository.root, branch),
        };
        Some(example.map_or(
            WorktreeLocationPreview::Unusable,
            WorktreeLocationPreview::At,
        ))
    }
    /// The Workspace a known receipt names; the dialog no longer shows it.
    #[cfg(test)]
    pub(crate) fn workspace(&self) -> Option<&'a str> {
        use orchbee_workbench_protocol::{
            WorkbenchWorktreeOutcome, WorktreeOperationStatus,
            WorktreeWorkspaceDisposition as Disposition,
        };
        let WorkbenchWorktreeOutcome::Available { status, .. } =
            self.launcher.operation()?.outcome.as_ref()?
        else {
            return None;
        };
        match status.as_ref() {
            WorktreeOperationStatus::Opened { workspace_id, .. } => Some(workspace_id.as_str()),
            WorktreeOperationStatus::Pending { progress, .. }
            | WorktreeOperationStatus::Failed { progress, .. } => match &progress.workspace {
                Disposition::Open { workspace_id }
                | Disposition::Closed { workspace_id, .. }
                | Disposition::Closing { workspace_id, .. } => Some(workspace_id.as_str()),
                Disposition::Unassociated { .. } => None,
            },
            WorktreeOperationStatus::Removed { .. } | WorktreeOperationStatus::Deleted { .. } => {
                None
            }
        }
    }
}
