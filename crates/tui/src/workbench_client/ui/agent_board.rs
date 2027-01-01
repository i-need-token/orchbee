//! The `WorkbenchClientUi` side of the Start Agent picker: opening and closing it, its input
//! capture, the Session's Agent catalog stream, the startup jobs it hands picked starts to, and
//! the places a picked start runs in.

use super::{
    Arc, CarrierFailure, ClientAction, ClientActionDisposition, OperationDeadlines,
    WorkbenchClientNotice, WorkbenchClientUi, build_switch_for_panel, finish_action,
};
#[cfg(test)]
use crate::agent_board::AgentBoardInputContext;
use crate::agent_board::picker::{PickedStart, PickerOutcome};
use crate::agent_board::start::StartPlace;
use crate::agent_board::start::jobs::Place;
use crate::agent_board::{
    AgentBoardControlTarget, AgentBoardDraw, AgentBoardEpisodeToken, AgentBoardToken,
    AgentBoardView,
};
use crate::client_view::{KeyCode, KeyEvent, Modifiers, PanelDirection};
use crate::workbench_client::lane_origin::LaneOrigin;
use crate::workbench_projection::{ClientContextLocation, ClientContextTarget};
use std::rc::Rc;
use std::time::Duration;

/// How long a lookup of installed Agents counts as recent. One runs the person's login shell, and
/// a pane's or a Workspace's menu opens for something else most of the time.
const RECENT_LOOKUP: Duration = Duration::from_secs(60);

impl WorkbenchClientUi {
    /// Gives each feature the port it needs to the Session's Server.
    pub fn set_agent_board_origin(&mut self, lanes: Rc<dyn LaneOrigin>) {
        // Snapshot publications only: output-only commits must not keep a refresh in flight.
        self.publications = lanes.watch_publications().ok();
        // A change made outside this Client shows at once, not when the shell's wait next ends.
        if let (Some(publications), Some(mailbox)) = (&self.publications, &self.mailbox) {
            let mailbox = Arc::downgrade(mailbox);
            publications.on_change(Box::new(move || {
                if let Some(mailbox) = mailbox.upgrade() {
                    mailbox.wake_ui();
                }
            }));
        }
        self.launch_profiles.set_origin(&*lanes);
        self.attention.set_origin(lanes.clone());
        self.reports.set_origin(lanes.clone());
        self.graphics.set_origin(lanes.clone());
        if let Some(mut overlays) = self.overlays.take() {
            overlays.close();
        }
        self.overlays = lanes.plugin_overlays();
        self.links.set_origin(lanes.clone());
        self.copy_query.set_origin(lanes.clone());
        self.popup.set_origin(lanes.clone());
        let mailbox = self.mailbox.as_ref().map(Arc::downgrade);
        let wake: Arc<dyn Fn() + Send + Sync> = Arc::new(move || {
            if let Some(mailbox) = mailbox.as_ref().and_then(std::sync::Weak::upgrade) {
                mailbox.wake_ui();
            }
        });
        self.pictures.set_origin(lanes.clone(), Arc::clone(&wake));
        self.panel_views
            .set_origin(lanes.clone(), Arc::clone(&wake));
        self.worktrees.set_origin(lanes.clone());
        self.settings.set_origin(lanes.clone());
        self.duplication.set_origin(lanes.clone());
        self.held_restore.set_origin(lanes.clone());
        self.machine_placement.set_origin(lanes.clone());
        self.carried_moves.set_origin(lanes.clone());
        self.link_boxes.set_origin(lanes.clone());
        self.page_commands.set_origin(lanes.clone());
        self.processes.set_origin(lanes.clone());
        self.usage.set_origin(lanes.clone(), wake);
        self.agent_confirmations.set_origin(lanes.clone());
        self.completion_acknowledgements.set_origin(lanes.clone());
        self.machine_release.set_origin(lanes.clone());
        self.start_jobs.set_origin(lanes.clone());
        self.terminal_runtime.set_origin(lanes.clone());
        self.agent_catalog.set_origin(lanes);
    }

    /// `Ctrl+B G`: the Start Agent picker, opened over whatever the Panel shows; a second press
    /// closes it.
    pub(super) fn open_agent_picker(&mut self) -> ClientActionDisposition {
        if self.retirement_failure.is_some() {
            return ClientActionDisposition::KeepNavigator;
        }
        if self.board.is_open() {
            self.board.close();
            return ClientActionDisposition::KeepNavigator;
        }
        if self.modal_owns_input() {
            if let Some(state) = self.state.as_mut() {
                state.set_notice(WorkbenchClientNotice::ModalOwnsInput);
            }
            return ClientActionDisposition::KeepNavigator;
        }
        let focus = self.focused_panel();
        let worktree = self.worktree_place_available();
        let elsewhere = self.picker_elsewhere();
        self.observe_session_capabilities();
        self.board.open_picker(focus.as_ref(), worktree, elsewhere);
        ClientActionDisposition::DismissNavigator
    }

    /// The picker's places whose terminal runs on another machine than this computer, where
    /// remote nodes run. That machine may not have this computer's Agents.
    fn picker_elsewhere(&self) -> crate::agent_board::picker::Elsewhere {
        use super::launch_profiles::NewTerminal;
        crate::agent_board::picker::Elsewhere {
            this_panel: self.focused_main_elsewhere(),
            new_tab: self.starts_elsewhere(NewTerminal::Tab),
            split: self.starts_elsewhere(NewTerminal::Split),
        }
    }

    /// Hands the picker the Session's current handshake answer, which a reconnect may have
    /// replaced, before it fixes its places.
    fn observe_session_capabilities(&mut self) {
        let answer = self.start_jobs.session_capabilities();
        self.board.observe_session_capabilities(answer.as_ref());
    }

    /// The new-Tab menu's Agents from the catalog already held, fixed when it opens, or `None`
    /// where the picker's new-Tab start would be hidden or refused, so the section is absent
    /// rather than disabled.
    pub(super) fn new_tab_menu_agents(&self) -> Option<Vec<&'static str>> {
        if self.view().no_current_workspace() {
            return None;
        }
        self.menu_agents()
    }

    /// A Workspace's Start Agent ▸ rows, as the new-Tab menu's, or `None` where no Agent can start
    /// there, so the row is absent.
    pub(super) fn menu_agents(&self) -> Option<Vec<&'static str>> {
        self.menu_agent_board()
            .map(crate::agent_board::AgentBoard::menu_agents)
    }

    /// Whether the last lookup of installed Agents ended, or was asked for, too short a while ago
    /// for a menu that opens for much else to ask for another.
    pub(super) fn looked_for_agents_recently(&self) -> bool {
        let now = self.clock.now();
        let asked = self
            .agent_catalog
            .refreshed_at()
            .is_some_and(|at| now.saturating_duration_since(at) < RECENT_LOOKUP);
        let ended = self.board.agents_checked_at();
        asked
            || self
                .clock
                .unix_millis()
                .zip(ended)
                // The Server's clock may be ahead of this one, which makes no lookup recent for as long.
                .and_then(|(now, at)| now.checked_sub(at))
                .is_some_and(|ago| Duration::from_millis(ago) < RECENT_LOOKUP)
    }

    /// The board whose Agents the menus list, or `None` where no Agent can start.
    pub(super) fn menu_agent_board(&self) -> Option<&crate::agent_board::AgentBoard> {
        (self.retirement_failure.is_none()
            && self
                .capabilities
                .supports(crate::tui_capabilities::Capability::AgentLaunch)
            && self.board.can_start_agent())
        .then_some(&self.board)
    }

    /// The Session's Agents as the sidebar last observed them.
    pub fn observe_session_agents(&mut self, agents: crate::agent_board::SessionAgents) {
        self.board.observe_session_agents(agents);
    }

    fn focused_panel(&self) -> Option<orchbee_workbench_protocol::WorkbenchPanelId> {
        self.state
            .as_ref()
            .and_then(|state| state.focus_panel_id().cloned())
    }

    /// Whether a modal surface or armed confirmation currently owns the
    /// input layer — the same surfaces the dispatcher's confirmation and
    /// draft capture arms serve before the picker layer is ever reached.
    pub(super) fn modal_owns_input(&mut self) -> bool {
        if self.settings_active() {
            return true;
        }
        if self.worktree_input_context().is_some() {
            return true;
        }
        if self.rename_input_context().is_some()
            || self.setup_input_context().is_some()
            || self.panel_close_confirmation_armed()
            || self.view().workspace_close_confirmation().is_some()
            || self.view().close_confirmation().is_some()
            || self.view().end_question().is_some()
        {
            return true;
        }
        false
    }

    #[cfg(test)]
    pub(in crate::workbench_client) fn agent_board_input_context(
        &self,
    ) -> Option<AgentBoardInputContext> {
        self.board.input_context()
    }

    /// Close the lane threads before the mailbox retires — the wake
    /// write interrupts any in-flight exchange so each join stays bounded.
    pub fn release_agent_lane(&mut self) {
        self.start_jobs.close();
        self.agent_catalog.close();
        self.terminal_runtime.close();
        self.page_commands.close();
        self.processes.close();
        self.usage.close();
        self.terminal_runtime_state = orchbee_workbench_protocol::TerminalRuntimeState::Serving;
        self.terminal_machines.clear();
        self.runtime_reattach = false;
        self.board.retire_start_catalog();
        self.settings.close();
        if !self.worktrees.close() {
            self.worktrees
                .launcher
                .entry_notice(super::WorktreeNotice::Unknown);
        }
        self.attention.close();
        self.reports.close();
        self.graphics.close();
        self.copy_query.close();
        self.copy_mode.close();
    }

    /// One key under picker capture. Consumed regardless — the capture
    /// layer guarantees nothing typed here ever reaches the pane.
    pub(in crate::workbench_client) fn capture_agent_board_key(
        &mut self,
        expected: AgentBoardEpisodeToken,
        event: &KeyEvent,
    ) -> bool {
        let Some(context) = self.board.input_context() else {
            return false;
        };
        if context.episode() != expected {
            return false;
        }
        if event.kind == crate::client_view::KeyKind::Release {
            return true;
        }
        // Esc clears the query first, then closes the picker.
        if event.code == KeyCode::Esc && event.mods == Modifiers::NONE {
            self.board.picker_escape();
            return true;
        }
        if !context.interactive() {
            return true;
        }
        self.observe_picker_elsewhere();
        if let PickerOutcome::Start(picked) = self.board.picker_key(*event) {
            self.run_picked_start(picked);
        }
        true
    }

    /// A place may have moved to another machine since the picker opened, so a key or click reads
    /// the machines again before it starts anything.
    fn observe_picker_elsewhere(&mut self) {
        let elsewhere = self.picker_elsewhere();
        self.board.observe_elsewhere(elsewhere);
    }

    /// Runs a start the picker accepted in the place it showed.
    fn run_picked_start(&mut self, picked: PickedStart) {
        match picked.place {
            StartPlace::ThisPanel(panel) => {
                // A start this Panel refuses moves to a new Tab, unless that Tab opens on another
                // machine.
                let fallback = !self.starts_elsewhere(super::launch_profiles::NewTerminal::Tab);
                if !self.start_jobs.start(
                    self.board.start_state(),
                    picked.provider,
                    Place::Panel(panel),
                    fallback,
                    self.clock.now(),
                ) {
                    if fallback {
                        self.start_in_new_tab(picked.provider);
                    } else {
                        self.board
                            .start_state()
                            .set_notice(crate::localization::AgentStartStatus::Failed);
                    }
                }
            }
            StartPlace::NewTab => self.start_in_new_tab(picked.provider),
            StartPlace::SplitRight => self.start_in_split(picked.provider, PanelDirection::Right),
            StartPlace::SplitDown => self.start_in_split(picked.provider, PanelDirection::Down),
            StartPlace::NewWorktree => {
                let _disposition = self.request_worktree_starting(
                    super::worktree_launch::WorktreeMode::Create,
                    Some(picked.provider),
                );
            }
        }
    }

    /// Asks the Server for a split of the focused Panel whose new shell runs the Agent as its
    /// first command, through the split keys' own action, so their refusals and notices apply.
    fn start_in_split(&mut self, provider: &'static str, direction: PanelDirection) {
        let _disposition =
            self.structure_action(super::StructureAction::SplitAgent(direction, provider));
    }

    /// The same new Tab in the Workspace a sidebar row names, which opens first when another
    /// Workspace is current.
    pub(super) fn start_in_workspace_new_tab(
        &mut self,
        provider: &'static str,
        location: ClientContextLocation,
    ) {
        let Some(session_id) = self.view().navigation_session().cloned() else {
            return;
        };
        let target = ClientContextTarget {
            location,
            session_id,
        };
        let _disposition = self.structure_action(super::StructureAction::CreateWorkspaceAgentTab(
            provider, target,
        ));
    }

    /// Asks the Server for a new Tab in the current Workspace whose shell runs the Agent as its
    /// first command, through the ordinary Tab creation; nothing is typed.
    pub(super) fn start_in_new_tab(&mut self, provider: &'static str) {
        if self.view().no_current_workspace() {
            if let Some(state) = self.state.as_mut() {
                state.set_notice(WorkbenchClientNotice::NoWorkspace);
            }
            return;
        }
        let _disposition =
            self.structure_action(super::StructureAction::CreateAgentTab(provider, None));
    }

    /// Moves refused starts to new Tabs. The Server delivers and watches each Agent a created
    /// Tab's or split's shell runs as its first command, reports one that did not happen on the
    /// Presentation, and lists it among the Session's recent providers.
    fn drive_start_places(&mut self) -> bool {
        let mut changed = false;
        while let Some(provider) = self.board.start_state().take_fallback() {
            self.start_in_new_tab(provider);
            changed = true;
        }
        changed
    }

    /// Settles the Session's catalog stream into the start state, then sends the new lookup an
    /// opened picker or menu asked for. Nothing is polled: the stream pushes every change.
    fn drive_agent_catalog(&mut self) -> bool {
        let session = self
            .state
            .as_ref()
            .map(|state| state.cache().session_id().clone());
        let mut changed = false;
        for event in self.agent_catalog.poll(session.as_ref(), &self.clock) {
            changed |= self.board.receive_agent_catalog(event);
        }
        if self.board.take_catalog_refresh() {
            self.agent_catalog.refresh(&self.clock);
        }
        changed
    }

    pub(in crate::workbench_client) fn scroll_agent_board(
        &mut self,
        token: &AgentBoardToken,
        up: bool,
        lines: usize,
    ) -> Option<AgentBoardToken> {
        self.board.scroll_painted(token, up, lines)
    }

    pub(in crate::workbench_client) fn click_agent_board_control(
        &mut self,
        target: &AgentBoardControlTarget,
    ) -> bool {
        if !self.board.drawn(target) {
            return false;
        }
        self.observe_picker_elsewhere();
        if let PickerOutcome::Start(picked) = self.board.picker_control(target) {
            self.run_picked_start(picked);
        }
        true
    }

    /// Backdrop dismissal: a press outside the painted picker surface.
    pub(in crate::workbench_client) fn agent_board_dismiss(&mut self) {
        self.board.close();
    }

    /// The renderer's read handle, `Some` only while the picker is open.
    pub(super) fn agent_board_view(&self) -> Option<AgentBoardView<'_>> {
        self.board
            .is_open()
            .then(|| AgentBoardView::new(&self.board))
    }

    /// Settles the renderer's exact episode verdict. A geometry-blocked first
    /// draw refuses the new picker; an admitted picker suspends and retains its
    /// state until a complete frame restores current draw proof.
    pub(in crate::workbench_client) fn after_agent_board_draw(
        &mut self,
        draw: Option<AgentBoardDraw>,
    ) {
        self.board.settle_draw(draw);
    }

    /// `select_tab` carrying the stable panel identity to focus after the
    /// switch lands — identical admission machinery, only the builder
    /// resolves `panel_id` instead of `panel(0)`.
    pub(super) fn select_tab_for_panel(
        &mut self,
        position: u8,
        panel_id: orchbee_workbench_protocol::WorkbenchPanelId,
    ) -> ClientActionDisposition {
        let Some(deadlines) = OperationDeadlines::from_sample(self.clock.now()) else {
            self.retire(CarrierFailure::Deadline);
            return ClientActionDisposition::KeepNavigator;
        };
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return ClientActionDisposition::KeepNavigator;
        };
        let result = mailbox.try_enqueue_switch_for(
            state,
            |state, generation| {
                build_switch_for_panel(
                    state,
                    ClientAction::SelectTab(position),
                    &panel_id,
                    generation,
                    deadlines,
                )
            },
            |state, result, facts| {
                if result.is_ok() {
                    state.finish_switch_membership_admission(
                        facts.discarded(),
                        facts.inherited(),
                        facts.authorized_cleanup(),
                    );
                }
                finish_action(state, result);
            },
        );
        match result {
            Ok(_generation) => {
                self.pending_draws.clear();
                self.ordinary_poll_serial = None;
                ClientActionDisposition::DismissNavigator
            }
            Err(error) => {
                self.retire_for_admission(&error);
                ClientActionDisposition::KeepNavigator
            }
        }
    }

    /// The per-tick picker drive: settle the catalog stream and the startup jobs, move refused
    /// starts to new Tabs and show a start notice. Runs inside the ordinary scheduler block.
    pub(super) fn drive_agent_board(&mut self) -> bool {
        let now = self.clock.now();
        let mut changed = self.drive_agent_catalog();
        changed |= self
            .board
            .drain_start(now, |start| self.start_jobs.drain(start));
        changed |= self.drive_start_places();
        if let Some(notice) = self.board.start_state().take_notice()
            && let Some(state) = self.state.as_mut()
        {
            state.set_notice(WorkbenchClientNotice::AgentStart(notice));
        }
        changed
    }
}

impl crate::agent_board::LivePlacementNames for super::WorkbenchClientView<'_> {
    fn terminal_title(
        &self,
        presentation: &orchbee_workbench_protocol::TerminalPresentationId,
        binding: Option<&crate::workbench_projection::ClientTerminalBinding>,
    ) -> Option<crate::terminal_title::ChromeName<'_>> {
        self.terminal_title_name(presentation, binding, None)
    }
}
