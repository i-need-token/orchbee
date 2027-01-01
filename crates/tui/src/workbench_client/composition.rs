//! The interactive Workbench Client over a host: it owns the connection task's lifetime and
//! composes the feature lanes, UI state, terminal input and draw settlement, and the host adds its
//! own work through [`ClientHost`]. Server retains canonical membership and Worker retains physical
//! execution; retiring this Client does not terminate its retained terminals.

// module-layer: composition

mod status_recovery;

use super::{
    client_control, configuration, connection, input, lane_origin, mailbox, presentation_rows,
    shell_surface::ShellSurface, ui, window_title,
};
use crate::localization::TerminalStatus;
use crate::time::Clock;
use crate::tui_hit_map::ListScrollTarget;
use crate::workbench_projection::ClientContextTarget;
use crate::{
    client_view::{ClientAction, ClientActionDisposition},
    workbench_client::input::{
        InputAction, LayoutAction, PageGesture, PaneAdmission, PaneInput, RenameAction,
        SetupAction, SurfaceAction, SurfaceInput, TerminalInputPort, TerminalInputUnavailable,
        TerminalObservation,
    },
};
use orchbee_client_exchange::time::Instant;
use orchbee_client_server_protocol::Geometry;
use std::{io, rc::Rc};
use ui::{
    CaptureContext, ContextNavigationAdmission, DrawReceipt, NavigationHold, RetainedFrameBank,
    WorkbenchClientView,
};

/// What a host adds to the Workbench Client it composes: its own work in each tick, the notices
/// of its own start, the position a draw settles, the claim on an automatic notification, the
/// release update, and its own stop. A host that adds nothing keeps every default, as `()` does.
pub trait ClientHost {
    /// The host's own work after each tick of the UI; true when what shows changed.
    fn tick(&mut self, _ui: &mut ui::WorkbenchClientUi) -> bool {
        false
    }

    /// Reports what the host's own start found, once the Client's startup draw is ready.
    fn finish_startup(&mut self, _ui: &mut ui::WorkbenchClientUi) {}

    /// The place a successful draw showed, which a host that remembers positions keeps.
    fn position_drawn(&mut self, _position: &crate::startup_preference::Position) {}

    /// Whether this Client raises the automatic notification about `event`: false when another
    /// Client of the same computer claimed it first.
    fn claims_notification(&self, _event: &crate::agent_notifications::NotificationEvent) -> bool {
        true
    }

    /// Switches to the version the Update control offers; unavailable without one.
    fn switch_to_update(&mut self) -> crate::update_status::UpdateSwitch {
        crate::update_status::UpdateSwitch::Unavailable
    }

    /// Starts the release check About asks for, and shows its state there.
    fn check_for_updates(&mut self, _ui: &mut ui::WorkbenchClientUi) {}

    /// Asks the host's own background work to stop; never waits.
    fn request_stop(&mut self) {}

    /// Observes the host's own background work against `deadline`, after `request_stop`.
    ///
    /// # Errors
    /// TimedOut when that work is still running at the deadline.
    fn stop_before(&mut self, _deadline: Instant) -> io::Result<()> {
        Ok(())
    }
}

/// A host that adds nothing.
impl ClientHost for () {}

enum ClientBackend {
    Native(Box<ui::WorkbenchClientUi>),
}

impl ClientBackend {
    fn native_mut(&mut self) -> Option<&mut ui::WorkbenchClientUi> {
        match self {
            Self::Native(native) => Some(native),
        }
    }
}

/// The Workbench Client that a host composes, as the module documentation describes.
pub struct WorkbenchClient<H: ClientHost> {
    configuration: Option<configuration::Watcher>,
    notifications: Option<crate::notifications::subscription::Subscription>,
    window_title: Option<window_title::Subscription>,
    terminal_titles:
        Option<presentation_rows::Subscription<orchbee_workbench_protocol::PresentationTitleRow>>,
    agent_confirmations: Option<
        presentation_rows::Subscription<orchbee_workbench_protocol::PresentationConfirmationRow>,
    >,
    /// When the Session's handshake answer is next asked whether it serves confirmation rows.
    agent_confirmations_check: Option<Instant>,
    client_control: Option<ui::control_steps::ClientControl>,
    backend: ClientBackend,
    /// The mailbox's worker side, until retirement takes its evidence.
    connection: Option<Box<dyn connection::ClientConnection>>,
    retirement_redraw_pending: bool,
    /// The Client Connection's operation clock, which the UI reads too.
    clock: Clock,
    /// The port through which this Client's own streams and lanes reach the Session's Server.
    lanes: Option<Rc<dyn lane_origin::LaneOrigin>>,
    host: H,
}

impl<H: ClientHost> WorkbenchClient<H> {
    /// Composes `ui` with the connection task that serves its mailbox's worker side, the port its
    /// lanes and streams open, and the client controller, measured on `clock`, the Client
    /// Connection's operation clock that the UI reads too. Without a connection the Client starts
    /// as it is after its connection ended; without lanes it opens no stream or lane of its own.
    pub fn new(
        ui: ui::WorkbenchClientUi,
        clock: Clock,
        connection: Option<Box<dyn connection::ClientConnection>>,
        lanes: Option<Rc<dyn lane_origin::LaneOrigin>>,
        client_control: Option<ui::control_steps::ClientControl>,
        host: H,
    ) -> Self {
        Self {
            configuration: None,
            notifications: None,
            window_title: None,
            terminal_titles: None,
            agent_confirmations: None,
            agent_confirmations_check: None,
            client_control,
            backend: ClientBackend::Native(Box::new(ui)),
            connection,
            retirement_redraw_pending: false,
            clock,
            lanes,
            host,
        }
    }

    /// The host's own part of this Client.
    pub fn host(&self) -> &H {
        &self.host
    }

    /// The host's own part of this Client, to change.
    pub fn host_mut(&mut self) -> &mut H {
        &mut self.host
    }

    /// Reuse this Client for one physically verified, exact sidebar Agent destination.
    pub fn navigate_agent(
        &mut self,
        target: &crate::machine_agents::Target,
    ) -> ContextNavigationAdmission {
        self.backend
            .native_mut()
            .map_or(ContextNavigationAdmission::Unavailable, |native| {
                native.navigate_agent(target)
            })
    }

    /// Reuse this Client for one exact main terminal of `context`.
    pub fn navigate_main_terminal(
        &mut self,
        context: &ClientContextTarget,
        member: &crate::workbench_projection::ClientMemberTarget,
    ) -> ContextNavigationAdmission {
        self.backend
            .native_mut()
            .map_or(ContextNavigationAdmission::Unavailable, |native| {
                native.navigate_main_terminal(context, member)
            })
    }

    /// Reuse this Client for the Workspace or Space `target` names.
    pub fn navigate_context(&mut self, target: &ClientContextTarget) -> ContextNavigationAdmission {
        self.backend
            .native_mut()
            .map_or(ContextNavigationAdmission::Unavailable, |native| {
                native.navigate_context(target)
            })
    }

    /// Reports the user's direct navigation that the shell still holds for this Client because
    /// an earlier switch or a read keeps it from admission, or `None` once it was admitted or the
    /// selection ended. Meanwhile keys aim at its destination and held invocations wait for it.
    pub fn observe_direct_navigation(&mut self, target: Option<&ClientContextTarget>) {
        if let Some(native) = self.backend.native_mut() {
            native.observe_direct_navigation(target);
        }
    }

    /// Bind or release the shell's waiter without transferring mailbox ownership.
    pub fn set_ui_wakeup<W: mailbox::UiWake + 'static>(&mut self, wakeup: Option<W>) {
        if let Some(native) = self.backend.native_mut() {
            native.set_ui_wakeup(wakeup.map(|wakeup| Box::new(wakeup) as Box<dyn mailbox::UiWake>));
        }
    }

    /// Starts Client-owned Agent attention and Panel report reads without awaiting their interval.
    pub fn expedite_agent_reads(&mut self) {
        if let Some(native) = self.backend.native_mut() {
            native.expedite_agent_reads();
        }
    }

    /// Time until an idle viewer poll becomes eligible; worker results wake sooner.
    pub fn next_poll_delay(&self) -> Option<std::time::Duration> {
        match &self.backend {
            ClientBackend::Native(native) => native.next_poll_delay(),
        }
    }

    /// The frames this Client keeps of its terminals, for a Client that replaces it.
    pub fn retained_frame_bank(&self) -> Option<RetainedFrameBank> {
        match &self.backend {
            ClientBackend::Native(native) => Some(native.retained_frame_bank()),
        }
    }

    /// Takes the frames an older Client kept, until this one draws its own.
    pub fn inherit_retained_frame_bank(&mut self, older: RetainedFrameBank) {
        if let Some(native) = self.backend.native_mut() {
            native.inherit_retained_frame_bank(older);
        }
    }

    /// Leaves this Client in the background while another machine shows: closes its control
    /// work and streams and returns the host focus it last saw.
    pub fn suspend_machine(&mut self) -> Option<bool> {
        let focus = self.backend.native_mut().and_then(|native| {
            let focus = native.host_focus();
            native.observe_focus(false);
            focus
        });
        if let Some(mut control) = self.client_control.take() {
            control.close();
        }
        if let Some(mut listener) = self.notifications.take() {
            listener.close();
        }
        if let Some(mut watcher) = self.window_title.take() {
            watcher.close();
        }
        if let Some(mut titles) = self.terminal_titles.take() {
            titles.close();
        }
        if let Some(mut confirmations) = self.agent_confirmations.take() {
            confirmations.close();
        }
        focus
    }
    /// Shows this Client again with the host `focus` the shell saw, and restarts its control
    /// work.
    pub fn resume_machine(&mut self, focus: Option<bool>) {
        if let Some(native) = self.backend.native_mut() {
            native.inherit_host_focus(focus);
            if self.client_control.is_none()
                && let Some(lanes) = &self.lanes
            {
                self.client_control = Some(ui::control_steps::ClientControl::new(
                    lanes.clone(),
                    native.configuration_clock(),
                ));
            }
        }
    }

    /// Reports what the host's own start found, once the startup draw is ready.
    pub fn finish_startup(&mut self) {
        if let Some(native) = self.backend.native_mut() {
            self.host.finish_startup(native);
        }
    }

    /// Ticks the Client and reports whether its first frame is staged for the shell's first draw.
    pub fn startup_draw_ready(&mut self) -> bool {
        self.tick();
        matches!(&self.backend, ClientBackend::Native(native) if native.startup_draw_ready())
    }

    /// The Workbench view a frame draws.
    pub fn view(&self) -> WorkbenchClientView<'_> {
        match &self.backend {
            ClientBackend::Native(native) => native.view(),
        }
    }

    /// Prepares the next frame of `viewport`; the hold names what stays of the last frame.
    pub fn prepare_draw(
        &mut self,
        viewport: ratatui::layout::Rect,
        sidebar: crate::client_view::SidebarSurface,
        allow_defer: bool,
    ) -> NavigationHold {
        match &mut self.backend {
            ClientBackend::Native(native) => native.prepare_draw(viewport, sidebar, allow_defer),
        }
    }

    /// The terminal connection feedback this Client's attachment and Workbench projection select.
    pub fn status(&self) -> TerminalStatus {
        match &self.backend {
            ClientBackend::Native(native) => native.status(),
        }
    }

    /// Settles the Client's pending work; true when the next frame differs.
    pub fn tick(&mut self) -> bool {
        self.tick_with_client_capture(crate::tui_composition::ClientCaptureClaims::default())
    }

    /// `None` while Settings is closed; otherwise whether Settings › Machines shows, so the TUI
    /// reads what the machines have free.
    pub fn machine_settings_shown(&self) -> Option<bool> {
        match &self.backend {
            ClientBackend::Native(native) => native.machine_settings_shown(),
        }
    }

    /// The request the person made on Settings › Machines, once.
    pub fn take_machine_settings_request(&mut self) -> Option<crate::machine_settings::Request> {
        self.backend
            .native_mut()
            .and_then(|native| native.take_machine_settings_request())
    }

    /// Gives Settings › Machines the TUI's facts; true when a visible page changed.
    pub fn observe_machine_settings(&mut self, facts: crate::machine_settings::Facts) -> bool {
        self.backend
            .native_mut()
            .is_some_and(|native| native.observe_machine_settings(facts))
    }

    /// Gives the action menu's Change machine the machine manager's facts; true when an open
    /// list changed.
    pub fn observe_machine_change(&mut self, facts: crate::machine_change::Facts) -> bool {
        self.backend
            .native_mut()
            .is_some_and(|native| native.observe_machine_change(facts))
    }

    /// The question a change of machine asks, once: before a terminal's restart stops a program, and
    /// before a Workspace goes with what is open in it.
    pub fn take_machine_question(&mut self) -> Option<crate::machine_change::Question> {
        self.backend
            .native_mut()
            .and_then(|native| native.take_machine_question())
    }

    /// A task the Server refused because a person disconnected the machine it needs, once, for
    /// the machine manager's notice.
    pub fn take_machine_refusal(&mut self) -> Option<crate::machine_refusal::Refusal> {
        self.backend
            .native_mut()
            .and_then(|native| native.take_machine_refusal())
    }

    /// The person's answer to the question last taken.
    pub fn answer_machine_question(&mut self, answer: crate::machine_change::Answer) {
        if let Some(native) = self.backend.native_mut() {
            native.answer_machine_question(answer);
        }
    }

    /// The rows of the list of the terminals the Session's moves left on older Hosts while a
    /// person has it open; none once it closed or no terminal is left.
    pub fn left_terminals_list(&mut self) -> Option<crate::machine_change::LeftList> {
        self.backend
            .native_mut()
            .and_then(|native| native.left_terminals_list())
    }

    /// What the person chose in that list.
    pub fn answer_left_terminals(&mut self, intent: crate::machine_change::LeftIntent) {
        if let Some(native) = self.backend.native_mut() {
            native.answer_left_terminals(intent);
        }
    }

    /// Whether an open menu offers Change machine, so the TUI reads what the machines have free.
    pub fn machine_change_wanted(&self) -> bool {
        match &self.backend {
            ClientBackend::Native(native) => native.machine_change_wanted(),
        }
    }

    /// Whether the action menu's machine list is open.
    pub fn machine_list_open(&self) -> bool {
        match &self.backend {
            ClientBackend::Native(native) => native.machine_list_open(),
        }
    }

    /// Whether the lost connection's status says it is coming back; true when that changed.
    pub fn set_rejoining(&mut self, rejoining: bool) -> bool {
        self.backend
            .native_mut()
            .is_some_and(|native| native.set_rejoining(rejoining))
    }

    /// `tick` while the shell's own captures hold the input `client_capture` names.
    pub fn tick_with_client_capture(
        &mut self,
        client_capture: crate::tui_composition::ClientCaptureClaims,
    ) -> bool {
        if let Some(connection) = &mut self.connection {
            connection.turn();
        }
        let changed = match &mut self.backend {
            ClientBackend::Native(native) => {
                let changed = native.tick_with_client_capture(client_capture);
                self.host.tick(native) || changed
            }
        };
        self.finalize_native_retirement();
        std::mem::take(&mut self.retirement_redraw_pending) || changed
    }

    /// Gives the UI the notification policy of settings `revision`. Only the shell's successful
    /// draw calls this, so an undrawn frame is never acknowledged.
    pub fn configure_agent_notifications(
        &mut self,
        revision: u64,
        settings: &orchbee_user_settings::notification_policy::NotificationSettings,
    ) {
        if let Some(native) = self.backend.native_mut() {
            native.configure_agent_notifications(revision, settings);
        }
    }

    /// Whether an explicit notification may land now: no card shows, and a card could.
    fn accepting_explicit(
        native: &ui::WorkbenchClientUi,
        view: &crate::client_view::ClientView,
    ) -> bool {
        (!view.notifications.card_delivery()
            || ui::notification_available(view, Some(native.view())))
            && view.notifications.empty()
    }

    /// Expires notification cards and raises the next automatic notification that may show;
    /// true when what shows changed.
    pub fn automatic_notifications_tick(
        &mut self,
        view: &mut crate::client_view::ClientView,
        locale: crate::localization::Locale,
    ) -> bool {
        use crate::client_view::notifications::CardTarget;

        let now = self.clock.now();
        let mut changed = view.notifications.tick(now);
        if let Some(native) = self.backend.native_mut() {
            let automatic_accepting = view.notifications.empty()
                && (!native.agent_notification_requires_card()
                    || ui::notification_available(view, Some(native.view())));
            let session = view.sessions.notification_label().map(str::to_owned);
            let session = session.as_deref();
            let machines = &view.machines;
            // The Session on screen first, then the Agents of this computer's Sessions in the
            // background.
            if let Some((delivery, message, target, event)) = native
                .take_agent_notification(locale, automatic_accepting, session, |workspace| {
                    machines.workspace_branch(workspace)
                })
                .map(|(delivery, message, target, event)| {
                    (delivery, message, target.map(CardTarget::Agent), event)
                })
                .or_else(|| {
                    view.sessions
                        .take_background_notification(locale, automatic_accepting, now)
                        .map(|(delivery, message, opening, event)| {
                            (delivery, message, opening.map(CardTarget::Session), event)
                        })
                })
                // Another Client of this computer that claimed the same Agent state first raises
                // it instead.
                && self.host.claims_notification(&event)
            {
                changed |= view
                    .notifications
                    .install_automatic(message, delivery, target, now);
            }
            native.observe_notification_target(view.notifications.agent_card().is_some());
        }
        changed
    }

    /// Settles a confirmed settings snapshot into `view` and the UI in one step; true when what
    /// shows changed.
    pub fn shared_preferences_tick(&mut self, view: &mut crate::client_view::ClientView) -> bool {
        let Some(native) = self.backend.native_mut() else {
            return false;
        };
        let repaint = native.configure_reduced_color(!view.named_themes_available())
            | native.configure_web_pages()
            | native.configure_desktop_app(view.one_time_hints.desktop_app_missing());
        if let Some(snapshot) = native.take_settings_snapshot() {
            // ClientView is the single writer of confirmed preferences; the UI receives the
            // owner's values in the same settlement, before any input or paint observes them.
            view.settings_file(&snapshot.file);
            native.set_link_opening(crate::link_opening::LinkOpening::of(&snapshot));
            native.observe_worktree_settings(&snapshot);
            native.show_plan_limits(crate::native_settings::shows_plan_limits(&snapshot));
            view.apply_user_preferences(orchbee_user_settings::values::snapshot_values(&snapshot));
            if let Some(values) = view.user_preferences() {
                native.apply_user_preferences(values);
            }
            return true;
        }
        repaint
    }

    /// Advances the Client's control work, configuration and streams against the shell's view;
    /// true when the frame changed.
    pub fn client_control_tick(
        &mut self,
        view: &mut crate::client_view::ClientView,
        viewport: ratatui::layout::Rect,
        locale: crate::localization::Locale,
    ) -> bool {
        let mut configuration_changed = false;
        match &mut self.backend {
            ClientBackend::Native(native) => {
                // A held zoom or focus move that the native tick replayed changed the drawn
                // panes: the Shell re-observes geometry and the pointer map as it does after a
                // dispatched one.
                configuration_changed |= native.take_replayed_layout_change();
                view.settle_project_quick_entry_intent();
                if !view.project_quick_entry_pending() {
                    native.cancel_project_quick_terminal_entry();
                }
                if native.take_project_quick_terminal_entry() {
                    configuration_changed |= view.complete_project_quick_entry();
                }
                view.settle_copy_mode(native.copy_mode_active());
                view.settle_find_bar(native.find_bar_active());
                if let Some(hint) = native.take_opened_hint_page() {
                    view.one_time_hints.open(hint);
                    configuration_changed = true;
                }
                if self.configuration.is_none()
                    && let Some(port) = &self.lanes
                    && let Some((session, _)) = native.control_observation(false)
                {
                    self.configuration = configuration::Watcher::spawn(
                        port.clone(),
                        native.configuration_clock(),
                        session,
                    )
                    .ok();
                }
                if let Some(watcher) = &mut self.configuration {
                    if watcher.tick(view) {
                        configuration_changed = true;
                        native.configure_menu_commands(view.bindings().configured_commands());
                    }
                    // The watcher configured `view.notifications`, the policy's single writer;
                    // the UI receives that policy with the revision that admitted it.
                    if let Some(revision) = watcher.take_notification_update() {
                        native.cancel_action_menu();
                        native.cancel_copy_mode();
                        view.settle_copy_mode(native.copy_mode_active());
                        view.settle_find_bar(native.find_bar_active());
                        native.configure_agent_notifications(revision, view.notifications.policy());
                    }
                    if let Some(defaults) = watcher.take_creation_update() {
                        native.configure_worktree_location(&defaults.worktrees);
                    }
                }
                native.observe_session_agents(crate::agent_board::SessionAgents::from_rows(
                    view.machines.current_agent_rows(),
                ));
                view.machines
                    .settle_search_open(native.search_open() || native.paints_processes());
                native.observe_search_places(view.machines.search_places(view.home_folder()));
                native.observe_local_clock(view.machines.manage().here().clock);
                native.observe_sidebar_row_end(view.sidebar_rows.end());
                view.sidebar_rows
                    .observe_clock(native.configuration_clock().unix_millis());
                if self.notifications.is_none()
                    && let Some(port) = &self.lanes
                    && let Some((session, _)) = native.control_observation(false)
                {
                    self.notifications = crate::notifications::subscription::Subscription::spawn(
                        port.clone(),
                        session,
                    )
                    .ok();
                }
                if self.window_title.is_none()
                    && let Some(port) = &self.lanes
                    && let Some((session, _)) = native.control_observation(false)
                {
                    self.window_title =
                        window_title::Subscription::spawn(port.clone(), session).ok();
                }
                if let Some(watcher) = &self.window_title
                    && let Some(snapshot) = watcher.poll(
                        native.outer_title_focused(),
                        native.view().window_title_context(locale),
                    )
                {
                    view.window_title = Some(snapshot);
                }
                if let Some(port) = &self.lanes
                    && let Some((session, _)) = native.control_observation(false)
                    && self
                        .terminal_titles
                        .as_ref()
                        .is_none_or(|titles| titles.follows_another(&session))
                {
                    self.terminal_titles = Some(presentation_rows::Subscription::spawn(
                        presentation_rows::TITLES,
                        port.clone(),
                        native.configuration_clock(),
                        session,
                    ));
                }
                let served_again = native.take_runtime_served();
                if let Some(titles) = &mut self.terminal_titles {
                    if served_again {
                        titles.reopen_now();
                    }
                    let rows = titles.poll(native.title_presentations());
                    configuration_changed |= native.receive_presentation_titles(rows);
                }
                if let Some(port) = &self.lanes
                    && let Some((session, _)) = native.control_observation(false)
                {
                    let now = native.configuration_clock().now();
                    let follows_another = self
                        .agent_confirmations
                        .as_ref()
                        .is_some_and(|confirmations| confirmations.follows_another(&session));
                    if follows_another {
                        self.agent_confirmations = None;
                        self.agent_confirmations_check = None;
                        native.forget_agent_confirmations();
                    }
                    // Only a Session whose handshake answer lists the capability is asked: an
                    // older one would refuse the read. The answer is asked again after a while,
                    // since a reconnect replaces it.
                    if self.agent_confirmations.is_none()
                        && self.agent_confirmations_check.is_none_or(|at| now >= at)
                    {
                        self.agent_confirmations_check =
                            Some(now + std::time::Duration::from_secs(5));
                        if port.session_capabilities().is_some_and(|answer| {
                            answer.contains(orchbee_connection_handshake::AGENT_CONFIRMATION)
                        }) {
                            self.agent_confirmations =
                                Some(presentation_rows::Subscription::spawn(
                                    presentation_rows::CONFIRMATIONS,
                                    port.clone(),
                                    native.configuration_clock(),
                                    session,
                                ));
                        }
                    }
                }
                if let Some(confirmations) = &mut self.agent_confirmations {
                    if served_again {
                        confirmations.reopen_now();
                    }
                    let rows = confirmations.poll(native.title_presentations());
                    configuration_changed |= native.receive_agent_confirmations(rows);
                }
                let accepting = Self::accepting_explicit(native, view);
                if let Some(listener) = &self.notifications
                    && let Some(message) = listener.poll(accepting)
                {
                    configuration_changed |= view.notifications.install(message, self.clock.now());
                }
            }
        }
        match (&mut self.client_control, &mut self.backend) {
            (Some(control), ClientBackend::Native(native)) => {
                native.observe_host_colors(view.terminal_query_colors());
                control.observe_geometry(viewport, view.sidebar_surface());
                let changed = control.tick(
                    native,
                    view.overlay().is_some()
                        || view.prefix_active()
                        || view.machines.captures()
                        || view.copy_mode_active(),
                ) | control.desktop_tick(native);
                let mut local_resize_changed =
                    view.resize_pending != control.local_resize_pending();
                view.resize_pending = control.local_resize_pending();
                if let Some(feedback) = control.take_local_resize_feedback() {
                    local_resize_changed = true;
                    match feedback {
                        ui::control_steps::LocalResizeFeedback::Clear => view.clear_resize_notice(),
                        ui::control_steps::LocalResizeFeedback::Notice(notice) => {
                            view.configuration_notice(notice)
                        }
                    }
                }
                if control.take_shell_mode_dismissal() {
                    view.dismiss_focus_modes();
                }
                changed || configuration_changed || local_resize_changed
            }
            _ => configuration_changed,
        }
    }

    /// The cells a popup may cover with the Panel it opens over, and its cell size in pixels; zero
    /// when the host reports none.
    pub fn observe_popup_surface(
        &mut self,
        surface: crate::independent_popup::PopupSurface,
        pixels: (u16, u16),
    ) {
        if let Some(native) = self.backend.native_mut() {
            native.popup_surface(surface, pixels);
        }
    }
    /// The viewport the next frame fills, with the Client view around it.
    pub fn observe_client_viewport(
        &mut self,
        view: &crate::client_view::ClientView,
        viewport: ratatui::layout::Rect,
    ) {
        if let Some(control) = &mut self.client_control {
            control.observe_geometry(viewport, view.sidebar_surface());
        }
    }

    /// A frame that showed the Client reached the terminal.
    pub fn after_draw(&mut self) {
        self.retirement_redraw_pending = false;
        match &mut self.backend {
            ClientBackend::Native(native) => {
                native.after_draw();
                if let Some(control) = &mut self.client_control {
                    control.after_draw(native);
                }
            }
        }
        self.finalize_native_retirement();
    }

    /// What the frame that reached the terminal showed of the Client's modals and Panels, and
    /// the place it showed.
    pub fn after_close_draw(&mut self, receipt: DrawReceipt) {
        if let Some(native) = self.backend.native_mut() {
            if let Some(draw) = receipt.position()
                && native.view().accepts_position_draw(draw)
            {
                self.host.position_drawn(&draw.position);
            }
            native.after_close_draw(receipt);
        }
    }

    /// Delivers the admitted bell, or a copy routed through the outer terminal, after a successful
    /// draw; an uncertain write is never replayed.
    ///
    /// # Errors
    /// Returns the terminal writer's failure after settling this attempt as unknown.
    pub fn deliver_terminal_effect(
        &mut self,
        emit: &mut dyn FnMut(crate::terminal_input::ModeRequest) -> io::Result<()>,
    ) -> io::Result<()> {
        if let Some(native) = self.backend.native_mut() {
            native.deliver_terminal_effect(emit)?;
        }
        Ok(())
    }
    /// An overlay covered the Client's images in the frame that reached the terminal.
    pub fn graphics_covered(&mut self) {
        if let Some(native) = self.backend.native_mut() {
            native.after_graphics_draw(Vec::new());
        }
    }

    fn finalize_native_retirement(&mut self) {
        let requested = matches!(
            &self.backend,
            ClientBackend::Native(native) if native.retirement_requested()
        );
        if !requested {
            return;
        }
        if let Some(connection) = &mut self.connection {
            connection.request_stop();
        }
        let mut retired_poll = None;
        let workspace_close_return;
        let takeover_return;
        let (pending_create, pending_panel, close_return, rename_return, setup_return) =
            match self.connection.take() {
                // Retirement and reconnection still wait for the connection's pending results.
                Some(mut connection) => match connection.join() {
                    Some(mut returned) => {
                        retired_poll = returned.take_unavailable_poll();
                        let setup = returned.take_setup_result();
                        workspace_close_return = returned.take_workspace_close_result();
                        takeover_return = returned.take_takeover_result();
                        let pending = returned.into_pending_results();
                        (
                            pending.create,
                            pending.panel,
                            crate::workbench_state::CloseWorkerReturn::Returned(pending.close),
                            pending.renamed,
                            setup,
                        )
                    }
                    // The worker was lost before it returned its evidence.
                    None => {
                        takeover_return = match &self.backend {
                            ClientBackend::Native(native) => native.takeover_worker_loss(),
                        };
                        workspace_close_return = match &self.backend {
                            ClientBackend::Native(native) => native.workspace_close_worker_loss(),
                        };
                        let evidence = match &self.backend {
                            ClientBackend::Native(native) => native.close_worker_loss(),
                        };
                        let renamed = match &self.backend {
                            ClientBackend::Native(native) => native.rename_worker_loss(),
                        };
                        let setup = match &self.backend {
                            ClientBackend::Native(native) => native.setup_worker_loss(),
                        };
                        (None, None, evidence, renamed, setup)
                    }
                },
                None => return,
            };
        let Some(native) = self.backend.native_mut() else {
            return;
        };
        // The UI can admit the next wizard command after settling the previous result,
        // while that previous worker lease is still returning. Preserve both identities.
        let queued_setup_return = native.setup_worker_loss();
        let queued_workspace_close_return = native.workspace_close_worker_loss();
        let queued_takeover_return = native.takeover_worker_loss();
        let clean_return = pending_create.is_none()
            && pending_panel.is_none()
            && rename_return.is_none()
            && setup_return.is_none()
            && queued_setup_return.is_none()
            && workspace_close_return.is_none()
            && queued_workspace_close_return.is_none()
            && takeover_return.is_none()
            && queued_takeover_return.is_none()
            && matches!(
                close_return,
                crate::workbench_state::CloseWorkerReturn::Returned(None)
            );
        let rename_accepted = native.finalize_rename_worker(rename_return);
        let setup_accepted = native.finalize_setup_worker(setup_return);
        let queued_setup_accepted = native.finalize_setup_worker(queued_setup_return);
        let workspace_close_accepted =
            native.finalize_workspace_close_worker(workspace_close_return);
        let queued_workspace_close_accepted =
            native.finalize_workspace_close_worker(queued_workspace_close_return);
        let takeover_accepted = native.finalize_takeover_worker(takeover_return);
        let queued_takeover_accepted = native.finalize_takeover_worker(queued_takeover_return);
        native.finish_retired_peer_join(
            retired_poll,
            clean_return
                && rename_accepted
                && setup_accepted
                && queued_setup_accepted
                && workspace_close_accepted
                && queued_workspace_close_accepted
                && takeover_accepted
                && queued_takeover_accepted,
        );
        #[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
        let _accepted_setup_and_rename = (
            rename_accepted,
            setup_accepted,
            queued_setup_accepted,
            workspace_close_accepted,
            queued_workspace_close_accepted,
            takeover_accepted,
            queued_takeover_accepted,
        );
        let _accepted = native.finalize_retirement(pending_create, pending_panel, close_return);
        // The Agent lanes' blocked thread joins precede mailbox release —
        // draining lane outcomes is over before the mailbox can retire.
        native.release_agent_lane();
        native.release_mailbox();
        // Geometry observation can finalize retirement before the shell asks tick for a redraw.
        self.retirement_redraw_pending = true;
    }

    /// Reports every visible leaf's `(panel_id, panel_index, geometry)` so the
    /// Client backend synchronizes its per-pane viewer membership.
    pub fn observe_panes(
        &mut self,
        panes: &[(
            orchbee_workbench_protocol::WorkbenchPanelId,
            usize,
            Geometry,
        )],
    ) {
        match &mut self.backend {
            ClientBackend::Native(native) => native.observe_panes(panes),
        }
        self.finalize_native_retirement();
    }

    /// Reports each visible Area of Tabs the next frame draws without the focus, so the Client
    /// keeps a live viewer for every pane it draws there.
    pub fn observe_companion_panes(&mut self, areas: &[crate::workbench_state::CompanionLeaves]) {
        match &mut self.backend {
            ClientBackend::Native(native) => native.observe_companion_panes(areas),
        }
        self.finalize_native_retirement();
    }

    /// Follows the Area of Tabs the focus shows in its place in the layout of `areas`.
    pub fn observe_layout_focus(&mut self, areas: &crate::tui_layout::ShellAreas) {
        match &mut self.backend {
            ClientBackend::Native(native) => native.observe_layout_focus(areas),
        }
    }

    /// Applies one measured host geometry, then settles any retirement it made due.
    pub(crate) fn observe_geometry(&mut self, geometry: Geometry) {
        match &mut self.backend {
            ClientBackend::Native(native) => native.observe_geometry(geometry),
        }
        self.finalize_native_retirement();
    }
}

impl<H: ClientHost> TerminalInputPort for WorkbenchClient<H> {
    fn switch_to_update(&mut self) -> crate::update_status::UpdateSwitch {
        self.host.switch_to_update()
    }

    fn take_settings_update(&mut self) -> Option<crate::update_status::UpdateRequest> {
        self.backend.native_mut()?.take_settings_update()
    }

    fn check_for_updates(&mut self) {
        if let Some(native) = self.backend.native_mut() {
            self.host.check_for_updates(native);
        }
    }

    fn open_notification_target(
        &mut self,
        target: &crate::machine_agents::Target,
    ) -> crate::client_view::notifications::TargetOpening {
        match &mut self.backend {
            ClientBackend::Native(native) => native.open_notification_target(target),
        }
    }

    fn open_session_agent(
        &mut self,
        physical: &orchbee_agent_observation_protocol::AgentLaunchBinding,
        agent: &str,
    ) -> crate::client_view::notifications::TargetOpening {
        match &mut self.backend {
            ClientBackend::Native(native) => native.open_session_agent(physical, agent),
        }
    }

    fn native_capture_claims(&self) -> crate::tui_composition::CaptureClaims {
        match &self.backend {
            ClientBackend::Native(native) => native.capture_claims(),
        }
    }

    fn native_capture_context(
        &self,
        owner: crate::tui_composition::WorkbenchCaptureOwner,
    ) -> Option<CaptureContext> {
        match &self.backend {
            ClientBackend::Native(native) => native.capture_context(owner),
        }
    }

    fn surface_action(&mut self, action: SurfaceAction<'_>) -> Option<ClientActionDisposition> {
        // Close decisions, rename and setup submissions, setup choices, and what shows or focuses
        // another terminal may request native retirement, which settles before the dispatcher
        // observes the result. No other committed result retires the native Client.
        let settles = matches!(
            action,
            SurfaceAction::Close(_)
                | SurfaceAction::Rename(RenameAction::Submit(_))
                | SurfaceAction::Setup(SetupAction::Submit(_) | SetupAction::Choose { .. })
                | SurfaceAction::Presentation(_)
                | SurfaceAction::ContentDrop { .. }
                | SurfaceAction::DragShow(_)
                | SurfaceAction::CarriedDrop { .. }
                | SurfaceAction::ContentCard(..)
                | SurfaceAction::ProcessesPage {
                    gesture: PageGesture::Press,
                    ..
                }
                | SurfaceAction::UsagePage {
                    gesture: PageGesture::Press,
                    ..
                }
        );
        let ClientBackend::Native(native) = &mut self.backend;
        let disposition = match action {
            // Layout resizing hands off to the client-control lane that this composition owns.
            SurfaceAction::Layout(LayoutAction::Divider { target, ratio }) => {
                if let Some(control) = self.client_control.as_mut() {
                    control.resize_divider(native, target, ratio);
                }
                None
            }
            action => native.surface_action(action),
        };
        if settles {
            self.finalize_native_retirement();
        }
        disposition
    }

    fn surface_input(&mut self, input: SurfaceInput<'_>) -> bool {
        // A close-confirmation key may request native retirement, which settles before the
        // dispatcher observes the result. No other local input retires the native Client.
        let settles = matches!(
            input,
            SurfaceInput::TabClose { .. }
                | SurfaceInput::PanelClose { .. }
                | SurfaceInput::WorkspaceClose { .. }
        );
        let ClientBackend::Native(native) = &mut self.backend;
        let consumed = native.surface_input(input);
        if settles {
            self.finalize_native_retirement();
        }
        consumed
    }
    fn scroll_list(
        &mut self,
        target: &ListScrollTarget,
        up: bool,
        lines: usize,
    ) -> Option<ListScrollTarget> {
        let ClientBackend::Native(native) = &mut self.backend;
        native.scroll_list(target, up, lines)
    }
    fn tab_create_action(
        &mut self,
        target: &crate::action_menu::DrawnTabCreate,
    ) -> Option<ClientAction> {
        self.backend.native_mut()?.tab_create_action(target)
    }
    fn acknowledge_agent_completion(
        &mut self,
        presentation: &orchbee_workbench_protocol::TerminalPresentationId,
        terminal: &orchbee_workbench_protocol::PresentationBinding,
    ) -> bool {
        self.backend
            .native_mut()
            .is_some_and(|native| native.acknowledge_agent_completion(presentation, terminal))
    }
    fn observe_sidebar_git(
        &mut self,
        directory: Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
    ) {
        if let Some(native) = self.backend.native_mut() {
            native.observe_sidebar_git(directory);
        }
    }
    fn open_action_menu(
        &mut self,
        target: crate::action_menu::MenuTarget,
        anchor: Option<crate::action_menu::MenuAnchor>,
        pointer_released: bool,
    ) -> bool {
        self.backend
            .native_mut()
            .is_some_and(|native| native.open_action_menu(target, anchor, pointer_released))
    }
    fn open_search(
        &mut self,
        filter: crate::localization::SearchFilter,
        pointer_released: bool,
    ) -> bool {
        self.backend
            .native_mut()
            .is_some_and(|native| native.open_search(filter, pointer_released))
    }
    fn take_action_menu_action(&mut self, pointer_released: bool) -> Option<InputAction> {
        self.backend
            .native_mut()?
            .take_action_menu_action(pointer_released)
    }

    fn search_takes_keys(&self) -> bool {
        match &self.backend {
            ClientBackend::Native(native) => native.search_takes_keys(),
        }
    }

    fn action_menu_closed_by_choice(&self) -> Option<bool> {
        match &self.backend {
            ClientBackend::Native(native) => native.action_menu_closed_by_choice(),
        }
    }

    fn take_search_place(&mut self) -> Option<crate::machine_picker::SidebarTarget> {
        self.backend.native_mut()?.take_search_place()
    }

    fn forward(&mut self, input: &[u8]) -> Result<(), TerminalInputUnavailable> {
        let accepted = match &mut self.backend {
            ClientBackend::Native(native) => native.forward(input),
        };
        self.finalize_native_retirement();
        accepted.then_some(()).ok_or(TerminalInputUnavailable)
    }

    fn paste(&mut self, text: &str) -> Result<(), TerminalInputUnavailable> {
        let accepted = match &mut self.backend {
            ClientBackend::Native(native) => native.paste(text),
        };
        self.finalize_native_retirement();
        accepted.then_some(()).ok_or(TerminalInputUnavailable)
    }

    fn image_paste_target(&self) -> Option<super::input::ImagePasteTarget> {
        match &self.backend {
            ClientBackend::Native(native) => native.image_paste_target(),
        }
    }

    fn begin_image_paste(
        &mut self,
        target: &super::input::ImagePasteTarget,
        now: orchbee_client_exchange::time::Instant,
    ) {
        match &mut self.backend {
            ClientBackend::Native(native) => native.begin_image_paste(target, now),
        }
    }

    fn finish_image_paste(
        &mut self,
        target: super::input::ImagePasteTarget,
        image: Result<crate::terminal_events::clipboard::Image, crate::terminal_clipboard::Failure>,
    ) {
        match &mut self.backend {
            ClientBackend::Native(native) => native.finish_image_paste(target, image),
        }
        self.finalize_native_retirement();
    }

    fn navigation_pending(&self) -> bool {
        match &self.backend {
            ClientBackend::Native(native) => native.navigation_pending(),
        }
    }

    fn unresolved_press(&mut self) -> bool {
        self.backend
            .native_mut()
            .is_some_and(ui::WorkbenchClientUi::unresolved_press)
    }

    fn observe_terminal(&mut self, observation: TerminalObservation) {
        match observation {
            TerminalObservation::Focus(focused) => {
                if let Some(native) = self.backend.native_mut() {
                    native.observe_focus(focused);
                }
            }
            TerminalObservation::Geometry(geometry) => self.observe_geometry(geometry),
            TerminalObservation::HostGraphics(facts) => {
                if let Some(native) = self.backend.native_mut() {
                    native.observe_host_graphics(facts);
                }
            }
            TerminalObservation::InputIntent => {
                if let Some(native) = self.backend.native_mut() {
                    native.clear_settings_notice();
                }
                if let Some(control) = &mut self.client_control {
                    control.interrupt_focus();
                }
            }
            TerminalObservation::KeyboardIntent => {
                if let Some(native) = self.backend.native_mut() {
                    native.observe_keyboard();
                }
            }
            TerminalObservation::PointerPress => {
                if let Some(native) = self.backend.native_mut() {
                    native.observe_pointer_press();
                }
            }
            TerminalObservation::PressHeld(held) => {
                if let Some(native) = self.backend.native_mut() {
                    native.observe_held_press(held);
                }
            }
            TerminalObservation::DisplayInvalidated => {
                if let Some(native) = self.backend.native_mut() {
                    native.invalidate_close_display();
                    native.invalidate_rename_display();
                    native.invalidate_setup_display();
                    native.after_worktree_draw(None);
                }
            }
        }
    }

    fn pointer_probe(&mut self) -> crate::workbench_client::input::PointerProbe {
        match &mut self.backend {
            ClientBackend::Native(native) => native.pointer_probe(),
        }
    }

    fn navigator_catalog(&self) -> Option<crate::client_view::navigator::Catalog> {
        match &self.backend {
            ClientBackend::Native(native) => native.navigator_catalog(),
        }
    }

    fn activate_navigator(
        &mut self,
        row: &crate::client_view::navigator::Row,
    ) -> crate::client_view::navigator::Admission {
        let result = self.backend.native_mut().map_or(
            crate::client_view::navigator::Admission::Refused,
            |native| native.activate_navigator(row),
        );
        self.finalize_native_retirement();
        result
    }

    fn pane_input(&mut self, input: PaneInput<'_>) -> PaneAdmission {
        // Selection, selection copy and link steps never retire native state, so only history and
        // scrollbar steps settle retirement.
        let settles = !matches!(
            input,
            PaneInput::Selection { .. } | PaneInput::CopySelection | PaneInput::Link { .. }
        );
        let ClientBackend::Native(native) = &mut self.backend;
        let admission = native.pane_input(input);
        if settles {
            self.finalize_native_retirement();
        }
        admission
    }

    fn pointer_divider_ready(
        &mut self,
        target: &crate::tui_layout::DrawnDivider,
    ) -> Result<(), crate::client_view::Notice> {
        let native = self
            .backend
            .native_mut()
            .ok_or(crate::client_view::Notice::ResizeFailed)?;
        self.client_control
            .as_mut()
            .ok_or(crate::client_view::Notice::ResizeFailed)?
            .divider_ready(native, target)
    }

    fn divider_projection_current(
        &self,
        target: &crate::tui_layout::DrawnDivider,
        viewport: (ratatui::layout::Rect, crate::client_view::SidebarSurface),
    ) -> bool {
        match &self.backend {
            ClientBackend::Native(native) => {
                native.divider_projection_current(target, viewport)
                    || self
                        .client_control
                        .as_ref()
                        .is_some_and(|control| control.settling_paints(native, target, viewport))
            }
        }
    }

    fn sidebar_reorder_source(&mut self) -> Option<input::SidebarReorderSource> {
        self.backend.native_mut()?.sidebar_reorder_source()
    }

    fn tab_drag_source(&mut self) -> Option<input::TabDragSource> {
        self.backend.native_mut()?.tab_drag_source()
    }

    fn focuses_area(&self, area: &orchbee_workbench_protocol::WorkbenchTerminalContextId) -> bool {
        match &self.backend {
            ClientBackend::Native(native) => native.shows_area(area),
        }
    }

    fn pending_resize_projection(
        &mut self,
        viewport: ratatui::layout::Rect,
        sidebar: crate::client_view::SidebarSurface,
        presentation_allowed: bool,
    ) -> crate::tui_layout::ResizeProjection {
        match (self.backend.native_mut(), self.client_control.as_mut()) {
            (Some(native), Some(control)) => {
                control.resize_projection(native, viewport, sidebar, presentation_allowed)
            }
            _ => crate::tui_layout::ResizeProjection::Canonical,
        }
    }

    fn copy_mode_active(&self) -> bool {
        match &self.backend {
            ClientBackend::Native(native) => native.copy_mode_active(),
        }
    }

    fn find_bar_active(&self) -> bool {
        match &self.backend {
            ClientBackend::Native(native) => native.find_bar_active(),
        }
    }

    fn apply_client_action(&mut self, command: InputAction) -> Option<ClientActionDisposition> {
        let action = command.intent();
        if let Some(native) = self.backend.native_mut()
            && !native.admit_client_action(&action)
        {
            return Some(ClientActionDisposition::KeepNavigator);
        }
        if let ClientAction::ResizePane { direction } = action {
            let native = self.backend.native_mut()?;
            // While the focused Panel shows a child terminal, Up and Down move its drawer's top
            // edge instead of a divider.
            let viewport = self
                .client_control
                .as_ref()
                .and_then(ui::control_steps::ClientControl::viewport);
            if !native.move_child_drawer_edge(direction, viewport)
                && let Some(control) = &mut self.client_control
            {
                control.resize(native, direction);
            }
            return Some(ClientActionDisposition::KeepNavigator);
        }
        if let ClientAction::ConfiguredCommand(id) = &action {
            let native = self.backend.native_mut()?;
            if let Err(reason) = self
                .client_control
                .as_mut()
                .ok_or(orchbee_workbench_protocol::ConfiguredCommandFailure::Unavailable)
                .and_then(|control| control.invoke_configured(native, id.clone()))
            {
                native.configured_command_completed(client_control::CommandCompletion::refused(
                    id.clone(),
                    reason,
                ));
            }
            return Some(ClientActionDisposition::KeepNavigator);
        }
        if let Some(control) = &mut self.client_control {
            control.interrupt();
        }
        if action == ClientAction::OpenWorkbenchNavigator
            && self.connection.is_none()
            && self.start_status_recovery()
        {
            return Some(ClientActionDisposition::KeepNavigator);
        }
        let disposition = match &mut self.backend {
            ClientBackend::Native(native) => Some(native.apply_client_action(command)),
        };
        self.finalize_native_retirement();
        disposition
    }
}

impl<H: ClientHost> ShellSurface for WorkbenchClient<H> {
    fn next_poll_delay(&self) -> Option<std::time::Duration> {
        self.next_poll_delay()
    }
    fn observe_client_viewport(
        &mut self,
        view: &crate::client_view::ClientView,
        viewport: ratatui::layout::Rect,
    ) {
        self.observe_client_viewport(view, viewport);
    }
    fn popup_surface(
        &mut self,
        surface: crate::independent_popup::PopupSurface,
        pixels: (u16, u16),
    ) {
        self.observe_popup_surface(surface, pixels);
    }
    fn client_control_tick(
        &mut self,
        view: &mut crate::client_view::ClientView,
        viewport: ratatui::layout::Rect,
        locale: crate::localization::Locale,
    ) -> bool {
        let changed = self.shared_preferences_tick(view)
            | self.automatic_notifications_tick(view, view.effective_locale(locale));
        changed | self.client_control_tick(view, viewport, view.effective_locale(locale))
    }
    fn tick(&mut self) -> bool {
        self.tick()
    }
    fn tick_with_client_capture(
        &mut self,
        claims: crate::tui_composition::ClientCaptureClaims,
    ) -> bool {
        WorkbenchClient::tick_with_client_capture(self, claims)
    }
    fn after_draw(&mut self) {
        self.after_draw()
    }
    fn prepare_draw(
        &mut self,
        viewport: ratatui::layout::Rect,
        sidebar: crate::client_view::SidebarSurface,
        allow_defer: bool,
    ) -> NavigationHold {
        self.prepare_draw(viewport, sidebar, allow_defer)
    }
    fn deliver_terminal_effect(
        &mut self,
        emit: &mut dyn FnMut(input::ModeRequest) -> io::Result<()>,
    ) -> io::Result<()> {
        self.deliver_terminal_effect(emit)
    }
    fn observe_panes(
        &mut self,
        panes: &[(
            orchbee_workbench_protocol::WorkbenchPanelId,
            usize,
            orchbee_client_server_protocol::Geometry,
        )],
    ) {
        self.observe_panes(panes)
    }
    fn observe_companion_panes(&mut self, areas: &[crate::workbench_state::CompanionLeaves]) {
        self.observe_companion_panes(areas)
    }
    fn observe_layout_focus(&mut self, areas: &crate::tui_layout::ShellAreas) {
        self.observe_layout_focus(areas);
    }
    fn after_close_draw(&mut self, receipt: crate::workbench_client::DrawReceipt) {
        self.after_close_draw(receipt)
    }
    fn graphics_covered(&mut self) {
        self.graphics_covered();
    }
    fn view(&self) -> Option<crate::workbench_client::WorkbenchClientView<'_>> {
        Some(self.view())
    }
}

impl<H: ClientHost> WorkbenchClient<H> {
    /// Process exit: asks every session-owned background thread to stop. Never waits, and
    /// abandons the connection task's pending results.
    pub fn request_stop(&mut self) {
        if let Some(watcher) = &mut self.window_title {
            watcher.close();
        }
        if let Some(titles) = &mut self.terminal_titles {
            titles.close();
        }
        if let Some(confirmations) = &mut self.agent_confirmations {
            confirmations.close();
        }
        if let Some(listener) = &mut self.notifications {
            listener.close();
        }
        if let Some(watcher) = &mut self.configuration {
            watcher.close();
        }
        if let Some(control) = &mut self.client_control {
            control.request_stop();
        }
        if let Some(native) = self.backend.native_mut() {
            native.request_stop();
        }
        if let Some(connection) = &mut self.connection {
            connection.request_stop();
        }
        self.host.request_stop();
    }

    /// Process exit: after every owner was asked to stop, observes each owner's thread against
    /// one deadline. Every owner is observed even after a failure; Ok means every thread ended.
    ///
    /// # Errors
    /// TimedOut when a thread is still running at the deadline; it is detached on drop.
    pub fn stop_before(&mut self, deadline: Instant) -> io::Result<()> {
        self.request_stop();
        let control = self
            .client_control
            .as_mut()
            .map_or(Ok(()), |control| control.stop_before(deadline));
        let native = self
            .backend
            .native_mut()
            .map_or(Ok(()), |native| native.stop_before(deadline));
        let task = self
            .connection
            .as_mut()
            .map_or(Ok(()), |connection| connection.join_before(deadline));
        let host = self.host.stop_before(deadline);
        control.and(native).and(task).and(host)
    }
}

impl<H: ClientHost> Drop for WorkbenchClient<H> {
    fn drop(&mut self) {
        // stop_before owns completion at process exit. Dropping only requests stop; a thread
        // that has not ended is detached and finishes on its own.
        self.request_stop();
    }
}

#[cfg(any(test, feature = "test-support"))]
mod test_support;
