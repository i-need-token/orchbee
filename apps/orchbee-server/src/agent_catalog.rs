//! The Agent catalog of one of the Session's machines: one row per startable provider saying whether
//! that machine has its command, kept current by the Agent probe job of the Worker that serves it.
//! `machines` holds them all. It owns no Client answer and no Workbench state; the
//! `workbench.agent-catalog` read and refresh call [`AgentCatalog::read`] and
//! [`AgentCatalog::refresh`], and the probe pump owns the Worker exchange.
//!
//! Rows follow the startable catalog's order. A provider whose start command the registry classes
//! as generic ([`StartableAgent::checkable`]) is `CantCheck`, and its command is never sent; every
//! other row shows the last answer a completed lookup had for its command unless a run mark below
//! outranks it. A command a lookup could not check, as on a computer too busy to answer in time,
//! keeps the answer before. A provider with another edition ([`StartableAgent::other_edition`]) is
//! looked up under both commands; while the last lookup found only the other one, the row and a
//! start on the same Worker ([`AgentCatalog::program`]) name that.
//!
//! # Run marks
//!
//! A start whose shell came back without the provider's process
//! ([`AgentCatalog::mark_not_found`]) makes its row `NotFound` until the next completed lookup. A
//! run of the provider that the Session coordinator first publishes ([`AgentCatalog::mark_found`])
//! makes it `Found` until such a start or the next Worker generation's registration; completed
//! lookups keep the found mark. On Windows the lookup searches the `PATH` a shell has before its
//! profile runs, so an Agent that only a profile puts on `PATH`, as a version manager's activation
//! does, runs in a Panel and still misses in every lookup. A refresh, which a Client may send each
//! time it shows the list, would otherwise move that row back among the not-found providers while
//! the list is open. A new generation ends the mark, since the run it records belonged to the
//! previous Worker.
//! Rows the catalog cannot check take neither mark.
//!
//! # Lookup schedule
//!
//! States:
//! - `NoWorker`: no Worker generation is registered, at first and after the registered one retires.
//! - `Due`: the registered generation needs a lookup, which the pump starts next.
//! - `Running`: one lookup is on the Worker; its exchange is in the pump's hands or a poll is due.
//! - `Settled`: no lookup is running, and the last one ended at a known instant.
//! - `Stopped`: the Session is stopping; the pump exits and nothing starts again.
//!
//! Transitions:
//! - `begin(generation)`, from any state but `Stopped`: `Due`. A lookup of an older generation is
//!   abandoned unanswered, because its Worker is gone.
//! - The pump takes `Due`: `Running`, with a Start naming the checkable commands.
//! - Start `Accepted` or Poll `Pending`: `Running`, with a Poll after [`POLL_INTERVAL`].
//! - Poll `Completed` with one answer per command: `Settled`, status `Complete`, checked now.
//! - Start `Unsupported`: `Settled`, status `Unsupported`.
//! - Any other answer, a lost exchange, or [`LOOKUP_DEADLINE`] passing: `Settled`, status `Failed`.
//!   A lookup the Worker had accepted is then cancelled once, so its job slot frees.
//! - `Settled` by a lookup that failed or left a command unchecked: `Due` after the next pause of
//!   [`LOOK_AGAIN`]. A lookup that checked every command and `begin` start the pauses over; after
//!   the last one only a refresh looks.
//! - `refresh` in `Settled` at least [`REFRESH_FLOOR`] after the last end: `Due`. A refresh in
//!   `Due` or `Running` is absorbed, one sooner in `Settled` is ignored, and one in `Stopped` does
//!   nothing. In `NoWorker` it does nothing either, but for another machine the caller then reaches
//!   that machine's node, one at a time ([`AgentCatalog::reaches`]), which reads as `Running` until a
//!   Worker of it registers and as `Failed` once it was not reached ([`AgentCatalog::unreached`]).
//! - `retire(the registered generation)`: `NoWorker`; a `Due` or `Running` lookup ends `Failed`.
//! - `stop`: `Stopped`.
//!
//! Status `Running` covers `Due` and `Running`. A failed later lookup keeps the last completed
//! answers. While no lookup has completed, checkable rows are `Checking` during a lookup and
//! `Unknown` after a failed one; `Unsupported` leaves them `Unknown`. The revision starts at 1 and
//! advances whenever what [`AgentCatalog::read`] shows changes, Recent included.
//!
//! # Recent
//!
//! The catalog also holds the Session's Recent list, which the Session coordinator feeds through
//! [`AgentCatalog::started`] when it accepts a creation carrying an Agent start and when a run of a
//! startable provider is first published. The checkpoint saves it and a restored Session hands it
//! back through [`AgentCatalog::restore_recent`]; a Recent change alone advances no Workbench
//! revision, so it reaches disk with the next periodic or final save.
use orchbee_agent_observation_protocol::{
    AgentReportProvider, STARTABLE_AGENT_PROVIDER_IDS, StartableAgent,
};
use orchbee_capability_node_protocol::{
    AgentProbeJobAction, AgentProbeJobOutcome as Outcome, AgentProbeJobPollOutcome as Poll,
    AgentProbeJobResult, AgentProbeJobStartOutcome as Start, AgentProbeResult, OperationId,
    WorkerGeneration, WorkerId,
};
use orchbee_local_runtime::{LogLevel, LogValue, log_event};
use orchbee_machine_protocol::MachineId;
use orchbee_server::SessionChangeSource;
use orchbee_workbench_protocol::AgentStartSelector;
use recent::Recent;
use std::{
    num::NonZeroU64,
    sync::{Arc, Condvar, Mutex, MutexGuard},
    thread::JoinHandle,
    time::{Duration, Instant},
};

mod machines;
mod probes;
mod recent;
#[cfg(test)]
mod tests;
pub(crate) use machines::AgentCatalogs;

/// The pause between polls of a running lookup.
const POLL_INTERVAL: Duration = Duration::from_millis(100);
/// How long the Server waits for one lookup: the Worker's own six seconds and the exchanges
/// around them.
const LOOKUP_DEADLINE: Duration = Duration::from_secs(10);
/// A refresh this soon after the last lookup ended starts nothing.
const REFRESH_FLOOR: Duration = Duration::from_secs(2);
/// The pauses before each further lookup while they leave commands unchecked.
const LOOK_AGAIN: [Duration; 4] = [
    Duration::from_secs(5),
    Duration::from_secs(20),
    Duration::from_secs(60),
    Duration::from_secs(180),
];

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum LookupStatus {
    Running,
    Complete,
    Failed,
    Unsupported,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum AgentRowState {
    Found,
    NotFound,
    CantCheck,
    Checking,
    Unknown,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct AgentCatalogRow {
    pub(crate) provider_id: &'static str,
    pub(crate) product_name: &'static str,
    /// The start command and its fixed arguments, joined by a space.
    pub(crate) command: String,
    pub(crate) state: AgentRowState,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct AgentCatalogSnapshot {
    pub(crate) revision: NonZeroU64,
    pub(crate) startable: bool,
    pub(crate) status: LookupStatus,
    /// Unix milliseconds when the last lookup completed; `None` before one has.
    pub(crate) checked_at: Option<u64>,
    /// Recently started provider ids, newest first, one each.
    pub(crate) recent: Vec<&'static str>,
    /// Exactly one row per startable provider, in catalog order.
    pub(crate) agents: Vec<AgentCatalogRow>,
}

/// What the probe pump does next.
#[derive(Debug, Eq, PartialEq)]
pub(crate) enum Step {
    /// Exchange `action` with Worker `worker` of the ticket's generation, then hand the answer to
    /// [`AgentCatalog::apply`] with the same ticket.
    Exchange {
        ticket: Ticket,
        worker: WorkerId,
        action: AgentProbeJobAction,
    },
    /// Nothing is due before the deadline, or before a wake when there is none.
    Wait(Option<Instant>),
    Stopped,
}

/// Fences an answer to the lookup and Worker generation its exchange was handed out for.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Ticket {
    pub(crate) generation: WorkerGeneration,
    lookup: u64,
}

/// Registry and pump wake. Lock order: this is a leaf; no other lock is taken while it is held,
/// and watchers are woken after it is released.
#[derive(Debug)]
pub(crate) struct AgentCatalog {
    /// The other machine it is of; none for this computer.
    machine: Option<MachineId>,
    state: Mutex<State>,
    pump: Condvar,
    watchers: Arc<SessionChangeSource>,
    prober: Mutex<Option<JoinHandle<()>>>,
}

impl Default for AgentCatalog {
    fn default() -> Self {
        Self::new(None, Arc::default())
    }
}

impl AgentCatalog {
    fn new(machine: Option<MachineId>, watchers: Arc<SessionChangeSource>) -> Self {
        Self {
            machine,
            state: Mutex::new(State::new()),
            pump: Condvar::new(),
            watchers,
            prober: Mutex::new(None),
        }
    }

    /// The catalog of another machine, which wakes the same `watchers`.
    fn on(machine: MachineId, watchers: Arc<SessionChangeSource>) -> Self {
        Self::new(Some(machine), watchers)
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    /// Runs `change` and publishes its effect: the revision advances when the shown catalog
    /// changed, and watchers wake when what [`read`](Self::read) answers changed.
    fn change<T>(&self, change: impl FnOnce(&mut State) -> T) -> T {
        let mut state = self.lock();
        let before = state.published();
        let value = change(&mut state);
        state.publish();
        let woken = state.woken;
        let published = state.published() != before;
        drop(state);
        if woken {
            self.pump.notify_all();
        }
        if published {
            self.watchers.notify_agent_catalog();
        }
        value
    }

    /// Records a lookup that ended. Only the pump records, so a caller holding the Worker
    /// registry, such as a retiring carrier, never waits on the diagnostic log.
    fn record(&self) {
        let ended = self.lock().ended.take();
        if let Some(ended) = ended {
            ended.record();
        }
    }

    /// A newly registered Worker generation replaces the previous one and is looked up at once.
    pub(crate) fn begin(&self, worker: WorkerId, generation: NonZeroU64) {
        self.change(|state| state.begin(worker, WorkerGeneration::new(generation)));
    }

    /// The generation's carrier retired; a lookup it was running ends failed.
    pub(crate) fn retire(&self, generation: NonZeroU64) {
        self.change(|state| state.retire(WorkerGeneration::new(generation), Instant::now()));
    }

    /// The catalog as it stands; `None` before the first Worker registered and once stopping.
    pub(crate) fn read(&self) -> Option<AgentCatalogSnapshot> {
        self.lock().snapshot()
    }

    /// Asks for a new lookup under the schedule's rules and answers with the catalog as it
    /// stands.
    pub(crate) fn refresh(&self, now: Instant) -> Option<AgentCatalogSnapshot> {
        self.change(|state| state.refresh(now));
        self.read()
    }

    /// Whether the caller, who wants another machine's Agents looked up while no Worker serves it,
    /// has that machine's node to reach now. It tells [`Self::unreached`] where that fails.
    pub(crate) fn reaches(&self) -> bool {
        self.machine.is_some() && self.change(State::reaches)
    }

    /// The node of its machine was not reached.
    pub(crate) fn unreached(&self) {
        self.change(State::unreached);
    }

    /// Whether it follows the Worker generation `generation` now.
    fn follows(&self, generation: NonZeroU64) -> bool {
        let generation = WorkerGeneration::new(generation);
        (self.lock().worker).is_some_and(|(_, current)| current == generation)
    }

    /// Whether `worker` is the one it looks up.
    fn looks_up(&self, worker: WorkerId) -> bool {
        (self.lock().worker).is_some_and(|(looked_up, _)| looked_up == worker)
    }

    pub(crate) fn next(&self, now: Instant) -> Step {
        let step = self.change(|state| state.next(now));
        self.record();
        step
    }

    /// Applies the answer to the exchange handed out with `ticket`; `None` when it could not be
    /// admitted or answered. `unix_ms` stamps a completed lookup.
    pub(crate) fn apply(
        &self,
        ticket: Ticket,
        result: Option<AgentProbeJobResult>,
        now: Instant,
        unix_ms: u64,
    ) {
        self.change(|state| state.apply(ticket, result, now, unix_ms));
        self.record();
    }

    /// Moves `agent` to the front of Recent.
    pub(crate) fn started(&self, agent: AgentStartSelector) {
        self.change(|state| state.recent.start(agent));
    }

    /// Replaces Recent with the list a checkpoint saved, newest first.
    pub(crate) fn restore_recent(&self, saved: &[AgentStartSelector]) {
        self.change(|state| state.recent = Recent::restored(saved));
    }

    /// Recent as the checkpoint saves it, newest first.
    pub(crate) fn recent(&self) -> Vec<AgentStartSelector> {
        self.lock().recent.agents().to_vec()
    }

    /// Whether the pump should keep waiting for the answer to `ticket`'s exchange.
    pub(crate) fn awaits(&self, ticket: Ticket, now: Instant) -> bool {
        self.lock().awaits(ticket, now)
    }

    /// Waits for a wake, the deadline or a stop, whichever comes first.
    pub(crate) fn wait(&self, deadline: Option<Instant>) {
        let state = self.lock();
        if state.stopped || state.woken {
            return;
        }
        let state = match deadline {
            Some(deadline) => {
                self.pump
                    .wait_timeout(state, deadline.saturating_duration_since(Instant::now()))
                    .unwrap_or_else(std::sync::PoisonError::into_inner)
                    .0
            }
            None => self
                .pump
                .wait(state)
                .unwrap_or_else(std::sync::PoisonError::into_inner),
        };
        drop(state);
    }

    /// Only a Windows Session stop joins the pump; elsewhere it lives as long as the process.
    pub(crate) fn stop(&self) {
        let mut state = self.lock();
        let before = state.published();
        state.stopped = true;
        let published = state.published() != before;
        drop(state);
        self.pump.notify_all();
        if published {
            self.watchers.notify_agent_catalog();
        }
    }

    /// The command a start of `agent` runs on `worker`: its own, or its other edition's where the
    /// last lookup of that Worker found only that one.
    pub(crate) fn program(&self, agent: StartableAgent, worker: WorkerId) -> &'static str {
        let state = self.lock();
        state
            .worker
            .filter(|(looked_up, _)| *looked_up == worker)
            .and_then(|_| state.entry(agent))
            .map_or(agent.executable(), |entry| state.program(entry).0)
    }

    /// A start of `agent` found its command missing in a new shell: its row loses a found mark
    /// and reads `NotFound` until the next completed lookup. A row the catalog cannot check stays
    /// as it is, and one no completed lookup has answered only loses its found mark.
    pub(crate) fn mark_not_found(&self, agent: StartableAgent) {
        self.change(|state| {
            let Some(entry) = state.entry(agent) else {
                return;
            };
            let (mark, started) = (entry.probe, state.program(entry).1);
            if let Some(ran) = mark.and_then(|index| state.ran.get_mut(index)) {
                *ran = false;
            }
            if let Some(answer) = state
                .answers
                .as_mut()
                .and_then(|answers| answers.get_mut(started?))
            {
                *answer = AgentProbeResult::Missing;
            }
        });
    }

    /// A run of `agent` was first published: its row reads `Found` until a start finds its command
    /// missing or another Worker generation registers. A row the catalog cannot check stays as it
    /// is.
    pub(crate) fn mark_found(&self, agent: StartableAgent) {
        self.change(|state| {
            if let Some(ran) = state
                .entry(agent)
                .and_then(|entry| entry.probe)
                .and_then(|index| state.ran.get_mut(index))
            {
                *ran = true;
            }
        });
    }
}

/// One startable provider's fixed catalog facts.
#[derive(Debug)]
struct Entry {
    agent: StartableAgent,
    product_name: &'static str,
    /// This row's position among a lookup's commands, when the provider is checkable.
    probe: Option<usize>,
    /// The other edition's command and its position.
    other: Option<(&'static str, usize)>,
}

#[derive(Debug)]
enum Lookup {
    NoWorker,
    Due,
    Running(Running),
    Settled {
        ended: Instant,
        /// When the next lookup is due by itself.
        again: Option<Instant>,
    },
}

#[derive(Debug)]
struct Running {
    ticket: Ticket,
    deadline: Instant,
    phase: Phase,
}

#[derive(Clone, Copy, Debug)]
enum Phase {
    /// The pump holds this lookup's exchange; `job` once the Worker accepted it.
    Exchanging { job: Option<OperationId> },
    /// The Worker runs job `job`; the next Poll is due at `at`.
    Polling { job: OperationId, at: Instant },
}

/// A Cancel the pump owes the Worker job of a lookup that ended failed.
#[derive(Debug)]
struct Owed {
    ticket: Ticket,
    job: OperationId,
}

/// What [`AgentCatalog::read`] shows, apart from the revision.
#[derive(Debug, Eq, PartialEq)]
struct Shown {
    status: LookupStatus,
    checked_at: Option<u64>,
    /// Each row's state and the command a start of it runs.
    rows: Vec<(AgentRowState, &'static str)>,
    recent: Recent,
}

/// A lookup that ended, as its diagnostic record carries it.
#[derive(Debug)]
struct Ended {
    status: LookupStatus,
    found: u64,
    missing: u64,
    unavailable: u64,
}

impl Ended {
    /// A lookup that completed with these answers.
    fn completed(answers: &[AgentProbeResult]) -> Self {
        let count = |wanted| answers.iter().filter(|answer| **answer == wanted).count() as u64;
        Self {
            status: LookupStatus::Complete,
            found: count(AgentProbeResult::Found),
            missing: count(AgentProbeResult::Missing),
            unavailable: count(AgentProbeResult::Unavailable),
        }
    }

    /// A lookup that ended with `status` and no answers.
    const fn unanswered(status: LookupStatus) -> Self {
        Self {
            status,
            found: 0,
            missing: 0,
            unavailable: 0,
        }
    }

    /// Whether another lookup may answer what this one did not.
    fn left_unchecked(&self) -> bool {
        self.status == LookupStatus::Failed || self.unavailable > 0
    }

    fn record(&self) {
        let (level, outcome) = match self.status {
            LookupStatus::Complete => (LogLevel::Info, "complete"),
            LookupStatus::Unsupported => (LogLevel::Info, "unsupported"),
            LookupStatus::Failed | LookupStatus::Running => (LogLevel::Warning, "failed"),
        };
        log_event(
            level,
            "agent-catalog-lookup",
            &[
                ("outcome", LogValue::Token(outcome)),
                ("found", LogValue::Count(self.found)),
                ("missing", LogValue::Count(self.missing)),
                ("unavailable", LogValue::Count(self.unavailable)),
            ],
        );
    }
}

#[derive(Debug)]
struct State {
    entries: Vec<Entry>,
    /// The Start every lookup sends; `None` when the checkable commands exceed the job's bounds,
    /// so every lookup fails.
    start: Option<AgentProbeJobAction>,
    commands: usize,
    worker: Option<(WorkerId, WorkerGeneration)>,
    /// A Worker generation has registered at least once, or somebody had its machine's node reached.
    begun: bool,
    /// The node of its machine is being reached for a refresh.
    reaching: bool,
    lookup: Lookup,
    lookups: u64,
    /// How many lookups in a row left a command unchecked.
    unchecked: usize,
    status: LookupStatus,
    /// The last answer a completed lookup had for each command.
    answers: Option<Vec<AgentProbeResult>>,
    /// One per command: the found mark of a provider whose run was published under the registered
    /// Worker generation.
    ran: Vec<bool>,
    checked_at: Option<u64>,
    owed: Option<Owed>,
    recent: Recent,
    revision: NonZeroU64,
    shown: Shown,
    /// A lookup that ended and the pump has not recorded yet.
    ended: Option<Ended>,
    stopped: bool,
    /// A wake that arrived while the pump was busy, consumed by its next `next`.
    woken: bool,
}

impl State {
    fn new() -> Self {
        let mut commands = Vec::new();
        let mut entries = STARTABLE_AGENT_PROVIDER_IDS
            .iter()
            .filter_map(|id| {
                let agent = StartableAgent::parse(id)?;
                let product_name = AgentReportProvider::from_native_provider_id(id)?.product_name();
                let probe = agent.checkable().then(|| {
                    commands.push(agent.executable().to_owned());
                    commands.len() - 1
                });
                Some(Entry {
                    agent,
                    product_name,
                    probe,
                    other: None,
                })
            })
            .collect::<Vec<_>>();
        for entry in entries.iter_mut().filter(|entry| entry.probe.is_some()) {
            entry.other = entry.agent.other_edition().map(|command| {
                commands.push(command.to_owned());
                (command, commands.len() - 1)
            });
        }
        let count = commands.len();
        let mut state = Self {
            entries,
            start: AgentProbeJobAction::start(commands).ok(),
            commands: count,
            worker: None,
            begun: false,
            reaching: false,
            lookup: Lookup::NoWorker,
            lookups: 0,
            unchecked: 0,
            status: LookupStatus::Running,
            answers: None,
            ran: vec![false; count],
            checked_at: None,
            owed: None,
            recent: Recent::default(),
            revision: NonZeroU64::MIN,
            shown: Shown {
                status: LookupStatus::Running,
                checked_at: None,
                rows: Vec::new(),
                recent: Recent::default(),
            },
            ended: None,
            stopped: false,
            woken: false,
        };
        state.shown = state.shown();
        state
    }

    fn begin(&mut self, worker: WorkerId, generation: WorkerGeneration) {
        if self.stopped {
            return;
        }
        self.worker = Some((worker, generation));
        self.begun = true;
        self.reaching = false;
        self.ran.fill(false);
        self.owed = None;
        self.unchecked = 0;
        self.look();
        self.woken = true;
    }

    /// The pump starts a lookup next.
    fn look(&mut self) {
        self.lookup = Lookup::Due;
        self.status = LookupStatus::Running;
    }

    fn retire(&mut self, generation: WorkerGeneration, now: Instant) {
        if self.worker.is_none_or(|(_, current)| current != generation) {
            return;
        }
        if matches!(self.lookup, Lookup::Due | Lookup::Running(_)) {
            self.end(Ended::unanswered(LookupStatus::Failed), now);
        }
        self.worker = None;
        self.owed = None;
        self.lookup = Lookup::NoWorker;
    }

    fn refresh(&mut self, now: Instant) {
        if let Lookup::Settled { ended, .. } = self.lookup
            && !self.stopped
            && self.worker.is_some()
            && now.saturating_duration_since(ended) >= REFRESH_FLOOR
        {
            self.look();
            self.woken = true;
        }
    }

    /// Whether the machine's node is to be reached, which from then on it is until a Worker of it
    /// registers or it was not reached.
    fn reaches(&mut self) -> bool {
        let reaches = self.worker.is_none() && !self.reaching && !self.stopped;
        if reaches {
            self.reaching = true;
            self.begun = true;
            self.status = LookupStatus::Running;
        }
        reaches
    }

    fn unreached(&mut self) {
        self.reaching = false;
        if self.worker.is_none() {
            self.status = LookupStatus::Failed;
        }
    }

    fn next(&mut self, now: Instant) -> Step {
        self.woken = false;
        loop {
            if self.stopped {
                return Step::Stopped;
            }
            let Some((worker, generation)) = self.worker else {
                return Step::Wait(None);
            };
            if let Some(owed) = self.owed.take() {
                if owed.ticket.generation == generation {
                    return Step::Exchange {
                        ticket: owed.ticket,
                        worker,
                        action: AgentProbeJobAction::Cancel { job_id: owed.job },
                    };
                }
                continue;
            }
            match &mut self.lookup {
                Lookup::NoWorker => return Step::Wait(None),
                Lookup::Settled {
                    again: Some(again), ..
                } if now >= *again => self.look(),
                Lookup::Settled { again, .. } => return Step::Wait(*again),
                Lookup::Due => {
                    self.lookups += 1;
                    let ticket = Ticket {
                        generation,
                        lookup: self.lookups,
                    };
                    let Some(action) = self.start.clone() else {
                        self.end(Ended::unanswered(LookupStatus::Failed), now);
                        continue;
                    };
                    self.lookup = Lookup::Running(Running {
                        ticket,
                        deadline: now + LOOKUP_DEADLINE,
                        phase: Phase::Exchanging { job: None },
                    });
                    return Step::Exchange {
                        ticket,
                        worker,
                        action,
                    };
                }
                Lookup::Running(running) if now >= running.deadline => {
                    self.end(Ended::unanswered(LookupStatus::Failed), now);
                }
                Lookup::Running(running) => match running.phase {
                    Phase::Polling { job, at } if now >= at => {
                        running.phase = Phase::Exchanging { job: Some(job) };
                        return Step::Exchange {
                            ticket: running.ticket,
                            worker,
                            action: AgentProbeJobAction::Poll { job_id: job },
                        };
                    }
                    Phase::Polling { at, .. } => {
                        return Step::Wait(Some(at.min(running.deadline)));
                    }
                    Phase::Exchanging { .. } => return Step::Wait(Some(running.deadline)),
                },
            }
        }
    }

    fn apply(
        &mut self,
        ticket: Ticket,
        result: Option<AgentProbeJobResult>,
        now: Instant,
        unix_ms: u64,
    ) {
        let Lookup::Running(running) = &mut self.lookup else {
            return;
        };
        let Phase::Exchanging { job } = running.phase else {
            return;
        };
        if running.ticket != ticket {
            return;
        }
        let Some(result) = result else {
            self.end(Ended::unanswered(LookupStatus::Failed), now);
            return;
        };
        match (job, result.outcome) {
            (None, Outcome::Start(Start::Accepted)) => {
                running.phase = Phase::Polling {
                    job: result.job_id,
                    at: now + POLL_INTERVAL,
                };
            }
            (Some(job), Outcome::Poll(Poll::Pending)) => {
                running.phase = Phase::Polling {
                    job,
                    at: now + POLL_INTERVAL,
                };
            }
            (Some(_), Outcome::Poll(Poll::Completed { results }))
                if results.len() == self.commands =>
            {
                let ended = Ended::completed(&results);
                self.learn(results);
                self.checked_at = Some(unix_ms);
                self.end(ended, now);
            }
            (None, Outcome::Start(Start::Unsupported)) => {
                self.end(Ended::unanswered(LookupStatus::Unsupported), now);
            }
            _ => self.end(Ended::unanswered(LookupStatus::Failed), now),
        }
    }

    fn awaits(&self, ticket: Ticket, now: Instant) -> bool {
        !self.stopped
            && matches!(&self.lookup, Lookup::Running(running)
                if running.ticket == ticket && now < running.deadline)
    }

    /// Takes a completed lookup's answers; a command it could not check keeps the one before, so
    /// that an Agent does not leave the list while the computer is busy.
    fn learn(&mut self, mut answers: Vec<AgentProbeResult>) {
        for (answer, before) in answers.iter_mut().zip(self.answers.iter().flatten()) {
            if *answer == AgentProbeResult::Unavailable {
                *answer = *before;
            }
        }
        self.answers = Some(answers);
    }

    /// Settles the running lookup as it `ended`; a failed one the Worker had accepted owes it a
    /// Cancel.
    fn end(&mut self, ended: Ended, now: Instant) {
        if ended.status == LookupStatus::Failed
            && let Lookup::Running(Running {
                ticket,
                phase: Phase::Exchanging { job: Some(job) } | Phase::Polling { job, .. },
                ..
            }) = self.lookup
        {
            self.owed = Some(Owed { ticket, job });
        }
        let again = if ended.left_unchecked() {
            let pause = LOOK_AGAIN.get(self.unchecked).copied();
            self.unchecked = self.unchecked.saturating_add(1);
            pause.map(|pause| now + pause)
        } else {
            self.unchecked = 0;
            None
        };
        self.lookup = Lookup::Settled { ended: now, again };
        // The pump wakes to record the ending.
        self.woken = true;
        self.status = ended.status;
        self.ended = Some(ended);
    }

    fn entry(&self, agent: StartableAgent) -> Option<&Entry> {
        self.entries
            .iter()
            .find(|entry| entry.agent.id() == agent.id())
    }

    fn answer(&self, index: usize) -> Option<AgentProbeResult> {
        self.answers.as_ref()?.get(index).copied()
    }

    /// The command a start of `entry` runs, and its position among a lookup's commands when the
    /// catalog can check it.
    fn program(&self, entry: &Entry) -> (&'static str, Option<usize>) {
        let found = |index: usize| matches!(self.answer(index), Some(AgentProbeResult::Found));
        match entry.other {
            Some((command, index)) if found(index) && !entry.probe.is_some_and(found) => {
                (command, Some(index))
            }
            _ => (entry.agent.executable(), entry.probe),
        }
    }

    fn state(&self, entry: &Entry) -> AgentRowState {
        let Some(mark) = entry.probe else {
            return AgentRowState::CantCheck;
        };
        if self.status == LookupStatus::Unsupported {
            return AgentRowState::Unknown;
        }
        if self.ran.get(mark).copied().unwrap_or(false) {
            return AgentRowState::Found;
        }
        match self.program(entry).1.and_then(|index| self.answer(index)) {
            Some(AgentProbeResult::Found) => AgentRowState::Found,
            Some(AgentProbeResult::Missing) => AgentRowState::NotFound,
            Some(AgentProbeResult::Unavailable) => AgentRowState::Unknown,
            None if self.status == LookupStatus::Running => AgentRowState::Checking,
            None => AgentRowState::Unknown,
        }
    }

    fn shown(&self) -> Shown {
        Shown {
            status: self.status,
            checked_at: self.checked_at,
            rows: self
                .entries
                .iter()
                .map(|entry| (self.state(entry), self.program(entry).0))
                .collect(),
            recent: self.recent.clone(),
        }
    }

    fn publish(&mut self) {
        let shown = self.shown();
        if shown != self.shown {
            self.shown = shown;
            self.revision = self.revision.saturating_add(1);
        }
    }

    /// What decides [`AgentCatalog::read`]'s answer: whether there is one, and its revision.
    const fn published(&self) -> (bool, NonZeroU64) {
        (self.begun && !self.stopped, self.revision)
    }

    fn snapshot(&self) -> Option<AgentCatalogSnapshot> {
        if !self.begun || self.stopped {
            return None;
        }
        Some(AgentCatalogSnapshot {
            revision: self.revision,
            // Every platform's Session starts Agents.
            startable: true,
            status: self.shown.status,
            checked_at: self.shown.checked_at,
            recent: self
                .shown
                .recent
                .agents()
                .iter()
                .map(|agent| agent.agent().id())
                .collect(),
            agents: self
                .entries
                .iter()
                .zip(&self.shown.rows)
                .map(|(entry, (state, program))| AgentCatalogRow {
                    provider_id: entry.agent.id(),
                    product_name: entry.product_name,
                    command: std::iter::once(program)
                        .chain(entry.agent.launch_arguments())
                        .copied()
                        .collect::<Vec<_>>()
                        .join(" "),
                    state: *state,
                })
                .collect(),
        })
    }
}
