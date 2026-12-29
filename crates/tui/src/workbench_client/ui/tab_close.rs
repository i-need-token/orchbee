//! Adapts close confirmations, retained status reads, and draw receipts to Client state and
//! mailbox admission. It observes Server close truth without painting the
//! prompt, executing physical closure, or acknowledging a merely prepared frame.

use super::held_intent::{CloseRequestOutcome, CloseSubmission, ConfirmedClose};
use super::{PanelCloseConfirmationToken, WorkbenchClientUi, WorkbenchClientView};
use crate::client_view::{ClientActionDisposition, ClientKey};
use crate::localization::CloseImpact;
use crate::workbench_client::mailbox::{
    CloseAdmissionError, CommandMailbox, MutationResult, UiReply, UiWaitKey,
};
use crate::workbench_state;
use crate::workbench_state::{
    CarrierFailure, CloseOperation, CloseResult, OPERATION_TOTAL, OperationDeadlines,
    WorkbenchClientState,
};
use std::sync::Arc;

pub(crate) use crate::tui_presentation::ModalPresentation;
pub use crate::workbench_state::CloseConfirmationToken;
pub(crate) use crate::workbench_state::{CloseStatusKind, CloseStatusToken};

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct DrawReceipt {
    settings: Option<ModalPresentation<crate::native_settings::SettingsDraw>>,
    menu: Option<ModalPresentation<crate::action_menu::MenuDraw>>,
    position: Option<crate::startup_preference::Draw>,
    prompt: Option<ModalPresentation<CloseConfirmationToken>>,
    status: Option<CloseStatusToken>,
    rename: Option<ModalPresentation<super::RenameDraftToken>>,
    setup: Option<ModalPresentation<super::SetupToken>>,
    worktree: Option<ModalPresentation<super::WorktreeToken>>,
    panel_prompt: Option<ModalPresentation<PanelCloseConfirmationToken>>,
    workspace_prompt: Option<ModalPresentation<super::WorkspaceCloseToken>>,
    link_box: Option<ModalPresentation<crate::link_box::LinkBoxToken>>,
    end_question: Option<ModalPresentation<crate::processes_page::QuestionToken>>,
    /// The Start Agent picker's exact-episode draw verdict. `Presented` carries the
    /// successful viewport proof; `NotPresented` reports evaluated geometry.
    /// `None` revokes current proof because the picker was absent or covered.
    agent_board: Option<super::AgentBoardDraw>,
    attention: Option<crate::workbench_client::agent_attention::AgentAttentionDraw>,
    graphics: Vec<crate::workbench_client::PaneGraphicsDraw>,
    copy_crop: Option<crate::terminal_copy_mode::CopyCrop>,
    /// The input caret the frame keeps hidden: its program hides the cursor, or a chip covers it.
    hidden_caret: Option<ratatui::layout::Position>,
    /// The terminals whose last lines the frame's pictures-in-picture showed.
    pictures: Vec<crate::read_only_view::ReadOnlyTarget>,
    /// The terminals the frame showed in the panes of Areas without the focus, the front-most
    /// first.
    panel_views: Vec<crate::read_only_view::ReadOnlyTarget>,
    /// The Ports & Processes pages the frame showed.
    processes: Vec<crate::processes_page::Drawn>,
    /// The usage pages it showed.
    usage: Vec<crate::usage_page::Drawn>,
    /// Whether a one-time hint could have shown on the frame.
    hint_room: bool,
}

impl DrawReceipt {
    pub(crate) fn with_settings(
        mut self,
        draw: Option<ModalPresentation<crate::native_settings::SettingsDraw>>,
    ) -> Self {
        self.settings = draw;
        self
    }
    pub(crate) fn with_menu(
        mut self,
        draw: Option<ModalPresentation<crate::action_menu::MenuDraw>>,
    ) -> Self {
        self.menu = draw;
        self
    }
    pub fn position(&self) -> Option<&crate::startup_preference::Draw> {
        self.position.as_ref()
    }
    pub fn with_position(mut self, position: Option<crate::startup_preference::Draw>) -> Self {
        self.position = position;
        self
    }
    pub fn graphics_draws(&self) -> &[crate::workbench_client::PaneGraphicsDraw] {
        &self.graphics
    }
    pub fn with_graphics(
        mut self,
        graphics: Vec<crate::workbench_client::PaneGraphicsDraw>,
    ) -> Self {
        self.graphics = graphics;
        self
    }
    pub fn with_attention(
        mut self,
        attention: Option<crate::workbench_client::agent_attention::AgentAttentionDraw>,
    ) -> Self {
        self.attention = attention;
        self
    }
    pub(crate) fn with_copy_crop(
        mut self,
        crop: Option<crate::terminal_copy_mode::CopyCrop>,
    ) -> Self {
        self.copy_crop = crop;
        self
    }
    pub(crate) fn with_hidden_caret(mut self, caret: Option<ratatui::layout::Position>) -> Self {
        self.hidden_caret = caret;
        self
    }
    pub(crate) fn with_pictures(
        mut self,
        pictures: Vec<crate::read_only_view::ReadOnlyTarget>,
    ) -> Self {
        self.pictures = pictures;
        self
    }
    pub(crate) fn with_panel_views(
        mut self,
        panes: Vec<crate::read_only_view::ReadOnlyTarget>,
    ) -> Self {
        self.panel_views = panes;
        self
    }
    pub(crate) fn with_processes(mut self, pages: Vec<crate::processes_page::Drawn>) -> Self {
        self.processes = pages;
        self
    }
    pub(crate) fn with_usage(mut self, pages: Vec<crate::usage_page::Drawn>) -> Self {
        self.usage = pages;
        self
    }
    /// Where the host's hidden cursor rests after the frame, for the host's input method.
    pub(crate) fn hidden_caret(&self) -> Option<ratatui::layout::Position> {
        self.hidden_caret
    }
    pub(crate) fn with_agent_board(mut self, agent_board: Option<super::AgentBoardDraw>) -> Self {
        self.agent_board = agent_board;
        self
    }
    pub(crate) const fn with_worktree(
        mut self,
        worktree: Option<ModalPresentation<super::WorktreeToken>>,
    ) -> Self {
        self.worktree = worktree;
        self
    }

    pub(crate) const fn with_setup(
        mut self,
        setup: Option<ModalPresentation<super::SetupToken>>,
    ) -> Self {
        self.setup = setup;
        self
    }
    pub(crate) const fn new(
        prompt: Option<ModalPresentation<CloseConfirmationToken>>,
        status: Option<CloseStatusToken>,
    ) -> Self {
        Self {
            position: None,
            prompt,
            status,
            rename: None,
            setup: None,
            worktree: None,
            menu: None,
            settings: None,
            panel_prompt: None,
            workspace_prompt: None,
            link_box: None,
            end_question: None,
            agent_board: None,
            attention: None,
            graphics: Vec::new(),
            copy_crop: None,
            hidden_caret: None,
            pictures: Vec::new(),
            panel_views: Vec::new(),
            processes: Vec::new(),
            usage: Vec::new(),
            hint_room: false,
        }
    }
    pub(crate) const fn with_hint_room(mut self, room: bool) -> Self {
        self.hint_room = room;
        self
    }
    pub(crate) const fn hint_room(&self) -> bool {
        self.hint_room
    }
    pub(crate) const fn with_rename(
        mut self,
        rename: Option<ModalPresentation<super::RenameDraftToken>>,
    ) -> Self {
        self.rename = rename;
        self
    }
    pub(crate) const fn with_panel_close(
        mut self,
        panel_prompt: Option<ModalPresentation<PanelCloseConfirmationToken>>,
    ) -> Self {
        self.panel_prompt = panel_prompt;
        self
    }
    pub(crate) const fn with_workspace_close(
        mut self,
        prompt: Option<ModalPresentation<super::WorkspaceCloseToken>>,
    ) -> Self {
        self.workspace_prompt = prompt;
        self
    }
    pub(crate) const fn with_link_box(
        mut self,
        link_box: Option<ModalPresentation<crate::link_box::LinkBoxToken>>,
    ) -> Self {
        self.link_box = link_box;
        self
    }
    pub(crate) const fn with_end_question(
        mut self,
        question: Option<ModalPresentation<crate::processes_page::QuestionToken>>,
    ) -> Self {
        self.end_question = question;
        self
    }
    /// Whether this draw presented an editable text field and therefore placed
    /// the terminal cursor inside it — the exact assertion a renderer test can
    /// make without re-deriving modal layout.
    #[cfg(any(test, feature = "test-support"))]
    pub(crate) fn editing_cursor_shown(&self) -> bool {
        matches!(self.rename, Some(ModalPresentation::Presented(_)))
            || matches!(self.setup, Some(ModalPresentation::Presented(_)))
    }
}

/// One Tab of a batch close: its captured position and name, and the live Tab if it still exists.
type SetEntry<'a> = (usize, &'a str, Option<super::ClientTabView<'a>>);

pub struct CloseConfirmationView<'a> {
    inner: workbench_state::CloseConfirmationView<'a>,
    impact: CloseImpact,
    tab: Option<super::ClientTabView<'a>>,
    set: Vec<SetEntry<'a>>,
}

impl<'a> CloseConfirmationView<'a> {
    /// What closing ends, from the terminal facts this Client holds at this draw.
    pub(crate) const fn impact(&self) -> CloseImpact {
        self.impact
    }
    pub(crate) fn set_count(&self) -> Option<usize> {
        self.inner.set().map(|set| set.count())
    }
    /// What the person chose to close, which the confirmation names; `None` for one Tab or Panel.
    pub(crate) fn set_scope(&self) -> Option<crate::workbench_state::CloseSetScope> {
        self.inner.set().map(|set| set.scope())
    }
    /// The batch's Tab names, each as the Tab strip names its live Tab.
    pub(crate) fn set_labels(
        &self,
        locale: crate::localization::Locale,
    ) -> Option<Vec<(usize, std::borrow::Cow<'a, str>)>> {
        self.inner.set()?;
        Some(
            self.set
                .iter()
                .map(|&(position, captured, tab)| {
                    (position, super::live_tab_label(tab, captured, locale))
                })
                .collect(),
        )
    }
    #[cfg(test)]
    pub(crate) fn captured_set_labels(&self) -> Option<&'a [(usize, String)]> {
        self.inner.set().map(|set| set.labels())
    }
    pub(crate) const fn token(&self) -> CloseConfirmationToken {
        self.inner.token()
    }
    pub(crate) fn target_label(
        &self,
        locale: crate::localization::Locale,
    ) -> std::borrow::Cow<'a, str> {
        super::live_tab_label(self.tab, self.inner.target_label(), locale)
    }
    pub(crate) const fn interactive(&self) -> bool {
        self.inner.interactive()
    }
    pub(crate) const fn presentation(&self) -> crate::tui_presentation::PresentationPhase {
        self.inner.presentation()
    }
}

#[derive(Clone, Copy)]
pub(crate) struct CloseStatusView<'a> {
    inner: workbench_state::CloseStatusView<'a>,
    tab: Option<super::ClientTabView<'a>>,
    list_unavailable: bool,
}

impl<'a> CloseStatusView<'a> {
    pub(crate) const fn token(&self) -> CloseStatusToken {
        self.inner.token()
    }
    pub(crate) fn target_label(
        &self,
        locale: crate::localization::Locale,
    ) -> std::borrow::Cow<'a, str> {
        super::live_tab_label(self.tab, self.inner.target_label(), locale)
    }
    pub(crate) fn status(&self) -> CloseStatusKind {
        self.inner.status()
    }
    pub(crate) fn stopped(&self) -> bool {
        self.inner.stopped()
    }
    pub(crate) fn observation_paused(&self) -> bool {
        self.inner.observation_paused()
    }
    pub(crate) const fn unavailable(&self) -> bool {
        self.inner.unavailable()
    }
}

impl<'a> CloseStatusView<'a> {
    /// The status as text under an already resolved target name.
    pub(crate) fn text<'b>(&self, label: &'b str) -> crate::localization::CloseStatusText<'b> {
        crate::localization::CloseStatusText {
            label,
            kind: self.status(),
            stopped: self.stopped(),
            list_unavailable: self.list_unavailable,
        }
    }
}

#[cfg(test)]
impl<'a> From<&CloseStatusView<'a>> for crate::localization::CloseStatusText<'a> {
    fn from(status: &CloseStatusView<'a>) -> Self {
        Self {
            label: status.inner.target_label(),
            kind: status.status(),
            stopped: status.stopped(),
            list_unavailable: status.list_unavailable,
        }
    }
}

impl<'a> WorkbenchClientView<'a> {
    pub(crate) fn close_set_status(&self) -> Option<crate::workbench_state::CloseSetStatus> {
        self.state.as_ref()?.close_set_status()
    }
    pub(crate) fn close_confirmation(&self) -> Option<CloseConfirmationView<'a>> {
        let state = self.state.as_ref()?;
        if state.close_deciding() {
            return None;
        }
        let inner = state.close_confirmation()?;
        let impact = state.close_impact(
            &inner,
            workbench_state::ObservedEnds {
                settled: &|pane| self.pane_settled(pane),
                stopped: &|presentation| self.presentation_stop(presentation).is_some(),
            },
        );
        let tab = self.tab_by_id(inner.target_tab_id());
        let set = inner.set().map_or_else(Vec::new, |set| {
            set.entries()
                .map(|(position, label, id)| (position, label, self.tab_by_id(id)))
                .collect()
        });
        Some(CloseConfirmationView {
            inner,
            impact,
            tab,
            set,
        })
    }
    pub(crate) fn close_status(&self) -> Option<CloseStatusView<'a>> {
        self.state
            .as_ref()?
            .close_status()
            .map(|inner| self.close_status_view(inner))
    }
    pub(crate) fn announced_close_status(&self) -> Option<CloseStatusView<'a>> {
        self.state
            .as_ref()?
            .announced_close_status()
            .map(|inner| self.close_status_view(inner))
    }
    pub(crate) fn close_quiet_on_selected(&self) -> bool {
        self.state
            .as_ref()
            .is_some_and(|state| state.close_quiet_on_selected())
    }
    fn close_status_view(
        &self,
        inner: workbench_state::CloseStatusView<'a>,
    ) -> CloseStatusView<'a> {
        // A Panel close names its Panel as captured; a Tab close follows the Tab's live name.
        CloseStatusView {
            tab: if inner.panel() {
                None
            } else {
                self.tab_by_id(inner.target_tab_id())
            },
            inner,
            list_unavailable: self
                .state
                .as_ref()
                .is_some_and(|state| state.close_status_only()),
        }
    }
}

impl WorkbenchClientUi {
    pub(super) fn request_close_set(
        &mut self,
        ids: &[orchbee_workbench_protocol::WorkbenchTabId],
    ) -> Option<()> {
        self.request_close_set_in(ids, crate::workbench_state::CloseSetScope::Tabs)
    }

    /// Asks to close the Tabs `ids` as `scope`, the choice the confirmation names.
    fn request_close_set_in(
        &mut self,
        ids: &[orchbee_workbench_protocol::WorkbenchTabId],
        scope: crate::workbench_state::CloseSetScope,
    ) -> Option<()> {
        let (Some(mailbox), Some(state)) = (self.mailbox.as_ref(), self.state.as_mut()) else {
            return None;
        };
        mailbox
            .apply_local_for(state, |state| state.open_close_set_in(ids, scope))
            .ok()?;
        // A Tab closed by its [x] or a menu follows the same rule as the key, and so does a set:
        // the Server closes it unasked when nothing runs in any member.
        if let Some(token) = state
            .view()
            .close_confirmation()
            .map(|confirmation| confirmation.token())
        {
            self.begin_idle_close(super::idle_close::Target::Tab(token));
        }
        Some(())
    }

    /// Follows a set the Server holds, one exchange per lease: the Start a revision race refused
    /// goes again once this Client holds that revision, and an accepted set is read every quarter
    /// second or at once after a publication.
    pub(super) fn schedule_close_set(&mut self, mailbox: &Arc<CommandMailbox>) -> bool {
        let now = self.clock.now();
        let Some(state) = self.state.as_mut() else {
            return false;
        };
        let changed = state.settle_close_set(now);
        let resend = state.close_set_resend_due(now);
        if !resend && !state.close_set_read_due(now) {
            return changed;
        }
        let Some(deadline) = now.checked_add(OPERATION_TOTAL) else {
            return changed;
        };
        match mailbox.try_enqueue_close_for(
            state,
            deadline,
            &self.clock,
            |state, request, admitted_at| {
                if resend {
                    state.plan_tab_set_resend(request, deadline, admitted_at)
                } else {
                    state.plan_tab_set_read(request, deadline, admitted_at)
                }
            },
            WorkbenchClientState::begin_close_exchange,
        ) {
            Ok(_) => true,
            Err(CloseAdmissionError::Closed(closed)) => {
                self.retire(closed.failure());
                true
            }
            Err(_) => changed,
        }
    }
    pub fn close_worker_loss(&self) -> crate::workbench_state::CloseWorkerReturn {
        self.mailbox.as_ref().map_or(
            crate::workbench_state::CloseWorkerReturn::Missing {
                queued: None,
                deposited: None,
            },
            |mailbox| mailbox.close_worker_loss(),
        )
    }

    #[cfg(any(test, feature = "test-support"))]
    pub(in crate::workbench_client) fn settled_close_identity(
        &self,
    ) -> Option<&crate::workbench_state::CloseFlightKey> {
        self.state.as_ref()?.settled_close_identity()
    }

    #[cfg(any(test, feature = "test-support"))]
    pub(in crate::workbench_client) fn uncertain_close_identity(
        &self,
    ) -> Option<(
        &crate::workbench_state::CloseFlightKey,
        Option<&orchbee_workbench_protocol::WorkbenchRequestId>,
    )> {
        self.state.as_ref()?.uncertain_close_identity()
    }
    pub fn begin_status_recovery(&mut self) -> Option<(Arc<CommandMailbox>, crate::time::Clock)> {
        if !self.retirement_finalized || self.mailbox.is_some() {
            return None;
        }
        let state = self.state.as_mut()?;
        let seed = self.retired_mailbox_seed?;
        if !state.begin_close_status_recovery() {
            return None;
        }
        let mailbox = Arc::new(CommandMailbox::for_status_recovery(
            seed,
            state.latest_geometry(),
        ));
        self.mailbox = Some(Arc::clone(&mailbox));
        self.retirement_failure = None;
        self.retirement_finalized = false;
        self.pending_draws.clear();
        self.ordinary_poll_serial = None;
        Some((mailbox, self.clock.clone()))
    }

    pub(in crate::workbench_client) fn click_tab_close(
        &mut self,
        token: CloseConfirmationToken,
        confirm: bool,
    ) {
        if self
            .state
            .as_ref()
            .and_then(|state| state.view().close_confirmation())
            .is_some_and(|prompt| prompt.token() == token && prompt.interactive())
        {
            self.capture_tab_confirmation_key(
                token,
                if confirm {
                    ClientKey::Enter
                } else {
                    ClientKey::Escape
                },
            );
        }
    }

    #[cfg(any(test, feature = "test-support"))]
    pub(in crate::workbench_client) fn capture_confirmation_key(&mut self, key: ClientKey) -> bool {
        if let Some(token) = self
            .state
            .as_ref()
            .and_then(WorkbenchClientState::workspace_close_confirmation)
            .map(|prompt| prompt.token())
            && self.capture_workspace_close_key(token, key)
        {
            return true;
        }
        if let Some(token) = self
            .state
            .as_ref()
            .and_then(|state| state.view().panel_close_confirmation())
            .map(|prompt| prompt.token())
            && self.capture_panel_confirmation_key(token, key)
        {
            return true;
        }
        let Some(token) = self
            .state
            .as_ref()
            .and_then(|state| state.view().close_confirmation())
            .map(|prompt| prompt.token())
        else {
            return false;
        };
        self.capture_tab_confirmation_key(token, key)
    }

    pub(in crate::workbench_client) fn capture_tab_confirmation_key(
        &mut self,
        expected: CloseConfirmationToken,
        key: ClientKey,
    ) -> bool {
        let Some((actual, interactive)) = self
            .state
            .as_ref()
            .and_then(|state| state.view().close_confirmation())
            .map(|prompt| (prompt.token(), prompt.interactive()))
        else {
            return false;
        };
        if actual != expected {
            return false;
        }
        if self
            .state
            .as_mut()
            .is_some_and(|state| state.settle_stale_close_confirmations())
        {
            return true;
        }
        if !interactive {
            if key == ClientKey::Escape {
                self.apply_client_action(crate::client_view::ClientAction::CancelClose);
            }
            return true;
        }
        match key {
            ClientKey::Enter => {
                self.apply_client_action(crate::client_view::ClientAction::ConfirmClose);
            }
            ClientKey::Escape => {
                self.apply_client_action(crate::client_view::ClientAction::CancelClose);
            }
            ClientKey::ControlB | ClientKey::Plain(_) | ClientKey::Other => {}
        }
        true
    }

    pub(super) fn request_close_confirmation(&mut self) -> ClientActionDisposition {
        if self
            .request_close_from_intent(super::held_intent::CloseRequestIntent::CloseSelectedTab)
            .accepted()
        {
            ClientActionDisposition::DismissNavigator
        } else {
            ClientActionDisposition::KeepNavigator
        }
    }

    pub(super) fn set_close_busy_notice(&mut self) {
        if let Some(state) = self.state.as_mut()
            && state.reports_close_busy_notice()
        {
            state.set_notice(crate::localization::WorkbenchClientNotice::LocalBusy);
        }
    }

    pub(super) fn close_initiation_settling(&self) -> bool {
        if self.settling_for_user_action() {
            return true;
        }
        let Some(state) = self.state.as_ref() else {
            return false;
        };
        state.close_wait_pending(self.idle_close)
            || (self.idle_close
                && state.permits_held_close_scope()
                && self
                    .mailbox
                    .as_ref()
                    .is_some_and(|mailbox| mailbox.close_slot_busy()))
    }

    pub(super) fn replay_close_request_intent(
        &mut self,
        request: super::held_intent::CloseRequestIntent,
    ) -> CloseRequestOutcome {
        self.admit_close_request_intent(request, true)
    }

    pub(super) fn request_close_from_intent(
        &mut self,
        request: super::held_intent::CloseRequestIntent,
    ) -> CloseRequestOutcome {
        self.admit_close_request_intent(request, false)
    }

    fn open_current_close_confirmation(
        &mut self,
        panel: bool,
        child: Option<&orchbee_workbench_protocol::TerminalPresentationId>,
        content: Option<&str>,
    ) -> bool {
        let (Some(mailbox), Some(state)) = (self.mailbox.as_ref(), self.state.as_mut()) else {
            return false;
        };
        let target =
            if panel {
                mailbox
                    .apply_local_for(state, |state| match (child, content) {
                        (_, Some(content)) => state.open_content_close(content),
                        (Some(_), None) => state.open_panel_close_for(child),
                        (None, None) => state.open_panel_close_confirmation(),
                    })
                    .ok()
                    .map(|()| {
                        state.view().panel_close_confirmation().map(|confirmation| {
                            super::idle_close::Target::Panel(confirmation.token())
                        })
                    })
            } else {
                mailbox
                    .apply_local_for(state, WorkbenchClientState::open_close_confirmation)
                    .ok()
                    .map(|()| {
                        state.view().close_confirmation().map(|confirmation| {
                            super::idle_close::Target::Tab(confirmation.token())
                        })
                    })
            };
        let Some(target) = target else {
            return false;
        };
        if let Some(target) = target {
            self.begin_idle_close(target);
        }
        true
    }

    fn admit_close_request_intent(
        &mut self,
        request: super::held_intent::CloseRequestIntent,
        from_hold: bool,
    ) -> CloseRequestOutcome {
        use super::held_intent::CloseRequestIntent;
        let uncertain = from_hold
            && matches!(
                request,
                CloseRequestIntent::CloseSelectedTab
                    | CloseRequestIntent::CloseFocusedPanel
                    | CloseRequestIntent::CloseFocusedChild(_)
                    | CloseRequestIntent::CloseFocusedContent(_)
            )
            && self.take_destination_uncertainty();
        if self.state.is_none() {
            return CloseRequestOutcome::Refused;
        }
        if uncertain
            || self.mailbox.is_none()
            || (from_hold && self.surface_blocks_close_initiation())
        {
            if self.retirement_failure.is_none() {
                self.set_close_busy_notice();
            }
            return CloseRequestOutcome::Refused;
        }
        let Some(state) = self.state.as_ref() else {
            return CloseRequestOutcome::Refused;
        };
        let (holdable, menu_ids) = match &request {
            CloseRequestIntent::DrawnTabClose { location, tab } => {
                if state.cache().location() != location
                    || state.cache().tab_index(tab).is_none()
                    || state.view().tab_leaving(tab)
                {
                    return CloseRequestOutcome::NotApplicable;
                }
                (state.can_hold_close_set(std::slice::from_ref(tab)), None)
            }
            CloseRequestIntent::TabMenuClose {
                location,
                action,
                tab,
                expected_ids,
            } => {
                let current_ids = (state.cache().location() == location)
                    .then(|| super::tab_groups::close_tab_ids(state, tab, action.clone()))
                    .flatten();
                if current_ids.as_ref() != Some(expected_ids) {
                    if from_hold {
                        if let Some(state) = self.state.as_mut() {
                            state.set_notice(
                                crate::localization::WorkbenchClientNotice::WorkspaceChanged,
                            );
                        }
                        return CloseRequestOutcome::Refused;
                    }
                    return CloseRequestOutcome::NotApplicable;
                }
                let ids = current_ids.unwrap_or_default();
                (state.can_hold_close_set(&ids), Some(ids))
            }
            CloseRequestIntent::CloseSelectedTab => (state.can_hold_tab_close_confirmation(), None),
            CloseRequestIntent::CloseFocusedPanel => {
                (state.can_hold_panel_close_confirmation(), None)
            }
            CloseRequestIntent::CloseFocusedChild(child) => {
                if !self.child_terminal_actions()
                    || state
                        .focused_member()
                        .is_none_or(|member| &member.presentation != child)
                {
                    return CloseRequestOutcome::NotApplicable;
                }
                (state.can_hold_panel_close_confirmation(), None)
            }
            CloseRequestIntent::CloseFocusedContent(content) => {
                let held = state.active().and_then(|active| {
                    state
                        .cache()
                        .tabs()
                        .get(active.index())?
                        .panel(active.panel_index())
                });
                if !self.serves_area_commands()
                    || held.is_none_or(|panel| panel.content_position(content).is_none())
                {
                    return CloseRequestOutcome::NotApplicable;
                }
                (state.can_hold_panel_close_confirmation(), None)
            }
        };
        if !from_hold && holdable && self.close_initiation_settling() {
            if self.hold_close_request(request) {
                return CloseRequestOutcome::Held;
            }
            self.set_close_busy_notice();
            return CloseRequestOutcome::Refused;
        }
        // A close that ends one web page, the shown Tab's or the focused Panel's, closes that page.
        let page = match &request {
            CloseRequestIntent::DrawnTabClose { tab, .. } => self.shown_tab_page(tab),
            CloseRequestIntent::TabMenuClose { .. } => match menu_ids.as_deref() {
                Some([tab]) => self.shown_tab_page(tab),
                _ => None,
            },
            CloseRequestIntent::CloseSelectedTab => self
                .state
                .as_ref()
                .and_then(|state| state.active())
                .map(|active| active.key().anchor().tab_id().clone())
                .and_then(|tab| self.shown_tab_page(&tab)),
            CloseRequestIntent::CloseFocusedPanel => self.focused_page(),
            CloseRequestIntent::CloseFocusedChild(_)
            | CloseRequestIntent::CloseFocusedContent(_) => None,
        };
        let opened = match (&request, page) {
            (_, Some(page)) => self.close_page(page),
            (CloseRequestIntent::DrawnTabClose { tab, .. }, None) => {
                self.request_close_set(std::slice::from_ref(tab)).is_some()
            }
            (CloseRequestIntent::TabMenuClose { action, .. }, None) => {
                let scope = match action {
                    crate::action_menu::MenuAction::CloseArea => {
                        crate::workbench_state::CloseSetScope::Area
                    }
                    crate::action_menu::MenuAction::CloseFloatingArea => {
                        crate::workbench_state::CloseSetScope::FloatingWindow
                    }
                    _ => crate::workbench_state::CloseSetScope::Tabs,
                };
                menu_ids
                    .as_deref()
                    .is_some_and(|ids| self.request_close_set_in(ids, scope).is_some())
            }
            (CloseRequestIntent::CloseSelectedTab, None) => {
                self.open_current_close_confirmation(false, None, None)
            }
            (CloseRequestIntent::CloseFocusedPanel, None) => {
                self.open_current_close_confirmation(true, None, None)
            }
            (CloseRequestIntent::CloseFocusedChild(child), None) => {
                self.open_current_close_confirmation(true, Some(child), None)
            }
            (CloseRequestIntent::CloseFocusedContent(content), None) => {
                self.open_current_close_confirmation(true, None, Some(content))
            }
        };
        if opened {
            CloseRequestOutcome::Opened
        } else {
            self.set_close_busy_notice();
            CloseRequestOutcome::Refused
        }
    }

    pub(super) fn cancel_close(&mut self) -> ClientActionDisposition {
        self.release_held_close();
        if let Some(state) = &mut self.state {
            state.cancel_close_confirmation();
        }
        ClientActionDisposition::KeepNavigator
    }

    /// Confirms the armed prompt. Another close's status read or exchange, or a refresh, can hold
    /// the slot the close needs; the close then waits for it with its prompt open.
    pub(super) fn confirm_close(&mut self) -> ClientActionDisposition {
        let Some(token) = self
            .state
            .as_ref()
            .and_then(|state| state.view().close_confirmation())
            .map(|prompt| prompt.token())
        else {
            return ClientActionDisposition::KeepNavigator;
        };
        self.confirm_close_decision(ConfirmedClose::Tab(token))
    }

    /// Submits the armed confirmation's close, or the Start of its set, once. Any refusal but a
    /// closed mailbox is the slot being taken: planning refuses a confirmation that is not drawn,
    /// and the caller settles a drifted one before submitting.
    pub(super) fn submit_tab_close(&mut self) -> CloseSubmission {
        let Some(deadline) = self.clock.now().checked_add(OPERATION_TOTAL) else {
            return CloseSubmission::Ended;
        };
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return CloseSubmission::Ended;
        };
        let result = mailbox.try_enqueue_close_for(
            state,
            deadline,
            &self.clock,
            |state, request_id, _| state.plan_close_confirmation(request_id, deadline),
            WorkbenchClientState::begin_close_exchange,
        );
        match result {
            Ok(_) => CloseSubmission::Submitted,
            Err(CloseAdmissionError::Closed(closed)) => {
                self.retire(closed.failure());
                CloseSubmission::Ended
            }
            Err(_) => CloseSubmission::Waiting,
        }
    }

    pub(super) fn schedule_close_read(&mut self, mailbox: &Arc<CommandMailbox>) {
        let sampled = self.clock.now();
        let Some(state) = self.state.as_mut() else {
            return;
        };
        if !state.has_close_read_candidate(sampled) {
            return;
        }
        let Some(deadline) = sampled.checked_add(OPERATION_TOTAL) else {
            return;
        };
        let result = mailbox.try_enqueue_close_for(
            state,
            deadline,
            &self.clock,
            |state, request_id, admitted_at| {
                state.plan_close_read(request_id, deadline, admitted_at)
            },
            WorkbenchClientState::begin_close_exchange,
        );
        if let Err(CloseAdmissionError::Closed(closed)) = result {
            self.retire(closed.failure());
        }
    }

    /// Moves the selection off a Tab whose close the Server accepted, onto the Tab that
    /// `focus_return_after_tab_close` picks in this Workspace, else onto the survivor the removal
    /// would select, in the tick that applies the acceptance. The draw that leaves the Tab out of
    /// the strip already shows the new selection, while the Panel keeps the closing Tab's last
    /// frame until the next Tab's first one. The move is the Client's own: a refused admission
    /// reports nothing and a later tick tries again while the close is on its way.
    pub(super) fn follow_leaving_selection(&mut self, mailbox: &Arc<CommandMailbox>) -> bool {
        let Some(index) = self.focus_return_after_tab_close().or_else(|| {
            self.state
                .as_ref()
                .and_then(WorkbenchClientState::leaving_selection_successor)
        }) else {
            return false;
        };
        let Some(deadlines) = OperationDeadlines::from_sample(self.clock.now()) else {
            self.retire(CarrierFailure::Deadline);
            return true;
        };
        let Some(state) = self.state.as_mut() else {
            return false;
        };
        let result = mailbox.try_enqueue_switch_for(
            state,
            |state, generation| super::build_switch_to(state, index, generation, deadlines),
            |state, result, facts| {
                if result.is_ok() {
                    state.finish_switch_membership_admission(
                        facts.discarded(),
                        facts.inherited(),
                        facts.authorized_cleanup(),
                    );
                }
            },
        );
        match result {
            Ok(_generation) => {
                // As for any switch, state hides the old projections.
                self.pending_draws.clear();
                self.ordinary_poll_serial = None;
                true
            }
            Err(error) => {
                self.retire_for_admission(&error);
                false
            }
        }
    }

    /// Moves the keys off the Area of Tabs this window shows once the Server accepted the close of
    /// every Tab it holds, onto the Area beside it, in the tick that applies the acceptance, as
    /// the Area leaves the layout with its Tabs. The move is the Client's own: a refused admission
    /// reports nothing and a later tick tries again while the close is on its way.
    pub(super) fn follow_leaving_area(&mut self) -> bool {
        // A close consumed while the Area that left with it still showed ends once it no longer
        // does.
        if let Some(state) = self.state.as_mut() {
            state.prune_consumed_close_records();
        }
        let Some(neighbour) = self
            .state
            .as_ref()
            .filter(|state| state.context_selection_available())
            .and_then(WorkbenchClientState::leaving_area_neighbour)
        else {
            return false;
        };
        self.select_location(neighbour).is_some()
    }

    pub(super) fn apply_close_event(
        &mut self,
        mailbox: &Arc<CommandMailbox>,
        wait_key: UiWaitKey,
        operation: CloseOperation,
        outcome: CloseResult,
    ) -> bool {
        let Some(state) = self.state.as_mut() else {
            self.retire(CarrierFailure::Protocol);
            return true;
        };
        let focus = state.desired().cloned();
        let result = mailbox.deposit_ui_reply_before(&wait_key, &self.clock, |_| {
            state
                .settle_close_exchange(&operation, &outcome)
                .map_err(|_| CarrierFailure::AuthorityDivergence)?;
            Ok(UiReply::Close(operation.key().clone()))
        });
        match result {
            Ok(MutationResult::Applied) => {
                // A stopped Panel close shows its Panel again and moves a focus left on a closing
                // Panel onto it: a local focus move, which the mailbox learns as any other.
                if let Some(state) = self.state.as_ref()
                    && let Some(pane) = state.desired().filter(|pane| Some(*pane) != focus.as_ref())
                    && let Err(closed) =
                        mailbox.publish_desired(pane.clone(), state.focus_landing())
                {
                    self.retire(closed.failure());
                    return true;
                }
                self.validate_state()
            }
            Ok(MutationResult::Stale) => false,
            Err(error) => self.handle_event_error(error),
        }
    }

    pub fn after_close_draw(&mut self, receipt: DrawReceipt) {
        self.after_action_menu_draw(receipt.menu);
        self.after_settings_draw(receipt.settings);
        self.attention.after_draw();
        self.after_graphics_draw(receipt.graphics);
        if self.retirement_failure.is_none() {
            self.pictures.want(&receipt.pictures);
            self.panel_views.want(&receipt.panel_views);
        } else {
            self.pictures.close();
            self.panel_views.close();
        }
        if let Some(crop) = receipt.copy_crop {
            self.copy_mode.record_crop(crop);
        }
        if let Some(state) = &mut self.state {
            state.acknowledge_close_draw(
                receipt.prompt.and_then(ModalPresentation::into_presented),
                receipt.status,
            );
            if matches!(receipt.prompt, Some(ModalPresentation::NotPresented)) {
                let _ = state.settle_close_confirmation_not_presented();
            }
        }
        self.after_panel_close_draw(receipt.panel_prompt);
        self.after_workspace_close_draw(receipt.workspace_prompt);
        self.after_rename_draw(receipt.rename);
        self.after_setup_draw(receipt.setup);
        self.after_worktree_draw(receipt.worktree);
        self.after_agent_board_draw(receipt.agent_board);
        self.after_link_box_draw(receipt.link_box);
        self.after_end_question_draw(receipt.end_question);
        self.after_processes_draw(receipt.processes);
        self.after_usage_draw(receipt.usage);
        if let Some(draw) = receipt.attention {
            self.after_attention_draw(draw);
        }
    }
    pub fn invalidate_close_display(&mut self) {
        if let Some(state) = &mut self.state {
            state.invalidate_close_display();
            state.acknowledge_workspace_close_draw(None);
        }
        self.invalidate_panel_close_display();
    }
}
