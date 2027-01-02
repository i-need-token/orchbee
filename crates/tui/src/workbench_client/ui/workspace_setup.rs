//! Adapts setup draft editing, quick creation, organization intents, draw evidence, and
//! correlated results to Client state and mailbox admission. It does not execute Server
//! commands or assume that a submitted setup already changed canonical membership.

use super::{
    ActionBuildError, ModalPresentation, WorkbenchClientUi, WorkbenchClientView, finish_action,
};
use crate::client_actions::ProjectFolder;
use crate::client_view::ClientActionDisposition;
use crate::workbench_client::mailbox::{
    CommandMailbox, MutationAdmissionError, MutationResult, RefreshSettlement, UiReply,
};
pub(crate) use crate::workbench_state::workspace_setup::WorkspaceCreationPreview;
use crate::workbench_state::workspace_setup::quick::{QuickPlace, QuickWorkspaceRequest};
pub(crate) use crate::workbench_state::workspace_setup::{
    LocationLabelTarget, SetupDraftView, SetupEdit, SetupStage, SetupStatus, SetupToken,
};
use crate::workbench_state::workspace_setup::{
    SetupIntent, SetupOperation, SetupResult, SetupWorkerEvidence,
};
use crate::workbench_state::{CarrierFailure, OperationDeadlines};
use orchbee_workbench_protocol::{
    MAXIMUM_DIRECTORY_PATH_BYTES, MAXIMUM_LABEL_LENGTH, WorkbenchProjectId,
};
use std::sync::Arc;
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct SetupInputContext {
    token: SetupToken,
    stage: SetupStage,
    remaining_scalars: usize,
    remaining_bytes: usize,
}
impl SetupInputContext {
    pub(crate) const fn token(self) -> SetupToken {
        self.token
    }
    pub(crate) const fn stage(self) -> SetupStage {
        self.stage
    }
    pub(crate) const fn remaining_scalars(self) -> usize {
        self.remaining_scalars
    }
    pub(crate) const fn remaining_bytes(self) -> usize {
        self.remaining_bytes
    }
}
impl<'a> WorkbenchClientView<'a> {
    /// Creation feedback never exposes a retired or ambiguous operation as a live target.
    pub(crate) fn workspace_creation_preview(&self) -> Option<WorkspaceCreationPreview<'a>> {
        if self.retirement_requested || self.retirement.is_some() {
            return None;
        }
        self.state.as_ref()?.workspace_creation_preview()
    }
    pub(crate) fn quick_workspace_recovery(
        &self,
    ) -> Option<crate::workbench_state::workspace_setup::quick::QuickRecovery<'a>> {
        self.state.as_ref()?.quick_workspace_recovery()
    }
    pub(crate) fn setup_draft(&self) -> Option<SetupDraftView<'a>> {
        self.state.as_ref()?.setup_draft()
    }
    pub(crate) fn setup_capture_claim(&self) -> bool {
        let draft = self.setup_draft();
        let draft = draft.filter(|draft| !draft.background());
        draft.is_some()
    }
    pub(crate) fn setup_input_context(&self) -> Option<SetupInputContext> {
        let draft = self.setup_draft()?;
        if draft.background() {
            return None;
        }
        draft.interactive().then_some(SetupInputContext {
            token: draft.token(),
            stage: draft.stage(),
            remaining_scalars: MAXIMUM_LABEL_LENGTH.saturating_sub(draft.text().chars().count()),
            remaining_bytes: MAXIMUM_DIRECTORY_PATH_BYTES.saturating_sub(draft.text().len()),
        })
    }
    pub(crate) fn setup_status(&self) -> Option<SetupStatus> {
        self.state.as_ref()?.setup_status()
    }
    pub(crate) fn workspace_directory_path(&self) -> Option<&'a str> {
        self.state.as_ref()?.workspace_directory_path()
    }
    pub(crate) fn workspace_directory_unconfigured(&self) -> bool {
        self.state
            .as_ref()
            .is_some_and(|state| state.workspace_directory_unconfigured())
    }
}
impl WorkbenchClientUi {
    /// The foreground creation projection has no live terminal target. Keep
    /// this admission fact independent of modal capture so navigation remains usable.
    pub(super) fn workspace_creation_replaces_content(&self) -> bool {
        {
            self.view()
                .workspace_creation_preview()
                .is_some_and(WorkspaceCreationPreview::replaces_content)
        }
    }

    pub(in crate::workbench_client) fn choose_setup_project(
        &mut self,
        token: SetupToken,
        index: usize,
    ) {
        if self.view().setup_draft().is_some_and(|draft| {
            matches!(
                draft.stage(),
                SetupStage::QuickName | SetupStage::QuickDirectory
            )
        }) {
            self.edit_setup_draft(token, SetupEdit::SelectDirectory(index));
            return;
        }
        if self
            .state
            .as_mut()
            .is_some_and(|state| state.choose_setup_project(token, index))
        {
            self.submit_setup_draft(token);
        }
    }

    pub(in crate::workbench_client) fn scroll_setup_projects(
        &mut self,
        token: SetupToken,
        up: bool,
        lines: usize,
    ) -> Option<SetupToken> {
        let state = self.state.as_mut()?;
        state
            .scroll_setup_projects(token, up, lines)
            .then(|| state.setup_draft().map(|draft| draft.token()))
            .flatten()
    }

    pub(super) fn request_workspace_organization(
        &mut self,
        request: Box<crate::workbench_state::workspace_setup::WorkspaceOrganizationRequest>,
    ) -> bool {
        if self.clock.now() >= request.deadline() {
            return false;
        }
        let Some(deadlines) = OperationDeadlines::from_sample(self.clock.now()) else {
            return false;
        };
        if request.direct() {
            if self.modal_owns_input() {
                return false;
            }
            let (Some(mailbox), Some(state)) = (self.mailbox.as_ref(), self.state.as_mut()) else {
                return false;
            };
            return mailbox
                .try_enqueue_sidebar_organization_for(state, &request, deadlines, &self.clock)
                .is_ok();
        }
        self.request_setup_draft(SetupIntent::Organize(request))
            .is_some()
    }
    pub fn cancel_project_quick_terminal_entry(&mut self) {
        if let Some(state) = self.state.as_mut() {
            state.cancel_project_quick_entry();
        }
    }

    pub fn take_project_quick_terminal_entry(&mut self) -> bool {
        // A newer native surface retires the return even if it closes before
        // attachment becomes Ready. The operation's own receipt is not a modal.
        if self.retirement_failure.is_some()
            || self.action_menu_active()
            || self.modal_owns_input()
            || self.copy_mode_active()
            || self.popup.captured()
            || self.board.is_open()
        {
            self.cancel_project_quick_terminal_entry();
            return false;
        }
        self.state
            .as_mut()
            .is_some_and(|state| state.take_project_quick_terminal_entry())
    }

    /// The Project the person just made without a Workspace, until the sidebar's row for its first
    /// one has the keyboard.
    pub(in crate::workbench_client) fn created_project(&self) -> Option<&WorkbenchProjectId> {
        self.state.as_ref()?.created_project()
    }

    pub(super) fn request_project_rename(
        &mut self,
        request: Box<crate::workbench_state::workspace_setup::ProjectRenameRequest>,
    ) -> Option<SetupToken> {
        if self.retirement_failure.is_some() {
            return None;
        }
        self.mailbox.as_ref()?.open_project_rename_draft_for(
            self.state.as_mut()?,
            request,
            &self.clock,
        )
    }
    pub(in crate::workbench_client) fn request_quick_workspace(&mut self) -> bool {
        self.request_quick_workspace_for(None)
    }
    /// Where a Workspace starts that has no other to start from: this computer's home folder, where
    /// that is known.
    pub(super) fn home_place(&self) -> Option<QuickPlace> {
        let path = crate::typed_folder::home_folder(&self.host.home_environment)?;
        Some(QuickPlace::Folder(ProjectFolder {
            path,
            machine: None,
        }))
    }

    /// The first Workspace of `project`, which has none.
    pub(super) fn request_first_workspace(&mut self, project: &WorkbenchProjectId) -> bool {
        let Some(deadlines) = OperationDeadlines::from_sample(self.clock.now()) else {
            return false;
        };
        let request = self.state.as_ref().and_then(|state| {
            let mut projects = state.cache().projects().iter();
            let project = projects.find(|known| known.project_id == *project)?;
            QuickWorkspaceRequest::capture(
                state,
                Some(project),
                self.home_place(),
                deadlines.total(),
            )
        });
        request.is_some() && self.request_quick_workspace_for(request)
    }

    pub(super) fn request_quick_workspace_for(
        &mut self,
        request: Option<QuickWorkspaceRequest>,
    ) -> bool {
        // Quick creation submits its prepared defaults; only the explicit
        // at-directory request opens the directory review.
        self.request_quick_workspace_with_review(request, false)
    }

    pub(super) fn request_quick_workspace_with_review(
        &mut self,
        request: Option<QuickWorkspaceRequest>,
        review_directory: bool,
    ) -> bool {
        if !self.admit_capability(crate::tui_capabilities::Capability::DirectoryInput) {
            return false;
        }
        if self.retirement_failure.is_some() {
            return false;
        }
        let Some(deadlines) = OperationDeadlines::from_sample(self.clock.now()) else {
            return false;
        };
        let request = request.or_else(|| {
            let state = self.state.as_ref()?;
            let place = self
                .home_place()
                .filter(|_| state.active_workspace().is_none())?;
            QuickWorkspaceRequest::capture(state, None, Some(place), deadlines.total())
        });
        let (Some(mailbox), Some(state)) = (self.mailbox.as_ref(), self.state.as_mut()) else {
            return false;
        };
        if review_directory {
            mailbox.try_enqueue_quick_preparation_with_review(
                state,
                deadlines,
                &self.clock,
                request,
                true,
            )
        } else {
            mailbox.try_enqueue_quick_preparation_for(state, deadlines, &self.clock, request)
        }
    }
    pub(super) fn apply_quick_preparation_event(
        &mut self,
        mailbox: &Arc<CommandMailbox>,
        wait: super::super::mailbox::UiWaitKey,
        preparation: crate::workbench_state::workspace_setup::quick::QuickPreparation,
        (cwd, home): (
            Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
            Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
        ),
        outcome: orchbee_workbench_protocol::WorkbenchSnapshotOutcome,
    ) -> bool {
        let Some(state) = self.state.as_mut() else {
            self.retire(CarrierFailure::Protocol);
            return true;
        };
        let Some(active) = state.take_quick_preparation(&preparation) else {
            self.retire(CarrierFailure::Protocol);
            return true;
        };
        let changed = self.apply_refresh_event(mailbox, wait, preparation.generation, outcome);
        if active
            && self.retirement_failure.is_none()
            && let Some(state) = self.state.as_mut()
        {
            state.finish_quick_preparation(
                &preparation,
                cwd,
                self.host.locale,
                home_environment(
                    &self.host.home_environment,
                    preparation.machine.is_some(),
                    home,
                ),
            );
        }
        if let Some((token, _)) = self
            .state
            .as_ref()
            .and_then(|state| state.quick_continuation())
        {
            self.submit_setup_draft(token);
        }
        changed || active
    }
    pub fn setup_worker_loss(&self) -> Option<SetupWorkerEvidence> {
        self.mailbox
            .as_ref()
            .and_then(|mailbox| mailbox.setup_worker_loss())
    }
    pub fn finalize_setup_worker(&mut self, evidence: Option<SetupWorkerEvidence>) -> bool {
        evidence.is_none_or(|evidence| {
            self.state
                .as_mut()
                .is_some_and(|state| state.retain_setup_worker(evidence))
        })
    }
    pub(in crate::workbench_client) fn request_setup_draft(
        &mut self,
        intent: SetupIntent,
    ) -> Option<SetupToken> {
        if self.retirement_failure.is_some() {
            return None;
        }
        self.mailbox
            .as_ref()?
            .open_setup_draft_for(self.state.as_mut()?, intent)
    }
    #[cfg(test)]
    pub(in crate::workbench_client) fn setup_capture_claim(&self) -> bool {
        self.view().setup_capture_claim()
    }
    pub(in crate::workbench_client) fn setup_input_context(&self) -> Option<SetupInputContext> {
        self.view().setup_input_context()
    }
    pub(in crate::workbench_client) fn edit_setup_draft(
        &mut self,
        token: SetupToken,
        edit: SetupEdit<'_>,
    ) -> bool {
        let Some(draft) = self.state.as_ref().and_then(|state| state.setup_draft()) else {
            return false;
        };
        if draft.token() != token {
            return false;
        }
        if !draft.interactive() {
            return true;
        }
        self.state
            .as_mut()
            .is_some_and(|state| state.edit_setup_draft(token, edit))
    }
    pub(in crate::workbench_client) fn cancel_setup_draft(&mut self, token: SetupToken) {
        if let Some(state) = self.state.as_mut() {
            state.cancel_setup_draft(token);
        }
    }
    pub(in crate::workbench_client) fn close_setup_draft(&mut self, token: SetupToken) {
        if let Some(state) = self.state.as_mut() {
            state.close_setup_draft(token);
        }
    }
    pub(in crate::workbench_client) fn after_setup_draw(
        &mut self,
        token: Option<ModalPresentation<SetupToken>>,
    ) {
        let Some(state) = self.state.as_mut() else {
            return;
        };
        match token {
            Some(ModalPresentation::Presented(token)) => {
                state.acknowledge_setup_draw(Some(token));
            }
            Some(ModalPresentation::NotPresented) => {
                state.acknowledge_setup_draw(None);
                let _ = state.settle_setup_draft_not_presented();
            }
            None => state.acknowledge_setup_draw(None),
        }
    }
    pub fn invalidate_setup_display(&mut self) {
        self.after_setup_draw(None);
    }
    pub(in crate::workbench_client) fn submit_setup_draft(
        &mut self,
        token: SetupToken,
    ) -> ClientActionDisposition {
        let hidden_unaccepted = self.state.as_ref().is_some_and(|state| {
            state
                .setup_draft()
                .is_some_and(|draft| draft.token() == token && !draft.interactive())
                && state.quick_continuation().is_none()
        });
        if hidden_unaccepted {
            return ClientActionDisposition::KeepNavigator;
        }
        if self.state.as_mut().is_some_and(|state| {
            state.settle_stale_quick_workspace() | state.settle_stale_project_rename()
        }) {
            return ClientActionDisposition::KeepNavigator;
        }
        let continuation = self
            .state
            .as_ref()
            .and_then(|state| state.quick_continuation())
            .filter(|(current, _)| *current == token)
            .map(|(_, deadlines)| deadlines);
        let Some(deadlines) =
            continuation.or_else(|| OperationDeadlines::from_sample(self.clock.now()))
        else {
            return ClientActionDisposition::KeepNavigator;
        };
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return ClientActionDisposition::KeepNavigator;
        };
        if continuation.is_none() && state.reveal_setup_errors(token) {
            return ClientActionDisposition::KeepNavigator;
        }
        if state.advance_setup_picker(token) {
            return ClientActionDisposition::KeepNavigator;
        }
        match mailbox.try_enqueue_setup_for(state, token, deadlines, &self.clock) {
            Ok(()) => ClientActionDisposition::KeepNavigator,
            Err(MutationAdmissionError::Closed(closed)) => {
                self.retire(closed.failure());
                ClientActionDisposition::KeepNavigator
            }
            Err(_) => {
                if continuation.is_some() {
                    state.abort_quick_continuation(token);
                }
                ClientActionDisposition::KeepNavigator
            }
        }
    }
    pub(super) fn refresh_workspace_setup(&mut self) -> ClientActionDisposition {
        let Some(deadlines) = OperationDeadlines::from_sample(self.clock.now()) else {
            return ClientActionDisposition::KeepNavigator;
        };
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return ClientActionDisposition::KeepNavigator;
        };
        let result = mailbox.try_enqueue_context_selection_for(
            state,
            deadlines,
            &self.clock,
            |state, generation| {
                if !state.setup_recovery() || !state.start_pending_refresh(generation) {
                    return Err(ActionBuildError::Busy);
                }
                state.reset_setup_recovery_deadlines(deadlines);
                Ok(())
            },
            finish_action,
        );
        if let Err(error) = result {
            self.retire_for_admission(&error);
        }
        ClientActionDisposition::KeepNavigator
    }
    pub(super) fn apply_workspace_setup_event(
        &mut self,
        mailbox: &Arc<CommandMailbox>,
        wait: super::super::mailbox::UiWaitKey,
        operation: SetupOperation,
        outcome: SetupResult,
    ) -> bool {
        let Some(state) = self.state.as_mut() else {
            self.retire(CarrierFailure::Protocol);
            return true;
        };
        match outcome {
            SetupResult::Committed { known, outcome } => {
                if known.operation != operation
                    || !state.retain_setup_worker(SetupWorkerEvidence::Known(*known))
                {
                    self.retire(CarrierFailure::Protocol);
                    return true;
                }
                let changed =
                    self.apply_refresh_event(mailbox, wait, operation.generation, *outcome);
                if let Some((token, _)) = self
                    .state
                    .as_ref()
                    .and_then(|state| state.quick_continuation())
                {
                    self.submit_setup_draft(token);
                }
                changed
            }
            result @ (SetupResult::OutcomeUnknown
            | SetupResult::NotApplied
            | SetupResult::DirectoryRefused(_)
            | SetupResult::LaunchRequestTooLarge
            | SetupResult::MachineDisconnected
            | SetupResult::Stale
            | SetupResult::ConfirmationRequired) => {
                self.end_held_tab_moves();
                let Some(state) = self.state.as_mut() else {
                    self.retire(CarrierFailure::Protocol);
                    return true;
                };
                let unknown = matches!(result, SetupResult::OutcomeUnknown);
                let stale = matches!(result, SetupResult::Stale);
                let too_large = matches!(result, SetupResult::LaunchRequestTooLarge);
                let disconnected = matches!(result, SetupResult::MachineDisconnected);
                let refused = match result {
                    SetupResult::DirectoryRefused(error) => Some(error),
                    _ => None,
                };
                let result = mailbox.deposit_ui_reply_before(&wait, &self.clock, |transaction| {
                    let settled = if unknown {
                        state.settle_setup_unknown(&operation)
                    } else {
                        state.settle_setup_refusal(&operation, stale)
                    };
                    if !settled {
                        return Err(CarrierFailure::Protocol);
                    }
                    if too_large {
                        state.setup_launch_too_large();
                    }
                    // A person disconnected the machine: its notice names the machine and says
                    // how to connect it.
                    if disconnected {
                        state.refuse_for_machine(crate::machine_refusal::Refusal {
                            refused: crate::machine_refusal::Refused::NewWorkspace,
                            machine: operation.launch_machine(),
                        });
                    }
                    if let Some(error) = refused {
                        state.reopen_refused_directory(&operation, error);
                    }
                    let prepared = crate::workbench_state::PreparedRefresh::DefiniteFailure {
                        generation: operation.generation,
                        baseline_revision: state.cache().revision(),
                    };
                    let decision =
                        state.apply_prepared_refresh(prepared, transaction.observed_at());
                    Ok(UiReply::Refresh(RefreshSettlement::new(
                        decision,
                        state.desired().cloned(),
                    )))
                });
                match result {
                    Ok(MutationResult::Applied) => self.validate_state(),
                    Ok(MutationResult::Stale) => false,
                    Err(error) => self.handle_event_error(error),
                }
            }
        }
    }
}

/// What `~` names in the directory box: this computer's home variables, `local`, for a Workspace
/// here, else the home the other machine reports, in its own system's variable; nothing where that
/// machine did not say, so `~` names no folder of this computer there.
fn home_environment(
    local: &[(String, std::ffi::OsString)],
    elsewhere: bool,
    home: Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
) -> Vec<(String, std::ffi::OsString)> {
    if !elsewhere {
        return local.to_vec();
    }
    home.map(|home| {
        let name = if home.as_str().starts_with('/') {
            "HOME"
        } else {
            "USERPROFILE"
        };
        vec![(name.to_owned(), home.as_str().into())]
    })
    .unwrap_or_default()
}
