//! The TUI's update: what the release store offers, and how this TUI follows the version the store
//! makes active. A background thread reads the store's pointer. Automatic runs only download and
//! stage a version, which the store records as ready; Update offers that version while it is newer
//! than the active one and this Client's own, and a click installs it through the store's active
//! Client, with no download. Only a person's action, opening Orchbee included, or a fallback makes
//! a version active.
//!
//! Once the store's active version is newer than this Client, or the store moved off this Client's
//! version, as a downgrade or a fallback does, the TUI switches to it by itself. The switch is the
//! TUI's exit: a launcher that announced the relaunch protocol starts the active version; without
//! one a macOS or Linux TUI replaces itself with that version, and a TUI that cannot names the
//! command that opens it. A switch whose version joins the Session leaves at once, and the
//! Session's own Server moves the Session. The TUI whose click installed the version, and a switch
//! whose version cannot join the Session as it runs, first decide on a restart of the Session that
//! keeps every terminal and show its progress; terminals that cannot be kept restart only once the
//! person confirms. See [`restart`].
//!
//! A TUI that joined a Session running an older version moves that Session onto its own version by
//! itself, keeping every terminal, unless the store's active version is newer, which the TUI
//! switches to instead, or the store holds this Client's version back. Update offers the move again
//! when it could not happen, and a reconnect tries it again. Once the Session runs this version or a
//! newer one, the moves of terminals off older Terminal Hosts are watched while such Hosts run any,
//! and the terminals they left there are reported while nothing newer is offered; no Update offers a
//! move for them. About's Check for updates asks the Session Server to run its update job now; see
//! [`check`].

use crate::background_thread::BackgroundThread;
use crate::localization::Locale;
use crate::update_status::{LeftTerminals, SessionWait, UpdateCheck, UpdateSwitch};
pub(crate) use check::{CheckContext, unavailable_without_updater};
use orchbee_connection_handshake::{COMPATIBILITY_WINDOW, Generation, GenerationRange};
use orchbee_local_runtime::{ActiveRelease, EnvironmentKind};
use std::{
    cmp::Ordering,
    collections::VecDeque,
    path::Path,
    sync::{
        Arc, Mutex, PoisonError,
        mpsc::{self, Receiver, RecvTimeoutError, Sender},
    },
    time::{Duration, Instant},
};

/// How often the watcher reads the store's pointer, so a version made active elsewhere, or staged
/// ready, shows within this interval of it.
const STORE_POLL: Duration = Duration::from_secs(10);

/// The status with which a TUI started by an announcing launcher asks that launcher to start the
/// store's active version in the same console.
pub const RELAUNCH_STATUS: u8 = 75;

/// The facts about this build that decide whether it updates at all.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Build {
    /// The automatic-update switch, `automatic_updates_live`.
    pub(crate) live: bool,
    pub(crate) kind: EnvironmentKind,
}

impl Build {
    const fn current() -> Self {
        Self {
            live: orchbee_local_runtime::automatic_updates_live(),
            kind: orchbee_local_runtime::environment_kind(),
        }
    }

    /// Whether any store state could offer or switch to a version: never behind the switch or in a
    /// development build, which has no store.
    const fn offers_updates(self) -> bool {
        self.live && !matches!(self.kind, EnvironmentKind::Development)
    }
}

/// One reading of the release store.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct StoreReading {
    /// The version the pointer names active, and its folder.
    pub(crate) active: Option<ActiveRelease>,
    /// The versions a fallback holds back, which nothing offers, switches to or moves onto.
    pub(crate) held: Vec<String>,
    /// The version an automatic run staged ready to install.
    pub(crate) ready: Option<String>,
    /// Whether the store holds this Client's own version, so a store whose active version moved off
    /// it, even to an older one, takes this Client along.
    pub(crate) holds_own: bool,
}

impl StoreReading {
    fn holds_back(&self, version: &str) -> bool {
        self.held.iter().any(|held| held == version)
    }
}

/// Whether `version` is newer than `than`, by SemVer precedence.
fn newer(version: &str, than: &str) -> bool {
    orchbee_local_runtime::compare_product_versions(version, than) == Ordering::Greater
}

/// How long after a watch of the moves that found terminals still on older Hosts the next one
/// begins: the Worker tries a terminal it left again after minutes.
const WATCH_AGAIN: Duration = Duration::from_secs(60);

/// The last release whose Server never moves its Session onto a version the store makes active
/// while terminals run. Desktop's window update keeps the same release, and a change sets both.
const LAST_SERVER_WITHOUT_OWN_MOVE: &str = "0.1.0-beta.30";

/// Whether a Server of release `version` moves its Session by itself onto the version the store
/// makes active, keeping every terminal, and tries a refused move again: every release after
/// [`LAST_SERVER_WITHOUT_OWN_MOVE`]. That move never replaces a Terminal Host.
pub fn server_moves_itself(version: &str) -> bool {
    newer(version, LAST_SERVER_WITHOUT_OWN_MOVE)
}

/// The version Update offers to install, for `build`, this Client's version `own` and the store
/// as `store` reads: the ready version while it is newer than both the active version and `own`
/// and is not held back.
pub(crate) fn install_offer<'a>(
    build: Build,
    own: &str,
    store: &'a StoreReading,
) -> Option<&'a str> {
    let ready = store.ready.as_deref()?;
    let active = store.active.as_ref()?;
    (build.offers_updates()
        && newer(ready, &active.version)
        && newer(ready, own)
        && !store.holds_back(ready))
    .then_some(ready)
}

/// The store's active version that this Client, of version `own`, switches to by itself: one
/// newer than `own`, or any other once the store moved off `own`, which the store holds or holds
/// back. A held version is never the active one.
pub(crate) fn switch_target<'a>(
    build: Build,
    own: &str,
    store: &'a StoreReading,
) -> Option<&'a ActiveRelease> {
    let active = store.active.as_ref()?;
    let moved_off = active.version != own && (store.holds_own || store.holds_back(own));
    (build.offers_updates() && (newer(&active.version, own) || moved_off)).then_some(active)
}

/// Whether the active version can join the running Session as it runs: the Session runs the first
/// automatic-update release or later, which its answer's `compatibility-window` capability marks,
/// and the active manifest's `client` component lists the `client-server` generation this
/// connection negotiated.
pub(crate) fn joins(
    marker: bool,
    negotiated: Option<Generation>,
    client: Option<GenerationRange>,
) -> bool {
    marker
        && negotiated
            .zip(client)
            .is_some_and(|(negotiated, client)| client.contains(negotiated))
}

/// Reads the `client-server` generations the active version's manifest lists for its `client`
/// component; `None` when the manifest cannot be read or lists none. The application supplies it,
/// since it owns the manifest format.
pub type ClientGenerations = Box<dyn Fn(&ActiveRelease) -> Option<GenerationRange> + Send>;

/// What this TUI's connection says about its Session, which the update follows.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct SessionFacts {
    /// The Session's handshake answer listed the slice 1 marker.
    pub(crate) marker: bool,
    /// The `client-server` generation the connection negotiated.
    pub(crate) negotiated: Option<Generation>,
    /// The local Session's name, which its runtime folder carries.
    pub(crate) session: Option<String>,
    /// The version the Session's Server runs; `None` while no connection reads one.
    pub(crate) version: Option<String>,
}

/// The facts of the Session `origin` reaches, whose runtime folder, for a local Session, is
/// `runtime`.
pub(crate) fn session_facts(
    origin: Option<&crate::local_client::LocalClientOrigin>,
    runtime: Option<&Path>,
) -> SessionFacts {
    SessionFacts {
        marker: origin.is_some_and(|origin| {
            origin
                .session_capabilities()
                .is_some_and(|answer| answer.contains(COMPATIBILITY_WINDOW))
        }),
        negotiated: origin.and_then(crate::local_client::LocalClientOrigin::session_generation),
        session: runtime
            .and_then(Path::file_name)
            .and_then(std::ffi::OsStr::to_str)
            .map(str::to_owned),
        version: origin
            .and_then(crate::local_client::LocalClientOrigin::session_version)
            .map(|version| version.as_str().to_owned()),
    }
}

/// This Client's own update.
#[derive(Default)]
enum Update {
    #[default]
    Idle,
    /// A click installs the ready version.
    Installing(restart::Job),
    /// The switch to `version` decides on the Session first; `joins` is whether that version can
    /// join the Session as it ran when the decision began.
    Deciding {
        version: String,
        joins: bool,
        job: restart::Job,
    },
    /// The switch to `version` asked the person whether every terminal restarts.
    Asking { version: String },
    /// The switch to `version` waits. A click or a reconnect tries again, and so does a Session that
    /// comes to run that version or a store that moves on.
    Waiting { version: String },
}

/// The move of an older Session onto this Client's version: made once by itself, then on a click
/// or a reconnect.
#[derive(Default)]
enum SessionMove {
    /// No move began: the Session is not known to run an older version.
    #[default]
    Untried,
    Running(restart::Job),
    /// The Session runs this Client's version or a newer one, and its moves off older Hosts are
    /// watched.
    Watching(restart::Job),
    /// Older Hosts still ran terminals when that watch ended, so another one begins at this time.
    WatchAgain(Instant),
    /// The Session moved, and its moves are watched once this connection reads its new version.
    Rewatch,
    /// The move could not happen, so Update offers it.
    Waiting(SessionWait),
    /// A click asked the person whether every terminal restarts.
    Asking,
    /// No older Host runs a terminal.
    Done,
}

/// The store watcher and the update state of one TUI.
pub struct Updater {
    build: Build,
    watcher: Option<StoreWatcher>,
    store: StoreReading,
    generations: ClientGenerations,
    leaving: UpdateDeparture,
    check: check::Check,
    /// A store reading arrived since the check last looked.
    store_read: bool,
    update: Update,
    /// A click installed the version the switch goes to, so this TUI drives the Session's restart
    /// and shows its progress before it leaves.
    clicked: bool,
    session_move: SessionMove,
    /// What the update reports to the shell, in order.
    reports: VecDeque<UpdateSwitch>,
    /// The terminals the last watch found left on older Hosts.
    left: LeftTerminals,
    /// Whether the Workbench has not taken them yet.
    left_changed: bool,
}

/// The version this TUI chose to leave for, readable after the TUI that owns the [`Updater`]
/// ended.
#[derive(Clone, Debug, Default)]
pub struct UpdateDeparture(Arc<Mutex<Option<String>>>);

impl UpdateDeparture {
    /// The version, once.
    pub fn take(&self) -> Option<String> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner).take()
    }

    /// Whether a version was chosen and not yet taken.
    pub fn chosen(&self) -> bool {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .is_some()
    }

    fn set(&self, version: String) {
        *self.0.lock().unwrap_or_else(PoisonError::into_inner) = Some(version);
    }
}

impl Updater {
    /// Starts watching the store when this build updates at all; otherwise nothing is read, and
    /// only an older Session's move remains.
    pub fn start(generations: ClientGenerations) -> Self {
        let build = Build::current();
        let watcher = build
            .offers_updates()
            .then(StoreWatcher::start)
            .and_then(Result::ok);
        Self::new(build, watcher, generations)
    }

    fn new(build: Build, watcher: Option<StoreWatcher>, generations: ClientGenerations) -> Self {
        Self {
            build,
            watcher,
            store: StoreReading::default(),
            generations,
            leaving: UpdateDeparture::default(),
            check: check::Check::default(),
            store_read: false,
            update: Update::Idle,
            clicked: false,
            session_move: SessionMove::Untried,
            reports: VecDeque::new(),
            left: LeftTerminals::default(),
            left_changed: false,
        }
    }

    /// An updater of a test build over `store`, without a watcher, as a test's store would show it.
    #[cfg(test)]
    pub(crate) fn with_store(store: StoreReading, generations: ClientGenerations) -> Self {
        let build = Build {
            live: true,
            kind: EnvironmentKind::Test,
        };
        let mut updater = Self::new(build, None, generations);
        updater.store = store;
        updater
    }

    /// Takes the watcher's newest reading. Answers whether the store changed.
    pub(crate) fn tick(&mut self) -> bool {
        let Some(reading) = self.watcher.as_ref().and_then(StoreWatcher::latest) else {
            return false;
        };
        self.store_read = true;
        self.observe(reading)
    }

    fn observe(&mut self, reading: StoreReading) -> bool {
        let changed = reading != self.store;
        self.store = reading;
        changed
    }

    /// What About's Updates row reports.
    pub(crate) fn check(&self) -> UpdateCheck {
        self.check.shown()
    }

    /// A press on Check for updates.
    pub(crate) fn start_check(&mut self, context: &CheckContext<'_>) {
        self.check.start(self.build, context);
    }

    /// Follows the check on every tick; after a run staged a version, the store is read at once
    /// rather than at its next poll.
    pub(crate) fn drive_check(&mut self, context: &CheckContext<'_>) {
        let store = check::Store {
            read: std::mem::take(&mut self.store_read),
            ready: self.offered().is_some(),
        };
        if self.check.drive(self.build, context, store)
            && let Some(watcher) = &self.watcher
        {
            watcher.read_now();
        }
    }

    fn target(&self) -> Option<&ActiveRelease> {
        switch_target(
            self.build,
            crate::client_version::CLIENT_VERSION,
            &self.store,
        )
    }

    fn install_offer(&self) -> Option<&str> {
        install_offer(
            self.build,
            crate::client_version::CLIENT_VERSION,
            &self.store,
        )
    }

    /// The version Update offers: the store's active version while this TUI switches to it, else
    /// the ready version a click installs, else, while the move of an older Session waits, this
    /// Client's own version, which only the Session changes to.
    pub(crate) fn offered(&self) -> Option<&str> {
        if let Some(active) = self.target() {
            return Some(&active.version);
        }
        if let Some(ready) = self.install_offer() {
            return Some(ready);
        }
        matches!(self.session_move, SessionMove::Waiting(_))
            .then_some(crate::client_version::CLIENT_VERSION)
    }

    /// Follows the store and the Session on every tick: a version the store made active switches
    /// this TUI, a click's install and decision report their steps, and an older Session moves
    /// onto this Client's version; [`Self::take_restart`] hands over what each reports.
    pub(crate) fn follow(&mut self, facts: &SessionFacts) {
        if self.leaving.chosen() {
            return;
        }
        self.follow_update(facts);
        if !self.leaving.chosen() {
            self.follow_session(facts);
        }
    }

    fn follow_update(&mut self, facts: &SessionFacts) {
        match std::mem::take(&mut self.update) {
            Update::Idle => {}
            Update::Installing(job) => match job.poll() {
                None => self.update = Update::Installing(job),
                Some(restart::Progress::Installing) => {
                    self.reports.push_back(UpdateSwitch::Installing);
                    self.update = Update::Installing(job);
                }
                Some(restart::Progress::Installed(reading)) => {
                    match reading {
                        Some(reading) => {
                            self.observe(reading);
                        }
                        None => {
                            if let Some(watcher) = &self.watcher {
                                watcher.read_now();
                            }
                        }
                    }
                    // The switch follows once the store names the version active.
                    self.clicked = true;
                }
                Some(_) => self.reports.push_back(UpdateSwitch::InstallFailed),
            },
            Update::Deciding {
                version,
                joins,
                job,
            } => {
                let Some(progress) = job.poll() else {
                    self.update = Update::Deciding {
                        version,
                        joins,
                        job,
                    };
                    return;
                };
                let report = match progress {
                    restart::Progress::Restarting => UpdateSwitch::Restarting,
                    restart::Progress::UpdatingMachines(count) => {
                        UpdateSwitch::UpdatingMachines(count)
                    }
                    restart::Progress::Leave => {
                        self.leave(version);
                        return;
                    }
                    restart::Progress::HostRequired => {
                        self.reports.push_back(UpdateSwitch::HostReplacement);
                        self.update = Update::Asking { version };
                        return;
                    }
                    // The version joins the Session as it runs, so the TUI leaves, and the
                    // Session's move is decided again from the new version.
                    _ if joins => {
                        self.leave(version);
                        return;
                    }
                    restart::Progress::Refused(wait) => {
                        self.wait(version, wait, facts);
                        return;
                    }
                    _ => {
                        self.wait(version, SessionWait::Other, facts);
                        return;
                    }
                };
                self.reports.push_back(report);
                self.update = Update::Deciding {
                    version,
                    joins,
                    job,
                };
                return;
            }
            Update::Asking { version } => {
                // Another update brought the Session to that version or a newer one, so the
                // question no longer applies and nothing restarts.
                if facts
                    .version
                    .as_deref()
                    .is_some_and(|session| !newer(&version, session))
                {
                    self.reports
                        .push_back(UpdateSwitch::HostReplacementWithdrawn);
                } else {
                    self.update = Update::Asking { version };
                    return;
                }
            }
            Update::Waiting { version } => {
                let same = self
                    .target()
                    .is_some_and(|active| active.version == version);
                let reached = facts
                    .version
                    .as_deref()
                    .is_some_and(|session| !newer(&version, session));
                if same && !reached {
                    self.update = Update::Waiting { version };
                    return;
                }
            }
        }
        let clicked = self.clicked;
        if let Some(report) = self.start_switch(facts, clicked)
            && report != UpdateSwitch::Leave
            && report != UpdateSwitch::Started
        {
            self.reports.push_back(report);
        }
    }

    /// Starts the switch to the store's active version when the TUI switches to one: a version
    /// that joins the Session leaves at once, unless `clicked`, whose decision shows its progress
    /// first, as a decision does for a version that cannot join. Answers [`UpdateSwitch::Leave`]
    /// with the departure recorded and reported, [`UpdateSwitch::Started`] while a decision runs,
    /// or what the switch waits for; `None` without a version to switch to.
    fn start_switch(&mut self, facts: &SessionFacts, clicked: bool) -> Option<UpdateSwitch> {
        let active = self.target()?.clone();
        self.clicked = false;
        let joins = joins(facts.marker, facts.negotiated, (self.generations)(&active));
        if joins && !clicked {
            self.leave(active.version);
            return Some(UpdateSwitch::Leave);
        }
        match facts
            .session
            .as_ref()
            .and_then(|session| restart::Job::start(&active, session.clone(), joins))
        {
            Some(job) => {
                self.update = Update::Deciding {
                    version: active.version,
                    joins,
                    job,
                };
                Some(UpdateSwitch::Started)
            }
            None if joins => {
                self.leave(active.version);
                Some(UpdateSwitch::Leave)
            }
            None => {
                self.update = Update::Waiting {
                    version: active.version,
                };
                Some(UpdateSwitch::SessionWaiting {
                    wait: SessionWait::Other,
                    moves_itself: false,
                })
            }
        }
    }

    /// Records `version` as the one the TUI leaves for, and reports the leave.
    fn leave(&mut self, version: String) {
        self.leaving.set(version);
        self.reports.push_back(UpdateSwitch::Leave);
    }

    /// The switch to `version` waits for `wait`, in the Session `facts` reads.
    fn wait(&mut self, version: String, wait: SessionWait, facts: &SessionFacts) {
        let report = self.waiting(wait, facts, &version);
        self.reports.push_back(report);
        self.update = Update::Waiting { version };
    }

    /// What a move of the Session `facts` reads onto `version` reports while it waits for `wait`:
    /// whether the Session's Server moves it there by itself once that ends. Such a Server
    /// ([`server_moves_itself`]) moves its Session onto the store's active version and tries again
    /// after a refusal whose cause ends by itself, which a background program, an older Client and
    /// another update are; a Host replacement and a failure wait for a click.
    fn waiting(&self, wait: SessionWait, facts: &SessionFacts, version: &str) -> UpdateSwitch {
        let ends = matches!(
            wait,
            SessionWait::BackgroundPrograms | SessionWait::Clients | SessionWait::Busy
        );
        let server_moves = facts.version.as_deref().is_some_and(server_moves_itself);
        let active = self
            .store
            .active
            .as_ref()
            .is_some_and(|active| active.version == version);
        UpdateSwitch::SessionWaiting {
            wait,
            moves_itself: ends && server_moves && active,
        }
    }

    /// Moves the local Session onto this Client's version by itself, once, when it runs an older
    /// version, this Client's version is not held back, and the store's active version is not
    /// newer, which the TUI switches to instead. A Session that runs this version or a newer one has
    /// its moves of terminals off older Hosts watched while such Hosts run any, and
    /// [`Self::take_left_terminals`] hands over the terminals they left there. A move that waits, or asks first, ends once the
    /// connection reads the Session on this version or a newer one, as another update leaves it, so
    /// no click moves it back: it reports [`UpdateSwitch::SessionUpdated`], or for a question still
    /// shown [`UpdateSwitch::HostReplacementWithdrawn`]. While no connection reads a version,
    /// nothing that waits changes.
    fn follow_session(&mut self, facts: &SessionFacts) {
        let older = facts
            .version
            .as_deref()
            .map(|version| newer(crate::client_version::CLIENT_VERSION, version));
        if older == Some(false) {
            let overtaken = match self.session_move {
                SessionMove::Waiting(_) => Some(UpdateSwitch::SessionUpdated),
                SessionMove::Asking => Some(UpdateSwitch::HostReplacementWithdrawn),
                _ => None,
            };
            if let Some(overtaken) = overtaken {
                self.session_move = SessionMove::Rewatch;
                self.reports.push_back(overtaken);
            }
        }
        self.poll_session_move(facts);
        let older = older == Some(true);
        let moves = !self.store.holds_back(crate::client_version::CLIENT_VERSION)
            && self.target().is_none();
        let session = facts.session.as_deref();
        match self.session_move {
            SessionMove::Untried if older && moves => {
                if let Some(job) = session.and_then(restart::Job::move_session) {
                    self.session_move = SessionMove::Running(job);
                }
            }
            SessionMove::WatchAgain(due) if Instant::now() < due => {}
            SessionMove::Untried | SessionMove::Rewatch | SessionMove::WatchAgain(_) if !older => {
                if let Some(job) = session.and_then(restart::Job::watch_moves) {
                    self.session_move = SessionMove::Watching(job);
                }
            }
            _ => {}
        }
    }

    /// Reports the next step of an older Session's move, or takes the terminals a watch found left.
    /// A move that left terminals on a Host it must replace still moved the Session; those
    /// terminals keep running on their Host, and the moves are watched once the Session runs this
    /// version. `facts` is the Session as the connection reads it.
    fn poll_session_move(&mut self, facts: &SessionFacts) {
        if let SessionMove::Watching(job) = &self.session_move {
            let Some(progress) = job.poll() else {
                return;
            };
            let left = if let restart::Progress::Left(left) = progress {
                self.session_move = SessionMove::WatchAgain(Instant::now() + WATCH_AGAIN);
                left
            } else {
                self.session_move = SessionMove::Done;
                LeftTerminals::default()
            };
            self.left_changed |= left != self.left;
            self.left = left;
            return;
        }
        let SessionMove::Running(job) = &self.session_move else {
            return;
        };
        let Some(progress) = job.poll() else {
            return;
        };
        let (next, report) = match progress {
            restart::Progress::Restarting => {
                self.reports.push_back(UpdateSwitch::SessionUpdating);
                return;
            }
            restart::Progress::UpdatingMachines(count) => {
                self.reports
                    .push_back(UpdateSwitch::UpdatingMachines(count));
                return;
            }
            restart::Progress::Leave => (SessionMove::Rewatch, UpdateSwitch::SessionUpdated),
            restart::Progress::HostRequired => (
                SessionMove::Waiting(SessionWait::HostRequired),
                UpdateSwitch::SessionWaiting {
                    wait: SessionWait::HostRequired,
                    moves_itself: false,
                },
            ),
            restart::Progress::Refused(wait) => (
                SessionMove::Waiting(wait),
                self.waiting(wait, facts, crate::client_version::CLIENT_VERSION),
            ),
            _ => (
                SessionMove::Waiting(SessionWait::Other),
                UpdateSwitch::SessionWaiting {
                    wait: SessionWait::Other,
                    moves_itself: false,
                },
            ),
        };
        self.session_move = next;
        self.reports.push_back(report);
    }

    /// A reconnect, or a switch to another Session, tries again what waits: the move of an older
    /// Session, and a switch that waited.
    pub(crate) fn rejoined(&mut self) {
        if matches!(self.session_move, SessionMove::Waiting(_)) {
            self.session_move = SessionMove::Untried;
        }
        if matches!(self.update, Update::Waiting { .. }) {
            self.update = Update::Idle;
        }
    }

    /// Runs a click against what Update offers and the Session's facts: a switch decides on the
    /// Session first and shows its progress, a ready version installs, and a waiting move of an
    /// older Session moves again, asking first when that restarts every terminal. A click while
    /// any of these runs changes nothing. A switch records the version the TUI leaves for in its
    /// [`UpdateDeparture`].
    pub(crate) fn switch(&mut self, facts: &SessionFacts) -> UpdateSwitch {
        if self.leaving.chosen()
            || matches!(
                self.session_move,
                SessionMove::Running(_) | SessionMove::Asking
            )
            || !matches!(self.update, Update::Idle | Update::Waiting { .. })
        {
            return UpdateSwitch::Started;
        }
        if self.target().is_some() {
            self.update = Update::Idle;
            return match self.start_switch(facts, true) {
                Some(UpdateSwitch::Leave) => {
                    // The click answers the leave itself.
                    self.reports.retain(|report| *report != UpdateSwitch::Leave);
                    UpdateSwitch::Leave
                }
                Some(answer) => answer,
                None => UpdateSwitch::Unavailable,
            };
        }
        if let Some(ready) = self.install_offer() {
            let job = self
                .store
                .active
                .as_ref()
                .and_then(|active| restart::Job::install(active, ready));
            return match job {
                Some(job) => {
                    self.update = Update::Installing(job);
                    UpdateSwitch::Started
                }
                None => UpdateSwitch::InstallFailed,
            };
        }
        self.switch_session(facts.session.as_deref())
    }

    /// A click while only an older Session's move is offered: moves it again, asking first when
    /// that restarts every terminal.
    fn switch_session(&mut self, session: Option<&str>) -> UpdateSwitch {
        match self.session_move {
            SessionMove::Waiting(SessionWait::HostRequired) => {
                self.session_move = SessionMove::Asking;
                return UpdateSwitch::HostReplacement;
            }
            SessionMove::Waiting(_) => {
                if let Some(job) = session.and_then(restart::Job::move_session) {
                    self.session_move = SessionMove::Running(job);
                    return UpdateSwitch::Started;
                }
            }
            SessionMove::Untried
            | SessionMove::Running(_)
            | SessionMove::Watching(_)
            | SessionMove::WatchAgain(_)
            | SessionMove::Rewatch
            | SessionMove::Asking
            | SessionMove::Done => {}
        }
        UpdateSwitch::Unavailable
    }

    /// The update's next report, once: the steps of a click's install and decision, the leave of
    /// a switch, and the steps of an older Session's move.
    pub(crate) fn take_restart(&mut self) -> Option<UpdateSwitch> {
        self.reports.pop_front()
    }

    /// The terminals the moves left on older Hosts, once each time they change, while nothing newer
    /// is offered: a newer version's Worker moves them again.
    pub(crate) fn take_left_terminals(&mut self) -> Option<LeftTerminals> {
        if self.target().is_some() || self.install_offer().is_some() {
            return None;
        }
        std::mem::take(&mut self.left_changed).then(|| self.left.clone())
    }

    /// The person's answer to [`UpdateSwitch::HostReplacement`]. Confirmed, the decision reads the
    /// Session whose runtime folder is `runtime` again and stops it only while its terminals still
    /// cannot be kept, reporting through [`Self::take_restart`]. Declined, a version that joins the
    /// Session as it runs still switches, and the Session's move waits for the person; otherwise
    /// the switch waits. Answers what to say now; [`UpdateSwitch::Started`] says nothing.
    pub(crate) fn replace_host(
        &mut self,
        confirmed: bool,
        runtime: Option<&Path>,
        facts: &SessionFacts,
    ) -> UpdateSwitch {
        if matches!(self.session_move, SessionMove::Asking) {
            return self.replace_host_for_move(confirmed, runtime);
        }
        let Update::Asking { version } = &self.update else {
            // No question of this update waits for an answer, as after its withdrawal.
            return UpdateSwitch::Started;
        };
        let version = version.clone();
        self.update = Update::Idle;
        let Some(active) = self.target().cloned() else {
            return UpdateSwitch::Unavailable;
        };
        let joins = joins(facts.marker, facts.negotiated, (self.generations)(&active));
        let job = runtime
            .filter(|_| confirmed)
            .and_then(|runtime| restart::Job::replace_host(&active, runtime.to_owned(), joins));
        match job {
            Some(job) => {
                self.update = Update::Deciding {
                    version: active.version,
                    joins,
                    job,
                };
                UpdateSwitch::Started
            }
            None if joins => {
                self.leave(active.version);
                UpdateSwitch::Started
            }
            None => {
                self.update = Update::Waiting { version };
                UpdateSwitch::SessionWaiting {
                    wait: SessionWait::HostRequired,
                    moves_itself: false,
                }
            }
        }
    }

    /// The person's answer when moving an older Session restarts every terminal. Confirmed, the
    /// decision reads the Session whose runtime folder is `runtime` again, and stops it and starts
    /// it with this Client's version only while its terminals still cannot be kept; declined, or
    /// when that cannot begin, the move waits.
    fn replace_host_for_move(&mut self, confirmed: bool, runtime: Option<&Path>) -> UpdateSwitch {
        let job = runtime
            .filter(|_| confirmed)
            .and_then(|runtime| restart::Job::replace_host_for_move(runtime.to_owned()));
        let Some(job) = job else {
            self.session_move = SessionMove::Waiting(SessionWait::HostRequired);
            return UpdateSwitch::SessionWaiting {
                wait: SessionWait::HostRequired,
                moves_itself: false,
            };
        };
        self.session_move = SessionMove::Running(job);
        UpdateSwitch::Started
    }

    /// Leaves for the store's active version, read now rather than at the next poll, once the
    /// Session this Client showed moved to it and this TUI switches to that version: no Session is
    /// left to join.
    pub(crate) fn leave_for_move(&mut self) -> bool {
        if self.watcher.is_some()
            && let Some(reading) = read_store()
        {
            self.observe(reading);
        }
        let Some(version) = self.target().map(|active| active.version.clone()) else {
            return false;
        };
        self.leaving.set(version);
        true
    }

    /// Where the TUI records the version it leaves for.
    pub fn departure(&self) -> UpdateDeparture {
        self.leaving.clone()
    }
}

/// Whether the launcher that started this TUI announced the relaunch protocol.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Launcher {
    /// `ORCHBEE_RELAUNCH`, or its earlier spelling `ORCHBEE_RELAUNCH_V1`, names this process's
    /// parent.
    Announcing,
    Absent,
}

/// How the process ends after it left for `version`.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Departure {
    pub status: u8,
    /// One line for standard error.
    pub line: Option<String>,
}

/// Under an announcing launcher the TUI asks it, by status 75, to start the active version;
/// without one it exits normally and names the command that opens that version, which a macOS or
/// Linux TUI needs only when it could not replace itself.
pub fn depart(version: &str, launcher: Launcher, locale: Locale) -> Departure {
    match launcher {
        Launcher::Announcing => Departure {
            status: RELAUNCH_STATUS,
            line: None,
        },
        Launcher::Absent => Departure {
            status: 0,
            line: Some(locale.update_without_launcher(version)),
        },
    }
}

/// Reads the store's pointer every [`STORE_POLL`] on its own thread and keeps the newest reading.
struct StoreWatcher {
    readings: Receiver<StoreReading>,
    // Each message asks for a reading now; dropping the sender ends the thread at its next wait.
    wake: Sender<()>,
    _thread: BackgroundThread,
}

impl StoreWatcher {
    fn start() -> std::io::Result<Self> {
        let (wake, woken) = mpsc::channel::<()>();
        let (send, readings) = mpsc::channel();
        let thread = BackgroundThread::spawn("orchbee-update-store", move || {
            let mut last = None;
            let mut asked = false;
            loop {
                // A reading asked for is sent even when unchanged, so the asker learns it arrived.
                if let Some(reading) = read_store()
                    && (asked || last.as_ref() != Some(&reading))
                {
                    if send.send(reading.clone()).is_err() {
                        return;
                    }
                    last = Some(reading);
                }
                asked = match woken.recv_timeout(STORE_POLL) {
                    Err(RecvTimeoutError::Timeout) => false,
                    Ok(()) => true,
                    Err(RecvTimeoutError::Disconnected) => return,
                };
            }
        })?;
        Ok(Self {
            readings,
            wake,
            _thread: thread,
        })
    }

    /// Asks for a reading now instead of at the next poll.
    fn read_now(&self) {
        let _sent = self.wake.send(());
    }

    /// The newest reading since the last call, if any arrived.
    fn latest(&self) -> Option<StoreReading> {
        self.readings.try_iter().last()
    }
}

/// Whether the release store holds this Client's own version back after a fallback, so that no
/// restart this Client runs may move a Session onto it; false when the store cannot be read.
pub fn holds_back_own_version() -> bool {
    read_store().is_some_and(|store| store.holds_back(crate::client_version::CLIENT_VERSION))
}

/// The store as its pointer and its ready record name it now, the ready version as the store's
/// own reader counts it: an empty reading when the store has no root or pointer, or its pointer is
/// not one this Client reads; `None` when the pointer cannot be read now, as during its
/// replacement, so the last reading stands until the next poll.
fn read_store() -> Option<StoreReading> {
    let Ok(root) = orchbee_local_runtime::release_store_root(|name| std::env::var_os(name)) else {
        return Some(StoreReading::default());
    };
    let bytes = match orchbee_local_runtime::PrivateCache::read_existing(
        &root,
        orchbee_local_runtime::RELEASE_POINTER,
        orchbee_local_runtime::RELEASE_POINTER_LIMIT,
    ) {
        Ok(Some(bytes)) => bytes,
        Ok(None) => return Some(StoreReading::default()),
        Err(_) => return None,
    };
    let Some(pointer) = orchbee_release_records::Pointer::parse(&bytes) else {
        return Some(StoreReading::default());
    };
    let versions = root.join(orchbee_local_runtime::RELEASE_VERSIONS);
    Some(StoreReading {
        held: orchbee_local_runtime::held_versions(&pointer),
        ready: orchbee_local_runtime::ready_release(&root)
            .ok()
            .flatten()
            .map(|ready| ready.version),
        holds_own: versions
            .join(crate::client_version::CLIENT_VERSION)
            .is_dir(),
        active: Some(ActiveRelease {
            directory: versions.join(&pointer.active.product),
            version: pointer.active.product,
        }),
    })
}

mod check;
mod restart;
#[cfg(test)]
mod tests;
