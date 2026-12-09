//! The native Workbench Client: `orchbee-tui`'s composition over the native host, which keeps the
//! remembered position's store, the release update, and the Session's origin, operation clock and
//! runtime folder, and the starts that give it the native connection, lanes and effects. Server
//! retains canonical membership and Worker retains physical execution; retiring this Client does
//! not terminate its retained terminals.

// module-layer: composition

mod client_control;
mod diagnostic_events;
#[cfg(any(test, feature = "test-support"))]
pub use input::InputAction;
use orchbee_tui::workbench_client::composition::ClientHost;
use orchbee_tui::workbench_client::diagnostics_port;
use orchbee_tui::workbench_client::host_facts;
#[cfg(any(test, feature = "test-support"))]
pub(crate) use orchbee_tui::workbench_client::input;
use orchbee_tui::workbench_client::lane_origin;
use orchbee_tui::workbench_client::shell_surface;
pub use shell_surface::ShellSurface;
mod native_lane_origin;
mod worktree_lane;
use crate::local_client::LocalClient;
use orchbee_client_server_protocol::Geometry;
use orchbee_tui::workbench_client::worktree_port;
use std::{io, rc::Rc, sync::Arc};

use orchbee_tui::workbench_client::plugin_overlay_port;
mod agent_read_lane;
mod plugin_overlays;
use orchbee_tui::workbench_client::agent_read_port;
mod agent_start_lane;
mod connection;
pub use crate::startup_directory::{ClientStartupTarget, StartupDirectory};
use orchbee_tui::workbench_client::mailbox;
mod system_shell;
mod terminal_clipboard;
pub use crate::ui_wakeup::UiWakeup;
use orchbee_tui::workbench_client::ui;

pub use crate::workbench_projection::{
    ClientContextLocation, ClientContextTarget, ClientMemberTarget,
};

#[cfg(any(test, feature = "test-support"))]
pub use ui::{
    CaptureContext, CloseConfirmationToken, WorkbenchClientViewTestAccess, WorkspaceCloseToken,
};
pub use ui::{
    ContextNavigationAdmission, DisplayPhase, DrawReceipt, NavigationHold, RetainedFrameBank,
    WorkbenchClientView,
};

pub use crate::localization::TerminalStatus;

/// The native Workbench Client: the interface's composition over [`NativeClientHost`].
pub type WorkbenchClient =
    orchbee_tui::workbench_client::composition::WorkbenchClient<NativeClientHost>;

/// What the native host adds to the Workbench Client: the remembered position's store, the
/// release update, and the Session's origin, operation clock and runtime folder.
pub struct NativeClientHost {
    position_writer: Option<crate::startup_preference::store::Writer>,
    position_startup: Option<crate::startup_preference::Startup>,
    origin: Option<crate::local_client::LocalClientOrigin>,
    /// The Client Connection's operation clock, which the UI reads too; the native-only machine
    /// sources and release check measure with it.
    operation_clock: crate::local_client::LocalOperationClock,
    /// The Update control; only a local TUI that the application gave a manifest reader has one.
    updater: Option<crate::release_update::Updater>,
    /// The local Session's runtime folder, for a Client started on this computer's Session.
    local_runtime: Option<std::path::PathBuf>,
}

impl NativeClientHost {
    /// A host over the Session that `origin` reaches, measured on `operation_clock`, with no
    /// position store, Update control or runtime folder yet.
    fn new(
        origin: Option<crate::local_client::LocalClientOrigin>,
        operation_clock: crate::local_client::LocalOperationClock,
    ) -> Self {
        Self {
            position_writer: None,
            position_startup: None,
            origin,
            operation_clock,
            updater: None,
            local_runtime: None,
        }
    }

    /// The Session's origin and the operation clock, for the machine layer's own reads.
    pub fn machine_source(
        &self,
    ) -> Option<(
        crate::local_client::LocalClientOrigin,
        crate::local_client::LocalOperationClock,
    )> {
        Some((self.origin.clone()?, self.operation_clock.clone()))
    }

    /// Gives this TUI its Update control, which watches the release store from now on.
    pub fn offer_updates(&mut self, updater: crate::release_update::Updater) {
        self.updater = Some(updater);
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

    /// Mirrors a changed Update control into the action menu's offer, and follows About's check.
    fn update_tick(&mut self, native: &mut ui::WorkbenchClientUi) -> bool {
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
        // Terminals the moves left on older Hosts are offered a restart, one at a time.
        let left = updater
            .take_left_terminals()
            .is_some_and(|left| native.report_left_terminals(left));
        ticked || about || offered || left
    }
}

impl ClientHost for NativeClientHost {
    fn tick(&mut self, native: &mut ui::WorkbenchClientUi) -> bool {
        let position_failed = self
            .position_writer
            .as_ref()
            .is_some_and(crate::startup_preference::store::Writer::take_failure);
        let changed = self.update_tick(native);
        if position_failed {
            native.report_position_notice(false);
            true
        } else {
            changed
        }
    }

    fn finish_startup(&mut self, native: &mut ui::WorkbenchClientUi) {
        if let Some(startup) = self.position_startup.take() {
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

    fn position_drawn(&mut self, position: &crate::startup_preference::Position) {
        if let Some(writer) = self.position_writer.as_mut() {
            writer.publish(position.clone());
        }
    }

    fn claims_notification(&self, event: &crate::agent_notifications::NotificationEvent) -> bool {
        crate::notifications::claim::claimed(event)
    }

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

    fn check_for_updates(&mut self, native: &mut ui::WorkbenchClientUi) {
        let Some(updater) = self.updater.as_mut() else {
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

    fn request_stop(&mut self) {
        if let Some(writer) = &mut self.position_writer {
            writer.request_stop();
        }
    }

    fn stop_before(&mut self, deadline: std::time::Instant) -> io::Result<()> {
        self.position_writer
            .as_mut()
            .map_or(Ok(()), |writer| writer.stop_before(deadline))
    }
}

/// Starts a Client on the Session `client` reaches, at its first Workspace.
///
/// # Errors
/// The connection's failure to start, or the identity seed's.
pub fn start(client: LocalClient, geometry: Geometry) -> io::Result<WorkbenchClient> {
    start_with_context(client, geometry, None)
}

/// Starts a Client on the Session `client` reaches, at `target`.
///
/// # Errors
/// The connection's failure to start, or the identity seed's.
pub fn start_target(
    client: LocalClient,
    target: ClientStartupTarget,
    geometry: Geometry,
) -> io::Result<WorkbenchClient> {
    start_with_context(client, geometry, Some(target))
}

/// Starts a Client on this computer's Session in `runtime`, at the remembered position or in
/// `directory`, and remembers the positions it shows.
///
/// # Errors
/// The connection's failure to start, or the identity seed's.
pub fn start_local(
    client: LocalClient,
    geometry: Geometry,
    runtime: &std::path::Path,
    directory: StartupDirectory,
) -> io::Result<WorkbenchClient> {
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
        return start_with_context(client, geometry, context);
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
    let mut workbench_client = start_with_context(client, geometry, context)?;
    let host = workbench_client.host_mut();
    host.position_writer = writer;
    host.local_runtime = Some(runtime.to_owned());
    host.position_startup = Some(crate::startup_preference::Startup {
        record,
        fallback,
        failed,
        unreadable,
        saved,
    });
    Ok(workbench_client)
}

/// A Client for the local Session in `runtime` after its connection ended. It opens the place
/// `context` names, the one the lost Client showed, by location alone: a Session started
/// again has a new identity. Without one it opens the remembered position. It starts no
/// Workspace of its own, and remembers positions as a local start does.
///
/// # Errors
/// The connection's failure to start, or the identity seed's.
pub fn rejoin_local(
    client: LocalClient,
    geometry: Geometry,
    runtime: &std::path::Path,
    context: Option<ClientStartupTarget>,
) -> io::Result<WorkbenchClient> {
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
        Some(ClientStartupTarget::Context(target)) => Some(crate::startup_preference::Position {
            location: target.location,
            member: None,
        }),
        _ => remembered,
    };
    let context = Some(ClientStartupTarget::LocalDirectory {
        position,
        fallback: Arc::new(std::sync::atomic::AtomicBool::new(false)),
        directory: Box::new(StartupDirectory::without_workspace()),
    });
    let mut workbench_client = start_with_context(client, geometry, context)?;
    let host = workbench_client.host_mut();
    host.position_writer = writer;
    host.local_runtime = Some(runtime.to_owned());
    Ok(workbench_client)
}

fn start_with_context(
    client: LocalClient,
    geometry: Geometry,
    context: Option<crate::startup_directory::ClientStartupTarget>,
) -> io::Result<WorkbenchClient> {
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
        tui_clock.clone(),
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
    Ok(WorkbenchClient::new(
        native,
        tui_clock,
        Some(Box::new(connection)),
        Some(lanes),
        client_control,
        NativeClientHost::new(Some(origin), clock),
    ))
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
