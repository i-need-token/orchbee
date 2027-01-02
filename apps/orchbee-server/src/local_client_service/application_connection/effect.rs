//! Whether an application record only reads the Session or asks it to change. A drained Server keeps
//! serving reads and refuses intents, so every request variant states its effect here.

use orchbee_agent_observation_protocol::{AgentNamesRequest, AgentRequest};
use orchbee_client_server_protocol::{ClientMessage, TerminalControlAction, TerminalViewerAction};
use orchbee_workbench_protocol::{
    AgentIntegrationAction, AgentManifestsAction, AgentViewAction, ClientViewAction,
    ConfigurationAction, ConfiguredCommandAction, NotificationAction, PageHostAction,
    PaneGraphicsAction, PanelAgentAction, PanelMetadataAction, PluginAction, SemanticEventsAction,
    SettingsOperation, TabDuplicateAction, TabSetCloseAction, WindowTitleAction, WorkbenchRequest,
    WorkbenchWorktreeAction, WorkspaceGroupCloseAction, WorkspaceMetadataAction,
};

/// What an application record asks of the Session.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::local_client_service) enum Effect {
    /// Observes Session state or keeps the requester's own observation going: queries,
    /// snapshots, subscriptions, viewer attachment, demand and acknowledgements, heartbeats, and
    /// reading an admitted operation's result.
    Read,
    /// Asks the Session to change shared state, an Agent, or user storage.
    Intent,
    /// Asks a terminal to change through the Session's Worker. A restart's hold admits it, and it
    /// then finds no Worker, as while the Server replaces a lost one.
    RuntimeIntent,
}

use Effect::{Intent, Read, RuntimeIntent};

pub(super) fn terminal(request: &ClientMessage) -> Effect {
    match request {
        ClientMessage::TerminalCreate(_)
        | ClientMessage::TerminalStart(_)
        | ClientMessage::TerminalSend(_)
        | ClientMessage::TerminalFile(_) => RuntimeIntent,
        ClientMessage::TerminalLaunchRead(_) => Read,
        ClientMessage::TerminalControl(request) => match request.action() {
            TerminalControlAction::Observe { .. } => Read,
            TerminalControlAction::Activate { .. }
            | TerminalControlAction::Acquire { .. }
            | TerminalControlAction::Takeover { .. }
            | TerminalControlAction::Clear { .. }
            | TerminalControlAction::Reset { .. }
            | TerminalControlAction::Input { .. }
            | TerminalControlAction::SemanticInput { .. }
            | TerminalControlAction::Resize { .. }
            | TerminalControlAction::Paste { .. }
            | TerminalControlAction::PasteFile { .. }
            | TerminalControlAction::HostColors { .. } => RuntimeIntent,
        },
        // A viewer's attachment, demand, acknowledgements and selection belong to that viewer.
        ClientMessage::TerminalViewer(request) => match request.action() {
            TerminalViewerAction::Attach { .. }
            | TerminalViewerAction::AttachBinding { .. }
            | TerminalViewerAction::Poll { .. }
            | TerminalViewerAction::ReadProcessInfo { .. }
            | TerminalViewerAction::FrameApplied { .. }
            | TerminalViewerAction::NeedSnapshot { .. }
            | TerminalViewerAction::ReadRows { .. }
            | TerminalViewerAction::SetProjectionDemand { .. }
            | TerminalViewerAction::SetHistoryDemand { .. }
            | TerminalViewerAction::ReadViewportRows { .. }
            | TerminalViewerAction::RowsApplied { .. }
            | TerminalViewerAction::HistoryObserved { .. }
            | TerminalViewerAction::SelectionGesture { .. }
            | TerminalViewerAction::SelectionCommand { .. }
            | TerminalViewerAction::SelectionExport { .. }
            | TerminalViewerAction::SelectionExportChunkApplied { .. }
            | TerminalViewerAction::SelectionExportCancel { .. }
            | TerminalViewerAction::Detach { .. } => Read,
        },
    }
}

pub(super) fn agent(request: &AgentRequest) -> Effect {
    match request {
        AgentRequest::Read(_) | AgentRequest::Changes(_) => Read,
        AgentRequest::Launch(_) => Intent,
        AgentRequest::Names(request) => match request {
            AgentNamesRequest::Resolve { .. } | AgentNamesRequest::NamesList { .. } => Read,
            AgentNamesRequest::NameAssign { .. } | AgentNamesRequest::NameRelease { .. } => Intent,
        },
    }
}

/// The effect of a Workbench request asked again for the answer it waits for. A page operation
/// only settles what the Server already took, so a drain admits it as a read; a command that waited
/// for its pages' leave checks then runs, as the intent it is.
pub(super) fn awaited_workbench(request: &WorkbenchRequest) -> Effect {
    match request {
        WorkbenchRequest::PageOperation(_) => Read,
        request => workbench(request),
    }
}

pub(super) fn workbench(request: &WorkbenchRequest) -> Effect {
    match request {
        WorkbenchRequest::CloseOperationRead(_)
        | WorkbenchRequest::WorkspaceGit(_)
        | WorkbenchRequest::CurrentDirectory(_)
        // A refresh only renews the cached lookup of what this machine has installed.
        | WorkbenchRequest::AgentCatalog(_)
        // It reads what an Agent offers and changes nothing.
        | WorkbenchRequest::AgentLookup(_)
        | WorkbenchRequest::TerminalRuntime(_)
        // It reads each terminal's evidence and closes, reserves and retains nothing.
        | WorkbenchRequest::WorkspaceIdle(_)
        // It reads Git in the checkout and changes nothing.
        | WorkbenchRequest::WorktreeRemovalFacts(_)
        // It reads Git in the repositories in reach and changes nothing.
        | WorkbenchRequest::Repositories(_)
        // It reads what a machine's Agents recorded and changes nothing.
        | WorkbenchRequest::Usage(_)
        | WorkbenchRequest::WorktreeQuery(_)
        | WorkbenchRequest::SnapshotRead(_)
        | WorkbenchRequest::TabCloseRead(_)
        | WorkbenchRequest::PublicationRead(_)
        | WorkbenchRequest::WorktreeListRead(_)
        | WorkbenchRequest::LaunchProfileCatalogRead(_)
        | WorkbenchRequest::WorkspaceCloseRead(_) => Read,
        WorkbenchRequest::Command(_)
        | WorkbenchRequest::TabCloseResume(_)
        | WorkbenchRequest::WorkspaceCloseResume(_) => Intent,
        WorkbenchRequest::Pages(_) => Read,
        // Reading the choices changes nothing; choosing an icon is the person's intent, which a
        // restart's hold refuses so that nothing changes after the state it hands over.
        WorkbenchRequest::NavigationIcons(request) => {
            if matches!(
                request.action,
                orchbee_workbench_protocol::NavigationIconsAction::Current {}
            ) {
                Read
            } else {
                Intent
            }
        }
        WorkbenchRequest::Processes(request) => {
            if request.action.reads() {
                Read
            } else {
                Intent
            }
        }
        WorkbenchRequest::PageOperation(request) => {
            if request.operation.reads() {
                Read
            } else {
                Intent
            }
        }
        // An answer, an unload or a reload settles what the Server already handed the page host,
        // and a detach releases the requester's own role.
        WorkbenchRequest::PageHost(request) => match request.action {
            PageHostAction::Answer { .. }
            | PageHostAction::Unloaded { .. }
            | PageHostAction::Reloaded { .. }
            | PageHostAction::Detach { .. } => Read,
            PageHostAction::Attach { .. }
            | PageHostAction::Report { .. }
            | PageHostAction::RegisterPeek { .. }
            | PageHostAction::UpdatePeek { .. }
            | PageHostAction::EndPeek { .. } => Intent,
        },
        WorkbenchRequest::PaneGraphics(request) => match request.action {
            PaneGraphicsAction::Observe { .. }
            | PaneGraphicsAction::Info { .. }
            | PaneGraphicsAction::Catalog { .. }
            | PaneGraphicsAction::Pixels { .. } => Read,
            PaneGraphicsAction::Set { .. }
            | PaneGraphicsAction::Clear { .. }
            | PaneGraphicsAction::StreamOpen { .. }
            | PaneGraphicsAction::StreamFrame { .. }
            | PaneGraphicsAction::StreamClose { .. } => Intent,
        },
        // Each event cursor belongs to its requester, including its close.
        WorkbenchRequest::Events(request) => match request.action {
            SemanticEventsAction::Subscribe { .. }
            | SemanticEventsAction::Read { .. }
            | SemanticEventsAction::Wait { .. }
            | SemanticEventsAction::Close { .. } => Read,
        },
        WorkbenchRequest::ConfiguredCommand(request) => match request.action {
            ConfiguredCommandAction::List {} | ConfiguredCommandAction::PopupRead { .. } => Read,
            ConfiguredCommandAction::Invoke { .. }
            | ConfiguredCommandAction::PopupOpen { .. }
            | ConfiguredCommandAction::PopupClose { .. } => Intent,
        },
        WorkbenchRequest::AgentView(request) => match request.action {
            AgentViewAction::Read {} => Read,
            AgentViewAction::Set { .. } | AgentViewAction::Clear { .. } => Intent,
        },
        WorkbenchRequest::AgentIntegration(request) => match request.action {
            AgentIntegrationAction::Poll { .. } => Read,
            AgentIntegrationAction::Start { .. } | AgentIntegrationAction::Cancel { .. } => Intent,
        },
        WorkbenchRequest::Plugin(request) => match request.action {
            // A pane observation attaches one temporary viewer for its requester.
            PluginAction::PopupRead { .. }
            | PluginAction::PanelObserve { .. }
            | PluginAction::PanelGet { .. }
            | PluginAction::Logs { .. }
            | PluginAction::Get { .. } => Read,
            PluginAction::PopupOpen { .. }
            | PluginAction::PopupClose { .. }
            | PluginAction::Invoke { .. }
            | PluginAction::Cancel { .. } => Intent,
        },
        WorkbenchRequest::Configuration(request) => match request.action {
            ConfigurationAction::Current => Read,
            ConfigurationAction::Reload => Intent,
        },
        WorkbenchRequest::Settings(request) => match request.operation {
            SettingsOperation::Read {} => Read,
            SettingsOperation::Edit { .. } => Intent,
        },
        WorkbenchRequest::Notification(request) => match request.action {
            NotificationAction::Listen { .. } => Read,
            NotificationAction::Show { .. } => Intent,
        },
        WorkbenchRequest::WindowTitle(request) => match request.action {
            WindowTitleAction::Listen { .. } => Read,
            WindowTitleAction::Set { .. } | WindowTitleAction::Clear {} => Intent,
        },
        WorkbenchRequest::AgentManifests(request) => match request.action {
            AgentManifestsAction::Current {} | AgentManifestsAction::Operation { .. } => Read,
            AgentManifestsAction::Reload { .. } | AgentManifestsAction::Update { .. } => Intent,
        },
        WorkbenchRequest::PanelAgent(request) => match request.action {
            PanelAgentAction::Titles { .. }
            | PanelAgentAction::PresentationTitles { .. }
            | PanelAgentAction::ReadPresentations { .. }
            | PanelAgentAction::Explain { .. }
            | PanelAgentAction::Identify { .. }
            | PanelAgentAction::States { .. }
            | PanelAgentAction::Observe { .. }
            | PanelAgentAction::Read { .. }
            | PanelAgentAction::Confirmations { .. }
            | PanelAgentAction::QuotaResumes { .. }
            | PanelAgentAction::Conversation { .. }
            | PanelAgentAction::Interface { .. }
            | PanelAgentAction::LastAnswer { .. }
            | PanelAgentAction::MessageArrived { .. }
            | PanelAgentAction::Directories { .. } => Read,
            PanelAgentAction::ReportPresentation { .. }
            | PanelAgentAction::Report { .. }
            | PanelAgentAction::ConfirmationChoose { .. }
            | PanelAgentAction::ConfirmationDecline { .. }
            | PanelAgentAction::QuotaResumeChoose { .. }
            | PanelAgentAction::CompletionAcknowledge { .. }
            | PanelAgentAction::StartedBy { .. }
            | PanelAgentAction::TypedStart { .. }
            | PanelAgentAction::InterfaceAct { .. } => Intent,
        },
        WorkbenchRequest::PanelMetadata(request) => {
            match request.action {
                PanelMetadataAction::ReadPresentations { .. }
                | PanelMetadataAction::Read { .. } => Read,
                PanelMetadataAction::ReportPresentation { .. }
                | PanelMetadataAction::Report { .. } => Intent,
            }
        }
        WorkbenchRequest::WorkspaceMetadata(request) => match request.action {
            WorkspaceMetadataAction::Read { .. } => Read,
            WorkspaceMetadataAction::Report { .. } => Intent,
        },
        // Synchronize reports the requester's own view; Submit asks another Client to act.
        WorkbenchRequest::ClientView(request) => match request.action {
            ClientViewAction::Synchronize { .. }
            | ClientViewAction::List {}
            | ClientViewAction::Get { .. }
            | ClientViewAction::Read { .. } => Read,
            ClientViewAction::Submit { .. } => Intent,
        },
        WorkbenchRequest::WorkspaceGroupClose(request) => match request.action {
            WorkspaceGroupCloseAction::Read { .. } => Read,
            WorkspaceGroupCloseAction::Start { .. } | WorkspaceGroupCloseAction::Resume { .. } => {
                Intent
            }
        },
        WorkbenchRequest::TabSetClose(request) => match request.action {
            TabSetCloseAction::Read { .. } => Read,
            TabSetCloseAction::Start { .. } => Intent,
        },
        WorkbenchRequest::TabDuplicate(request) => match request.action {
            TabDuplicateAction::Read { .. } => Read,
            TabDuplicateAction::Start { .. } => Intent,
        },
        WorkbenchRequest::SessionStop(_) => Intent,
        // It ends the Session's terminals on the machine.
        WorkbenchRequest::MachineRelease(_) => Intent,
        WorkbenchRequest::UpdateCheck(request) => {
            if request.action.mutating() {
                Intent
            } else {
                Read
            }
        }
        WorkbenchRequest::WorktreeOperation(request) => match request.action {
            WorkbenchWorktreeAction::Read { .. } => Read,
            WorkbenchWorktreeAction::Start { .. } | WorkbenchWorktreeAction::Resume { .. } => {
                Intent
            }
        },
    }
}
