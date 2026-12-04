//! Answers where a Workspace is working: the directory its first terminal, or the terminal a named
//! Panel shows, is in when the read arrives, sampled on the process observer, otherwise the
//! Workspace's own directory. A read for a new Workspace beside one on another machine than this
//! computer also answers that machine's home, which stands in for a folder that machine's node no
//! longer finds.
use super::{LocalTerminalService, other_machine::folder_available, placement};
use orchbee_workbench_protocol::{
    CurrentDirectoryFailure as Failure, CurrentDirectoryOutcome as Outcome,
    CurrentDirectoryRequest, CurrentDirectoryResult, ProtocolVersion, WorkbenchDirectoryPath,
    WorkbenchMachineId,
};

impl LocalTerminalService {
    pub(crate) fn execute_current_directory(
        &self,
        request: CurrentDirectoryRequest,
    ) -> CurrentDirectoryResult {
        let outcome = match self.current_directory(&request) {
            Ok((directory, home)) => Outcome::Observed { directory, home },
            Err(reason) => Outcome::Failed { reason },
        };
        CurrentDirectoryResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            workspace_id: request.workspace_id,
            panel: request.panel,
            outcome,
        }
    }

    fn current_directory(
        &self,
        request: &CurrentDirectoryRequest,
    ) -> Result<(WorkbenchDirectoryPath, Option<WorkbenchDirectoryPath>), Failure> {
        // The sample waits on the observer, which takes the coordinator itself, so the lock ends
        // with this block.
        let (target, primary, machine) = {
            let mut coordinator = self.coordinator.lock().map_err(|_| Failure::Unavailable)?;
            coordinator.current_directory_sources(
                &request.session_id,
                &request.workspace_id,
                request.panel.as_ref(),
            )?
        };
        let directory = target
            .and_then(|target| self.request_current_directory(target))
            .map(|sampled| without_trailing_separator(&sampled))
            .or(primary)
            .ok_or(Failure::Unavailable)?;
        Ok(match machine.filter(|_| request.new_workspace) {
            Some(machine) => self.beside(&machine, directory),
            None => (directory, None),
        })
    }

    /// Where a new Workspace beside one on `machine`, another machine than this computer, starts,
    /// and that machine's home: `directory`, unless the machine's node serves now and its Worker no
    /// longer finds it there, when the home stands in. It starts no node and connects nothing, so
    /// a node that does not serve leaves the launch to check the folder.
    fn beside(
        &self,
        machine: &WorkbenchMachineId,
        directory: WorkbenchDirectoryPath,
    ) -> (WorkbenchDirectoryPath, Option<WorkbenchDirectoryPath>) {
        let Some(nodes) = self.remote_nodes.get() else {
            return (directory, None);
        };
        let Some(home) = nodes
            .home(machine)
            .and_then(|home| WorkbenchDirectoryPath::parse(&home).ok())
        else {
            return (directory, None);
        };
        let gone = nodes.serving(machine).is_some_and(|handle| {
            placement(Some(&handle))
                .is_some_and(|worker| !folder_available(&handle, worker, directory.as_str()))
        });
        (if gone { home.clone() } else { directory }, Some(home))
    }
}

/// A process reports its directory with a trailing separator, which a new Workspace would keep.
fn without_trailing_separator(directory: &WorkbenchDirectoryPath) -> WorkbenchDirectoryPath {
    WorkbenchDirectoryPath::parse(orchbee_server::without_trailing_separator(
        directory.as_str(),
    ))
    .unwrap_or_else(|_| directory.clone())
}
