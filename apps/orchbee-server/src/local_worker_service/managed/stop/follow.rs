//! The Session's own move onto the store's active version. Every [`LOOK`] the stop loop reads the
//! store's pointer, and the Server owes its Session a move once the active version changed to one it
//! does not run, in whichever direction, or once its own version is held. The first read of a
//! Server an activation started also finds a move owed when that Server is older than the active
//! version, or, outside the store, not newer than it. A restart's successor compares its first read
//! with the active version its restart began from, as its requester read it, so an activation while
//! the restart ran still moves the Session, while a Session a person moved to another version by
//! hand stays there until the next activation; a successor whose requester read none only sets what
//! later reads compare with. An owed move first gives a connected Client, which may already
//! drive it, a head start of [`HEAD_START`], and waits while managed machines install a newer
//! version, as the idle move does; then the Server runs the active version's Client as the
//! [restart helper](crate::restart_helper) with `--automatic`, which keeps every terminal and
//! refuses rather than leave a Terminal Host the active version requires replacing. A refused or
//! failed move is tried again after a backoff; a `host` refusal, a Session too old to hand over, or
//! [`FAILURES`] failures in a row wait for the next activation.
use super::Owners;
use crate::{
    idle_move::older,
    local_client_service::ManagedClients,
    restart_helper::{Ended, RestartHelper, RunState},
    session_shutdown::SessionShutdown,
};
use orchbee_local_runtime::{ActiveRelease, CohortArtifact, LogLevel, LogValue};
use std::{
    path::Path,
    sync::Arc,
    time::{Duration, Instant},
};

/// How often the store's pointer is read.
const LOOK: Duration = Duration::from_secs(2);
/// How long an owed move waits while a Client is connected, which may already drive it.
const HEAD_START: Duration = Duration::from_secs(30);
/// How long an owed move waits while no Client is connected.
const UNWATCHED_START: Duration = Duration::from_secs(2);
/// The first wait after a refused or failed move; each one after it doubles, up to [`BACKOFF_CAP`].
const BACKOFF: Duration = Duration::from_secs(30);
const BACKOFF_CAP: Duration = Duration::from_secs(10 * 60);
/// How many failed moves in a row wait for the next activation. A refusal names a cause that ends
/// by itself, such as a background program, and never counts.
const FAILURES: u32 = 4;

/// The Server's own move across ticks.
pub(super) struct Follow {
    restarts: Arc<RestartHelper>,
    /// Whether this Server is a restart's successor, whose first read never finds it superseded at
    /// start.
    successor: bool,
    /// The active version the last read found; before the first read, the one a successor's restart
    /// began from, if its requester read one.
    seen: Option<String>,
    owed: Option<Owed>,
    /// The active version whose move waits for the next activation.
    given_up: Option<String>,
    next_look: Option<Instant>,
}

/// A move the Session owes to the store's active version.
struct Owed {
    version: String,
    /// When the next attempt may start.
    due: Instant,
    /// The attempts that ended without the move, and the failed ones among the last.
    attempts: u32,
    failures: u32,
    /// The helper run of the attempt under way.
    run: Option<u64>,
}

impl Follow {
    /// The move of a Server that a restart started, when `successor`, or an activation started.
    /// `began` is the active version that restart began from, which its requester read.
    pub(super) fn new(
        restarts: Arc<RestartHelper>,
        successor: bool,
        began: Option<String>,
    ) -> Self {
        Self {
            restarts,
            successor,
            seen: began.filter(|_| successor),
            owed: None,
            given_up: None,
            next_look: None,
        }
    }

    /// The restart helper this owner runs, which a relayed restart runs too.
    pub(super) fn restarts(&self) -> &RestartHelper {
        &self.restarts
    }

    /// One tick, which the stop loop takes while no restart holds the Session. Only a Server that
    /// schedules automatic updates moves, so the build's switch and its place decide here too.
    pub(super) fn tick(
        &mut self,
        owners: &Owners,
        shutdown: &SessionShutdown,
        clients: &ManagedClients,
    ) {
        let Some(updates) = owners.automatic_updates.as_ref() else {
            return;
        };
        if shutdown.stopping() {
            return;
        }
        let now = Instant::now();
        self.settle(now);
        // The run under way decides first, and the pointer is read again once it ended, so an
        // activation meanwhile is noticed then.
        if self.owed.as_ref().is_some_and(|owed| owed.run.is_some())
            || self.next_look.is_some_and(|next| now < next)
        {
            return;
        }
        self.next_look = Some(now + LOOK);
        let Some((active, held)) = read_store(updates.store()) else {
            return;
        };
        let (own, in_store) = updates.own_version();
        if self.read(own, in_store, &active.version, &held) {
            let wait = if clients.connected() {
                HEAD_START
            } else {
                UNWATCHED_START
            };
            self.owed = Some(Owed {
                version: active.version.clone(),
                due: now + wait,
                attempts: 0,
                failures: 0,
                run: None,
            });
            // Managed machines start installing a newer version at once, so the move waits for
            // them no longer than the install takes.
            owners.terminals.follow_version(&active.version, now);
            record("owed", &active.version, None, 0);
        }
        let Some(owed) = self.owed.as_mut() else {
            return;
        };
        if now < owed.due || owners.terminals.machines_hold(now) || self.restarts.running() {
            return;
        }
        let client = active.directory.join(CohortArtifact::Client.file_name());
        if let Some(run) = self.restarts.start_automatic(&client) {
            owed.run = Some(run);
            record("started", &owed.version, None, owed.attempts);
            return;
        }
        // A relayed restart began meanwhile; the move waits for it as for any running helper.
        if self.restarts.running() {
            return;
        }
        owed.attempts += 1;
        owed.failures += 1;
        owed.due = now + backoff(owed.attempts);
        record("not-started", &owed.version, None, owed.attempts);
        if owed.failures >= FAILURES {
            self.given_up = Some(owed.version.clone());
            self.owed = None;
        }
    }

    /// Takes in one read of the store's pointer, which found `active` active and `held` held while
    /// this Server runs `own`, from the store when `in_store`, and answers whether it newly owes a
    /// move: one is owed, and none was already, nor given up for that version. An activation since
    /// the last read drops the move owed before and what was given up.
    fn read(&mut self, own: &str, in_store: bool, active: &str, held: &[String]) -> bool {
        let previous = self.seen.replace(active.to_owned());
        let found = Found {
            own,
            in_store,
            active,
            held,
            activated: previous.as_deref().is_some_and(|seen| seen != active),
            first_start: previous.is_none() && !self.successor,
        };
        if found.activated {
            self.owed = None;
            self.given_up = None;
        }
        self.owed.is_none() && self.given_up.as_deref() != Some(active) && owes(&found)
    }

    /// Takes in how the run under way ended: a restarted move is no longer owed, a refusal waits a
    /// backoff, and a failure counts toward [`FAILURES`].
    fn settle(&mut self, now: Instant) {
        let Some(owed) = self.owed.as_mut() else {
            return;
        };
        let Some(run) = owed.run else {
            return;
        };
        let ended = match self.restarts.state(run) {
            RunState::Running => return,
            RunState::Ended(ended) => ended,
            RunState::Unknown => Ended::unanswered(),
        };
        owed.run = None;
        owed.attempts += 1;
        owed.due = now + backoff(owed.attempts);
        record("ended", &owed.version, Some(&ended), owed.attempts);
        let give_up = match (ended.outcome.as_str(), ended.reason.as_deref()) {
            ("restarted", _) => {
                self.owed = None;
                return;
            }
            // It cannot move without a person: a Host that needs replacing, which Clients offer to
            // restart, or a Server too old to hand over; or the Session is gone.
            ("refused", Some("host" | "not-running")) | ("session-too-old", _) => true,
            ("refused", _) => {
                owed.failures = 0;
                false
            }
            _ => {
                owed.failures += 1;
                owed.failures >= FAILURES
            }
        };
        if give_up {
            self.given_up = Some(owed.version.clone());
            self.owed = None;
        }
    }
}

/// What one read of the store's pointer found for this Server.
pub(super) struct Found<'a> {
    /// The version this Server runs, and whether it runs from the store.
    pub(super) own: &'a str,
    pub(super) in_store: bool,
    /// The store's active version, and the versions it holds.
    pub(super) active: &'a str,
    pub(super) held: &'a [String],
    /// The active version changed since the last read, or, on a successor's first read, since its
    /// restart began.
    pub(super) activated: bool,
    /// This is the first read of a Server an activation started.
    pub(super) first_start: bool,
}

/// Whether the Server owes its Session a move onto the active version. Nothing is owed to a
/// Server that already runs the active version from the store. After an activation, or off a held
/// version, every other Server moves; on its first read, a Server an activation started moves when
/// it is older than the active version or, outside the store, not newer than it.
pub(super) fn owes(found: &Found<'_>) -> bool {
    if found.in_store && found.active == found.own {
        return false;
    }
    if found.activated || found.held.iter().any(|version| version == found.own) {
        return true;
    }
    found.first_start
        && if found.in_store {
            older(found.own, found.active)
        } else {
            !older(found.active, found.own)
        }
}

/// The wait after `attempts` attempts that ended without the move.
fn backoff(attempts: u32) -> Duration {
    BACKOFF
        .saturating_mul(1 << attempts.saturating_sub(1).min(16))
        .min(BACKOFF_CAP)
}

/// The active version and the held versions of the store at `root`; `None` when that store has no
/// readable pointer of this environment.
fn read_store(root: &Path) -> Option<(ActiveRelease, Vec<String>)> {
    let standing = orchbee_local_runtime::store_standing(root).ok().flatten()?;
    Some((standing.active, standing.held))
}

/// Writes one `session-follow` record: the `step` of the move to `version`, how its run ended, and
/// the attempts that ended without the move so far.
fn record(step: &'static str, version: &str, ended: Option<&Ended>, attempts: u32) {
    let mut fields = vec![
        ("step", LogValue::Token(step)),
        (
            "version",
            LogValue::Token(crate::automatic_updates::log_token(version)),
        ),
        ("attempts", LogValue::Count(u64::from(attempts))),
    ];
    let mut level = LogLevel::Info;
    if let Some(ended) = ended {
        fields.push(("outcome", LogValue::Token(ended.outcome_token())));
        if let Some(reason) = ended.reason_token() {
            fields.push(("reason", LogValue::Token(reason)));
        }
        if ended.outcome != "restarted" {
            level = LogLevel::Warning;
        }
    } else if step == "not-started" {
        level = LogLevel::Warning;
    }
    orchbee_local_runtime::log_event(level, "session-follow", &fields);
}

#[cfg(test)]
mod tests;
