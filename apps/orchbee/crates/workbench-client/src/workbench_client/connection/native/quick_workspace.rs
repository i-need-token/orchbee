//! Quick Workspace directory defaults under the ordinary bounded refresh lease.
use super::current_directory::BesideDirectory;
use super::{CarrierFailure, ClientExecutor, Result, SessionCarrier, WorkbenchSnapshotOutcome};
use crate::client_context::ClientContextLocation;
use crate::workbench_state::workspace_setup::quick::QuickPreparation;
use orchbee_workbench_protocol::WorkbenchDirectoryPath;

impl<C: SessionCarrier> ClientExecutor<C> {
    /// A folder chosen in the menu, else where the Server says the focused Workspace is working:
    /// the current directory of the terminal the focused Panel shows, or of its first terminal when
    /// a menu row chose the target, else its own directory. Without either, the directory this
    /// Client was launched from. On another machine than this computer the Server also names that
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
        if let Some(directory) = preparation
            .target
            .as_ref()
            .and_then(|target| target.directory())
        {
            return Ok(found(directory));
        }
        if let ClientContextLocation::Workspace { workspace_id, .. } =
            preparation.baseline.location()
        {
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
        }
        if let Some(directory) = preparation.baseline.directory() {
            return Ok(found(&directory.path));
        }
        Ok(launch_directory()
            .map_err(|_| CarrierFailure::Transport)?
            .and_then(|directory| found(&directory)))
    }
}

#[cfg(windows)]
fn launch_directory() -> std::io::Result<Option<WorkbenchDirectoryPath>> {
    // The Client never changes its process directory, so it remains the launch directory.
    Ok(orchbee_local_runtime::normalize_user_path(
        ".",
        |name| std::env::var_os(name),
        std::env::current_dir,
    )
    .ok()
    .and_then(|path| WorkbenchDirectoryPath::parse(&path).ok()))
}

/// The operating system's spelling of the launch directory, as directory startup takes it: on
/// macOS a folder reached through `/tmp` reads `/private/tmp`, as a shell started there reports it.
#[cfg(not(windows))]
fn launch_directory() -> std::io::Result<Option<WorkbenchDirectoryPath>> {
    crate::host_capabilities::admission::require(
        crate::host_capabilities::Capability::DirectoryInput,
    )?;
    // The Client never changes its process directory, so it remains the launch directory.
    Ok(std::env::current_dir()
        .ok()
        .and_then(|path| WorkbenchDirectoryPath::parse(path.to_str()?).ok()))
}
