//! The hub's state under its lock: the lifetime, each Session's catalog with each carried Machine,
//! the carriers, the registry of attached connections, each Session's follow and the releases the
//! hub installs, the open askpass helpers, the relay table, and the counts admission and closing
//! wait on. Every connection belongs to one local Session, whose catalog alone it sees and reaches.
//! Each connection's and each link's protocol state machine lives under its own lock. Lock order:
//! the hub state's lock before a connection's or a link's; a thread holding one of those takes no
//! other, and none is held across I/O.

use super::{
    capacities::Capacities,
    carrier::Handle,
    catalog::{Catalogs, Conditions, Machines, Outcome},
    draft_ledger::DraftLedger,
    lifetime::{Lifetime, Moment},
    machine::{Context, Effect, Machine, Program, Route},
    relay::Relays,
    sources::{Downloads, Finder, Releases},
};
use crate::cli::machines::askpass::{RECALL_BYTES, recall};
use orchbee_connection_handshake::{
    CATALOG_PARTS, CapabilitySet, FOLLOW, INSTALL, NODE, ProductVersion, SESSIONS,
};
use orchbee_local_runtime::{DataRoot, SessionName, compare_product_versions};
use orchbee_machine_hub_client::LocalStream;
use orchbee_machine_protocol::{
    Connection, Gates, MachineId,
    hub::{self, ConnectOutcome, Event, FollowOutcome, InstallFailure, Reply},
};
use orchbee_workbench_client::application::machine_credentials::{
    Failure, Item, SecretKind, Store,
};
use std::{
    collections::{BTreeMap, BTreeSet},
    net::Shutdown,
    sync::{Arc, Weak},
    thread,
    time::Duration,
};

/// The hub state under its lock, and the signal that wakes the supervisor and closing.
pub(super) type Shared = super::super::shared_carrier::Shared<Hub>;
/// One connection's state under its own lock, and the signal that wakes its writer and its reader
/// paused at the backlog.
pub(super) type Line = super::super::shared_carrier::Shared<Wire>;

/// Attached connections.
pub(super) const PEERS: usize = 256;
/// The first release whose clients show the `command` logins the hub offers. The 0.1.0-beta.1
/// TUI attached with `asks` without showing them.
const SHOWS_OFFERS_FROM: &str = "0.1.0-beta.2";

/// Whether a client whose offer names `version` shows offered logins, so that its `asks` counts;
/// a version that does not read as one does not.
pub(super) fn shows_offers(version: &str) -> bool {
    orchbee_local_runtime::compare_product_versions(version, SHOWS_OFFERS_FROM).is_ge()
}
/// Control requests served at once.
pub(super) const CONTROLS: usize = 4;
/// Candidates read at once.
pub(super) const CANDIDATES: usize = 64;

pub(super) struct Hub {
    /// The data root the hub serves, resolved once from its view of the environment.
    pub(super) root: DataRoot,
    pub(super) lifetime: Lifetime,
    /// Each Session's catalog the hub has read.
    pub(super) machines: Catalogs,
    pub(super) drafts: DraftLedger,
    pub(super) peers: BTreeMap<u64, Peer>,
    next_peer: u64,
    /// Every carrier from its start until its owner reports its end.
    pub(super) carriers: BTreeMap<u64, Handle>,
    /// Carriers whose owners the supervisor starts next, outside the lock.
    pub(super) starting: Vec<(u64, Route)>,
    /// What the hub installs on a remote.
    releasing: Releasing,
    /// Each Session's follow: the connection whose newest `follow` named a version, and the
    /// releases of that version. The hub follows the newest of them.
    follows: BTreeMap<SessionName, (u64, Arc<Releases>)>,
    /// The open askpass helper of each carrier that has one, under its registration number.
    askers: BTreeMap<u64, (u64, LocalStream)>,
    /// The recall each carrier's helper is sent next, by the thread that admitted its question.
    recalls: BTreeMap<u64, [u8; RECALL_BYTES]>,
    next_asker: u64,
    /// Helper connections being served.
    pub(super) helpers: usize,
    /// How long a question stays open unanswered.
    question: Duration,
    /// Every channel relayed to a link.
    pub(super) relays: Relays,
    /// What answers `capacity`, and the requests waiting for a link.
    pub(super) capacities: Capacities,
    pub(super) controls: usize,
    pub(super) candidates: usize,
    /// Catalog reads in flight, which closing waits for.
    pub(super) reloads: usize,
    /// The order catalog reads started in, so an older read of a Session never replaces a newer
    /// one.
    reload_started: u64,
    /// The lock and signal this state lives under, for a deletion that reports its failure later.
    this: Weak<Shared>,
}

/// What the hub installs on a remote: the releases of its own version, found when it starts,
/// where it finds those of a version it comes to follow, and where it downloads the release for a
/// remote's system it holds none for.
pub(super) struct Releasing {
    pub(super) own: Arc<Releases>,
    pub(super) finder: Arc<Finder>,
    pub(super) downloads: Option<Arc<Downloads>>,
}

/// One attached connection as the hub state knows it.
pub(super) struct Peer {
    pub(super) line: Arc<Line>,
    stream: LocalStream,
    /// The local Session the connection belongs to, set by its first `attach`, or `default` by
    /// any other first request; none yet before either.
    session: Option<SessionName>,
    /// The client names its Session in `attach`: its answer listed `sessions`.
    pub(super) names_session: bool,
    pub(super) presence: bool,
    /// The connection shows login questions.
    pub(super) asks: bool,
    /// The client's version shows offered logins, so an `attach` with `asks` makes it ask.
    pub(super) shows_offers: bool,
    /// The client reads a catalog in parts: its answer listed `catalog-parts`.
    pub(super) catalog_parts: bool,
    /// The client may open `node` channels: its answer listed `node`.
    pub(super) node: bool,
    /// The product version of the last `node` channel the connection opened: a Server carries
    /// its Session's remote nodes through the hub for as long as it stays attached.
    pub(super) node_version: Option<String>,
    /// The client reads installs: its answer listed `install`.
    pub(super) install: bool,
    /// The client reads follows: its answer listed `follow`.
    pub(super) follow: bool,
    pub(super) watch: bool,
    pub(super) writer_done: bool,
    /// The reader and the writer that still run.
    threads: u8,
}

/// One connection's own state.
pub(super) struct Wire {
    pub(super) connection: Connection<hub::Hub>,
    /// False once the connection is over at the hub: the client left, sent `bye`, or a write
    /// failed. A connection that committed a violation stays open until its `bye` is written.
    pub(super) open: bool,
}

impl Wire {
    /// Queues `event`. A catalog goes in parts to a client that reads them, and whole to one that
    /// does not, which never receives a catalog of more than 64 Machines, since it cannot read one.
    /// A client that does not read installs reads a Machine without them, and one that does not
    /// read follows without its follow.
    pub(super) fn queue(&mut self, catalog_parts: bool, install: bool, follow: bool, event: Event) {
        match event {
            Event::Catalog(catalog) if catalog_parts => {
                for part in catalog.parts() {
                    let _queued = self.connection.event(Event::Catalog(part));
                }
            }
            Event::Catalog(catalog) if !catalog.whole_in_one_event() => {}
            Event::Machine(machine) if !install || !follow => {
                let machine = if install {
                    machine
                } else {
                    machine.without_install()
                };
                let machine = if follow {
                    machine
                } else {
                    machine.without_follow()
                };
                let _queued = self.connection.event(Event::Machine(machine));
            }
            event => {
                let _queued = self.connection.event(event);
            }
        }
    }
}

impl Peer {
    /// Whether the connection's Session is fixed: it sent a request.
    pub(super) const fn has_session(&self) -> bool {
        self.session.is_some()
    }

    /// Queues `event` on this connection while it is open and wakes its writer. The caller holds
    /// no connection's lock.
    fn send(&self, event: Event) {
        let mut wire = self.line.lock();
        if wire.open {
            wire.queue(self.catalog_parts, self.install, self.follow, event);
            drop(wire);
            self.line.wake();
        }
    }
}

impl Hub {
    pub(super) fn new(
        root: DataRoot,
        lifetime: Lifetime,
        machines: Machines,
        drafts: DraftLedger,
        question: Duration,
        releasing: Releasing,
        this: Weak<Shared>,
    ) -> Self {
        Self {
            root,
            lifetime,
            machines: Catalogs::new(machines),
            drafts,
            peers: BTreeMap::new(),
            next_peer: 0,
            carriers: BTreeMap::new(),
            starting: Vec::new(),
            releasing,
            follows: BTreeMap::new(),
            askers: BTreeMap::new(),
            recalls: BTreeMap::new(),
            next_asker: 0,
            helpers: 0,
            question,
            relays: Relays::default(),
            capacities: Capacities::default(),
            controls: 0,
            candidates: 0,
            reloads: 0,
            reload_started: 0,
            this,
        }
    }

    /// Registers an admitted connection whose reader and writer are about to run; `shows_offers`
    /// tells whether its client's version shows offered logins, and `capabilities`, the ones its
    /// answer listed, what else it reads and sends.
    pub(super) fn register(
        &mut self,
        stream: LocalStream,
        shows_offers: bool,
        capabilities: &CapabilitySet,
    ) -> (u64, Arc<Line>) {
        self.next_peer += 1;
        let mut connection = Connection::<hub::Hub>::acceptor();
        // The records the answer negotiated decode from the connection's first frame on.
        connection.set_gates(Gates::of(capabilities));
        let line = Arc::new(Line::new(Wire {
            connection,
            open: true,
        }));
        self.peers.insert(
            self.next_peer,
            Peer {
                line: line.clone(),
                stream,
                session: None,
                names_session: capabilities.contains(SESSIONS),
                presence: false,
                asks: false,
                shows_offers,
                catalog_parts: capabilities.contains(CATALOG_PARTS),
                node: capabilities.contains(NODE),
                node_version: None,
                install: capabilities.contains(INSTALL),
                follow: capabilities.contains(FOLLOW),
                watch: false,
                writer_done: false,
                threads: 2,
            },
        );
        (self.next_peer, line)
    }

    /// Ends the connection `id` at the hub: it stops holding the hub and both directions close.
    /// The caller wakes the hub state's signal, since the lifetime may have changed.
    pub(super) fn close(&mut self, id: u64) {
        let Some(peer) = self.peers.get_mut(&id) else {
            return;
        };
        let held = std::mem::take(&mut peer.presence);
        peer.asks = false;
        peer.line.lock().open = false;
        peer.line.wake();
        let _closed = peer.stream.shutdown(Shutdown::Both);
        if held {
            self.lifetime.detach();
        }
        // An episode the connection claimed ends with its attempt; its drafts go with it.
        if let Some(session) = self.peers.get(&id).and_then(|peer| peer.session.clone()) {
            self.machines(&session, |machine, cx| machine.forget(id, cx));
            let conditions = self.conditions(&session);
            let dropped = self.machines.drop_owned(&session, id, &conditions);
            self.publish(&session, dropped);
        }
        // A follow the connection set ends with it.
        if self.follows.values().any(|(peer, _)| *peer == id) {
            let before = self.followed_version();
            self.follows.retain(|_, (peer, _)| *peer != id);
            self.refollow(before.as_ref());
        }
        self.peer_left(id);
    }

    /// The releases of the version the hub follows: the newest its live follows name, unless it is
    /// older than the hub's own, which installs nothing.
    pub(super) fn followed(&self) -> Option<&Arc<Releases>> {
        let newest = self
            .follows
            .values()
            .map(|(_, releases)| releases)
            .max_by(|a, b| compare_product_versions(a.version().as_str(), b.version().as_str()))?;
        let own = self.releasing.own.version();
        compare_product_versions(newest.version().as_str(), own.as_str())
            .is_ge()
            .then_some(newest)
    }

    fn followed_version(&self) -> Option<ProductVersion> {
        self.followed().map(|releases| releases.version().clone())
    }

    /// The releases of `version` the hub holds already: its own, or those of a live follow.
    pub(super) fn held_releases(&self, version: &ProductVersion) -> Option<Arc<Releases>> {
        if self.releasing.own.version() == version {
            return Some(self.releasing.own.clone());
        }
        self.follows
            .values()
            .map(|(_, releases)| releases)
            .find(|releases| releases.version() == version)
            .cloned()
    }

    /// Where the hub finds the releases of a version it holds none of.
    pub(super) fn finder(&self) -> Arc<Finder> {
        self.releasing.finder.clone()
    }

    /// The connection `id` states that its Session follows the version of `releases`, or none:
    /// that replaces the Session's follow, and every Machine learns of a change to the version the
    /// hub follows, so the events it causes are queued before the answer. Answers as
    /// `follow-result` does: `unavailable` while a managed Machine of the Session, of a known
    /// system, can reach no release of the version the hub follows.
    pub(super) fn follow(&mut self, id: u64, releases: Option<Arc<Releases>>) -> FollowOutcome {
        let session = self.session_of(id, None);
        let before = self.followed_version();
        match releases {
            Some(releases) => {
                self.follows.insert(session.clone(), (id, releases));
            }
            None => {
                self.follows.remove(&session);
            }
        }
        self.refollow(before.as_ref());
        if self.lifetime.is_closing() {
            return FollowOutcome::Stopping;
        }
        let unavailable = self.followed().is_some_and(|followed| {
            self.machines
                .of(&session)
                .is_some_and(|machines| machines.lack_release(followed.offers()))
        });
        if unavailable {
            FollowOutcome::Unavailable
        } else {
            FollowOutcome::Following
        }
    }

    /// The version the hub follows was `before`: when it changed, every Machine of every Session
    /// learns it, and one that should run it is installed where it can be.
    fn refollow(&mut self, before: Option<&ProductVersion>) {
        if self.followed_version().as_ref() != before {
            self.every_machine(|machine, cx| machine.follow(cx));
        }
    }

    /// The Session of the connection `id`, fixing it as `named` when it has none yet: the Session
    /// its first `attach` names, and `default` for any other first request. A later `attach` does
    /// not change it.
    pub(super) fn session_of(&mut self, id: u64, named: Option<SessionName>) -> SessionName {
        let Some(peer) = self.peers.get_mut(&id) else {
            return SessionName::default_session();
        };
        peer.session
            .get_or_insert_with(|| named.unwrap_or_else(SessionName::default_session))
            .clone()
    }

    /// One thread of the connection `id` ended; the last one forgets it.
    pub(super) fn release(&mut self, id: u64) {
        if let Some(peer) = self.peers.get_mut(&id) {
            peer.threads = peer.threads.saturating_sub(1);
            if peer.threads == 0 {
                self.close(id);
                self.peers.remove(&id);
            }
        }
    }

    /// Queues `event` to every open connection attached with `watch`, waking only those writers.
    /// The caller holds no connection's lock.
    pub(super) fn broadcast(&self, event: &Event) {
        for peer in self.peers.values().filter(|peer| peer.watch) {
            peer.send(event.clone());
        }
    }

    /// As [`Self::broadcast`], to the watchers of `session` alone.
    fn broadcast_to(&self, session: &SessionName, event: &Event) {
        for peer in self
            .peers
            .values()
            .filter(|peer| peer.watch && peer.session.as_ref() == Some(session))
        {
            peer.send(event.clone());
        }
    }

    /// Queues the lifetime state to every watcher.
    pub(super) fn announce(&self) {
        self.broadcast(&Event::Hub(self.lifetime.state()));
    }

    /// Starts a catalog read outside the lock: its place in the start order, and whether the
    /// draft ledger holds orphans, which only every Session's catalog together can settle.
    pub(super) fn begin_reload(&mut self) -> (u64, bool) {
        self.reloads += 1;
        self.reload_started += 1;
        (self.reload_started, self.drafts.has_orphans())
    }

    /// Ends a catalog read of `session`, applying `read` unless a newer read of it was applied
    /// already, and returns any orphan draft IDs to sweep off lock. `saved` holds every Machine
    /// that some Session's catalog saves, read with it when the ledger held orphans.
    pub(super) fn finish_reload(
        &mut self,
        session: &SessionName,
        read: Machines,
        saved: Option<BTreeSet<MachineId>>,
    ) -> Vec<MachineId> {
        self.reloads = self.reloads.saturating_sub(1);
        let conditions = self.conditions(session);
        let Some(outcome) = self.machines.replace(session, read, &conditions) else {
            return Vec::new();
        };
        self.publish(session, outcome);
        self.drafts.sync_live(self.machines.draft_ids().iter());
        saved.map_or_else(Vec::new, |saved| {
            self.drafts.reconcile_catalog(|id| saved.contains(id))
        })
    }

    /// Registers a new draft Machine of `session` in both memory and the durable draft ledger
    /// queue before any login answer can be stored under its ID. Callers flush the ledger off lock
    /// before starting its carrier.
    pub(super) fn add_draft(&mut self, session: &SessionName, machine: Machine) {
        self.drafts.record_draft(machine.id());
        self.machines.add_draft(session, machine);
    }

    /// Ends a catalog read that failed.
    pub(super) fn abandon_reload(&mut self) {
        self.reloads = self.reloads.saturating_sub(1);
    }

    /// What a transition of a Machine of `session` knows now: only that Session's connections
    /// hold its Machines' attempts and are asked their questions.
    pub(super) fn conditions(&self, session: &SessionName) -> Conditions {
        let ours = |peer: &&Peer| peer.session.as_ref() == Some(session);
        Conditions {
            now: Moment::now(),
            presence: self.peers.values().filter(ours).any(|peer| peer.presence),
            closing: self.lifetime.is_closing(),
            askers: {
                let mut askers: Vec<u64> = self
                    .peers
                    .iter()
                    .filter(|(_, peer)| peer.asks && ours(peer))
                    .map(|(id, _)| *id)
                    .collect();
                askers.sort_unstable();
                askers
            },
            question: self.question,
            offers: self.releasing.own.offers().clone(),
            follow: self.followed().map(|releases| releases.offers().clone()),
        }
    }

    /// Registers the open askpass helper of `carrier`; its registration number, or `None` while the
    /// carrier has one.
    pub(super) fn admit_asker(&mut self, carrier: u64, stream: LocalStream) -> Option<u64> {
        if self.askers.contains_key(&carrier) {
            return None;
        }
        self.next_asker += 1;
        self.askers.insert(carrier, (self.next_asker, stream));
        Some(self.next_asker)
    }

    /// Whether a sign-in question `ssh` asked waits for its answer: an askpass helper is open.
    pub(super) fn asking(&self) -> bool {
        !self.askers.is_empty()
    }

    /// Each local Session a connection still attached carries remote nodes for, with the oldest
    /// version they run, in Session order.
    pub(super) fn node_sessions(&self) -> BTreeMap<String, &str> {
        let mut sessions = BTreeMap::new();
        for peer in self.peers.values() {
            let (Some(session), Some(version)) = (&peer.session, &peer.node_version) else {
                continue;
            };
            sessions
                .entry(session.as_str().to_owned())
                .and_modify(|oldest: &mut &str| {
                    if compare_product_versions(version, oldest).is_lt() {
                        *oldest = version;
                    }
                })
                .or_insert(version.as_str());
        }
        sessions
    }

    /// Whether the helper `serial` of `carrier` is still open.
    pub(super) fn holds_asker(&self, carrier: u64, serial: u64) -> bool {
        self.askers
            .get(&carrier)
            .is_some_and(|(registered, _)| *registered == serial)
    }

    /// The recall a transition asked for the helper of `carrier`, once.
    pub(super) fn take_recall(&mut self, carrier: u64) -> Option<[u8; RECALL_BYTES]> {
        self.recalls.remove(&carrier)
    }

    /// Forgets the helper `serial` of `carrier`; false when the hub already closed it.
    pub(super) fn release_asker(&mut self, carrier: u64, serial: u64) -> bool {
        match self.askers.get(&carrier) {
            Some((registered, _)) if *registered == serial => {
                self.askers.remove(&carrier);
                true
            }
            _ => false,
        }
    }

    /// Applies `transition` to the Machine `id` of `session`, sends what changed to that Session's
    /// watchers and applies the effects. The caller wakes the hub state's signal, since a carrier
    /// may wait to start.
    pub(super) fn machine(
        &mut self,
        session: &SessionName,
        id: &MachineId,
        transition: impl FnOnce(&mut Machine, &mut Context<'_>) -> Vec<Effect>,
    ) {
        let conditions = self.conditions(session);
        let outcome = self.machines.update(session, id, &conditions, transition);
        self.publish(session, outcome);
    }

    /// Drops the draft `id` of `session` after `transition`, sends what changed and applies the
    /// effects.
    pub(super) fn drop_draft(
        &mut self,
        session: &SessionName,
        id: &MachineId,
        transition: impl FnOnce(&mut Machine, &mut Context<'_>) -> Vec<Effect>,
    ) {
        let conditions = self.conditions(session);
        let outcome = self
            .machines
            .drop_draft(session, id, &conditions, transition);
        self.publish(session, outcome);
    }

    /// As [`Self::machine`], for the Machine the carrier `carrier` belongs to.
    pub(super) fn machine_of(
        &mut self,
        carrier: u64,
        transition: impl FnOnce(&mut Machine, &mut Context<'_>) -> Vec<Effect>,
    ) {
        if let Some((session, machine)) = self
            .carriers
            .get(&carrier)
            .map(|handle| (handle.session.clone(), handle.machine.clone()))
        {
            self.machine(&session, &machine, transition);
        }
    }

    /// As [`Self::machine`], for every Machine of `session`.
    pub(super) fn machines(
        &mut self,
        session: &SessionName,
        transition: impl FnMut(&mut Machine, &mut Context<'_>) -> Vec<Effect>,
    ) {
        let conditions = self.conditions(session);
        let outcome = self.machines.each(session, &conditions, transition);
        self.publish(session, outcome);
    }

    /// As [`Self::machine`], for every Machine of every Session.
    pub(super) fn every_machine(
        &mut self,
        mut transition: impl FnMut(&mut Machine, &mut Context<'_>) -> Vec<Effect>,
    ) {
        for session in self.machines.sessions() {
            self.machines(&session, &mut transition);
        }
    }

    /// Sends a transition of `session`'s Machines to that Session's watchers and applies its
    /// effects.
    pub(super) fn publish(&mut self, session: &SessionName, outcome: Outcome) {
        for event in &outcome.events {
            self.broadcast_to(session, event);
        }
        // A draft's events reach its owner alone, and only while it watches.
        for (owner, event) in outcome.owned {
            if let Some(peer) = self.peers.get(&owner).filter(|peer| peer.watch) {
                peer.send(event);
            }
        }
        for effect in outcome.effects {
            self.apply(effect);
        }
    }

    fn apply(&mut self, effect: Effect) {
        match effect {
            Effect::Start {
                carrier,
                route,
                program,
            } => {
                if let Some((session, machine)) = self.machines.owner(carrier) {
                    // A copy sends the releases of the version it installs that the hub holds.
                    let releases = match &program {
                        Program::Copy { version, .. } => self.held_releases(version),
                        Program::Launch => None,
                    };
                    self.carriers
                        .insert(carrier, Handle::new(session, machine, program, releases));
                    self.starting.push((carrier, route));
                }
            }
            Effect::Stage {
                carrier,
                version,
                remote,
            } => {
                let downloads = self.releasing.downloads.clone();
                let staging = self
                    .this
                    .upgrade()
                    .zip(self.held_releases(&version))
                    .is_some_and(|(shared, releases)| {
                        self.carriers.get_mut(&carrier).is_some_and(|handle| {
                            handle.stage(&shared, carrier, releases, downloads, remote)
                        })
                    });
                if !staging {
                    self.machine_of(carrier, |machine, cx| {
                        machine.install_failed(carrier, InstallFailure::Failed, cx)
                    });
                }
            }
            Effect::Unstage { carrier } => {
                if let Some(handle) = self.carriers.get_mut(&carrier) {
                    handle.unstage();
                }
            }
            Effect::Install { carrier } => {
                let sending = self.this.upgrade().is_some_and(|shared| {
                    self.carriers
                        .get(&carrier)
                        .is_some_and(|handle| handle.install(&shared, carrier))
                });
                if !sending {
                    self.machine_of(carrier, |machine, cx| {
                        machine.install_failed(carrier, InstallFailure::Failed, cx)
                    });
                }
            }
            Effect::End { carrier } => {
                self.carrier_ended(carrier);
                let queued = self.starting.iter().any(|(queued, _)| *queued == carrier);
                if queued {
                    // Its owner never started, so nothing else would forget it.
                    self.starting.retain(|(queued, _)| *queued != carrier);
                    self.carriers.remove(&carrier);
                } else if let Some(handle) = self.carriers.get_mut(&carrier) {
                    handle.end();
                }
            }
            Effect::Finish { carrier } => {
                if let Some(handle) = self.carriers.get(&carrier) {
                    handle.finish();
                }
            }
            Effect::StartInstalled { carrier } => {
                if let Some(handle) = self.carriers.get_mut(&carrier) {
                    handle.start_installed();
                }
            }
            Effect::Ping { carrier } => {
                if let Some(handle) = self.carriers.get(&carrier) {
                    handle.ping();
                }
            }
            Effect::Notify { peer, event } => {
                if let Some(peer) = self.peers.get(&peer) {
                    let mut wire = peer.line.lock();
                    if wire.open {
                        let _queued = wire.connection.event(event);
                        drop(wire);
                        peer.line.wake();
                    }
                }
            }
            Effect::Close { carrier } => {
                self.recalls.remove(&carrier);
                if let Some((_, stream)) = self.askers.remove(&carrier) {
                    let _closed = stream.shutdown(Shutdown::Both);
                }
            }
            Effect::Recall {
                carrier,
                machine,
                kind,
            } => {
                if self.askers.contains_key(&carrier) {
                    self.recalls.insert(carrier, recall(&machine, kind));
                }
            }
            Effect::Forget { machine, kind } => {
                self.drafts.begin_forget(&machine);
                self.forget(machine, kind);
            }
            Effect::Reply { waiters, result } => {
                // A `connect` that ends `online` starts the expiry countdown again.
                if matches!(result.outcome, ConnectOutcome::Online { .. })
                    && !waiters.is_empty()
                    && self.lifetime.connected(Moment::now())
                {
                    self.announce();
                }
                for waiter in waiters {
                    if let Some(peer) = self.peers.get(&waiter.peer) {
                        let result = if peer.install {
                            result.clone()
                        } else {
                            result.clone().without_install()
                        };
                        let mut wire = peer.line.lock();
                        if wire.open {
                            let _replied = wire
                                .connection
                                .reply(waiter.request, Reply::Connect(result));
                            drop(wire);
                            peer.line.wake();
                        }
                    }
                }
            }
        }
    }
}

impl Hub {
    /// Deletes the Machine's remembered answer of `kind` off the hub's lock. Deleting reads
    /// nothing: the hub never holds the answer. A deletion that fails, or cannot start, leaves the
    /// item, so the Machine is told and recalls that kind no more until a person logs in.
    fn forget(&mut self, machine: MachineId, kind: SecretKind) {
        let this = self.this.clone();
        let failed = machine.clone();
        let persister = self.drafts.persister();
        let started = thread::Builder::new()
            .name("orchbee-hub-forget".into())
            .spawn(move || {
                let deleted = Store::select().delete(&Item::new(machine.clone(), kind));
                let completed = matches!(deleted, Ok(_) | Err(Failure::Unavailable));
                if let Some(shared) = this.upgrade() {
                    let mut hub = shared.lock();
                    hub.drafts.finish_forget(&machine, completed);
                    if deleted.is_err() {
                        hub.undeleted(&machine, kind);
                    }
                    drop(hub);
                    persister.flush();
                    shared.wake();
                }
            });
        if started.is_err() {
            self.drafts.finish_forget(&failed, false);
            self.undeleted(&failed, kind);
        }
    }

    /// Tells the Machine `id` of every Session that holds it that its answer of `kind` stayed.
    fn undeleted(&mut self, id: &MachineId, kind: SecretKind) {
        for session in self.machines.sessions() {
            self.machine(&session, id, |machine, _| machine.undeleted(kind));
        }
    }
}
