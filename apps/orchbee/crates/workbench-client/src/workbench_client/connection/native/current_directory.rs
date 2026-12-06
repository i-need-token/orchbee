//! Where the Server says a Workspace is working: the directory its first terminal, or the terminal
//! a named Panel shows, stands in, else its own directory. Quick Workspace and Worktree preparation
//! read it as the Web and Desktop Clients do; no Viewer is attached and no process is sampled here.
use super::{CarrierFailure, ClientExecutor, Instant, Result, SessionCarrier, closed};
use orchbee_client_exchange::workbench::CurrentDirectoryError;
use orchbee_workbench_protocol::{
    CurrentDirectoryOutcome, CurrentDirectoryPanel, CurrentDirectoryRequest, ProtocolVersion,
    SessionId, WorkbenchDirectoryPath, WorkbenchWorkspaceId,
};

/// Where a new Workspace beside another starts, and the home of the machine it starts on when the
/// Server names it, which it does only for another machine than this computer.
pub(super) struct BesideDirectory {
    pub(super) directory: WorkbenchDirectoryPath,
    pub(super) home: Option<WorkbenchDirectoryPath>,
}

impl<C: SessionCarrier> ClientExecutor<C> {
    /// The Server's answer for `workspace_id`, about `panel` when one is named, or `None` when it
    /// gives none, such as for a Workspace or Panel closed since the snapshot the caller read.
    pub(super) fn read_current_directory(
        &mut self,
        session_id: &SessionId,
        workspace_id: &WorkbenchWorkspaceId,
        panel: Option<CurrentDirectoryPanel>,
        deadline: Instant,
    ) -> Result<Option<WorkbenchDirectoryPath>> {
        Ok(self
            .read_directory(session_id, workspace_id, panel, false, deadline)?
            .map(|beside| beside.directory))
    }

    /// The same read for a new Workspace beside `workspace_id`, which a Server that serves
    /// `current-directory-home` answers with the home of the machine that Workspace runs on and
    /// with that home where the machine no longer has the folder; another reads as before.
    pub(super) fn read_beside_directory(
        &mut self,
        session_id: &SessionId,
        workspace_id: &WorkbenchWorkspaceId,
        panel: Option<CurrentDirectoryPanel>,
        deadline: Instant,
    ) -> Result<Option<BesideDirectory>> {
        let new_workspace = self
            .carrier
            .server_serves(orchbee_connection_handshake::CURRENT_DIRECTORY_HOME);
        self.read_directory(session_id, workspace_id, panel, new_workspace, deadline)
    }

    fn read_directory(
        &mut self,
        session_id: &SessionId,
        workspace_id: &WorkbenchWorkspaceId,
        panel: Option<CurrentDirectoryPanel>,
        new_workspace: bool,
        deadline: Instant,
    ) -> Result<Option<BesideDirectory>> {
        self.ensure_before(deadline)?;
        let request_id = self
            .mailbox
            .allocate_workbench_request_id()
            .map_err(closed)?;
        let result = match self.carrier.exchanges().current_directory(
            CurrentDirectoryRequest {
                protocol_version: ProtocolVersion,
                request_id,
                session_id: session_id.clone(),
                workspace_id: workspace_id.clone(),
                panel,
                new_workspace,
            },
            deadline,
        ) {
            Ok(result) => result,
            Err(CurrentDirectoryError::Transport) if self.carrier.is_connected() => {
                return Ok(None);
            }
            Err(CurrentDirectoryError::Unavailable | CurrentDirectoryError::Transport) => {
                return Err(CarrierFailure::Transport);
            }
            Err(CurrentDirectoryError::Encoding | CurrentDirectoryError::Protocol) => {
                return Err(CarrierFailure::Protocol);
            }
            Err(CurrentDirectoryError::Timeout) => return Err(CarrierFailure::Deadline),
        };
        Ok(match result.outcome {
            CurrentDirectoryOutcome::Observed { directory, home } => {
                Some(BesideDirectory { directory, home })
            }
            CurrentDirectoryOutcome::Failed { .. } => None,
        })
    }
}
