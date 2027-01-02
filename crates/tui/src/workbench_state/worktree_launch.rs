//! Client-owned Worktree forms and questions, immutable confirmation and retained observation; Git
//! and terminal attachment remain with their existing owners.
pub mod addressed;
mod form;
mod origin;
mod removal;
mod repository_defaults;
mod survey;
mod view;
use crate::client_context::ClientContextLocation;
use crate::existing_branch::ExistingBranch;
use crate::tui_presentation::{GeometrySettlement, PresentationPhase};
use crate::typed_folder::TypedFolders;
use addressed::AddressedWorktreeSource;
pub(crate) use form::{
    ANOTHER_FIELD, FIRST_BASE_FIELD, FormFocus, FormView, NAME_FIELD, RepositoryLine, WorktreeEdit,
};
use form::{Addition, Form, Refused, Submission, Ticked};
use orchbee_workbench_protocol::{
    SettingChange, SettingScalar, SettingsSnapshot, Snapshot, SurveyedRepository,
    WorkbenchDirectoryPath, WorkbenchRequestId, WorkbenchWorkspaceId, WorkbenchWorktreeOutcome,
    WorkerId, WorktreeGitEffect, WorktreeIntent, WorktreeLocation, WorktreeOperationFailure,
    WorktreeOperationStatus, WorktreePathPattern, WorktreeProgress, WorktreeQueryEntry,
    WorktreeQuerySource, WorktreeSelector, WorktreeSource, directory_spelling_within,
    same_directory_spelling,
};
pub(crate) use origin::{Origin, Preparation};
use removal::Question;
pub use removal::Removal;
pub(crate) use removal::{RemovalDecision, RemovalPart};
use repository_defaults::Repositories;
pub use repository_defaults::RepositoryDefault;
pub use survey::Survey;
pub(crate) use view::{WorktreeLocationPreview, WorktreeTarget, WorktreeView};

use crate::localization::WorktreeDefaultBase;
pub use crate::localization::WorktreeNotice;
pub(crate) use crate::localization::{WorktreeStage, WorktreeSubject, WorktreeWork};

/// One non-reused draw/input authority.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct WorktreeToken(pub(crate) u64);
#[cfg(test)]
impl WorktreeToken {
    pub(crate) fn for_test(value: u64) -> Self {
        Self(value)
    }
}

/// The checkouts that a Server without `worktree-sets` listed for one source.
#[derive(Clone, Debug)]
pub struct Discovery {
    pub source: WorktreeQuerySource,
    pub worker: WorkerId,
    pub entries: Vec<WorktreeQueryEntry>,
}
#[derive(Clone, Debug)]
pub struct Plan {
    pub operation_id: WorkbenchRequestId,
    pub origin: Origin,
    /// The Workspace that the work starts from, or that closes, or that left what is deleted.
    pub addressed: AddressedWorktreeSource,
    pub intent: WorktreeIntent,
    pub(crate) subject: WorktreeSubject,
    pub(crate) work: WorktreeWork,
    pub(crate) removal: Option<Removal>,
    /// What the repositories take as their own defaults once the worktrees exist.
    pub(crate) new_defaults: Vec<RepositoryDefault>,
}
impl Plan {
    /// Whether `fresh` still holds what the person confirmed: a Workspace that closes as the
    /// question named it, and otherwise the one that the work starts from. What a closed Workspace
    /// left stands for itself; the Server looks at it before it deletes anything.
    pub fn still_stands(&self, fresh: &Snapshot) -> bool {
        if matches!(self.intent, WorktreeIntent::Delete { .. }) {
            return true;
        }
        let Some(current) = AddressedWorktreeSource::capture(fresh, self.addressed.workspace_id())
        else {
            return false;
        };
        match (&self.removal, &self.intent) {
            (Some(removal), _) => self.addressed.moved_to(&current) && removal.stands_for(&current),
            // Such a source names the folder by its Workspace alone.
            (
                None,
                WorktreeIntent::Create {
                    source: WorktreeSource::Workspace { .. },
                    ..
                }
                | WorktreeIntent::Open {
                    source: WorktreeSource::Workspace { .. },
                    ..
                },
            ) => self.addressed.own_directory() == current.own_directory(),
            _ => true,
        }
    }
}
#[derive(Clone, Debug)]
pub(crate) struct Operation {
    pub(crate) plan: Plan,
    pub(crate) outcome: Option<WorkbenchWorktreeOutcome>,
    pub(crate) focus_allowed: bool,
    pub(crate) attempt: u32,
    /// What a stopped removal left was asked for since this attempt.
    left_read: bool,
}
impl Operation {
    fn begun(plan: Plan, focus_allowed: bool) -> Self {
        Self {
            plan,
            outcome: None,
            focus_allowed,
            attempt: 1,
            left_read: false,
        }
    }
    /// The progress of this very attempt while the Server last said that it runs.
    fn running(&self) -> Option<&WorktreeProgress> {
        match self.outcome.as_ref()? {
            WorkbenchWorktreeOutcome::Available {
                attempt, status, ..
            } if *attempt == self.attempt => match status.as_ref() {
                WorktreeOperationStatus::Pending { progress, .. } => Some(progress),
                WorktreeOperationStatus::Opened { .. }
                | WorktreeOperationStatus::Removed { .. }
                | WorktreeOperationStatus::Deleted { .. }
                | WorktreeOperationStatus::Failed { .. } => None,
            },
            // Another attempt's status, or an operation the Server does not have.
            _ => None,
        }
    }
    /// Why this very attempt failed, and how far it had come.
    fn failed(&self) -> Option<(&WorktreeOperationFailure, &WorktreeProgress)> {
        match self.outcome.as_ref()? {
            WorkbenchWorktreeOutcome::Available {
                attempt, status, ..
            } if *attempt == self.attempt => match status.as_ref() {
                WorktreeOperationStatus::Failed {
                    reason, progress, ..
                } => Some((reason, progress)),
                _ => None,
            },
            _ => None,
        }
    }
}
/// A form that waits for the repositories in reach.
#[derive(Clone, Debug)]
pub(crate) struct Reading {
    pub(crate) addressed: AddressedWorktreeSource,
    /// The folder the focused Panel stands in, where the Workspace's row names another.
    here: Option<WorkbenchDirectoryPath>,
    /// What an operation names as its source to a Server without `worktree-sets`; absent, that
    /// Server is asked where the Workspace stands.
    pub(crate) source: Option<WorktreeSource>,
    agent: Option<&'static str>,
    around: Around,
}
/// What the Server found around the Workspace, while the Panel's own folder is still to be read.
#[derive(Clone, Debug)]
enum Around {
    Unread,
    Found(Option<Box<Survey>>),
}
/// An accepted operation until the Server's first answer.
struct Starting {
    plan: Plan,
    /// A branch chosen in the list goes out with the first frame that shows it.
    sent: bool,
}
enum Phase {
    Idle,
    /// The focused Panel's folder is being read. The menu that offered the form may have surveyed
    /// its Workspace already.
    Preparing(Box<Preparation>, Option<Box<Survey>>),
    Reading(Box<Reading>),
    Form(Box<Form>),
    /// A Workspace is about to close with its worktrees.
    Question(Box<Question>),
    Starting(Box<Starting>),
    Observing(Box<Operation>),
    Result(Box<Operation>),
    /// A retained removal result awaiting its decision.
    Confirm(Box<Operation>, Recovery),
    Resuming(Box<Operation>),
}
/// The explicit decision a retained removal result is waiting for.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Recovery {
    /// Send one Resume for the failed attempt.
    Resume,
    /// Forget the local receipt; Server work and its status remain.
    Abandon,
}
/// What a submitted form or an answered question asks for.
pub(crate) enum Confirmed {
    /// Go to the Workspace that has the branch already; nothing is made.
    Enter(WorkbenchWorkspaceId),
    Start(Box<Plan>),
}
pub(crate) struct Launcher {
    phase: Phase,
    last_token: u64,
    visible: bool,
    notice: WorktreeNotice,
    /// The notice the surface showed when it was closed, or one dismissed since: the person knows
    /// it, so the status line does not repeat it.
    known: Option<WorktreeNotice>,
    shown: Option<WorktreeToken>,
    /// A current presented frame admitted this decoder-owned edit stream.
    /// Semantic edits revoke submit proof but retain the stream until the
    /// renderer reports absence or a geometry block.
    input_frame_live: bool,
    focus_revoked: bool,
    presentation: PresentationPhase,
    presentation_notice: Option<WorktreeNotice>,
    /// What was asked for, kept for a failure that leaves neither a form nor an operation, such as
    /// a failed preparation or a removal refused before submission.
    requested: WorktreeSubject,
    /// The form whose operation runs, which comes back with what was typed when the Server refuses
    /// it before anything is made.
    submitted: Option<Box<Form>>,
    /// The repositories that took part in the last forms.
    ticked: Ticked,
    /// This Client process's working directory, supplied only where a process keeps its working
    /// directory in use (Windows).
    client_directory: Option<String>,
    /// Where a create without a path of its own goes, by the applied Server configuration.
    placement: Option<Placement>,
    /// What a blank base takes, by the Session's settings, in a repository without its own.
    default_base: WorktreeDefaultBase,
    /// The repositories with settings of their own, as the Session's settings list them.
    repositories: Repositories,
    /// The last frame had no room for the form's box, which then takes no key.
    box_cut: bool,
}
/// Where a create without a base starts by the Session's settings, in a repository without its own.
fn default_base(settings: &SettingsSnapshot) -> WorktreeDefaultBase {
    if settings.worktree_repositories.is_none()
        && settings
            .set
            .iter()
            .any(|key| key.as_str() == repository_defaults::KEY)
    {
        return WorktreeDefaultBase::Unknown;
    }
    settings
        .values
        .iter()
        .find_map(|(key, value)| match value {
            Some(SettingScalar::Text(base)) if key.as_str() == "worktrees.base" => {
                Some(WorktreeDefaultBase::Named(base.clone()))
            }
            _ => None,
        })
        .unwrap_or(WorktreeDefaultBase::Head)
}
/// Where a create without a path of its own goes, by the applied Server configuration.
#[derive(Clone, Debug)]
pub(crate) enum Placement {
    /// A Server whose handshake lists `worktrees-path` places it by this rule, which the form
    /// previews.
    Rule(WorktreePathPattern),
    /// A Server without it, such as 0.1.0-beta.31: this Client places it under the folder the
    /// sealed `worktreesDirectory` names, as that release's Clients did.
    Folder(WorkbenchDirectoryPath),
    /// A Server without it and no folder: that Server places it beside the repository.
    Server,
}
impl Placement {
    pub(crate) fn of(location: &WorktreeLocation) -> Self {
        match location {
            WorktreeLocation::Rule(rule) => {
                WorktreePathPattern::parse(rule).map_or(Self::Server, Self::Rule)
            }
            WorktreeLocation::Directory(Some(folder)) => {
                WorkbenchDirectoryPath::parse(folder).map_or(Self::Server, Self::Folder)
            }
            WorktreeLocation::Directory(None) => Self::Server,
        }
    }
}
impl Default for Launcher {
    fn default() -> Self {
        Self {
            phase: Phase::Idle,
            last_token: 0,
            visible: false,
            notice: WorktreeNotice::Preparing,
            known: None,
            shown: None,
            input_frame_live: false,
            focus_revoked: false,
            presentation: PresentationPhase::Pending,
            presentation_notice: None,
            requested: WorktreeSubject::New { place: None },
            submitted: None,
            ticked: Ticked::default(),
            client_directory: None,
            placement: None,
            default_base: WorktreeDefaultBase::default(),
            repositories: Repositories::default(),
            box_cut: false,
        }
    }
}
impl Launcher {
    pub(crate) fn set_client_directory(&mut self, directory: Option<String>) {
        self.client_directory = directory;
    }
    pub(crate) fn set_placement(&mut self, placement: Placement) {
        self.placement = Some(placement);
    }
    pub(crate) fn observe_settings(&mut self, settings: &SettingsSnapshot) {
        self.default_base = default_base(settings);
        self.repositories = Repositories::of(settings);
    }
    /// Records whether the frame just painted had no room for the form's box.
    pub(crate) const fn set_box_cut(&mut self, cut: bool) {
        self.box_cut = cut;
    }
    /// What the worktrees that just opened make their repositories' defaults, once: a create that
    /// failed keeps nothing, so a mistyped base never stops the next one.
    pub(crate) fn take_new_defaults(&mut self) -> Vec<RepositoryDefault> {
        match &mut self.phase {
            Phase::Result(op)
                if matches!(
                    self.notice,
                    WorktreeNotice::Opened | WorktreeNotice::EntryDeferred
                ) =>
            {
                std::mem::take(&mut op.plan.new_defaults)
            }
            _ => Vec::new(),
        }
    }
    /// The one settings change that keeps `defaults`; none while the list cannot be changed.
    pub(crate) fn defaults_change(&self, defaults: &[RepositoryDefault]) -> Option<SettingChange> {
        self.repositories.with(defaults)
    }
    /// Whether a new form, question or operation may take the surface.
    fn takes_new(&self) -> bool {
        matches!(self.phase, Phase::Idle) || self.hidden_opened_result()
    }
    /// Shows `phase` as a surface of its own.
    fn begin(&mut self, subject: WorktreeSubject, phase: Phase) -> bool {
        if !self.put(subject, phase) {
            return false;
        }
        self.visible = true;
        self.focus_revoked = false;
        self.presentation = PresentationPhase::Pending;
        self.presentation_notice = None;
        true
    }
    /// Shows `phase` in the surface that is open.
    fn put(&mut self, subject: WorktreeSubject, phase: Phase) -> bool {
        if self.advance_token().is_none() {
            return false;
        }
        self.phase = phase;
        self.requested = subject;
        self.submitted = None;
        self.notice = WorktreeNotice::Preparing;
        true
    }
    /// Opens the form of a new branch over what is in reach of `addressed`, another Workspace than
    /// the one the person is in. Without a survey the form waits for its own read.
    pub(crate) fn open_new_branch(
        &mut self,
        snapshot: &Snapshot,
        addressed: AddressedWorktreeSource,
        survey: Option<Survey>,
    ) -> bool {
        if !self.takes_new() || !addressed.current(snapshot) {
            return false;
        }
        match survey {
            Some(survey) => {
                let form = Form::new(survey, None, None, &self.ticked);
                self.begin(form.subject(), Phase::Form(Box::new(form)))
            }
            None => self.begin(
                WorktreeSubject::New { place: None },
                Phase::Reading(Box::new(Reading {
                    addressed,
                    here: None,
                    source: None,
                    agent: None,
                    around: Around::Unread,
                })),
            ),
        }
    }
    /// Opens the form that gives the surveyed Workspace the worktree of one more repository.
    pub(crate) fn open_addition(&mut self, snapshot: &Snapshot, survey: Survey) -> bool {
        if !self.takes_new() || !survey.valid(snapshot) {
            return false;
        }
        let Some(adds) = Addition::of(&survey) else {
            return false;
        };
        let form = Form::new(survey, Some(adds), None, &self.ticked);
        self.begin(form.subject(), Phase::Form(Box::new(form)))
    }
    /// Opens `row`, a branch chosen in the list; its first frame then sends the operation.
    pub(crate) fn open_existing(
        &mut self,
        origin: Origin,
        survey: &Survey,
        row: &ExistingBranch,
        operation_id: WorkbenchRequestId,
    ) -> bool {
        if !self.takes_new() || !survey.addressed.current(origin.cache.canonical_snapshot()) {
            return false;
        }
        let Some(intent) =
            form::geometry(&origin).and_then(|geometry| survey.opening(row, geometry))
        else {
            return false;
        };
        let plan = Plan {
            operation_id,
            origin,
            addressed: survey.addressed.clone(),
            intent,
            subject: WorktreeSubject::Existing,
            work: if row.on_disk {
                WorktreeWork::Opening
            } else {
                WorktreeWork::Creating
            },
            removal: None,
            new_defaults: Vec::new(),
        };
        let pending = WorktreeNotice::Pending(plan.work);
        let begun = self.begin(
            WorktreeSubject::Existing,
            Phase::Starting(Box::new(Starting { plan, sent: false })),
        );
        self.notice = pending;
        begun
    }
    /// The operation of a branch chosen in the list, once its surface is on screen.
    pub(crate) fn take_unsent(&mut self) -> Option<Plan> {
        if !self.focus_effect_allowed() {
            return None;
        }
        match &mut self.phase {
            Phase::Starting(starting) if !starting.sent => {
                starting.sent = true;
                Some(starting.plan.clone())
            }
            _ => None,
        }
    }

    pub(crate) fn visible(&self) -> bool {
        self.visible
    }
    /// No operation, form or result is held, shown or hidden.
    pub(crate) fn idle(&self) -> bool {
        !self.visible && matches!(self.phase, Phase::Idle)
    }
    /// Only a hidden, correlated successful terminal result can yield to a new
    /// explicit operation. Failed/uncertain outcomes retain their recovery owner.
    pub(crate) fn hidden_opened_result(&self) -> bool {
        !self.visible
            && self.notice == WorktreeNotice::Opened
            && matches!(&self.phase, Phase::Result(operation)
                if operation.focus_allowed && matches!(&operation.outcome,
                    Some(WorkbenchWorktreeOutcome::Available { status, .. })
                        if matches!(status.as_ref(), WorktreeOperationStatus::Opened { .. })))
    }
    pub(crate) fn token(&self) -> Option<WorktreeToken> {
        self.visible.then_some(WorktreeToken(self.last_token))
    }
    pub(crate) fn accepts_input(&self, token: WorktreeToken) -> bool {
        self.token() == Some(token) && self.presentation.interactive() && self.input_frame_live
    }
    fn focus_effect_allowed(&self) -> bool {
        self.visible
            && self.shown == Some(WorktreeToken(self.last_token))
            && self.presentation.interactive()
            && !self.focus_revoked
    }
    fn advance_token(&mut self) -> Option<WorktreeToken> {
        self.last_token = self.last_token.checked_add(1)?;
        self.shown = None;
        self.input_frame_live = false;
        Some(WorktreeToken(self.last_token))
    }
    /// The form or question changed under its drawn frame, so the next key waits for the frame that
    /// shows it.
    fn revise(&mut self) {
        if self.advance_token().is_none() {
            self.shown = None;
            self.input_frame_live = false;
        }
    }
    pub(crate) fn reopen(&mut self) -> bool {
        if matches!(self.phase, Phase::Idle) {
            return false;
        }
        if self.visible {
            return true;
        }
        self.visible = true;
        self.shown = None;
        self.input_frame_live = false;
        self.presentation = PresentationPhase::Pending;
        true
    }
    /// Starts the form of a new branch beside the focused Panel, whose folder is read first.
    /// `survey` is what a menu found around its Workspace.
    pub(crate) fn open(
        &mut self,
        mut preparation: Preparation,
        survey: Option<Box<Survey>>,
    ) -> bool {
        if !matches!(self.phase, Phase::Idle) {
            return self.reopen();
        }
        let Some(next) = self.last_token.checked_add(1) else {
            return false;
        };
        preparation.token = WorktreeToken(next);
        self.begin(
            WorktreeSubject::New { place: None },
            Phase::Preparing(Box::new(preparation), survey),
        )
    }
    pub(crate) fn preparation(&self) -> Option<&Preparation> {
        match &self.phase {
            Phase::Preparing(p, _) => Some(p),
            _ => None,
        }
    }
    /// What the Server's current-directory answer for the focused Panel named as the source.
    pub(crate) fn prepared(&mut self, p: &Preparation, source: Option<WorktreeSource>) -> bool {
        if self.preparation() != Some(p) {
            return false;
        }
        let Phase::Preparing(preparation, known) = std::mem::replace(&mut self.phase, Phase::Idle)
        else {
            return false;
        };
        let origin = preparation.origin;
        let addressed = match origin.cache.location() {
            ClientContextLocation::Workspace { workspace_id, .. } => {
                AddressedWorktreeSource::capture(origin.cache.canonical_snapshot(), workspace_id)
            }
            _ => None,
        };
        let (Some(source), Some(addressed)) = (source, addressed) else {
            self.fail(WorktreeNotice::SourceUnavailable);
            return true;
        };
        let here = match &source {
            WorktreeSource::Workspace { .. } => addressed.own_directory(),
            WorktreeSource::WorkspaceDirectory { path, .. }
            | WorktreeSource::Directory { path } => Some(path),
        }
        .filter(|here| {
            addressed
                .stands_in()
                .is_none_or(|row| !same_directory_spelling(here.as_str(), row.as_str()))
        })
        .cloned();
        let agent = preparation.agent;
        // The menu's answer stands for a Panel that is where its Workspace's row says.
        if here.is_none()
            && let Some(survey) = known
            && survey.sets()
            && survey.valid(origin.cache.canonical_snapshot())
            && survey.addressed.workspace_id() == addressed.workspace_id()
        {
            return self.put_form(*survey, agent);
        }
        self.phase = Phase::Reading(Box::new(Reading {
            addressed,
            here,
            source: Some(source),
            agent,
            around: Around::Unread,
        }));
        true
    }
    /// The form that waits for what is in reach of its Workspace.
    pub(crate) fn survey_wanted(&self) -> Option<&Reading> {
        match &self.phase {
            Phase::Reading(reading) if matches!(reading.around, Around::Unread) => Some(reading),
            _ => None,
        }
    }
    /// What was found in reach of `source`, which the form waits for; where its Panel stands
    /// elsewhere, that folder is read next.
    pub(crate) fn surveyed(
        &mut self,
        source: &AddressedWorktreeSource,
        result: Result<Survey, WorktreeNotice>,
    ) -> bool {
        let Phase::Reading(reading) = &mut self.phase else {
            return false;
        };
        if !matches!(reading.around, Around::Unread) || !reading.addressed.stands_with(source) {
            return false;
        }
        let agent = reading.agent;
        match result {
            Ok(survey) if reading.here.is_some() && survey.sets() => {
                reading.around = Around::Found(Some(Box::new(survey)));
            }
            Err(WorktreeNotice::NotRepository) if reading.here.is_some() => {
                reading.around = Around::Found(None);
            }
            Ok(survey) => {
                self.phase = Phase::Idle;
                if !self.put_form(survey, agent) {
                    self.fail(WorktreeNotice::SourceUnavailable);
                }
            }
            Err(notice) => {
                self.phase = Phase::Idle;
                self.fail(notice);
            }
        }
        true
    }
    /// The form of a new branch takes the surface that waited for it.
    fn put_form(&mut self, survey: Survey, agent: Option<&'static str>) -> bool {
        let form = Form::new(survey, None, agent, &self.ticked);
        self.put(form.subject(), Phase::Form(Box::new(form)))
    }
    /// The folder whose repositories the form waits for, the one its Panel stands in or one typed
    /// into it, and the Workspace that the form starts from.
    pub(crate) fn folder_wanted(
        &self,
    ) -> Option<(&AddressedWorktreeSource, &WorkbenchDirectoryPath)> {
        match &self.phase {
            Phase::Reading(reading) if matches!(reading.around, Around::Found(_)) => {
                Some((&reading.addressed, reading.here.as_ref()?))
            }
            Phase::Form(form) => Some((&form.survey.addressed, form.folder_wanted()?)),
            _ => None,
        }
    }
    /// What the Server found in `folder`; `None` when it did not say.
    pub(crate) fn settle_folder(
        &mut self,
        folder: &WorkbenchDirectoryPath,
        found: Option<Vec<SurveyedRepository>>,
    ) -> bool {
        if self
            .folder_wanted()
            .is_none_or(|(_, wanted)| wanted != folder)
        {
            return false;
        }
        match &mut self.phase {
            Phase::Reading(reading) => {
                let Around::Found(around) = std::mem::replace(&mut reading.around, Around::Unread)
                else {
                    return false;
                };
                let (addressed, agent) = (reading.addressed.clone(), reading.agent);
                self.phase = Phase::Idle;
                let survey = found
                    .ok_or(WorktreeNotice::ListingUnavailable)
                    .and_then(|found| {
                        Survey::beside(
                            addressed,
                            folder.clone(),
                            found,
                            around.map(|around| *around),
                        )
                        .ok_or(WorktreeNotice::NotRepository)
                    });
                match survey {
                    Ok(survey) => {
                        if !self.put_form(survey, agent) {
                            self.fail(WorktreeNotice::SourceUnavailable);
                        }
                    }
                    Err(notice) => self.fail(notice),
                }
            }
            Phase::Form(form) => {
                form.settle_folder(folder, found);
                self.revise();
            }
            _ => return false,
        }
        true
    }
    /// The folder that those typed into the form start from.
    pub(crate) fn form_folder(&self) -> Option<&WorkbenchDirectoryPath> {
        match &self.phase {
            Phase::Form(form) => Some(form.survey.here()),
            _ => None,
        }
    }
    /// `enter`, or a press on the primary button, where the control with the keys takes it: the
    /// folder that the form asks for is looked up, and the link asks for it. False where it
    /// submits.
    pub(crate) fn activate_control(
        &mut self,
        token: WorktreeToken,
        folders: &TypedFolders,
        enter: bool,
    ) -> bool {
        if !self.accepts_input(token) {
            return false;
        }
        let Phase::Form(form) = &mut self.phase else {
            return false;
        };
        if !form.activate(folders, enter) {
            return false;
        }
        self.revise();
        true
    }
    /// `Esc` in a field that opened inside the form, which gives up that field alone; false where the
    /// keys are in none.
    pub(crate) fn leave_field(&mut self, token: WorktreeToken) -> bool {
        if self.token() != Some(token) {
            return false;
        }
        let Phase::Form(form) = &mut self.phase else {
            return false;
        };
        if !form.leave_field() {
            return false;
        }
        self.notice = WorktreeNotice::Preparing;
        self.revise();
        true
    }
    pub(crate) fn edit(&mut self, token: WorktreeToken, edit: WorktreeEdit<'_>) -> bool {
        if !self.accepts_input(token) {
            return false;
        }
        let boxed = self.boxed();
        let (result, moved) = match &mut self.phase {
            Phase::Form(form) => {
                // Text whose end is still to come is not what the frame shows.
                if matches!(edit, WorktreeEdit::Completeness(false)) {
                    self.shown = None;
                }
                let before = form.focus();
                let result = form.edit(edit, boxed);
                let moved = form.focus() != before;
                (result, moved)
            }
            Phase::Question(question) => {
                let before = question.focus();
                let changed = question.edit(edit);
                (Ok(changed), question.focus() != before)
            }
            _ => return false,
        };
        let changed = match result {
            Ok(changed) => changed,
            Err(n) => {
                self.notice = n;
                self.shown = None;
                return true;
            }
        };
        if changed {
            self.notice = WorktreeNotice::Preparing;
            // Moving the keys must be drawn before Enter acts on where they went.
            let retain_input_frame = self.input_frame_live && !moved;
            self.revise();
            self.input_frame_live = retain_input_frame;
        }
        true
    }
    /// The wheel moved `lines` lines over the repositories of the form or the worktrees of the
    /// question; false at the list's end.
    pub(crate) fn scroll(&mut self, token: WorktreeToken, up: bool, lines: usize) -> bool {
        /// About the lines that the question has on one worktree.
        const PART: usize = 3;
        if !self.accepts_input(token) {
            return false;
        }
        let (scrolled, moved) = match &mut self.phase {
            Phase::Form(form) => {
                let before = form.focus();
                let steps = (0..lines).take_while(|_| form.scroll(up)).count();
                (steps > 0, form.focus() != before)
            }
            Phase::Question(question) => {
                let before = question.focus();
                let parts = lines.div_ceil(PART);
                let steps = (0..parts).take_while(|_| question.scroll(up)).count();
                (steps > 0, question.focus() != before)
            }
            _ => return false,
        };
        if scrolled {
            self.revise();
            self.input_frame_live = !moved;
        }
        scrolled
    }
    pub(crate) fn draw(&mut self, token: Option<WorktreeToken>) {
        self.shown = token.filter(|token| self.token() == Some(*token));
        self.input_frame_live = self.shown.is_some();
        if self.shown.is_some() {
            self.presentation.presented();
            if let Some(notice) = self.presentation_notice.take()
                && self.notice == WorktreeNotice::PresentationUnavailable
            {
                self.notice = notice;
            }
        }
    }
    pub(crate) fn geometry_blocked(&mut self) -> Option<GeometrySettlement> {
        if !self.visible {
            return None;
        }
        self.shown = None;
        self.input_frame_live = false;
        let settlement = self.presentation.geometry_blocked();
        let accepted = match &self.phase {
            Phase::Starting(starting) => starting.sent,
            Phase::Observing(_) | Phase::Result(_) | Phase::Confirm(..) | Phase::Resuming(_) => {
                true
            }
            Phase::Idle
            | Phase::Preparing(..)
            | Phase::Reading(_)
            | Phase::Form(_)
            | Phase::Question(_) => false,
        };
        if accepted {
            self.suppress_focus();
        }
        if settlement == GeometrySettlement::Refused {
            self.visible = false;
            if accepted {
                self.presentation_notice.get_or_insert(self.notice);
            } else {
                self.phase = Phase::Idle;
                self.presentation_notice = None;
            }
            self.notice = WorktreeNotice::PresentationUnavailable;
        }
        Some(settlement)
    }
    pub(crate) fn entry_started(&mut self) {
        self.visible = false;
        self.shown = None;
        self.input_frame_live = false;
    }
    /// Enter moves the keys to the first control whose value keeps the form from being submitted.
    pub(crate) fn correct(&mut self, token: WorktreeToken) -> bool {
        if !self.accepts_input(token) {
            return false;
        }
        let Phase::Form(form) = &mut self.phase else {
            return false;
        };
        if form.first_invalid().is_none() {
            return false;
        }
        if form.correct() {
            self.revise();
        }
        true
    }
    /// What the painted form or question asks for, from `origin`, the Client's view as it is at
    /// this moment.
    pub(crate) fn confirm(
        &mut self,
        token: WorktreeToken,
        operation_id: WorkbenchRequestId,
        origin: &Origin,
    ) -> Option<Confirmed> {
        if self.token() != Some(token)
            || self.shown != Some(token)
            || !self.presentation.interactive()
        {
            return None;
        }
        let plan = match &self.phase {
            Phase::Question(question) => question.plan(operation_id, origin.clone()),
            Phase::Form(form) => {
                let submission =
                    form.submission(origin, |root, branch| self.destination(root, branch));
                let (intent, work) = match submission {
                    Some(Submission::Enter(workspace)) => {
                        self.dismiss();
                        return Some(Confirmed::Enter(workspace));
                    }
                    Some(Submission::Start(intent, work)) => (*intent, work),
                    None => {
                        self.notice = WorktreeNotice::InvalidInput;
                        return None;
                    }
                };
                Plan {
                    operation_id,
                    origin: origin.clone(),
                    addressed: form.survey.addressed.clone(),
                    subject: form.subject(),
                    work,
                    removal: None,
                    new_defaults: if form.keeps_bases() {
                        self.new_defaults()
                    } else {
                        Vec::new()
                    },
                    intent,
                }
            }
            _ => return None,
        };
        if plan.origin.cache.session_id() != plan.addressed.cache.session_id()
            || !plan.still_stands(origin.cache.canonical_snapshot())
        {
            self.fail(WorktreeNotice::SourceChanged);
            return None;
        }
        // Git would fail only after the Workspace closed, so nothing is submitted.
        if let (Some(removal), Some(client)) = (&plan.removal, &self.client_directory)
            && directory_spelling_within(client, removal.path.as_str())
        {
            self.fail(WorktreeNotice::ClientInCheckout);
            return None;
        }
        // Keep the current frame proof only as automatic-entry eligibility for
        // this accepted operation; the next draw receipt may revoke it.
        self.notice = WorktreeNotice::Pending(plan.work);
        let starting = Phase::Starting(Box::new(Starting {
            plan: plan.clone(),
            sent: true,
        }));
        if let Phase::Form(form) = std::mem::replace(&mut self.phase, starting) {
            if let Some(group) = form.ticked() {
                self.ticked.keep(group);
            }
            self.submitted = Some(form);
        }
        Some(Confirmed::Start(Box::new(plan)))
    }
    /// Opens the worktree that has the branch a create just asked for, which its result offers.
    pub(crate) fn open_checked_out(
        &mut self,
        token: WorktreeToken,
        operation_id: WorkbenchRequestId,
        origin: &Origin,
    ) -> Option<Plan> {
        if self.token() != Some(token)
            || self.shown != Some(token)
            || !self.presentation.interactive()
        {
            return None;
        }
        let Phase::Result(op) = &self.phase else {
            return None;
        };
        let path = op.checked_out()?.clone();
        let plan = Plan {
            operation_id,
            origin: origin.clone(),
            addressed: op.plan.addressed.clone(),
            intent: WorktreeIntent::Open {
                source: WorktreeSource::WorkspaceDirectory {
                    workspace_id: op.plan.addressed.workspace_id().clone(),
                    path: path.clone(),
                },
                selector: WorktreeSelector::Path { path },
                label: None,
                geometry: form::geometry(origin)?,
                trust_repository: false,
            },
            subject: WorktreeSubject::Existing,
            work: WorktreeWork::Opening,
            removal: None,
            new_defaults: Vec::new(),
        };
        self.notice = WorktreeNotice::Pending(plan.work);
        self.phase = Phase::Starting(Box::new(Starting {
            plan: plan.clone(),
            sent: true,
        }));
        Some(plan)
    }
    /// The folder that this Client gives a create of one repository, on a Server that leaves that
    /// to its Clients.
    fn destination(
        &self,
        root: &WorkbenchDirectoryPath,
        branch: &str,
    ) -> Option<Option<WorkbenchDirectoryPath>> {
        match &self.placement {
            Some(Placement::Folder(folder)) => {
                crate::worktree_destination::destination(folder, root, branch)
                    .ok()
                    .map(Some)
            }
            _ => Some(None),
        }
    }
    pub(crate) fn start_settled(
        &mut self,
        operation: &WorkbenchRequestId,
        result: Result<WorkbenchWorktreeOutcome, bool>,
    ) -> bool {
        let focus_allowed = self.focus_effect_allowed();
        let Phase::Starting(starting) = &self.phase else {
            return false;
        };
        if &starting.plan.operation_id != operation {
            return false;
        }
        let op = Operation::begun(starting.plan.clone(), focus_allowed);
        self.phase = Phase::Observing(Box::new(op));
        self.observed(operation, result)
    }
    pub(crate) fn operation(&self) -> Option<&Operation> {
        match &self.phase {
            Phase::Observing(op)
            | Phase::Result(op)
            | Phase::Confirm(op, _)
            | Phase::Resuming(op) => Some(op),
            _ => None,
        }
    }
    pub(crate) fn pending(&self) -> bool {
        matches!(self.phase, Phase::Observing(_))
    }
    pub(crate) fn begin_read(&mut self) -> Option<Plan> {
        if let Phase::Result(op) = &self.phase {
            let mut op = op.clone();
            op.focus_allowed = false;
            self.phase = Phase::Observing(op);
        }
        match &self.phase {
            Phase::Observing(op) => Some(op.plan.clone()),
            _ => None,
        }
    }
    pub(crate) fn carrier_lost(&mut self) -> bool {
        if let Phase::Resuming(op) = &self.phase {
            let operation = op.plan.operation_id.clone();
            return self.resume_settled(&operation, Err(true));
        }
        if matches!(&self.phase, Phase::Starting(starting) if starting.sent) {
            self.fail(WorktreeNotice::Unknown);
            return true;
        }
        if self.pending() && self.notice != WorktreeNotice::Unknown {
            self.notice = WorktreeNotice::Unknown;
            return true;
        }
        false
    }
    pub(crate) fn observed(
        &mut self,
        operation: &WorkbenchRequestId,
        result: Result<WorkbenchWorktreeOutcome, bool>,
    ) -> bool {
        let focus_effect_allowed = self.focus_effect_allowed();
        let Phase::Observing(op) = &mut self.phase else {
            return false;
        };
        if &op.plan.operation_id != operation {
            return false;
        }
        let mut terminal = false;
        match result {
            // One read without an answer says nothing about an operation that runs; the window
            // it is observed in decides how long that may go on.
            Err(true)
                if matches!(self.notice, WorktreeNotice::Pending(_)) && op.running().is_some() => {}
            Err(submitted) => {
                self.notice = if submitted {
                    WorktreeNotice::Unknown
                } else {
                    WorktreeNotice::NotSubmitted
                };
                if !submitted && op.outcome.is_none() {
                    terminal = true;
                }
            }
            Ok(outcome) => {
                if let WorkbenchWorktreeOutcome::Available {
                    attempt, status, ..
                } = &outcome
                {
                    if op.plan.removal.is_some() && *attempt != op.attempt {
                        self.notice = WorktreeNotice::Unknown;
                        return true;
                    }
                    match status.as_ref() {
                        WorktreeOperationStatus::Pending { .. } => {
                            self.notice = WorktreeNotice::Pending(op.plan.work);
                        }
                        // The Server and its Worker own where the worktrees are; their correlated
                        // receipt is canonical.
                        WorktreeOperationStatus::Opened { .. } => {
                            terminal = true;
                            op.focus_allowed &= focus_effect_allowed;
                            self.notice = if op.focus_allowed {
                                WorktreeNotice::Opened
                            } else {
                                WorktreeNotice::EntryDeferred
                            };
                        }
                        WorktreeOperationStatus::Removed {
                            path, workspace_id, ..
                        } => {
                            terminal = true;
                            op.focus_allowed = false;
                            // Git reports the checkout in its own spelling, which can differ from
                            // the Workspace directory's, such as a Client's launch directory.
                            self.notice = if op.plan.removal.as_ref().is_some_and(|target| {
                                same_directory_spelling(target.path.as_str(), path.as_str())
                                    && target.workspace_id.as_ref() == Some(workspace_id)
                            }) {
                                WorktreeNotice::Removed
                            } else {
                                WorktreeNotice::SourceChanged
                            };
                        }
                        WorktreeOperationStatus::Deleted { .. } => {
                            terminal = true;
                            op.focus_allowed = false;
                            self.notice = WorktreeNotice::Removed;
                        }
                        WorktreeOperationStatus::Failed { .. } => {
                            terminal = true;
                            self.notice = WorktreeNotice::Failed;
                        }
                    }
                    op.outcome = Some(outcome);
                } else {
                    terminal = true;
                    if op.outcome.as_ref().is_some_and(|known| {
                        matches!(known, WorkbenchWorktreeOutcome::Available { .. })
                    }) {
                        self.notice = WorktreeNotice::Unknown;
                    } else {
                        self.notice = if matches!(
                            outcome,
                            WorkbenchWorktreeOutcome::Unavailable {
                                reason: orchbee_workbench_protocol::WorktreeAdmissionFailure::PageUnsaved
                            }
                        ) {
                            WorktreeNotice::PageUnsaved
                        } else {
                            WorktreeNotice::Failed
                        };
                        op.outcome = Some(outcome);
                    }
                }
            }
        }
        if terminal {
            let Phase::Observing(op) = std::mem::replace(&mut self.phase, Phase::Idle) else {
                return false;
            };
            self.phase = Phase::Result(op);
            self.return_to_form();
            // What a result offers to open waits for the frame that says so.
            if self
                .operation()
                .is_some_and(|op| op.checked_out().is_some())
            {
                self.shown = None;
            }
        }
        true
    }
    /// Gives the open form back with what was typed where the Server refused it and nothing was
    /// made; the form then says why. A branch that is checked out keeps its result, which offers to
    /// open it.
    fn return_to_form(&mut self) {
        let Some(mut form) = self.submitted.take() else {
            return;
        };
        let Phase::Result(op) = &self.phase else {
            return;
        };
        let Some((reason, progress)) = op.failed().filter(|(reason, progress)| match reason {
            WorktreeOperationFailure::FolderTaken { .. } => true,
            WorktreeOperationFailure::Git { .. } => progress.git_effect == WorktreeGitEffect::None,
            _ => false,
        }) else {
            return;
        };
        if !self.visible {
            return;
        }
        form.refused = Some(Refused {
            reason: reason.clone(),
            repository: progress.repository.clone(),
            opening: op.plan.work == WorktreeWork::Opening,
        });
        self.phase = Phase::Form(form);
        self.notice = WorktreeNotice::Preparing;
        self.revise();
    }
    pub(crate) fn suppress_focus(&mut self) {
        self.focus_revoked = true;
        if let Phase::Observing(op) | Phase::Result(op) = &mut self.phase {
            op.focus_allowed = false;
        }
    }
    pub(crate) fn entry_notice(&mut self, notice: WorktreeNotice) {
        self.notice = notice;
    }
    pub(crate) fn dismiss(&mut self) {
        self.visible = false;
        self.known = Some(self.notice);
        self.shown = None;
        self.input_frame_live = false;
        match &self.phase {
            Phase::Preparing(..) | Phase::Reading(_) | Phase::Form(_) | Phase::Question(_) => {
                self.phase = Phase::Idle;
            }
            Phase::Starting(starting) if !starting.sent => self.phase = Phase::Idle,
            Phase::Result(_) | Phase::Idle => {}
            _ => self.suppress_focus(),
        }
    }
    pub(crate) fn forget_terminal(&mut self) {
        if matches!(self.phase, Phase::Result(_) | Phase::Idle) {
            self.phase = Phase::Idle;
            self.visible = false;
        }
    }
    pub(crate) fn terminal_result(&self) -> bool {
        matches!(self.phase, Phase::Result(_))
    }
    pub(crate) fn fail(&mut self, notice: WorktreeNotice) {
        self.notice = notice;
        self.shown = None;
        self.input_frame_live = false;
        let operation = match &self.phase {
            Phase::Starting(starting) if starting.sent => {
                Some(Operation::begun(starting.plan.clone(), false))
            }
            Phase::Observing(op)
            | Phase::Result(op)
            | Phase::Confirm(op, _)
            | Phase::Resuming(op) => Some(op.as_ref().clone()),
            _ => None,
        };
        self.phase = operation.map_or(Phase::Idle, |op| Phase::Result(Box::new(op)));
    }
    pub(crate) fn notice(&self) -> WorktreeNotice {
        self.notice
    }
    /// With its surface closed, an operation is told of while it runs, and so is an end the person
    /// has to know until they saw or dismissed it.
    pub(crate) fn told_aside(&self) -> bool {
        use WorktreeNotice as N;
        !self.visible
            && self.operation().is_some()
            && match self.notice {
                N::Pending(_) => true,
                N::Failed
                | N::NotSubmitted
                | N::PageUnsaved
                | N::Removed
                | N::SourceChanged
                | N::Unknown => self.known != Some(self.notice),
                // An opened Workspace shows itself, and no other notice is one of an operation.
                _ => false,
            }
    }
    pub(crate) fn dismiss_told(&mut self) {
        if self.told_aside() {
            self.known = Some(self.notice);
        }
    }
    /// `Preparing` also marks a quiet form; it is stated only while its source is being read.
    pub(crate) fn stated_notice(&self) -> Option<WorktreeNotice> {
        (self.notice != WorktreeNotice::Preparing
            || matches!(self.phase, Phase::Preparing(..) | Phase::Reading(_)))
        .then_some(self.notice)
    }
    /// What the bases typed into the form would change for their repositories, which its box offers
    /// to keep.
    fn new_defaults(&self) -> Vec<RepositoryDefault> {
        WorktreeView { launcher: self }.new_defaults()
    }
    /// Whether the form shows that box, which takes the keys and presses only then.
    fn boxed(&self) -> bool {
        !self.box_cut && !self.new_defaults().is_empty()
    }
    pub(crate) fn view(&self) -> Option<WorktreeView<'_>> {
        self.visible.then_some(WorktreeView { launcher: self })
    }
    /// Why the last operation failed.
    pub(crate) fn failure(&self) -> Option<&WorktreeOperationFailure> {
        let (reason, progress) = self.operation()?.failed()?;
        match progress
            .restoration
            .as_ref()
            .and_then(|receipt| receipt.failure.as_ref())
        {
            Some(shells @ WorktreeOperationFailure::LaunchRequestTooLarge {}) => Some(shells),
            _ => Some(reason),
        }
    }
}
impl Operation {
    /// The worktree that has the branch this create asked for, where that stopped it.
    fn checked_out(&self) -> Option<&WorkbenchDirectoryPath> {
        match self.failed()?.0 {
            WorktreeOperationFailure::BranchCheckedOut { path } => Some(path),
            _ => None,
        }
    }
}
#[cfg(any(test, feature = "test-support"))]
pub mod test_support;
#[cfg(test)]
mod tests;
