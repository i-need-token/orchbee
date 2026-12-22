//! The Server's move turns (`proposals/platform/host-handover.md`, H3 design). While a
//! Worker that adopted its Hosts serves, a thread sends it a move turn every 2 seconds. The binding
//! record is written before and right after every turn, so it names each Host a turn started and
//! each terminal it moved; a Server that ends between turns then leaves no running Host the record
//! lacks, which would block the Session's recovery, and the next turn, which tells the Worker to
//! drop a moved terminal's old copy, finds the record naming the new one. The turns end at `Done`,
//! at a turn the Worker cannot answer, and when the Session stops, after which they never write the
//! record. No terminal that stays behind ends them: a turn that answers `Stopped`, or that a Worker
//! holding the Session for a restart declines, is followed by another, further apart. The Session's
//! `query` reports how the last turn ended and what it waited for.

use std::{
    collections::BTreeMap,
    io,
    sync::{
        Arc, Mutex, Weak,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    thread,
    time::Duration,
};

use orchbee_capability_node_protocol::{
    OperationId, TerminalMoveToken, TerminalMoveTurnOutcome, TerminalMoveTurnRequest,
};

use super::bindings::Writer;
use crate::{
    local_terminal_service::{LocalTerminalService, MovesEnd},
    terminal_coordinator::WorkerPlacement,
    worker_obcn_carrier::{
        WorkerOperationRequest, WorkerOperationResult, WorkerRequestError, WorkerRequestHandle,
    },
};

/// The pause between two turns, and between two attempts to write the record before one.
const SPACING: Duration = Duration::from_secs(2);
/// The pause after a turn that found every terminal left refused for long, each of which the Worker
/// tries again after minutes.
const STOPPED_SPACING: Duration = Duration::from_secs(30);

/// The thread that sends one Worker generation its move turns.
pub(in crate::local_worker_service::managed) struct Turns {
    wake: mpsc::Sender<()>,
    /// Set before the Session's final capture; read under the binding writer's lock, so no turn
    /// writes the record after that capture.
    stopped: Arc<AtomicBool>,
}

impl Turns {
    /// Starts the turns of the Worker `handle` names, which write the binding record of the
    /// Session's Worker `worker` and, where `reports` says so, record what they wait for and how
    /// they end. A thread that cannot start leaves every terminal where it runs.
    pub(super) fn start(
        handle: WorkerRequestHandle,
        terminals: Arc<LocalTerminalService>,
        writer: Arc<Mutex<Writer>>,
        worker: orchbee_workbench_protocol::WorkerId,
        reports: bool,
    ) -> Option<Self> {
        let placement = WorkerPlacement::of(&handle)?;
        let (wake, wait) = mpsc::channel();
        let stopped = Arc::new(AtomicBool::new(false));
        let turns = Turn {
            handle,
            placement,
            terminals,
            writer,
            worker,
            stopped: Arc::clone(&stopped),
            reports,
        };
        thread::Builder::new()
            .name("move-turns".into())
            .spawn(move || turns.run(&wait))
            .ok()?;
        Some(Self { wake, stopped })
    }

    /// Ends the turns: a turn in flight finishes, and none writes the binding record after this.
    pub(super) fn stop(&self) {
        self.stopped.store(true, Ordering::SeqCst);
        let _ = self.wake.send(());
    }
}

impl Drop for Turns {
    fn drop(&mut self) {
        self.stop();
    }
}

struct Turn {
    handle: WorkerRequestHandle,
    placement: WorkerPlacement,
    terminals: Arc<LocalTerminalService>,
    writer: Arc<Mutex<Writer>>,
    worker: orchbee_workbench_protocol::WorkerId,
    stopped: Arc<AtomicBool>,
    /// Whether the Session's `query` reports what these turns wait for and how they end: the
    /// Session's own Worker's do, and a remote node's Worker's do not.
    reports: bool,
}

impl Turn {
    fn run(&self, wait: &mpsc::Receiver<()>) {
        let mut spacing = SPACING;
        loop {
            match wait.recv_timeout(spacing) {
                Ok(()) | Err(mpsc::RecvTimeoutError::Disconnected) => return,
                Err(mpsc::RecvTimeoutError::Timeout) => {}
            }
            spacing = SPACING;
            if self.stopped.load(Ordering::SeqCst) {
                return;
            }
            // A turn may drop a moved terminal's old copy, so a record that waits for a Host, or
            // cannot be written, holds it. Unchanged bytes are not written again.
            match self.record() {
                Some(true) => {}
                Some(false) => continue,
                None => return,
            }
            let Ok(request) = self.request() else {
                continue;
            };
            match self
                .handle
                .request(WorkerOperationRequest::MoveTurn(request))
            {
                Ok(WorkerOperationResult::MoveTurn(result)) => match result.outcome {
                    TerminalMoveTurnOutcome::Moved {
                        terminal_id,
                        from,
                        to,
                    } => {
                        self.answered(None, None);
                        // A binding closed meanwhile keeps nothing to rebind; the turn still
                        // counts, and the Worker drops the old copy at the next.
                        if self
                            .terminals
                            .rebind_moved(self.placement, terminal_id, from, to)
                            .is_err()
                        {
                            return;
                        }
                    }
                    TerminalMoveTurnOutcome::Waiting { reason } => {
                        self.answered(Some(reason), None);
                    }
                    TerminalMoveTurnOutcome::Done => {
                        return self.answered(None, Some(MovesEnd::Settled));
                    }
                    TerminalMoveTurnOutcome::Stopped { step, reason } => {
                        self.answered(None, Some(MovesEnd::Stopped { step, reason }));
                        spacing = STOPPED_SPACING;
                    }
                },
                // A Worker that holds the Session for a restart declines turns until that restart
                // either ends it or is taken back.
                Err(WorkerRequestError::Backpressure | WorkerRequestError::Declined) => {}
                // A lost wire, a replaced generation or an answer of another kind.
                Ok(_) | Err(_) => return self.answered(None, Some(MovesEnd::Settled)),
            }
            // At once, so a Server that ends before the next turn leaves a record naming the Host
            // this turn started and the copy it moved; one that waits now is written before the
            // next turn.
            if self.record().is_none() {
                return;
            }
        }
    }

    /// Records what this turn waited for, when it did, and how it left the moves, unless they go on.
    fn answered(&self, waiting: Option<TerminalMoveToken>, end: Option<MovesEnd>) {
        if self.reports {
            self.terminals.record_moves_waiting(self.placement, waiting);
            self.terminals.record_moves_end(self.placement, end);
        }
    }

    /// Writes the binding record: whether it was written, or `None` once the turns stopped.
    fn record(&self) -> Option<bool> {
        let mut writer = self.writer.lock().ok()?;
        if self.stopped.load(Ordering::SeqCst) {
            return None;
        }
        Some(writer.write_exact(&self.terminals, &self.worker).is_ok())
    }

    fn request(&self) -> io::Result<TerminalMoveTurnRequest> {
        let mut bytes = [0; 16];
        getrandom::fill(&mut bytes).map_err(|error| io::Error::other(error.to_string()))?;
        Ok(TerminalMoveTurnRequest {
            request_id: OperationId::from_bytes(bytes).map_err(io::Error::other)?,
            worker_id: self.placement.worker_id,
            worker_generation: self.placement.generation,
        })
    }
}

/// The move turns of the Session's remote nodes' Workers: on each machine, those of the Worker that
/// serves the node after adopting its Hosts, in place of an earlier generation's. They stop with the
/// Session's own turns before a capture, so none writes the binding record after it, and start again
/// with its saver.
pub(in crate::local_worker_service::managed) struct NodeTurns {
    writer: Arc<Mutex<Writer>>,
    state: Mutex<NodeTurnsState>,
}

#[derive(Default)]
struct NodeTurnsState {
    /// Whether the turns stopped until the saver starts again; none begins meanwhile.
    stopped: bool,
    machines: BTreeMap<String, NodeTurn>,
}

/// What one node Worker's turns start from, and those turns while they run.
struct NodeTurn {
    handle: WorkerRequestHandle,
    terminals: Weak<LocalTerminalService>,
    /// The Session's Worker id, whose binding record the turns write.
    worker: orchbee_workbench_protocol::WorkerId,
    turns: Option<Turns>,
}

impl NodeTurn {
    fn begin(&mut self, writer: &Arc<Mutex<Writer>>) {
        self.turns = self.terminals.upgrade().and_then(|terminals| {
            Turns::start(
                self.handle.clone(),
                terminals,
                Arc::clone(writer),
                self.worker.clone(),
                false,
            )
        });
    }
}

impl NodeTurns {
    pub(super) fn new(writer: Arc<Mutex<Writer>>) -> Self {
        Self {
            writer,
            state: Mutex::default(),
        }
    }

    /// Starts the turns of the node Worker `handle` names, which serves `machine`'s node after
    /// adopting its Hosts, in place of that machine's earlier ones: at once, unless the Session's
    /// turns stopped. `worker` is the Session's Worker id.
    pub(in crate::local_worker_service::managed) fn start(
        &self,
        machine: &str,
        handle: &WorkerRequestHandle,
        terminals: &Arc<LocalTerminalService>,
        worker: orchbee_workbench_protocol::WorkerId,
    ) {
        let Ok(mut state) = self.state.lock() else {
            return;
        };
        let mut turn = NodeTurn {
            handle: handle.clone(),
            terminals: Arc::downgrade(terminals),
            worker,
            turns: None,
        };
        if !state.stopped {
            turn.begin(&self.writer);
        }
        // The earlier generation's turns end as they are replaced.
        state.machines.insert(machine.to_owned(), turn);
    }

    /// Ends every node's turns as [`Turns::stop`] does; none begins until [`Self::resume`].
    pub(super) fn stop(&self) {
        if let Ok(mut state) = self.state.lock() {
            state.stopped = true;
            for turn in state.machines.values_mut() {
                turn.turns = None;
            }
        }
    }

    /// Starts again the turns [`Self::stop`] ended. A generation that no longer serves cannot answer
    /// the first turn, which ends them.
    pub(super) fn resume(&self) {
        if let Ok(mut state) = self.state.lock()
            && std::mem::replace(&mut state.stopped, false)
        {
            for turn in state.machines.values_mut() {
                turn.begin(&self.writer);
            }
        }
    }
}
