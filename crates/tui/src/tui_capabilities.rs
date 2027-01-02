//! Composition policy for optional host effects. Shared state and protocol operations stay available.

// module-layer: values

use crate::client_actions::ClientAction;

pub use crate::host_capabilities::{Capabilities, Capability};

/// Select the host effect required by this view intent; availability is a separate input.
pub(crate) fn for_action(action: &ClientAction) -> Option<Capability> {
    match action {
        ClientAction::OpenMachines | ClientAction::BrowseMachines => {
            Some(Capability::SavedMachines)
        }
        ClientAction::StartAgent => Some(Capability::AgentLaunch),
        ClientAction::RequestQuickWorkspace
        | ClientAction::RequestWorkspaceCreate
        | ClientAction::RequestWorkspaceAtDirectory
        | ClientAction::RequestProjectQuickWorkspace
        | ClientAction::RequestFirstWorkspace(_)
        // A new Project is empty, and its Workspaces need a folder.
        | ClientAction::RequestProjectCreate => Some(Capability::DirectoryInput),
        ClientAction::RequestWorktreeCreate | ClientAction::RequestWorktreeOpen => {
            Some(Capability::Worktrees)
        }
        _ => None,
    }
}
