//! Session-owned periodic process observations and the viewer cleanups they are owed. One thread
//! serves every machine and waits for none but this computer: a remote node's Worker is asked for
//! one sample at a time, and its answer, whenever it comes, brings the question for the next.
use super::{
    LocalTerminalService,
    viewer_connection::{NodeSample, PendingCleanup, SampledScreen, ScreenNeeds},
};
use crate::agent_screen::{ScreenDetector, updating};
use crate::session_coordinator::ProcessObservationTarget;
use orchbee_capability_node_protocol::WorkerId;
use std::{
    collections::BTreeMap,
    io,
    sync::{
        Arc, Condvar, Mutex, MutexGuard, PoisonError, Weak,
        atomic::{AtomicBool, Ordering},
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};
const INTERVAL: Duration = Duration::from_millis(50);
const DISCOVERY_INTERVAL: Duration = Duration::from_millis(250);
/// The least time between two samples of a terminal that a person sees while its screen changes,
/// which the turning mark of an Agent does for as long as the Agent works.
const SEEN_INTERVAL: Duration = Duration::from_millis(250);
/// The least time between two samples of a terminal that no Client shows or that stands still.
const UNSEEN_INTERVAL: Duration = Duration::from_secs(1);
/// How long a terminal that a person sees goes without a change before it counts as standing
/// still: a person reads what stands there far longer than it took to write.
const STILL_AFTER: Duration = Duration::from_secs(2);
const TURN_BUDGET: Duration = Duration::from_millis(100);
const TARGETS_PER_TURN: usize = 8;
type Cursor = (String, String);
#[derive(Default)]
pub(super) struct Schedule {
    agents: Option<Cursor>,
    discovery: Option<Cursor>,
    /// The Agents whose last captured screen held a dialog told apart by style.
    styled: std::collections::BTreeSet<Cursor>,
    /// When each terminal was last sampled, from which one that is not due in every turn waits.
    sampled: std::collections::BTreeMap<Cursor, Instant>,
    /// The version of the screen each terminal's last sample found, and since when it has stood.
    stood: BTreeMap<Cursor, (Option<(u64, u64)>, Instant)>,
    /// The screen the last sample of each remote node's terminal read, which its next sample
    /// names as seen.
    screens: std::collections::BTreeMap<Cursor, SampledScreen>,
    nodes: BTreeMap<WorkerId, NodeTurn>,
}
/// What the sampler asks one remote node's Worker for.
#[derive(Default)]
struct NodeTurn {
    /// The one sample that Worker has not answered yet, and its terminal.
    asked: Option<(Cursor, NodeSample)>,
    /// The last sample asked for was of a known Agent.
    agent: bool,
    /// The terminals there that the last turn found due and no sample was asked for since, each
    /// with whether it is a known Agent's.
    due: Vec<(ProcessObservationTarget, bool)>,
}
impl Schedule {
    /// What the next sample of the terminal `key` reads, by what earlier ones found.
    fn needs(&mut self, key: &Cursor, agent: bool) -> ScreenNeeds {
        ScreenNeeds {
            agent,
            styles: self.styled.contains(key),
            version: None,
            last: self.screens.remove(key),
        }
    }
    /// Keeps what a sample of the terminal `key`, which ended at `now`, found for its next one.
    fn found(&mut self, key: Cursor, needs: ScreenNeeds, now: Instant) {
        let stood = self.stood.entry(key.clone());
        let stood = stood.or_insert((needs.version, now));
        if stood.0 != needs.version {
            *stood = (needs.version, now);
        }
        if let Some(screen) = needs.last {
            self.screens.insert(key.clone(), screen);
        }
        if needs.styles {
            self.styled.insert(key);
        } else {
            self.styled.remove(&key);
        }
    }
}
mod agent_resume;
mod close;
mod conversation_titles;
mod directory;
mod explanation;
mod interface;
mod manifests;
mod on_demand;
#[derive(Default)]
struct Wake {
    stop: AtomicBool,
    wait: Mutex<()>,
    changed: Condvar,
    /// A node answered a sample that the sampler has not taken yet.
    answered: AtomicBool,
    /// The viewers whose end is not proven. Nothing attaches at a Worker that owes one, while the
    /// other machines' terminals are read on.
    pending: Mutex<Vec<PendingCleanup>>,
    closes: close::Requests,
    directories: directory::Requests,
    explanations: explanation::Requests,
    interfaces: interface::Requests,
    resumes: agent_resume::Requests,
    /// When a Client last typed into each terminal, for as long as that makes it due in every turn.
    typed: Mutex<BTreeMap<[u8; 16], Instant>>,
    /// A Client found an Agent in another conversation since the titles were asked for last.
    moved: AtomicBool,
    manifests: manifests::Registry,
}
impl Wake {
    /// A read queued while the sampler was busy, whose wake-up therefore found no waiter.
    fn reads_waiting(&self) -> bool {
        self.resumes.waiting()
            || self.closes.waiting()
            || self.directories.waiting()
            || self.explanations.waiting()
            || self.interfaces.waiting()
    }
    /// The terminals into which a Client has typed so lately that what it did may still come.
    fn typed(&self, now: Instant) -> MutexGuard<'_, BTreeMap<[u8; 16], Instant>> {
        let mut typed = self.typed.lock().unwrap_or_else(PoisonError::into_inner);
        typed.retain(|_, at| now.saturating_duration_since(*at) < STILL_AFTER);
        typed
    }
    fn pending(&self) -> MutexGuard<'_, Vec<PendingCleanup>> {
        self.pending.lock().unwrap_or_else(PoisonError::into_inner)
    }
    /// Settles the cleanups whose viewers have provably ended.
    fn settle(&self, service: &LocalTerminalService) {
        let mut owed = std::mem::take(&mut *self.pending());
        owed.retain_mut(|cleanup| !cleanup.settle(service, Instant::now()));
        self.pending().extend(owed);
    }
    /// Whether the Worker of `target` owes the end of an earlier viewer.
    fn owes(&self, target: &ProcessObservationTarget) -> bool {
        let worker = target.target.worker.worker_id;
        (self.pending().iter()).any(|cleanup| cleanup.worker() == worker)
    }
    /// What `read` reads of `target`, or nothing while its Worker owes the end of an earlier viewer.
    fn read_at<T>(
        &self,
        target: &ProcessObservationTarget,
        read: impl FnOnce() -> (Option<T>, Option<PendingCleanup>),
    ) -> (Option<T>, Option<PendingCleanup>) {
        if self.owes(target) {
            return (None, None);
        }
        read()
    }
    /// Waits until `turn`, or less when something else asks for the sampler. Whether only a node's
    /// answer did, which waits for no turn.
    fn wait_for_answer(&self, turn: Instant) -> bool {
        // Checked under the wait lock, a read queued or an answer that comes after this point still
        // wakes the wait.
        let waited = self.wait.lock().is_ok_and(|guard| {
            self.reads_waiting() || self.answered.load(Ordering::Acquire) || {
                let left = turn.saturating_duration_since(Instant::now());
                let wait = left.max(Duration::from_millis(1));
                self.changed.wait_timeout(guard, wait).is_ok()
            }
        });
        if !waited {
            self.stop.store(true, Ordering::Release);
            thread::sleep(Duration::from_millis(10));
        }
        self.answered.swap(false, Ordering::AcqRel)
            && !self.stop.load(Ordering::Acquire)
            && !self.reads_waiting()
            && Instant::now() < turn
    }
    /// A stopping observer serves no read, so none may keep its wait from sleeping.
    fn cancel_reads(&self) {
        self.closes.cancel();
        self.directories.cancel();
        self.explanations.cancel();
        self.interfaces.cancel();
        self.resumes.cancel();
    }
}
#[derive(Default)]
pub(super) struct ProcessObserver {
    wake: Arc<Wake>,
    handle: Mutex<Option<JoinHandle<()>>>,
    /// The conversation title reads, which run beside the samples and stop with them.
    titles: Mutex<Option<JoinHandle<()>>>,
}
impl ProcessObserver {
    fn cancel(&self) {
        self.wake.stop.store(true, Ordering::Release);
        self.wake.cancel_reads();
        self.wake.manifests.cancel();
        if let Ok(_guard) = self.wake.wait.lock() {
            self.wake.changed.notify_all();
        }
    }
    fn start(
        &self,
        service: &Arc<LocalTerminalService>,
        current: orchbee_local_runtime::UserSettingsLoad,
        background: bool,
    ) -> io::Result<()> {
        let mut handle = self
            .handle
            .lock()
            .map_err(|_| io::Error::other("Process observer owner poisoned"))?;
        if self.wake.stop.load(Ordering::Acquire) {
            return Err(io::ErrorKind::NotConnected.into());
        }
        if handle.is_some() {
            return Err(io::ErrorKind::AlreadyExists.into());
        }
        // Detection rules live in the data root, whichever settings file the Session reads.
        let root = orchbee_local_runtime::DataRoot::resolve(|name| std::env::var_os(name))
            .ok()
            .map(|root| root.path().to_owned());
        // One startup read freezes the catalog for both rule selection and maintenance.
        let source = updating::configured_source();
        let detector = ScreenDetector::load(
            root.as_deref(),
            updating::remote_cache(root.as_deref(), &source),
        )
        .map_err(io::Error::other)?;
        // Validate the complete authoritative rev0 response before manifest policy or its schedule
        // can become visible. Installation remains after manifest initialization so a later
        // manifest failure cannot leave the configuration owner half-started.
        let configuration = super::configuration::Registry::prepare_initial(&current)?;
        self.wake.manifests.initialize_scheduled(
            root,
            &detector,
            source,
            background,
            !cfg!(debug_assertions) && !cfg!(test),
        )?;
        service.configuration.install_initial(configuration)?;
        service.new_workspaces_follow_settings();
        let titles = {
            let service = Arc::downgrade(service);
            let wake = Arc::clone(&self.wake);
            thread::Builder::new()
                .name("orchbee-conversation-titles".into())
                .spawn(move || conversation_titles::run(service, &wake))
        };
        let service = Arc::downgrade(service);
        let wake = Arc::clone(&self.wake);
        let spawned = titles.and_then(|titles| {
            *self
                .titles
                .lock()
                .map_err(|_| io::Error::other("Process observer titles poisoned"))? = Some(titles);
            thread::Builder::new()
                .name("orchbee-process-observer".into())
                .spawn(move || run(service, wake, detector))
        });
        match spawned {
            Ok(thread) => *handle = Some(thread),
            Err(error) => {
                self.cancel();
                return Err(error);
            }
        }
        Ok(())
    }
    fn stop_before(&self, deadline: Instant) -> io::Result<()> {
        self.cancel();
        join_before(&self.handle, deadline)?;
        join_before(&self.titles, deadline)
    }
}
/// Joins the thread `slot` holds, if any, once it finished, waiting for it until `deadline`.
fn join_before(slot: &Mutex<Option<JoinHandle<()>>>, deadline: Instant) -> io::Result<()> {
    loop {
        {
            let mut handle = slot
                .lock()
                .map_err(|_| io::Error::other("Process observer handle poisoned"))?;
            if handle.as_ref().is_none_or(|h| h.is_finished()) {
                if let Some(handle) = handle.take() {
                    handle
                        .join()
                        .map_err(|_| io::Error::other("Process observer panicked"))?;
                }
                return Ok(());
            }
        }
        if Instant::now() >= deadline {
            return Err(io::ErrorKind::TimedOut.into());
        }
        thread::sleep(Duration::from_millis(10));
    }
}
impl Drop for ProcessObserver {
    fn drop(&mut self) {
        self.cancel();
    }
}
impl LocalTerminalService {
    /// Clean stop reuses the observer's cleanups after its sampling thread has joined. The final
    /// capture attaches at this computer's Worker only, so what a remote node owes never holds it
    /// back.
    pub(super) fn settle_checkpoint_viewer(&self, new: Option<PendingCleanup>) -> io::Result<()> {
        let observer = &self.process_observer;
        if !observer.wake.stop.load(Ordering::Acquire)
            || observer
                .handle
                .lock()
                .map_err(|_| io::Error::other("observer poisoned"))?
                .is_some()
        {
            return Err(io::ErrorKind::WouldBlock.into());
        }
        let mut owed = observer
            .wake
            .pending
            .lock()
            .map_err(|_| io::Error::other("observer cleanup poisoned"))?;
        owed.retain(|cleanup| !cleanup.addresses_node(self));
        if let Some(new) = new {
            debug_assert!(
                owed.is_empty(),
                "checkpoint cannot attach before prior cleanup"
            );
            owed.push(new);
            return Err(io::Error::other("checkpoint viewer cleanup unconfirmed"));
        }
        owed.retain_mut(|cleanup| !cleanup.settle(self, Instant::now()));
        if owed.is_empty() {
            Ok(())
        } else {
            Err(io::Error::other("checkpoint viewer cleanup unconfirmed"))
        }
    }

    /// A Client's typing, paste or send reached `terminal`, whose screen may change with it.
    pub(super) fn note_typed(&self, terminal: [u8; 16]) {
        let now = Instant::now();
        self.process_observer.wake.typed(now).insert(terminal, now);
    }

    /// One turn a second after the last, when every terminal is due again.
    #[cfg(test)]
    pub(super) fn process_observer_turn_for_test(&self, schedule: &mut Schedule) {
        schedule.sampled.clear();
        turn(
            self,
            &self.process_observer.wake,
            schedule,
            &ScreenDetector::bundled().unwrap(),
            Instant::now,
        );
    }
    /// One turn at `now`, on a clock that stands still while it runs, so the time the turn and
    /// the test take neither ends its budget nor makes a terminal due.
    #[cfg(all(test, windows))]
    pub(super) fn process_observer_turn_at_for_test(&self, schedule: &mut Schedule, now: Instant) {
        turn(
            self,
            &self.process_observer.wake,
            schedule,
            &ScreenDetector::bundled().unwrap(),
            || now,
        );
    }
    #[cfg(all(test, windows))]
    pub(super) fn process_observer_pending_for_test(&self) -> bool {
        !self.process_observer.wake.pending().is_empty()
    }
    /// Starts the sole periodic sampler; a stopped or already running owner cannot restart.
    /// `configuration` is the Server's single startup read. Revision zero, diagnostics, every
    /// live profile and the frozen reload location all come from it; after that the sampler
    /// observes the file. Every platform's Host samples the processes of its terminals, so the
    /// observer runs wherever a Session does.
    pub(crate) fn start_process_observer(
        self: &Arc<Self>,
        configuration: impl FnOnce() -> io::Result<orchbee_local_runtime::UserSettingsLoad>,
        background: bool,
    ) -> io::Result<()> {
        self.start_process_observer_with_configuration(configuration()?, background)
    }
    pub(crate) fn start_process_observer_with_configuration(
        self: &Arc<Self>,
        configuration: orchbee_local_runtime::UserSettingsLoad,
        background: bool,
    ) -> io::Result<()> {
        self.process_observer.start(self, configuration, background)
    }
    /// Stops new sampling and joins admitted work; unresolved viewer cleanup transfers to Session shutdown.
    pub(crate) fn stop_process_observer_before(&self, deadline: Instant) -> io::Result<()> {
        // A start line reads through this observer and types through the Worker, so its delivery
        // stops first, while both still answer. The managed Session already stopped it beside
        // resume, and stopping it again returns at once.
        self.stop_agent_start_delivery_before(deadline)?;
        self.process_observer.stop_before(deadline)
    }
    /// Only the managed Session owner calls this after matching Worker/Host stop plus actual Worker exit.
    pub(crate) fn finish_process_observer_after_worker_exit(
        &self,
        worker: &crate::worker_obcn_carrier::WorkerRequestHandle,
    ) -> io::Result<()> {
        if !self.process_observer.wake.stop.load(Ordering::Acquire)
            || self
                .process_observer
                .handle
                .lock()
                .map_err(|_| io::Error::other("Process observer handle poisoned"))?
                .is_some()
        {
            return Err(io::ErrorKind::WouldBlock.into());
        }
        let mut pending = self
            .process_observer
            .wake
            .pending
            .lock()
            .map_err(|_| io::Error::other("Process observer cleanup poisoned"))?;
        // A remote node's viewer never holds back the end of this computer's Worker: the stop then
        // disposes that node's terminals or leaves them for the next start, and nothing attaches a
        // viewer after this.
        if pending
            .iter()
            .any(|p| !p.matches_worker(worker) && !p.addresses_node(self))
        {
            return Err(io::Error::other(
                "Process observer cleanup belongs to another Worker",
            ));
        }
        pending.clear();
        Ok(())
    }
}
fn select_turn(
    targets: &[ProcessObservationTarget],
    cursor: Option<&Cursor>,
    limit: usize,
) -> Vec<usize> {
    if targets.is_empty() {
        return vec![];
    }
    let start = cursor
        .and_then(|cursor| targets.iter().position(|t| t.key() > *cursor))
        .unwrap_or(0);
    (0..limit.min(targets.len()))
        .map(|n| (start + n) % targets.len())
        .collect()
}
/// Weighs the samples that remote nodes' Workers have answered.
fn take_node_samples(
    service: &LocalTerminalService,
    wake: &Wake,
    schedule: &mut Schedule,
    detector: &ScreenDetector,
) {
    let mut answered = Vec::new();
    for node in schedule.nodes.values_mut() {
        let answer = (node.asked.as_ref()).and_then(|(_, sample)| sample.answer());
        if let Some(answer) = answer
            && let Some((key, sample)) = node.asked.take()
        {
            answered.push((key, sample, answer));
        }
    }
    for (key, sample, answer) in answered {
        let (needs, pending) = service.take_node_sample(sample, answer, &wake.stop, detector);
        schedule.found(key, needs, Instant::now());
        wake.pending().extend(pending);
    }
}
/// Asks each remote node's Worker that has answered its last sample for that of another terminal
/// due there: a known Agent's after an ordinary one and the other way round while both are due, so
/// that neither kind waits for the other, and of a kind the one sampled longest ago.
fn ask_nodes(service: &LocalTerminalService, wake: &Arc<Wake>, schedule: &mut Schedule) {
    let mut nodes = std::mem::take(&mut schedule.nodes);
    for node in nodes.values_mut().filter(|node| node.asked.is_none()) {
        let next = (node.due.iter().enumerate()).min_by_key(|(_, (target, agent))| {
            let sampled = schedule.sampled.get(&target.key()).copied();
            (*agent == node.agent, sampled)
        });
        let Some(next) = next.map(|(index, _)| index) else {
            continue;
        };
        let (target, agent) = node.due.swap_remove(next);
        if wake.owes(&target) {
            continue;
        }
        node.agent = agent;
        let key = target.key();
        schedule.sampled.insert(key.clone(), Instant::now());
        let needs = schedule.needs(&key, agent);
        let wake = Arc::clone(wake);
        let answered = Arc::new(move || {
            wake.answered.store(true, Ordering::Release);
            if let Ok(_guard) = wake.wait.lock() {
                wake.changed.notify_all();
            }
        });
        let sample = service.ask_node_sample(&target, needs, Some(answered));
        node.asked = sample.map(|sample| (key, sample));
    }
    schedule.nodes = nodes;
}
/// One turn, reading the time from `clock`: the budget, which terminals are due, and when each was
/// sampled.
fn turn(
    service: &LocalTerminalService,
    wake: &Arc<Wake>,
    schedule: &mut Schedule,
    detector: &ScreenDetector,
    clock: impl Fn() -> Instant,
) -> Duration {
    let deadline = clock() + TURN_BUDGET;
    wake.settle(service);
    if wake.stop.load(Ordering::Acquire) {
        return DISCOVERY_INTERVAL;
    }
    take_node_samples(service, wake, schedule, detector);
    let (agents, discovery, begins, stops): (Vec<_>, Vec<_>, Vec<_>, Vec<_>) = {
        let Ok(mut coordinator) = service.coordinator.lock() else {
            return DISCOVERY_INTERVAL;
        };
        let Ok(scan) = coordinator.process_observation_scan() else {
            return DISCOVERY_INTERVAL;
        };
        service.quota_resumes.retain(&scan.retained);
        let now = clock();
        let begins = (scan.targets.iter())
            .filter(|target| coordinator.agent_turn_may_begin(target, now))
            .map(ProcessObservationTarget::key)
            .collect();
        let stops = (scan.targets.iter())
            .filter(|target| coordinator.agent_stop_unconfirmed(target))
            .map(ProcessObservationTarget::key)
            .collect();
        let (agents, discovery) = scan
            .targets
            .into_iter()
            .partition(|target| coordinator.process_observation_has_agent(target));
        (agents, discovery, begins, stops)
    };
    schedule
        .styled
        .retain(|key| agents.iter().any(|target| target.key() == *key));
    let known = |key: &Cursor| {
        agents
            .iter()
            .chain(&discovery)
            .any(|target| target.key() == *key)
    };
    schedule.sampled.retain(|key, _| known(key));
    schedule.stood.retain(|key, _| known(key));
    schedule.screens.retain(|key, _| known(key));
    schedule.nodes.retain(|worker, node| {
        node.due.clear();
        node.asked.is_some()
            || (agents.iter().chain(&discovery))
                .any(|target| target.target.worker.worker_id == *worker)
    });
    if agents.is_empty() {
        schedule.agents = None;
    }
    if discovery.is_empty() {
        schedule.discovery = None;
    }
    // The cadence still follows every known Agent, shown or not. Due in every turn are a terminal
    // whose Agent's confirmation run is on while the Agent works or shows a prompt the run will
    // press, so a prompt is read as it appears and pressed its settle time later, and one a message
    // has just come to, whose turn may be over in a second. So is one that a person sees while
    // somebody types there, its Agent seems to have just stopped or a conversation view waits for a
    // reading, and one seen as a conversation while its screen changes. One seen only as a terminal
    // waits a little while its screen changes: each sample costs its Host a scan of this computer's
    // processes and a whole screen. Any other waits about a second.
    let known_agents = !agents.is_empty();
    let watched = service.watched_agent_confirmations();
    let now = clock();
    let typed = wake.typed(now).clone();
    let due = |target: &ProcessObservationTarget| {
        let key = target.key();
        let terminal = target.target;
        let conversation = service.reads_agent_interface(terminal);
        let wait = if watched.contains(&terminal) || begins.contains(&key) {
            Duration::ZERO
        } else if !conversation && !service.shown_terminals.contains(terminal) {
            UNSEEN_INTERVAL
        } else if typed.contains_key(&terminal.terminal_id.as_bytes())
            || stops.contains(&key)
            || service.awaits_agent_interface(terminal)
        {
            Duration::ZERO
        } else {
            let still = (schedule.stood.get(&key))
                .is_some_and(|(_, since)| now.saturating_duration_since(*since) >= STILL_AFTER);
            match (conversation, still) {
                (true, false) => Duration::ZERO,
                (true, true) | (false, false) => SEEN_INTERVAL,
                (false, true) => UNSEEN_INTERVAL,
            }
        };
        !wake.owes(target)
            && (schedule.sampled.get(&key))
                .is_none_or(|at| now.saturating_duration_since(*at) >= wait)
    };
    // Those due on this computer, once a remote node's went to that node.
    let mut here = |targets: Vec<ProcessObservationTarget>, agent: bool| -> Vec<_> {
        let (there, here): (Vec<_>, Vec<_>) = (targets.into_iter().filter(|target| due(target)))
            .partition(|target| service.is_node_worker(target.target.worker.worker_id));
        for target in there {
            let node = schedule.nodes.entry(target.target.worker.worker_id);
            node.or_default().due.push((target, agent));
        }
        here
    };
    let agents = here(agents, true);
    let discovery = here(discovery, false);
    ask_nodes(service, wake, schedule);
    let interval = if known_agents {
        INTERVAL
    } else {
        DISCOVERY_INTERVAL
    };
    // Reserve one fair discovery sample, then return to known Agents. Ten idle shells must
    // not force a detected Agent to wait for an entire scan; discovery must not starve either.
    let discovery_limit = if agents.is_empty() {
        TARGETS_PER_TURN
    } else {
        1
    };
    let ordinary = select_turn(&discovery, schedule.discovery.as_ref(), discovery_limit);
    let active = select_turn(
        &agents,
        schedule.agents.as_ref(),
        TARGETS_PER_TURN - ordinary.len(),
    );
    let mut observed_agent = false;
    for (target, is_agent) in ordinary
        .into_iter()
        .map(|i| (&discovery[i], false))
        .chain(active.into_iter().map(|i| (&agents[i], true)))
    {
        // A queued read waits at most one sample; the cursors resume here next turn.
        if wake.stop.load(Ordering::Acquire)
            || (clock() >= deadline && (!is_agent || observed_agent))
            || wake.reads_waiting()
        {
            break;
        }
        observed_agent |= is_agent;
        if is_agent {
            schedule.agents = Some(target.key());
        } else {
            schedule.discovery = Some(target.key());
        }
        let key = target.key();
        schedule.sampled.insert(key.clone(), clock());
        let mut needs = schedule.needs(&key, is_agent);
        let pending = service.sample_process_target(target, &wake.stop, detector, &mut needs);
        schedule.found(key, needs, clock());
        if let Some(pending) = pending {
            wake.pending().push(pending);
            break;
        }
    }
    interval
}
fn run(weak: Weak<LocalTerminalService>, wake: Arc<Wake>, mut detector: ScreenDetector) {
    let _manifest_lifetime = manifests::Lifetime(&wake.manifests);
    let mut schedule = Schedule::default();
    let mut updates = manifests::Worker::default();
    let mut configuration = super::configuration::Sampler::default();
    loop {
        let started = Instant::now();
        let mut interval = DISCOVERY_INTERVAL;
        let service = weak.upgrade();
        if service.is_none() {
            wake.stop.store(true, Ordering::Release);
        }
        if wake.stop.load(Ordering::Acquire) {
            wake.manifests.cancel();
            wake.cancel_reads();
        }
        wake.manifests.schedule(Instant::now());
        updates.serve(service.as_deref(), &wake, &mut detector);
        if wake.stop.load(Ordering::Acquire) {
            if !updates.active() {
                return;
            }
        } else if let Some(service) = service.as_deref() {
            // A person waits on a close or on keys typed for them, so those reads go first.
            close::serve(service, &wake);
            interface::serve(service, &wake);
            directory::serve(service, &wake);
            agent_resume::serve(service, &wake);
            explanation::serve(service, &wake, &detector);
            service.sample_configuration(&mut configuration, Instant::now());
            interval = turn(service, &wake, &mut schedule, &detector, Instant::now);
        }
        drop(service);
        // Include sampling time in the cadence instead of adding a fixed wait to it. What is left
        // of it is also the nodes', whose terminals are read as fast as each link allows.
        while wake.wait_for_answer(started + interval) {
            let Some(service) = weak.upgrade() else {
                break;
            };
            take_node_samples(&service, &wake, &mut schedule, &detector);
            ask_nodes(&service, &wake, &mut schedule);
        }
    }
}
#[cfg(all(test, windows))]
mod tests;
