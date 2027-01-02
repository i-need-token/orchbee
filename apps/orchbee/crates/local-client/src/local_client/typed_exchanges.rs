//! The native client's typed exchanges: each forwards to its counterpart on the shared exchange
//! facade over this client, joining the caller's wake descriptor, when it passes one, to every wait
//! of that exchange. It adds no policy of its own.

use orchbee_local_ipc::LocalIo;
use std::time::Instant;

use super::LocalClient;

use orchbee_agent_observation_protocol::{
    AgentLaunchRequest, AgentLaunchResult, AgentNamesRequest, AgentNamesResult, AgentReadRequest,
    AgentReadResult,
};
use orchbee_client_exchange::{
    agent::AgentExchangeError,
    terminal::SubmissionError,
    workbench::{
        CurrentDirectoryError, GitFactsReadError, GroupCloseExchangeError,
        LaunchProfileCatalogReadError, MachineReleaseError, ProcessesExchangeError,
        PublicationReadError, SnapshotReadError, TabSetCloseExchangeError,
        TerminalRuntimeReadError, WorkbenchTabCloseReadError, WorkbenchTabCloseRequest,
        WorkbenchTabCloseResumeSubmission, WorkbenchTabCloseSubmission,
        WorkbenchTabCreateSubmission, WorkbenchTabMoveRequest, WorkbenchTabMoveSubmission,
        WorkbenchWorkspaceCloseReadError, WorkbenchWorkspaceCloseRequest,
        WorkbenchWorkspaceCloseResumeSubmission, WorkbenchWorkspaceCloseSubmission,
        WorkspaceGitError, WorkspaceIdleReadError, WorktreeExchangeError, WorktreeListReadError,
        area_command::{WorkbenchAreaCommandRequest, WorkbenchAreaCommandSubmission},
        client_view::ClientViewExchangeError,
        creation::{CreationRequest, CreationSubmission},
        label_rename::WorkbenchLabelRenameSubmission,
        launch_profile::{
            WorkbenchLaunchProfileCreateRequest, WorkbenchLaunchProfileDeleteRequest,
            WorkbenchLaunchProfileMutationSubmission,
        },
        machine_change::MachineChangeRequest,
        metadata_exchange::MetadataExchangeError,
        panel_close::{WorkbenchPanelCloseRequest, WorkbenchPanelCloseSubmission},
        panel_placement::{WorkbenchPanelPlacementRequest, WorkbenchPanelPlacementSubmission},
        panel_relocate::{WorkbenchPanelRelocateRequest, WorkbenchPanelRelocateSubmission},
        panel_split::{WorkbenchPanelSplitRequest, WorkbenchPanelSplitSubmission},
        web_command::{WorkbenchWebCommandRequest, WorkbenchWebCommandSubmission},
        workspace_launch::{WorkspaceLaunchRequest, WorkspaceLaunchSubmission},
        workspace_setup::WorkbenchSetupSubmission,
        worktree_query::WorktreeQueryError,
    },
};
use orchbee_client_server_protocol::{
    TerminalControlRequest, TerminalControlResult, TerminalLaunchReadRequest,
    TerminalLaunchReadResult, TerminalSendRequest, TerminalSendResult, TerminalViewerRequest,
    TerminalViewerResult,
};
use orchbee_workbench_protocol::{
    AgentCatalogRequest, AgentCatalogResult, AgentIntegrationRequest, AgentIntegrationResult,
    AgentLookupRequest, AgentLookupResult, AgentManifestsRequest, AgentManifestsResult,
    AgentViewRequest, AgentViewResult, CloseOperationRead, CloseOperationResult,
    ConfigurationRequest, ConfigurationResult, ConfiguredCommandRequest, ConfiguredCommandResult,
    CurrentDirectoryRequest, CurrentDirectoryResult, NotificationRequest, NotificationResult,
    PageOperationRequest, PageOperationResult, PagesRequest, PagesResult, PaneGraphicsRequest,
    PaneGraphicsResult, PanelAgentRequest, PanelAgentResult, PanelMetadataRequest,
    PanelMetadataResult, PluginRequest, PluginResult, ProcessesRequest, ProcessesResult,
    PublicationReadIntent, RepositoriesRequest, RepositoriesResult, SemanticEventsRequest,
    SemanticEventsResult, SnapshotReadIntent, TerminalRuntimeRequest, TerminalRuntimeResult,
    UsageRequest, UsageResult, WindowTitleRequest, WindowTitleResult, WorkbenchClientViewRequest,
    WorkbenchClientViewResult, WorkbenchCommand, WorkbenchLaunchProfileCatalogRead,
    WorkbenchLaunchProfileCatalogResult, WorkbenchMachineReleaseRequest,
    WorkbenchMachineReleaseResult, WorkbenchPublicationResult, WorkbenchRequestId,
    WorkbenchRevision, WorkbenchSnapshotResult, WorkbenchTabCloseRead,
    WorkbenchTabCloseReadOutcome, WorkbenchTabCloseResume, WorkbenchTabSetCloseRequest,
    WorkbenchTabSetCloseResult, WorkbenchWorkspaceCloseRead, WorkbenchWorkspaceCloseReadOutcome,
    WorkbenchWorkspaceCloseResume, WorkbenchWorkspaceGroupCloseRequest,
    WorkbenchWorkspaceGroupCloseResult, WorkbenchWorktreeListRead, WorkbenchWorktreeListResult,
    WorkbenchWorktreeQuery, WorkbenchWorktreeQueryResult, WorkbenchWorktreeRequest,
    WorkbenchWorktreeResult, WorkspaceGitRequest, WorkspaceGitResult, WorkspaceIdleRequest,
    WorkspaceIdleResult, WorkspaceMetadataRequest, WorkspaceMetadataResult,
    WorktreeRemovalFactsRequest, WorktreeRemovalFactsResult,
    exchange::{
        SplitRatioFailure, WorkbenchLabelRenameRequest, WorkbenchSetupRequest,
        WorkbenchTabCreateRequest,
    },
};

impl LocalClient {
    /// Runs `Exchanges::submit_terminal_viewer_before` over this client.
    pub fn submit_terminal_viewer_before(
        &mut self,
        request: TerminalViewerRequest,
        deadline: Instant,
    ) -> Result<TerminalViewerResult, SubmissionError> {
        self.exchanges(None)
            .submit_terminal_viewer_before(request, deadline)
    }

    /// Runs `Exchanges::submit_terminal_viewer` over this client, with `wake` joined to every wait.
    pub fn submit_terminal_viewer_cancellable(
        &mut self,
        request: TerminalViewerRequest,
        deadline: Option<Instant>,
        wake: Option<LocalIo<'_>>,
    ) -> Result<TerminalViewerResult, SubmissionError> {
        self.exchanges(wake)
            .submit_terminal_viewer(request, deadline)
    }

    /// Runs `Exchanges::submit_terminal_control_before` over this client.
    pub fn submit_terminal_control_before(
        &mut self,
        request: TerminalControlRequest,
        deadline: Instant,
    ) -> Result<TerminalControlResult, SubmissionError> {
        self.exchanges(None)
            .submit_terminal_control_before(request, deadline)
    }

    /// Runs `Exchanges::submit_terminal_control` over this client, with `wake` joined to every wait.
    pub fn submit_terminal_control_cancellable(
        &mut self,
        request: TerminalControlRequest,
        deadline: Option<Instant>,
        wake: Option<LocalIo<'_>>,
    ) -> Result<TerminalControlResult, SubmissionError> {
        self.exchanges(wake)
            .submit_terminal_control(request, deadline)
    }

    /// Runs `Exchanges::submit_terminal_send_before` over this client.
    pub fn submit_terminal_send_before(
        &mut self,
        request: TerminalSendRequest,
        deadline: Instant,
    ) -> Result<TerminalSendResult, SubmissionError> {
        self.exchanges(None)
            .submit_terminal_send_before(request, deadline)
    }

    /// Runs `Exchanges::submit_terminal_send_before` over this client, with `wake` joined to every wait.
    pub fn submit_terminal_send_cancellable(
        &mut self,
        request: TerminalSendRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<TerminalSendResult, SubmissionError> {
        self.exchanges(wake)
            .submit_terminal_send_before(request, deadline)
    }

    /// Runs `Exchanges::submit_terminal_launch_read_before` over this client.
    pub fn submit_terminal_launch_read_before(
        &mut self,
        request: TerminalLaunchReadRequest,
        deadline: Instant,
    ) -> Result<TerminalLaunchReadResult, SubmissionError> {
        self.exchanges(None)
            .submit_terminal_launch_read_before(request, deadline)
    }

    /// Runs `Exchanges::submit_terminal_launch_read_before` over this client, with `wake` joined to every wait.
    pub fn submit_terminal_launch_read_cancellable(
        &mut self,
        request: TerminalLaunchReadRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<TerminalLaunchReadResult, SubmissionError> {
        self.exchanges(wake)
            .submit_terminal_launch_read_before(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_snapshot_read_before` over this client.
    pub fn submit_workbench_snapshot_read_before(
        &mut self,
        request: SnapshotReadIntent,
        deadline: Instant,
    ) -> Result<WorkbenchSnapshotResult, SnapshotReadError> {
        self.exchanges(None)
            .submit_workbench_snapshot_read_before(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_snapshot_read_before` over this client, with `wake` joined to every wait.
    pub fn submit_workbench_snapshot_read_before_cancellable(
        &mut self,
        request: SnapshotReadIntent,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<WorkbenchSnapshotResult, SnapshotReadError> {
        self.exchanges(wake)
            .submit_workbench_snapshot_read_before(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_publication_read_before` over this client.
    pub fn submit_workbench_publication_read_before(
        &mut self,
        request: PublicationReadIntent,
        deadline: Instant,
    ) -> Result<WorkbenchPublicationResult, PublicationReadError> {
        self.exchanges(None)
            .submit_workbench_publication_read_before(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_worktree_list_read_before` over this client.
    pub fn submit_workbench_worktree_list_read_before(
        &mut self,
        request: WorkbenchWorktreeListRead,
        deadline: Instant,
    ) -> Result<WorkbenchWorktreeListResult, WorktreeListReadError> {
        self.exchanges(None)
            .submit_workbench_worktree_list_read_before(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_tab_create` over this client.
    pub fn submit_workbench_tab_create(
        &mut self,
        request: WorkbenchTabCreateRequest,
        deadline: Instant,
    ) -> WorkbenchTabCreateSubmission {
        self.exchanges(None)
            .submit_workbench_tab_create(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_tab_create` over this client, with `wake` joined to every wait.
    pub fn submit_workbench_tab_create_with_wake(
        &mut self,
        request: WorkbenchTabCreateRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> WorkbenchTabCreateSubmission {
        self.exchanges(wake)
            .submit_workbench_tab_create(request, deadline)
    }

    /// Runs `Exchanges::agent_integration` over this client, with `wake` joined to every wait.
    pub fn agent_integration(
        &mut self,
        request: AgentIntegrationRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<AgentIntegrationResult, MetadataExchangeError> {
        self.exchanges(wake).agent_integration(request, deadline)
    }

    /// Runs `Exchanges::agent_manifests` over this client, with `wake` joined to every wait.
    pub fn agent_manifests(
        &mut self,
        request: AgentManifestsRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<AgentManifestsResult, MetadataExchangeError> {
        self.exchanges(wake).agent_manifests(request, deadline)
    }

    /// Runs `Exchanges::agent_view` over this client, with `wake` joined to every wait.
    pub fn agent_view(
        &mut self,
        request: AgentViewRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<AgentViewResult, MetadataExchangeError> {
        self.exchanges(wake).agent_view(request, deadline)
    }

    /// Runs `Exchanges::exchange_client_view` over this client, with `wake` joined to every wait.
    pub fn exchange_client_view(
        &mut self,
        request: WorkbenchClientViewRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<WorkbenchClientViewResult, ClientViewExchangeError> {
        self.exchanges(wake).exchange_client_view(request, deadline)
    }

    /// Runs `Exchanges::close_operation` over this client, with `wake` joined to every wait.
    pub fn close_operation(
        &mut self,
        request: CloseOperationRead,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<CloseOperationResult, MetadataExchangeError> {
        self.exchanges(wake).close_operation(request, deadline)
    }

    /// Runs `Exchanges::configuration` over this client, with `wake` joined to every wait.
    pub fn configuration(
        &mut self,
        request: ConfigurationRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<ConfigurationResult, MetadataExchangeError> {
        self.exchanges(wake).configuration(request, deadline)
    }

    /// Runs `Exchanges::configured_command` over this client, with `wake` joined to every wait.
    pub fn configured_command(
        &mut self,
        request: ConfiguredCommandRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<ConfiguredCommandResult, MetadataExchangeError> {
        self.exchanges(wake).configured_command(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_creation` over this client, with `wake` joined to every wait.
    pub fn submit_workbench_creation(
        &mut self,
        request: CreationRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> CreationSubmission {
        self.exchanges(wake)
            .submit_workbench_creation(request, deadline)
    }

    /// Runs `Exchanges::current_directory` over this client, with `wake` joined to every wait.
    pub fn current_directory(
        &mut self,
        request: CurrentDirectoryRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<CurrentDirectoryResult, CurrentDirectoryError> {
        self.exchanges(wake).current_directory(request, deadline)
    }

    /// Runs `Exchanges::semantic_events` over this client, with `wake` joined to every wait.
    pub fn semantic_events(
        &mut self,
        request: SemanticEventsRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<SemanticEventsResult, MetadataExchangeError> {
        self.exchanges(wake).semantic_events(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_label_rename` over this client.
    pub fn submit_workbench_label_rename(
        &mut self,
        request: WorkbenchLabelRenameRequest,
        deadline: Instant,
    ) -> WorkbenchLabelRenameSubmission {
        self.exchanges(None)
            .submit_workbench_label_rename(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_launch_profile_catalog_read_before` over this client.
    pub fn submit_workbench_launch_profile_catalog_read_before(
        &mut self,
        request: WorkbenchLaunchProfileCatalogRead,
        deadline: Instant,
    ) -> Result<WorkbenchLaunchProfileCatalogResult, LaunchProfileCatalogReadError> {
        self.exchanges(None)
            .submit_workbench_launch_profile_catalog_read_before(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_launch_profile_create` over this client.
    pub fn submit_workbench_launch_profile_create(
        &mut self,
        request: WorkbenchLaunchProfileCreateRequest,
        deadline: Instant,
    ) -> WorkbenchLaunchProfileMutationSubmission {
        self.exchanges(None)
            .submit_workbench_launch_profile_create(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_launch_profile_delete` over this client.
    pub fn submit_workbench_launch_profile_delete(
        &mut self,
        request: WorkbenchLaunchProfileDeleteRequest,
        deadline: Instant,
    ) -> WorkbenchLaunchProfileMutationSubmission {
        self.exchanges(None)
            .submit_workbench_launch_profile_delete(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_machine_change` over this client, with `wake` joined to every wait.
    pub fn submit_workbench_machine_change(
        &mut self,
        request: MachineChangeRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> CreationSubmission {
        self.exchanges(wake)
            .submit_workbench_machine_change(request, deadline)
    }

    /// Runs `Exchanges::machine_release_before` over this client.
    pub fn machine_release_before(
        &mut self,
        request: WorkbenchMachineReleaseRequest,
        deadline: Instant,
    ) -> Result<WorkbenchMachineReleaseResult, MachineReleaseError> {
        self.exchanges(None)
            .machine_release_before(request, deadline)
    }

    /// Runs `Exchanges::notification` over this client, with `wake` joined to every wait.
    pub fn notification(
        &mut self,
        request: NotificationRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<NotificationResult, MetadataExchangeError> {
        self.exchanges(wake).notification(request, deadline)
    }

    /// Runs `Exchanges::agent_catalog` over this client, with `wake` joined to every wait.
    pub fn agent_catalog(
        &mut self,
        request: AgentCatalogRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<AgentCatalogResult, MetadataExchangeError> {
        self.exchanges(wake).agent_catalog(request, deadline)
    }

    /// Runs `Exchanges::agent_lookup` over this client.
    pub fn agent_lookup(
        &mut self,
        request: AgentLookupRequest,
        deadline: Instant,
    ) -> Result<AgentLookupResult, MetadataExchangeError> {
        self.exchanges(None).agent_lookup(request, deadline)
    }

    /// Runs `Exchanges::panel_agent` over this client, with `wake` joined to every wait.
    pub fn panel_agent(
        &mut self,
        request: PanelAgentRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<PanelAgentResult, MetadataExchangeError> {
        self.exchanges(wake).panel_agent(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_panel_close` over this client.
    pub fn submit_workbench_panel_close(
        &mut self,
        request: WorkbenchPanelCloseRequest,
        deadline: Instant,
    ) -> WorkbenchPanelCloseSubmission {
        self.exchanges(None)
            .submit_workbench_panel_close(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_panel_close` over this client, with `wake` joined to every wait.
    pub fn submit_workbench_panel_close_cancellable(
        &mut self,
        request: WorkbenchPanelCloseRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> WorkbenchPanelCloseSubmission {
        self.exchanges(wake)
            .submit_workbench_panel_close(request, deadline)
    }

    /// Runs `Exchanges::panel_metadata` over this client, with `wake` joined to every wait.
    pub fn panel_metadata(
        &mut self,
        request: PanelMetadataRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<PanelMetadataResult, MetadataExchangeError> {
        self.exchanges(wake).panel_metadata(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_panel_placement` over this client.
    pub fn submit_workbench_panel_placement(
        &mut self,
        request: WorkbenchPanelPlacementRequest,
        deadline: Instant,
    ) -> WorkbenchPanelPlacementSubmission {
        self.exchanges(None)
            .submit_workbench_panel_placement(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_panel_placement` over this client, with `wake` joined to every wait.
    pub fn submit_workbench_panel_placement_with_wake(
        &mut self,
        request: WorkbenchPanelPlacementRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> WorkbenchPanelPlacementSubmission {
        self.exchanges(wake)
            .submit_workbench_panel_placement(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_panel_relocate` over this client.
    #[cfg(test)]
    pub(crate) fn submit_workbench_panel_relocate(
        &mut self,
        request: WorkbenchPanelRelocateRequest,
        deadline: Instant,
    ) -> WorkbenchPanelRelocateSubmission {
        self.exchanges(None)
            .submit_workbench_panel_relocate(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_panel_relocate` over this client, with `wake` joined to every wait.
    pub fn submit_workbench_panel_relocate_with_wake(
        &mut self,
        request: WorkbenchPanelRelocateRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> WorkbenchPanelRelocateSubmission {
        self.exchanges(wake)
            .submit_workbench_panel_relocate(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_area_command` over this client, with `wake` joined to every
    /// wait.
    pub fn submit_workbench_area_command_with_wake(
        &mut self,
        request: WorkbenchAreaCommandRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> WorkbenchAreaCommandSubmission {
        self.exchanges(wake)
            .submit_workbench_area_command(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_web_command` over this client, with `wake` joined to every
    /// wait.
    pub fn submit_workbench_web_command_with_wake(
        &mut self,
        request: WorkbenchWebCommandRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> WorkbenchWebCommandSubmission {
        self.exchanges(wake)
            .submit_workbench_web_command(request, deadline)
    }

    /// Runs `Exchanges::pages` over this client, with `wake` joined to every wait.
    pub fn pages(
        &mut self,
        request: PagesRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<PagesResult, MetadataExchangeError> {
        self.exchanges(wake).pages(request, deadline)
    }

    /// Runs `Exchanges::processes_before` over this client, with `wake` joined to every wait.
    pub fn processes(
        &mut self,
        request: ProcessesRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<ProcessesResult, ProcessesExchangeError> {
        self.exchanges(wake).processes_before(request, deadline)
    }

    /// Runs `Exchanges::usage` over this client, with `wake` joined to every wait.
    pub fn usage(
        &mut self,
        request: UsageRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<UsageResult, MetadataExchangeError> {
        self.exchanges(wake).usage(request, deadline)
    }

    /// Runs `Exchanges::page_operation` over this client, with `wake` joined to every wait.
    pub fn page_operation(
        &mut self,
        request: PageOperationRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<PageOperationResult, MetadataExchangeError> {
        self.exchanges(wake).page_operation(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_panel_split` over this client.
    pub fn submit_workbench_panel_split(
        &mut self,
        request: WorkbenchPanelSplitRequest,
        deadline: Instant,
    ) -> WorkbenchPanelSplitSubmission {
        self.exchanges(None)
            .submit_workbench_panel_split(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_panel_split` over this client, with `wake` joined to every wait.
    pub fn submit_workbench_panel_split_with_wake(
        &mut self,
        request: WorkbenchPanelSplitRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> WorkbenchPanelSplitSubmission {
        self.exchanges(wake)
            .submit_workbench_panel_split(request, deadline)
    }

    /// Runs `Exchanges::pane_graphics` over this client, with `wake` joined to every wait.
    pub fn pane_graphics(
        &mut self,
        request: &PaneGraphicsRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<PaneGraphicsResult, MetadataExchangeError> {
        self.exchanges(wake).pane_graphics(request, deadline)
    }

    /// Runs `Exchanges::plugin` over this client, with `wake` joined to every wait.
    pub fn plugin(
        &mut self,
        request: PluginRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<PluginResult, MetadataExchangeError> {
        self.exchanges(wake).plugin(request, deadline)
    }

    /// Runs `Exchanges::settings` over this client, with `wake` joined to every wait.
    pub fn settings(
        &mut self,
        request: orchbee_workbench_protocol::SettingsRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<orchbee_workbench_protocol::SettingsResult, MetadataExchangeError> {
        self.exchanges(wake).settings(request, deadline)
    }

    /// Runs `Exchanges::set_split_ratio` over this client, with `wake` joined to every wait.
    pub fn set_split_ratio(
        &mut self,
        command: WorkbenchCommand,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<WorkbenchRevision, SplitRatioFailure> {
        self.exchanges(wake).set_split_ratio(command, deadline)
    }

    /// Runs `Exchanges::submit_workbench_tab_close_read` over this client.
    pub fn submit_workbench_tab_close_read(
        &mut self,
        request: WorkbenchTabCloseRead,
        expected_close_request_id: Option<&WorkbenchRequestId>,
        deadline: Instant,
    ) -> Result<WorkbenchTabCloseReadOutcome, WorkbenchTabCloseReadError> {
        self.exchanges(None).submit_workbench_tab_close_read(
            request,
            expected_close_request_id,
            deadline,
        )
    }

    /// Runs `Exchanges::submit_workbench_tab_close_read` over this client, with `wake` joined to every wait.
    pub fn submit_workbench_tab_close_read_with_wake(
        &mut self,
        request: WorkbenchTabCloseRead,
        expected_close_request_id: Option<&WorkbenchRequestId>,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<WorkbenchTabCloseReadOutcome, WorkbenchTabCloseReadError> {
        self.exchanges(wake).submit_workbench_tab_close_read(
            request,
            expected_close_request_id,
            deadline,
        )
    }

    /// Runs `Exchanges::submit_workbench_tab_close_resume` over this client.
    pub fn submit_workbench_tab_close_resume(
        &mut self,
        request: WorkbenchTabCloseResume,
        deadline: Instant,
    ) -> WorkbenchTabCloseResumeSubmission {
        self.exchanges(None)
            .submit_workbench_tab_close_resume(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_tab_close` over this client.
    pub fn submit_workbench_tab_close(
        &mut self,
        request: WorkbenchTabCloseRequest,
        deadline: Instant,
    ) -> WorkbenchTabCloseSubmission {
        self.exchanges(None)
            .submit_workbench_tab_close(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_tab_close` over this client, with `wake` joined to every wait.
    pub fn submit_workbench_tab_close_with_wake(
        &mut self,
        request: WorkbenchTabCloseRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> WorkbenchTabCloseSubmission {
        self.exchanges(wake)
            .submit_workbench_tab_close(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_tab_move` over this client.
    pub fn submit_workbench_tab_move(
        &mut self,
        request: WorkbenchTabMoveRequest,
        deadline: Instant,
    ) -> WorkbenchTabMoveSubmission {
        self.exchanges(None)
            .submit_workbench_tab_move(request, deadline)
    }

    /// Runs `Exchanges::submit_tab_set_close` over this client, with `wake` joined to every wait.
    pub fn submit_tab_set_close(
        &mut self,
        request: WorkbenchTabSetCloseRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<WorkbenchTabSetCloseResult, TabSetCloseExchangeError> {
        self.exchanges(wake).submit_tab_set_close(request, deadline)
    }

    /// Runs `Exchanges::terminal_runtime_before` over this client.
    pub fn terminal_runtime_before(
        &mut self,
        request: TerminalRuntimeRequest,
        deadline: Instant,
    ) -> Result<TerminalRuntimeResult, TerminalRuntimeReadError> {
        self.exchanges(None)
            .terminal_runtime_before(request, deadline)
    }

    /// Runs `Exchanges::window_title` over this client, with `wake` joined to every wait.
    pub fn window_title(
        &mut self,
        request: WindowTitleRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<WindowTitleResult, MetadataExchangeError> {
        self.exchanges(wake).window_title(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_workspace_close_read` over this client.
    pub fn submit_workbench_workspace_close_read(
        &mut self,
        request: WorkbenchWorkspaceCloseRead,
        expected_close_request_id: Option<&WorkbenchRequestId>,
        deadline: Instant,
    ) -> Result<WorkbenchWorkspaceCloseReadOutcome, WorkbenchWorkspaceCloseReadError> {
        self.exchanges(None).submit_workbench_workspace_close_read(
            request,
            expected_close_request_id,
            deadline,
        )
    }

    /// Runs `Exchanges::submit_workbench_workspace_close_resume` over this client.
    pub fn submit_workbench_workspace_close_resume(
        &mut self,
        request: WorkbenchWorkspaceCloseResume,
        deadline: Instant,
    ) -> WorkbenchWorkspaceCloseResumeSubmission {
        self.exchanges(None)
            .submit_workbench_workspace_close_resume(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_workspace_close` over this client.
    pub fn submit_workbench_workspace_close(
        &mut self,
        request: WorkbenchWorkspaceCloseRequest,
        deadline: Instant,
    ) -> WorkbenchWorkspaceCloseSubmission {
        self.exchanges(None)
            .submit_workbench_workspace_close(request, deadline)
    }

    /// Runs `Exchanges::workspace_git` over this client, with `wake` joined to every wait.
    pub fn workspace_git(
        &mut self,
        request: WorkspaceGitRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<WorkspaceGitResult, WorkspaceGitError> {
        self.exchanges(wake).workspace_git(request, deadline)
    }

    /// Runs `Exchanges::submit_workspace_group_close` over this client, with `wake` joined to every wait.
    pub fn submit_workspace_group_close(
        &mut self,
        request: WorkbenchWorkspaceGroupCloseRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<WorkbenchWorkspaceGroupCloseResult, GroupCloseExchangeError> {
        self.exchanges(wake)
            .submit_workspace_group_close(request, deadline)
    }

    /// Runs `Exchanges::workspace_idle_before` over this client.
    pub fn workspace_idle_before(
        &mut self,
        request: WorkspaceIdleRequest,
        deadline: Instant,
    ) -> Result<WorkspaceIdleResult, WorkspaceIdleReadError> {
        self.exchanges(None)
            .workspace_idle_before(request, deadline)
    }

    /// Runs `Exchanges::submit_workspace_launch` over this client.
    pub fn submit_workspace_launch(
        &mut self,
        request: WorkspaceLaunchRequest,
        deadline: Instant,
    ) -> WorkspaceLaunchSubmission {
        self.exchanges(None)
            .submit_workspace_launch(request, deadline)
    }

    /// Runs `Exchanges::submit_workspace_launch` over this client, with `wake` joined to every wait.
    pub fn submit_workspace_launch_with_wake(
        &mut self,
        request: WorkspaceLaunchRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> WorkspaceLaunchSubmission {
        self.exchanges(wake)
            .submit_workspace_launch(request, deadline)
    }

    /// Runs `Exchanges::workspace_metadata` over this client, with `wake` joined to every wait.
    pub fn workspace_metadata(
        &mut self,
        request: WorkspaceMetadataRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<WorkspaceMetadataResult, MetadataExchangeError> {
        self.exchanges(wake).workspace_metadata(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_setup` over this client.
    pub fn submit_workbench_setup(
        &mut self,
        request: WorkbenchSetupRequest,
        deadline: Instant,
    ) -> WorkbenchSetupSubmission {
        self.exchanges(None)
            .submit_workbench_setup(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_setup` over this client, with `wake` joined to every wait.
    pub fn submit_workbench_setup_with_wake(
        &mut self,
        request: WorkbenchSetupRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> WorkbenchSetupSubmission {
        self.exchanges(wake)
            .submit_workbench_setup(request, deadline)
    }

    /// Runs `Exchanges::submit_worktree_operation` over this client, with `wake` joined to every wait.
    pub fn submit_worktree_operation(
        &mut self,
        request: WorkbenchWorktreeRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<WorkbenchWorktreeResult, WorktreeExchangeError> {
        self.exchanges(wake)
            .submit_worktree_operation(request, deadline)
    }

    /// Runs `Exchanges::worktree_removal_facts_before` over this client, with `wake` joined to
    /// every wait.
    pub fn worktree_removal_facts_before(
        &mut self,
        request: WorktreeRemovalFactsRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<WorktreeRemovalFactsResult, GitFactsReadError> {
        self.exchanges(wake)
            .worktree_removal_facts_before(request, deadline)
    }

    /// Runs `Exchanges::repositories_before` over this client, with `wake` joined to every wait.
    pub fn repositories_before(
        &mut self,
        request: RepositoriesRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<RepositoriesResult, GitFactsReadError> {
        self.exchanges(wake).repositories_before(request, deadline)
    }

    /// Runs `Exchanges::query_worktrees` over this client, with `wake` joined to every wait.
    pub fn query_worktrees(
        &mut self,
        request: WorkbenchWorktreeQuery,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<WorkbenchWorktreeQueryResult, WorktreeQueryError> {
        self.exchanges(wake).query_worktrees(request, deadline)
    }

    /// Runs `Exchanges::submit_agent_read_before` over this client, with `wake` joined to every wait.
    pub fn submit_agent_read_before_cancellable(
        &mut self,
        request: AgentReadRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<AgentReadResult, AgentExchangeError> {
        self.exchanges(wake)
            .submit_agent_read_before(request, deadline)
    }

    /// Runs `Exchanges::submit_agent_names_before` over this client, with `wake` joined to every wait.
    pub fn submit_agent_names_before_cancellable(
        &mut self,
        request: AgentNamesRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<AgentNamesResult, AgentExchangeError> {
        self.exchanges(wake)
            .submit_agent_names_before(request, deadline)
    }

    /// Runs `Exchanges::submit_agent_launch_before` over this client, with `wake` joined to every wait.
    pub fn submit_agent_launch_before_cancellable(
        &mut self,
        request: AgentLaunchRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<AgentLaunchResult, AgentExchangeError> {
        self.exchanges(wake)
            .submit_agent_launch_before(request, deadline)
    }

    /// Runs `Exchanges::submit_agent_changes_before` over this client, with `wake` joined to every wait.
    pub fn submit_agent_changes_before_cancellable(
        &mut self,
        request: orchbee_agent_observation_protocol::AgentChangesRequest,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<orchbee_agent_observation_protocol::AgentChangesResult, AgentExchangeError> {
        self.exchanges(wake)
            .submit_agent_changes_before(request, deadline)
    }

    /// Runs `Exchanges::submit_workbench_snapshot_read` over this client.
    #[cfg(test)]
    pub(crate) fn submit_workbench_snapshot_read(
        &mut self,
        request: SnapshotReadIntent,
    ) -> Result<WorkbenchSnapshotResult, SnapshotReadError> {
        self.exchanges(None).submit_workbench_snapshot_read(request)
    }

    /// Runs `Exchanges::submit_workbench_publication_read` over this client.
    #[cfg(test)]
    pub(crate) fn submit_workbench_publication_read(
        &mut self,
        request: PublicationReadIntent,
    ) -> Result<WorkbenchPublicationResult, PublicationReadError> {
        self.exchanges(None)
            .submit_workbench_publication_read(request)
    }
}
