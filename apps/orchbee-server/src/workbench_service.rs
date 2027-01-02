//! Admits Workbench requests under service and Client-connection policy and routes canonical
//! operations or connection-scoped controls to their owners. It does not own canonical
//! topology itself or treat a Client control's acceptance as completed presentation.

mod agent_conversations;
mod agent_interfaces;
mod agent_lookups;
mod agent_view;
mod configured_commands;
mod events;
mod late_answers;
mod leave_checks;
mod pages;
mod pane_graphics;
mod processes;
use crate::local_terminal_service::LocalTerminalService;
pub(crate) use agent_conversations::AgentConversations;
pub(crate) use leave_checks::leave_checked;
use orchbee_server::WorkbenchReadOrNavigationRequest;
use orchbee_workbench_protocol::{
    LaunchProfileCatalogOutcome, ProtocolVersion, WorkbenchAction, WorkbenchCommandOutcome,
    WorkbenchCommandResult, WorkbenchCommandUnavailableReason, WorkbenchLaunchProfileCatalogResult,
    WorkbenchPublicationOutcome, WorkbenchPublicationResult, WorkbenchRequest, WorkbenchResponse,
    WorkbenchSnapshotOutcome, WorkbenchSnapshotResult, WorkbenchSnapshotUnavailableReason,
    WorkbenchTabCloseReadOutcome, WorkbenchTabCloseReadResult, WorkbenchTabCloseResumeOutcome,
    WorkbenchTabCloseResumeResult, WorkbenchTabCloseUnavailableReason,
    WorkbenchWorkspaceCloseReadOutcome, WorkbenchWorkspaceCloseReadResult,
    WorkbenchWorkspaceCloseResumeOutcome, WorkbenchWorkspaceCloseResumeResult,
    WorkbenchWorktreeListOutcome, WorkbenchWorktreeListResult, WorktreeListUnavailableReason,
};
use std::sync::Arc;
mod subscription;
pub(crate) use late_answers::LateResponse;
pub(crate) use subscription::subscription_request;
mod usage;

pub(crate) struct WorkbenchPolicy {
    pub(crate) read: bool,
    pub(crate) manage_navigation: bool,
    pub(crate) associate_directory: bool,
    pub(crate) create_terminal: bool,
    pub(crate) manage_terminal_lifecycle: bool,
}

#[derive(Clone, Debug, Eq, PartialEq)]
// The response path is the hot, allocation-free branch; boxing it would add a heap allocation to
// every ordinary Workbench request merely to shrink the exceptional status-only variant.
#[allow(clippy::large_enum_variant)]
pub(crate) enum WorkbenchExecution {
    Response(WorkbenchResponse),
    OutcomeUnknown,
    /// The answer waits on another party, such as a page operation on the page host; the same
    /// request asks again for it.
    Pending,
}

#[cfg(test)]
mod tests;

/// Starting `enable` writes node-local Agent configuration. The user-facing Agent integration was
/// removed and Agent status comes from screen detection alone, so an enable that an older Client
/// still sends is refused before any Worker job starts. Disable, poll and cancel stay served, so an
/// entry an earlier version wrote can still be removed.
fn withheld_agent_integration_enable(request: &WorkbenchRequest) -> bool {
    matches!(
        request,
        WorkbenchRequest::AgentIntegration(orchbee_workbench_protocol::AgentIntegrationRequest {
            action: orchbee_workbench_protocol::AgentIntegrationAction::Start {
                request: orchbee_agent_integration::IntegrationRequest {
                    operation: orchbee_agent_integration::IntegrationOperation::Enable { .. },
                    ..
                },
            },
            ..
        })
    )
}

pub(crate) struct WorkbenchService {
    changes: orchbee_server::SessionChangeSource,
    agent_views: std::sync::Mutex<agent_view::Registry>,
    terminals: Arc<LocalTerminalService>,
    policy: WorkbenchPolicy,
    client_views: std::sync::Mutex<crate::client_view_registry::ClientViewRegistry>,
    notifications: std::sync::Mutex<crate::notification_registry::Registry>,
    window_titles: std::sync::Mutex<crate::window_title_registry::Registry>,
    pages: pages::Pages,
    waits: late_answers::Waits,
}

impl WorkbenchService {
    pub(crate) fn new(policy: WorkbenchPolicy, terminals: Arc<LocalTerminalService>) -> Self {
        let events = terminals.event_journal();
        let unsaved = terminals.unsaved_edits();
        let changes = orchbee_server::SessionChangeSource::default();
        let pages = pages::Pages::new();
        changes.watch(pages.commits());
        if let Some(journal) = &events {
            journal.watch(pages.commits());
        }
        Self {
            changes,
            agent_views: std::sync::Mutex::default(),
            terminals,
            policy,
            client_views: std::sync::Mutex::new(
                crate::client_view_registry::ClientViewRegistry::with_events(
                    events,
                    unsaved.unwrap_or_default(),
                ),
            ),
            notifications: std::sync::Mutex::default(),
            window_titles: std::sync::Mutex::default(),
            pages,
            waits: late_answers::Waits::default(),
        }
    }

    /// The Session grants a File Bar call from this service's Clients carries: none without
    /// terminal creation, and mutations only with terminal lifecycle too.
    pub(crate) fn file_bar_grant(&self) -> Option<orchbee_files_protocol::GrantClass> {
        match (
            self.policy.create_terminal,
            self.policy.manage_terminal_lifecycle,
        ) {
            (true, true) => Some(orchbee_files_protocol::GrantClass::Lifecycle),
            (true, false) => Some(orchbee_files_protocol::GrantClass::TerminalCreate),
            (false, _) => None,
        }
    }

    pub(crate) fn client_connection(
        &self,
        generation: std::num::NonZeroU64,
    ) -> WorkbenchClientConnection<'_> {
        WorkbenchClientConnection {
            service: self,
            generation,
            events: std::sync::Mutex::new(std::collections::BTreeMap::new()),
            event_capture: Arc::new(std::sync::atomic::AtomicBool::new(false)),
            view_lane: std::sync::Mutex::new(None),
            names_source_exited: false,
            named: Naming::default(),
            conversations: Arc::default(),
            interfaces: agent_interfaces::AgentInterfaces::default(),
            process_watches: processes::ProcessWatches::default(),
            page_operations: pages::PageOperations::default(),
            leave_checks: leave_checks::LeaveChecks::default(),
        }
    }

    /// Executes `request` for a window that reads all of the projection.
    #[cfg(test)]
    pub(crate) fn execute(&self, request: WorkbenchRequest) -> WorkbenchExecution {
        self.execute_for(request, orchbee_server::PublicationReader::Full, false)
    }

    /// Executes `request` for a Client that reads the projection as `reader` does: its reads
    /// answer that, and a close of something it cannot read is answered busy. With
    /// `agent_pages_refused`, a page request it is otherwise permitted is refused as the setting
    /// that lets Agents use web pages being off.
    pub(crate) fn execute_for(
        &self,
        request: WorkbenchRequest,
        reader: orchbee_server::PublicationReader,
        agent_pages_refused: bool,
    ) -> WorkbenchExecution {
        match self.refusal(&request, reader, agent_pages_refused) {
            Some(refused) => WorkbenchExecution::Response(refused),
            None => self.dispatch(request, reader, None),
        }
    }

    /// The answer that refuses `request` before it runs: the service's policy does not permit
    /// it, it is withheld, it is a page request refused while Agents may not use web pages, or it
    /// closes something its Client cannot read.
    fn refusal(
        &self,
        request: &WorkbenchRequest,
        reader: orchbee_server::PublicationReader,
        agent_pages_refused: bool,
    ) -> Option<WorkbenchResponse> {
        let permitted = match request {
            WorkbenchRequest::PaneGraphics(_) | WorkbenchRequest::ConfiguredCommand(_) | WorkbenchRequest::Events(_) => false,
            // Only the Client connection's lifecycle owner records a Session stop.
            WorkbenchRequest::SessionStop(_) => false,
            // Only the Client connection reaches the update job.
            WorkbenchRequest::UpdateCheck(_) => false,
            // Only the Client connection reaches the Session's remote nodes.
            WorkbenchRequest::MachineRelease(_) => false,
            // Only the Client connection knows whether its Client shows line counts.
            WorkbenchRequest::WorkspaceGit(_) => false,
            // Only a Client connection hosts the Session's pages, and only one runs a page
            // operation, whose answer waits on the page host.
            WorkbenchRequest::PageHost(_) | WorkbenchRequest::PageOperation(_) => false,
            // Only a Client connection holds what its stream has the Server read, and waits for
            // the machines.
            WorkbenchRequest::Processes(_) | WorkbenchRequest::Usage(_) => false,
            WorkbenchRequest::Pages(_) => self.policy.read,
            WorkbenchRequest::AgentView(request) => if request.action.mutating() { self.policy.manage_navigation } else { self.policy.read },
            WorkbenchRequest::Plugin(request) => self.policy.read && (!request.action.mutating() || (self.policy.create_terminal && self.policy.manage_terminal_lifecycle)),
            WorkbenchRequest::AgentIntegration(request) => self.policy.read && (!request.action.mutating() || (self.policy.create_terminal && self.policy.manage_terminal_lifecycle)),
            WorkbenchRequest::WindowTitle(_) | WorkbenchRequest::Notification(_) => false,
            WorkbenchRequest::Configuration(request) => match request.action { orchbee_workbench_protocol::ConfigurationAction::Reload => self.policy.manage_navigation, orchbee_workbench_protocol::ConfigurationAction::Current => self.policy.read },
            WorkbenchRequest::Settings(request) => match request.operation { orchbee_workbench_protocol::SettingsOperation::Edit { .. } => self.policy.manage_navigation, orchbee_workbench_protocol::SettingsOperation::Read {} => self.policy.read },
            WorkbenchRequest::AgentManifests(request) => match request.action {
                orchbee_workbench_protocol::AgentManifestsAction::Reload { .. } | orchbee_workbench_protocol::AgentManifestsAction::Update { .. } => self.policy.manage_navigation,
                orchbee_workbench_protocol::AgentManifestsAction::Current {} | orchbee_workbench_protocol::AgentManifestsAction::Operation { .. } => self.policy.read,
            },
            WorkbenchRequest::PanelAgent(request) => match request.action {
                orchbee_workbench_protocol::PanelAgentAction::Read { .. }
                | orchbee_workbench_protocol::PanelAgentAction::ReadPresentations { .. }
                | orchbee_workbench_protocol::PanelAgentAction::Titles { .. }
                | orchbee_workbench_protocol::PanelAgentAction::PresentationTitles { .. }
                | orchbee_workbench_protocol::PanelAgentAction::Explain { .. } | orchbee_workbench_protocol::PanelAgentAction::Identify { .. }
                | orchbee_workbench_protocol::PanelAgentAction::States { .. }
                | orchbee_workbench_protocol::PanelAgentAction::Observe { .. }
                | orchbee_workbench_protocol::PanelAgentAction::Confirmations { .. }
                | orchbee_workbench_protocol::PanelAgentAction::QuotaResumes { .. } => self.policy.read,
                // Following the record it names needs terminal creation on the File Bar.
                orchbee_workbench_protocol::PanelAgentAction::Conversation { .. } => self.policy.read && self.policy.create_terminal,
                orchbee_workbench_protocol::PanelAgentAction::Interface { .. } | orchbee_workbench_protocol::PanelAgentAction::MessageArrived { .. } | orchbee_workbench_protocol::PanelAgentAction::Directories { .. } => self.policy.read,
                // It reads the same record.
                orchbee_workbench_protocol::PanelAgentAction::LastAnswer { .. } => self.policy.read && self.policy.create_terminal,
                orchbee_workbench_protocol::PanelAgentAction::Report { .. }
                | orchbee_workbench_protocol::PanelAgentAction::ReportPresentation { .. }
                | orchbee_workbench_protocol::PanelAgentAction::ConfirmationChoose { .. }
                | orchbee_workbench_protocol::PanelAgentAction::ConfirmationDecline { .. }
                | orchbee_workbench_protocol::PanelAgentAction::QuotaResumeChoose { .. }
                | orchbee_workbench_protocol::PanelAgentAction::CompletionAcknowledge { .. }
                | orchbee_workbench_protocol::PanelAgentAction::StartedBy { .. }
                | orchbee_workbench_protocol::PanelAgentAction::InterfaceAct { .. } => self.policy.manage_navigation,
                // It types into a terminal as an intent does, and starts a program as a creation does.
                orchbee_workbench_protocol::PanelAgentAction::TypedStart { .. } => self.policy.manage_navigation && self.policy.create_terminal,
            },
            WorkbenchRequest::CurrentDirectory(_) | WorkbenchRequest::AgentCatalog(_) | WorkbenchRequest::AgentLookup(_) | WorkbenchRequest::TerminalRuntime(_) | WorkbenchRequest::WorkspaceIdle(_) | WorkbenchRequest::WorktreeRemovalFacts(_) | WorkbenchRequest::Repositories(_) => self.policy.read,
            // Reading the choices is a read; choosing an icon changes how the Session's navigation shows.
            WorkbenchRequest::NavigationIcons(request) => match &request.action {
                orchbee_workbench_protocol::NavigationIconsAction::Current {} => self.policy.read,
                orchbee_workbench_protocol::NavigationIconsAction::Choose { .. } => self.policy.manage_navigation,
            },
            WorkbenchRequest::WorkspaceMetadata(request) => match request.action {
                orchbee_workbench_protocol::WorkspaceMetadataAction::Read { .. } => self.policy.read,
                orchbee_workbench_protocol::WorkspaceMetadataAction::Report { .. } => self.policy.manage_navigation,
            },
            WorkbenchRequest::PanelMetadata(request) => match request.action {
                orchbee_workbench_protocol::PanelMetadataAction::Read { .. }
                | orchbee_workbench_protocol::PanelMetadataAction::ReadPresentations { .. } => self.policy.read,
                orchbee_workbench_protocol::PanelMetadataAction::Report { .. } | orchbee_workbench_protocol::PanelMetadataAction::ReportPresentation { .. } => self.policy.manage_navigation,
            },
            WorkbenchRequest::ClientView(_) => self.policy.read,
            WorkbenchRequest::WorkspaceGroupClose(request) => {
                if matches!(
                    request.action,
                    orchbee_workbench_protocol::WorkspaceGroupCloseAction::Read { .. }
                ) {
                    self.policy.read
                } else {
                    self.policy.manage_terminal_lifecycle
                }
            }
            WorkbenchRequest::TabSetClose(request) => {
                if matches!(
                    request.action,
                    orchbee_workbench_protocol::TabSetCloseAction::Read { .. }
                ) {
                    self.policy.read
                } else {
                    self.policy.manage_terminal_lifecycle
                }
            }
            WorkbenchRequest::TabDuplicate(request) => {
                if matches!(
                    request.action,
                    orchbee_workbench_protocol::TabDuplicateAction::Read { .. }
                ) {
                    self.policy.read
                } else {
                    self.policy.manage_navigation && self.policy.create_terminal
                }
            }
            WorkbenchRequest::WorktreeOperation(request) => {
                if matches!(
                    request.action,
                    orchbee_workbench_protocol::WorkbenchWorktreeAction::Read { .. }
                ) {
                    self.policy.read
                } else {
                    self.policy.manage_navigation
                        && self.policy.associate_directory
                        && self.policy.create_terminal
                        && self.policy.manage_terminal_lifecycle
                }
            }
            WorkbenchRequest::SnapshotRead(_)
            | WorkbenchRequest::PublicationRead(_)
            | WorkbenchRequest::CloseOperationRead(_)
            | WorkbenchRequest::TabCloseRead(_)
            | WorkbenchRequest::WorkspaceCloseRead(_)
            | WorkbenchRequest::WorktreeListRead(_)
            | WorkbenchRequest::WorktreeQuery(_)
            | WorkbenchRequest::LaunchProfileCatalogRead(_) => self.policy.read,
            WorkbenchRequest::TabCloseResume(_) | WorkbenchRequest::WorkspaceCloseResume(_) => {
                self.policy.manage_terminal_lifecycle
            }
            WorkbenchRequest::Command(command)
                if matches!(command.action, WorkbenchAction::WorkspaceLaunch { .. }) =>
            {
                self.policy.manage_navigation
                    && self.policy.associate_directory
                    && self.policy.create_terminal
            }
            WorkbenchRequest::Command(command)
                if matches!(
                    &command.action,
                    WorkbenchAction::TabClose { .. }
                        | WorkbenchAction::TabCloseIfIdle { .. }
                        | WorkbenchAction::PanelClose { .. }
                        | WorkbenchAction::PanelCloseIfIdle { .. }
                        | WorkbenchAction::ContentClose { .. }
                        | WorkbenchAction::ContentCloseIfIdle { .. }
                        | WorkbenchAction::WorkspaceClose { .. }
                        | WorkbenchAction::WorkspaceCloseIfIdle { .. }
                ) =>
            {
                self.policy.manage_terminal_lifecycle
            }
            // Replacing a layout both closes terminals and changes navigation.
            WorkbenchRequest::Command(command)
                if matches!(&command.action, WorkbenchAction::WorkspaceReplaceLayout { .. }) =>
            {
                self.policy.manage_navigation && self.policy.manage_terminal_lifecycle
            }
            WorkbenchRequest::Command(command)
                if matches!(
                    &command.action,
                    WorkbenchAction::WorkspacePrimaryDirectoryAccept { .. }
                        | WorkbenchAction::WorkspaceSetMachine { .. }
                        | WorkbenchAction::PanelRelocate { destination: orchbee_workbench_protocol::WorkbenchPanelRelocateDestination::NewWorkspace { primary_directory_path: Some(_), .. }, .. }
                ) =>
            {
                self.policy.manage_navigation && self.policy.associate_directory
            }
            WorkbenchRequest::Command(command)
                if matches!(
                    &command.action,
                    WorkbenchAction::PanelSetMachine { .. } | WorkbenchAction::PanelSetMachineIfIdle { .. }
                ) =>
            {
                self.policy.manage_navigation
                    && self.policy.create_terminal
                    && self.policy.manage_terminal_lifecycle
            }
            WorkbenchRequest::Command(command)
                if matches!(
                    &command.action,
                    WorkbenchAction::TabCreate { .. }
                        | WorkbenchAction::PanelSplit { .. }
                        | WorkbenchAction::PanelCreateTerminal { .. }
                        | WorkbenchAction::PanelRestoreTerminal { .. }
                        | WorkbenchAction::PanelStartAgentDraft { .. }
                ) =>
            {
                self.policy.manage_navigation && self.policy.create_terminal
            }
            // Only the page host's connection reports what a page shows.
            WorkbenchRequest::Command(command)
                if matches!(&command.action, WorkbenchAction::WebContentUpdate { .. }) =>
            {
                false
            }
            WorkbenchRequest::Command(_) => self.policy.manage_navigation,
        };
        if !permitted {
            return Some(unavailable_or_denied(request.clone(), true));
        }
        if withheld_agent_integration_enable(request) {
            return Some(unavailable_or_denied(request.clone(), false));
        }
        if agent_pages_refused && let Some(response) = self.agent_pages_refusal(request) {
            return Some(response);
        }
        if self.terminals.workbench_closes_unread(request, reader) {
            return Some(busy_over_unread(request.clone()));
        }
        None
    }

    /// Runs `request`, which no policy refuses, at its owner. With `leave`, a request that unloads
    /// pages first meets the leave gate of those pages, under the Session gate of its admission.
    fn dispatch(
        &self,
        request: WorkbenchRequest,
        reader: orchbee_server::PublicationReader,
        leave: Option<&mut crate::page_registry::LeaveGate>,
    ) -> WorkbenchExecution {
        match &request {
            WorkbenchRequest::PaneGraphics(_) | WorkbenchRequest::ConfiguredCommand(_) | WorkbenchRequest::Events(_) | WorkbenchRequest::SessionStop(_) | WorkbenchRequest::UpdateCheck(_) | WorkbenchRequest::MachineRelease(_) | WorkbenchRequest::WorkspaceGit(_) | WorkbenchRequest::AgentLookup(_) | WorkbenchRequest::PageHost(_) | WorkbenchRequest::PageOperation(_) | WorkbenchRequest::Processes(_) | WorkbenchRequest::Usage(_) => return WorkbenchExecution::Response(unavailable_or_denied(request, true)),
            WorkbenchRequest::Pages(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::Pages(self.read_pages(request)));
            }
        WorkbenchRequest::Plugin(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::Plugin(self.terminals.execute_plugin(request.clone())));
            }
            WorkbenchRequest::AgentIntegration(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::AgentIntegration(self.terminals.execute_agent_integration(request.clone())));
            }
            WorkbenchRequest::Notification(request) => return WorkbenchExecution::Response(unavailable_or_denied(WorkbenchRequest::Notification(request.clone()), false)),
            WorkbenchRequest::WindowTitle(request) => return WorkbenchExecution::Response(unavailable_or_denied(WorkbenchRequest::WindowTitle(request.clone()), false)),
        WorkbenchRequest::AgentView(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::AgentView(self.agent_view(request)));
            }
            WorkbenchRequest::Configuration(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::Configuration(self.terminals.execute_configuration(request.clone())));
            }
            WorkbenchRequest::Settings(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::Settings(self.terminals.execute_settings(request.clone())));
            }
            WorkbenchRequest::AgentManifests(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::AgentManifests(self.terminals.execute_agent_manifests(request.clone())));
            }
            WorkbenchRequest::PanelAgent(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::PanelAgent(
                    self.terminals.execute_panel_agent(request.clone()),
                ));
            }

            WorkbenchRequest::CurrentDirectory(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::CurrentDirectory(
                    self.terminals.execute_current_directory(request.clone()),
                ));
            }
            WorkbenchRequest::AgentCatalog(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::AgentCatalog(
                    self.terminals.execute_agent_catalog(request.clone()),
                ));
            }
            WorkbenchRequest::TerminalRuntime(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::TerminalRuntime(
                    self.terminals.execute_terminal_runtime(request.clone()),
                ));
            }
            WorkbenchRequest::NavigationIcons(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::NavigationIcons(
                    self.terminals.execute_navigation_icons(request.clone()),
                ));
            }
            WorkbenchRequest::WorkspaceIdle(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::WorkspaceIdle(
                    self.terminals.read_workspace_idle(request.clone()),
                ));
            }
            WorkbenchRequest::WorktreeRemovalFacts(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::WorktreeRemovalFacts(
                    self.terminals.execute_worktree_removal_facts(request.clone()),
                ));
            }
            WorkbenchRequest::Repositories(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::Repositories(
                    self.terminals.execute_repositories(request.clone()),
                ));
            }
            WorkbenchRequest::WorkspaceMetadata(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::WorkspaceMetadata(
                    self.terminals.execute_workspace_metadata(request.clone()),
                ));
            }
            WorkbenchRequest::PanelMetadata(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::PanelMetadata(
                    self.terminals.execute_panel_metadata(request.clone()),
                ));
            }
            WorkbenchRequest::ClientView(_) => {
                return WorkbenchExecution::Response(unavailable_or_denied(request, false));
            }
            WorkbenchRequest::WorkspaceGroupClose(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::WorkspaceGroupClose(
                    self.terminals
                        .execute_workspace_group_close(request.clone(), leave),
                ));
            }
            WorkbenchRequest::TabSetClose(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::TabSetClose(
                    self.terminals.execute_tab_set_close(request.clone(), leave),
                ));
            }
            WorkbenchRequest::TabDuplicate(request) => {
                return WorkbenchExecution::Response(WorkbenchResponse::TabDuplicate(
                    self.terminals.execute_tab_duplicate(request.clone()),
                ));
            }
            WorkbenchRequest::WorktreeQuery(query) => {
                return WorkbenchExecution::Response(WorkbenchResponse::WorktreeQuery(
                    self.terminals.execute_worktree_query(query.clone()),
                ));
            }
            WorkbenchRequest::WorktreeOperation(operation) => {
                return WorkbenchExecution::Response(WorkbenchResponse::WorktreeOperation(
                    self.terminals.execute_worktree_operation(operation.clone(), leave),
                ));
            }
            WorkbenchRequest::Command(command)
                if matches!(
                    &command.action,
                    WorkbenchAction::WorkspacePrimaryDirectoryAccept { .. }
                        | WorkbenchAction::PanelRelocate { destination: orchbee_workbench_protocol::WorkbenchPanelRelocateDestination::NewWorkspace { primary_directory_path: Some(_), .. }, .. }
                ) =>
            {
                return WorkbenchExecution::Response(WorkbenchResponse::Command(
                    self.terminals.execute_workspace_directory(command.clone()),
                ));
            }
            // A page that meets its leave gate moves under the same Session gate; otherwise it
            // moves as the Workbench's other commands do, below.
            WorkbenchRequest::Command(command)
                if matches!(
                    &command.action,
                    WorkbenchAction::WebContentSetMachine { .. }
                        | WorkbenchAction::WebContentSetProfile { .. }
                ) =>
            {
                if let Some(leave) = leave {
                    return WorkbenchExecution::Response(
                        self.terminals
                            .execute_web_content_move(
                                command.clone(),
                                leave,
                                self.policy.manage_navigation,
                            )
                            .unwrap_or_else(|| unavailable_or_denied(request, false)),
                    );
                }
            }
            WorkbenchRequest::Command(command)
                if matches!(&command.action, WorkbenchAction::WorkspaceSetMachine { .. }) =>
            {
                return WorkbenchExecution::Response(WorkbenchResponse::Command(
                    self.terminals.execute_workspace_machine(command.clone()),
                ));
            }
            WorkbenchRequest::TabCloseRead(read) => {
                let denied = self.terminals.workbench_session_matches(&read.session_id) == Some(false);
                let response = if denied {
                    None
                } else {
                    self.terminals
                        .read_terminal_tab_close(read.clone())
                        .map(WorkbenchResponse::TabCloseRead)
                };
                return WorkbenchExecution::Response(
                    response.unwrap_or_else(|| unavailable_or_denied(request, denied)),
                );
            }
            WorkbenchRequest::TabCloseResume(resume) => {
                let denied = self.terminals.workbench_session_matches(&resume.session_id) == Some(false);
                let response = if denied {
                    None
                } else {
                    self.terminals
                        .resume_terminal_tab_close(resume.clone())
                        .map(WorkbenchResponse::TabCloseResume)
                };
                return WorkbenchExecution::Response(
                    response.unwrap_or_else(|| unavailable_or_denied(request, denied)),
                );
            }
            WorkbenchRequest::CloseOperationRead(read) => {
                let denied = self.terminals.workbench_session_matches(&read.session_id) == Some(false);
                let response = if denied { None } else {
                    self.terminals.read_close_operation(read.clone()).map(WorkbenchResponse::CloseOperation)
                };
                return WorkbenchExecution::Response(response.unwrap_or_else(|| unavailable_or_denied(request, denied)));
            }
            WorkbenchRequest::WorkspaceCloseRead(read) => {
                let denied = self.terminals.workbench_session_matches(&read.session_id) == Some(false);
                let response = if denied {
                    None
                } else {
                    self.terminals
                        .read_workspace_close(read.clone())
                        .map(WorkbenchResponse::WorkspaceCloseRead)
                };
                return WorkbenchExecution::Response(
                    response.unwrap_or_else(|| unavailable_or_denied(request, denied)),
                );
            }
            WorkbenchRequest::WorkspaceCloseResume(resume) => {
                let denied = self.terminals.workbench_session_matches(&resume.session_id) == Some(false);
                let response = if denied {
                    None
                } else {
                    self.terminals
                        .resume_workspace_close(resume.clone())
                        .map(WorkbenchResponse::WorkspaceCloseResume)
                };
                return WorkbenchExecution::Response(
                    response.unwrap_or_else(|| unavailable_or_denied(request, denied)),
                );
            }
            WorkbenchRequest::Command(command)
                if matches!(
                    &command.action,
                    WorkbenchAction::WorkspaceClose { .. }
                        | WorkbenchAction::WorkspaceCloseIfIdle { .. }
                        | WorkbenchAction::WorkspaceReplaceLayout { .. }
                ) =>
            {
                let response = self
                    .terminals
                    .execute_workspace_close(command.clone(), leave)
                    .map(WorkbenchResponse::Command);
                return WorkbenchExecution::Response(
                    response.unwrap_or_else(|| unavailable_or_denied(request, false)),
                );
            }
            WorkbenchRequest::Command(command)
                if matches!(&command.action, WorkbenchAction::ProjectDissolveIfIdle { .. }) =>
            {
                let response = self
                    .terminals
                    .execute_project_dissolve_if_idle(command.clone())
                    .map(WorkbenchResponse::Command);
                return WorkbenchExecution::Response(
                    response.unwrap_or_else(|| unavailable_or_denied(request, false)),
                );
            }
            WorkbenchRequest::Command(command)
                if matches!(
                    &command.action,
                    WorkbenchAction::TabClose { .. }
                        | WorkbenchAction::TabCloseIfIdle { .. }
                        | WorkbenchAction::PanelClose { .. }
                        | WorkbenchAction::PanelCloseIfIdle { .. }
                        | WorkbenchAction::ContentClose { .. }
                        | WorkbenchAction::ContentCloseIfIdle { .. }
                ) =>
            {
                let response = self
                    .terminals
                    .execute_terminal_tab_close(command.clone(), leave)
                    .map(WorkbenchResponse::Command);
                return WorkbenchExecution::Response(
                    response.unwrap_or_else(|| unavailable_or_denied(request, false)),
                );
            }
            WorkbenchRequest::WorktreeListRead(read) => {
                let response = self
                    .terminals
                    .execute_worktree_list(read.clone())
                    .map(WorkbenchResponse::WorktreeList);
                return WorkbenchExecution::Response(
                    response.unwrap_or_else(|| unavailable_or_denied(request, false)),
                );
            }
            WorkbenchRequest::SnapshotRead(_)
            | WorkbenchRequest::PublicationRead(_)
            | WorkbenchRequest::LaunchProfileCatalogRead(_)
            | WorkbenchRequest::Command(_) => {}
        }
        let fallback = request.clone();
        match WorkbenchReadOrNavigationRequest::try_from(request) {
            Ok(pure) => WorkbenchExecution::Response(
                self.terminals
                    .execute_workbench(pure.for_reader(reader), self.policy.manage_navigation)
                    .unwrap_or_else(|| unavailable_or_denied(fallback, false)),
            ),
            Err(WorkbenchRequest::Command(command))
                if matches!(
                    &command.action,
                    WorkbenchAction::TabMove { .. } | WorkbenchAction::TabMoveIndex { .. }
                ) =>
            {
                WorkbenchExecution::Response(
                    self.terminals
                        .execute_terminal_tab_move(command)
                        .map(WorkbenchResponse::Command)
                        .unwrap_or_else(|| unavailable_or_denied(fallback, false)),
                )
            }
            Err(WorkbenchRequest::Command(command))
                if matches!(
                    &command.action,
                    WorkbenchAction::PanelMove { .. } | WorkbenchAction::PanelSwap { .. }
                ) =>
            {
                WorkbenchExecution::Response(
                    self.terminals
                        .execute_terminal_panel_placement(command)
                        .map(WorkbenchResponse::Command)
                        .unwrap_or_else(|| unavailable_or_denied(fallback, false)),
                )
            }
            Err(WorkbenchRequest::Command(command))
                if matches!(&command.action, WorkbenchAction::PanelRelocate { .. }) =>
            {
                WorkbenchExecution::Response(
                    self.terminals
                        .execute_terminal_panel_relocate(command)
                        .map(WorkbenchResponse::Command)
                        .unwrap_or_else(|| unavailable_or_denied(fallback, false)),
                )
            }
            Err(WorkbenchRequest::Command(command))
                if matches!(&command.action, WorkbenchAction::WorkspaceLaunch { .. }) =>
            {
                match self.terminals.execute_workspace_launch(command) {
                    Ok(result) => WorkbenchExecution::Response(WorkbenchResponse::Command(result)),
                    Err(_) => WorkbenchExecution::OutcomeUnknown,
                }
            }
            Err(WorkbenchRequest::Command(command))
                if matches!(&command.action, WorkbenchAction::TabCreate { .. }) =>
            {
                match self.terminals.execute_terminal_tab_create(command) {
                    Ok(result) => WorkbenchExecution::Response(WorkbenchResponse::Command(result)),
                    Err(_postcommit) => WorkbenchExecution::OutcomeUnknown,
                }
            }
            Err(WorkbenchRequest::Command(command))
                if matches!(
                    &command.action,
                    WorkbenchAction::PanelSplit { .. }
                        | WorkbenchAction::PanelCreateTerminal { .. }
                        | WorkbenchAction::PanelStartAgentDraft { .. }
                ) =>
            {
                match self.terminals.execute_terminal_panel_create(command) {
                    Ok(result) => WorkbenchExecution::Response(WorkbenchResponse::Command(result)),
                    Err(_postcommit) => WorkbenchExecution::OutcomeUnknown,
                }
            }
            Err(WorkbenchRequest::Command(command))
                if matches!(
                    &command.action,
                    WorkbenchAction::PanelRestoreTerminal { .. }
                ) =>
            {
                match self.terminals.execute_panel_restore(command) {
                    Ok(result) => WorkbenchExecution::Response(WorkbenchResponse::Command(result)),
                    Err(_postcommit) => WorkbenchExecution::OutcomeUnknown,
                }
            }
            Err(WorkbenchRequest::Command(command))
                if matches!(
                    &command.action,
                    WorkbenchAction::PanelSetMachine { .. }
                        | WorkbenchAction::PanelSetMachineIfIdle { .. }
                ) =>
            {
                match self.terminals.execute_panel_machine(command) {
                    Ok(result) => WorkbenchExecution::Response(WorkbenchResponse::Command(result)),
                    Err(_postcommit) => WorkbenchExecution::OutcomeUnknown,
                }
            }
            Err(request) => WorkbenchExecution::Response(unavailable_or_denied(request, false)),
        }
    }

    /// The refusal of a page request that came through the Session API while the setting that
    /// lets Agents use web pages is off: opening a page, a Tab or Workspace layout whose template
    /// holds one included, or moving it to another machine or profile, and reading the page registry; the connection
    /// refuses page operations itself. Closing or moving a page, the profile catalog and layout
    /// reads stay open, since none of them reads what a page holds.
    fn agent_pages_refusal(&self, request: &WorkbenchRequest) -> Option<WorkbenchResponse> {
        use orchbee_workbench_protocol::{
            PagesFailure, PagesOutcome, PagesResult, WorkbenchRejectionReason,
        };
        Some(match request {
            WorkbenchRequest::Command(command)
                if match &command.action {
                    WorkbenchAction::WebContentOpen { .. }
                    | WorkbenchAction::WebContentSetMachine { .. }
                    | WorkbenchAction::WebContentSetProfile { .. } => true,
                    WorkbenchAction::TabCreateLayout { layout, .. } => layout.root().holds_page(),
                    WorkbenchAction::WorkspaceReplaceLayout { layout, .. } => layout.holds_page(),
                    _ => false,
                } =>
            {
                let Some(revision) = self.terminals.workbench_revision() else {
                    return Some(unavailable_or_denied(request.clone(), false));
                };
                WorkbenchResponse::Command(WorkbenchCommandResult {
                    protocol_version: ProtocolVersion,
                    request_id: command.request_id.clone(),
                    outcome: WorkbenchCommandOutcome::Rejected {
                        revision,
                        reason: WorkbenchRejectionReason::AgentPagesDisabled,
                    },
                })
            }
            WorkbenchRequest::Pages(pages) => WorkbenchResponse::Pages(PagesResult {
                protocol_version: ProtocolVersion,
                request_id: pages.request_id.clone(),
                session_id: pages.session_id.clone(),
                outcome: PagesOutcome::Failed {
                    reason: PagesFailure::AgentPagesDisabled,
                },
            }),
            _ => return None,
        })
    }
}

/// The busy answer each closing request takes, given to a Client whose close would take something
/// it cannot read; the Client keeps what it shows.
fn busy_over_unread(request: WorkbenchRequest) -> WorkbenchResponse {
    let mut response = unavailable_or_denied(request, false);
    match &mut response {
        WorkbenchResponse::Command(result) => {
            result.outcome = WorkbenchCommandOutcome::Unavailable {
                reason: WorkbenchCommandUnavailableReason::TerminalBusy,
            };
        }
        WorkbenchResponse::TabSetClose(result) => {
            result.outcome = orchbee_workbench_protocol::TabSetCloseOutcome::Unavailable {
                reason: orchbee_workbench_protocol::TabSetCloseUnavailable::Busy,
            };
        }
        WorkbenchResponse::WorkspaceGroupClose(result) => {
            result.outcome = orchbee_workbench_protocol::WorkspaceGroupCloseOutcome::Unavailable {
                reason: orchbee_workbench_protocol::WorkspaceGroupCloseUnavailable::Busy,
            };
        }
        WorkbenchResponse::WorktreeOperation(result) => {
            result.outcome = orchbee_workbench_protocol::WorkbenchWorktreeOutcome::Unavailable {
                reason: orchbee_workbench_protocol::WorktreeAdmissionFailure::Busy,
            };
        }
        _ => {}
    }
    response
}

pub(crate) fn unavailable_or_denied(request: WorkbenchRequest, denied: bool) -> WorkbenchResponse {
    match request {
        WorkbenchRequest::Pages(request) => {
            WorkbenchResponse::Pages(orchbee_workbench_protocol::PagesResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::PagesOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::PagesFailure::Denied
                    } else {
                        orchbee_workbench_protocol::PagesFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::PageOperation(request) => {
            WorkbenchResponse::PageOperation(orchbee_workbench_protocol::PageOperationResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::PageOperationOutcome::failed(if denied {
                    orchbee_workbench_protocol::PageOperationFailure::Denied
                } else {
                    orchbee_workbench_protocol::PageOperationFailure::Unavailable
                }),
                raised: Vec::new(),
            })
        }
        WorkbenchRequest::PageHost(request) => {
            WorkbenchResponse::PageHost(orchbee_workbench_protocol::PageHostResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::PageHostOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::PageHostFailure::Denied
                    } else {
                        orchbee_workbench_protocol::PageHostFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::CloseOperationRead(read) => {
            WorkbenchResponse::CloseOperation(orchbee_workbench_protocol::CloseOperationResult {
                protocol_version: read.protocol_version,
                request_id: read.request_id,
                session_id: read.session_id,
                operation_id: read.operation_id,
                outcome: if denied {
                    orchbee_workbench_protocol::CloseOperationOutcome::Denied {}
                } else {
                    orchbee_workbench_protocol::CloseOperationOutcome::Unavailable {}
                },
            })
        }
        WorkbenchRequest::Settings(request) => {
            WorkbenchResponse::Settings(orchbee_workbench_protocol::SettingsResult {
                protocol_version: request.protocol_version,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::SettingsOutcome::refused(if denied {
                    orchbee_workbench_protocol::SettingsRefusal::Denied
                } else {
                    orchbee_workbench_protocol::SettingsRefusal::Unavailable
                }),
            })
        }
        WorkbenchRequest::PaneGraphics(request) => {
            WorkbenchResponse::PaneGraphics(orchbee_workbench_protocol::PaneGraphicsResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::PaneGraphicsOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::PaneGraphicsFailure::Denied
                    } else {
                        orchbee_workbench_protocol::PaneGraphicsFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::Events(request) => {
            WorkbenchResponse::Events(orchbee_workbench_protocol::SemanticEventsResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::SemanticEventsOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::SemanticEventsFailure::Denied
                    } else {
                        orchbee_workbench_protocol::SemanticEventsFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::ConfiguredCommand(request) => WorkbenchResponse::ConfiguredCommand(
            orchbee_workbench_protocol::ConfiguredCommandResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::ConfiguredCommandOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::ConfiguredCommandFailure::Denied
                    } else {
                        orchbee_workbench_protocol::ConfiguredCommandFailure::Unavailable
                    },
                },
            },
        ),
        WorkbenchRequest::Plugin(request) => {
            WorkbenchResponse::Plugin(orchbee_workbench_protocol::PluginResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::PluginOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::PluginFailure::Denied
                    } else {
                        orchbee_workbench_protocol::PluginFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::AgentIntegration(request) => WorkbenchResponse::AgentIntegration(
            orchbee_workbench_protocol::AgentIntegrationResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::AgentIntegrationOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::AgentIntegrationFailure::Denied
                    } else {
                        orchbee_workbench_protocol::AgentIntegrationFailure::WorkerUnavailable
                    },
                },
            },
        ),
        WorkbenchRequest::WindowTitle(request) => {
            WorkbenchResponse::WindowTitle(orchbee_workbench_protocol::WindowTitleResult {
                protocol_version: request.protocol_version,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::WindowTitleOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::WindowTitleFailure::Denied
                    } else {
                        orchbee_workbench_protocol::WindowTitleFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::Notification(request) => {
            WorkbenchResponse::Notification(orchbee_workbench_protocol::NotificationResult {
                protocol_version: request.protocol_version,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::NotificationOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::NotificationFailure::Denied
                    } else {
                        orchbee_workbench_protocol::NotificationFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::Configuration(request) => {
            WorkbenchResponse::Configuration(orchbee_workbench_protocol::ConfigurationResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::ConfigurationOutcome::failed(if denied {
                    orchbee_workbench_protocol::ConfigurationFailure::Denied
                } else {
                    orchbee_workbench_protocol::ConfigurationFailure::Unavailable
                }),
            })
        }
        WorkbenchRequest::AgentManifests(request) => {
            WorkbenchResponse::AgentManifests(orchbee_workbench_protocol::AgentManifestsResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::AgentManifestsOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::AgentManifestsFailure::Denied
                    } else {
                        orchbee_workbench_protocol::AgentManifestsFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::PanelAgent(request) => {
            WorkbenchResponse::PanelAgent(orchbee_workbench_protocol::PanelAgentResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::PanelAgentOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::PanelAgentFailure::Denied
                    } else {
                        orchbee_workbench_protocol::PanelAgentFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::WorkspaceGit(request) => {
            WorkbenchResponse::WorkspaceGit(orchbee_workbench_protocol::WorkspaceGitResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id.clone(),
                session_id: request.session_id.clone(),
                workspace_id: request.workspace_id.clone(),
                outcome: orchbee_workbench_protocol::WorkspaceGitOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::WorkspaceGitFailure::Denied
                    } else {
                        orchbee_workbench_protocol::WorkspaceGitFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::WorktreeRemovalFacts(request) => WorkbenchResponse::WorktreeRemovalFacts(
            orchbee_workbench_protocol::WorktreeRemovalFactsResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                workspace_id: request.workspace_id,
                outcome: orchbee_workbench_protocol::WorktreeRemovalFactsOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::WorktreeRemovalFactsFailure::Denied
                    } else {
                        orchbee_workbench_protocol::WorktreeRemovalFactsFailure::Unavailable
                    },
                },
            },
        ),
        WorkbenchRequest::Repositories(request) => {
            WorkbenchResponse::Repositories(orchbee_workbench_protocol::RepositoriesResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::RepositoriesOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::RepositoriesFailure::Denied
                    } else {
                        orchbee_workbench_protocol::RepositoriesFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::CurrentDirectory(request) => WorkbenchResponse::CurrentDirectory(
            orchbee_workbench_protocol::CurrentDirectoryResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                workspace_id: request.workspace_id,
                panel: request.panel,
                outcome: orchbee_workbench_protocol::CurrentDirectoryOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::CurrentDirectoryFailure::Denied
                    } else {
                        orchbee_workbench_protocol::CurrentDirectoryFailure::Unavailable
                    },
                },
            },
        ),
        WorkbenchRequest::AgentLookup(request) => {
            WorkbenchResponse::AgentLookup(orchbee_workbench_protocol::AgentLookupResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::AgentLookupOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::AgentLookupFailure::Denied
                    } else {
                        orchbee_workbench_protocol::AgentLookupFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::AgentCatalog(request) => {
            WorkbenchResponse::AgentCatalog(orchbee_workbench_protocol::AgentCatalogResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::AgentCatalogOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::AgentCatalogFailure::Denied
                    } else {
                        orchbee_workbench_protocol::AgentCatalogFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::NavigationIcons(request) => {
            WorkbenchResponse::NavigationIcons(orchbee_workbench_protocol::NavigationIconsResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::NavigationIconsOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::NavigationIconsFailure::Denied
                    } else {
                        orchbee_workbench_protocol::NavigationIconsFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::TerminalRuntime(request) => {
            WorkbenchResponse::TerminalRuntime(orchbee_workbench_protocol::TerminalRuntimeResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::TerminalRuntimeOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::TerminalRuntimeFailure::Denied
                    } else {
                        orchbee_workbench_protocol::TerminalRuntimeFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::Processes(request) => {
            WorkbenchResponse::Processes(orchbee_workbench_protocol::ProcessesResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::ProcessesOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::ProcessesFailure::Denied
                    } else {
                        orchbee_workbench_protocol::ProcessesFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::Usage(request) => {
            WorkbenchResponse::Usage(orchbee_workbench_protocol::UsageResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::UsageOutcome::Failed {
                    machines: Vec::new(),
                    reason: if denied {
                        orchbee_workbench_protocol::UsageFailure::Denied
                    } else {
                        orchbee_workbench_protocol::UsageFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::WorkspaceIdle(request) => {
            WorkbenchResponse::WorkspaceIdle(orchbee_workbench_protocol::WorkspaceIdleResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                workspace_id: request.workspace_id,
                outcome: orchbee_workbench_protocol::WorkspaceIdleOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::WorkspaceIdleFailure::Denied
                    } else {
                        orchbee_workbench_protocol::WorkspaceIdleFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::WorkspaceMetadata(request) => WorkbenchResponse::WorkspaceMetadata(
            orchbee_workbench_protocol::WorkspaceMetadataResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::WorkspaceMetadataOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::WorkspaceMetadataFailure::Denied
                    } else {
                        orchbee_workbench_protocol::WorkspaceMetadataFailure::Unavailable
                    },
                },
            },
        ),
        WorkbenchRequest::AgentView(request) => {
            WorkbenchResponse::AgentView(orchbee_workbench_protocol::AgentViewResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::AgentViewOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::AgentViewFailure::Denied
                    } else {
                        orchbee_workbench_protocol::AgentViewFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::PanelMetadata(request) => {
            WorkbenchResponse::PanelMetadata(orchbee_workbench_protocol::PanelMetadataResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::PanelMetadataOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::PanelMetadataFailure::Denied
                    } else {
                        orchbee_workbench_protocol::PanelMetadataFailure::Unavailable
                    },
                },
            })
        }
        WorkbenchRequest::ClientView(request) => {
            WorkbenchResponse::ClientView(orchbee_workbench_protocol::WorkbenchClientViewResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: if denied {
                    orchbee_workbench_protocol::ClientViewOutcome::Denied {}
                } else {
                    orchbee_workbench_protocol::ClientViewOutcome::Unavailable {
                        reason: orchbee_workbench_protocol::ClientViewUnavailable::Unsupported,
                    }
                },
            })
        }
        WorkbenchRequest::WorkspaceGroupClose(request) => WorkbenchResponse::WorkspaceGroupClose(
            orchbee_workbench_protocol::WorkbenchWorkspaceGroupCloseResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                operation_id: request.action.operation_id().clone(),
                outcome: if denied {
                    orchbee_workbench_protocol::WorkspaceGroupCloseOutcome::Denied {}
                } else {
                    orchbee_workbench_protocol::WorkspaceGroupCloseOutcome::Unavailable { reason: orchbee_workbench_protocol::WorkspaceGroupCloseUnavailable::ServiceUnavailable }
                },
            },
        ),
        WorkbenchRequest::TabSetClose(request) => {
            WorkbenchResponse::TabSetClose(orchbee_workbench_protocol::WorkbenchTabSetCloseResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                operation_id: request.action.operation_id().clone(),
                outcome: if denied {
                    orchbee_workbench_protocol::TabSetCloseOutcome::Denied {}
                } else {
                    orchbee_workbench_protocol::TabSetCloseOutcome::Unavailable {
                        reason:
                            orchbee_workbench_protocol::TabSetCloseUnavailable::ServiceUnavailable,
                    }
                },
            })
        }
        WorkbenchRequest::TabDuplicate(request) => WorkbenchResponse::TabDuplicate(
            orchbee_workbench_protocol::WorkbenchTabDuplicateResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                operation_id: request.action.operation_id().clone(),
                outcome: if denied {
                    orchbee_workbench_protocol::TabDuplicateOutcome::Denied {}
                } else {
                    orchbee_workbench_protocol::TabDuplicateOutcome::Unavailable {
                        reason:
                            orchbee_workbench_protocol::TabDuplicateUnavailable::ServiceUnavailable,
                    }
                },
            },
        ),
        WorkbenchRequest::SessionStop(request) => {
            WorkbenchResponse::SessionStop(orchbee_workbench_protocol::WorkbenchSessionStopResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                outcome: if denied {
                    orchbee_workbench_protocol::SessionStopOutcome::Denied {}
                } else {
                    orchbee_workbench_protocol::SessionStopOutcome::Unmanaged {}
                },
            })
        }
        WorkbenchRequest::UpdateCheck(request) => {
            WorkbenchResponse::UpdateCheck(orchbee_workbench_protocol::WorkbenchUpdateCheckResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                outcome: if denied {
                    orchbee_workbench_protocol::UpdateCheckOutcome::Denied {}
                } else {
                    orchbee_workbench_protocol::UpdateCheckOutcome::Unavailable {}
                },
                available: None,
            })
        }
        WorkbenchRequest::MachineRelease(request) => WorkbenchResponse::MachineRelease(
            orchbee_workbench_protocol::WorkbenchMachineReleaseResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                outcome: if denied {
                    orchbee_workbench_protocol::MachineReleaseOutcome::Denied {}
                } else {
                    orchbee_workbench_protocol::MachineReleaseOutcome::Unavailable {}
                },
            },
        ),
        WorkbenchRequest::WorktreeQuery(request) => WorkbenchResponse::WorktreeQuery(
            orchbee_workbench_protocol::WorkbenchWorktreeQueryResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                outcome: orchbee_workbench_protocol::WorkbenchWorktreeQueryOutcome::Failed {
                    reason: if denied {
                        orchbee_workbench_protocol::WorktreeQueryFailure::Denied {}
                    } else {
                        orchbee_workbench_protocol::WorktreeQueryFailure::Unavailable {
                            reason: WorktreeListUnavailableReason::ServerBusy,
                        }
                    },
                },
            },
        ),
        WorkbenchRequest::WorktreeOperation(request) => {
            WorkbenchResponse::WorktreeOperation(
                orchbee_workbench_protocol::WorkbenchWorktreeResult {
                    protocol_version: ProtocolVersion,
                    request_id: request.request_id,
                    operation_id: request.action.operation_id().clone(),
                    outcome: if denied {
                        orchbee_workbench_protocol::WorkbenchWorktreeOutcome::Denied {}
                    } else {
                        orchbee_workbench_protocol::WorkbenchWorktreeOutcome::Unavailable { reason: orchbee_workbench_protocol::WorktreeAdmissionFailure::ServiceUnavailable }
                    },
                },
            )
        }
        WorkbenchRequest::WorktreeListRead(read) => {
            WorkbenchResponse::WorktreeList(WorkbenchWorktreeListResult {
                protocol_version: ProtocolVersion,
                request_id: read.request_id,
                outcome: if denied {
                    WorkbenchWorktreeListOutcome::Denied {}
                } else {
                    WorkbenchWorktreeListOutcome::Unavailable {
                        reason: WorktreeListUnavailableReason::ServerBusy,
                    }
                },
            })
        }
        WorkbenchRequest::LaunchProfileCatalogRead(read) => {
            WorkbenchResponse::LaunchProfileCatalog(WorkbenchLaunchProfileCatalogResult {
                protocol_version: ProtocolVersion,
                request_id: read.request_id,
                outcome: if denied {
                    LaunchProfileCatalogOutcome::Denied {}
                } else {
                    LaunchProfileCatalogOutcome::Unavailable {
                        reason: WorkbenchSnapshotUnavailableReason::ServiceUnavailable,
                    }
                },
            })
        }
        WorkbenchRequest::TabCloseRead(read) => {
            WorkbenchResponse::TabCloseRead(WorkbenchTabCloseReadResult {
                protocol_version: ProtocolVersion,
                request_id: read.request_id,
                outcome: if denied {
                    WorkbenchTabCloseReadOutcome::Denied {}
                } else {
                    WorkbenchTabCloseReadOutcome::Unavailable {
                        reason: WorkbenchTabCloseUnavailableReason::ServerBusy,
                    }
                },
            })
        }
        WorkbenchRequest::TabCloseResume(resume) => {
            WorkbenchResponse::TabCloseResume(WorkbenchTabCloseResumeResult {
                protocol_version: ProtocolVersion,
                request_id: resume.request_id,
                session_id: resume.session_id,
                terminal_context_id: resume.terminal_context_id,
                tab_id: resume.tab_id,
                close_request_id: resume.close_request_id,
                outcome: if denied {
                    WorkbenchTabCloseResumeOutcome::Denied {}
                } else {
                    WorkbenchTabCloseResumeOutcome::Unavailable {
                        reason: WorkbenchTabCloseUnavailableReason::ServerBusy,
                    }
                },
            })
        }
        WorkbenchRequest::WorkspaceCloseRead(read) => {
            WorkbenchResponse::WorkspaceCloseRead(WorkbenchWorkspaceCloseReadResult {
                protocol_version: ProtocolVersion,
                request_id: read.request_id,
                outcome: if denied {
                    WorkbenchWorkspaceCloseReadOutcome::Denied {}
                } else {
                    WorkbenchWorkspaceCloseReadOutcome::Unavailable {
                        reason: WorkbenchTabCloseUnavailableReason::ServerBusy,
                    }
                },
            })
        }
        WorkbenchRequest::WorkspaceCloseResume(resume) => {
            WorkbenchResponse::WorkspaceCloseResume(WorkbenchWorkspaceCloseResumeResult {
                protocol_version: ProtocolVersion,
                request_id: resume.request_id,
                session_id: resume.session_id,
                workspace_id: resume.workspace_id,
                close_request_id: resume.close_request_id,
                outcome: if denied {
                    WorkbenchWorkspaceCloseResumeOutcome::Denied {}
                } else {
                    WorkbenchWorkspaceCloseResumeOutcome::Unavailable {
                        reason: WorkbenchTabCloseUnavailableReason::ServerBusy,
                    }
                },
            })
        }
        WorkbenchRequest::SnapshotRead(intent) => {
            WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                protocol_version: ProtocolVersion,
                request_id: intent.request_id,
                outcome: if denied {
                    WorkbenchSnapshotOutcome::Denied {}
                } else {
                    WorkbenchSnapshotOutcome::Unavailable {
                        reason: WorkbenchSnapshotUnavailableReason::ServiceUnavailable,
                    }
                },
            })
        }
        WorkbenchRequest::PublicationRead(intent) => {
            WorkbenchResponse::Publication(WorkbenchPublicationResult {
                protocol_version: ProtocolVersion,
                request_id: intent.request_id,
                outcome: if denied {
                    WorkbenchPublicationOutcome::Denied {}
                } else {
                    WorkbenchPublicationOutcome::Unavailable {
                        reason: WorkbenchSnapshotUnavailableReason::ServiceUnavailable,
                    }
                },
            })
        }
        WorkbenchRequest::Command(command) => WorkbenchResponse::Command(WorkbenchCommandResult {
            protocol_version: ProtocolVersion,
            request_id: command.request_id,
            outcome: if denied {
                WorkbenchCommandOutcome::Denied {}
            } else {
                WorkbenchCommandOutcome::Unavailable {
                    reason: WorkbenchCommandUnavailableReason::ServiceUnavailable,
                }
            },
        }),
    }
}

/// The authenticated Connection, rather than a caller-controlled payload, owns view publication.
pub(crate) struct WorkbenchClientConnection<'a> {
    service: &'a WorkbenchService,
    generation: std::num::NonZeroU64,
    /// The Client's handshake answer lists `configured-command-source-exited`, so its configured
    /// commands may be refused with `source-exited`; any other Client reads `unavailable`.
    names_source_exited: bool,
    /// What the Client's handshake answer lets this connection name.
    named: Naming,
    view_lane: std::sync::Mutex<Option<orchbee_workbench_protocol::MultiplexLaneId>>,
    /// The Agent conversations this connection shows, which its File Bar relay follows.
    conversations: Arc<AgentConversations>,
    /// The Agent interfaces this connection reads, whose terminals the Server reads for it.
    interfaces: agent_interfaces::AgentInterfaces,
    event_capture: Arc<std::sync::atomic::AtomicBool>,
    events: std::sync::Mutex<
        std::collections::BTreeMap<
            orchbee_workbench_protocol::WorkbenchRequestId,
            events::Subscription,
        >,
    >,
    /// The `workbench.processes` streams this connection reads, for which the Server reads the
    /// machines.
    process_watches: processes::ProcessWatches,
    /// The page operations this connection waits for.
    page_operations: pages::PageOperations,
    /// The leave checks this connection's commands wait for.
    leave_checks: leave_checks::LeaveChecks,
}
impl WorkbenchClientConnection<'_> {
    /// Records whether the Client's handshake answer lists `configured-command-source-exited`.
    pub(crate) fn naming_source_exited(mut self, named: bool) -> Self {
        self.names_source_exited = named;
        self
    }
    /// Records what the Client's handshake answer lets this connection name.
    pub(crate) fn naming(mut self, named: Naming) -> Self {
        self.named = named;
        self
    }
    /// The Agent conversations this connection shows, for its File Bar relay.
    pub(crate) fn agent_conversations(&self) -> Arc<AgentConversations> {
        Arc::clone(&self.conversations)
    }
    /// The record of the conversation the Agent of a Presentation is in, comes back to or left, or
    /// that of the conversation's subagent `subagent`, for this connection's conversation stream
    /// `request`, whose Client last knew `last` there: only a Client whose answer lists
    /// `agent-conversation-record` and that may create terminals, as following it on the File Bar
    /// needs, reads one.
    fn agent_conversation(
        &self,
        request: &orchbee_workbench_protocol::PanelAgentRequest,
        presentation: &orchbee_workbench_protocol::TerminalPresentationId,
        subagent: Option<&str>,
        last: Option<&orchbee_workbench_protocol::AgentConversationName>,
    ) -> orchbee_workbench_protocol::PanelAgentResult {
        use orchbee_workbench_protocol::{
            PanelAgentFailure as Failure, PanelAgentOutcome as Outcome, PanelAgentResult,
        };
        let outcome = if !self.named.agent_conversation_record {
            Outcome::Failed {
                reason: Failure::Unavailable,
            }
        } else if !self.service.policy.read || !self.service.policy.create_terminal {
            Outcome::Failed {
                reason: Failure::Denied,
            }
        } else if self
            .service
            .terminals
            .workbench_session_matches(&request.session_id)
            != Some(true)
        {
            Outcome::Failed {
                reason: Failure::SessionMismatch,
            }
        } else {
            let terminals = &self.service.terminals;
            let conversation = self.conversations.answer(
                &request.request_id,
                presentation,
                (subagent.is_some(), last.is_some()),
                || terminals.agent_exited(presentation),
                |memory| {
                    let machines = self.named.agent_conversation_machines;
                    terminals.agent_conversation(presentation, subagent, last, machines, memory)
                },
                || terminals.name_moved_conversation(),
            );
            Outcome::Conversation {
                presentation_id: presentation.clone(),
                conversation,
            }
        };
        PanelAgentResult {
            protocol_version: request.protocol_version,
            request_id: request.request_id.clone(),
            session_id: request.session_id.clone(),
            outcome,
        }
    }
    /// The interface the Agent of a Presentation shows now, for this connection's interface
    /// stream `request`: only a Client whose answer lists `agent-interface` reads one.
    fn agent_interface(
        &self,
        request: &orchbee_workbench_protocol::PanelAgentRequest,
        presentation: &orchbee_workbench_protocol::TerminalPresentationId,
    ) -> orchbee_workbench_protocol::PanelAgentResult {
        use orchbee_workbench_protocol::{
            PanelAgentFailure as Failure, PanelAgentOutcome as Outcome, PanelAgentResult,
        };
        let answer = if !self.named.agent_interface {
            Err(Failure::Unavailable)
        } else if !self.service.policy.read {
            Err(Failure::Denied)
        } else {
            // The record of a side question reaches only a Client that may read the Agent's
            // records, as the conversation stream does.
            self.interfaces.answer(
                &request.request_id,
                (&request.session_id, presentation),
                self.service.policy.create_terminal,
                &self.service.terminals,
                || self.conversations.shown(presentation),
            )
        };
        let answer = answer.map(|(binding, mut interface, size)| {
            if !self.named.agent_screen_rows {
                leave_screen_rows_out(&mut interface);
            }
            if !self.named.agent_exit_hint {
                interface.disarm();
            }
            (binding, interface, size)
        });
        PanelAgentResult {
            protocol_version: request.protocol_version,
            request_id: request.request_id.clone(),
            session_id: request.session_id.clone(),
            outcome: match answer {
                Ok((binding, interface, size)) => Outcome::Interface {
                    interface: Box::new(interface),
                    presentation_id: presentation.clone(),
                    size,
                    start: match &binding {
                        _ if !self.named.agent_start_message => None,
                        Some(binding) => self
                            .service
                            .terminals
                            .first_message(binding, self.named.agent_drafts),
                        // A draft's start that went back to it.
                        None => self
                            .service
                            .terminals
                            .returned_start(presentation, self.named.agent_drafts),
                    },
                    binding,
                },
                Err(reason) => Outcome::Failed { reason },
            },
        }
    }
    /// Forgets this connection's title listening. When it was in front, the Clients still listening
    /// are asked again, so the one now in front shows the current title without waiting for
    /// another change.
    fn stop_title_listening(&self) {
        let foreground = self
            .service
            .window_titles
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .disconnect(self.generation);
        if foreground {
            self.service.changes.notify();
        }
    }
    pub(crate) fn cancel_subscription(&self, request: &WorkbenchRequest) {
        match request {
            WorkbenchRequest::WindowTitle(_) => self.stop_title_listening(),
            WorkbenchRequest::Notification(_) => self
                .service
                .notifications
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner())
                .disconnect(self.generation),
            WorkbenchRequest::Events(events) => {
                self.events
                    .lock()
                    .unwrap_or_else(|poisoned| poisoned.into_inner())
                    .remove(events.action.subscription_id());
            }
            WorkbenchRequest::PanelAgent(request)
                if matches!(
                    request.action,
                    orchbee_workbench_protocol::PanelAgentAction::Conversation { .. }
                ) =>
            {
                self.conversations.end(&request.request_id);
            }
            WorkbenchRequest::PanelAgent(request)
                if matches!(
                    request.action,
                    orchbee_workbench_protocol::PanelAgentAction::Interface { .. }
                ) =>
            {
                self.interfaces.end(&request.request_id);
            }
            WorkbenchRequest::Processes(request) => self.process_watches.end(&request.request_id),
            WorkbenchRequest::PageHost(request)
                if matches!(
                    request.action,
                    orchbee_workbench_protocol::PageHostAction::Attach { .. }
                ) =>
            {
                self.page_host_stream_ended(&request.request_id);
            }
            WorkbenchRequest::PageOperation(request) => {
                self.abandon_page_operation(&request.request_id);
            }
            request => {
                if let Some(request_id) = leave_checked(request) {
                    self.abandon_leave_check(request_id);
                }
            }
        }
    }
    pub(crate) fn watch_changes(&self, signal: &Arc<orchbee_server::SessionChangeSignal>) {
        self.service.changes.watch(signal);
        if let Some(journal) = self.service.terminals.event_journal() {
            journal.watch(signal);
        }
        self.service.terminals.watch_configuration(signal);
        self.service.terminals.watch_titles(signal);
        self.service.terminals.watch_agent_catalog(signal);
        self.service.terminals.watch_terminal_runtime(signal);
        self.service.terminals.watch_processes(signal);
        self.service.terminals.watch_agent_confirmations(signal);
        self.service.terminals.watch_quota_resumes(signal);
        self.service.terminals.watch_navigation_icons(signal);
    }
    /// Metadata expiry and the page registry's are owner deadlines; the carrier waits without
    /// holding the Session gate.
    pub(crate) fn maintain_subscription_deadline(
        &self,
    ) -> std::io::Result<Option<std::time::Instant>> {
        let events = self
            .service
            .terminals
            .maintain_event_deadline()
            .map_err(|_| std::io::Error::from(std::io::ErrorKind::ConnectionAborted))?;
        let pages = self.service.maintain_pages();
        Ok(events.into_iter().chain(pages).min())
    }
    pub(crate) fn execute(&self, request: WorkbenchRequest) -> WorkbenchExecution {
        self.execute_scoped(request, orchbee_workbench_protocol::MultiplexLaneId::ROOT)
    }
    pub(crate) fn close_lane(&self, lane: orchbee_workbench_protocol::MultiplexLaneId) {
        let mut owner = self
            .view_lane
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if *owner == Some(lane) {
            let mut views = self
                .service
                .client_views
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            views.disconnect(self.generation, std::time::Instant::now());
            self.service.desktop_views(&views);
            drop(views);
            *owner = None;
            self.service.changes.notify();
        }
        drop(owner);
        self.service.terminals.disconnect_lane_popup(
            crate::local_terminal_service::PopupOwner::new(self.generation, lane),
        );
    }
    pub(crate) fn execute_scoped(
        &self,
        request: WorkbenchRequest,
        lane: orchbee_workbench_protocol::MultiplexLaneId,
    ) -> WorkbenchExecution {
        let changes = !subscription_request(&request);
        let result = self.execute_inner(request, lane);
        if changes {
            self.service.changes.notify();
        }
        let result = if self.named.worktrees_path {
            result
        } else {
            self.earlier_worktree_location(result)
        };
        named_for_client(result, self.named)
    }

    /// A configuration answer in the sealed shape a Client without `worktrees-path`, such as
    /// 0.1.0-beta.31, reads: `worktreesDirectory`, the folder the Session's rule places checkouts
    /// under where the earlier key can state it, else null, which leaves each create without a
    /// path to this Server's rule.
    fn earlier_worktree_location(&self, execution: WorkbenchExecution) -> WorkbenchExecution {
        use orchbee_workbench_protocol::ConfigurationOutcome as Outcome;
        let WorkbenchExecution::Response(WorkbenchResponse::Configuration(mut result)) = execution
        else {
            return execution;
        };
        if let Outcome::Current { snapshot } | Outcome::Reloaded { snapshot, .. } =
            &mut result.outcome
        {
            *snapshot = self
                .service
                .terminals
                .configuration_for_earlier_peer(snapshot.clone());
        }
        WorkbenchExecution::Response(WorkbenchResponse::Configuration(result))
    }

    fn execute_inner(
        &self,
        request: WorkbenchRequest,
        lane: orchbee_workbench_protocol::MultiplexLaneId,
    ) -> WorkbenchExecution {
        let owner = crate::local_terminal_service::PopupOwner::new(self.generation, lane);
        if (!self.named.workbench_web_pages && request.names_web_pages())
            || (!self.named.workbench_local_pages && request.names_local_pages())
            || (!self.named.workbench_processes && request.names_processes())
            || (!self.named.workbench_usage && request.names_usage())
        {
            return WorkbenchExecution::Response(unavailable_or_denied(request, true));
        }
        // Only a Client that knows that machines have Agent catalogs asks for one.
        if matches!(&request, WorkbenchRequest::AgentCatalog(catalog) if catalog.machine.is_some())
            && !self.named.agent_conversation_machines
        {
            return WorkbenchExecution::Response(unavailable_or_denied(request, false));
        }
        if let WorkbenchRequest::Processes(processes) = request {
            return WorkbenchExecution::Response(self.processes(processes));
        }
        if let WorkbenchRequest::Usage(usage) = request {
            return WorkbenchExecution::Response(self.usage(usage));
        }
        // The Session's page host attaches through its Desktop's own connection, which alone
        // reports what a page shows and that a profile's logins are cleared.
        match &request {
            WorkbenchRequest::PageHost(host) => {
                return WorkbenchExecution::Response(WorkbenchResponse::PageHost(
                    self.page_host(host),
                ));
            }
            WorkbenchRequest::PageOperation(operation) => return self.page_operation(operation),
            WorkbenchRequest::Command(command) => match &command.action {
                WorkbenchAction::WebContentUpdate {
                    content_id,
                    url,
                    file_url,
                    title,
                } => {
                    let update = crate::page_registry::PageUpdate {
                        address: orchbee_workbench_protocol::WebContentAddress::named(
                            url.clone(),
                            file_url.clone(),
                        ),
                        title: title.clone(),
                    };
                    return WorkbenchExecution::Response(WorkbenchResponse::Command(
                        WorkbenchCommandResult {
                            protocol_version: ProtocolVersion,
                            request_id: command.request_id.clone(),
                            outcome: self.update_web_content(
                                &command.session_id,
                                content_id,
                                update,
                            ),
                        },
                    ));
                }
                WorkbenchAction::BrowserProfileDeleteComplete { .. } if !self.hosts_pages() => {
                    return WorkbenchExecution::Response(unavailable_or_denied(request, true));
                }
                _ => {}
            },
            _ => {}
        }
        if let WorkbenchRequest::PaneGraphics(graphics) = &request {
            let allowed = if graphics.action.writes() {
                self.service.policy.manage_navigation
            } else {
                self.service.policy.read
            };
            if !allowed {
                return WorkbenchExecution::Response(unavailable_or_denied(request, true));
            }
            return WorkbenchExecution::Response(WorkbenchResponse::PaneGraphics(
                self.pane_graphics(graphics.clone()),
            ));
        }
        if let WorkbenchRequest::Events(events) = &request {
            return WorkbenchExecution::Response(WorkbenchResponse::Events(
                self.semantic_events(events.clone()),
            ));
        }
        if let WorkbenchRequest::PanelAgent(agent) = &request
            && let orchbee_workbench_protocol::PanelAgentAction::Conversation {
                presentation_id,
                last,
                subagent_id,
            } = &agent.action
        {
            return WorkbenchExecution::Response(WorkbenchResponse::PanelAgent(
                self.agent_conversation(
                    agent,
                    presentation_id,
                    subagent_id.as_deref(),
                    last.as_ref(),
                ),
            ));
        }
        if let WorkbenchRequest::PanelAgent(agent) = &request
            && let orchbee_workbench_protocol::PanelAgentAction::Interface { presentation_id } =
                &agent.action
        {
            return WorkbenchExecution::Response(WorkbenchResponse::PanelAgent(
                self.agent_interface(agent, presentation_id),
            ));
        }
        if let WorkbenchRequest::PanelAgent(agent) = &request
            && matches!(
                agent.action,
                orchbee_workbench_protocol::PanelAgentAction::InterfaceAct { .. }
            )
        {
            if !self.service.policy.manage_navigation {
                return WorkbenchExecution::Response(unavailable_or_denied(request, true));
            }
            return WorkbenchExecution::Response(WorkbenchResponse::PanelAgent(
                self.service.terminals.execute_agent_interface(agent),
            ));
        }
        if let WorkbenchRequest::AgentLookup(lookup) = &request {
            return WorkbenchExecution::Response(self.agent_lookup(lookup));
        }
        if let WorkbenchRequest::WorkspaceGit(read) = &request {
            if !self.service.policy.read {
                return WorkbenchExecution::Response(unavailable_or_denied(request, true));
            }
            // Counting lines costs the Workspace's machine more Git work than the branch read, so
            // only a Client that shows them has them counted.
            let shown = crate::local_terminal_service::ShownGitFacts {
                changes: self.named.workspace_git_changes,
                repositories: self.named.worktree_sets,
            };
            return WorkbenchExecution::Response(WorkbenchResponse::WorkspaceGit(
                self.service
                    .terminals
                    .execute_workspace_git(read.clone(), shown),
            ));
        }
        if let WorkbenchRequest::ConfiguredCommand(command) = &request {
            return WorkbenchExecution::Response(WorkbenchResponse::ConfiguredCommand(
                self.configured_command(command.clone(), owner),
            ));
        }
        if let WorkbenchRequest::Plugin(plugin) = &request
            && matches!(
                plugin.action,
                orchbee_workbench_protocol::PluginAction::PopupOpen { .. }
                    | orchbee_workbench_protocol::PluginAction::PopupRead { .. }
                    | orchbee_workbench_protocol::PluginAction::PopupClose { .. }
            )
        {
            let allowed = self.service.policy.read
                && match plugin.action {
                    orchbee_workbench_protocol::PluginAction::PopupOpen { .. } => {
                        self.service.policy.create_terminal
                            && self.service.policy.manage_terminal_lifecycle
                    }
                    orchbee_workbench_protocol::PluginAction::PopupClose { .. } => {
                        self.service.policy.manage_terminal_lifecycle
                    }
                    orchbee_workbench_protocol::PluginAction::PopupRead { .. }
                    | orchbee_workbench_protocol::PluginAction::PanelObserve { .. }
                    | orchbee_workbench_protocol::PluginAction::PanelGet { .. }
                    | orchbee_workbench_protocol::PluginAction::Invoke { .. }
                    | orchbee_workbench_protocol::PluginAction::Logs { .. }
                    | orchbee_workbench_protocol::PluginAction::Get { .. }
                    | orchbee_workbench_protocol::PluginAction::Cancel { .. } => true,
                };
            if !allowed {
                return WorkbenchExecution::Response(unavailable_or_denied(request, true));
            }
            return WorkbenchExecution::Response(WorkbenchResponse::Plugin(
                self.service.terminals.execute_popup(owner, plugin.clone()),
            ));
        }
        if let WorkbenchRequest::WindowTitle(request) = &request {
            use orchbee_workbench_protocol::{
                WindowTitleAction, WindowTitleFailure as Failure, WindowTitleOutcome,
                WindowTitleResult,
            };
            let allowed = self.service.policy.read
                && (!matches!(
                    request.action,
                    WindowTitleAction::Set { .. } | WindowTitleAction::Clear {}
                ) || self.service.policy.manage_navigation);
            let outcome = if !allowed {
                WindowTitleOutcome::Failed {
                    reason: Failure::Denied,
                }
            } else if self
                .service
                .terminals
                .workbench_session_matches(&request.session_id)
                != Some(true)
            {
                WindowTitleOutcome::Failed {
                    reason: Failure::SessionMismatch,
                }
            } else if let Ok(mut registry) = self.service.window_titles.lock() {
                let Ok(profile) = self.service.terminals.window_title_configuration() else {
                    return WorkbenchExecution::Response(unavailable_or_denied(
                        WorkbenchRequest::WindowTitle(request.clone()),
                        false,
                    ));
                };
                registry.configure(&profile);
                registry.execute(
                    self.generation,
                    request.request_id.clone(),
                    request.action.clone(),
                    std::time::Instant::now(),
                )
            } else {
                WindowTitleOutcome::Failed {
                    reason: Failure::Unavailable,
                }
            };
            return WorkbenchExecution::Response(WorkbenchResponse::WindowTitle(
                WindowTitleResult {
                    protocol_version: request.protocol_version,
                    request_id: request.request_id.clone(),
                    session_id: request.session_id.clone(),
                    outcome,
                },
            ));
        }
        if let WorkbenchRequest::Notification(request) = &request {
            use orchbee_workbench_protocol::{
                NotificationAction, NotificationFailure as Failure, NotificationOutcome,
                NotificationResult,
            };
            let allowed = self.service.policy.read
                && (!matches!(request.action, NotificationAction::Show { .. })
                    || self.service.policy.manage_navigation);
            let outcome = if !allowed {
                NotificationOutcome::Failed {
                    reason: Failure::Denied,
                }
            } else if self
                .service
                .terminals
                .workbench_session_matches(&request.session_id)
                != Some(true)
            {
                NotificationOutcome::Failed {
                    reason: Failure::SessionMismatch,
                }
            } else if let Ok(mut registry) = self.service.notifications.lock() {
                let Ok(disabled) = self.service.terminals.notifications_disabled() else {
                    return WorkbenchExecution::Response(unavailable_or_denied(
                        WorkbenchRequest::Notification(request.clone()),
                        false,
                    ));
                };
                registry.disabled = disabled;
                registry.execute(
                    self.generation,
                    request.request_id.clone(),
                    request.action.clone(),
                    std::time::Instant::now(),
                )
            } else {
                NotificationOutcome::Failed {
                    reason: Failure::Unavailable,
                }
            };
            return WorkbenchExecution::Response(WorkbenchResponse::Notification(
                NotificationResult {
                    protocol_version: request.protocol_version,
                    request_id: request.request_id.clone(),
                    session_id: request.session_id.clone(),
                    outcome,
                },
            ));
        }
        if let WorkbenchRequest::ClientView(request) = request {
            use orchbee_workbench_protocol::{
                ClientViewAction, ClientViewControlReason, ClientViewIntent, ClientViewOutcome,
                ClientViewUnavailable, WorkbenchClientViewResult,
            };
            let allowed = self.service.policy.read
                && (!matches!(request.action, ClientViewAction::Submit { .. })
                    || self.service.policy.manage_navigation);
            let outcome = if !allowed
                || self
                    .service
                    .terminals
                    .workbench_session_matches(&request.session_id)
                    != Some(true)
            {
                ClientViewOutcome::Denied {}
            } else if matches!(request.action, ClientViewAction::Synchronize { .. }) {
                // One logical owner publishes this physical Client's view. Other lanes may
                // read or submit controls, but cannot transfer or acknowledge its deliveries.
                let mut owner = self
                    .view_lane
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner);
                if owner.is_some_and(|owner| owner != lane) {
                    ClientViewOutcome::Conflict {}
                } else if let Ok(mut registry) = self.service.client_views.lock() {
                    let outcome = registry.execute(
                        self.generation,
                        self.named.view_capabilities(),
                        request.action,
                        std::time::Instant::now(),
                    );
                    if matches!(outcome, ClientViewOutcome::Synchronized { .. }) {
                        *owner = Some(lane);
                    }
                    self.service.desktop_views(&registry);
                    outcome
                } else {
                    ClientViewOutcome::Unavailable {
                        reason: ClientViewUnavailable::ServerBusy,
                    }
                }
            } else {
                // Read before the registry lock, which the view lane's holder takes after it.
                let refused = matches!(
                    &request.action,
                    ClientViewAction::Submit { command }
                        if matches!(command.intent, ClientViewIntent::Peek { .. })
                ) && self.refuses_agent_pages();
                if let Ok(mut registry) = self.service.client_views.lock() {
                    let now = std::time::Instant::now();
                    match request.action {
                        ClientViewAction::Submit { command } if refused => registry.refuse(
                            *command,
                            ClientViewControlReason::AgentPagesDisabled,
                            now,
                        ),
                        action => registry.execute(
                            self.generation,
                            self.named.view_capabilities(),
                            action,
                            now,
                        ),
                    }
                } else {
                    ClientViewOutcome::Unavailable {
                        reason: ClientViewUnavailable::ServerBusy,
                    }
                }
            };
            return WorkbenchExecution::Response(WorkbenchResponse::ClientView(
                WorkbenchClientViewResult {
                    protocol_version: ProtocolVersion,
                    request_id: request.request_id,
                    session_id: request.session_id,
                    outcome,
                },
            ));
        }
        let agent_pages_refused = self.refuses_agent_pages();
        let reader = self.named.reader();
        // A Client that reads web pages waits for the leave checks of those its command unloads;
        // any other is refused the closes that hold pages and cannot name a page it would move.
        if reader.reads_web_pages() && leave_checked(&request).is_some() {
            return self.execute_leaving(request, reader, agent_pages_refused);
        }
        self.service
            .execute_for(request, reader, agent_pages_refused)
    }

    /// Whether the Session refuses page requests from this Connection: the setting that lets
    /// Agents use web pages is off, and no window publishes its view here, so they come through
    /// the Session API.
    fn refuses_agent_pages(&self) -> bool {
        !self.shows_window() && !self.service.terminals.agent_web_pages_allowed()
    }

    /// Whether a window publishes its view on this Connection. The Desktop and the TUI publish
    /// their views on the Connection they send commands on; the Session API publishes none.
    fn shows_window(&self) -> bool {
        self.view_lane
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .is_some()
    }
}
impl Drop for WorkbenchClientConnection<'_> {
    fn drop(&mut self) {
        self.service.terminals.disconnect_graphics(self.generation);
        self.service.terminals.disconnect_popup(self.generation);
        let mut registry = self
            .service
            .client_views
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        registry.disconnect(self.generation, std::time::Instant::now());
        self.service.desktop_views(&registry);
        drop(registry);
        self.pages_disconnect();
        self.service
            .notifications
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .disconnect(self.generation);
        self.stop_title_listening();
    }
}

/// What a Client can decode only when its handshake answer lists the capability of the same name:
/// two `unavailable` reasons, a terminal runtime's machines, their update and elevated-hub states
/// and stops, a
/// Panel's child terminals past the first 16, a control that focuses one exact terminal, a launch
/// failure's cause, a restore's hold of a terminal that had ended before the restart, each Agent
/// provider that joined the startable catalog after a release sealed it, the configuration
/// snapshot's Worktree location rule, the settings snapshot's repositories, and a launch kind of a
/// terminal's process sample.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct Naming {
    /// `terminal-limit-reached`: the Session already holds its bound of terminals.
    pub(crate) terminal_limit: bool,
    /// `machine-disconnected`: a person disconnected the machine whose node would run the
    /// terminal.
    pub(crate) machine_disconnected: bool,
    /// `terminal-runtime-machines`: the machines whose remote node serves none of the Session's
    /// terminals.
    pub(crate) runtime_machines: bool,
    /// `terminal-runtime-machine-updates`: a machine whose node is lost while Orchbee is
    /// installed there, or while it or this computer needs an update.
    pub(crate) runtime_machine_updates: bool,
    /// `terminal-runtime-hub-elevated`: a machine whose node is lost while an Orchbee running as
    /// administrator keeps the machine hub, which refuses this Server.
    pub(crate) runtime_hub_elevated: bool,
    /// `terminal-runtime-stops`: the Presentations whose terminal a machine stopped.
    pub(crate) runtime_stops: bool,
    /// `unbounded-child-terminals`: every child terminal of a Panel, however many it holds.
    pub(crate) unbounded_children: bool,
    /// `terminal-focus`: a Client view control that shows one exact terminal of a Panel.
    pub(crate) terminal_focus: bool,
    /// `launch-failure-cause`: the directory that kept a Presentation's terminal from starting,
    /// and why.
    pub(crate) launch_failure_cause: bool,
    /// `ended-before-restart`: a restore held a Presentation whose terminal had ended before the
    /// restart, and how it ended.
    pub(crate) ended_before_restart: bool,
    /// `client-kind`: whether a Client view comes from a Desktop window or a TUI.
    pub(crate) client_kind: bool,
    /// `workspace-git-changes`: the lines a Workspace's uncommitted changes add and remove.
    pub(crate) workspace_git_changes: bool,
    /// `agent-provider-doubao`: Doubao CLI as an Agent provider.
    pub(crate) agent_provider_doubao: bool,
    /// `agent-screen-rows`: the rows of an Agent's screen in the `interface` stream.
    pub(crate) agent_screen_rows: bool,
    /// `agent-exit-hint`: that the next Ctrl+C ends the Agent, in the same stream.
    pub(crate) agent_exit_hint: bool,
    /// `worktrees-path`: the configuration snapshot's Worktree location rule.
    pub(crate) worktrees_path: bool,
    /// `worktree-branch-removal`: what became of the branch a Worktree removal deleted.
    pub(crate) worktree_branch_removal: bool,
    /// `worktree-progress`: how many files a Worktree operation has written or deleted, and what
    /// was in use when one could not be deleted.
    pub(crate) worktree_progress: bool,
    /// `worktree-repositories`: each repository's Worktree settings in a settings snapshot.
    pub(crate) worktree_repositories: bool,
    /// `worktree-sets`: the worktrees of several repositories in one Workspace's folder.
    pub(crate) worktree_sets: bool,
    /// `workbench-areas`: Areas of Tabs beside a Workspace's first, Panels whose contents are not
    /// one terminal, the commands over them and the `content-focus` control.
    pub(crate) workbench_areas: bool,
    /// `workbench-web-pages`: web pages and browser profiles.
    pub(crate) workbench_web_pages: bool,
    /// `workbench-local-pages`: web pages that show a file of their machine.
    pub(crate) workbench_local_pages: bool,
    /// `workbench-processes`: the processes content and what runs in the Session's terminals.
    pub(crate) workbench_processes: bool,
    /// `workbench-usage`: the usage content and what a machine's Agents used.
    pub(crate) workbench_usage: bool,
    /// `agent-conversation-record`: the Panel Agent `conversation` stream, whose records the
    /// connection follows on its File Bar.
    pub(crate) agent_conversation_record: bool,
    /// `agent-conversation-machines`: the same for an Agent on another machine, and the Agent
    /// lookups about one.
    pub(crate) agent_conversation_machines: bool,
    /// `agent-interface`: the Panel Agent `interface` stream.
    pub(crate) agent_interface: bool,
    /// `agent-start-choices`: the `start-options` Agent lookup.
    pub(crate) agent_start_choices: bool,
    /// `agent-start-message`: how the first message of an Agent's start stands, in the
    /// `interface` stream's `start`.
    pub(crate) agent_start_message: bool,
    /// `agent-command-list`: the `commands` Agent lookup.
    pub(crate) agent_command_list: bool,
    /// `agent-earlier-conversations`: the `conversations` Agent lookup.
    pub(crate) agent_earlier_conversations: bool,
    /// `agent-drafts`: Presentations that hold a draft of an Agent's start, and the last screen of
    /// a start that went back to its draft after its Agent exited.
    pub(crate) agent_drafts: bool,
    /// `agent-new-conversation`: the new conversation a draft's start names its Presentation by.
    pub(crate) agent_new_conversation: bool,
    /// `agent-conversation-title`: the title of the conversation the Agent in a Presentation's
    /// terminal holds.
    pub(crate) agent_conversation_title: bool,
    /// `managed-fish`: the launch kind of a fish given the managed startup, which the Client's
    /// terminal connections name.
    pub(crate) managed_fish: bool,
    /// `agent-state-since`: when the Agent of a state checkpoint began to show its display state.
    pub(crate) agent_state_since: bool,
}
impl Naming {
    /// How this Client reads the projection.
    pub(crate) fn reader(self) -> orchbee_server::PublicationReader {
        use orchbee_server::ContentKinds;
        let known = [
            (self.workbench_web_pages, ContentKinds::WEB_PAGES),
            (self.workbench_local_pages, ContentKinds::LOCAL_PAGES),
            (self.workbench_processes, ContentKinds::PROCESSES),
            (self.workbench_usage, ContentKinds::USAGE),
        ]
        .into_iter()
        .filter(|(listed, _)| *listed)
        .fold(ContentKinds::NONE, |known, (_, kind)| known.with(kind));
        orchbee_server::PublicationReader::of(self.workbench_areas, known)
    }

    /// What this Client's view depends on that its handshake answer lists.
    pub(crate) fn view_capabilities(self) -> crate::client_view_registry::ViewCapabilities {
        crate::client_view_registry::ViewCapabilities {
            terminal_focus: self.terminal_focus,
            content_focus: self.workbench_areas,
            workspace_view: self.workbench_areas,
            unsaved_contents: self.workbench_areas,
            shown_tabs: self.workbench_areas,
            peek: self.workbench_web_pages,
        }
    }
}

/// Whether a Client decodes the Agent provider whose canonical id is `id`: one of
/// [`orchbee_workbench_protocol::NEGOTIATED_AGENT_PROVIDER_IDS`] only under its own capability.
fn names_provider(named: Naming, id: &str) -> bool {
    match id {
        "doubao" => named.agent_provider_doubao,
        _ => true,
    }
}

/// Leaves `interface` what a Client without `agent-screen-rows` decodes.
fn leave_screen_rows_out(interface: &mut orchbee_workbench_protocol::AgentInterface) {
    use orchbee_workbench_protocol::AgentInterface;
    match interface {
        AgentInterface::Read { status_line, .. } => *status_line = None,
        AgentInterface::Unknown {
            screen, version, ..
        } => {
            *screen = None;
            *version = None;
        }
        AgentInterface::Pending {} | AgentInterface::Absent { .. } => {}
    }
}

/// The most child terminals of one Panel that a Client without `unbounded-child-terminals`, such as
/// 0.1.0-beta.27, decodes: it refuses a projection whose Panel holds more.
const EARLIER_CLIENT_CHILD_TERMINALS: usize = 16;

/// Leaves each Panel of `context` only the child terminals a Client without
/// `unbounded-child-terminals` decodes, the first ones in their order.
fn earlier_client_children(context: &mut orchbee_workbench_protocol::TerminalContext) {
    fn panels(node: &mut orchbee_workbench_protocol::PanelNode) {
        match node {
            orchbee_workbench_protocol::PanelNode::Panel(panel) => {
                for terminal in panel.terminals_mut() {
                    terminal
                        .child_presentations
                        .truncate(EARLIER_CLIENT_CHILD_TERMINALS);
                }
            }
            orchbee_workbench_protocol::PanelNode::Split { children, .. } => {
                for slot in children.iter_mut() {
                    panels(&mut slot.node);
                }
            }
        }
    }
    for tab in &mut context.tabs {
        panels(&mut tab.root);
    }
}

/// Leaves a Worktree operation's status what a Client without `worktree-progress`, such as
/// 0.1.0-beta.34, decodes: no file counts, and for something in use the failed deletion that its
/// own release's Server answered.
fn earlier_client_worktree(status: &mut orchbee_workbench_protocol::WorktreeOperationStatus) {
    use orchbee_workbench_protocol::{
        WorktreeGitError, WorktreeGitStage, WorktreeOperationFailure as Failure,
        WorktreeOperationStatus as Status,
    };
    let earlier = |failure: &mut Failure| {
        if matches!(failure, Failure::FileInUse { .. }) {
            *failure = Failure::Git {
                stage: WorktreeGitStage::Mutate,
                error: WorktreeGitError::Io,
                status: None,
                diagnostics: Vec::new(),
            };
        }
    };
    let progress = match status {
        Status::Pending { progress, .. } => progress,
        Status::Failed {
            reason, progress, ..
        } => {
            earlier(reason);
            progress
        }
        Status::Opened { .. } | Status::Removed { .. } | Status::Deleted { .. } => return,
    };
    progress.files = None;
    if let Some(failure) = progress
        .restoration
        .as_mut()
        .and_then(|restoration| restoration.failure.as_mut())
    {
        earlier(failure);
    }
}

/// The answer a Client reads. One whose handshake answer lacks a reason's capability cannot
/// decode that reason, so it reads its own release's answer to the same refusal: `server-busy` for
/// `terminal-limit-reached` and `no-compatible-worker` for `machine-disconnected`. Nothing was
/// created either way, and no other outcome changes. One without `terminal-runtime-machines` or
/// `terminal-runtime-stops` would refuse a terminal runtime that names machines or stops, so it
/// reads the runtime without them. One without `terminal-runtime-machine-updates` would refuse a
/// machine `updating`, `needs-update` or `local-needs-update`, so it reads each `reconnecting`,
/// as its own release named that node. One without `unbounded-child-terminals` would refuse a
/// projection whose Panel holds more than 16 child terminals, so it reads each Panel with only its
/// first 16; a Panel's later children stay running, and they show in every Client that has it. One
/// without `launch-failure-cause` would refuse a Presentation whose launch failure names its cause,
/// so every Snapshot, Delta and layout event it reads carries each such failure without its cause
/// and directory. One without `ended-before-restart` would refuse a Presentation held because its
/// terminal had ended before the restart, so it reads that Presentation without a launch failure,
/// as one whose terminal has not started. One without `agent-provider-doubao` would refuse any
/// answer that names Doubao CLI, so it reads Doubao CLI as its own release did: an Agent catalog
/// without its row and Recent entry, a Presentation without an Agent start failure of it, no Agent
/// and no anchor in an identity, and an explanation of its screen as unavailable. One without
/// `agent-drafts` would refuse a Presentation that holds a draft of an Agent's start, so it reads
/// that Presentation without it, unbound as one whose terminal has not started. One without
/// `agent-new-conversation` would refuse a Presentation a draft's start names by its new
/// conversation, so it reads that Presentation without it, named as any terminal. One without
/// `agent-conversation-title` would refuse a Presentation that names its Agent's conversation, so
/// it reads that Presentation without the title. One without `agent-state-since` would refuse a
/// state checkpoint that says when its display state began, so it reads each checkpoint without
/// that time.
fn named_for_client(execution: WorkbenchExecution, named: Naming) -> WorkbenchExecution {
    use WorkbenchCommandUnavailableReason as Reason;
    use orchbee_workbench_protocol::{
        DeltaChange, PresentationLaunchFailureReason as Failure, WorkbenchPublicationDocument,
    };
    let execution = if named.launch_failure_cause
        && named.ended_before_restart
        && named.agent_provider_doubao
        && named.agent_drafts
        && named.agent_new_conversation
        && named.agent_conversation_title
    {
        execution
    } else {
        each_presentation(execution, &mut |presentation| {
            let ended = presentation
                .launch_failure
                .as_ref()
                .is_some_and(|failure| failure.reason == Failure::EndedBeforeRestart);
            if ended && !named.ended_before_restart {
                presentation.launch_failure = None;
            } else if !named.launch_failure_cause
                && let Some(failure) = &mut presentation.launch_failure
            {
                failure.forget_cause();
            }
            if presentation
                .agent_start_failure
                .as_ref()
                .is_some_and(|failure| !names_provider(named, failure.provider_id.agent().id()))
            {
                presentation.agent_start_failure = None;
            }
            if !named.agent_drafts {
                presentation.agent_draft = None;
            }
            if !named.agent_new_conversation {
                presentation.new_conversation = None;
            }
            if !named.agent_conversation_title {
                presentation.conversation_title = None;
            }
        })
    };
    let execution = if named.agent_state_since {
        execution
    } else {
        without_agent_state_times(execution)
    };
    match execution {
        WorkbenchExecution::Response(WorkbenchResponse::Snapshot(mut result))
            if !named.unbounded_children =>
        {
            if let WorkbenchSnapshotOutcome::Available { snapshot } = &mut result.outcome {
                snapshot
                    .terminal_contexts
                    .iter_mut()
                    .for_each(earlier_client_children);
            }
            WorkbenchExecution::Response(WorkbenchResponse::Snapshot(result))
        }
        WorkbenchExecution::Response(WorkbenchResponse::Publication(mut result))
            if !named.unbounded_children =>
        {
            if let WorkbenchPublicationOutcome::Published { publications } = &mut result.outcome {
                for publication in publications {
                    match publication {
                        WorkbenchPublicationDocument::Snapshot(snapshot) => snapshot
                            .terminal_contexts
                            .iter_mut()
                            .for_each(earlier_client_children),
                        WorkbenchPublicationDocument::Delta(delta) => {
                            for change in &mut delta.changes {
                                if let DeltaChange::TerminalContextUpserted { terminal_context } =
                                    change
                                {
                                    earlier_client_children(terminal_context);
                                }
                            }
                        }
                    }
                }
            }
            WorkbenchExecution::Response(WorkbenchResponse::Publication(result))
        }
        WorkbenchExecution::Response(WorkbenchResponse::Command(mut result)) => {
            // A Client without `workbench-areas` cannot read `content-unsaved`; it reads a close
            // that waits on unsaved changes as busy, the answer a close of something it cannot read
            // takes.
            if !named.workbench_areas
                && matches!(
                    result.outcome,
                    WorkbenchCommandOutcome::Rejected {
                        reason:
                            orchbee_workbench_protocol::WorkbenchRejectionReason::ContentUnsaved,
                        ..
                    }
                )
            {
                result.outcome = WorkbenchCommandOutcome::Unavailable {
                    reason: Reason::TerminalBusy,
                };
            }
            // Nor can one without `workbench-web-pages` read a page's refusal, such as a page that
            // asks before it is left; it reads that as busy too.
            if !named.workbench_web_pages
                && let WorkbenchCommandOutcome::Rejected { reason, .. } = &result.outcome
                && reason.names_web_pages()
            {
                result.outcome = WorkbenchCommandOutcome::Unavailable {
                    reason: Reason::TerminalBusy,
                };
            }
            if let WorkbenchCommandOutcome::Unavailable { reason } = &mut result.outcome {
                *reason = match *reason {
                    Reason::TerminalLimitReached if !named.terminal_limit => Reason::ServerBusy,
                    Reason::MachineDisconnected if !named.machine_disconnected => {
                        Reason::NoCompatibleWorker
                    }
                    reason => reason,
                };
            }
            WorkbenchExecution::Response(WorkbenchResponse::Command(result))
        }
        WorkbenchExecution::Response(WorkbenchResponse::ClientView(mut result))
            if !named.client_kind || !named.workbench_areas || !named.workbench_web_pages =>
        {
            crate::client_view_registry::for_peer(
                &mut result.outcome,
                named.client_kind,
                named.workbench_areas,
                named.workbench_web_pages,
            );
            WorkbenchExecution::Response(WorkbenchResponse::ClientView(result))
        }
        // A configured popup's control answer carries the view its Client answered in.
        WorkbenchExecution::Response(WorkbenchResponse::ConfiguredCommand(mut result))
            if !named.workbench_areas =>
        {
            if let orchbee_workbench_protocol::ConfiguredCommandOutcome::PopupControl {
                result: control,
                ..
            } = &mut result.outcome
            {
                crate::client_view_registry::for_peer(
                    &mut control.outcome,
                    named.client_kind,
                    named.workbench_areas,
                    named.workbench_web_pages,
                );
            }
            WorkbenchExecution::Response(WorkbenchResponse::ConfiguredCommand(result))
        }
        WorkbenchExecution::Response(WorkbenchResponse::WorktreeOperation(mut result)) => {
            if let orchbee_workbench_protocol::WorkbenchWorktreeOutcome::Available {
                status, ..
            } = &mut result.outcome
            {
                if !named.worktree_sets {
                    orchbee_server::without_worktree_sets(status);
                }
                if !named.worktree_progress {
                    earlier_client_worktree(status);
                }
                if !named.worktree_branch_removal
                    && let orchbee_workbench_protocol::WorktreeOperationStatus::Removed {
                        branch,
                        ..
                    } = status.as_mut()
                {
                    *branch = None;
                }
            }
            WorkbenchExecution::Response(WorkbenchResponse::WorktreeOperation(result))
        }
        WorkbenchExecution::Response(WorkbenchResponse::Settings(mut result))
            if !named.worktree_repositories =>
        {
            use orchbee_workbench_protocol::SettingsOutcome as Outcome;
            if let Outcome::Current { snapshot } | Outcome::Edited { snapshot, .. } =
                &mut result.outcome
            {
                snapshot.worktree_repositories = None;
            }
            WorkbenchExecution::Response(WorkbenchResponse::Settings(result))
        }
        WorkbenchExecution::Response(WorkbenchResponse::WorkspaceGit(mut result))
            if !named.workspace_git_changes || !named.worktree_sets =>
        {
            if let orchbee_workbench_protocol::WorkspaceGitOutcome::Observed {
                changes,
                repositories,
                ..
            } = &mut result.outcome
            {
                if !named.workspace_git_changes {
                    *changes = None;
                }
                if !named.worktree_sets {
                    repositories.clear();
                }
            }
            WorkbenchExecution::Response(WorkbenchResponse::WorkspaceGit(result))
        }
        WorkbenchExecution::Response(WorkbenchResponse::TerminalRuntime(mut result)) => {
            if let orchbee_workbench_protocol::TerminalRuntimeOutcome::Current { runtime } =
                &mut result.outcome
            {
                if !named.runtime_machines {
                    runtime.machines = None;
                } else if !named.runtime_machine_updates
                    && let Some(machines) = &mut runtime.machines
                {
                    *machines = std::mem::take(machines)
                        .into_iter()
                        .map(orchbee_workbench_protocol::TerminalRuntimeMachine::without_updates)
                        .collect();
                } else if !named.runtime_hub_elevated
                    && let Some(machines) = &mut runtime.machines
                {
                    *machines = std::mem::take(machines)
                        .into_iter()
                        .map(|machine| machine.without_hub_elevated())
                        .collect();
                }
                if !named.runtime_stops {
                    runtime.stops = None;
                }
            }
            WorkbenchExecution::Response(WorkbenchResponse::TerminalRuntime(result))
        }
        WorkbenchExecution::Response(WorkbenchResponse::AgentCatalog(mut result))
            if !named.agent_provider_doubao =>
        {
            if let orchbee_workbench_protocol::AgentCatalogOutcome::Current { catalog } =
                &mut result.outcome
            {
                catalog
                    .agents
                    .retain(|row| names_provider(named, row.provider_id.agent().id()));
                catalog
                    .recent
                    .retain(|provider| names_provider(named, provider.agent().id()));
            }
            WorkbenchExecution::Response(WorkbenchResponse::AgentCatalog(result))
        }
        WorkbenchExecution::Response(WorkbenchResponse::PanelAgent(mut result))
            if !named.agent_provider_doubao =>
        {
            use orchbee_agent_observation_protocol::{
                AgentProcessIdentity as Identity, AgentReportProvider,
            };
            use orchbee_workbench_protocol::{PanelAgentFailure, PanelAgentOutcome as Outcome};
            let names = |provider: AgentReportProvider| {
                names_provider(named, provider.native_provider_id())
            };
            let unnamed = |identity: &mut Identity| {
                if let Identity::Agent { provider, .. } = identity
                    && !names(*provider)
                {
                    *identity = Identity::None;
                }
            };
            if let Outcome::Explained { explanation, .. } = &result.outcome
                && AgentReportProvider::lookup(&explanation.explanation.agent)
                    .is_some_and(|provider| !names(provider))
            {
                result.outcome = Outcome::Failed {
                    reason: PanelAgentFailure::Unavailable,
                };
            }
            match &mut result.outcome {
                Outcome::Identified {
                    identity, anchor, ..
                } => {
                    unnamed(identity);
                    if anchor.is_some_and(|anchor| !names(anchor.provider)) {
                        *anchor = None;
                    }
                }
                Outcome::Explained { explanation, .. } => unnamed(&mut explanation.identity),
                _ => {}
            }
            WorkbenchExecution::Response(WorkbenchResponse::PanelAgent(result))
        }
        execution => execution,
    }
}

/// `execution` with every state checkpoint it answers lacking the time its display state began.
fn without_agent_state_times(execution: WorkbenchExecution) -> WorkbenchExecution {
    let WorkbenchExecution::Response(WorkbenchResponse::PanelAgent(mut result)) = execution else {
        return execution;
    };
    if let orchbee_workbench_protocol::PanelAgentOutcome::States { presentations, .. } =
        &mut result.outcome
    {
        for snapshot in presentations
            .iter_mut()
            .filter_map(|row| row.snapshot.as_mut())
        {
            snapshot.display_state_since = None;
        }
    }
    WorkbenchExecution::Response(WorkbenchResponse::PanelAgent(result))
}

/// `execution` with `visit` applied to every Presentation its Snapshots, Deltas and layout events
/// carry.
fn each_presentation(
    execution: WorkbenchExecution,
    visit: &mut impl FnMut(&mut orchbee_workbench_protocol::Presentation),
) -> WorkbenchExecution {
    use orchbee_workbench_protocol::{
        DeltaChange, SemanticEventData, SemanticEventsOutcome, WorkbenchPublicationDocument,
        WorkbenchPublicationOutcome, WorkbenchSnapshotOutcome,
    };
    let mut visit_event = |data: &mut SemanticEventData| {
        if let SemanticEventData::Layout { root, .. } = data {
            root.visit_presentations_mut(visit);
        }
    };
    let WorkbenchExecution::Response(mut response) = execution else {
        return execution;
    };
    match &mut response {
        WorkbenchResponse::Snapshot(result) => {
            if let WorkbenchSnapshotOutcome::Available { snapshot } = &mut result.outcome {
                for context in &mut snapshot.terminal_contexts {
                    context.visit_presentations_mut(visit);
                }
            }
        }
        WorkbenchResponse::Publication(result) => {
            if let WorkbenchPublicationOutcome::Published { publications } = &mut result.outcome {
                for publication in publications {
                    match publication {
                        WorkbenchPublicationDocument::Snapshot(snapshot) => {
                            for context in &mut snapshot.terminal_contexts {
                                context.visit_presentations_mut(visit);
                            }
                        }
                        WorkbenchPublicationDocument::Delta(delta) => {
                            for change in &mut delta.changes {
                                if let DeltaChange::TerminalContextUpserted { terminal_context } =
                                    change
                                {
                                    terminal_context.visit_presentations_mut(visit);
                                }
                            }
                        }
                    }
                }
            }
        }
        WorkbenchResponse::Events(result) => match &mut result.outcome {
            SemanticEventsOutcome::Events { events, .. } => {
                for event in events {
                    visit_event(&mut event.data);
                }
            }
            SemanticEventsOutcome::Matched { event, .. } => visit_event(&mut event.data),
            SemanticEventsOutcome::Opened { .. }
            | SemanticEventsOutcome::TimedOut { .. }
            | SemanticEventsOutcome::Gap { .. }
            | SemanticEventsOutcome::Closed { .. }
            | SemanticEventsOutcome::Failed { .. } => {}
        },
        _ => {}
    }
    WorkbenchExecution::Response(response)
}
