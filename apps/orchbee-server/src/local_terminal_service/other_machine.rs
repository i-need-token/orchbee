//! Reaches the machine a new terminal runs on when that is not its Workspace's, and chooses the
//! folder it starts in there: the Workspace's folder at the same place under that machine's home,
//! else the same folder when that machine has it, else that home. A terminal's change of machine
//! finds its folder by the same rule; a Workspace's finds its own. A terminal of its Workspace's
//! machine reaches nothing here and starts as before. It holds no gate while it reaches a machine
//! or asks its Worker about a folder.

use super::{LocalTerminalService, placement, workspace_directory::validation_identity};
use crate::terminal_coordinator::{LaunchCapture, WorkerPlacement};
use crate::worker_obcn_carrier::WorkerRequestHandle;
use orchbee_capability_node_protocol::{
    AbsoluteCwd, TerminalCwdValidationOutcome, TerminalCwdValidationRequest,
};
use orchbee_server::{CreationMachine, OtherMachineLaunch};
use orchbee_workbench_protocol::{
    WorkbenchAction, WorkbenchCommandUnavailableReason, WorkbenchDirectoryPath, WorkbenchPlacement,
    WorkerId,
};

impl LocalTerminalService {
    /// The other machine `action`'s new terminal runs on, reached, with the folder it starts in
    /// there; none when it runs on its Workspace's machine. Why that machine cannot serve
    /// otherwise. The caller holds neither the registry nor the Session.
    pub(super) fn other_machine(
        &self,
        action: &WorkbenchAction,
    ) -> Result<Option<OtherMachineLaunch>, WorkbenchCommandUnavailableReason> {
        let creation = self
            .coordinator
            .lock()
            .map_err(|_| WorkbenchCommandUnavailableReason::ServerBusy)?
            .creation_machine(action);
        self.reach_other_machine(creation, folder_named(action))
    }

    /// `capture` for the new terminal `action` starts, on the machine that terminal runs on.
    pub(super) fn placed_capture(
        &self,
        action: &WorkbenchAction,
        capture: LaunchCapture,
    ) -> LaunchCapture {
        let target = self
            .coordinator
            .lock()
            .ok()
            .and_then(|coordinator| coordinator.creation_machine(action))
            .map(|creation| creation.target);
        capture.placed_on(target.as_ref().and_then(WorkbenchPlacement::machine))
    }

    /// Reaches the machine `creation` places a new terminal on when that is not its Workspace's,
    /// choosing its folder there unless the launch names its own; none otherwise.
    pub(super) fn reach_other_machine(
        &self,
        creation: Option<CreationMachine>,
        folder_named: bool,
    ) -> Result<Option<OtherMachineLaunch>, WorkbenchCommandUnavailableReason> {
        let Some(creation) = creation.filter(CreationMachine::elsewhere) else {
            return Ok(None);
        };
        let handle = self.reach_placement(&creation.target)?;
        let worker = placement(Some(&handle))
            .ok_or(WorkbenchCommandUnavailableReason::NoCompatibleWorker)?;
        let worker_id = WorkerId::parse(&format!(
            "{:032x}",
            u128::from_be_bytes(worker.worker_id.as_bytes())
        ))
        .map_err(|_| WorkbenchCommandUnavailableReason::NoCompatibleWorker)?;
        let path = if folder_named {
            None
        } else {
            self.folder_moved(
                &handle,
                worker,
                &creation.folder,
                &creation.workspace,
                &creation.target,
            )
        };
        Ok(Some(OtherMachineLaunch {
            machine: creation.target,
            worker_id,
            path,
        }))
    }

    /// The serving carrier of the Worker of the machine `placement` names: its remote node's,
    /// reached first, or this computer's. Why it cannot serve otherwise. The caller holds neither
    /// the registry nor the Session.
    pub(super) fn reach_placement(
        &self,
        placement: &WorkbenchPlacement,
    ) -> Result<WorkerRequestHandle, WorkbenchCommandUnavailableReason> {
        match placement.machine() {
            Some(machine) => self
                .reach_node(machine)
                .map_err(super::NodeUnreached::reason),
            None => self
                .workers
                .lock()
                .map_err(|_| WorkbenchCommandUnavailableReason::ServerBusy)?
                .request_handle()
                .ok_or(WorkbenchCommandUnavailableReason::NoCompatibleWorker),
        }
    }

    /// Gives `then` what [`Self::reach_placement`] would, without waiting here while a node starts:
    /// where none serves yet, `then` runs on a thread of its own once it does or cannot. An error
    /// means that no thread started and `then` never runs.
    pub(super) fn when_reached(
        &self,
        placement: &WorkbenchPlacement,
        then: impl FnOnce(Result<WorkerRequestHandle, WorkbenchCommandUnavailableReason>)
        + Send
        + 'static,
    ) -> std::io::Result<()> {
        let nodes = self.remote_nodes.get();
        let (Some(machine), Some(nodes)) = (placement.machine(), nodes) else {
            then(self.reach_placement(placement));
            return Ok(());
        };
        if let Some(handle) = nodes.serving(machine) {
            then(Ok(handle));
            return Ok(());
        }
        let (machine, nodes) = (machine.clone(), std::sync::Arc::clone(nodes));
        let known = self.machine_worker(&machine);
        std::thread::Builder::new()
            .name("orchbee-reach-machine".into())
            .spawn(move || {
                then(
                    nodes
                        .reach(&machine, known.as_ref())
                        .map_err(super::NodeUnreached::reason),
                );
            })
            .map(drop)
    }

    /// `folder`, a folder on the machine `from` names, as the machine `to` names has it, which
    /// `handle` serves as `worker`: at the same place under `to`'s home, else the same folder,
    /// whichever `to` has; none for neither.
    pub(super) fn folder_moved(
        &self,
        handle: &WorkerRequestHandle,
        worker: WorkerPlacement,
        folder: &WorkbenchDirectoryPath,
        from: &WorkbenchPlacement,
        to: &WorkbenchPlacement,
    ) -> Option<WorkbenchDirectoryPath> {
        let folder = folder.as_str();
        self.moved(folder, from, to)
            .into_iter()
            .chain(std::iter::once(folder.to_owned()))
            .find(|candidate| folder_available(handle, worker, candidate))
            .and_then(|path| WorkbenchDirectoryPath::parse(&path).ok())
    }

    /// `folder`, a folder on the machine `from` names, at the same place under the home of the
    /// machine `to` names; none when either home is unknown or `folder` lies outside `from`'s.
    pub(super) fn moved(
        &self,
        folder: &str,
        from: &WorkbenchPlacement,
        to: &WorkbenchPlacement,
    ) -> Option<String> {
        self.home(from)
            .zip(self.home(to))
            .and_then(|(from, to)| rehomed(folder, &from, &to))
    }

    /// The home folder of the machine `placement` names: this computer's, or the one that machine
    /// last reported to the machine hub.
    pub(super) fn home(&self, placement: &WorkbenchPlacement) -> Option<String> {
        match placement.machine() {
            None => std::env::home_dir().and_then(|home| home.to_str().map(str::to_owned)),
            Some(machine) => self.remote_nodes.get()?.home(machine),
        }
    }
}

/// Whether a creation `action` names the folder its terminal starts in.
fn folder_named(action: &WorkbenchAction) -> bool {
    match action {
        WorkbenchAction::TabCreate { options, .. }
        | WorkbenchAction::PanelSplit { options, .. }
        | WorkbenchAction::PanelCreateTerminal { options, .. } => options.cwd.is_some(),
        WorkbenchAction::PanelStartAgentDraft { draft, .. } => draft.directory.is_some(),
        // Only these actions start a terminal in an existing Workspace.
        _ => false,
    }
}

/// Whether the Worker `handle` serves as `worker` finds `path` an available folder.
pub(super) fn folder_available(
    handle: &WorkerRequestHandle,
    worker: WorkerPlacement,
    path: &str,
) -> bool {
    folder_found(handle, worker, path) == Some(true)
}

/// What the Worker `handle` serves as `worker` says of `path`: whether it is a folder that can be
/// opened there; none where that Worker does not answer or cannot tell, as while a disk stalls.
pub(super) fn folder_found(
    handle: &WorkerRequestHandle,
    worker: WorkerPlacement,
    path: &str,
) -> Option<bool> {
    let (Some(operation_id), Ok(cwd)) = (validation_identity(), AbsoluteCwd::new(path)) else {
        return None;
    };
    let request = TerminalCwdValidationRequest {
        operation_id,
        worker_id: worker.worker_id,
        worker_generation: worker.generation,
        cwd,
    };
    let result = handle.validate_terminal_cwd(request.clone()).ok()?;
    match result.outcome {
        _ if result.request != request => None,
        TerminalCwdValidationOutcome::DirectoryAvailable => Some(true),
        TerminalCwdValidationOutcome::DirectoryMissing
        | TerminalCwdValidationOutcome::NotADirectory
        | TerminalCwdValidationOutcome::DirectoryInaccessible => Some(false),
        TerminalCwdValidationOutcome::WorkerUnavailable => None,
    }
}

/// `folder`, a folder under the home `from`, at the same place under the home `to`, spelled with
/// `to`'s separator; none for a folder outside `from`. A Windows home matches without regard to
/// case.
fn rehomed(folder: &str, from: &str, to: &str) -> Option<String> {
    let parts = |path: &str| -> Vec<String> {
        path.split(['/', '\\'])
            .filter(|part| !part.is_empty())
            .map(str::to_owned)
            .collect()
    };
    let windows = |path: &str| path.contains('\\') || path.as_bytes().get(1) == Some(&b':');
    let (home, inside) = (parts(from), parts(folder));
    let same = |left: &String, right: &String| {
        if windows(from) {
            left.eq_ignore_ascii_case(right)
        } else {
            left == right
        }
    };
    if inside.len() < home.len()
        || !home
            .iter()
            .zip(&inside)
            .all(|(left, right)| same(left, right))
    {
        return None;
    }
    let separator = if windows(to) { '\\' } else { '/' };
    let mut moved = to.trim_end_matches(['/', '\\']).to_owned();
    if moved.is_empty() {
        moved.push(separator);
    }
    for part in &inside[home.len()..] {
        if !moved.ends_with(separator) {
            moved.push(separator);
        }
        moved.push_str(part);
    }
    Some(moved)
}

#[cfg(test)]
mod tests;
