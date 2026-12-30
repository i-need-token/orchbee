//! A Client-owned publication watcher. Only the UI owner installs a validated key snapshot, and
//! names its configured commands from the Server's catalog read after it.

// module-layer: workflow

use crate::{
    client_view::{ClientView, Notice},
    time::Clock,
    workbench_port::{PendingReply, RecordStream, WorkbenchPort},
};
use orchbee_user_settings::{
    diagnostics::NOT_IN_EFFECT, keys::KeySettings, notification_policy::NotificationSettings,
    space_sidebar::SpaceSidebarSettings,
};
use orchbee_workbench_protocol::{
    ConfigurationAction, ConfigurationOutcome, ConfigurationRequest, ConfigurationSnapshot,
    ConfiguredCommandDescriptor, ConfiguredCommandRequest, ProtocolVersion, SessionId,
    WorkbenchRequestId,
};
use std::{
    rc::Rc,
    sync::{Arc, Condvar, Mutex},
    time::Duration,
};

#[derive(Default)]
struct Handoff {
    stopped: bool,
    snapshot: Option<ConfigurationSnapshot>,
    /// An applied key profile installs configured commands whose names the catalog holds.
    catalog_wanted: bool,
    catalog: Option<Vec<ConfiguredCommandDescriptor>>,
}
type Shared = Arc<(Mutex<Handoff>, Condvar)>;
/// Complete profile admission shared by draft extraction and the sole live applier.
pub(super) struct Admitted {
    keys: KeySettings,
    spaces: SpaceSidebarSettings,
    pub(super) notifications: NotificationSettings,
}
pub(super) fn admit(snapshot: &ConfigurationSnapshot) -> Option<Admitted> {
    Some(Admitted {
        keys: KeySettings::from_profile(&snapshot.keys_profile).ok()?,
        notifications: NotificationSettings::from_profile(&snapshot.notification_profile).ok()?,
        spaces: SpaceSidebarSettings::from_profile(&snapshot.spaces_sidebar_profile).ok()?,
    })
}
fn queue_snapshot(state: &mut Handoff, snapshot: ConfigurationSnapshot) {
    if state
        .snapshot
        .as_ref()
        .is_none_or(|pending| snapshot.revision > pending.revision)
    {
        state.snapshot = Some(snapshot);
    }
}
pub struct Watcher {
    shared: Shared,
    connection: Mutex<Option<Connection>>,
    revision: Option<u64>,
    /// Revision whose policy this tick wrote into `ClientView.notifications`, its single owner.
    notification_update: Option<u64>,
    creation_update: Option<CreationDefaults>,
}
/// Creation defaults the native Workbench owner consumes outside the shared Client view.
pub struct CreationDefaults {
    /// Where a new worktree goes, as the Server published it.
    pub worktrees: orchbee_workbench_protocol::WorktreeLocation,
}
struct Connection {
    origin: Rc<dyn WorkbenchPort>,
    clock: Clock,
    session: SessionId,
    current_id: WorkbenchRequestId,
    subscription: Box<dyn RecordStream>,
    serial: u64,
    catalog: Option<(ConfiguredCommandRequest, Box<dyn PendingReply>)>,
}
impl Watcher {
    pub fn spawn(
        origin: Rc<dyn WorkbenchPort>,
        clock: Clock,
        session: SessionId,
    ) -> std::io::Result<Self> {
        let current_id = WorkbenchRequestId::parse("00000000000000000000000000000001")
            .expect("nonzero identity");
        let subscription = origin.subscribe(
            &orchbee_workbench_protocol::WorkbenchRequest::Configuration(ConfigurationRequest {
                protocol_version: ProtocolVersion,
                request_id: current_id.clone(),
                session_id: session.clone(),
                action: ConfigurationAction::Current,
            }),
            orchbee_workbench_protocol::StreamMode::State,
        )?;
        Ok(Self {
            shared: Arc::new((Mutex::default(), Condvar::new())),
            connection: Mutex::new(Some(Connection {
                origin,
                clock,
                session,
                current_id,
                subscription,
                serial: 1,
                catalog: None,
            })),
            revision: None,
            notification_update: None,
            creation_update: None,
        })
    }
    pub fn tick(&mut self, view: &mut ClientView) -> bool {
        self.poll_connection();
        self.notification_update = None;
        self.creation_update = None;
        let Ok(mut state) = self.shared.0.lock() else {
            return false;
        };
        let snapshot = state.snapshot.take();
        let catalog = state.catalog.take();
        drop(state);
        let mut changed = false;
        // Before this tick's profile, which replaces these names and reads its own catalog.
        if let Some(catalog) = catalog {
            view.name_configured_commands(&catalog);
            changed = true;
        }
        let mut names_wanted = false;
        if let Some(snapshot) = snapshot
            && self
                .revision
                .is_none_or(|revision| snapshot.revision.value() > revision)
        {
            match admit(&snapshot) {
                Some(Admitted {
                    keys,
                    notifications,
                    spaces,
                }) => {
                    view.machines.configure_space_sidebar(spaces);
                    view.notifications.configure(notifications);
                    self.notification_update = Some(snapshot.revision.value());
                    self.creation_update = Some(CreationDefaults {
                        worktrees: snapshot.worktrees.clone(),
                    });
                    view.configure_keys(&keys);
                    names_wanted = !keys.commands.is_empty();
                    // The copies an earlier release left in `config.toml` are no fault to repair,
                    // so they alone keep no notice on the status line; `config check` lists them.
                    view.configuration_warning(
                        snapshot
                            .diagnostics
                            .items
                            .iter()
                            .any(|item| item.reason != NOT_IN_EFFECT)
                            || snapshot.diagnostics.omitted_count > 0,
                    );
                    self.revision = Some(snapshot.revision.value());
                    changed = true;
                }
                None => {
                    view.configuration_notice(Notice::ConfigurationFailed);
                    return true;
                }
            }
        }
        if names_wanted
            && self.shared.0.lock().is_ok_and(|mut state| {
                state.catalog_wanted = true;
                !state.stopped
            })
        {
            self.poll_connection();
        }
        changed
    }
    pub fn take_notification_update(&mut self) -> Option<u64> {
        self.notification_update.take()
    }
    pub fn take_creation_update(&mut self) -> Option<CreationDefaults> {
        self.creation_update.take()
    }
    pub fn close(&mut self) {
        if let Ok(mut state) = self.shared.0.lock() {
            state.stopped = true;
        }
        self.connection
            .get_mut()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .take();
    }
    fn poll_connection(&self) {
        use crate::workbench_port::StreamEvent;
        use orchbee_workbench_protocol::{WorkbenchResponse, read_workbench_response};
        let Ok(mut connection) = self.connection.lock() else {
            return;
        };
        let Some(c) = connection.as_mut() else {
            return;
        };
        poll_catalog(&self.shared, c);
        loop {
            match c.subscription.poll() {
                Ok(Some(StreamEvent::Record(bytes))) => {
                    if let Ok(WorkbenchResponse::Configuration(reply)) =
                        read_workbench_response(&mut std::io::Cursor::new(bytes))
                        && reply.request_id == c.current_id
                        && reply.session_id == c.session
                    {
                        publish_outcome(&self.shared, reply.outcome);
                    }
                }
                Ok(Some(StreamEvent::Gap | StreamEvent::Disconnected)) => {}
                Ok(None) | Err(_) => break,
            }
        }
    }
}
impl Drop for Watcher {
    fn drop(&mut self) {
        self.close();
    }
}

/// Reads the configured-command catalog once per wanted profile, one read at a time, so its names
/// are the Server's text. A refused, failed or unanswered read names nothing.
fn poll_catalog(shared: &Shared, c: &mut Connection) {
    use orchbee_workbench_protocol::{
        ConfiguredCommandAction, ConfiguredCommandOutcome, WorkbenchRequest, WorkbenchResponse,
    };
    if let Some((request, pending)) = &c.catalog
        && let Some(reply) = pending.poll()
    {
        if let Ok(WorkbenchResponse::ConfiguredCommand(result)) = reply
            && result.answers(request)
            && let ConfiguredCommandOutcome::Catalog { entries, .. } = result.outcome
            && let Ok(mut state) = shared.0.lock()
        {
            state.catalog = Some(entries);
        }
        c.catalog = None;
    }
    if c.catalog.is_some()
        || !shared
            .0
            .lock()
            .is_ok_and(|mut state| !state.stopped && std::mem::take(&mut state.catalog_wanted))
    {
        return;
    }
    let Some(serial) = c.serial.checked_add(1) else {
        return;
    };
    c.serial = serial;
    let request = ConfiguredCommandRequest {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&format!("{serial:032x}")).expect("nonzero serial"),
        session_id: c.session.clone(),
        action: ConfiguredCommandAction::List {},
    };
    if let Ok(pending) = c.origin.request(
        &WorkbenchRequest::ConfiguredCommand(request.clone()),
        c.clock.now() + Duration::from_secs(2),
    ) {
        c.catalog = Some((request, pending));
    }
}

/// Queues every published snapshot; the subscription never carries a failure the Client reports.
fn publish_outcome(shared: &Shared, outcome: ConfigurationOutcome) {
    let Ok(mut state) = shared.0.lock() else {
        return;
    };
    if state.stopped {
        return;
    }
    match outcome {
        ConfigurationOutcome::Current { snapshot }
        | ConfigurationOutcome::Reloaded { snapshot, .. } => queue_snapshot(&mut state, snapshot),
        ConfigurationOutcome::Failed { .. } => {}
    }
}

#[cfg(any(test, feature = "test-support"))]
pub mod test_support;
#[cfg(test)]
mod tests;
