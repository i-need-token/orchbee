//! The `workbench.processes` protocol: one reader thread per machine that runs a terminal of the
//! Session, each alive only while somebody looks, and the ends of a service or a process. A
//! reader asks every Terminal Host of its machine for the next sample through the machine's Worker
//! and waits at most until its deadline; no Host is ever asked to wait, so a terminal's input goes
//! ahead of all of it.
//!
//! An end starts from a reading taken after the request: the process is named by its identifier
//! and creation time, which the Host confirms again on the process itself, and what no terminal of
//! the Session runs is never ended.

use super::{LocalTerminalService, terminal_runtime::machine_state};
use crate::{
    session_processes::{
        End, HostTable, Interest, MachineStanding, MachineTable, StopPlan, StopRefusal, Taken,
    },
    terminal_runtime::TerminalRuntimeState,
    worker_obcn_carrier::{
        ExchangeWait, WorkerOperationResult, WorkerRequestError, WorkerRequestHandle,
    },
};
use orchbee_capability_node_protocol::{
    HostEpoch, HostProcessesOperation, HostProcessesOutcome, HostProcessesRequest,
    HostProcessesResult, WorkerGeneration, WorkerId,
};
use orchbee_server::SessionChangeSignal;
use orchbee_terminal_protocol::{
    END_PROCESSES_KIND, EndProcesses, MessageRole, ProcessEnd, ProcessIdentity,
    decode_process_ends, decode_process_page, encode_end_processes, encode_read_processes,
};
use orchbee_workbench_protocol::{
    ProcessReference, ProcessesAction, ProcessesFailure, ProcessesMachineState, ProcessesOutcome,
    ProcessesView, TerminalRuntimeMachineState, WorkbenchPlacement,
};
use std::{
    collections::{BTreeMap, btree_map::Entry},
    sync::Arc,
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

/// How long one turn of a reader waits for its machine's Hosts, which a machine at its limit
/// answers late.
const TURN: Duration = Duration::from_secs(10);
/// How long a request waits for a reading taken after it, of this computer and of a remote machine.
const LOCAL_WAIT: Duration = Duration::from_secs(5);
const REMOTE_WAIT: Duration = Duration::from_secs(10);
/// The wait before a Host that had no newer sample is asked again.
const SAMPLE_PAUSE: Duration = Duration::from_millis(50);
/// The wait before a request the full queue refused goes again.
const ADMISSION_PAUSE: Duration = Duration::from_millis(20);
/// How long an end waits to see its processes gone before it answers that they are ending.
const ENDING: Duration = Duration::from_millis(1500);
/// The most a machine's clock is taken to have moved by the time its sample took to arrive.
const CLOCK_TOLERANCE: i64 = 3_000;
/// 100 ns units from 1601 to 1970.
const UNIX_EPOCH_FILETIME: u64 = 116_444_736_000_000_000;

/// What a reader keeps between turns.
#[derive(Default)]
struct Kept {
    hosts: BTreeMap<HostEpoch, HostTable>,
    /// How far this computer's clock is ahead of the machine's, in milliseconds.
    clock: Option<i64>,
}

/// Why an exchange gave no answer.
enum Unanswered {
    /// The Worker is gone or did not answer in time.
    Unreachable,
    /// The Worker does not serve the exchange.
    Unsupported,
}

impl LocalTerminalService {
    /// Wakes `signal` after every change of what `workbench.processes` reports.
    pub(crate) fn watch_processes(&self, signal: &Arc<SessionChangeSignal>) {
        self.processes.watch(signal);
    }

    /// Keeps what runs in the Session's terminals read until the interest is dropped.
    pub(crate) fn processes_interest(self: &Arc<Self>, others: bool) -> Interest {
        let interest = self.processes.hold(others);
        self.follow_process_machines();
        interest
    }

    /// Ends the readers with the Session; one in an exchange ends by that exchange's deadline.
    pub(crate) fn stop_processes(&self) {
        self.processes.stop();
    }

    /// Carries out `action` of a Client of this Session. A `watch` answers at once from the
    /// latest reading, which its interest keeps coming; everything else waits for a machine and
    /// belongs on a thread that may.
    pub(crate) fn execute_processes(
        self: &Arc<Self>,
        action: &ProcessesAction,
    ) -> ProcessesOutcome {
        match action {
            ProcessesAction::Watch { view, others } => self.processes_outcome(*view, *others),
            ProcessesAction::Read { view, others } => {
                let _interest = self.processes_interest(*others);
                let deadline = Instant::now() + LOCAL_WAIT;
                self.processes.refresh(None, deadline);
                // A rate needs a second reading.
                if *view == ProcessesView::Processes && self.processes.lacks_rates() {
                    self.processes.refresh(None, deadline);
                }
                self.processes_outcome(*view, *others)
            }
            ProcessesAction::StopService {
                machine,
                port,
                process,
                end_terminal,
            } => self.end_processes(machine, *end_terminal, |table| {
                table.stop_service(identity(process), port.get())
            }),
            ProcessesAction::EndProcess {
                machine,
                process,
                end_terminal,
            } => self.end_processes(machine, *end_terminal, |table| {
                table.end_process(identity(process))
            }),
            ProcessesAction::Forward { machine, port } => {
                let forwarded = self
                    .remote_nodes
                    .get()
                    .ok_or(ProcessesFailure::MachineUnreachable)
                    .and_then(|nodes| self.port_forwards.forward(&**nodes, machine, *port));
                match forwarded {
                    Ok(forward) => {
                        self.processes.changed();
                        ProcessesOutcome::Forwarded { forward }
                    }
                    Err(reason) => ProcessesOutcome::Failed { reason },
                }
            }
            ProcessesAction::Unforward { machine, port } => {
                self.port_forwards.unforward(machine, *port);
                self.processes.changed();
                ProcessesOutcome::Unforwarded {}
            }
        }
    }

    fn processes_outcome(&self, view: ProcessesView, others: bool) -> ProcessesOutcome {
        ProcessesOutcome::Current {
            report: self
                .processes
                .report(view, others, self.port_forwards.current()),
        }
    }

    /// Reads this computer and every machine that runs a terminal of the Session.
    fn follow_process_machines(self: &Arc<Self>) {
        let mut machines = vec![WorkbenchPlacement::Local];
        machines.extend(
            self.machine_terminals()
                .into_iter()
                .map(|(machine, _, _)| WorkbenchPlacement::Machine(machine)),
        );
        for reader in self.processes.follow(machines) {
            let service = Arc::downgrade(self);
            let processes = Arc::clone(&self.processes);
            let own = reader.clone();
            let started = thread::Builder::new()
                .name("orchbee-process-reader".into())
                .spawn(move || {
                    let mut kept = Kept::default();
                    while let Some(turn) = processes.begin_turn(&own) {
                        let Some(service) = service.upgrade() else {
                            processes.stop();
                            return;
                        };
                        // The machines the Session runs terminals on change while somebody looks.
                        if own.machine == WorkbenchPlacement::Local {
                            service.follow_process_machines();
                        }
                        let standing = service.read_machine(&own.machine, &mut kept, turn.others);
                        processes.finish_turn(&own, &turn, standing);
                    }
                });
            if started.is_err() {
                self.processes.abandon(&reader);
            }
        }
    }

    /// The carrier of `machine`'s Worker while it serves; nothing is started or connected for it.
    fn process_worker(&self, machine: &WorkbenchPlacement) -> Option<WorkerRequestHandle> {
        match machine {
            WorkbenchPlacement::Local => self.workers.lock().ok()?.request_handle(),
            WorkbenchPlacement::Machine(machine) => self.remote_nodes.get()?.serving(machine),
        }
    }

    /// How a machine that did not answer stands.
    fn process_machine_unreached(&self, machine: &WorkbenchPlacement) -> ProcessesMachineState {
        let reason = match machine {
            WorkbenchPlacement::Local => match self.terminal_runtime.current().state {
                TerminalRuntimeState::GivenUp => TerminalRuntimeMachineState::GivenUp,
                TerminalRuntimeState::Serving | TerminalRuntimeState::Reconnecting => {
                    TerminalRuntimeMachineState::Reconnecting
                }
            },
            WorkbenchPlacement::Machine(machine) => self
                .terminal_runtime
                .machine(machine)
                .map_or(TerminalRuntimeMachineState::Reconnecting, |state| {
                    machine_state(&state)
                }),
        };
        ProcessesMachineState::Unreachable { reason }
    }

    /// Reads one sample of every Host of `machine` that is newer than what `reader` has.
    fn read_machine(
        &self,
        machine: &WorkbenchPlacement,
        reader: &mut Kept,
        others: bool,
    ) -> MachineStanding {
        let Some(handle) = self.process_worker(machine) else {
            return MachineStanding::Unread(self.process_machine_unreached(machine));
        };
        let deadline = Instant::now() + TURN;
        let known = match self.read_hosts(&handle, reader, others, deadline) {
            Ok(known) => known,
            Err(Unanswered::Unsupported) => {
                return MachineStanding::Unread(ProcessesMachineState::Unsupported {});
            }
            Err(Unanswered::Unreachable) => {
                return MachineStanding::Unread(self.process_machine_unreached(machine));
            }
        };
        let Some(terminals) = WorkerId::from_bytes(handle.worker_id().as_bytes())
            .ok()
            .and_then(|worker| self.coordinator.lock().ok()?.process_terminals(worker))
        else {
            return MachineStanding::Unread(self.process_machine_unreached(machine));
        };
        let partial = terminals
            .iter()
            .any(|terminal| !reader.hosts.contains_key(&terminal.host));
        if partial && reader.hosts.is_empty() && known {
            return MachineStanding::Unread(ProcessesMachineState::Unsupported {});
        }
        let ahead = reader.clock_ahead(machine);
        let table = MachineTable::join(&reader.hosts, terminals);
        let report = table.report(machine, |process| {
            unix_milliseconds(process.creation_time).saturating_add_signed(ahead)
        });
        MachineStanding::Read {
            table,
            report,
            partial,
        }
    }

    /// Brings every Host table to a sample newer than it has, and says whether the Worker serves
    /// any Host. One Host reads the programs outside the terminals for the whole machine.
    fn read_hosts(
        &self,
        handle: &WorkerRequestHandle,
        reader: &mut Kept,
        others: bool,
        deadline: Instant,
    ) -> Result<bool, Unanswered> {
        let mut served = false;
        let mut waiting: Vec<Option<HostEpoch>> = reader.hosts.keys().copied().map(Some).collect();
        if waiting.is_empty() {
            waiting.push(None);
        }
        for table in reader.hosts.values_mut() {
            table.abandon();
        }
        let mut wide = None;
        while let Some(epoch) = waiting.pop() {
            loop {
                let covers = others && (wide.is_none() || (wide == epoch && epoch.is_some()));
                let read = epoch
                    .and_then(|epoch| reader.hosts.get(&epoch))
                    .map_or_else(
                        || HostTable::default().next_read(covers),
                        |table| table.next_read(covers),
                    );
                let Ok(payload) = encode_read_processes(&read) else {
                    return Err(Unanswered::Unreachable);
                };
                let result = self.exchange_processes(
                    handle,
                    epoch,
                    HostProcessesOperation::Read,
                    payload,
                    deadline,
                )?;
                served |= !result.hosts.is_empty();
                // Hosts come and go while an update moves terminals between them.
                reader.hosts.retain(|epoch, _| {
                    result
                        .hosts
                        .iter()
                        .any(|host| host.epoch == *epoch && host.reads)
                });
                for host in result.hosts.iter().filter(|host| host.reads) {
                    if let Entry::Vacant(place) = reader.hosts.entry(host.epoch) {
                        place.insert(HostTable::default());
                        if Some(host.epoch) != epoch {
                            waiting.push(Some(host.epoch));
                        }
                    }
                }
                let HostProcessesOutcome::Answered {
                    host_epoch,
                    payload,
                } = result.outcome
                else {
                    break;
                };
                let Some(table) = reader.hosts.get_mut(&host_epoch) else {
                    break;
                };
                // The Host that takes new terminals answered for itself; it needs no second turn.
                waiting.retain(|waiting| *waiting != Some(host_epoch));
                let Ok(page) = decode_process_page(&payload) else {
                    table.abandon();
                    break;
                };
                let time = page.sample.as_ref().map(|sample| sample.time);
                if covers {
                    wide = Some(host_epoch);
                }
                match table.take(page, covers) {
                    Taken::Whole => {
                        if let Some(time) = time {
                            reader.read_clock(time);
                        }
                        break;
                    }
                    Taken::More => {}
                    Taken::Nothing => {
                        if Instant::now() + SAMPLE_PAUSE >= deadline {
                            return Err(Unanswered::Unreachable);
                        }
                        thread::sleep(SAMPLE_PAUSE);
                    }
                }
                if epoch.is_none() {
                    // The rest of this Host's sample is asked of it by name.
                    waiting.push(Some(host_epoch));
                    break;
                }
            }
        }
        Ok(served)
    }

    /// One exchange with a Host of `handle`'s Worker, or with the one that takes new terminals.
    fn exchange_processes(
        &self,
        handle: &WorkerRequestHandle,
        host_epoch: Option<HostEpoch>,
        operation: HostProcessesOperation,
        payload: Vec<u8>,
        deadline: Instant,
    ) -> Result<HostProcessesResult, Unanswered> {
        loop {
            let request = HostProcessesRequest {
                request_id: self
                    .next_viewer_operation()
                    .ok_or(Unanswered::Unreachable)?,
                worker_id: WorkerId::from_bytes(handle.worker_id().as_bytes())
                    .map_err(|_| Unanswered::Unreachable)?,
                worker_generation: WorkerGeneration::new(handle.generation()),
                host_epoch,
                operation,
                payload: payload.clone(),
            };
            let result = match handle.admit_host_processes(request) {
                Ok(pending) => match pending.recv_deadline(deadline) {
                    ExchangeWait::Ready(result) => *result,
                    ExchangeWait::Elapsed => return Err(Unanswered::Unreachable),
                    ExchangeWait::Lost(error) => Err(error),
                },
                Err(error) => Err(error),
            };
            match result {
                Ok(WorkerOperationResult::HostProcesses(result)) => return Ok(result),
                Err(WorkerRequestError::Backpressure)
                    if Instant::now() + ADMISSION_PAUSE < deadline =>
                {
                    thread::sleep(ADMISSION_PAUSE);
                }
                Err(WorkerRequestError::Declined) => return Err(Unanswered::Unsupported),
                Ok(_) | Err(_) => return Err(Unanswered::Unreachable),
            }
        }
    }

    /// Ends what `plan` finds in a reading of `machine` taken after this call.
    fn end_processes(
        self: &Arc<Self>,
        machine: &WorkbenchPlacement,
        end_terminal: bool,
        plan: impl FnOnce(&MachineTable) -> Result<StopPlan, StopRefusal>,
    ) -> ProcessesOutcome {
        let _interest = self.processes_interest(false);
        self.processes
            .refresh(Some(machine), Instant::now() + wait(machine));
        let failed = |reason| ProcessesOutcome::Failed { reason };
        let table = match self.processes.table(machine) {
            Ok(table) => table,
            Err(Some(ProcessesMachineState::Unsupported {})) => {
                return failed(ProcessesFailure::Unsupported);
            }
            Err(_) => return failed(ProcessesFailure::MachineUnreachable),
        };
        let plan = match plan(&table) {
            Ok(plan) if plan.ends_terminal && !end_terminal => {
                return failed(ProcessesFailure::EndsTerminal);
            }
            Ok(plan) => plan,
            Err(StopRefusal::Gone) => return failed(ProcessesFailure::Gone),
            Err(StopRefusal::NotStoppable) => return failed(ProcessesFailure::NotStoppable),
        };
        drop(table);
        let Some(handle) = self.process_worker(machine) else {
            return failed(ProcessesFailure::MachineUnreachable);
        };
        let mut refused = false;
        for end in &plan.ends {
            match self.end_on_host(&handle, end, Instant::now() + wait(machine)) {
                Ok(ends) => refused |= ends.contains(&ProcessEnd::Refused),
                Err(Unanswered::Unsupported) => return failed(ProcessesFailure::Unsupported),
                Err(Unanswered::Unreachable) => {
                    return failed(ProcessesFailure::MachineUnreachable);
                }
            }
        }
        if refused {
            return failed(ProcessesFailure::Refused);
        }
        let ended = || {
            plan.ends
                .iter()
                .flat_map(|end| end.processes.iter().copied())
        };
        let until = Instant::now() + ENDING;
        loop {
            self.processes
                .refresh(Some(machine), until.max(Instant::now() + SAMPLE_PAUSE));
            // A terminal that ended with its program is no longer read at all.
            let runs = self
                .processes
                .table(machine)
                .is_ok_and(|table| table.any_runs(ended()));
            if !runs {
                return ProcessesOutcome::Ended { ending: false };
            }
            if Instant::now() >= until {
                return ProcessesOutcome::Ended { ending: true };
            }
        }
    }

    fn end_on_host(
        &self,
        handle: &WorkerRequestHandle,
        end: &End,
        deadline: Instant,
    ) -> Result<Vec<ProcessEnd>, Unanswered> {
        let payload = encode_end_processes(&EndProcesses {
            owner: end.owner,
            processes: end.processes.clone(),
            force: false,
        })
        .map_err(|_| Unanswered::Unreachable)?;
        let result = self.exchange_processes(
            handle,
            Some(end.host),
            HostProcessesOperation::End,
            payload,
            deadline,
        )?;
        match result.outcome {
            HostProcessesOutcome::Answered { payload, .. } => decode_process_ends(
                END_PROCESSES_KIND,
                MessageRole::Response,
                &payload,
                end.processes.len(),
            )
            .map_err(|_| Unanswered::Unreachable),
            // The terminal is gone, and its processes with it.
            HostProcessesOutcome::Missing => Ok(vec![ProcessEnd::Gone; end.processes.len()]),
            HostProcessesOutcome::Unsupported => Err(Unanswered::Unsupported),
            HostProcessesOutcome::NoHost | HostProcessesOutcome::Failed => {
                Err(Unanswered::Unreachable)
            }
        }
    }
}

impl Kept {
    /// Takes `time`, the machine's clock at a sample that just arrived. The sample is older than
    /// its arrival by the time it travelled, so the difference is kept until the clocks moved.
    fn read_clock(&mut self, time: u64) {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |elapsed| elapsed.as_millis());
        let ahead = i64::try_from(now)
            .unwrap_or(i64::MAX)
            .saturating_sub_unsigned(unix_milliseconds(time));
        if self
            .clock
            .is_none_or(|known| known.abs_diff(ahead) > CLOCK_TOLERANCE.unsigned_abs())
        {
            self.clock = Some(ahead);
        }
    }

    fn clock_ahead(&self, machine: &WorkbenchPlacement) -> i64 {
        match machine {
            WorkbenchPlacement::Local => 0,
            WorkbenchPlacement::Machine(_) => self.clock.unwrap_or(0),
        }
    }
}

const fn identity(process: &ProcessReference) -> ProcessIdentity {
    ProcessIdentity {
        pid: process.pid,
        creation_time: process.created,
    }
}

const fn wait(machine: &WorkbenchPlacement) -> Duration {
    match machine {
        WorkbenchPlacement::Local => LOCAL_WAIT,
        WorkbenchPlacement::Machine(_) => REMOTE_WAIT,
    }
}

/// A creation time as Unix milliseconds, at least 1.
const fn unix_milliseconds(time: u64) -> u64 {
    let milliseconds = time.saturating_sub(UNIX_EPOCH_FILETIME) / 10_000;
    if milliseconds == 0 { 1 } else { milliseconds }
}
