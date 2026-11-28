//! The port through which Workspace placement reaches the Session's remote nodes, which the managed
//! Server runs: a launch that names a machine runs on that machine's node, and a terminal created in
//! a Workspace there reaches the node first. A Server that runs no nodes refuses such a launch. It
//! does not start a node or choose the machine a launch names.

use super::LocalTerminalService;
use crate::worker_obcn_carrier::WorkerRequestHandle;
use orchbee_workbench_protocol::{WorkbenchAction, WorkbenchCommand, WorkbenchMachineId, WorkerId};
use std::sync::Arc;

/// The Session's remote nodes.
pub(crate) trait RemoteNodes: Send + Sync {
    /// The serving carrier of the Worker of `machine`'s remote node, starting the node when none
    /// serves; `worker` is the id that Worker connects with when the Session's records already
    /// name one for the machine. Blocks while the node starts; `None` when it cannot serve.
    fn reach(
        &self,
        machine: &WorkbenchMachineId,
        worker: Option<&WorkerId>,
    ) -> Option<WorkerRequestHandle>;
}

impl LocalTerminalService {
    /// Lets placement reach `nodes`; the managed Server sets it once, before any Client connects.
    pub(crate) fn configure_remote_nodes(&self, nodes: Arc<dyn RemoteNodes>) {
        let _set = self.remote_nodes.set(nodes);
    }

    /// The serving carrier of `machine`'s node Worker, reached first; none where this Server runs
    /// no nodes or the node cannot serve. The caller holds neither the registry nor the Session.
    pub(super) fn reach_node(&self, machine: &WorkbenchMachineId) -> Option<WorkerRequestHandle> {
        let nodes = self.remote_nodes.get()?;
        let known = self.coordinator.lock().ok()?.machine_worker(machine);
        nodes.reach(machine, known.as_ref())
    }

    /// Reaches the node that serves `command`'s Terminal Context, so the creation finds its Worker
    /// serving; nothing for a context on this computer. A node that cannot serve leaves the
    /// creation to refuse as it does without a Worker.
    pub(super) fn reach_context_node(&self, command: &WorkbenchCommand) {
        let (WorkbenchAction::TabCreate {
            terminal_context_id,
            ..
        }
        | WorkbenchAction::PanelSplit {
            terminal_context_id,
            ..
        }
        | WorkbenchAction::PanelCreateTerminal {
            terminal_context_id,
            ..
        }
        | WorkbenchAction::PanelRestoreTerminal {
            terminal_context_id,
            ..
        }) = &command.action
        else {
            return;
        };
        if self.remote_nodes.get().is_none() {
            return;
        }
        let machine = match self.coordinator.lock() {
            Ok(coordinator) => coordinator.context_machine(terminal_context_id),
            Err(_) => None,
        };
        if let Some(machine) = machine {
            let _reached = self.reach_node(&machine);
        }
    }
}

/// The machine a Workspace launch names, if any.
pub(super) fn launch_machine(command: &WorkbenchCommand) -> Option<&WorkbenchMachineId> {
    match &command.action {
        WorkbenchAction::WorkspaceLaunch { options, .. } => options.machine.as_ref(),
        _ => None,
    }
}
