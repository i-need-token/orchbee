//! Reaches the machine a new terminal runs on when that is not its Workspace's, and chooses the
//! folder it starts in there: the Workspace's folder at the same place under that machine's home,
//! else the same folder when that machine has it, else that home. A terminal of its Workspace's
//! machine reaches nothing here and starts as before. It holds no gate while it reaches a machine
//! or asks its Worker about a folder.

use super::{LocalTerminalService, placement, workspace_directory::validation_identity};
use crate::terminal_coordinator::WorkerPlacement;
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
        let handle = match creation.target.machine() {
            Some(machine) => self
                .reach_node(machine)
                .map_err(super::NodeUnreached::reason)?,
            None => self
                .workers
                .lock()
                .map_err(|_| WorkbenchCommandUnavailableReason::ServerBusy)?
                .request_handle()
                .ok_or(WorkbenchCommandUnavailableReason::NoCompatibleWorker)?,
        };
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
            self.folder_on(&handle, worker, &creation)
        };
        Ok(Some(OtherMachineLaunch {
            machine: creation.target,
            worker_id,
            path,
        }))
    }

    /// The folder a terminal of `creation` starts in on its machine, which `handle` serves as
    /// `worker`: the Workspace's folder at the same place under that machine's home, else the same
    /// folder, whichever that machine has; none for its home.
    fn folder_on(
        &self,
        handle: &WorkerRequestHandle,
        worker: WorkerPlacement,
        creation: &CreationMachine,
    ) -> Option<WorkbenchDirectoryPath> {
        let folder = creation.folder.as_str();
        let moved = self
            .home(&creation.workspace)
            .zip(self.home(&creation.target))
            .and_then(|(from, to)| rehomed(folder, &from, &to));
        moved
            .into_iter()
            .chain(std::iter::once(folder.to_owned()))
            .find(|candidate| folder_available(handle, worker, candidate))
            .and_then(|path| WorkbenchDirectoryPath::parse(&path).ok())
    }

    /// The home folder of the machine `placement` names: this computer's, or the one that machine
    /// last reported to the machine hub.
    fn home(&self, placement: &WorkbenchPlacement) -> Option<String> {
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
        // Only these actions start a terminal in an existing Workspace.
        _ => false,
    }
}

/// Whether the Worker `handle` serves as `worker` finds `path` an available folder.
fn folder_available(handle: &WorkerRequestHandle, worker: WorkerPlacement, path: &str) -> bool {
    let (Some(operation_id), Ok(cwd)) = (validation_identity(), AbsoluteCwd::new(path)) else {
        return false;
    };
    let request = TerminalCwdValidationRequest {
        operation_id,
        worker_id: worker.worker_id,
        worker_generation: worker.generation,
        cwd,
    };
    handle
        .validate_terminal_cwd(request.clone())
        .is_ok_and(|result| {
            result.request == request
                && result.outcome == TerminalCwdValidationOutcome::DirectoryAvailable
        })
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
