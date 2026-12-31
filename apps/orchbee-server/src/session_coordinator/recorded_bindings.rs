//! Joins what the coordinator settled with the Presentation that shows each terminal and the Close
//! in flight on it, as the binding record keeps them, this computer's terminals and each remote
//! node's with the stops recorded there, and gives the cheap observation the checkpoint saver
//! compares to decide when to write that record again. A Server that adopted the Host such a record
//! names joins them back: each terminal the Host kept enters the coordinator and its Presentation
//! shows it again. A remote node's terminals and recorded stops enter the same way under a Worker
//! generation no Worker serves, for the node's next Worker to adopt. It writes nothing and sends
//! nothing to a Worker.

use std::{collections::BTreeMap, io};

use orchbee_capability_node_protocol::{
    AdoptCloseInFlight, LeaseExpiresAtUnixMilliseconds, TerminalId, WorkerGeneration, WorkerId,
};
use orchbee_server::{WorkbenchAuthority, WorkbenchRestoreTarget, WorkbenchTabCloseInFlight};
use orchbee_workbench_protocol::{PortForward, WorkbenchMachineId, WorkbenchRevision};

use super::{SessionCoordinator, presentation_binding};
use crate::{
    binding_record::{
        Capture, RecordedAgent, RecordedConversation, RecordedNode, RecordedNodeStop,
        RecordedStart, RecordedTerminal,
    },
    terminal_coordinator::{LaunchCapture, RecordedBinding, RecordedState, WorkerPlacement},
};

/// Everything the binding record says that can change while the Session runs, short of what a
/// terminal fixed at creation: the Workbench revision covers the Presentations, each settled
/// binding and Close in flight covers the bindings, and the Agent recognitions, starts and opened
/// conversations and the forwarded ports, which the coordinator does not keep, cover themselves.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct BindingObservation {
    revision: Option<WorkbenchRevision>,
    states: Vec<RecordedState>,
    closes: Vec<(
        WorkerId,
        WorkerGeneration,
        TerminalId,
        WorkbenchTabCloseInFlight,
    )>,
    agents: Vec<RecordedAgent>,
    pub(crate) forwards: Vec<PortForward>,
    starts: Vec<RecordedStart>,
    conversations: Vec<RecordedConversation>,
}

impl SessionCoordinator {
    pub(crate) fn binding_observation(&self) -> BindingObservation {
        BindingObservation {
            revision: self
                .workbench
                .as_ref()
                .map(|workbench| workbench.snapshot().revision),
            states: self.terminals.recorded_states(),
            closes: self
                .workbench
                .as_ref()
                .map(WorkbenchAuthority::terminal_tab_closes_in_flight)
                .unwrap_or_default(),
            agents: self.agent_recognitions(),
            forwards: Vec::new(),
            starts: self.agent_starts.recorded(),
            conversations: self.recorded_conversations(),
        }
    }

    /// Each settled binding of the Session Worker `worker_id` that a Presentation shows, with the
    /// Close in flight on it, and the identity the coordinator allocates next; and for each remote
    /// node the Session places a Workspace or terminal on, and each of `nodes` that owes a recorded
    /// stop, the same of its Worker id with each binding holding a recorded stop. Any other binding
    /// no Presentation shows is left out: its terminal was disposed and it stays only for replay.
    pub(crate) fn binding_capture(
        &self,
        worker_id: WorkerId,
        nodes: Vec<(WorkbenchMachineId, orchbee_workbench_protocol::WorkerId)>,
    ) -> Capture {
        let (presentations, closes, mut machines) = match self.workbench.as_ref() {
            Some(workbench) => (
                workbench.bound_presentations(),
                workbench.terminal_tab_closes_in_flight(),
                node_machines(workbench),
            ),
            None => (Vec::new(), Vec::new(), BTreeMap::new()),
        };
        // Once the last Workspace and terminal on a machine closed while it was away, only its
        // recorded stops still name its node.
        for (machine, worker) in nodes {
            if !machines.values().any(|named| *named == machine) {
                machines.entry(worker).or_insert(machine);
            }
        }
        let mut shown = BTreeMap::new();
        for (binding, presentation_id, launch_program) in presentations {
            let (Ok(terminal), Ok(worker)) = (
                u128::from_str_radix(binding.terminal_id.as_str(), 16),
                u128::from_str_radix(binding.worker_id.as_str(), 16),
            ) else {
                continue;
            };
            shown
                .entry((terminal, worker))
                .or_insert((presentation_id, launch_program));
        }
        let recorded = self.terminals.recorded_bindings();
        let terminals_of = |worker_id: WorkerId| -> Vec<RecordedTerminal> {
            let worker = u128::from_be_bytes(worker_id.as_bytes());
            recorded
                .iter()
                .filter(|recorded| !recorded.stop && recorded.worker.worker_id == worker_id)
                .filter_map(|recorded| {
                    let terminal = recorded.binding.terminal_id;
                    let (presentation_id, launch_program) = shown
                        .get(&(u128::from_be_bytes(terminal.as_bytes()), worker))?
                        .clone();
                    let close = closes
                        .iter()
                        .find(|(worker_id, generation, closing, _)| {
                            *worker_id == recorded.worker.worker_id
                                && *generation == recorded.worker.generation
                                && *closing == terminal
                        })
                        .map(|(_, _, _, close)| AdoptCloseInFlight {
                            close_operation_id: close.close_operation_id,
                            attempt_generation: close.attempt_generation,
                            step_ordinal: close.step_ordinal,
                            step_effect_unknown: close.step_effect_unknown,
                        });
                    Some(RecordedTerminal {
                        binding: orchbee_capability_node_protocol::AdoptBinding {
                            close,
                            ..recorded.binding
                        },
                        geometry: recorded.geometry,
                        create_request: recorded.reference.clone(),
                        presentation_id,
                        launch_program,
                        deferred: recorded.deferred,
                        closes_on_exit: recorded.closes_on_exit,
                        profile: recorded.profile_provenance.clone(),
                        launch_selection: recorded.launch_selection.clone(),
                    })
                })
                .collect()
        };
        let nodes = machines
            .into_iter()
            .filter_map(|(worker, machine)| {
                let worker_id = capability_worker(&worker)?;
                let terminals = terminals_of(worker_id);
                let stops: Vec<RecordedNodeStop> = recorded
                    .iter()
                    .filter(|recorded| recorded.stop && recorded.worker.worker_id == worker_id)
                    .map(|recorded| RecordedNodeStop {
                        binding: recorded.binding,
                        geometry: recorded.geometry,
                        create_request: recorded.reference.clone(),
                        deferred: recorded.deferred,
                    })
                    .collect();
                (!terminals.is_empty() || !stops.is_empty()).then_some(RecordedNode {
                    machine,
                    worker_id,
                    terminals,
                    stops,
                })
            })
            .collect();
        Capture {
            worker_id,
            next_identity: self.terminals.next_identity(),
            terminals: terminals_of(worker_id),
            nodes,
            agents: self.agent_recognitions(),
            forwards: Vec::new(),
            starts: self.agent_starts.recorded(),
            conversations: self.recorded_conversations(),
        }
    }
}

/// The machine of each remote node, by the Worker id every Worker of that node connects with.
pub(super) fn node_machines(
    workbench: &WorkbenchAuthority,
) -> BTreeMap<orchbee_workbench_protocol::WorkerId, WorkbenchMachineId> {
    workbench.node_machines()
}

/// `worker` as the capability node protocol names it.
fn capability_worker(worker: &orchbee_workbench_protocol::WorkerId) -> Option<WorkerId> {
    let id = u128::from_str_radix(worker.as_str(), 16).ok()?;
    WorkerId::from_bytes(id.to_be_bytes()).ok()
}

impl SessionCoordinator {
    /// Allocates no identity below `floor` from now on; `None` exhausts the identities.
    pub(crate) fn raise_identity_floor(&mut self, floor: Option<u128>) {
        self.terminals.raise_identity_floor(floor);
    }

    /// Binds `target` again to `terminal`, the recorded terminal the Host kept for it, entered as a
    /// settled binding of `worker`, the generation that adopted that Host; one the Host's inventory
    /// lacked, `missing`, binds unavailable. Nothing launches, and the Presentation keeps its
    /// retained Agent reference, which later captures carry until a sample settles what runs there.
    /// `capture`, the Session's launch settings, helps tell what a later restart starts for it. Only
    /// used while this entire coordinator is unpublished.
    pub(crate) fn adopt_recorded_terminal(
        &mut self,
        target: &WorkbenchRestoreTarget,
        terminal: &RecordedTerminal,
        missing: bool,
        worker: WorkerPlacement,
        expiry: LeaseExpiresAtUnixMilliseconds,
        capture: &LaunchCapture,
    ) -> io::Result<()> {
        let workbench = self
            .workbench
            .as_mut()
            .ok_or_else(|| io::Error::other("Workbench unavailable"))?;
        let recorded = terminal.recorded_binding(worker);
        let restart_program = recorded.restart_program(capture, target.restored_program());
        let authorization = self
            .terminals
            .import_recorded(&recorded, missing, worker, expiry, restart_program)
            .ok_or_else(|| io::Error::other("recorded terminal import unavailable"))?;
        let binding = presentation_binding(authorization)
            .ok_or_else(|| io::Error::other("recorded terminal binding unavailable"))?;
        workbench
            .prepare_restored_terminal(target, binding.clone(), terminal.launch_program.clone())
            .map_err(io::Error::other)?
            .commit();
        self.adopt_agent_reference(&binding);
        Ok(())
    }

    /// Enters `binding`, a remote node's terminal whose Close recorded its stop while no Worker of
    /// the node served it, as a binding of `worker`, a generation no Worker serves, still holding
    /// that stop, so the node's next Worker carries it out. No Presentation shows it. Only used while
    /// this entire coordinator is unpublished.
    pub(crate) fn adopt_recorded_stop(
        &mut self,
        binding: &RecordedBinding,
        worker: WorkerPlacement,
        expiry: LeaseExpiresAtUnixMilliseconds,
    ) -> io::Result<()> {
        self.terminals
            .import_recorded(binding, false, worker, expiry, None)
            .map(drop)
            .ok_or_else(|| io::Error::other("recorded stop import unavailable"))
    }
}
