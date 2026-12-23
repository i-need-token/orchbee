//! Application-private Client Connection transport for the Orchbee native application.

mod local_client;

pub use local_client::{
    LocalClient, LocalClientConnectError, LocalClientOrigin, LocalClientShutdown,
    LocalOperationClock, OutcomeUnknownReason, ResultKind, SubmissionError, exchange_wake_fault,
    exchange_wake_ready,
};

pub mod agent {
    pub use orchbee_client_exchange::agent::{
        AgentExchangeError, AgentExchangeFailure, AgentReadOperation,
    };
}

pub mod cancellation {
    pub use crate::local_client::cancellation::{Cancellation, OwnedCancellation};
}

pub mod multiplex {
    pub use crate::local_client::multiplex::{
        StreamEvent, Subscription, ViewerReadyWatch, terminal_failure,
    };
}

pub mod subscription {
    pub use crate::local_client::subscription::{ChangeEvent, ChangeSubscription, Request, notify};
}

pub mod workbench {
    pub use orchbee_client_exchange::workbench::{
        CurrentDirectoryError, GroupCloseExchangeError, LaunchProfileCatalogReadError,
        LaunchProfileCatalogReadFailure, MachineReleaseError, ProcessesExchangeError,
        PublicationReadError, PublicationReadFailure, SnapshotReadError, SnapshotReadFailure,
        TabSetCloseExchangeError, TerminalRuntimeReadError, WorkbenchTabCloseAccepted,
        WorkbenchTabCloseFailure, WorkbenchTabCloseNotSubmitted, WorkbenchTabClosePrecommit,
        WorkbenchTabCloseReadError, WorkbenchTabCloseRequest, WorkbenchTabCloseResumeSubmission,
        WorkbenchTabCloseSubmission, WorkbenchTabCreateCommit, WorkbenchTabCreateNotSubmitted,
        WorkbenchTabCreateOutcomeUnknownReason, WorkbenchTabCreatePrecommit,
        WorkbenchTabCreateRequest, WorkbenchTabCreateSubmission, WorkbenchTabMoveCommit,
        WorkbenchTabMoveNotSubmitted, WorkbenchTabMoveOutcomeUnknownReason,
        WorkbenchTabMovePrecommit, WorkbenchTabMoveRequest, WorkbenchTabMoveSubmission,
        WorkbenchWorkspaceCloseAccepted, WorkbenchWorkspaceCloseFailure,
        WorkbenchWorkspaceCloseNotSubmitted, WorkbenchWorkspaceClosePrecommit,
        WorkbenchWorkspaceCloseReadError, WorkbenchWorkspaceCloseRequest,
        WorkbenchWorkspaceCloseResumeSubmission, WorkbenchWorkspaceCloseSubmission,
        WorkspaceGitError, WorkspaceIdleReadError, WorktreeExchangeError, WorktreeListReadError,
        WorktreeListReadFailure, WorktreeRemovalFactsReadError,
    };

    pub mod agent_integration {
        pub use crate::local_client::agent_integration_job::AgentIntegrationJobEnd;
    }

    pub mod area_command {
        pub use orchbee_client_exchange::workbench::area_command::{
            WorkbenchAreaCommandCommit, WorkbenchAreaCommandNotSubmitted,
            WorkbenchAreaCommandOutcomeUnknownReason, WorkbenchAreaCommandPrecommit,
            WorkbenchAreaCommandRequest, WorkbenchAreaCommandSubmission,
        };
    }

    pub mod client_view {
        pub use orchbee_client_exchange::workbench::client_view::ClientViewExchangeError;
    }

    pub mod creation {
        pub use orchbee_client_exchange::workbench::creation::{
            CreationRequest, CreationSubmission,
        };
    }

    pub mod machine_change {
        pub use orchbee_client_exchange::workbench::machine_change::MachineChangeRequest;
    }

    pub mod label_rename {
        pub use orchbee_client_exchange::workbench::label_rename::{
            WorkbenchLabelRenameNotSubmitted, WorkbenchLabelRenameOutcomeUnknownReason,
            WorkbenchLabelRenamePrecommit, WorkbenchLabelRenameRequest,
            WorkbenchLabelRenameSubmission,
        };
    }

    pub mod launch_profile {
        pub use orchbee_client_exchange::workbench::launch_profile::{
            LaunchProfileMutationNotSubmitted, LaunchProfileOutcomeUnknownReason,
            WorkbenchLaunchProfileCreateRequest, WorkbenchLaunchProfileDeleteRequest,
            WorkbenchLaunchProfileMutationPrecommit, WorkbenchLaunchProfileMutationSubmission,
        };
    }

    pub mod metadata_exchange {
        pub use orchbee_client_exchange::workbench::metadata_exchange::{
            MetadataExchangeError, MetadataExchangeReason,
        };
    }

    pub mod panel_close {
        pub use orchbee_client_exchange::workbench::panel_close::{
            WorkbenchPanelCloseAccepted, WorkbenchPanelCloseFailure,
            WorkbenchPanelCloseNotSubmitted, WorkbenchPanelClosePrecommit,
            WorkbenchPanelCloseRequest, WorkbenchPanelCloseSubmission,
        };
    }

    pub mod panel_placement {
        pub use orchbee_client_exchange::workbench::panel_placement::{
            WorkbenchPanelPlacementCommit, WorkbenchPanelPlacementNotSubmitted,
            WorkbenchPanelPlacementOutcomeUnknownReason, WorkbenchPanelPlacementPrecommit,
            WorkbenchPanelPlacementRequest, WorkbenchPanelPlacementSubmission,
        };
    }

    pub mod panel_relocate {
        pub use orchbee_client_exchange::workbench::panel_relocate::{
            RelocatedSplitIds, WorkbenchPanelRelocateCommit, WorkbenchPanelRelocateNotSubmitted,
            WorkbenchPanelRelocateOutcomeUnknownReason, WorkbenchPanelRelocatePrecommit,
            WorkbenchPanelRelocateRequest, WorkbenchPanelRelocateSubmission,
        };
    }

    pub mod panel_split {
        pub use orchbee_client_exchange::workbench::panel_split::{
            WorkbenchPanelSplitCommit, WorkbenchPanelSplitNotSubmitted,
            WorkbenchPanelSplitOutcomeUnknownReason, WorkbenchPanelSplitPrecommit,
            WorkbenchPanelSplitRequest, WorkbenchPanelSplitSubmission,
        };
    }

    pub mod split_ratio {
        pub use orchbee_client_exchange::workbench::split_ratio::SplitRatioFailure;
    }

    pub mod web_command {
        pub use orchbee_client_exchange::workbench::web_command::{
            WorkbenchWebCommandCommit, WorkbenchWebCommandNotSubmitted,
            WorkbenchWebCommandOutcomeUnknownReason, WorkbenchWebCommandPrecommit,
            WorkbenchWebCommandRequest, WorkbenchWebCommandSubmission,
        };
    }

    pub mod workspace_launch {
        pub use orchbee_client_exchange::workbench::workspace_launch::{
            WorkspaceLaunchCommit, WorkspaceLaunchRequest, WorkspaceLaunchSubmission,
        };
    }

    pub mod workspace_setup {
        pub use orchbee_client_exchange::workbench::workspace_setup::{
            WorkbenchSetupCommit, WorkbenchSetupNotSubmitted, WorkbenchSetupOutcomeUnknownReason,
            WorkbenchSetupPrecommit, WorkbenchSetupRequest, WorkbenchSetupSubmission,
        };
    }

    pub mod worktree_query {
        pub use orchbee_client_exchange::workbench::worktree_query::WorktreeQueryError;
    }
}

#[cfg(any(test, feature = "test-support"))]
pub use local_client::test_support;
