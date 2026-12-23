//! Session-owned periodic process observations with one retained viewer cleanup responsibility.
use super::{
    LocalTerminalService,
    agent_quota_resume::QuotaResumes,
    viewer_connection::{PendingCleanup, SampledScreen, ScreenNeeds},
};
use crate::agent_screen::{ScreenDetector, updating};
use crate::session_coordinator::ProcessObservationTarget;
use std::{
    io,
    sync::{
        Arc, Condvar, Mutex, Weak,
        atomic::{AtomicBool, Ordering},
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};
const INTERVAL: Duration = Duration::from_millis(50);
const DISCOVERY_INTERVAL: Duration = Duration::from_millis(250);
/// The least time between two samples of a terminal that no Client shows.
const UNSEEN_INTERVAL: Duration = Duration::from_secs(1);
const TURN_BUDGET: Duration = Duration::from_millis(100);
const TARGETS_PER_TURN: usize = 8;
type Cursor = (String, String);
#[derive(Default)]
pub(super) struct Schedule {
    agents: Option<Cursor>,
    discovery: Option<Cursor>,
    quota_resumes: QuotaResumes,
    /// The Agents whose last captured screen held a dialog told apart by style.
    styled: std::collections::BTreeSet<Cursor>,
    /// When each terminal was last sampled, from which one that no Client shows waits
    /// `UNSEEN_INTERVAL`.
    sampled: std::collections::BTreeMap<Cursor, Instant>,
    /// The screen the last sample of each remote node's terminal read, which its next sample
    /// names as seen.
    screens: std::collections::BTreeMap<Cursor, SampledScreen>,
}
mod agent_resume;
mod close;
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
    pending: Mutex<Option<PendingCleanup>>,
    closes: close::Requests,
    directories: directory::Requests,
    explanations: explanation::Requests,
    interfaces: interface::Requests,
    resumes: agent_resume::Requests,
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
        let service = Arc::downgrade(service);
        let wake = Arc::clone(&self.wake);
        let spawned = thread::Builder::new()
            .name("orchbee-process-observer".into())
            .spawn(move || run(service, wake, detector));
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
        loop {
            {
                let mut handle = self
                    .handle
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
}
impl Drop for ProcessObserver {
    fn drop(&mut self) {
        self.cancel();
    }
}
impl LocalTerminalService {
    /// Clean stop reuses the observer's sole cleanup slot after its sampling thread has joined.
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
        let mut slot = observer
            .wake
            .pending
            .lock()
            .map_err(|_| io::Error::other("observer cleanup poisoned"))?;
        if let Some(new) = new {
            debug_assert!(
                slot.is_none(),
                "checkpoint cannot attach before prior cleanup"
            );
            *slot = Some(new);
            return Err(io::Error::other("checkpoint viewer cleanup unconfirmed"));
        }
        if let Some(pending) = slot.take()
            && !pending.settle(self)
        {
            *slot = Some(pending);
            return Err(io::Error::other("checkpoint viewer cleanup unconfirmed"));
        }
        Ok(())
    }

    /// One turn a second after the last, when every terminal is due again.
    #[cfg(all(test, windows))]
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
        self.process_observer.wake.pending.lock().unwrap().is_some()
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
            .as_ref()
            .is_some_and(|p| !p.matches_worker(worker) && !p.addresses_node(self))
        {
            return Err(io::Error::other(
                "Process observer cleanup belongs to another Worker",
            ));
        }
        *pending = None;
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
/// One turn, reading the time from `clock`: the budget, which terminals are due, and when each was
/// sampled.
fn turn(
    service: &LocalTerminalService,
    wake: &Wake,
    schedule: &mut Schedule,
    detector: &ScreenDetector,
    clock: impl Fn() -> Instant,
) -> Duration {
    let deadline = clock() + TURN_BUDGET;
    let pending = match wake.pending.lock() {
        Ok(mut p) => p.take(),
        Err(_) => return DISCOVERY_INTERVAL,
    };
    if let Some(pending) = pending
        && !pending.settle(service)
    {
        *wake
            .pending
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner) = Some(pending);
        return DISCOVERY_INTERVAL;
    }
    if wake.stop.load(Ordering::Acquire) {
        return DISCOVERY_INTERVAL;
    }
    let (agents, discovery, begins): (Vec<_>, Vec<_>, Vec<_>) = {
        let Ok(mut coordinator) = service.coordinator.lock() else {
            return DISCOVERY_INTERVAL;
        };
        let Ok(scan) = coordinator.process_observation_scan() else {
            return DISCOVERY_INTERVAL;
        };
        schedule.quota_resumes.retain(&scan.retained);
        let now = clock();
        let begins = (scan.targets.iter())
            .filter(|target| coordinator.agent_turn_may_begin(target, now))
            .map(ProcessObservationTarget::key)
            .collect();
        let (agents, discovery) = scan
            .targets
            .into_iter()
            .partition(|target| coordinator.process_observation_has_agent(target));
        (agents, discovery, begins)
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
    schedule.screens.retain(|key, _| known(key));
    if agents.is_empty() {
        schedule.agents = None;
    }
    if discovery.is_empty() {
        schedule.discovery = None;
    }
    // The cadence still follows every known Agent, shown or not, so a terminal that some Client
    // shows is sampled as often as before, and so is one whose Agent's confirmation run is on
    // while the Agent works or shows a prompt the run will press, so a prompt is read as it
    // appears and pressed its settle time later. So are one whose interface a conversation view
    // reads and one a message has just come to, whose turn may be over in a second. Any other
    // waits about a second.
    let interval = if agents.is_empty() {
        DISCOVERY_INTERVAL
    } else {
        INTERVAL
    };
    let watched = service.watched_agent_confirmations();
    let now = clock();
    let due = |target: &ProcessObservationTarget| {
        service.shown_terminals.contains(target.target)
            || watched.contains(&target.target)
            || service.reads_agent_interface(target.target)
            || begins.contains(&target.key())
            || schedule
                .sampled
                .get(&target.key())
                .is_none_or(|at| now.saturating_duration_since(*at) >= UNSEEN_INTERVAL)
    };
    let agents: Vec<_> = agents.into_iter().filter(|target| due(target)).collect();
    let discovery: Vec<_> = discovery.into_iter().filter(|target| due(target)).collect();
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
        let mut needs = ScreenNeeds {
            agent: is_agent,
            styles: schedule.styled.contains(&key),
            last: schedule.screens.remove(&key),
        };
        let pending = service.sample_process_target(
            target,
            &wake.stop,
            detector,
            Some(&mut schedule.quota_resumes),
            &mut needs,
        );
        if let Some(screen) = needs.last {
            schedule.screens.insert(key.clone(), screen);
        }
        if needs.styles {
            schedule.styled.insert(key);
        } else {
            schedule.styled.remove(&key);
        }
        if let Some(pending) = pending {
            *wake
                .pending
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner) = Some(pending);
            break;
        }
    }
    interval
}
fn run(service: Weak<LocalTerminalService>, wake: Arc<Wake>, mut detector: ScreenDetector) {
    let _manifest_lifetime = manifests::Lifetime(&wake.manifests);
    let mut schedule = Schedule::default();
    let mut updates = manifests::Worker::default();
    let mut configuration = super::configuration::Sampler::default();
    loop {
        let started = Instant::now();
        let mut interval = DISCOVERY_INTERVAL;
        let service = service.upgrade();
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
        match wake.wait.lock() {
            // Checked under the wait lock, a read queued after this point still wakes the wait.
            Ok(_guard) if wake.reads_waiting() => {}
            Ok(guard) => {
                // Include sampling time in the cadence instead of adding a fixed wait to it.
                let wait = interval
                    .saturating_sub(started.elapsed())
                    .max(Duration::from_millis(1));
                if wake.changed.wait_timeout(guard, wait).is_err() {
                    wake.stop.store(true, Ordering::Release);
                }
            }
            Err(_) => {
                wake.stop.store(true, Ordering::Release);
                thread::sleep(Duration::from_millis(10));
            }
        }
    }
}
#[cfg(all(test, windows))]
mod tests;
