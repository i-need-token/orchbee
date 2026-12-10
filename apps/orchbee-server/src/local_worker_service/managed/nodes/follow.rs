//! The Session's managed machines follow this computer's version. The Server tells the machine hub,
//! as `follow`, the version they should run: its own after every attach, so a machine that comes
//! back behind is installed, and the store's active version once that passes this Server, however
//! it was installed, so the hub installs it on each managed machine before the Session moves to
//! it. Its own version waits for an attach the Session makes anyway, such as a node start, and
//! only the follow of a newer version attaches the hub itself, so a hub the Server does not need
//! keeps the lifetime its other attachments give it. That follow settles without a hub while the
//! Session saves no machine, since nothing would follow, and a hub it starts runs the store's
//! Client of the followed version, never this Server's own, so no hub of the release the Session
//! leaves stays behind. The hub's `follow` members of `machine` events tell how far each machine
//! is: this owner gathers them into what the `machine-updates` query extension says and into
//! whether the machines still hold a move of the Session, and records `machine-follow` when they
//! settle and when a move waited for them. It reads the catalog only to tell whether the Session
//! saves a machine at all, and never reaches a machine itself; the hub decides which machines
//! follow.

use super::Nodes;
use crate::{
    automatic_updates::log_token,
    idle_move,
    local_terminal_service::{MachineUpdateState, MachineUpdates},
};
use orchbee_connection_handshake::ProductVersion;
use orchbee_local_runtime::{
    DataRoot, LogLevel, LogValue, MACHINES_RECORD_LIMIT, OpenedRecord, SessionName, VersionedFile,
    VersionedRecord, log_event,
};
use orchbee_machine_hub_client::RequestFailure;
use orchbee_machine_protocol::{
    MachineId,
    hub::{FollowPhase, MachineEvent, Request},
};
use std::{
    collections::BTreeMap,
    io,
    sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError, Weak},
    thread,
    time::{Duration, Instant},
};

/// How long one follow request may take, attaching the hub included.
const REQUEST: Duration = Duration::from_secs(30);
/// The wait before a hub that could not be attached is tried again for a version newer than this
/// Server.
const RETRY: Duration = Duration::from_secs(10);
/// How often the sender looks whether its Nodes ended while nothing is due.
const IDLE: Duration = Duration::from_secs(60);

/// The follow and what the hub said of it.
pub(super) struct Follow {
    /// This Server's version.
    own: &'static str,
    state: Mutex<State>,
    /// Wakes the sender when a request is due, and callers waiting for the hub's answer.
    changed: Condvar,
}

struct State {
    /// The version the Session follows: this Server's, until the store's active version passes it.
    version: String,
    /// When the follow of a version newer than this Server began.
    began: Option<Instant>,
    /// The attached hub has not been told `version`: it attached, or the version changed.
    due: bool,
    /// The hub answered the follow of `version`, or the attempt to tell it ended without an answer.
    settled: bool,
    machines: Machines,
}

impl Follow {
    /// A follow of `own`, this Server's version, due at the first attach.
    pub(super) fn new(own: &'static str) -> Self {
        Self {
            own,
            state: Mutex::new(State {
                version: own.to_owned(),
                began: None,
                due: false,
                settled: true,
                machines: Machines::default(),
            }),
            changed: Condvar::new(),
        }
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Starts the thread that tells the hub the version whenever a request is due, for `nodes`,
    /// whose hub it attaches.
    pub(super) fn serve(nodes: &Arc<Nodes>) {
        let follow = Arc::clone(&nodes.follow);
        let nodes = Arc::downgrade(nodes);
        // A thread that cannot start leaves the machines as they are: nothing is followed.
        let _spawned = thread::Builder::new()
            .name("orchbee-machine-follow".to_owned())
            .spawn(move || follow.send(&nodes));
    }

    /// Tells the hub the followed version each time a request is due, until `nodes` ends.
    fn send(&self, nodes: &Weak<Nodes>) {
        loop {
            {
                let mut state = self.lock();
                while !state.due {
                    if nodes.strong_count() == 0 {
                        return;
                    }
                    state = self
                        .changed
                        .wait_timeout(state, IDLE)
                        .unwrap_or_else(PoisonError::into_inner)
                        .0;
                }
            }
            let Some(owner) = nodes.upgrade() else {
                return;
            };
            if owner.ending() {
                return;
            }
            let deadline = Instant::now() + REQUEST;
            let wanted = self.lock().version.clone();
            let newer = wanted != self.own;
            // A Session that saves no machine has nothing to follow, so a newer version settles
            // without a hub, neither started nor attached.
            if newer && !saves_machines(&owner.target.root, &owner.target.session) {
                drop(owner);
                let mut state = self.lock();
                if state.version == wanted {
                    state.due = false;
                    state.settled = true;
                }
                self.changed.notify_all();
                continue;
            }
            let attached = if newer {
                owner.follow_hub(&wanted, deadline, false)
            } else {
                owner.hub(deadline, false)
            };
            let hub = match attached {
                Ok(hub) => hub,
                Err(_) => {
                    drop(owner);
                    let mut state = self.lock();
                    // Only a version newer than this Server needs a hub now; its own waits for the
                    // next attach.
                    let newer = state.version != self.own;
                    state.due = newer;
                    state.settled = true;
                    self.changed.notify_all();
                    if newer {
                        drop(
                            self.changed
                                .wait_timeout(state, RETRY)
                                .unwrap_or_else(PoisonError::into_inner),
                        );
                    }
                    continue;
                }
            };
            // Taken after the attach, which makes a request due again by itself.
            let version = {
                let mut state = self.lock();
                state.due = false;
                state.version.clone()
            };
            if let Ok(followed) = ProductVersion::new(version.as_str()) {
                let request = Request::Follow {
                    version: Some(followed),
                };
                // A hub owner that ended is replaced once for a newer version, as a node start
                // replaces it; this Server's own version waits for the next attach.
                if let Err(RequestFailure::Ended(_)) = hub.request(request.clone(), deadline)
                    && version != self.own
                    && let Ok(hub) = owner.follow_hub(&version, deadline, true)
                {
                    let _answered = hub.request(request, deadline);
                }
            }
            drop(owner);
            // Whatever the answer, a hub that is lost attaches again and is told again; nothing
            // waits for a follow that got no answer.
            let mut state = self.lock();
            if state.version == version {
                state.settled = true;
            }
            self.changed.notify_all();
        }
    }

    /// The hub attached, or attached again after a loss: it is told the version again.
    pub(super) fn attached(&self) {
        self.lock().due = true;
        self.changed.notify_all();
    }

    /// Follows `version`, which the store activated, once it is newer than the version followed
    /// now, and waits until the hub answered the follow of the version followed then, or
    /// `settled_by`.
    pub(super) fn follow(&self, version: &str, settled_by: Instant) {
        let mut state = self.lock();
        if idle_move::older(&state.version, version) {
            state.version = version.to_owned();
            state.began = Some(Instant::now());
            state.due = true;
            state.settled = false;
            state.machines = Machines::default();
            self.changed.notify_all();
        }
        while !state.settled {
            let left = settled_by.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return;
            }
            state = self
                .changed
                .wait_timeout(state, left)
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        }
    }

    /// Takes in one Machine's event: its `follow` member when it names the followed version.
    pub(super) fn machine(&self, event: &MachineEvent) {
        let mut state = self.lock();
        let member = event
            .follow
            .as_deref()
            .filter(|follow| follow.version.as_str() == state.version);
        let observed = match member.map(|follow| &follow.phase) {
            None => Observed::Absent,
            Some(FollowPhase::Queued) => Observed::State(MachineUpdateState::Queued),
            Some(FollowPhase::Installing) => Observed::State(MachineUpdateState::Installing),
            Some(FollowPhase::Installed) => Observed::State(MachineUpdateState::Installed),
            Some(FollowPhase::Failed(_)) => Observed::State(MachineUpdateState::Failed),
            Some(FollowPhase::Unreachable) => Observed::State(MachineUpdateState::Unreachable),
            Some(FollowPhase::Unknown) => Observed::Unknown,
        };
        if state.machines.observe(&event.machine, observed) {
            record(&state, None);
        }
    }

    /// Takes in the Session's catalog as the hub told it whole: a machine it no longer lists is no
    /// longer followed. The catalog of revision 0 the hub serves while it cannot read the Session's
    /// list says nothing.
    pub(super) fn catalog(&self, revision: u64, machines: &[MachineId]) {
        if revision > 0 {
            let mut state = self.lock();
            if state.machines.retain(machines) {
                record(&state, None);
            }
        }
    }

    /// How far the managed machines are in installing the followed version, while any has not
    /// installed it.
    pub(super) fn updates(&self) -> Option<MachineUpdates> {
        let state = self.lock();
        state.machines.updates(&state.version)
    }

    /// Whether the managed machines still hold a move of the Session at `now`: the follow of a
    /// version newer than this Server began, and some are queued or installing it, or the hub has
    /// not answered it yet, for at most [`idle_move::MACHINES`].
    pub(super) fn holds(&self, now: Instant) -> bool {
        let state = self.lock();
        state.began.is_some_and(|began| {
            let pending = state
                .machines
                .pending()
                .saturating_add(u32::from(!state.settled));
            idle_move::machines_wait(pending, began, now)
        })
    }

    /// Records that a move of the Session waited `waited` for the managed machines.
    pub(super) fn record_wait(&self, waited: Duration) {
        record(&self.lock(), Some(waited));
    }
}

/// Whether the Session saves a machine, so the follow of a newer version has one to wait for.
fn saves_machines(root: &DataRoot, session: &SessionName) -> bool {
    lists_machine(
        VersionedFile::session(root.clone(), VersionedRecord::Machines, session)
            .read(MACHINES_RECORD_LIMIT, |bytes| {
                machine_count(bytes).is_some()
            }),
    )
}

/// Whether a catalog as the store opened it lists a machine. Only an absent catalog, or one whose
/// `profiles` is empty, lists none; one that cannot be read or used counts as listing one, so its
/// machines still follow.
fn lists_machine(opened: io::Result<OpenedRecord>) -> bool {
    match opened {
        Ok(OpenedRecord::Absent) => false,
        Ok(OpenedRecord::Readable(bytes)) => machine_count(&bytes).is_none_or(|count| count > 0),
        Ok(OpenedRecord::Unusable(_)) | Err(_) => true,
    }
}

/// How many machines the catalog `bytes` lists in `profiles`; `None` for bytes of another shape.
fn machine_count(bytes: &[u8]) -> Option<usize> {
    serde_json::from_slice::<serde_json::Value>(bytes)
        .ok()?
        .get("profiles")?
        .as_array()
        .map(Vec::len)
}

/// Records `machine-follow` for `state`, with the wait of a move that waited for the machines.
fn record(state: &State, waited: Option<Duration>) {
    let tally = state.machines.tally();
    let mut fields = vec![
        ("version", LogValue::Token(log_token(&state.version))),
        ("machines", LogValue::Count(tally.machines)),
        ("installed", LogValue::Count(tally.installed)),
        ("failed", LogValue::Count(tally.failed)),
        ("unreachable", LogValue::Count(tally.unreachable)),
    ];
    if let Some(waited) = waited {
        fields.push((
            "waitedMs",
            LogValue::Count(u64::try_from(waited.as_millis()).unwrap_or(u64::MAX)),
        ));
    }
    log_event(LogLevel::Info, "machine-follow", &fields);
}

/// What one Machine's event says of the followed version.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Observed {
    /// No member names it: the machine runs it, or does not follow.
    Absent,
    /// A member names it in this state.
    State(MachineUpdateState),
    /// A member names it in a phase this build does not know, which changes nothing.
    Unknown,
}

/// The counts `machine-follow` records.
#[derive(Debug, Default, Eq, PartialEq)]
struct Tally {
    machines: u64,
    installed: u64,
    failed: u64,
    unreachable: u64,
}

/// Each managed machine's state in installing the followed version, as the hub's `follow` members
/// told it.
#[derive(Debug, Default)]
struct Machines(BTreeMap<MachineId, MachineUpdateState>);

impl Machines {
    /// Takes in what `machine`'s event says. A machine whose member went away is no longer
    /// listed, except one that installed: the hub drops the member once it runs the version, and
    /// it stays listed as installed while others have not. Whether the last pending machine
    /// settled with it.
    fn observe(&mut self, machine: &MachineId, observed: Observed) -> bool {
        let before = self.pending();
        match observed {
            Observed::State(state) => {
                self.0.insert(machine.clone(), state);
            }
            Observed::Absent => {
                if self
                    .0
                    .get(machine)
                    .is_some_and(|state| *state != MachineUpdateState::Installed)
                {
                    self.0.remove(machine);
                }
            }
            Observed::Unknown => {}
        }
        before > 0 && self.pending() == 0
    }

    /// Forgets each machine `catalog` does not list; whether the last pending machine settled
    /// with them.
    fn retain(&mut self, catalog: &[MachineId]) -> bool {
        let before = self.pending();
        self.0.retain(|machine, _| catalog.contains(machine));
        before > 0 && self.pending() == 0
    }

    /// How many machines are queued or installing.
    fn pending(&self) -> u32 {
        let pending = self.0.values().filter(|state| state.pending()).count();
        u32::try_from(pending).unwrap_or(u32::MAX)
    }

    /// The `machine-updates` of `version` while any listed machine has not installed it.
    fn updates(&self, version: &str) -> Option<MachineUpdates> {
        self.0
            .values()
            .any(|state| *state != MachineUpdateState::Installed)
            .then(|| MachineUpdates {
                version: version.to_owned(),
                pending: self.pending(),
                machines: self
                    .0
                    .iter()
                    .map(|(machine, state)| (machine.clone(), *state))
                    .collect(),
            })
    }

    fn tally(&self) -> Tally {
        let count = |listed: usize| u64::try_from(listed).unwrap_or(u64::MAX);
        let of = |wanted| count(self.0.values().filter(|state| **state == wanted).count());
        Tally {
            machines: count(self.0.len()),
            installed: of(MachineUpdateState::Installed),
            failed: of(MachineUpdateState::Failed),
            unreachable: of(MachineUpdateState::Unreachable),
        }
    }
}

#[cfg(test)]
mod tests;
