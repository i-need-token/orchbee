//! Quick Workspace directory defaults under the ordinary bounded refresh lease.
use super::current_directory::BesideDirectory;
use super::{CarrierFailure, ClientExecutor, Result, SessionCarrier, WorkbenchSnapshotOutcome};
use crate::client_context::ClientContextLocation;
use crate::workbench_state::workspace_setup::quick::{QuickPlace, QuickPreparation};
use orchbee_workbench_protocol::WorkbenchDirectoryPath;

impl<C: SessionCarrier> ClientExecutor<C> {
    /// A folder chosen in the menu, else where the Server says that the Workspace it starts beside
    /// is working: for the focused one the current directory of the terminal the focused Panel
    /// shows, for another that of its first terminal, else its own directory. Without either, the
    /// directory this Client was launched from. On another machine than this computer the Server also names that
    /// machine's home, which stands in for a folder the machine no longer has.
    pub(super) fn prepare_quick_cwd(
        &mut self,
        preparation: &QuickPreparation,
        outcome: &WorkbenchSnapshotOutcome,
    ) -> Result<Option<BesideDirectory>> {
        let WorkbenchSnapshotOutcome::Available { snapshot } = outcome else {
            return Ok(None);
        };
        if preparation
            .baseline
            .project_snapshot(snapshot)
            .ok()
            .as_ref()
            != Some(&preparation.baseline)
        {
            return Ok(None);
        }
        let found = |directory: &WorkbenchDirectoryPath| {
            Some(BesideDirectory {
                directory: directory.clone(),
                home: None,
            })
        };
        let place = preparation
            .target
            .as_ref()
            .and_then(|target| target.place());
        let beside = match (place, preparation.baseline.location()) {
            (Some(QuickPlace::Folder(folder)), _) => return Ok(found(&folder.path)),
            (Some(QuickPlace::Beside(workspace)), _) => Some(workspace),
            (None, ClientContextLocation::Workspace { workspace_id, .. }) => Some(workspace_id),
            (None, _) => None,
        };
        if let Some(workspace_id) = beside {
            let (session, panel) = (preparation.baseline.session_id(), preparation.panel.clone());
            let deadline = preparation.deadlines.forward_cutoff();
            let beside = if preparation.machine.is_some() {
                self.read_beside_directory(session, workspace_id, panel, deadline)?
            } else {
                self.read_current_directory(session, workspace_id, panel, deadline)?
                    .and_then(|directory| found(&directory))
            };
            if beside.is_some() {
                return Ok(beside);
            }
            if let Some(directory) = snapshot.navigation.workspace_directory(workspace_id) {
                return Ok(found(&directory.path));
            }
        }
        Ok((self.launch_directory)()
            .map_err(|_| CarrierFailure::Transport)?
            .and_then(|directory| found(&directory)))
    }
}
