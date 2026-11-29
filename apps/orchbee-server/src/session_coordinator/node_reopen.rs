//! Prepares and settles the terminals the Session starts again on a remote node once a Worker of
//! that node serves: each Presentation of the node's Workspaces left unbound is reserved a terminal
//! on that Worker and bound to it under the Session gate, as a restore binds one, and its launch
//! settles as a restored one does. While a stop recorded for a terminal of the node still waits,
//! nothing is reopened there, since that terminal may still run and no Presentation names it. It
//! sends nothing to a Worker and never decides when a node serves.

use super::{PostcommitCoordinationError, SessionCoordinator};
use crate::terminal_coordinator::{Completion, CreateInputs, PendingOperation, WorkerPlacement};
use orchbee_client_server_protocol::WorkingDirectory;
use orchbee_server::WorkbenchRestoreTarget;
use orchbee_workbench_protocol::{
    PresentationBinding, TerminalPresentationId, WorkbenchMachineId, WorkbenchTerminalOutcome,
    WorkerId,
};
use std::io;

/// A terminal reserved on a remote node for an unbound Presentation and bound to it, waiting for
/// its dispatch to settle.
pub(crate) struct PendingNodeReopen {
    terminal: Box<PendingOperation>,
    presentation_id: TerminalPresentationId,
    binding: PresentationBinding,
}

impl PendingNodeReopen {
    pub(crate) fn command(&self) -> &orchbee_capability_node_protocol::CapabilityNodeMessage {
        self.terminal.command()
    }

    /// The reserved launch, which the kept output it replays is attached to.
    pub(crate) fn terminal_mut(&mut self) -> &mut PendingOperation {
        &mut self.terminal
    }
}

impl SessionCoordinator {
    /// Each remote node, by its machine and Worker, whose Workspaces keep a Presentation the
    /// Session starts a terminal for there once that node serves.
    pub(crate) fn nodes_to_reopen(&self) -> Vec<(WorkbenchMachineId, WorkerId)> {
        self.workbench
            .as_ref()
            .map(orchbee_server::WorkbenchAuthority::nodes_to_reopen)
            .unwrap_or_default()
    }

    /// The unbound Presentations of the Workspaces the remote node of `worker` serves, each to be
    /// started there again; none while a stop recorded for a terminal of that node still waits.
    pub(crate) fn node_reopen_targets(
        &self,
        worker: orchbee_capability_node_protocol::WorkerId,
    ) -> io::Result<Vec<WorkbenchRestoreTarget>> {
        if self.terminals.holds_recorded_stop(worker) {
            return Ok(Vec::new());
        }
        let owner = WorkerId::parse(&format!("{:032x}", u128::from_be_bytes(worker.as_bytes())))
            .map_err(io::Error::other)?;
        self.workbench
            .as_ref()
            .ok_or_else(|| io::Error::other("Workbench unavailable"))?
            .node_restoration_targets(&owner)
            .map_err(io::Error::other)
    }

    /// Reserves `target`'s terminal on the Worker `inputs` admit it on and binds the still unbound
    /// Presentation to it in one revision; no launch IPC is performed here.
    pub(crate) fn prepare_node_reopen(
        &mut self,
        target: &WorkbenchRestoreTarget,
        inputs: CreateInputs,
        cwd: Option<WorkingDirectory>,
    ) -> io::Result<PendingNodeReopen> {
        if inputs
            .worker()
            .is_some_and(|worker| self.terminals.holds_recorded_stop(worker.worker_id))
        {
            return Err(io::Error::other("a recorded stop still waits on the node"));
        }
        let (terminal, binding, _revision) = self.prepare_restore_binding(target, inputs, cwd)?;
        Ok(PendingNodeReopen {
            terminal,
            presentation_id: target.presentation_id().clone(),
            binding,
        })
    }

    /// Settles a reopened terminal's one launch and records a known failure on its Presentation;
    /// whether the terminal started.
    pub(crate) fn complete_node_reopen(
        &mut self,
        pending: PendingNodeReopen,
        completion: Completion,
        current_worker: Option<WorkerPlacement>,
    ) -> Result<bool, PostcommitCoordinationError> {
        let outcome = self.settle_restored_launch(
            pending.terminal,
            completion,
            current_worker,
            &pending.presentation_id,
            &pending.binding,
        )?;
        Ok(matches!(outcome, WorkbenchTerminalOutcome::Started { .. }))
    }
}
