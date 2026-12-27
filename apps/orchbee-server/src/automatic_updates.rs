//! The Session Server's automatic-update schedule: a Server that belongs to a store, the one whose
//! version folder it runs from or, outside every store, as a window's bundled programs may run, the
//! one the environment names, runs that store's active `orchbee --automatic-update` one minute after
//! the Session is ready and then every hour, reading `update.automatic` before each run. While it
//! is off the run is `orchbee --automatic-update-check`, which reads the feed at the same moments
//! and downloads nothing; the [`UpdateJob`] keeps the newer version it names for the Clients. The
//! helper runs at low priority, in a Job this process holds on Windows and in a process group of
//! its own on macOS, with bounded output, on the schedule's own thread; no Session work waits on
//! it, its failure only writes the outcome record, and it ends with the Server. Installing,
//! verifying and cleaning up stay with the helper; this owner never touches the store. An admitted
//! Client's `workbench.update-check` asks for a run now through the shared [`UpdateJob`]: this
//! thread runs it as it runs a scheduled one, one that asks for the install whatever
//! `update.automatic` says, and the hourly grid stays. A run that leaves a newer active
//! version has the Session's managed machines follow it before the run is reported finished, so a
//! Client that restarts the Session once it finishes finds them installing. It also answers the
//! [idle move](crate::idle_move) whether the helper runs and whether the store's active version has
//! passed this Server.
use crate::{
    local_terminal_service::LocalTerminalService,
    update_job::{Reach, Request, UpdateJob, Wake},
};
use orchbee_local_runtime::{EnvironmentKind, LogLevel, LogValue, log_event};
use std::{
    path::{Path, PathBuf},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

mod helper;
mod outcome;
mod progress;
pub(crate) use outcome::token as log_token;
use outcome::{Outcome, Phase};

/// The wait from the Session's ready moment to the first run.
const FIRST_RUN: Duration = Duration::from_secs(60);
/// The wait from one scheduled moment to the next.
const PERIOD: Duration = Duration::from_secs(60 * 60);
/// The variable that names another update feed; a test build schedules only while it is set.
const FEED_VARIABLE: &str = "ORCHBEE_UPDATE_FEED";
/// The longest a POSIX stop waits for a running helper's process group to settle: the settlement's
/// own budget, which ends the group with `SIGKILL`, with room to spare.
#[cfg(unix)]
const HELPER_SETTLEMENT: Duration = Duration::from_secs(6);
/// The longest a finished run waits for the machine hub to answer the follow of the version it
/// activated before the run is reported finished.
const FOLLOW_ANSWER: Duration = Duration::from_secs(5);

/// The running schedule. Dropping it stops the schedule without waiting.
pub(crate) struct AutomaticUpdates {
    job: Arc<UpdateJob>,
    thread: Option<JoinHandle<()>>,
    /// Whether the helper runs now.
    helper: Arc<AtomicBool>,
    /// The version this Server runs: the name of the store version folder it runs from, or this
    /// build's outside the store.
    own_version: String,
    /// Whether this Server runs from a store version folder.
    in_store: bool,
    /// The root of the store this Server belongs to.
    store: PathBuf,
}

impl AutomaticUpdates {
    /// Starts the schedule on `job` when this Server schedules automatic updates, and records the
    /// decision when the build would schedule at all. None means nothing runs: the build or the
    /// Server's place rules it out, or the schedule's thread could not start; `job` then answers
    /// every Client as unavailable.
    pub(crate) fn start(terminals: Arc<LocalTerminalService>, job: Arc<UpdateJob>) -> Option<Self> {
        let started = Self::schedule(terminals, Arc::clone(&job));
        if started.is_none() {
            job.end();
        }
        started
    }

    fn schedule(terminals: Arc<LocalTerminalService>, job: Arc<UpdateJob>) -> Option<Self> {
        let executable = orchbee_local_runtime::current_executable().ok();
        let own_directory = executable.as_deref().and_then(Path::parent);
        let store = executable.as_deref().and_then(own_store);
        let decision = rule(
            orchbee_local_runtime::environment_kind(),
            orchbee_local_runtime::automatic_updates_live(),
            std::env::var_os(FEED_VARIABLE).is_some_and(|value| !value.is_empty()),
            store.is_some(),
        );
        match decision {
            Decision::Scheduled => {}
            Decision::Unscheduled(Unscheduled::OutsideStore) => {
                record_schedule(false, Some("outside-store"));
                return None;
            }
            // A development build, a test build without a feed and a release build before the
            // switch leave no trace, so a dark build writes nothing about automatic updates.
            Decision::Unscheduled(_) => return None,
        }
        let store = store?;
        // A store version folder's name is its version; a Server outside the store runs this
        // build's.
        let in_store =
            own_directory.is_some_and(orchbee_local_runtime::is_release_version_directory);
        let own_version = if in_store {
            own_directory
                .and_then(Path::file_name)
                .and_then(|name| name.to_str())?
                .to_owned()
        } else {
            orchbee_local_runtime::PRODUCT_VERSION.to_owned()
        };
        let owner = Arc::clone(&job);
        let helper = Arc::new(AtomicBool::new(false));
        let running = Arc::clone(&helper);
        let followed = own_version.clone();
        let root = store.clone();
        let spawned = thread::Builder::new()
            .name("orchbee-automatic-update".into())
            .spawn(move || {
                // However the thread ends, a panic included, no Client waits on a run that will
                // never start.
                let _ended = Ended(&owner);
                serve(
                    &Schedule(&owner),
                    || terminals.automatic_updates_enabled(),
                    |reach| {
                        // A helper that panics leaves the flag set, so the Session never moves
                        // under a helper whose end nothing observed.
                        running.store(true, Ordering::Release);
                        owner.begin(reach);
                        let outcome = helper::run(&owner, &root, reach);
                        if let Some(version) = superseding(&root, &followed) {
                            terminals.follow_version(&version, Instant::now() + FOLLOW_ANSWER);
                        }
                        owner.finish(
                            outcome.finish(Phase::reached(owner.stage().as_ref())),
                            outcome.available(),
                        );
                        running.store(false, Ordering::Release);
                        outcome
                    },
                    Outcome::record,
                );
            });
        match spawned {
            Ok(thread) => {
                record_schedule(true, None);
                Some(Self {
                    job,
                    thread: Some(thread),
                    helper,
                    own_version,
                    in_store,
                    store,
                })
            }
            Err(_) => {
                record_schedule(false, Some("thread-unavailable"));
                None
            }
        }
    }

    /// Stops the schedule: no run starts after this, and a running helper is ended at the
    /// schedule's next check, within its settlement budget. The helper holds nothing a Session
    /// stop needs, so the stop never fails because of it. On Windows it returns at once, as a
    /// helper still settling when this process ends is ended by the Job closing with it. POSIX has
    /// no such Job, so there it waits up to [`HELPER_SETTLEMENT`] for the helper's group to settle
    /// before the Server goes on.
    pub(crate) fn stop(mut self) {
        self.job.end();
        #[cfg(unix)]
        if let Some(thread) = &self.thread {
            let settled_by = Instant::now() + HELPER_SETTLEMENT;
            while !thread.is_finished() && Instant::now() < settled_by {
                thread::sleep(Duration::from_millis(10));
            }
        }
        if let Some(thread) = self.thread.take_if(|thread| thread.is_finished()) {
            // A panic already reached the log through the panic hook; nothing is left to settle.
            let _ = thread.join();
        }
    }

    /// Whether the helper runs now. It holds the active version folder and may start its Client.
    pub(crate) fn helper_running(&self) -> bool {
        self.helper.load(Ordering::Acquire)
    }

    /// The store's active version, found as a run and the next Client start find it, when it is
    /// newer than the version this Server runs. A store whose active version cannot be read
    /// answers `None`.
    pub(crate) fn superseding(&self) -> Option<String> {
        superseding(&self.store, &self.own_version)
    }

    /// The version this Server runs, and whether it runs from a store version folder.
    pub(crate) fn own_version(&self) -> (&str, bool) {
        (&self.own_version, self.in_store)
    }

    /// The root of the store this Server belongs to.
    pub(crate) fn store(&self) -> &Path {
        &self.store
    }
}

/// The root of the store a Server started from `executable`, or a program beside it, belongs to:
/// the store whose version folder holds it, whatever store the environment names, as the fallback
/// recorder and the automatic helper find theirs; outside every store, the one the environment
/// names.
pub(crate) fn own_store(executable: &Path) -> Option<PathBuf> {
    orchbee_local_runtime::release_store_of(executable)
        .or_else(|| orchbee_local_runtime::release_store_root(|name| std::env::var_os(name)).ok())
}

/// The active version of the store at `root` when it is newer than `own`, the version a Server
/// runs; `None` when the store's active version cannot be read.
fn superseding(root: &Path, own: &str) -> Option<String> {
    orchbee_local_runtime::active_release(root)
        .ok()
        .flatten()
        .map(|active| active.version)
        .filter(|version| crate::idle_move::older(own, version))
}

impl Drop for AutomaticUpdates {
    fn drop(&mut self) {
        self.job.end();
    }
}

/// Ends the job when the schedule's thread ends.
struct Ended<'a>(&'a UpdateJob);

impl Drop for Ended<'_> {
    fn drop(&mut self) {
        self.0.end();
    }
}

/// Whether a Server schedules automatic updates.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Decision {
    Scheduled,
    Unscheduled(Unscheduled),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Unscheduled {
    /// A development build never schedules.
    Development,
    /// A test build schedules only while [`FEED_VARIABLE`] names a feed.
    NoFeed,
    /// A release build schedules only once the automatic-update switch is on.
    SwitchedOff,
    /// The Server runs from no store version folder and the environment names no store, so there
    /// is no store it belongs to.
    OutsideStore,
}

/// The schedule rule over the build's environment, the automatic-update switch, whether a feed is
/// named, and whether this Server belongs to a store.
fn rule(kind: EnvironmentKind, live: bool, feed: bool, store: bool) -> Decision {
    let refusal = match kind {
        EnvironmentKind::Development => Some(Unscheduled::Development),
        EnvironmentKind::Test if !feed => Some(Unscheduled::NoFeed),
        _ if !live => Some(Unscheduled::SwitchedOff),
        _ if !store => Some(Unscheduled::OutsideStore),
        _ => None,
    };
    refusal.map_or(Decision::Scheduled, Decision::Unscheduled)
}

fn record_schedule(scheduled: bool, reason: Option<&'static str>) {
    let mut fields = vec![("scheduled", LogValue::Flag(scheduled))];
    if let Some(reason) = reason {
        fields.push(("reason", LogValue::Token(reason)));
    }
    log_event(LogLevel::Info, "automatic-update-schedule", &fields);
}

/// Time as the schedule sees it, its owner's stop, and Clients' requests.
trait Pace {
    fn now(&self) -> Instant;
    /// Waits until `due` or a Client's request and answers which came first, or `None` once the
    /// owner has stopped.
    fn wait_until(&self, due: Instant) -> Option<Wake>;
}

/// Runs the schedule until `pace` reports the stop: the first moment [`FIRST_RUN`] after it starts,
/// then one every [`PERIOD`] on the same grid. Each moment reads `enabled`, and its run only checks
/// while that is off; a Client's request runs at once and leaves the grid as it was, and one for an
/// install installs whatever `enabled` says. A run happens on this thread and returns before the
/// next wait, so runs never overlap, and a moment that passes during a run is skipped rather than
/// caught up.
fn serve(
    pace: &impl Pace,
    enabled: impl Fn() -> bool,
    mut run: impl FnMut(Reach) -> Outcome,
    mut record: impl FnMut(&Outcome),
) {
    let mut due = pace.now() + FIRST_RUN;
    while let Some(wake) = pace.wait_until(due) {
        let reach = if wake == Wake::Requested(Request::Install) || enabled() {
            Reach::Install
        } else {
            Reach::Check
        };
        record(&run(reach));
        let now = pace.now();
        if now >= due {
            due = next_moment(due, now);
        }
    }
}

/// The first moment on the grid of `due` that lies after `now`.
fn next_moment(due: Instant, now: Instant) -> Instant {
    let mut next = due + PERIOD;
    while next <= now {
        next += PERIOD;
    }
    next
}

/// The schedule's clock over the shared job, whose end is the schedule's stop.
struct Schedule<'a>(&'a UpdateJob);

impl Pace for Schedule<'_> {
    fn now(&self) -> Instant {
        Instant::now()
    }

    fn wait_until(&self, due: Instant) -> Option<Wake> {
        self.0.wait_until(due)
    }
}

#[cfg(test)]
mod tests;
