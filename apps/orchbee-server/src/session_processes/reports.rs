//! The latest reading of each machine the Session runs terminals on, and who still looks. One
//! reader per machine takes turns here: it reads while an [`Interest`] is held, out of turn when a
//! request needs a reading taken after it, and not at all ten seconds after the last interest
//! went. A machine that cannot be read keeps what it last listed.
//!
//! Lock order: a leaf; no other lock is taken while it is held, and watchers are woken after it is
//! released.

use super::machine_table::MachineTable;
use orchbee_server::{SessionChangeSignal, SessionChangeSource};
use orchbee_workbench_protocol::{
    ListedPortHolder, ListedService, MAXIMUM_LISTED_PORT_HOLDERS, MAXIMUM_LISTED_PROCESSES,
    MAXIMUM_LISTED_SERVICES, MAXIMUM_PROCESSES_MACHINES, PortForward, ProcessesMachine,
    ProcessesMachineState, ProcessesReport, ProcessesView, TerminalProcesses, WorkbenchPlacement,
};
use std::{
    collections::BTreeMap,
    sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};

/// The time from one reading of a machine to the next while somebody looks.
const INTERVAL: Duration = Duration::from_secs(2);
/// How long the readers stay after the last interest, so a page shown again goes on where it was.
const LINGER: Duration = Duration::from_secs(10);

/// What one reading of a machine lists.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct MachineReport {
    pub(super) services: Vec<ListedService>,
    /// The ports of the Session's programs that are no service and, with `covers_others`, those of
    /// every other program.
    pub(super) holders: Vec<ListedPortHolder>,
    pub(super) covers_others: bool,
    pub(super) terminals: Vec<TerminalProcesses>,
    /// Whether it lists everything it found.
    pub(super) complete: bool,
}

/// How a turn of a machine's reader ended.
pub(crate) enum MachineStanding {
    Read {
        table: MachineTable,
        report: MachineReport,
        /// Whether a terminal an older Host holds is left out.
        partial: bool,
    },
    /// Nothing of it could be read, and why.
    Unread(ProcessesMachineState),
}

#[derive(Debug)]
struct Machine {
    state: ProcessesMachineState,
    partial: bool,
    report: Arc<MachineReport>,
    table: Option<Arc<MachineTable>>,
    /// The reader that reads it, by the number [`SessionProcesses::follow`] gave it.
    reader: Option<u64>,
    /// The readings asked for out of turn, and the last of them a finished turn began after.
    asked: u64,
    answered: u64,
    due: Option<Instant>,
}

impl Machine {
    fn new() -> Self {
        Self {
            state: ProcessesMachineState::Reading {},
            partial: false,
            report: Arc::default(),
            table: None,
            reader: None,
            asked: 0,
            answered: 0,
            due: None,
        }
    }
}

impl std::fmt::Debug for MachineTable {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("MachineTable")
            .finish_non_exhaustive()
    }
}

#[derive(Debug, Default)]
struct State {
    stopping: bool,
    /// Whether each interest wants the programs outside the terminals.
    interests: BTreeMap<u64, bool>,
    next_interest: u64,
    next_reader: u64,
    unheld_since: Option<Instant>,
    machines: BTreeMap<WorkbenchPlacement, Machine>,
}

impl State {
    /// The machine `reader` still reads.
    fn of(&mut self, reader: &Reader) -> Option<&mut Machine> {
        self.machines
            .get_mut(&reader.machine)
            .filter(|listed| listed.reader == Some(reader.number))
    }
}

#[derive(Debug, Default)]
pub(crate) struct SessionProcesses {
    state: Mutex<State>,
    changed: Condvar,
    watchers: SessionChangeSource,
}

/// Keeps the readers going until it is dropped.
#[derive(Debug)]
pub(crate) struct Interest {
    processes: Arc<SessionProcesses>,
    identity: u64,
}

impl Drop for Interest {
    fn drop(&mut self) {
        let mut state = self.processes.lock();
        state.interests.remove(&self.identity);
        if state.interests.is_empty() {
            state.unheld_since = Some(Instant::now());
        }
        drop(state);
        self.processes.changed.notify_all();
    }
}

/// The one reader of a machine, for the thread that runs it.
#[derive(Clone, Debug)]
pub(crate) struct Reader {
    pub(crate) machine: WorkbenchPlacement,
    number: u64,
}

/// One turn of a reader.
pub(crate) struct Turn {
    asked: u64,
    /// Whether to read the ports of programs outside the terminals.
    pub(crate) others: bool,
}

impl SessionProcesses {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Wakes `signal` after every change of a report.
    pub(crate) fn watch(&self, signal: &Arc<SessionChangeSignal>) {
        self.watchers.watch(signal);
    }

    /// Wakes every watcher after something else a report shows changed.
    pub(crate) fn changed(&self) {
        self.watchers.notify_processes();
    }

    pub(crate) fn hold(self: &Arc<Self>, others: bool) -> Interest {
        let mut state = self.lock();
        let identity = state.next_interest;
        state.next_interest += 1;
        let widens = others && !state.interests.values().any(|others| *others);
        state.interests.insert(identity, others);
        state.unheld_since = None;
        if widens {
            // The next turn covers what nobody asked for so far.
            for machine in state.machines.values_mut() {
                machine.due = None;
            }
        }
        drop(state);
        self.changed.notify_all();
        Interest {
            processes: Arc::clone(self),
            identity,
        }
    }

    /// Lists exactly `machines`, and gives the readers the caller starts now.
    pub(crate) fn follow(&self, machines: Vec<WorkbenchPlacement>) -> Vec<Reader> {
        let mut guard = self.lock();
        let state = &mut *guard;
        if state.stopping {
            return Vec::new();
        }
        let before = state.machines.len();
        state
            .machines
            .retain(|machine, _| machines.contains(machine));
        let mut changed = state.machines.len() != before;
        let mut readers = Vec::new();
        for machine in machines.into_iter().take(MAXIMUM_PROCESSES_MACHINES) {
            let listed = state.machines.entry(machine.clone()).or_insert_with(|| {
                changed = true;
                Machine::new()
            });
            if listed.reader.is_none() {
                let number = state.next_reader;
                state.next_reader += 1;
                listed.reader = Some(number);
                listed.due = None;
                readers.push(Reader { machine, number });
            }
        }
        drop(guard);
        self.changed.notify_all();
        if changed {
            self.changed();
        }
        readers
    }

    /// Lets go of `reader`, whose thread did not start; the next [`Self::follow`] gives another.
    pub(crate) fn abandon(&self, reader: &Reader) {
        let mut state = self.lock();
        if let Some(listed) = state.of(reader) {
            listed.reader = None;
            listed.answered = listed.asked;
        }
        drop(state);
        self.changed.notify_all();
    }

    /// Waits for `reader`'s next turn; none when it ends, and its thread with it.
    pub(crate) fn begin_turn(&self, reader: &Reader) -> Option<Turn> {
        let mut state = self.lock();
        loop {
            let now = Instant::now();
            let ends = state
                .unheld_since
                .map(|since| since + LINGER)
                .filter(|_| state.interests.is_empty());
            let others = state.interests.values().any(|others| *others);
            let held = !state.interests.is_empty();
            let stopping = state.stopping || ends.is_some_and(|ends| ends <= now);
            let listed = state.of(reader)?;
            if stopping {
                if reader.machine == WorkbenchPlacement::Local {
                    state.machines.remove(&reader.machine);
                } else {
                    // A remote machine may not answer when somebody looks again, and what it
                    // listed last still tells what ran there.
                    listed.reader = None;
                    listed.table = None;
                    listed.answered = listed.asked;
                    listed.state = ProcessesMachineState::Reading {};
                }
                drop(state);
                self.changed.notify_all();
                return None;
            }
            if listed.asked > listed.answered || (held && listed.due.is_none_or(|due| due <= now)) {
                return Some(Turn {
                    asked: listed.asked,
                    others,
                });
            }
            let until = [ends, listed.due.filter(|_| held)]
                .into_iter()
                .flatten()
                .min()
                .map_or(LINGER, |until| until.saturating_duration_since(now));
            state = self
                .changed
                .wait_timeout(state, until)
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        }
    }

    /// Records what `turn` read.
    pub(crate) fn finish_turn(&self, reader: &Reader, turn: &Turn, standing: MachineStanding) {
        let mut state = self.lock();
        let Some(listed) = state.of(reader) else {
            return;
        };
        listed.answered = turn.asked;
        listed.due = Some(Instant::now() + INTERVAL);
        let changed = match standing {
            MachineStanding::Read {
                table,
                report,
                partial,
            } => {
                let current = ProcessesMachineState::Current {};
                let changed = listed.state != current
                    || listed.partial != partial
                    || *listed.report != report;
                listed.state = current;
                listed.partial = partial;
                if changed {
                    listed.report = Arc::new(report);
                }
                listed.table = Some(Arc::new(table));
                changed
            }
            MachineStanding::Unread(unread) => {
                listed.table = None;
                let changed = listed.state != unread;
                listed.state = unread;
                changed
            }
        };
        drop(state);
        self.changed.notify_all();
        if changed {
            self.changed();
        }
    }

    /// Waits until a turn that began after this call read `machine`, or every machine, or until
    /// `deadline`.
    pub(crate) fn refresh(&self, machine: Option<&WorkbenchPlacement>, deadline: Instant) {
        let mut state = self.lock();
        let goals: Vec<(WorkbenchPlacement, u64)> = state
            .machines
            .iter_mut()
            .filter(|(listed, _)| machine.is_none_or(|machine| machine == *listed))
            .map(|(listed, entry)| {
                entry.asked += 1;
                (listed.clone(), entry.asked)
            })
            .collect();
        self.changed.notify_all();
        loop {
            let waits = !state.stopping
                && goals.iter().any(|(machine, goal)| {
                    state
                        .machines
                        .get(machine)
                        .is_some_and(|listed| listed.reader.is_some() && listed.answered < *goal)
                });
            let left = deadline.saturating_duration_since(Instant::now());
            if !waits || left.is_zero() {
                return;
            }
            state = self
                .changed
                .wait_timeout(state, left)
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        }
    }

    /// The latest reading of `machine` to plan an end from, or how the machine stands without one.
    pub(crate) fn table(
        &self,
        machine: &WorkbenchPlacement,
    ) -> Result<Arc<MachineTable>, Option<ProcessesMachineState>> {
        let state = self.lock();
        let listed = state.machines.get(machine).ok_or(None)?;
        listed
            .table
            .clone()
            .ok_or_else(|| Some(listed.state.clone()))
    }

    /// Whether some machine that can be read has no processor rates yet.
    pub(crate) fn lacks_rates(&self) -> bool {
        self.lock()
            .machines
            .values()
            .any(|listed| listed.table.as_ref().is_some_and(|table| !table.rated))
    }

    /// Ends every reader; nothing is read again.
    pub(crate) fn stop(&self) {
        self.lock().stopping = true;
        self.changed.notify_all();
    }

    /// The report of `view`, with `forwards` and, for `others`, the holders of a port that are no
    /// service.
    pub(crate) fn report(
        &self,
        view: ProcessesView,
        others: bool,
        forwards: Vec<PortForward>,
    ) -> ProcessesReport {
        let state = self.lock();
        let mut machines = Vec::with_capacity(state.machines.len());
        let mut services = Vec::new();
        let mut holders = Vec::new();
        let mut terminals: Vec<TerminalProcesses> = Vec::new();
        let mut processes = 0;
        for (machine, listed) in &state.machines {
            let report = &listed.report;
            let mut partial = listed.partial || !report.complete;
            match view {
                ProcessesView::Ports => {
                    partial |= extend(&mut services, &report.services, MAXIMUM_LISTED_SERVICES);
                    if others {
                        partial |=
                            extend(&mut holders, &report.holders, MAXIMUM_LISTED_PORT_HOLDERS);
                    }
                }
                ProcessesView::Processes => {
                    for terminal in &report.terminals {
                        processes += terminal.processes.len();
                        if processes > MAXIMUM_LISTED_PROCESSES {
                            partial = true;
                            break;
                        }
                        terminals.push(terminal.clone());
                    }
                }
            }
            machines.push(ProcessesMachine {
                machine: machine.clone(),
                // Until a turn covers what an interest just asked for, its reading is not whole.
                state: if others
                    && view == ProcessesView::Ports
                    && !report.covers_others
                    && listed.state == (ProcessesMachineState::Current {})
                {
                    ProcessesMachineState::Reading {}
                } else {
                    listed.state.clone()
                },
                partial,
            });
        }
        match view {
            ProcessesView::Ports => ProcessesReport::Ports {
                machines,
                services,
                forwards,
                others: others.then_some(holders),
            },
            ProcessesView::Processes => ProcessesReport::Processes {
                machines,
                terminals,
            },
        }
    }
}

/// Adds as much of `more` as `maximum` leaves room for, and says whether some was left out.
fn extend<Row: Clone>(rows: &mut Vec<Row>, more: &[Row], maximum: usize) -> bool {
    let room = maximum - rows.len();
    rows.extend(more.iter().take(room).cloned());
    more.len() > room
}
