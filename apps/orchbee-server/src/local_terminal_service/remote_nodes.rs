//! The port through which Workspace placement reaches the Session's remote nodes, which the managed
//! Server runs: a launch that names a machine runs on that machine's node, a terminal created in a
//! Workspace there reaches the node first, and the File Bar of a Workspace there runs its process
//! on the node. A Server that runs no nodes refuses such a launch. It
//! does not start a node or choose the machine a launch names. A creation refused because a person
//! disconnected the node's machine says so, so the person learns how to connect it. A Client that
//! removes a saved machine releases it here first, so the Session ends its terminals there.

use super::LocalTerminalService;
use crate::worker_obcn_carrier::WorkerRequestHandle;
use orchbee_workbench_protocol::{
    MachineReleaseOutcome, ProtocolVersion, WorkbenchAction, WorkbenchCommand,
    WorkbenchCommandOutcome, WorkbenchCommandResult, WorkbenchCommandUnavailableReason,
    WorkbenchMachineId, WorkbenchMachineReleaseRequest, WorkbenchMachineReleaseResult,
    WorkbenchTerminalContextId, WorkerId,
};
use std::{path::Path, sync::Arc, time::Instant};

/// Why a remote node does not serve.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum NodeUnreached {
    /// A person disconnected its machine, which nothing connects until someone does.
    Disconnected,
    /// It could not be reached or started.
    Unavailable,
}

impl NodeUnreached {
    /// The reason a creation it refuses names: a disconnected machine, or the absence of a Worker
    /// any other node failure reads as.
    pub(crate) const fn reason(self) -> WorkbenchCommandUnavailableReason {
        match self {
            Self::Disconnected => WorkbenchCommandUnavailableReason::MachineDisconnected,
            Self::Unavailable => WorkbenchCommandUnavailableReason::NoCompatibleWorker,
        }
    }
}

/// What a release of one machine did.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct MachineReleased {
    /// The Session's terminals that ran there.
    pub(crate) terminals: u32,
    /// Whether none of the Session's terminals runs there any more.
    pub(crate) ended: bool,
}

/// The Session's remote nodes.
pub(crate) trait RemoteNodes: Send + Sync {
    /// The serving carrier of the Worker of `machine`'s remote node, starting the node when none
    /// serves; `worker` is the id that Worker connects with when the Session's records already
    /// name one for the machine. Blocks while the node starts; why it cannot serve otherwise.
    fn reach(
        &self,
        machine: &WorkbenchMachineId,
        worker: Option<&WorkerId>,
    ) -> Result<WorkerRequestHandle, NodeUnreached>;

    /// Carries the File Bar endpoint at `endpoint` on this computer to `machine`'s node, and names
    /// where a process there dials it; `None` when that fails before `deadline`.
    fn files(
        &self,
        machine: &WorkbenchMachineId,
        endpoint: &Path,
        deadline: Instant,
    ) -> Option<String>;

    /// The home folder `machine` last reported, as its own platform spells it; none when it has
    /// not reported one. Blocks briefly while the machine hub is asked.
    fn home(&self, _machine: &WorkbenchMachineId) -> Option<String> {
        None
    }

    /// The serving carrier of the Worker of `machine`'s node while one serves now; it starts no
    /// node and connects nothing.
    fn serving(&self, _machine: &WorkbenchMachineId) -> Option<WorkerRequestHandle> {
        None
    }

    /// Releases `machine` before a person removes it from the Session: every Presentation that ran
    /// there or would start there again is recorded stopped by the removal, the node's Worker, while
    /// one serves, ends the Session's terminals there and leaves, and nothing reaches the machine
    /// again while this Server runs. Blocks while the Worker ends them.
    fn release(&self, machine: &WorkbenchMachineId) -> MachineReleased;
}

impl LocalTerminalService {
    /// Lets placement reach `nodes`; the managed Server sets it once, before any Client connects.
    pub(crate) fn configure_remote_nodes(&self, nodes: Arc<dyn RemoteNodes>) {
        let _set = self.remote_nodes.set(nodes);
    }

    /// Answers a Client's release of a saved machine before it removes it: `released` with what
    /// the release did, or `unavailable` where this Server runs no nodes. The caller holds neither
    /// the registry nor the Session.
    pub(crate) fn release_machine(
        &self,
        request: &WorkbenchMachineReleaseRequest,
    ) -> WorkbenchMachineReleaseResult {
        let outcome = match self.remote_nodes.get() {
            Some(nodes) => {
                let released = nodes.release(&request.machine);
                MachineReleaseOutcome::Released {
                    terminals: released.terminals,
                    ended: released.ended,
                }
            }
            None => MachineReleaseOutcome::Unavailable {},
        };
        WorkbenchMachineReleaseResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            outcome,
        }
    }

    /// The Worker id the Session's Directories name for `machine`'s remote node; none before the
    /// Session placed anything there, or while the coordinator cannot say.
    pub(crate) fn machine_worker(&self, machine: &WorkbenchMachineId) -> Option<WorkerId> {
        self.coordinator.lock().ok()?.machine_worker(machine)
    }

    /// The serving carrier of `machine`'s node Worker, reached first, or why it cannot serve, which
    /// is unavailable where this Server runs no nodes. The caller holds neither the registry nor
    /// the Session.
    pub(super) fn reach_node(
        &self,
        machine: &WorkbenchMachineId,
    ) -> Result<WorkerRequestHandle, NodeUnreached> {
        let nodes = self.remote_nodes.get().ok_or(NodeUnreached::Unavailable)?;
        let known = self
            .coordinator
            .lock()
            .map_err(|_| NodeUnreached::Unavailable)?
            .machine_worker(machine);
        nodes.reach(machine, known.as_ref())
    }

    /// Reaches the node that serves `command`'s Terminal Context, so the creation finds its Worker
    /// serving, and says why it cannot serve; nothing for a context on this computer. A node that
    /// cannot serve leaves the creation to refuse as it does without a Worker, which
    /// [`answered_unreached`] then words.
    pub(super) fn reach_context_node(&self, command: &WorkbenchCommand) -> Option<NodeUnreached> {
        self.reach_context(super::creation_context(command)?)
    }

    /// Reaches the node that serves the Terminal Context `context`, as [`Self::reach_context_node`]
    /// reaches a creation's, and says why it cannot serve; nothing for a context on this computer.
    pub(super) fn reach_context(
        &self,
        context: &WorkbenchTerminalContextId,
    ) -> Option<NodeUnreached> {
        self.remote_nodes.get()?;
        let machine = match self.coordinator.lock() {
            Ok(coordinator) => coordinator.context_machine(context),
            Err(_) => None,
        };
        self.reach_node(&machine?).err()
    }
}

/// `result` as a creation whose context's node did not serve for `unreached` answers it: a machine
/// a person disconnected names that, so the person learns how to connect it, where the creation
/// would otherwise read `no-compatible-worker` as for any Worker's absence.
pub(super) fn answered_unreached<E>(
    result: Result<WorkbenchCommandResult, E>,
    unreached: Option<NodeUnreached>,
) -> Result<WorkbenchCommandResult, E> {
    let unavailable = |reason| WorkbenchCommandOutcome::Unavailable { reason };
    result.map(|mut result| {
        if let Some(unreached) = unreached
            && result.outcome == unavailable(WorkbenchCommandUnavailableReason::NoCompatibleWorker)
        {
            result.outcome = unavailable(unreached.reason());
        }
        result
    })
}

/// The machine a Workspace launch names, if any; none for this computer.
pub(super) fn launch_machine(command: &WorkbenchCommand) -> Option<&WorkbenchMachineId> {
    match &command.action {
        WorkbenchAction::WorkspaceLaunch { options, .. } => options
            .machine
            .as_ref()
            .and_then(orchbee_workbench_protocol::WorkbenchPlacement::machine),
        _ => None,
    }
}
