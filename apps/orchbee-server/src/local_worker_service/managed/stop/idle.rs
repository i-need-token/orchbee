//! The managed Session's idle move: each tick of the stop loop looks at the
//! Session, and a completed countdown begins the ordinary stop under an identity of the Server's
//! own. On Windows a failed idle stop is tried again, as a recorded stop refuses every Client until
//! it ends; a failed POSIX attempt ends the Session's processes by force instead. The stop's record
//! names the version the Session moved to, so a connected Client starts it. Every
//! [`FOLLOW_LOOK`] the tick also looks whether the store's active version passed this Server, so
//! the Session's managed machines follow it however it was installed, and managed machines still
//! installing it hold the move.
use super::Owners;
use crate::{
    automatic_updates::AutomaticUpdates,
    idle_move::{Activity, Closing, Countdown},
    restart_helper::RestartHelper,
    session_shutdown::SessionShutdown,
};
use orchbee_local_client_protocol::{SessionStopRequest, StopAction, StopId};
use std::time::{Duration, Instant};

/// How often the tick looks whether the store's active version passed this Server, for the
/// managed machines to follow it.
const FOLLOW_LOOK: Duration = Duration::from_secs(10);

/// The idle move's state across ticks.
#[derive(Default)]
pub(super) struct IdleMove {
    countdown: Countdown,
    /// The stop this owner began, and the store's active version it moves the Session to.
    began: Option<(StopId, String)>,
    /// The identity every stop of a POSIX Server uses; a Windows idle stop draws a fresh one.
    identity: Option<StopId>,
    /// When the tick last looked at the store's active version for the managed machines.
    followed: Option<Instant>,
    /// The first and last looks at which managed machines alone held the move, for the wait the
    /// move records.
    held: Option<(Instant, Instant)>,
}

impl IdleMove {
    /// An idle move whose stop uses `identity`, the one the Server's signals and own stops use.
    #[cfg(unix)]
    pub(super) fn under(identity: StopId) -> Self {
        Self {
            identity: Some(identity),
            ..Self::default()
        }
    }
}

impl IdleMove {
    /// One tick. Only a Server that schedules automatic updates moves, so the build's switch and
    /// its place decide here too. A restart helper that runs counts as the update helper does.
    pub(super) fn tick(
        &mut self,
        owners: &Owners,
        shutdown: &SessionShutdown,
        restarts: &RestartHelper,
    ) {
        if let Some((id, _)) = &self.began {
            let id = *id;
            // A retry queues only a failed attempt; one that is pending or running stays as it is.
            shutdown.request(&SessionStopRequest {
                id,
                action: StopAction::Retry,
            });
            return;
        }
        let Some(updates) = owners.automatic_updates.as_ref() else {
            return;
        };
        // Another stop or an `exit` already ends this Server.
        if shutdown.stopping() {
            return;
        }
        let now = Instant::now();
        if self
            .followed
            .is_none_or(|followed| now.saturating_duration_since(followed) >= FOLLOW_LOOK)
        {
            self.followed = Some(now);
            if let Some(version) = updates.superseding() {
                owners.terminals.follow_version(&version, now);
            }
        }
        let activity = Activity {
            terminal: owners.terminals.terminal_activity(),
            helper: updates.helper_running() || restarts.running(),
            operation: owners.terminals.operation_pending(),
            machines: owners.terminals.machines_hold(now),
        };
        // Only machines hold an otherwise idle Session: the wait runs from the first such look to
        // the last; anything else found starts it over.
        if activity
            == (Activity {
                machines: true,
                ..Activity::default()
            })
        {
            let first = self.held.map_or(now, |(first, _)| first);
            self.held = Some((first, now));
        } else if activity != Activity::default() {
            self.held = None;
        }
        let mut closing = Close {
            owners,
            updates,
            restarts,
            shutdown,
            identity: self.identity,
            version: None,
            began: None,
        };
        if self.countdown.observe(now, activity, &mut closing) {
            self.began = closing.began.zip(closing.version);
            if let Some((first, last)) = self.held.take() {
                owners
                    .terminals
                    .record_move_wait(last.saturating_duration_since(first));
            }
        }
    }

    /// The version the stop `id` moves the Session to, when this owner began it.
    pub(super) fn moved_to(&self, id: StopId) -> Option<&str> {
        self.began
            .as_ref()
            .filter(|(began, _)| *began == id)
            .map(|(_, version)| version.as_str())
    }
}

struct Close<'a> {
    owners: &'a Owners,
    updates: &'a AutomaticUpdates,
    restarts: &'a RestartHelper,
    shutdown: &'a SessionShutdown,
    identity: Option<StopId>,
    /// The newer active version the supersession check found.
    version: Option<String>,
    began: Option<StopId>,
}

impl Closing for Close<'_> {
    /// Finds the newer active version, which the managed machines then follow at once, so a
    /// version activated since the last look holds the move until the machine hub answered.
    fn superseded(&mut self) -> bool {
        self.version = self.updates.superseding();
        if let Some(version) = &self.version {
            self.owners
                .terminals
                .follow_version(version, Instant::now());
        }
        self.version.is_some()
    }

    fn worker_idle(&mut self) -> bool {
        self.owners.terminals.worker_processes_idle()
    }

    /// Looks again at what may have started while the Worker answered, then begins. A plugin hook
    /// job started in the moment between the Worker's answer and this begin goes unseen, and the
    /// stop cancels it with the Worker.
    fn begin(&mut self) -> bool {
        let terminals = &self.owners.terminals;
        if terminals.terminal_activity()
            || terminals.operation_pending()
            || self.updates.helper_running()
            || self.restarts.running()
            || terminals.machines_hold(Instant::now())
        {
            return false;
        }
        let Some(id) = self.identity.or_else(stop_id) else {
            return false;
        };
        if !self.shutdown.begin_idle(id) {
            return false;
        }
        self.began = Some(id);
        true
    }
}

/// A fresh stop identity for a Windows idle stop.
#[cfg(windows)]
fn stop_id() -> Option<StopId> {
    super::own_stop_id()
}

/// A POSIX idle move always carries its Server's identity.
#[cfg(unix)]
fn stop_id() -> Option<StopId> {
    None
}
