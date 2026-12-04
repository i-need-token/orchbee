//! Changes the machine a Workspace places its later terminals on. It reaches that machine and
//! finds the Workspace's folder there: the folder the Workspace last used there, else the same
//! place under that machine's home, else the same folder, else that home. A machine it cannot reach
//! now takes the Workspace all the same, at the folder it last used there or the one the known homes
//! suggest, and a terminal created there waits until it connects. It holds no gate while it reaches
//! a machine or asks its Worker about a folder, and every running terminal keeps running where it
//! runs.

use super::{LocalTerminalService, checkpoint::fresh_worker_id, other_machine::folder_available};
use crate::worker_obcn_carrier::WorkerRequestHandle;
use orchbee_server::{
    WorkspaceMachineChange, WorkspaceMachineDirectory, WorkspaceMachinePreflight,
};
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchCommand, WorkbenchCommandOutcome, WorkbenchCommandResult,
    WorkbenchCommandUnavailableReason, WorkbenchDirectoryPath, WorkerId,
};

impl LocalTerminalService {
    /// Executes `command`, a `workspace.set-machine`.
    pub(crate) fn execute_workspace_machine(
        &self,
        command: WorkbenchCommand,
    ) -> WorkbenchCommandResult {
        let change = match self.coordinator.lock() {
            Ok(coordinator) => match coordinator.preflight_workspace_machine(&command) {
                WorkspaceMachinePreflight::Answered(result) => return *result,
                WorkspaceMachinePreflight::Same => None,
                WorkspaceMachinePreflight::Change(change) => Some(change),
            },
            Err(_) => return unavailable(&command, WorkbenchCommandUnavailableReason::ServerBusy),
        };
        let directory = match change
            .map(|change| self.machine_directory(&change))
            .transpose()
        {
            Ok(directory) => directory,
            Err(reason) => return unavailable(&command, reason),
        };
        match self.coordinator.lock() {
            // The Workspace may have changed meanwhile; the commit decides again.
            Ok(mut coordinator) => coordinator.set_workspace_machine(command, directory),
            Err(_) => unavailable(&command, WorkbenchCommandUnavailableReason::ServerBusy),
        }
    }

    /// The primary Directory the Workspace `change` moves takes on the machine it goes to.
    fn machine_directory(
        &self,
        change: &WorkspaceMachineChange,
    ) -> Result<WorkspaceMachineDirectory, WorkbenchCommandUnavailableReason> {
        match self.reach_placement(&change.target) {
            Ok(handle) => self.checked_directory(&handle, change),
            // A machine whose node does not serve now takes the Workspace all the same; this
            // computer's Worker, or a Server that runs no remote nodes, refuses as a creation does.
            Err(_) if change.target.machine().is_some() && self.remote_nodes.get().is_some() => {
                self.unchecked_directory(change)
            }
            Err(reason) => Err(reason),
        }
    }

    /// The Directory on the machine whose Worker `handle` serves: the first folder of the change's
    /// candidates that Worker finds, starting with the one the Workspace last used there.
    fn checked_directory(
        &self,
        handle: &WorkerRequestHandle,
        change: &WorkspaceMachineChange,
    ) -> Result<WorkspaceMachineDirectory, WorkbenchCommandUnavailableReason> {
        let worker = super::placement(Some(handle))
            .ok_or(WorkbenchCommandUnavailableReason::NoCompatibleWorker)?;
        let worker_id = WorkerId::parse(&format!(
            "{:032x}",
            u128::from_be_bytes(worker.worker_id.as_bytes())
        ))
        .map_err(|_| WorkbenchCommandUnavailableReason::NoCompatibleWorker)?;
        let path = change
            .last_folder
            .clone()
            .filter(|folder| folder_available(handle, worker, folder.as_str()))
            .or_else(|| {
                self.folder_moved(
                    handle,
                    worker,
                    &change.folder,
                    &change.current,
                    &change.target,
                )
            })
            .or_else(|| {
                self.home(&change.target)
                    .filter(|home| folder_available(handle, worker, home))
                    .and_then(|home| WorkbenchDirectoryPath::parse(&home).ok())
            })
            .ok_or(WorkbenchCommandUnavailableReason::DirectoryUnavailable)?;
        Ok(WorkspaceMachineDirectory { worker_id, path })
    }

    /// The Directory on a remote machine not reached now: the Worker its node serves through, or
    /// will, and the folder the Workspace last used there, else the folder at the same place under
    /// its home, else that home, else the same folder.
    fn unchecked_directory(
        &self,
        change: &WorkspaceMachineChange,
    ) -> Result<WorkspaceMachineDirectory, WorkbenchCommandUnavailableReason> {
        let machine = change
            .target
            .machine()
            .ok_or(WorkbenchCommandUnavailableReason::NoCompatibleWorker)?;
        let known = self
            .coordinator
            .lock()
            .map_err(|_| WorkbenchCommandUnavailableReason::ServerBusy)?
            .machine_worker(machine);
        // The node's Worker connects with the id the Session's records name for its machine.
        let worker_id = match known {
            Some(worker_id) => worker_id,
            None => fresh_worker_id()
                .and_then(|id| WorkerId::parse(&format!("{id:032x}")).ok())
                .ok_or(WorkbenchCommandUnavailableReason::ServerBusy)?,
        };
        let folder = change.folder.as_str();
        let path = change.last_folder.clone().unwrap_or_else(|| {
            self.moved(folder, &change.current, &change.target)
                .or_else(|| self.home(&change.target))
                .and_then(|path| WorkbenchDirectoryPath::parse(&path).ok())
                .unwrap_or_else(|| change.folder.clone())
        });
        Ok(WorkspaceMachineDirectory { worker_id, path })
    }
}

fn unavailable(
    command: &WorkbenchCommand,
    reason: WorkbenchCommandUnavailableReason,
) -> WorkbenchCommandResult {
    WorkbenchCommandResult {
        protocol_version: ProtocolVersion,
        request_id: command.request_id.clone(),
        outcome: WorkbenchCommandOutcome::Unavailable { reason },
    }
}
