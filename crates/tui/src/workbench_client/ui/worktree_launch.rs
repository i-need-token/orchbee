//! Worktree interaction drives one retained operation and reuses native source and membership owners.
use super::held_intent::HeldIntent;
use super::{
    ClientActionDisposition, CommandMailbox, ModalPresentation, OperationDeadlines,
    WorkbenchClientNotice, WorkbenchClientUi, WorkbenchClientView,
};
use crate::action_menu::MenuTarget;
use crate::confirmation_control::ConfirmationControl;
use crate::existing_branch::ExistingBranch;
use crate::localization::WorktreeFiles;
use crate::typed_folder::TypedFolders;
use crate::workbench_client::lane_origin::LaneOrigin;
use crate::workbench_client::worktree_port::{Action, Exchange, Job, Reply, WorktreeLane};
use crate::workbench_port::{ChangeWatch, PendingReply};
use crate::workbench_state::worktree_launch::addressed::AddressedWorktreeSource;
use crate::workbench_state::worktree_launch::{
    Confirmed, Launcher, Origin, Plan, Preparation, Removal, Survey,
};
pub(crate) use crate::workbench_state::worktree_launch::{
    WorktreeEdit, WorktreeNotice, WorktreeStage, WorktreeToken, WorktreeView,
};
use orchbee_client_exchange::time::Instant;
use orchbee_connection_handshake::WORKTREE_BRANCH_REMOVAL;
use orchbee_workbench_protocol::{
    ProtocolVersion, Snapshot, WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse,
    WorkbenchWorktreeOutcome, WorktreeOperationStatus, WorktreeRemovalFactsOutcome,
    WorktreeRemovalFactsRequest,
};
use std::rc::Rc;
use std::sync::Arc;
use std::time::Duration;

mod entry;
mod surveys;
use entry::Entry;

/// How long an accepted operation may go without an answer before its outcome counts as unknown.
/// Every answer that it still runs, which a checkout of many files gives for minutes, begins this
/// anew.
const OBSERVATION_WINDOW: Duration = Duration::from_secs(120);
/// Server publishes canonical changes only for Opened and Removed, so a pending status is
/// re-read with this bounded backoff until it settles or its observation window ends.
const FIRST_READ_DELAY: Duration = Duration::from_millis(250);
const MAXIMUM_READ_DELAY: Duration = Duration::from_millis(500);
/// How long a removal's facts read waits for its reply; the Server reads for up to six seconds.
const FACTS_REPLY: Duration = Duration::from_secs(8);
/// Facts that answer this soon after the removal dialog opened still place its keys, as the GUI
/// holds its dialog this long for them; later facts never move the keys.
const FACTS_PROMPT: Duration = Duration::from_millis(400);
/// While a read waits on the Workbench port, the UI checks for its reply at this pace.
const READ_POLL: Duration = Duration::from_millis(16);

/// The removal question's read of what one worktree would lose, while it waits for its reply. It
/// goes over the Workbench port, so a removal confirmed meanwhile never waits for it.
struct FactsRead {
    sent: WorktreeRemovalFactsRequest,
    reply: Box<dyn PendingReply>,
    deadline: Instant,
}

/// Current token, field owner and exact remaining UTF-8 budget.
#[derive(Clone, Copy)]
pub(crate) struct WorktreeInputContext {
    pub(crate) token: WorktreeToken,
    pub(crate) stage: WorktreeStage,
    pub(crate) remaining_bytes: usize,
}
#[derive(Default)]
pub(super) struct Coordinator {
    pub(super) launcher: Launcher,
    origin: Option<Rc<dyn LaneOrigin>>,
    lane: Option<Box<dyn WorktreeLane>>,
    survey: Option<surveys::Read>,
    read_at: Option<Instant>,
    changes: Option<Box<dyn ChangeWatch>>,
    changes_dirty: bool,
    observation_until: Option<Instant>,
    /// The last automatic read delay; zero restarts the backoff.
    read_delay: Duration,
    entry: Option<Entry>,
    facts: Option<FactsRead>,
    /// When the removal question opened, which its facts answer promptly or late.
    asked_at: Option<Instant>,
}
impl Coordinator {
    /// A hidden Opened result whose terminal entry has finished.
    pub(super) fn settled_opened_result(&self) -> bool {
        self.entry.is_none() && self.launcher.hidden_opened_result()
    }

    /// Asks before the surveyed Workspace closes with its worktrees; an operation that still holds
    /// the surface shows itself instead.
    pub(super) fn ask_removal(
        &mut self,
        snapshot: &Snapshot,
        survey: &Survey,
        now: Instant,
    ) -> bool {
        self.open_question(snapshot, now, |launcher| {
            launcher.ask_removal(snapshot, survey)
        })
    }

    /// Asks before what the Workspace `left` is deleted that closed as `addressed` names it.
    pub(super) fn ask_deletion(
        &mut self,
        snapshot: &Snapshot,
        addressed: AddressedWorktreeSource,
        left: Removal,
        now: Instant,
    ) -> bool {
        self.open_question(snapshot, now, |launcher| {
            launcher.ask_deletion(addressed, left)
        })
    }

    fn open_question(
        &mut self,
        snapshot: &Snapshot,
        now: Instant,
        open: impl FnOnce(&mut Launcher) -> bool,
    ) -> bool {
        if !self.follows_none(snapshot) {
            return false;
        }
        if !self.launcher.hidden_opened_result() && self.launcher.reopen() {
            return true;
        }
        let opened = open(&mut self.launcher);
        self.asked_at = Some(now);
        // The first frame already shows whether Git is being asked.
        self.ask_removal_facts(now);
        opened
    }

    /// Whether the surface can take something new: nobody is being taken into an opened Workspace.
    /// A removal whose Workspace is gone holds it no longer.
    fn follows_none(&mut self, snapshot: &Snapshot) -> bool {
        if self.entry.is_some() {
            return false;
        }
        self.launcher.forget_stale_removal(snapshot);
        true
    }

    /// Asks the Session what the removal would discard, of one worktree after another. A Session
    /// without `worktree-branch-removal` is not asked, and its question stays as it always was.
    fn ask_removal_facts(&mut self, now: Instant) {
        let Some((session_id, workspace_id, checkout)) = self.launcher.removal_facts_wanted()
        else {
            return;
        };
        let read = self
            .origin
            .as_ref()
            .filter(|origin| {
                origin
                    .session_capabilities()
                    .is_some_and(|answer| answer.contains(WORKTREE_BRANCH_REMOVAL))
            })
            .and_then(|origin| {
                let sent = WorktreeRemovalFactsRequest {
                    protocol_version: ProtocolVersion,
                    request_id: origin.request_id().ok()?,
                    session_id,
                    workspace_id: workspace_id.clone(),
                    checkout: checkout.clone(),
                };
                let deadline = now + FACTS_REPLY;
                let reply = origin
                    .request(
                        &WorkbenchRequest::WorktreeRemovalFacts(sent.clone()),
                        deadline,
                    )
                    .ok()?;
                Some(FactsRead {
                    sent,
                    reply,
                    deadline,
                })
            });
        if let Some(read) = read {
            self.facts = Some(read);
            self.launcher.reading_removal_facts();
        } else {
            self.launcher.settle_removal_facts(
                workspace_id.as_ref(),
                checkout.as_ref(),
                None,
                true,
            );
        }
    }

    /// When the UI next checks the reads on the Workbench port for their replies.
    pub(super) fn reads_wake(&self, now: Instant) -> Option<Instant> {
        let deadline = self
            .facts
            .as_ref()
            .map(|read| read.deadline)
            .into_iter()
            .chain(self.survey_deadline())
            .min()?;
        Some(
            now.checked_add(READ_POLL)
                .map_or(deadline, |at| at.min(deadline)),
        )
    }

    /// Settles the facts read once it answered or ran out of time, then asks for the next worktree
    /// of the question, also of one asked again after Git refused.
    fn drive_removal_facts(&mut self, now: Instant) -> bool {
        let answered = self
            .facts
            .as_ref()
            .and_then(|read| match read.reply.poll() {
                Some(Ok(WorkbenchResponse::WorktreeRemovalFacts(result)))
                    if result.answers(&read.sent) =>
                {
                    Some(match result.outcome {
                        WorktreeRemovalFactsOutcome::Observed {
                            uncommitted,
                            branch,
                            ..
                        } => Some((uncommitted, branch)),
                        WorktreeRemovalFactsOutcome::Failed { .. } => None,
                    })
                }
                Some(_) => Some(None),
                None => (now >= read.deadline).then_some(None),
            });
        let mut changed = false;
        if let Some(facts) = answered
            && let Some(read) = self.facts.take()
        {
            let promptly = self
                .asked_at
                .is_some_and(|at| now.saturating_duration_since(at) <= FACTS_PROMPT);
            changed |= self.launcher.settle_removal_facts(
                read.sent.workspace_id.as_ref(),
                read.sent.checkout.as_ref(),
                facts,
                promptly,
            );
        }
        if self.launcher.removal_facts_wanted().is_some() {
            self.ask_removal_facts(now);
            changed = true;
        }
        changed
    }

    /// Opens the form of a new branch from `addressed`, another Workspace than the one the person is
    /// in.
    pub(super) fn open_new_branch(
        &mut self,
        snapshot: &Snapshot,
        addressed: AddressedWorktreeSource,
        survey: Option<Survey>,
    ) -> bool {
        self.follows_none(snapshot) && self.launcher.open_new_branch(snapshot, addressed, survey)
    }

    /// Opens the form that gives the surveyed Workspace the worktree of one more repository.
    pub(super) fn open_addition(&mut self, snapshot: &Snapshot, survey: Survey) -> bool {
        self.follows_none(snapshot) && self.launcher.open_addition(snapshot, survey)
    }

    pub(super) fn dismiss_focus(&mut self) {
        self.launcher.dismiss();
        self.entry = None;
    }
    pub(super) fn set_origin(&mut self, origin: Rc<dyn LaneOrigin>) {
        self.changes = origin.watch_changes().ok();
        self.changes_dirty = true;
        self.origin = Some(origin);
    }
    pub(super) fn close(&mut self) -> bool {
        self.lane.as_mut().is_none_or(|lane| lane.close())
    }
    /// Process exit: asks the Worktree lane thread to stop without waiting.
    pub(super) fn request_stop(&mut self) {
        if let Some(lane) = &mut self.lane {
            lane.request_stop();
        }
    }
    /// Process exit: observes the Worktree lane thread against the shared deadline.
    pub(super) fn stop_before(&mut self, deadline: Instant) -> std::io::Result<()> {
        self.lane
            .as_mut()
            .map_or(Ok(()), |lane| lane.stop_before(deadline))
    }
    pub(super) fn ensure_lane(&mut self) -> bool {
        if self.lane.as_ref().is_some_and(|lane| lane.failed()) {
            if !self.close() {
                return false;
            }
            self.lane = None;
        }
        if self.lane.is_none() {
            let Some(origin) = self.origin.clone() else {
                return false;
            };
            self.lane = origin.worktree_lane().ok();
        }
        self.lane.is_some()
    }
}
impl<'a> WorkbenchClientView<'a> {
    pub(crate) fn worktree(&self) -> Option<WorktreeView<'a>> {
        self.worktree?.view()
    }
    pub(crate) fn worktree_capture_claim(&self) -> bool {
        self.worktree.is_some_and(Launcher::visible)
    }
    pub(crate) fn worktree_input_context(&self) -> Option<WorktreeInputContext> {
        let launcher = self.worktree?;
        let view = launcher.view()?;
        let token = view.token();
        launcher
            .accepts_input(token)
            .then_some(WorktreeInputContext {
                token,
                stage: view.stage(),
                remaining_bytes: view.remaining_bytes(),
            })
    }
    pub(crate) fn worktree_notice(&self) -> Option<WorktreeNotice> {
        let launcher = self.worktree?;
        (launcher.visible()
            || launcher.operation().is_some()
            || launcher.notice() == WorktreeNotice::PresentationUnavailable)
            .then_some(launcher.notice())
    }
    /// The worktree notice worth stating; a drawn form has nothing to report, and a worktree that
    /// opened or was removed shows itself, unless the removal kept a folder, or a branch it was
    /// asked to delete, or cannot say.
    pub(crate) fn worktree_stated_notice(&self) -> Option<WorktreeNotice> {
        let launcher = self.worktree?;
        let branch_kept = launcher.removed_branch().is_some_and(|(_, outcome)| {
            !matches!(
                outcome,
                orchbee_workbench_protocol::WorktreeBranchOutcome::Deleted {}
            )
        });
        self.worktree_notice()
            .and(launcher.stated_notice())
            .filter(|notice| match notice {
                WorktreeNotice::Opened => false,
                WorktreeNotice::Removed => branch_kept || launcher.kept_folder().is_some(),
                _ => true,
            })
    }
    /// Whether that notice shows while nothing else does, the worktree surface being closed.
    pub(crate) fn worktree_told_aside(&self) -> bool {
        self.worktree.is_some_and(Launcher::told_aside) && self.worktree_stated_notice().is_some()
    }
    /// What a finished removal says of what it left: the folder that holds something else, else the
    /// branch it was asked to delete.
    pub(crate) fn worktree_removed(&self, locale: crate::localization::Locale) -> Option<String> {
        let launcher = self.worktree?;
        let removal = launcher.operation()?.plan.removal.as_ref()?;
        if let Some(folder) = launcher.kept_folder() {
            return Some(
                locale
                    .worktree_folder_kept(removal.closes(), folder)
                    .whole(),
            );
        }
        let (branch, outcome) = launcher.removed_branch()?;
        let branch = crate::terminal_text::sanitize_terminal_text(branch);
        Some(locale.worktree_removed(
            removal.closes(),
            removal.several(),
            Some((&branch, outcome)),
        ))
    }
    pub(crate) fn worktree_failure(
        &self,
    ) -> Option<&'a orchbee_workbench_protocol::WorktreeOperationFailure> {
        self.worktree?.failure()
    }
    /// How many files of one worktree the running operation has written or deleted.
    pub(crate) fn worktree_files(&self) -> Option<WorktreeFiles<'a>> {
        self.worktree?.files()
    }
}
impl WorkbenchClientUi {
    /// Where the Server's configuration places a create without a path: by the rule the New
    /// Worktree form previews, or for a Server without `worktrees-path` by its sealed folder.
    pub fn configure_worktree_location(
        &mut self,
        location: &orchbee_workbench_protocol::WorktreeLocation,
    ) {
        self.worktrees.launcher.set_placement(
            crate::workbench_state::worktree_launch::Placement::of(location),
        );
    }
    pub fn observe_worktree_settings(
        &mut self,
        settings: &orchbee_workbench_protocol::SettingsSnapshot,
    ) {
        self.worktrees.launcher.observe_settings(settings);
    }
    /// The wheel over the repositories of the form or the worktrees of the removal question. None
    /// at the end.
    pub(in crate::workbench_client) fn scroll_worktree(
        &mut self,
        token: WorktreeToken,
        up: bool,
        lines: usize,
    ) -> Option<WorktreeToken> {
        let launcher = &mut self.worktrees.launcher;
        launcher
            .scroll(token, up, lines)
            .then(|| launcher.token())
            .flatten()
    }

    /// Whether the Start Agent picker may offer New Worktree: the form would open a fresh create
    /// for the current Workspace now, by the same refusals `W` meets.
    pub(super) fn worktree_place_available(&self) -> bool {
        self.capabilities
            .supports(crate::tui_capabilities::Capability::Worktrees)
            && self.retirement_failure.is_none()
            && !self.copy_mode_active()
            && !self.popup.captured()
            && self.worktrees.entry.is_none()
            && (self.worktrees.launcher.idle() || self.worktrees.launcher.hidden_opened_result())
            && self.state.as_ref().is_some_and(|state| {
                state.worktree_refusal().is_none()
                    && matches!(
                        state.cache().location(),
                        crate::workbench_projection::ClientContextLocation::Workspace { .. }
                    )
            })
    }

    /// Shows the operation that still holds the worktree surface to somebody who asks for another
    /// one; none where the surface is free.
    pub(super) fn worktree_surface_held(&mut self) -> Option<ClientActionDisposition> {
        if self.retirement_failure.is_some()
            || (self.modal_owns_input() && !self.worktrees.launcher.visible())
            || self.copy_mode_active()
            || self.popup.captured()
        {
            if let Some(state) = self.state.as_mut() {
                state.set_notice(WorkbenchClientNotice::ModalOwnsInput);
            }
            return Some(ClientActionDisposition::KeepNavigator);
        }
        if self.worktrees.entry.is_none() && self.worktrees.launcher.hidden_opened_result() {
            self.worktrees.launcher.forget_terminal();
        }
        if self.worktrees.entry.is_none()
            && let Some(state) = self.state.as_ref()
        {
            self.worktrees
                .launcher
                .forget_stale_removal(state.cache().canonical_snapshot());
        }
        self.worktrees
            .launcher
            .reopen()
            .then_some(ClientActionDisposition::DismissNavigator)
    }

    /// `O`: the branches in reach that exist already, each with what choosing it does.
    pub(super) fn request_branches(&mut self) -> ClientActionDisposition {
        if let Some(held) = self.worktree_surface_held() {
            return held;
        }
        // The list is about the Workspace that a landing switch ends in.
        if self.switch_landing() {
            self.hold_intent(HeldIntent::Branches);
            return ClientActionDisposition::DismissNavigator;
        }
        if !self.open_action_menu(MenuTarget::Branches(None), None, false) {
            self.note_action_menu_unavailable();
        }
        ClientActionDisposition::KeepNavigator
    }

    /// The form of a new branch beside the focused Panel: `W`, a menu's row with what the menu
    /// `found` in reach, or New Worktree from the Start Agent picker with the `agent` its new
    /// Workspace's first shell runs. The picker's form opens over the open picker, which returns
    /// when the form is cancelled and closes once the form submits.
    pub(super) fn request_worktree(
        &mut self,
        agent: Option<&'static str>,
        found: Option<Box<Survey>>,
    ) -> ClientActionDisposition {
        if let Some(held) = self.worktree_surface_held() {
            return held;
        }
        let landing = self.switch_landing();
        let Some(deadlines) = OperationDeadlines::from_sample(self.clock.now()) else {
            return ClientActionDisposition::KeepNavigator;
        };
        let (Some(mailbox), Some(state)) = (self.mailbox.as_ref(), self.state.as_mut()) else {
            return ClientActionDisposition::KeepNavigator;
        };
        // A landing switch settles on its own: the key waits for it rather than being refused.
        if landing {
            self.hold_intent(HeldIntent::Worktree(agent));
            return ClientActionDisposition::DismissNavigator;
        }
        // A refused W starts nothing; say why instead of dropping the key.
        if let Some(notice) = state.worktree_refusal() {
            state.set_notice(notice);
            return ClientActionDisposition::KeepNavigator;
        }
        if !self.worktrees.ensure_lane() {
            return ClientActionDisposition::KeepNavigator;
        }
        if state.background_refresh_only() {
            self.hold_intent(HeldIntent::Worktree(agent));
            return ClientActionDisposition::DismissNavigator;
        }
        if agent.is_none() {
            self.board.close();
        }
        if mailbox.try_enqueue_worktree_preparation_for(
            state,
            &mut self.worktrees.launcher,
            found,
            agent,
            deadlines,
            &self.clock,
        ) {
            self.worktrees.entry = None;
            self.worktrees.read_at = None;
            ClientActionDisposition::DismissNavigator
        } else {
            if !self.worktrees.launcher.visible() {
                state.set_notice(WorkbenchClientNotice::LocalBusy);
            }
            ClientActionDisposition::KeepNavigator
        }
    }
    pub(super) fn apply_worktree_preparation(
        &mut self,
        mailbox: &Arc<CommandMailbox>,
        wait: super::super::mailbox::UiWaitKey,
        p: Preparation,
        source: Option<orchbee_workbench_protocol::WorktreeSource>,
        outcome: orchbee_workbench_protocol::WorkbenchSnapshotOutcome,
    ) -> bool {
        let changed = self.apply_refresh_event(mailbox, wait, p.generation, outcome);
        if self.retirement_failure.is_some() {
            self.worktrees
                .launcher
                .fail(WorktreeNotice::SourceUnavailable);
            return true;
        }
        let unchanged = self
            .state
            .as_ref()
            .and_then(|s| s.worktree_origin())
            .is_some_and(|current| p.origin.unchanged(&current));
        changed
            | self
                .worktrees
                .launcher
                .prepared(&p, source.filter(|_| unchanged))
    }
    pub(in crate::workbench_client) fn worktree_input_context(
        &self,
    ) -> Option<WorktreeInputContext> {
        self.view().worktree_input_context()
    }
    #[cfg(test)]
    pub(in crate::workbench_client) fn worktree_capture_claim(&self) -> bool {
        self.view().worktree_capture_claim()
    }
    pub(in crate::workbench_client) fn edit_worktree(
        &mut self,
        token: WorktreeToken,
        edit: WorktreeEdit<'_>,
    ) -> bool {
        if self.worktrees.launcher.token() != Some(token) {
            return false;
        }
        if !self.worktrees.launcher.accepts_input(token) {
            return true;
        }
        let stage = self.worktrees.launcher.view().map(|v| v.stage());
        if matches!(stage, Some(WorktreeStage::Waiting | WorktreeStage::Result)) {
            // Status reads run on their own; the only key a running or settled operation takes
            // is the retained removal's Stop Tracking.
            if matches!(edit, WorktreeEdit::Append("x") | WorktreeEdit::Abandon) {
                self.worktrees.launcher.prepare_remove_abandon(token);
            }
            return true;
        }
        self.worktrees.launcher.edit(token, edit)
    }
    /// `Enter`: the action of the control that holds the keys.
    pub(in crate::workbench_client) fn activate_worktree(&mut self, token: WorktreeToken) {
        if !self.worktrees.launcher.accepts_input(token) {
            return;
        }
        let focus = self
            .worktrees
            .launcher
            .view()
            .and_then(|view| view.removal_decision())
            .map(|decision| decision.focus);
        match focus {
            Some(ConfirmationControl::Cancel) => self.dismiss_worktree(token),
            Some(ConfirmationControl::Choice) => {
                self.worktrees
                    .launcher
                    .edit(token, WorktreeEdit::Append(" "));
            }
            Some(ConfirmationControl::Confirm) | None => self.commit_worktree(token, true),
        }
    }
    /// A press on the surface's primary button.
    pub(in crate::workbench_client) fn submit_worktree(&mut self, token: WorktreeToken) {
        self.commit_worktree(token, false);
    }
    /// `Esc` and Cancel, which first leave a field that opened inside the form.
    pub(in crate::workbench_client) fn dismiss_worktree(&mut self, token: WorktreeToken) {
        if !self.worktrees.launcher.leave_field(token) {
            self.close_worktree(token);
        }
    }
    /// The surface's close control, and a press outside it.
    pub(in crate::workbench_client) fn close_worktree(&mut self, token: WorktreeToken) {
        if self.worktrees.launcher.token() != Some(token) {
            return;
        }
        if self.worktrees.launcher.cancel_remove_recovery() {
            return;
        }
        if let Some(state) = self.state.as_ref()
            && self
                .worktrees
                .launcher
                .forget_stale_removal(state.cache().canonical_snapshot())
        {
            self.worktrees.entry = None;
            return;
        }
        if self.worktrees.launcher.retains_removal() {
            self.worktrees.launcher.dismiss();
            return;
        }
        if self.worktrees.launcher.terminal_result() {
            self.worktrees.launcher.forget_terminal();
            self.worktrees.entry = None;
        } else {
            self.worktrees.launcher.dismiss();
        }
    }
    pub fn after_worktree_draw(&mut self, draw: Option<ModalPresentation<WorktreeToken>>) {
        match draw {
            Some(ModalPresentation::Presented(token)) => {
                self.worktrees.launcher.draw(Some(token));
                // A branch chosen in the list is decided; it goes out once its surface is on
                // screen. A new one waits for the form's Create, whichever entry opened it.
                if let Some(plan) = self.worktrees.launcher.take_unsent() {
                    self.observe_worktree();
                    self.submit_worktree_start(plan);
                }
            }
            Some(ModalPresentation::NotPresented) => {
                if self.worktrees.launcher.geometry_blocked().is_some() {
                    self.worktrees.entry = None;
                }
            }
            None => self.worktrees.launcher.draw(None),
        }
    }
    /// What the primary button does, by a press on it or by `enter`, which a control of its own may
    /// take instead.
    fn commit_worktree(&mut self, token: WorktreeToken, enter: bool) {
        if self.worktrees.launcher.prepare_remove_resume(token) {
            return;
        }
        if self.worktrees.launcher.confirm_remove_abandon(token) {
            self.worktrees.entry = None;
            self.worktrees.read_at = None;
            return;
        }
        if let Some((plan, expected_attempt)) = self.worktrees.launcher.confirm_remove_resume(token)
        {
            let operation = plan.operation_id.clone();
            self.worktrees.read_at = None;
            self.observe_worktree();
            if !self.issue_worktree(Action::Resume {
                plan: Box::new(plan),
                expected_attempt,
            }) {
                self.worktrees
                    .launcher
                    .resume_settled(&operation, Err(false));
            }
            return;
        }
        if let Some(folder) = self.worktrees.launcher.form_folder().cloned() {
            let folders = TypedFolders::new(folder, self.host.home_environment.clone());
            // The first value that keeps the form from being submitted takes the keys.
            if self
                .worktrees
                .launcher
                .activate_control(token, &folders, enter)
                || self.worktrees.launcher.correct(token)
            {
                return;
            }
        }
        let Some(origin) = self.state.as_ref().and_then(|s| s.worktree_origin()) else {
            return;
        };
        let Some(operation) = self.worktree_request() else {
            return;
        };
        if let Some(plan) =
            self.worktrees
                .launcher
                .open_checked_out(token, operation.clone(), &origin)
        {
            self.observe_worktree();
            self.submit_worktree_start(plan);
            return;
        }
        self.worktrees
            .launcher
            .set_client_directory(self.host.client_directory.clone());
        let plan = match self.worktrees.launcher.confirm(token, operation, &origin) {
            Some(Confirmed::Start(plan)) => *plan,
            Some(Confirmed::Enter(workspace)) => {
                self.enter_workspace(&workspace);
                return;
            }
            None => return,
        };
        // The Start Agent picker under this form has done its part once the create is submitted.
        if matches!(
            &plan.intent,
            orchbee_workbench_protocol::WorktreeIntent::Create {
                agent_start: Some(_),
                ..
            }
        ) {
            self.board.close();
        }
        self.observe_worktree();
        self.submit_worktree_start(plan);
    }
    /// Starts one bounded observation window with a fresh read backoff.
    fn observe_worktree(&mut self) {
        self.worktrees.observation_until = Some(self.clock.now() + OBSERVATION_WINDOW);
        self.worktrees.read_delay = Duration::ZERO;
    }
    /// Schedules the next automatic read while the observation window is open; an earlier
    /// read requested by a change notification or the user is kept.
    fn schedule_worktree_read(&mut self) {
        if self.worktrees.observation_until.is_none() {
            return;
        }
        let delay = if self.worktrees.read_delay.is_zero() {
            FIRST_READ_DELAY
        } else {
            self.worktrees
                .read_delay
                .saturating_mul(2)
                .min(MAXIMUM_READ_DELAY)
        };
        self.worktrees.read_delay = delay;
        let at = self.clock.now() + delay;
        self.worktrees.read_at = Some(self.worktrees.read_at.map_or(at, |current| current.min(at)));
    }
    /// Opens `branch`, a row of the list that `survey` filled; its surface's first frame sends the
    /// operation.
    pub(super) fn open_branch(
        &mut self,
        origin: Origin,
        survey: &Survey,
        branch: &ExistingBranch,
    ) -> bool {
        let Some(operation) = self.worktree_request() else {
            return false;
        };
        self.worktrees
            .follows_none(origin.cache.canonical_snapshot())
            && self
                .worktrees
                .launcher
                .open_existing(origin, survey, branch, operation)
    }
    fn worktree_request(&self) -> Option<WorkbenchRequestId> {
        self.mailbox.as_ref()?.allocate_workbench_request_id().ok()
    }
    pub(super) fn issue_worktree(&mut self, action: Action) -> bool {
        self.issue_worktree_before(action, self.clock.now() + Duration::from_secs(10))
    }
    pub(super) fn issue_worktree_before(&mut self, action: Action, deadline: Instant) -> bool {
        if !self.worktrees.ensure_lane() {
            return false;
        }
        if self.clock.now() >= deadline
            || self.worktrees.lane.as_ref().is_none_or(|lane| !lane.idle())
        {
            return false;
        }
        let Ok(requests) = <[WorkbenchRequestId; 6]>::try_from(
            (0..6)
                .map_while(|_| self.worktree_request())
                .collect::<Vec<_>>(),
        ) else {
            return false;
        };
        self.worktrees.lane.as_ref().is_some_and(|lane| {
            lane.submit(Job {
                action,
                requests,
                deadline,
            })
        })
    }
    fn submit_worktree_start(&mut self, plan: Plan) {
        let operation = plan.operation_id.clone();
        if !self.issue_worktree(Action::Start(Box::new(plan))) {
            self.worktrees
                .launcher
                .start_settled(&operation, Err(false));
        }
    }
    pub(super) fn drive_worktree(&mut self) -> bool {
        self.worktrees.changes_dirty |= self
            .worktrees
            .changes
            .as_ref()
            .is_some_and(|changes| changes.changed().unwrap_or(true));
        if self.worktrees.changes_dirty && self.worktrees.launcher.pending() {
            self.worktrees.read_at = Some(self.clock.now());
        }
        let mut changed = false;
        if let Some(reply) = self.worktrees.lane.as_ref().and_then(|lane| lane.take()) {
            changed = true;
            match reply {
                Reply::Listing(result) => {
                    self.settle_listing(result);
                }
                Reply::Operation {
                    operation,
                    exchange,
                    result,
                    snapshot,
                } => {
                    let runs = matches!(&result, Ok(WorkbenchWorktreeOutcome::Available { status, .. })
                        if matches!(status.as_ref(), WorktreeOperationStatus::Pending { .. }));
                    let applied = match exchange {
                        Exchange::Resume => {
                            self.worktrees.launcher.resume_settled(&operation, result)
                        }
                        Exchange::Start => {
                            self.worktrees.launcher.start_settled(&operation, result)
                        }
                        Exchange::Read => self.worktrees.launcher.observed(&operation, result),
                    };
                    if applied {
                        let defaults = self.worktrees.launcher.take_new_defaults();
                        if !defaults.is_empty() {
                            let change = self.worktrees.launcher.defaults_change(&defaults);
                            self.keep_worktree_default(change);
                        }
                        if runs {
                            self.worktrees.observation_until =
                                Some(self.clock.now() + OBSERVATION_WINDOW);
                        }
                        // A refusal for the checkout's changes asks again in the open dialog.
                        self.worktrees.launcher.ask_again_for_changes();
                        if self.worktrees.launcher.terminal_result()
                            && self
                                .worktrees
                                .launcher
                                .operation()
                                .is_some_and(|op| op.plan.removal.is_some())
                            && let Some(state) = self.state.as_mut()
                        {
                            state.note_publication_hint();
                        }
                        if self.worktrees.launcher.pending() {
                            self.schedule_worktree_read();
                        } else {
                            self.worktrees.read_at = None;
                            if self.worktrees.launcher.notice() == WorktreeNotice::Opened {
                                self.begin_worktree_entry(snapshot.as_deref());
                            }
                        }
                    }
                }
            }
        }
        if self
            .worktrees
            .lane
            .as_ref()
            .is_some_and(|lane| lane.failed())
        {
            changed |= self.lose_listing();
            changed |= self.worktrees.launcher.carrier_lost();
            self.worktrees.read_at = None;
        }
        changed |= self.drive_sidebar_worktrees();
        changed |= self.drive_left_worktrees();
        changed |= self.drive_surveys();
        if self.worktrees.launcher.pending()
            && self
                .worktrees
                .observation_until
                .is_some_and(|until| self.clock.now() >= until)
        {
            self.worktrees
                .launcher
                .entry_notice(WorktreeNotice::Unknown);
            self.worktrees.read_at = None;
            self.worktrees.observation_until = None;
            changed = true;
        }
        if self
            .worktrees
            .read_at
            .is_some_and(|at| self.clock.now() >= at)
            && self.worktrees.lane.as_ref().is_none_or(|lane| lane.idle())
        {
            if let Some(plan) = self.worktrees.launcher.begin_read() {
                if self.worktrees.observation_until.is_none() {
                    self.observe_worktree();
                }
                if self.issue_worktree(Action::Read(Box::new(plan))) {
                    self.worktrees.changes_dirty = false;
                    self.worktrees.read_at = None;
                    changed = true;
                } else {
                    self.worktrees.read_at = None;
                    changed |= self.worktrees.launcher.carrier_lost();
                }
            } else {
                self.worktrees.read_at = None;
            }
        }
        changed |= self.worktrees.drive_removal_facts(self.clock.now());
        changed | self.drive_worktree_entry()
    }
}
