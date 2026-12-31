//! The Worker's care of the Session's Keeper and of its Hosts' dispatch
//! (`proposals/platform/host-handover.md`, the hang check and the Keeper's life from H2). It runs
//! between Server requests: it starts the Session's Keeper when none runs and a Host holds
//! terminals there, has each Host the Worker holds attach that Keeper, and starts another once the
//! Keeper's process ended. It updates an adopted Keeper that runs another installation's program,
//! on Windows by a new Keeper and the retirement of the old one and on macOS and Linux in place
//! (`update`), discards what the Keeper holds of programs that ended with no Host to release them
//! (`stale`), and ends a Host whose dispatch has stopped turning once the Keeper holds every
//! terminal it runs, so recovery follows as for a crash (`hang`). A hang check never ends a Host
//! that runs a terminal the Keeper does not hold, and no step here ends the Worker.
//!
//! A slow Keeper is waited for: a Host fails its link to the Keeper for good at the first answer it
//! misses, so once the Keeper answers this Worker again, each such Host attaches it anew. Until then
//! no terminal of that Host moves. One that hangs is replaced, but never while it alone holds a
//! program that runs (`hung`).
//!
//! Whatever fails here is tried again, after waits that grow, for as long as the Worker runs.
//!
//! A Server request that arrives while the care runs waits for it, so the care answers when it
//! began, and that request's bound runs from then. A request that meets a hung Host first keeps the
//! care from running until its exchange passes its bound and ends the Worker; the next Worker's
//! adoption then waits for that Host once more and ends one that stays silent.

use std::{
    error::Error,
    io,
    path::Path,
    time::{Duration, Instant},
};

use orchbee_capability_node_protocol::HostTerminalIdentity;
use orchbee_local_ipc::LocalStream;

use super::{
    backoff::{Backoff, Waits},
    shutdown::ManagedHost,
};
use crate::{
    diagnostic_events,
    host_connection::HostBrokerConnection,
    session_keeper::{RetiringKeeper, Serving, SessionKeeper},
};

mod hang;
mod hung;
mod stale;
mod update;

pub(super) use hang::{Kept, end_held, holds_every_program};
pub(super) use stale::runs_nothing;

/// How often the Worker cares for the Keeper and reads each Host's `dispatch-progress`.
const PERIOD: Duration = Duration::from_secs(2);
/// How long ending a hung Host or an ended Keeper waits for it to exit.
pub(super) const END_BOUND: Duration = Duration::from_secs(2);
/// How long after one Keeper start the next may begin, so a Keeper that keeps ending is not
/// started in a loop, and the longest wait after starts that failed.
const START_WAITS: Waits = (Duration::from_secs(30), Duration::from_secs(10 * 60));
/// The waits before a Keeper that left the Worker unanswered is asked again, and before a Host that
/// did not attach the Keeper tries again: such a try may keep the Server's next request waiting for
/// seconds.
const LINK_WAITS: Waits = (Duration::from_secs(2), Duration::from_secs(60));
/// How often the Keeper is looked through for what ended programs left.
const SWEEP_PERIOD: Duration = Duration::from_secs(60);
/// How long after its last turn the care no longer takes a Host's or the Keeper's silence since for
/// a hang: this Worker did not run either, as while the computer slept, so each gets its whole time
/// to answer again.
const LOOK_GAP: Duration = Duration::from_secs(6);

/// The care's schedule and the Keeper starts it made.
pub(super) struct KeeperCare {
    due: Instant,
    /// The Keeper starts that failed in a row, and when the next may begin.
    starts: Backoff,
    /// Whether the Keeper's process ended and another waits to be started.
    replacing: bool,
    /// Since the Keeper left the Worker unanswered: for how long, and when it is asked again.
    silent: Option<hung::Silence>,
    /// When the care last ran.
    ran: Instant,
    /// Whether the Keeper runs another installation's program and is updated.
    update: update::KeeperUpdate,
    /// When the Keeper is next looked through for what ended programs left.
    sweep: Instant,
}

/// Whether a Host holds its running terminals in the Session's current Keeper.
enum Link {
    Attached,
    /// It attached none yet, or its link failed: the failures in a row, and when it tries next.
    Missing(Backoff),
}

/// What the care saw of one Host.
pub(super) struct HostWatch {
    link: Link,
    /// The last `dispatch-progress` the Host answered, when it last changed, and when the care last
    /// read it.
    progress: Option<u64>,
    turned: Instant,
    looked: Instant,
    /// Whether the current stall was recorded; a Host left running is recorded once per stall.
    recorded: bool,
}

/// One Host the care looks after: its connection, its owner, what the care saw of it, and the
/// terminals bound to it, without which no step ends it.
pub(super) struct Cared<'a> {
    pub(super) connection: &'a HostBrokerConnection,
    pub(super) managed: &'a mut ManagedHost,
    pub(super) watch: &'a mut HostWatch,
    pub(super) bound: Option<Vec<HostTerminalIdentity>>,
}

/// The Session's Keeper this Worker answers for, the Keeper it retires, and the Session runtime
/// folder and Terminal Host program a new one starts from.
pub(super) struct Keepers<'a> {
    pub(super) keeper: &'a mut Option<SessionKeeper>,
    pub(super) retiring: &'a mut Option<RetiringKeeper>,
    pub(super) program: Option<(&'a Path, &'a Path)>,
}

impl HostWatch {
    /// A Host that `attached` the Session's current Keeper, or not yet.
    pub(super) const fn new(now: Instant, attached: bool) -> Self {
        Self {
            link: if attached {
                Link::Attached
            } else {
                Link::Missing(Backoff::new(now))
            },
            progress: None,
            turned: now,
            looked: now,
            recorded: false,
        }
    }
}

impl HostWatch {
    /// Whether this Host holds its running terminals in the Session's current Keeper.
    pub(super) const fn attached(&self) -> bool {
        matches!(self.link, Link::Attached)
    }

    /// Notes that this Host's link to the current Keeper failed, so it attaches that Keeper anew.
    pub(super) fn link_failed(&mut self) {
        if self.attached() {
            self.link = Link::Missing(Backoff::after_failure(Instant::now()));
            diagnostic_events::keeper_failed("link", &io::Error::from(io::ErrorKind::TimedOut));
        }
    }

    /// Notes that this Host detaches the current Keeper, which it is to attach again at once.
    pub(super) fn detached(&mut self) {
        self.link = Link::Missing(Backoff::new(Instant::now()));
    }

    /// Whether this Host is to attach the current Keeper at `now`.
    fn due(&self, now: Instant) -> bool {
        matches!(&self.link, Link::Missing(missing) if missing.is_due(now))
    }
}

impl KeeperCare {
    /// A care whose first turn is due at once, so a first Keeper starts right after the answer
    /// that came before it.
    pub(super) fn new(now: Instant) -> Self {
        Self {
            due: now,
            starts: Backoff::new(now),
            replacing: false,
            silent: None,
            ran: now,
            update: update::KeeperUpdate::new(now),
            sweep: now,
        }
    }

    /// What moves wait for while the Session's Keeper `keeper` changes or cannot serve one: its
    /// replacement, its next answer, another Keeper still `retiring`, or an update of it that is due
    /// or not yet judged. `None` while it serves and does not change.
    pub(super) fn keeper_change(
        &self,
        keeper: Option<&SessionKeeper>,
        retiring: bool,
    ) -> Option<&'static str> {
        if self.replacing {
            Some("keeper-replacement")
        } else if self.silent.is_some() {
            Some("keeper-silent")
        } else if retiring {
            Some("keeper-retiring")
        } else if self.update.pending(keeper) {
            Some("keeper-update")
        } else {
            None
        }
    }

    /// When the next care is due.
    pub(super) const fn due(&self) -> Instant {
        self.due
    }

    /// Makes the next care due at once.
    pub(super) fn hasten(&mut self) {
        self.due = Instant::now();
    }

    /// Has each Host attach the Session's Keeper at once, starting it when none runs, as the care
    /// does but outside its schedule: for a macOS or Linux Host the Worker just started for a
    /// request, so the Keeper parents that request's terminal. A due update comes first, since a
    /// Host that attaches before it gets only what the Keeper's older program offers for as long as
    /// that link lasts. The Keeper is waited for only until `by`, so the request keeps the room its
    /// own exchange needs and its terminal starts without the Keeper. A Keeper still starting then,
    /// what else failed or no longer fits, a Keeper that ended or left the Worker unanswered, and a
    /// start not yet allowed stay with the care, which has the Host attach later.
    #[cfg(unix)]
    pub(super) fn attach_now(
        &mut self,
        hosts: &mut [Cared<'_>],
        mut keepers: Keepers<'_>,
        by: Instant,
    ) {
        if self.replacing || self.silent.is_some() || Instant::now() >= by {
            return;
        }
        if keepers.keeper.is_none() {
            self.start(hosts, &mut keepers, Some(by));
        } else {
            if let Some(keeper) = keepers.keeper.as_mut() {
                keeper.answer_by(Some(by));
            }
            self.update.run(hosts, &mut keepers);
            if let Some(keeper) = keepers.keeper.as_mut() {
                attach(hosts, keeper, Some(by));
            }
        }
        if let Some(keeper) = keepers.keeper.as_mut() {
            keeper.answer_by(None);
        }
    }

    /// Cares for the Keeper and probes each Host when the care is due. Returns when the care began
    /// if a Server request became readable while it ran.
    pub(super) fn run(
        &mut self,
        hosts: &mut [Cared<'_>],
        keepers: Keepers<'_>,
        server: &LocalStream,
    ) -> Option<Instant> {
        let began = Instant::now();
        if began < self.due {
            return None;
        }
        if began.duration_since(self.ran) >= LOOK_GAP
            && let Some(silence) = self.silent.as_mut()
        {
            silence.excuse();
        }
        self.care(hosts, keepers);
        self.ran = Instant::now();
        self.due = self.ran + PERIOD;
        super::server_transport::readable_now(server).then_some(began)
    }

    fn care(&mut self, hosts: &mut [Cared<'_>], mut keepers: Keepers<'_>) {
        // Only a report about the current Keeper counts: a Host also reports one that this Worker
        // retires or that ended, after the new one started.
        let current = keepers.keeper.as_ref().map(SessionKeeper::identity);
        for host in hosts.iter_mut() {
            let events = host.connection.take_keeper_events();
            if events.unheld {
                diagnostic_events::keeper_failed(
                    "hold",
                    &io::Error::other("the Host runs a terminal its Keeper does not hold"),
                );
            }
            if current.is_some_and(|current| events.unresponsive(current)) {
                host.watch.link_failed();
            }
        }
        if keepers.keeper.as_mut().is_some_and(SessionKeeper::exited) {
            self.replacing = true;
        }
        if self.replacing || keepers.keeper.is_none() {
            self.start(hosts, &mut keepers, None);
        } else {
            if self.reached(hosts, &mut keepers) {
                if let Some(keeper) = keepers.keeper.as_mut()
                    && Instant::now() >= self.sweep
                {
                    self.sweep = Instant::now() + SWEEP_PERIOD;
                    stale::sweep(hosts, keeper);
                }
                // An update in place keeps every connection, and one that starts a new Keeper waits
                // until every Host attached this one, so a Host that lost its link attaches after it.
                self.update.run(hosts, &mut keepers);
                if let Some(keeper) = keepers.keeper.as_mut() {
                    attach(hosts, keeper, None);
                }
            }
            for host in hosts.iter_mut() {
                hang::probe(host, keepers.keeper);
            }
        }
        retire(hosts, &mut keepers);
    }

    /// Whether the Keeper serves the Worker. It is asked only after it left the Worker or a Host
    /// unanswered, and then again after waits that grow.
    fn reached(&mut self, hosts: &mut [Cared<'_>], keepers: &mut Keepers<'_>) -> bool {
        let now = Instant::now();
        let (Some(keeper), Some((runtime, _))) = (keepers.keeper.as_mut(), keepers.program) else {
            return false;
        };
        if keeper.connected() && !hosts.iter().any(|host| host.watch.due(now)) {
            return true;
        }
        if self
            .silent
            .as_ref()
            .is_some_and(|silent| !silent.is_due(now))
        {
            return false;
        }
        match keeper.answer(runtime) {
            Ok(()) => {
                self.silent = None;
                true
            }
            Err(error) => {
                self.unanswered(hosts, keepers, "answer", error.as_ref());
                false
            }
        }
    }

    /// Notes that a living Keeper left the Worker unanswered at `step`, which is recorded once until
    /// it answers, and replaces it once it hangs. One that never came up was a start that failed.
    fn unanswered(
        &mut self,
        hosts: &mut [Cared<'_>],
        keepers: &mut Keepers<'_>,
        step: &'static str,
        error: &(dyn Error + 'static),
    ) {
        let silence = self.silent.get_or_insert_with(|| {
            diagnostic_events::keeper_failed(step, error);
            hung::Silence::new(Instant::now())
        });
        match silence.unanswered(error, hosts, keepers) {
            hung::Outcome::Stays => return,
            hung::Outcome::Replaced => self.starts = Backoff::new(Instant::now() + START_WAITS.0),
            hung::Outcome::Ended => {
                self.starts.failed(Instant::now(), START_WAITS);
                diagnostic_events::keeper_failed("start", error);
            }
        }
        self.silent = None;
    }

    /// Answers for a Keeper again when none does: a living one the Session record names, which this
    /// Worker could not adopt while it was slow, or else a new one for a Host that holds terminals
    /// there. Every Host then attaches it. A failed start leaves the terminals running unheld. A
    /// request that waits for it does so until `by`.
    fn start(&mut self, hosts: &mut [Cared<'_>], keepers: &mut Keepers<'_>, by: Option<Instant>) {
        let now = Instant::now();
        // Only a Host that can take a kept program back gets a Keeper.
        let Some(first) = hosts
            .iter()
            .position(|host| host.connection.keeper() && host.connection.recovery())
        else {
            return;
        };
        let Some((runtime, executable)) = keepers.program else {
            return;
        };
        if keepers.keeper.is_none() {
            if self
                .silent
                .as_ref()
                .is_some_and(|silent| !silent.is_due(now))
            {
                return;
            }
            match adopt(keepers, runtime) {
                Ok(true) => {
                    self.silent = None;
                    return begin(hosts, keepers, by);
                }
                Ok(false) => self.silent = None,
                Err(error) => return self.unanswered(hosts, keepers, "adopt", error.as_ref()),
            }
        }
        if !self.starts.is_due(now) {
            return;
        }
        let replaced = std::mem::take(&mut self.replacing);
        // A new Keeper takes the slot of the one that ended, and a first one the record's current.
        let slot = match keepers.keeper.take() {
            Some(mut ended) => {
                ended.end(now + END_BOUND);
                Ok(ended.slot())
            }
            None => SessionKeeper::current_slot(runtime),
        };
        let host = &mut hosts[first];
        let started = slot.and_then(|slot| {
            let process = host.managed.host_identity()?;
            SessionKeeper::start_attached(runtime, slot, executable, host.connection, process, by)
        });
        let failures = self.starts.failures();
        match started {
            Ok(started) => {
                if replaced {
                    diagnostic_events::keeper_replaced();
                } else {
                    diagnostic_events::keeper_started();
                }
                self.starts = Backoff::new(now + START_WAITS.0);
                self.silent = None;
                *keepers.keeper = Some(started);
                begin(hosts, keepers, by);
            }
            Err(error) => {
                self.starts.failed(Instant::now(), START_WAITS);
                if failures == 0 {
                    let step = if replaced { "replace" } else { "start" };
                    diagnostic_events::keeper_failed(step, error.as_ref());
                }
            }
        }
    }
}

/// Adopts the living Keeper the Session record names, if it names one; whether it did. A Keeper that
/// lives but does not answer is the error, and stays the Session's.
fn adopt(keepers: &mut Keepers<'_>, runtime: &Path) -> Result<bool, Box<dyn Error>> {
    // A Keeper this Worker retires is not adopted again.
    if keepers.retiring.is_some() {
        return Ok(false);
    }
    let Some(mut adopted) = SessionKeeper::adopt_again(runtime)? else {
        return Ok(false);
    };
    *keepers.retiring = adopted.take_other();
    *keepers.keeper = Some(adopted);
    Ok(true)
}

/// Has every Host attach `new`, a Keeper that is to take over, so it holds what they run too.
///
/// # Errors
///
/// Returns the error of the first Host that did not.
fn attach_all(new: &mut SessionKeeper, hosts: &[Cared<'_>]) -> Result<(), Box<dyn Error>> {
    for host in hosts.iter().filter(|host| host.connection.keeper()) {
        let process = host.managed.host_identity()?;
        new.attach(host.connection, Serving::BetweenRequests, process)?;
    }
    Ok(())
}

/// Has every Host detach the Keeper being retired, then ends it; a failed detach waits for the next
/// care.
fn retire(hosts: &[Cared<'_>], keepers: &mut Keepers<'_>) {
    let Some(retiring) = keepers.retiring.as_mut() else {
        return;
    };
    let Some((runtime, _)) = keepers.program else {
        return;
    };
    let detaching = hosts
        .iter()
        .filter(|host| host.connection.keeper())
        .filter_map(|host| Some((host.connection, host.managed.host_identity().ok()?)));
    if retiring.retire(runtime, detaching) {
        *keepers.retiring = None;
    }
}

/// Has every Host attach the Keeper the Worker answers for from now on, as [`attach`] does.
fn begin(hosts: &mut [Cared<'_>], keepers: &mut Keepers<'_>, by: Option<Instant>) {
    let now = Instant::now();
    for host in hosts.iter_mut() {
        host.watch.link = Link::Missing(Backoff::new(now));
    }
    if let Some(keeper) = keepers.keeper.as_mut() {
        keeper.answer_by(by);
        attach(hosts, keeper, by);
    }
}

/// Has each Host that is due attach the current Keeper: one this Worker started after the Keeper,
/// or one whose link or last attachment failed, which first detaches what is left of it. Inside a
/// request none begins past `by`; it stays due.
fn attach(hosts: &mut [Cared<'_>], keeper: &mut SessionKeeper, by: Option<Instant>) {
    let now = Instant::now();
    for host in hosts.iter_mut().filter(|host| host.connection.keeper()) {
        if by.is_some_and(|by| Instant::now() >= by) {
            return;
        }
        let Link::Missing(missing) = &mut host.watch.link else {
            continue;
        };
        if !missing.is_due(now) {
            continue;
        }
        let failures = missing.failures();
        let attached = host
            .managed
            .host_identity()
            .map_err(Into::into)
            .and_then(|process| {
                if failures == 0 {
                    keeper.attach(host.connection, Serving::BetweenRequests, process)
                } else {
                    keeper.attach_again(host.connection, process)
                }
            });
        match attached {
            Ok(()) => {
                host.watch.link = Link::Attached;
                if failures > 0 {
                    diagnostic_events::keeper_reattached();
                }
            }
            Err(error) => {
                missing.failed(Instant::now(), LINK_WAITS);
                if failures == 0 {
                    diagnostic_events::keeper_failed("attach", error.as_ref());
                }
            }
        }
    }
}
