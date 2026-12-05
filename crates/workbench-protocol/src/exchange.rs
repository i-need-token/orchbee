//! The values of one Workbench command exchange that a Client builds and settles: a command
//! admitted to one command family, the outcomes its result proves before the Server committed it
//! (`*Precommit`) or once it did (`*Commit`, `*Accepted`), and how a split-ratio change failed. A
//! Client's transport classifies a result into them and keeps every outcome that delivery leaves
//! unknown.

use crate::{
    ClientViewControlReason, LaunchProfileId, TerminalPresentationId, WorkbenchAction,
    WorkbenchCommand, WorkbenchCommandUnavailableReason, WorkbenchDirectoryId, WorkbenchPanelId,
    WorkbenchPanelSlotId, WorkbenchProjectId, WorkbenchRejectionReason, WorkbenchRequestId,
    WorkbenchRevision, WorkbenchSplitId, WorkbenchTabId, WorkbenchTerminalContextId,
    WorkbenchTerminalOutcome, WorkbenchWorkspaceId, WorkerId,
};

#[derive(Debug)]
pub struct WorkbenchTabCreateRequest(WorkbenchCommand);

impl WorkbenchTabCreateRequest {
    /// The command, for the transport that submits it.
    pub fn into_command(self) -> WorkbenchCommand {
        self.0
    }
}

impl TryFrom<WorkbenchCommand> for WorkbenchTabCreateRequest {
    type Error = WorkbenchCommand;

    fn try_from(command: WorkbenchCommand) -> Result<Self, Self::Error> {
        if matches!(command.action, WorkbenchAction::TabCreate { .. }) {
            Ok(Self(command))
        } else {
            Err(command)
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorkbenchTabCreatePrecommit {
    Rejected {
        revision: WorkbenchRevision,
        reason: WorkbenchRejectionReason,
    },
    Denied,
    Unavailable {
        reason: WorkbenchCommandUnavailableReason,
    },
    ProfileUnavailable,
    ProfileAmbiguous {
        candidate_ids: Vec<LaunchProfileId>,
    },
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorkbenchTabCreateCommit {
    Pending {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        presentation_id: TerminalPresentationId,
    },
    Created {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        presentation_id: TerminalPresentationId,
        terminal_outcome: WorkbenchTerminalOutcome,
    },
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkbenchTabCloseAccepted {
    pub close_request_id: WorkbenchRequestId,
    pub terminal_context_id: WorkbenchTerminalContextId,
    pub tab_id: WorkbenchTabId,
    pub accepted_revision: WorkbenchRevision,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorkbenchTabClosePrecommit {
    Denied,
    Rejected {
        revision: WorkbenchRevision,
        reason: WorkbenchRejectionReason,
    },
    Unavailable {
        reason: WorkbenchCommandUnavailableReason,
    },
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkbenchWorkspaceCloseAccepted {
    pub close_request_id: WorkbenchRequestId,
    pub workspace_id: WorkbenchWorkspaceId,
    pub terminal_context_id: WorkbenchTerminalContextId,
    pub accepted_revision: WorkbenchRevision,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkbenchLabelRenameRequest(WorkbenchCommand);

impl WorkbenchLabelRenameRequest {
    pub const fn request_id(&self) -> &WorkbenchRequestId {
        &self.0.request_id
    }

    /// The command, for the transport that submits it.
    pub fn into_command(self) -> WorkbenchCommand {
        self.0
    }
}

impl TryFrom<WorkbenchCommand> for WorkbenchLabelRenameRequest {
    type Error = WorkbenchCommand;
    fn try_from(command: WorkbenchCommand) -> Result<Self, Self::Error> {
        if matches!(
            command.action,
            WorkbenchAction::TabRename { .. } | WorkbenchAction::PanelRename { .. }
        ) {
            Ok(Self(command))
        } else {
            Err(command)
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorkbenchLabelRenamePrecommit {
    Rejected {
        revision: WorkbenchRevision,
        reason: WorkbenchRejectionReason,
    },
    Denied,
    Unavailable {
        reason: WorkbenchCommandUnavailableReason,
    },
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkbenchPanelCloseAccepted {
    pub close_request_id: WorkbenchRequestId,
    pub terminal_context_id: WorkbenchTerminalContextId,
    pub tab_id: WorkbenchTabId,
    pub panel_id: WorkbenchPanelId,
    pub accepted_revision: WorkbenchRevision,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorkbenchPanelClosePrecommit {
    Denied,
    Rejected {
        revision: WorkbenchRevision,
        reason: WorkbenchRejectionReason,
    },
    Unavailable {
        reason: WorkbenchCommandUnavailableReason,
    },
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorkbenchPanelPlacementPrecommit {
    Rejected {
        revision: WorkbenchRevision,
        reason: WorkbenchRejectionReason,
    },
    Denied,
    Unavailable {
        reason: WorkbenchCommandUnavailableReason,
    },
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkbenchPanelPlacementCommit {
    pub revision: WorkbenchRevision,
    pub terminal_context_id: WorkbenchTerminalContextId,
    pub tab_id: WorkbenchTabId,
    pub panel_id: WorkbenchPanelId,
    pub target_panel_id: WorkbenchPanelId,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorkbenchPanelSplitPrecommit {
    Rejected {
        revision: WorkbenchRevision,
        reason: WorkbenchRejectionReason,
    },
    Denied,
    Unavailable {
        reason: WorkbenchCommandUnavailableReason,
    },
    ProfileUnavailable,
    ProfileAmbiguous {
        candidate_ids: Vec<LaunchProfileId>,
    },
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorkbenchPanelSplitCommit {
    Pending {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        new_panel_id: WorkbenchPanelId,
        split_id: WorkbenchSplitId,
        first_slot_id: WorkbenchPanelSlotId,
        second_slot_id: WorkbenchPanelSlotId,
        presentation_id: TerminalPresentationId,
    },
    Created {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        new_panel_id: WorkbenchPanelId,
        split_id: WorkbenchSplitId,
        first_slot_id: WorkbenchPanelSlotId,
        second_slot_id: WorkbenchPanelSlotId,
        presentation_id: TerminalPresentationId,
        terminal_outcome: WorkbenchTerminalOutcome,
    },
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkspaceLaunchCommit {
    pub revision: WorkbenchRevision,
    pub project_id: Option<WorkbenchProjectId>,
    pub workspace_id: WorkbenchWorkspaceId,
    pub directory_id: WorkbenchDirectoryId,
    pub terminal_context_id: WorkbenchTerminalContextId,
    pub tab_id: WorkbenchTabId,
    pub panel_id: WorkbenchPanelId,
    pub presentation_id: TerminalPresentationId,
    /// None is a known committed creation awaiting terminal settlement.
    pub terminal_outcome: Option<WorkbenchTerminalOutcome>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkbenchSetupRequest(WorkbenchCommand);

impl WorkbenchSetupRequest {
    pub const fn request_id(&self) -> &WorkbenchRequestId {
        &self.0.request_id
    }

    pub const fn command(&self) -> &WorkbenchCommand {
        &self.0
    }

    /// The command, for the transport that submits it.
    pub fn into_command(self) -> WorkbenchCommand {
        self.0
    }
}

impl TryFrom<WorkbenchCommand> for WorkbenchSetupRequest {
    type Error = WorkbenchCommand;
    fn try_from(command: WorkbenchCommand) -> Result<Self, Self::Error> {
        if matches!(
            command.action,
            WorkbenchAction::ProjectCreate { .. }
                | WorkbenchAction::ProjectDissolve { .. }
                | WorkbenchAction::ProjectDissolveIfIdle { .. }
                | WorkbenchAction::WorkspaceSetProject { .. }
                | WorkbenchAction::WorkspaceCreateProject { .. }
                | WorkbenchAction::NavigationConfigure { .. }
                | WorkbenchAction::TabsConfigure { .. }
                | WorkbenchAction::ProjectRename { .. }
                | WorkbenchAction::WorkspaceRename { .. }
                | WorkbenchAction::WorkspaceMove { .. }
                | WorkbenchAction::WorkspaceMoveBlock { .. }
                | WorkbenchAction::WorkspaceCreate { .. }
                | WorkbenchAction::WorkspaceLaunch { .. }
                | WorkbenchAction::WorkspacePrimaryDirectoryAccept { .. }
        ) {
            Ok(Self(command))
        } else {
            Err(command)
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorkbenchSetupPrecommit {
    ProfileUnavailable,
    ProfileAmbiguous {
        candidate_ids: Vec<crate::LaunchProfileId>,
    },
    Rejected {
        revision: WorkbenchRevision,
        reason: WorkbenchRejectionReason,
    },
    Denied,
    Unavailable {
        reason: WorkbenchCommandUnavailableReason,
    },
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorkbenchSetupCommit {
    NavigationConfigured {
        revision: WorkbenchRevision,
        unchanged: bool,
    },
    WorkspaceProjectChanged {
        revision: WorkbenchRevision,
        workspace_id: WorkbenchWorkspaceId,
        project_id: Option<WorkbenchProjectId>,
        created: bool,
        unchanged: bool,
    },
    ProjectDissolved {
        revision: WorkbenchRevision,
        project_id: WorkbenchProjectId,
    },
    TabsConfigured {
        revision: WorkbenchRevision,
        group_id: Option<crate::WorkbenchTabGroupId>,
        unchanged: bool,
    },
    WorkspaceLaunched(Box<WorkspaceLaunchCommit>),
    WorkspaceOrder {
        revision: WorkbenchRevision,
        workspace_order: Option<crate::WorkbenchWorkspaceList>,
    },
    // Labels are validated against the original canonical label by the frozen operation owner.
    // These IDs preserve which request target the wire's shared Renamed/Unchanged result names.
    ProjectRenamed {
        revision: WorkbenchRevision,
        project_id: WorkbenchProjectId,
        unchanged: bool,
    },
    WorkspaceRenamed {
        revision: WorkbenchRevision,
        workspace_id: WorkbenchWorkspaceId,
        unchanged: bool,
    },
    // `unchanged`: the Session already had the Project the command named.
    ProjectCreated {
        revision: WorkbenchRevision,
        project_id: WorkbenchProjectId,
        unchanged: bool,
    },
    WorkspaceCreated {
        revision: WorkbenchRevision,
        workspace_id: WorkbenchWorkspaceId,
        terminal_context_id: WorkbenchTerminalContextId,
    },
    WorkspacePrimaryDirectoryAccepted {
        revision: WorkbenchRevision,
        directory_id: WorkbenchDirectoryId,
        worker_id: WorkerId,
    },
}

impl WorkbenchSetupCommit {
    pub const fn revision(&self) -> WorkbenchRevision {
        match self {
            Self::WorkspaceLaunched(commit) => commit.revision,
            Self::WorkspaceOrder { revision, .. }
            | Self::WorkspaceProjectChanged { revision, .. }
            | Self::ProjectDissolved { revision, .. }
            | Self::NavigationConfigured { revision, .. }
            | Self::TabsConfigured { revision, .. }
            | Self::ProjectCreated { revision, .. }
            | Self::ProjectRenamed { revision, .. }
            | Self::WorkspaceRenamed { revision, .. }
            | Self::WorkspaceCreated { revision, .. }
            | Self::WorkspacePrimaryDirectoryAccepted { revision, .. } => *revision,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct SplitRatioFailure {
    pub may_have_committed: bool,
    pub reason: ClientViewControlReason,
}
