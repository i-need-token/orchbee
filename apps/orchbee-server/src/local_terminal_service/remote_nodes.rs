//! The port through which Workspace placement reaches the Session's remote nodes, which the managed
//! Server runs: a launch that names a machine runs on that machine's node, a terminal created in a
//! Workspace there reaches the node first, and the File Bar of a Workspace there runs its process
//! on the node. A Server that runs no nodes refuses such a launch. It
//! does not start a node or choose the machine a launch names. A creation refused because a person
//! disconnected the node's machine says so, so the person learns how to connect it. A Client that
//! removes a saved machine releases it here first, so the Session ends its terminals there. The
//! Session's managed machines follow this computer's version through the same owner, which says
//! how far they are and whether they still hold a move of the Session. A terminal on a node reports
//! its directory as its own machine spells it, so the Server reads it by the rules of the platform
//! that machine's link reported. The binding record names each node that owes a recorded stop by
//! what the nodes know of its machine, and the nodes learn here when the last such stop ended.
//! The nodes also name the machines the Session saves, for a command on another of them.

use super::LocalTerminalService;
use crate::{terminal_coordinator::WorkerPlacement, worker_obcn_carrier::WorkerRequestHandle};
use orchbee_machine_hub_client::PortForward;
use orchbee_machine_protocol::{MachineId, hub::MachineStateName};
use orchbee_workbench_protocol::{
    MachineReleaseOutcome, ProtocolVersion, WorkbenchAction, WorkbenchCommand,
    WorkbenchCommandOutcome, WorkbenchCommandResult, WorkbenchCommandUnavailableReason,
    WorkbenchDirectoryPath, WorkbenchMachineId, WorkbenchMachineReleaseRequest,
    WorkbenchMachineReleaseResult, WorkbenchTerminalContextId, WorkerId,
};
use std::{
    io,
    num::NonZeroU16,
    path::Path,
    sync::Arc,
    time::{Duration, Instant},
};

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

/// A machine the Session saves, as a command on another machine names it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct SavedMachine {
    pub(crate) machine: WorkbenchMachineId,
    /// The name a person gave it.
    pub(crate) label: String,
    /// The state the machine hub last reported; none before it reported one.
    pub(crate) state: Option<MachineStateName>,
    /// The home folder it reported, as its own system spells it.
    pub(crate) home: Option<String>,
}

/// How far one managed machine is in installing the version the Session follows.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum MachineUpdateState {
    /// The hub is about to install it.
    Queued,
    /// The hub is installing it.
    Installing,
    /// It is installed.
    Installed,
    /// The install failed in a way the hub does not try again by itself.
    Failed,
    /// The hub cannot reach the machine now; it installs once the machine comes back.
    Unreachable,
}

impl MachineUpdateState {
    /// The state as the `machine-updates` query extension spells it.
    pub(crate) const fn as_str(self) -> &'static str {
        match self {
            Self::Queued => "queued",
            Self::Installing => "installing",
            Self::Installed => "installed",
            Self::Failed => "failed",
            Self::Unreachable => "unreachable",
        }
    }

    /// Whether a move of the Session may still wait for it: it is queued or installing.
    pub(crate) const fn pending(self) -> bool {
        matches!(self, Self::Queued | Self::Installing)
    }
}

/// How far the Session's managed machines are in installing the version its Server follows: the
/// version, how many are still queued or installing, and each machine's state in machine order.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct MachineUpdates {
    pub(crate) version: String,
    pub(crate) pending: u32,
    pub(crate) machines: Vec<(MachineId, MachineUpdateState)>,
}

/// The path rules a terminal's directory is spelled by: those of the machine its Worker runs on.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) enum TerminalPathRules {
    /// This computer's, whose own host name a POSIX `file:` URI may name.
    #[default]
    ThisComputer,
    /// Another machine's, on Windows.
    Windows,
    /// Another machine's, on macOS or Linux, under a host name this computer does not know.
    Posix,
}

impl TerminalPathRules {
    /// The rules of the platform a machine's link reported: `windows`, `macos` or `linux`; none
    /// for any other.
    pub(crate) fn of_platform(platform: &str) -> Option<Self> {
        match platform {
            "windows" => Some(Self::Windows),
            "macos" | "linux" => Some(Self::Posix),
            _ => None,
        }
    }

    /// `value`, a terminal's OSC 7 report or a process directory, decoded by these rules. Another
    /// POSIX machine's name is not known here, so a `file:` URI naming a host refuses there, and the
    /// root process's directory stands in.
    pub(crate) fn reported(self, value: &str) -> Option<String> {
        match self {
            Self::ThisComputer => orchbee_local_runtime::reported_directory(value),
            Self::Windows => orchbee_local_runtime::windows_reported_directory(value),
            Self::Posix => orchbee_local_runtime::posix_reported_directory(value, || None),
        }
    }

    /// [`Self::reported`] as a Workbench Directory admits it.
    pub(crate) fn directory(self, value: &str) -> Option<WorkbenchDirectoryPath> {
        self.reported(value)
            .and_then(|path| WorkbenchDirectoryPath::parse(&path).ok())
    }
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

    /// The home folder `machine` reported when the Server last asked for it with [`Self::home`];
    /// none before then. It never blocks.
    fn known_home(&self, _machine: &WorkbenchMachineId) -> Option<String> {
        None
    }

    /// The machines the Session saves, by the names a person gave them. It never blocks on one.
    fn saved(&self) -> Vec<SavedMachine> {
        Vec::new()
    }

    /// The path rules of `machine`'s platform, as its link last reported it to the machine hub;
    /// none before it reported one.
    fn path_rules(&self, _machine: &WorkbenchMachineId) -> Option<TerminalPathRules> {
        None
    }

    /// The serving carrier of the Worker of `machine`'s node while one serves now; it starts no
    /// node and connects nothing.
    fn serving(&self, _machine: &WorkbenchMachineId) -> Option<WorkerRequestHandle> {
        None
    }

    /// Carries connections to a port of this computer to `port` of `machine`'s own: to `wanted`,
    /// or unless `exactly` to the next free one when a program here has it. The machine need not
    /// be online. The error is [`io::ErrorKind::NotFound`] for a machine the Session does not keep,
    /// and [`io::ErrorKind::Unsupported`] where this build forwards no port.
    fn forward(
        &self,
        _machine: &WorkbenchMachineId,
        _port: NonZeroU16,
        _wanted: NonZeroU16,
        _exactly: bool,
    ) -> io::Result<PortForward> {
        Err(io::ErrorKind::NotFound.into())
    }

    /// The machine of each node whose Worker id is known, with that id.
    fn node_workers(&self) -> Vec<(WorkbenchMachineId, WorkerId)> {
        Vec::new()
    }

    /// Tells that no recorded stop waits on `worker` any more, so what those stops held back on its
    /// node may start. It never blocks.
    fn stops_ended(&self, _worker: WorkerPlacement) {}

    /// Releases `machine` before a person removes it from the Session: every Presentation that ran
    /// there or would start there again is recorded stopped by the removal, the node's Worker, while
    /// one serves, ends the Session's terminals there and leaves, and nothing reaches the machine
    /// again while this Server runs. Blocks while the Worker ends them.
    fn release(&self, machine: &WorkbenchMachineId) -> MachineReleased;

    /// How far the Session's managed machines are in installing the version it follows, while any
    /// of them has not installed it yet.
    fn machine_updates(&self) -> Option<MachineUpdates> {
        None
    }

    /// Has the Session's managed machines follow `version`, which the store activated and which is
    /// newer than this Server, and waits until the machine hub answered or `settled_by`.
    fn follow(&self, _version: &str, _settled_by: Instant) {}

    /// Whether the managed machines still hold a move of the Session at `now`, as
    /// [`crate::idle_move::machines_wait`] decides for the follow of a version newer than this
    /// Server.
    fn machines_hold(&self, _now: Instant) -> bool {
        false
    }

    /// Records that a move of the Session waited `waited` for the managed machines.
    fn record_move_wait(&self, _waited: Duration) {}
}

impl LocalTerminalService {
    /// Lets placement reach `nodes`, and serves the forwards the generation before this one
    /// recorded through them; the managed Server sets it once, before any Client connects.
    pub(crate) fn configure_remote_nodes(&self, nodes: Arc<dyn RemoteNodes>) {
        if self.remote_nodes.set(Arc::clone(&nodes)).is_ok() {
            let processes = Arc::clone(&self.processes);
            self.port_forwards
                .restore(nodes, move || processes.changed());
        }
    }

    /// The machines the Session saves; none where this Server runs no nodes.
    pub(crate) fn saved_machines(&self) -> Vec<SavedMachine> {
        self.remote_nodes
            .get()
            .map_or_else(Vec::new, |nodes| nodes.saved())
    }

    /// How far the Session's managed machines are in installing the version it follows; none
    /// where this Server runs no nodes.
    pub(crate) fn machine_updates(&self) -> Option<MachineUpdates> {
        self.remote_nodes.get()?.machine_updates()
    }

    /// Has the Session's managed machines follow `version`, newer than this Server, waiting until
    /// the machine hub answered or `settled_by`; nothing where this Server runs no nodes.
    pub(crate) fn follow_version(&self, version: &str, settled_by: Instant) {
        if let Some(nodes) = self.remote_nodes.get() {
            nodes.follow(version, settled_by);
        }
    }

    /// Whether the managed machines still hold a move of the Session at `now`.
    pub(crate) fn machines_hold(&self, now: Instant) -> bool {
        self.remote_nodes
            .get()
            .is_some_and(|nodes| nodes.machines_hold(now))
    }

    /// Records that a move of the Session waited `waited` for the managed machines.
    pub(crate) fn record_move_wait(&self, waited: Duration) {
        if let Some(nodes) = self.remote_nodes.get() {
            nodes.record_move_wait(waited);
        }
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
                if self.port_forwards.release(&request.machine) {
                    self.processes.changed();
                }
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

    /// The path rules of the machine `handle`'s Worker runs on: this computer's for its own Worker,
    /// else those of the platform that node's machine reported; none while they are not known, so
    /// no directory is read by another machine's rules.
    pub(super) fn worker_path_rules(
        &self,
        handle: &WorkerRequestHandle,
    ) -> Option<TerminalPathRules> {
        let machine = self.worker_machine(handle)?;
        match machine {
            None => Some(TerminalPathRules::ThisComputer),
            Some(machine) => self.remote_nodes.get()?.path_rules(&machine),
        }
    }

    /// The home folder of the remote machine whose node `handle`'s Worker serves, as that machine
    /// reported it when the Server last asked; none before then, and for this computer's own
    /// Worker. It never blocks.
    pub(super) fn node_home(&self, handle: &WorkerRequestHandle) -> Option<String> {
        self.remote_nodes
            .get()?
            .known_home(&self.worker_machine(handle)??)
    }

    /// The machine whose node `handle`'s Worker serves, `None` inside for this computer's own;
    /// none while a node's Worker is no longer admitted.
    fn worker_machine(&self, handle: &WorkerRequestHandle) -> Option<Option<WorkbenchMachineId>> {
        let workers = self.workers.lock().ok()?;
        if !workers.addresses_node(handle) {
            return Some(None);
        }
        let machine = workers.node_machine(handle)?;
        WorkbenchMachineId::parse(machine.as_str()).ok().map(Some)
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
