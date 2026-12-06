//! Owns the interactive Workbench Client's connection-task lifetime and composes feature
//! lanes, UI state, terminal input, and draw settlement. Server retains canonical membership
//! and Worker retains physical execution; retiring this Client does not terminate its retained
//! terminals.

// module-layer: composition

mod agent_catalog;
mod client_control;
mod command_notice;
mod completion_reminders;
mod copy_episode;
mod diagnostic_events;
mod diagnostics_port;
mod host_facts;
pub(crate) mod input;
pub use input::InputAction;
mod shell_surface;
pub use shell_surface::ShellSurface;
mod configuration;
mod lane_origin;
mod native_lane_origin;
mod presentation_rows;
mod settings_lane;
mod settings_notice;
mod terminal_runtime;
mod window_title;
mod worktree_lane;
mod worktree_port;
#[cfg(test)]
use crate::terminal_projection::TerminalProjection;
use crate::tui_hit_map::ListScrollTarget;
use crate::{
    client_view::{ClientAction, ClientActionDisposition},
    local_client::LocalClient,
    workbench_client::input::{
        LayoutAction, PaneAdmission, PaneInput, RenameAction, SetupAction, SurfaceAction,
        SurfaceInput, TerminalInputPort, TerminalInputUnavailable, TerminalObservation,
    },
};
use orchbee_client_server_protocol::Geometry;
use std::{io, rc::Rc, sync::Arc};

mod agent_attention;
mod pane_graphics;
mod panel_reports;
pub use pane_graphics::Canvas as PaneGraphicsCanvas;
pub(crate) use pane_graphics::Draw as PaneGraphicsDraw;
mod plugin_overlay_port;
mod plugin_overlays;
#[cfg(test)]
pub(crate) use crate::independent_popup::PopupInputContext;
pub(crate) use crate::independent_popup::resolve_geometry as popup_geometry;
#[cfg(test)]
pub(crate) use panel_reports::PanelReport;
pub(crate) use panel_reports::PanelReportView;
mod agent_read_lane;
mod agent_read_port;
mod agent_start_lane;
mod connection;
mod mailbox;
mod normal_exit_hold;
pub use crate::startup_directory::{ClientStartupTarget, StartupDirectory};
mod clipboard_port;
mod status_recovery;
mod system_shell;
mod terminal_clipboard;
mod terminal_effects;
mod terminal_selection;
mod terminal_tail;
pub(crate) use terminal_tail::TailPresentation;
mod ui;
pub use crate::ui_wakeup::UiWakeup;

pub use crate::workbench_projection::{
    ClientContextLocation, ClientContextTarget, ClientMemberTarget,
};
pub(crate) use crate::workbench_projection::{ClientPanel, ClientPanelTree, ClientPresentation};

#[cfg(test)]
pub(crate) use ui::KeyedProjection;
#[cfg(any(test, feature = "test-support"))]
pub use ui::WorkbenchClientViewTestAccess;
#[cfg(test)]
pub(crate) use ui::WorktreeCaptureContext;
#[cfg(test)]
pub(crate) use ui::{
    AgentBoardInputContext, CloseStatusKind, ConfirmationCaptureContext, DisplayRetirement,
    LaunchProfile, SetupCaptureContext, WorkspaceCloseStatus,
};
pub use ui::{
    CaptureContext, ContextNavigationAdmission, DisplayPhase, DrawReceipt, NavigationHold,
    RetainedFrameBank, WorkbenchClientView, notification_available,
};
pub(crate) use ui::{
    CaptureReadiness, ClientTabView, CloseConfirmationView, HeldRestoreView,
    PanelCloseConfirmationView, RenameDraftView, RenameEdit, ViewportSurface,
};
#[cfg(any(test, feature = "test-support"))]
pub use ui::{CloseConfirmationToken, WorkspaceCloseToken};

pub use crate::localization::TerminalStatus;

enum ClientBackend {
    Native(Box<ui::WorkbenchClientUi>),
}

/// The mailbox samples the Client Connection's operation clock through its own clock port.
impl mailbox::MailboxClock for crate::local_client::LocalOperationClock {
    fn now(&self) -> std::time::Instant {
        crate::local_client::LocalOperationClock::now(self)
    }
}

/// The UI samples the host's clock through the same port.
impl mailbox::MailboxClock for crate::time::Clock {
    fn now(&self) -> std::time::Instant {
        crate::time::Clock::now(self)
    }
}

impl ClientBackend {
    fn native_mut(&mut self) -> Option<&mut ui::WorkbenchClientUi> {
        match self {
            Self::Native(native) => Some(native),
        }
    }
}

pub struct WorkbenchClient {
    position_writer: Option<crate::startup_preference::store::Writer>,
    position_startup: Option<crate::startup_preference::Startup>,
    configuration: Option<configuration::Watcher>,
    notifications: Option<crate::notifications::subscription::Subscription>,
    window_title: Option<window_title::Subscription>,
    terminal_titles:
        Option<presentation_rows::Subscription<orchbee_workbench_protocol::PresentationTitleRow>>,
    agent_confirmations: Option<
        presentation_rows::Subscription<orchbee_workbench_protocol::PresentationConfirmationRow>,
    >,
    /// When the Session's handshake answer is next asked whether it serves confirmation rows.
    agent_confirmations_check: Option<std::time::Instant>,
    client_control: Option<ui::control_steps::ClientControl>,
    backend: ClientBackend,
    /// The mailbox's worker side, until retirement takes its evidence.
    connection: Option<Box<dyn connection::ClientConnection>>,
    retirement_redraw_pending: bool,
    origin: Option<crate::local_client::LocalClientOrigin>,
    /// The Client Connection's operation clock, which the UI reads too; the native-only machine
    /// sources and release check measure with it.
    operation_clock: crate::local_client::LocalOperationClock,
    /// The port through which this Client's own streams and lanes reach the Session's Server.
    lanes: Option<Rc<dyn lane_origin::LaneOrigin>>,
    /// The Update control; only a local TUI that the application gave a manifest reader has one.
    updater: Option<crate::release_update::Updater>,
    /// The local Session's runtime folder, for a Client started on this computer's Session.
    local_runtime: Option<std::path::PathBuf>,
}

impl WorkbenchClient {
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
    pub fn set_ui_wakeup(&mut self, wakeup: Option<UiWakeup>) {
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

    pub fn retained_frame_bank(&self) -> Option<RetainedFrameBank> {
        match &self.backend {
            ClientBackend::Native(native) => Some(native.retained_frame_bank()),
        }
    }

    pub fn inherit_retained_frame_bank(&mut self, older: RetainedFrameBank) {
        if let Some(native) = self.backend.native_mut() {
            native.inherit_retained_frame_bank(older);
        }
    }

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

    pub fn start(client: LocalClient, geometry: Geometry) -> io::Result<Self> {
        Self::start_with_context(client, geometry, None)
    }

    pub fn start_target(
        client: LocalClient,
        target: ClientStartupTarget,
        geometry: Geometry,
    ) -> io::Result<Self> {
        Self::start_with_context(client, geometry, Some(target))
    }

    pub fn start_local(
        client: LocalClient,
        geometry: Geometry,
        runtime: &std::path::Path,
        directory: StartupDirectory,
    ) -> io::Result<Self> {
        if !crate::host_capabilities::admission::available(
            crate::host_capabilities::Capability::PositionStorage,
        ) {
            // Without a remembered position an existing Session opens on its first Workspace, as
            // `start` does; an empty one still starts in the launch directory.
            let context = Some(ClientStartupTarget::LocalDirectory {
                position: None,
                fallback: Arc::new(std::sync::atomic::AtomicBool::new(false)),
                directory: Box::new(directory),
            });
            return Self::start_with_context(client, geometry, context);
        }
        let preferences = crate::startup_preference::store::Preferences::load(runtime);
        let fallback = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let context = Some(ClientStartupTarget::LocalDirectory {
            position: preferences.position.clone(),
            fallback: Arc::clone(&fallback),
            directory: Box::new(directory),
        });
        let mut failed = preferences.failed;
        let unreadable = preferences.unreadable;
        let saved = preferences.position.clone();
        let writer = match preferences.writer() {
            Ok(writer) => writer,
            Err(_) => {
                failed = true;
                None
            }
        };
        // Records the Server holds are read there; a read-only inspection shows them here too, so a
        // refused record never leaves the TUI silently empty.
        let session = runtime.file_name().and_then(|name| name.to_str());
        let record = orchbee_local_runtime::DataRoot::resolve(|name| std::env::var_os(name))
            .ok()
            .map(|root| orchbee_local_runtime::inspect_records(&root, session))
            .unwrap_or_default()
            .into_iter()
            .chain(orchbee_local_runtime::reported_record_notices())
            .next()
            .map(|notice| {
                (
                    crate::runtime_records::named_record(notice.record),
                    crate::runtime_records::named_problem(notice.problem),
                )
            });
        let mut workbench_client = Self::start_with_context(client, geometry, context)?;
        workbench_client.position_writer = writer;
        workbench_client.local_runtime = Some(runtime.to_owned());
        workbench_client.position_startup = Some(crate::startup_preference::Startup {
            record,
            fallback,
            failed,
            unreadable,
            saved,
        });
        Ok(workbench_client)
    }

    pub fn finish_local_startup(&mut self) {
        if let Some(startup) = self.position_startup.take()
            && let Some(native) = self.backend.native_mut()
        {
            if startup.failed {
                native.report_position_notice(false);
            } else if startup.unreadable
                || startup.fallback.load(std::sync::atomic::Ordering::Acquire)
            {
                native.report_position_fallback(startup.saved.as_ref());
            }
            if let Some((record, problem)) = startup.record {
                native.report_record_notice(record, problem);
            }
        }
    }

    pub fn machine_source(
        &self,
    ) -> Option<(
        crate::local_client::LocalClientOrigin,
        crate::local_client::LocalOperationClock,
    )> {
        Some((self.origin.clone()?, self.operation_clock.clone()))
    }

    fn start_with_context(
        client: LocalClient,
        geometry: Geometry,
        context: Option<crate::startup_directory::ClientStartupTarget>,
    ) -> io::Result<Self> {
        let client = client.into_multiplexed()?;
        let clock = client.operation_clock();
        let identity_seed = random_identity_seed()?;
        let origin = client.origin();
        let mailbox = Arc::new(mailbox::CommandMailbox::new(identity_seed, geometry));
        let connection =
            connection::native::Run::spawn(client, geometry, Arc::clone(&mailbox), context)?;
        let lanes = Rc::new(native_lane_origin::NativeLaneOrigin::new(
            origin.clone(),
            clock.clone(),
        ));
        let tui_clock = crate::local_client::tui_clock(&clock);
        let client_control = Some(ui::control_steps::ClientControl::new(
            lanes.clone(),
            tui_clock.clone(),
        ));
        let mut native = ui::WorkbenchClientUi::with_capabilities(
            mailbox,
            tui_clock,
            crate::host_capabilities::admission::for_host(),
        );
        native.set_clipboard(Box::new(terminal_clipboard::Writer::new()));
        native.set_diagnostics(Box::new(diagnostic_events::Log));
        native.set_host_facts(host_facts());
        native.set_system_shell(system_shell::launch);
        crate::native_settings::detect_installed_shells(orchbee_local_runtime::installed_shells);
        // Every feature uses a logical scope on this carrier. An ambiguous Agent read
        // retires that scope; only the shared connection actor owns physical reconnect.
        native.set_agent_board_origin(lanes.clone());
        Ok(Self {
            position_writer: None,
            position_startup: None,
            configuration: None,
            notifications: None,
            window_title: None,
            terminal_titles: None,
            agent_confirmations: None,
            agent_confirmations_check: None,
            client_control,
            backend: ClientBackend::Native(Box::new(native)),
            connection: Some(Box::new(connection)),
            retirement_redraw_pending: false,
            origin: Some(origin),
            operation_clock: clock,
            lanes: Some(lanes),
            updater: None,
            local_runtime: None,
        })
    }

    pub fn startup_draw_ready(&mut self) -> bool {
        self.tick();
        matches!(&self.backend, ClientBackend::Native(native) if native.startup_draw_ready())
    }

    pub fn view(&self) -> WorkbenchClientView<'_> {
        match &self.backend {
            ClientBackend::Native(native) => native.view(),
        }
    }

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

    pub fn status(&self) -> TerminalStatus {
        match &self.backend {
            ClientBackend::Native(native) => native.status(),
        }
    }

    #[cfg(test)]
    pub(crate) fn projection(&self) -> Option<&TerminalProjection> {
        match &self.backend {
            ClientBackend::Native(native) => native.projection(),
        }
    }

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

    /// The question a terminal's restart on another machine asks before it stops a program, once.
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

    /// The person's answer to the question last taken: whether to restart the terminal.
    pub fn answer_machine_question(&mut self, confirm: bool) {
        if let Some(native) = self.backend.native_mut() {
            native.answer_machine_question(confirm);
        }
    }

    /// Whether an open menu offers Change machine, so the TUI reads what the machines have free.
    pub fn machine_change_wanted(&self) -> bool {
        match &self.backend {
            ClientBackend::Native(native) => native.machine_change_wanted(),
        }
    }

    pub fn machine_list_open(&self) -> bool {
        match &self.backend {
            ClientBackend::Native(native) => native.machine_list_open(),
        }
    }

    /// Gives this TUI its Update control, which watches the release store from now on.
    pub fn offer_updates(&mut self, updater: crate::release_update::Updater) {
        self.updater = Some(updater);
    }

    /// A Client for the local Session in `runtime` after its connection ended. It opens the place
    /// `context` names, the one the lost Client showed, by location alone: a Session started
    /// again has a new identity. Without one it opens the remembered position. It starts no
    /// Workspace of its own, and remembers positions as a local start does.
    pub fn rejoin_local(
        client: LocalClient,
        geometry: Geometry,
        runtime: &std::path::Path,
        context: Option<ClientStartupTarget>,
    ) -> io::Result<Self> {
        let (writer, remembered) = if crate::host_capabilities::admission::available(
            crate::host_capabilities::Capability::PositionStorage,
        ) {
            let preferences = crate::startup_preference::store::Preferences::load(runtime);
            let remembered = preferences.position.clone();
            (preferences.writer().ok().flatten(), remembered)
        } else {
            (None, None)
        };
        let position = match context {
            Some(ClientStartupTarget::Context(target)) => {
                Some(crate::startup_preference::Position {
                    location: target.location,
                    member: None,
                })
            }
            _ => remembered,
        };
        let context = Some(ClientStartupTarget::LocalDirectory {
            position,
            fallback: Arc::new(std::sync::atomic::AtomicBool::new(false)),
            directory: Box::new(StartupDirectory::without_workspace()),
        });
        let mut workbench_client = Self::start_with_context(client, geometry, context)?;
        workbench_client.position_writer = writer;
        workbench_client.local_runtime = Some(runtime.to_owned());
        Ok(workbench_client)
    }

    /// The local Session's runtime folder, for a Client started on this computer's Session.
    pub fn local_runtime(&self) -> Option<&std::path::Path> {
        self.local_runtime.as_deref()
    }

    /// Hands the update offer to the Client that replaces this one.
    pub fn take_updater(&mut self) -> Option<crate::release_update::Updater> {
        self.updater.take()
    }

    /// Leaves for the store's active version when this Client is older, as a click on Update does,
    /// once the idle move ended its Session to run that version.
    pub fn leave_for_moved_session(&mut self) -> bool {
        self.updater
            .as_mut()
            .is_some_and(crate::release_update::Updater::leave_for_move)
    }

    /// Whether the lost connection's status says it is coming back; true when that changed.
    pub fn set_rejoining(&mut self, rejoining: bool) -> bool {
        self.backend
            .native_mut()
            .is_some_and(|native| native.set_rejoining(rejoining))
    }

    /// The next report of a restart a click on Update started, once.
    pub fn take_update_progress(&mut self) -> Option<crate::update_status::UpdateSwitch> {
        self.updater
            .as_mut()
            .and_then(crate::release_update::Updater::take_restart)
    }

    /// The person's answer to a Host replacement's question: [`UpdateSwitch::Started`] when the
    /// replacement started, else what the update says instead.
    ///
    /// [`UpdateSwitch::Started`]: crate::update_status::UpdateSwitch::Started
    pub fn replace_host_for_update(
        &mut self,
        confirmed: bool,
    ) -> crate::update_status::UpdateSwitch {
        let runtime = self.local_runtime.as_deref();
        self.updater
            .as_mut()
            .map_or(crate::update_status::UpdateSwitch::Waiting, |updater| {
                updater.replace_host(confirmed, runtime)
            })
    }

    /// Whether a click on Update chose to leave for a newer version.
    pub fn leaves_for_update(&self) -> bool {
        self.updater
            .as_ref()
            .is_some_and(|updater| updater.departure().chosen())
    }

    pub fn tick_with_client_capture(
        &mut self,
        client_capture: crate::tui_composition::ClientCaptureClaims,
    ) -> bool {
        let position_failed = self
            .position_writer
            .as_ref()
            .is_some_and(crate::startup_preference::store::Writer::take_failure);
        let changed = match &mut self.backend {
            ClientBackend::Native(native) => native.tick_with_client_capture(client_capture),
        };
        let changed = self.update_tick() || changed;
        let changed = if position_failed {
            if let Some(native) = self.backend.native_mut() {
                native.report_position_notice(false);
            }
            true
        } else {
            changed
        };
        self.finalize_native_retirement();
        std::mem::take(&mut self.retirement_redraw_pending) || changed
    }

    /// Mirrors a changed Update control into the action menu's offer, and follows About's check.
    fn update_tick(&mut self) -> bool {
        let Some(native) = self.backend.native_mut() else {
            return false;
        };
        let Some(updater) = self.updater.as_mut() else {
            // Nothing here can update, as in a TUI attached to a saved machine.
            let check = crate::update_status::UpdateCheck::Unavailable(
                crate::release_update::unavailable_without_updater(),
            );
            return native.observe_about(None, check);
        };
        let ticked = updater.tick();
        // A local Session that runs an older version than this Client moves onto it by itself.
        let older = self
            .origin
            .as_ref()
            .and_then(crate::local_client::LocalClientOrigin::session_version)
            .is_some_and(|version| {
                orchbee_local_runtime::compare_product_versions(
                    version.as_str(),
                    crate::client_version::CLIENT_VERSION,
                ) == std::cmp::Ordering::Less
            });
        updater.move_older_session(
            older,
            self.local_runtime
                .as_deref()
                .and_then(std::path::Path::file_name)
                .and_then(std::ffi::OsStr::to_str),
        );
        let (session, visible) = native.about_context();
        updater.drive_check(&crate::release_update::CheckContext {
            origin: self.origin.as_ref(),
            session,
            clock: &self.operation_clock,
            visible,
        });
        let version = updater.offered().map(str::to_owned);
        let about = native.observe_about(version.as_deref(), updater.check());
        let offered = native.observe_update(version.as_deref());
        ticked || about || offered
    }

    #[cfg(any(test, feature = "test-support"))]
    pub fn rename_input_context(&mut self) -> Option<ui::RenameInputContext> {
        match &mut self.backend {
            ClientBackend::Native(native) => native.rename_input_context(),
        }
    }

    // Only the shell's successful draw calls this, so an undrawn frame is never acknowledged.
    pub fn configure_agent_notifications(
        &mut self,
        revision: u64,
        settings: &orchbee_local_runtime::NotificationSettings,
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

    pub fn automatic_notifications_tick(
        &mut self,
        view: &mut crate::client_view::ClientView,
        locale: crate::localization::Locale,
    ) -> bool {
        use crate::client_view::notifications::CardTarget;

        let now = self.operation_clock.now();
        let mut changed = view.notifications.tick(now);
        if let Some(native) = self.backend.native_mut() {
            let automatic_accepting = view.notifications.empty()
                && (!native.agent_notification_requires_card()
                    || ui::notification_available(view, Some(native.view())));
            let session = view.sessions.notification_label().map(str::to_owned);
            let session = session.as_deref();
            // The Session on screen first, then the Agents of this computer's Sessions in the
            // background.
            if let Some((delivery, message, target, event)) = native
                .take_agent_notification(locale, automatic_accepting, session)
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
                && crate::notifications::claim::claimed(&event)
            {
                changed |= view
                    .notifications
                    .install_automatic(message, delivery, target, now);
            }
            native.observe_notification_target(view.notifications.agent_card().is_some());
        }
        changed
    }

    pub fn shared_preferences_tick(&mut self, view: &mut crate::client_view::ClientView) -> bool {
        let Some(native) = self.backend.native_mut() else {
            return false;
        };
        let repaint = native.configure_reduced_color(!view.named_themes_available());
        if let Some(snapshot) = native.take_settings_snapshot() {
            // ClientView is the single writer of confirmed preferences; the UI receives the
            // owner's values in the same settlement, before any input or paint observes them.
            view.settings_file(&snapshot.file);
            view.apply_user_preferences(orchbee_local_runtime::snapshot_values(&snapshot));
            if let Some(values) = view.user_preferences() {
                native.apply_user_preferences(values);
            }
            return true;
        }
        repaint
    }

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
                        native
                            .configure_worktrees_directory(defaults.worktrees_directory.as_deref());
                    }
                }
                native.observe_session_agents(crate::agent_board::SessionAgents::from_rows(
                    view.machines.current_agent_rows(),
                ));
                view.machines.settle_search_open(native.search_open());
                native.observe_search_places(view.machines.search_places(view.home_folder()));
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
                    configuration_changed |= view
                        .notifications
                        .install(message, self.operation_clock.now());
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
                );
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

    pub fn observe_popup_surface(&mut self, area: ratatui::layout::Rect, pixels: (u16, u16)) {
        if let Some(native) = self.backend.native_mut() {
            native.popup_surface(area, pixels);
        }
    }
    pub fn observe_client_viewport(
        &mut self,
        view: &crate::client_view::ClientView,
        viewport: ratatui::layout::Rect,
    ) {
        if let Some(control) = &mut self.client_control {
            control.observe_geometry(viewport, view.sidebar_surface());
        }
    }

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

    pub fn after_close_draw(&mut self, receipt: DrawReceipt) {
        if let Some(native) = self.backend.native_mut() {
            if let Some(writer) = self.position_writer.as_mut()
                && let Some(draw) = receipt.position()
                && native.view().accepts_position_draw(draw)
            {
                writer.publish(draw.position.clone());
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

    /// Applies one measured host geometry, then settles any retirement it made due.
    pub(crate) fn observe_geometry(&mut self, geometry: Geometry) {
        match &mut self.backend {
            ClientBackend::Native(native) => native.observe_geometry(geometry),
        }
        self.finalize_native_retirement();
    }
}

impl TerminalInputPort for WorkbenchClient {
    fn switch_to_update(&mut self) -> crate::update_status::UpdateSwitch {
        let Some(updater) = self.updater.as_mut() else {
            return crate::update_status::UpdateSwitch::Unavailable;
        };
        let (marker, negotiated) = crate::release_update::session_facts(self.origin.as_ref());
        // The local Session's runtime folder carries its name.
        let session = self
            .local_runtime
            .as_deref()
            .and_then(std::path::Path::file_name)
            .and_then(std::ffi::OsStr::to_str);
        updater.switch(marker, negotiated, session)
    }

    fn take_settings_update(&mut self) -> Option<crate::update_status::UpdateRequest> {
        self.backend.native_mut()?.take_settings_update()
    }

    fn check_for_updates(&mut self) {
        let (Some(native), Some(updater)) = (self.backend.native_mut(), self.updater.as_mut())
        else {
            return;
        };
        let (session, visible) = native.about_context();
        updater.start_check(&crate::release_update::CheckContext {
            origin: self.origin.as_ref(),
            session,
            clock: &self.operation_clock,
            visible,
        });
        native.observe_about(updater.offered(), updater.check());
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
        // Close decisions, rename and setup submissions, setup choices, and presentation
        // activation may request native retirement, which settles before the dispatcher observes
        // the result. No other committed result retires the native Client.
        let settles = matches!(
            action,
            SurfaceAction::Close(_)
                | SurfaceAction::Rename(RenameAction::Submit(_))
                | SurfaceAction::Setup(SetupAction::Submit(_) | SetupAction::Choose { .. })
                | SurfaceAction::Presentation(_)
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

impl ShellSurface for WorkbenchClient {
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
    fn popup_surface(&mut self, area: ratatui::layout::Rect, pixels: (u16, u16)) {
        self.observe_popup_surface(area, pixels);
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
        crate::workbench_client::WorkbenchClient::tick_with_client_capture(self, claims)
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

impl WorkbenchClient {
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
        if let Some(writer) = &mut self.position_writer {
            writer.request_stop();
        }
    }

    /// Process exit: after every owner was asked to stop, observes each owner's thread against
    /// one deadline. Every owner is observed even after a failure; Ok means every thread ended.
    ///
    /// # Errors
    /// TimedOut when a thread is still running at the deadline; it is detached on drop.
    pub fn stop_before(&mut self, deadline: std::time::Instant) -> io::Result<()> {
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
        let writer = self
            .position_writer
            .as_mut()
            .map_or(Ok(()), |writer| writer.stop_before(deadline));
        control.and(native).and(task).and(writer)
    }
}

impl Drop for WorkbenchClient {
    fn drop(&mut self) {
        // stop_before owns completion at process exit. Dropping only requests stop; a thread
        // that has not ended is detached and finishes on its own.
        self.request_stop();
    }
}

fn random_identity_seed() -> io::Result<u128> {
    let mut seed = [0_u8; 16];
    getrandom::fill(&mut seed).map_err(|error| io::Error::other(error.to_string()))?;
    Ok(u128::from_be_bytes(seed))
}

impl mailbox::UiWake for UiWakeup {
    fn wake(&self) {
        self.signal();
    }
}

/// What the UI reads about this computer and process, sampled once: none of it changes while the
/// process runs.
fn host_facts() -> host_facts::HostFacts {
    host_facts::HostFacts {
        locale: crate::localization::select_locale(|name| std::env::var_os(name)),
        home_environment: ["USERPROFILE", "HOMEDRIVE", "HOMEPATH", "HOME"]
            .into_iter()
            .filter_map(|name| std::env::var_os(name).map(|value| (name.to_owned(), value)))
            .collect(),
        // Windows keeps the folder a process stands in from being removed; a POSIX directory can
        // be removed under a process standing in it.
        client_directory: if cfg!(windows) {
            std::env::current_dir()
                .ok()
                .and_then(|directory| directory.into_os_string().into_string().ok())
        } else {
            None
        },
        environment: match orchbee_local_runtime::environment_kind() {
            orchbee_local_runtime::EnvironmentKind::Release => None,
            orchbee_local_runtime::EnvironmentKind::Development => {
                Some(crate::environment_marker::MarkedEnvironment::Development)
            }
            orchbee_local_runtime::EnvironmentKind::Test => {
                Some(crate::environment_marker::MarkedEnvironment::Test)
            }
        },
    }
}

#[cfg(any(test, feature = "test-support"))]
pub(crate) mod test_support;
#[cfg(test)]
mod tests;
