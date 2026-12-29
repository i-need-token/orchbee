//! Preflights a Workspace directory update and commits only a matching validated Worker
//! observation under the Workbench grant, and so a change of the machine a Workspace places its
//! terminals on, with the folder found there. It neither probes the directory nor changes an
//! existing terminal's working directory.

use super::SessionCoordinator;
use orchbee_server::{WorkbenchGrant, WorkspaceMachineDirectory, WorkspaceMachinePreflight};
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome,
    WorkbenchCommandResult, WorkbenchCommandUnavailableReason, WorkerId,
};

impl SessionCoordinator {
    pub(crate) fn preflight_workspace_directory(
        &self,
        command: &WorkbenchCommand,
    ) -> Option<WorkbenchCommandResult> {
        let Some(authority) = self.workbench.as_ref() else {
            return Some(unavailable(command));
        };
        let grant = WorkbenchGrant::manage_navigation(authority.session_id().clone())
            .with_directory_association();
        if matches!(&command.action, WorkbenchAction::PanelRelocate { .. }) {
            return authority.preflight_relocation_directory(Some(&grant), command);
        }
        if matches!(command.action, WorkbenchAction::WorkspaceLaunch { .. }) {
            let grant = WorkbenchGrant::manage_navigation_and_terminal_create(
                authority.session_id().clone(),
            )
            .with_directory_association();
            authority.preflight_workspace_launch(Some(&grant), command)
        } else {
            authority.preflight_workspace_directory(Some(&grant), command)
        }
    }

    pub(crate) fn accept_workspace_directory(
        &mut self,
        command: WorkbenchCommand,
        worker: WorkerId,
    ) -> WorkbenchCommandResult {
        if matches!(&command.action, WorkbenchAction::PanelRelocate { .. }) {
            let fallback = unavailable(&command);
            return self
                .execute_terminal_panel_relocate_validated(command, Some(worker))
                .unwrap_or(fallback);
        }
        let Some(authority) = self.workbench.as_mut() else {
            return unavailable(&command);
        };
        let grant = WorkbenchGrant::manage_navigation(authority.session_id().clone())
            .with_directory_association();
        authority.accept_workspace_directory(Some(&grant), command, worker)
    }

    /// What `command`, a `workspace.set-machine`, changes before any machine is reached.
    pub(crate) fn preflight_workspace_machine(
        &self,
        command: &WorkbenchCommand,
    ) -> WorkspaceMachinePreflight {
        let Some(authority) = self.workbench.as_ref() else {
            return WorkspaceMachinePreflight::Answered(Box::new(unavailable(command)));
        };
        let grant = WorkbenchGrant::manage_navigation(authority.session_id().clone())
            .with_directory_association();
        authority.preflight_workspace_machine(Some(&grant), command)
    }

    /// Commits `command`, a `workspace.set-machine`, with the Workspace's new primary Directory.
    pub(crate) fn set_workspace_machine(
        &mut self,
        command: WorkbenchCommand,
        directory: Option<WorkspaceMachineDirectory>,
    ) -> WorkbenchCommandResult {
        let Some(authority) = self.workbench.as_mut() else {
            return unavailable(&command);
        };
        let grant = WorkbenchGrant::manage_navigation(authority.session_id().clone())
            .with_directory_association();
        let workspace_id = match &command.action {
            WorkbenchAction::WorkspaceSetMachine { workspace_id, .. } => Some(workspace_id.clone()),
            _ => None,
        };
        let result = authority.set_workspace_machine(Some(&grant), command, directory);
        // Its first terminal may come to stand in a folder that is called alike on both machines.
        if let WorkbenchCommandOutcome::WorkspacePrimaryDirectoryAccepted { .. } = result.outcome
            && let Some(workspace_id) = workspace_id
        {
            self.followed_directories.remove(&workspace_id);
        }
        result
    }
}

fn unavailable(command: &WorkbenchCommand) -> WorkbenchCommandResult {
    WorkbenchCommandResult {
        protocol_version: ProtocolVersion,
        request_id: command.request_id.clone(),
        outcome: WorkbenchCommandOutcome::Unavailable {
            reason: WorkbenchCommandUnavailableReason::ServiceUnavailable,
        },
    }
}
