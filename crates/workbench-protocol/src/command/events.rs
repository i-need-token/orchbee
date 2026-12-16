//! Bounded semantic observations, connection-owned subscriptions and explicit history gaps.
use crate::{
    ClientViewObservation, ClientViewportObservation, ContractError, MetadataTokens,
    PanelAgentState, PanelAgentView, PanelNode, PresentationBinding, ProtocolVersion, SessionId,
    TerminalPresentationId, WorkbenchClientId, WorkbenchLabel, WorkbenchPanelId,
    WorkbenchRequestId, WorkbenchRevision, WorkbenchTabId, WorkbenchTerminalContextId,
    WorkbenchWorkspaceId, WorkbenchWorktreeResult, Workspace,
};
use serde::{Deserialize, Serialize};
mod matching;
pub use matching::matches_semantic_filter;

pub const MAXIMUM_EVENTS_BYTES: usize = 256 * 1024;
pub const MAXIMUM_EVENT_FILTERS: usize = 32;
pub const MAXIMUM_EVENT_PAGE: usize = 32;

macro_rules! event_kinds {
    ($($variant:ident => $name:literal),+ $(,)?) => {
        #[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd, Serialize, Deserialize)]
        pub enum SemanticEventKind { $(#[serde(rename=$name)] $variant),+ }
        impl SemanticEventKind {
            pub const ALL: &'static [Self] = &[$(Self::$variant),+];
            pub const fn as_str(self) -> &'static str { match self { $(Self::$variant => $name),+ } }
        }
    };
}
event_kinds! {
    WorkspaceCreated => "workspace.created", WorkspaceUpdated => "workspace.updated",
    WorkspaceMetadataUpdated => "workspace.metadata_updated", WorkspaceRenamed => "workspace.renamed",
    WorkspaceMoved => "workspace.moved", WorkspaceReordered => "workspace.reordered",
    WorkspaceClosed => "workspace.closed", WorkspaceFocused => "workspace.focused",
    WorktreeCreated => "worktree.created", WorktreeOpened => "worktree.opened", WorktreeRemoved => "worktree.removed",
    TabCreated => "tab.created", TabClosed => "tab.closed", TabFocused => "tab.focused",
    TabRenamed => "tab.renamed", TabMoved => "tab.moved",
    PaneCreated => "panel.created", PaneClosed => "panel.closed", PaneUpdated => "panel.updated",
    PaneFocused => "panel.focused", PaneMoved => "panel.moved", PaneExited => "panel.exited",
    PaneAgentDetected => "panel.agent_detected", PaneAgentStatusChanged => "panel.agent_status_changed",
    PaneOutputChanged => "panel.output_changed", PaneOutputMatched => "panel.output_matched",
    PaneScrollChanged => "panel.scroll_changed", LayoutUpdated => "layout.updated",
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SemanticEventCursor {
    pub epoch: WorkbenchRequestId,
    pub sequence: WorkbenchRevision,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum SemanticEventPosition {
    Journal {
        cursor: SemanticEventCursor,
    },
    Probe {
        subscription_id: WorkbenchRequestId,
        sequence: WorkbenchRevision,
    },
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SemanticPane {
    pub terminal_context_id: WorkbenchTerminalContextId,
    pub tab_id: WorkbenchTabId,
    pub panel_id: WorkbenchPanelId,
    pub presentation_id: TerminalPresentationId,
    #[serde(deserialize_with = "super::json_fields::deserialize_nullable")]
    pub binding: Option<PresentationBinding>,
    pub label: String,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum SemanticEventData {
    Workspace {
        workspace: Workspace,
    },
    WorkspaceOrder {
        workspace_ids: Vec<WorkbenchWorkspaceId>,
    },
    WorkspaceMetadata {
        workspace_id: WorkbenchWorkspaceId,
        tokens: MetadataTokens,
    },
    Tab {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        label: String,
        index: u32,
    },
    #[serde(rename = "panel")]
    Pane {
        #[serde(rename = "panel")]
        pane: SemanticPane,
    },
    Layout {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        root: Box<PanelNode>,
    },
    Worktree {
        result: Box<WorkbenchWorktreeResult>,
    },
    Client {
        client_id: WorkbenchClientId,
        view: ClientViewObservation,
        #[serde(deserialize_with = "super::json_fields::deserialize_nullable")]
        workspace_id: Option<WorkbenchWorkspaceId>,
    },
    Agent {
        #[serde(rename = "panel")]
        pane: SemanticPane,
        report: PanelAgentView,
        exited: bool,
    },
    Output {
        #[serde(rename = "panel")]
        pane: SemanticPane,
        content_generation: WorkbenchRevision,
        content_revision: WorkbenchRevision,
        #[serde(deserialize_with = "super::json_fields::deserialize_nullable")]
        matched_line: Option<String>,
    },
    Exited {
        #[serde(rename = "panel")]
        pane: SemanticPane,
        lifecycle_revision: WorkbenchRevision,
    },
    Scroll {
        client_id: WorkbenchClientId,
        #[serde(rename = "panel")]
        pane: SemanticPane,
        observation: ClientViewportObservation,
    },
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SemanticEvent {
    #[serde(deserialize_with = "super::json_fields::deserialize_nullable")]
    pub workspace_id: Option<WorkbenchWorkspaceId>,
    pub position: SemanticEventPosition,
    pub workbench_revision: WorkbenchRevision,
    pub event: SemanticEventKind,
    pub data: SemanticEventData,
}
impl SemanticEvent {
    pub fn validate(&self) -> Result<(), ContractError> {
        use SemanticEventData as D;
        use SemanticEventKind as K;
        let compatible = match &self.data {
            D::Workspace { workspace, .. } => matches!(self.event, K::WorkspaceCreated
                | K::WorkspaceUpdated
                | K::WorkspaceRenamed
                | K::WorkspaceMoved
                | K::WorkspaceClosed if WorkbenchLabel::parse(&workspace.label).is_ok()),
            D::WorkspaceOrder { workspace_ids } => {
                matches!(self.event, K::WorkspaceReordered if workspace_ids.len() <= 4096
                    && workspace_ids
                        .iter()
                        .collect::<std::collections::BTreeSet<_>>()
                        .len()
                        == workspace_ids.len())
            }
            D::WorkspaceMetadata { .. } => {
                matches!(self.event, K::WorkspaceMetadataUpdated if true)
            }
            D::Tab { label, .. } => {
                matches!(self.event, K::TabCreated | K::TabClosed | K::TabRenamed | K::TabMoved if WorkbenchLabel::parse(label).is_ok())
            }
            D::Pane { pane } => {
                matches!(self.event, K::PaneCreated | K::PaneClosed | K::PaneUpdated | K::PaneMoved if WorkbenchLabel::parse(&pane.label).is_ok())
            }
            D::Layout {
                terminal_context_id,
                tab_id,
                root,
            } => matches!(self.event, K::LayoutUpdated if {
                // The Session's catalog is not part of the event: each named profile a page
                // names stands listed, so the tree alone decides.
                let browser_profiles = root
                    .panels()
                    .into_iter()
                    .filter_map(|panel| match &panel.content.web()?.profile {
                        crate::WebContentProfile::Named { profile_id } => Some(profile_id),
                        crate::WebContentProfile::Default {}
                        | crate::WebContentProfile::Temporary { .. } => None,
                    })
                    .collect::<std::collections::BTreeSet<_>>()
                    .into_iter()
                    .map(|profile_id| {
                        Ok(crate::BrowserProfile {
                            deleting: false,
                            name: crate::BrowserProfileName::parse(profile_id.as_str())
                                .map_err(|_| ContractError::InvalidDocument)?,
                            profile_id: profile_id.clone(),
                        })
                    })
                    .collect::<Result<Vec<_>, ContractError>>()?;
                let snapshot = crate::Snapshot {
                    protocol_version: ProtocolVersion,
                    session_id: SessionId::parse(&format!("{:032x}", 1))
                        .map_err(|_| ContractError::InvalidDocument)?,
                    revision: self.workbench_revision,
                    navigation: crate::Navigation {
                        directories: Vec::new(),
                        projects: Vec::new(),
                        workspaces: vec![crate::Workspace { automatic_label: false,
                            workspace_id: crate::WorkbenchWorkspaceId::parse(
                                terminal_context_id.as_str(),
                            )
                            .map_err(|_| ContractError::InvalidDocument)?,
                            label: "Layout".into(),
                            project_id: None,
                            primary_directory_id: None,
                            terminal_context_id: terminal_context_id.clone(),
                            terminal_directory: None,
                            layout: None,
                        }],
                        workspace_order: Vec::new(),
                        project_order: Vec::new(),
                        browser_profiles,
                    },
                    terminal_contexts: vec![crate::TerminalContext {
                        terminal_context_id: terminal_context_id.clone(),
                        groups: Vec::new(),
                        tabs: vec![crate::Tab {
                            machine: None,
                            tab_id: tab_id.clone(),
                            label: "Layout".into(),
                            pinned: false,
                            automatic_label: false,
                            group_id: None,
                            root: (**root).clone(),
                        }],
                    }],
                };
                crate::validation::validate_snapshot(&snapshot).is_ok()
            }),
            D::Worktree { result } => {
                matches!(self.event, K::WorktreeCreated | K::WorktreeOpened | K::WorktreeRemoved if result.validate().is_ok()
                        && matches!(&result.outcome, crate::WorkbenchWorktreeOutcome::Available {status,..}
                        if matches!((&**status,self.event),
                            (crate::WorktreeOperationStatus::Opened {..},K::WorktreeCreated | K::WorktreeOpened)
                            | (crate::WorktreeOperationStatus::Removed {..},K::WorktreeRemoved))))
            }
            D::Client { view, .. } => {
                matches!(self.event, K::WorkspaceFocused | K::TabFocused | K::PaneFocused | K::LayoutUpdated if view.validate().is_ok())
            }
            D::Agent {
                pane,
                report,
                exited,
            } => {
                matches!(self.event, K::PaneAgentDetected | K::PaneAgentStatusChanged | K::PaneUpdated if WorkbenchLabel::parse(&pane.label).is_ok() && report.valid() && !exited)
            }
            D::Output {
                pane,
                content_generation,
                matched_line,
                ..
            } => {
                matches!(self.event, K::PaneOutputChanged | K::PaneOutputMatched | K::PaneUpdated if WorkbenchLabel::parse(&pane.label).is_ok()
                        && pane.binding.is_some()
                        && content_generation.value() > 0
                        && matched_line
                            .as_ref()
                            .is_none_or(|line| line.len() <= 64 * 1024 && !line.contains('\0'))
                        && (self.event != K::PaneOutputMatched || matched_line.is_some()))
            }
            D::Exited { pane, .. } => {
                matches!(self.event, K::PaneExited if WorkbenchLabel::parse(&pane.label).is_ok() && pane.binding.is_some())
            }
            D::Scroll {
                pane, observation, ..
            } => {
                matches!(self.event, K::PaneScrollChanged if WorkbenchLabel::parse(&pane.label).is_ok() && observation.validate().is_ok())
            }
        };
        let correlated = match &self.data {
            D::Workspace { workspace, .. } => {
                self.workspace_id.as_ref() == Some(&workspace.workspace_id)
            }
            D::WorkspaceMetadata { workspace_id, .. } => {
                self.workspace_id.as_ref() == Some(workspace_id)
            }
            D::WorkspaceOrder { .. } => self.workspace_id.is_none(),
            D::Client { workspace_id, .. } => &self.workspace_id == workspace_id,
            // Only these payloads echo a Workspace identity separately from their event envelope.
            D::Tab { .. }
            | D::Pane { .. }
            | D::Layout { .. }
            | D::Worktree { .. }
            | D::Agent { .. }
            | D::Output { .. }
            | D::Exited { .. }
            | D::Scroll { .. } => true,
        };
        if !compatible
            || !correlated
            || matches!(&self.position,SemanticEventPosition::Journal {cursor} if cursor.sequence.value()==0)
            || matches!(&self.position,SemanticEventPosition::Probe {sequence,..} if sequence.value()==0)
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(())
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum SemanticEventScope {
    All {},
    Workspace {
        workspace_id: WorkbenchWorkspaceId,
    },
    TerminalContext {
        terminal_context_id: WorkbenchTerminalContextId,
    },
    Tab {
        tab_id: WorkbenchTabId,
    },
    #[serde(rename = "panel")]
    Pane {
        panel_id: WorkbenchPanelId,
    },
    Client {
        client_id: WorkbenchClientId,
    },
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum SemanticEventMatch {
    Any {},
    Label { label: WorkbenchLabel },
    OutputRevision { minimum_revision: WorkbenchRevision },
    Agent { agent: String },
    AgentState { state: PanelAgentState },
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SemanticEventSource {
    pub panel_id: WorkbenchPanelId,
    #[serde(deserialize_with = "super::json_fields::deserialize_nullable")]
    pub presentation_id: Option<TerminalPresentationId>,
}
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SemanticOutputSource {
    Recent,
    RecentUnwrapped,
    History,
    Viewport,
    Detection,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", deny_unknown_fields)]
pub enum SemanticOutputMatch {
    Substring { value: String },
    Regex { value: String },
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum SemanticEventFilter {
    Event {
        event: SemanticEventKind,
        scope: SemanticEventScope,
        condition: SemanticEventMatch,
    },
    OutputMatched {
        target: SemanticEventSource,
        source: SemanticOutputSource,
        lines: u16,
        matcher: SemanticOutputMatch,
        strip_ansi: bool,
        #[serde(deserialize_with = "super::json_fields::deserialize_nullable")]
        client_id: Option<WorkbenchClientId>,
    },
    AgentStatusChanged {
        target: SemanticEventSource,
        #[serde(deserialize_with = "super::json_fields::deserialize_nullable")]
        state: Option<PanelAgentState>,
    },
    ScrollChanged {
        target: SemanticEventSource,
        client_id: WorkbenchClientId,
    },
}
impl SemanticEventFilter {
    pub fn validate(&self) -> Result<(), ContractError> {
        use SemanticEventKind as K;
        let valid = match self {
            Self::Event {
                event, condition, ..
            } => match condition {
                SemanticEventMatch::Any {} => {
                    !matches!(event, K::PaneOutputMatched | K::PaneScrollChanged)
                }
                SemanticEventMatch::Label { .. } => {
                    matches!(event, K::WorkspaceRenamed | K::TabRenamed | K::PaneUpdated)
                }
                SemanticEventMatch::OutputRevision { .. } => *event == K::PaneOutputChanged,
                SemanticEventMatch::Agent { agent } => {
                    *event == K::PaneAgentDetected
                        && !agent.is_empty()
                        && agent.len() <= 241
                        && !agent.chars().any(char::is_control)
                }
                SemanticEventMatch::AgentState { .. } => *event == K::PaneAgentStatusChanged,
            },
            Self::OutputMatched {
                source,
                lines,
                matcher,
                client_id,
                ..
            } => {
                let value = match matcher {
                    SemanticOutputMatch::Substring { value }
                    | SemanticOutputMatch::Regex { value } => value,
                };
                (1..=4096).contains(lines)
                    && !value.is_empty()
                    && value.len() <= 4096
                    && !value.contains('\0')
                    && (*source != SemanticOutputSource::Viewport || client_id.is_some())
            }
            Self::AgentStatusChanged { .. } | Self::ScrollChanged { .. } => true,
        };
        if valid {
            Ok(())
        } else {
            Err(ContractError::InvalidDocument)
        }
    }
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum SemanticEventsAction {
    Subscribe {
        subscription_id: WorkbenchRequestId,
        filters: Vec<SemanticEventFilter>,
        #[serde(deserialize_with = "super::json_fields::deserialize_nullable")]
        after: Option<SemanticEventCursor>,
    },
    Read {
        subscription_id: WorkbenchRequestId,
        limit: u16,
    },
    Wait {
        subscription_id: WorkbenchRequestId,
        timeout_milliseconds: u16,
    },
    Close {
        subscription_id: WorkbenchRequestId,
    },
}
impl SemanticEventsAction {
    #[must_use]
    pub fn subscription_id(&self) -> &WorkbenchRequestId {
        match self {
            Self::Subscribe {
                subscription_id, ..
            }
            | Self::Read {
                subscription_id, ..
            }
            | Self::Wait {
                subscription_id, ..
            }
            | Self::Close { subscription_id } => subscription_id,
        }
    }
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SemanticEventsRequest {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    #[serde(rename = "sessionId")]
    pub session_id: SessionId,
    pub action: SemanticEventsAction,
}
impl SemanticEventsRequest {
    pub fn validate(&self) -> Result<(), ContractError> {
        match &self.action {
            SemanticEventsAction::Subscribe { filters, .. } => {
                if filters.is_empty() || filters.len() > MAXIMUM_EVENT_FILTERS {
                    return Err(ContractError::InvalidDocument);
                }
                for filter in filters {
                    filter.validate()?;
                }
            }
            SemanticEventsAction::Read { limit, .. }
                if *limit == 0 || usize::from(*limit) > MAXIMUM_EVENT_PAGE =>
            {
                return Err(ContractError::InvalidDocument);
            }
            SemanticEventsAction::Wait {
                timeout_milliseconds,
                ..
            } if *timeout_milliseconds > 1000 => return Err(ContractError::InvalidDocument),
            SemanticEventsAction::Read { .. }
            | SemanticEventsAction::Wait { .. }
            | SemanticEventsAction::Close { .. } => {}
        }
        Ok(())
    }
}
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SemanticEventsFailure {
    Denied,
    InvalidIntent,
    InvalidRegex,
    #[serde(rename = "session-mismatch")]
    SessionMismatch,
    Unavailable,
    Busy,
    Conflict,
    NotFound,
    CursorEpoch,
    CursorAhead,
    SourceChanged,
    SourceUnavailable,
    PhysicalUnknown,
    RevisionExhausted,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SemanticEventGap {
    pub after: WorkbenchRevision,
    pub through: WorkbenchRevision,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum SemanticEventsOutcome {
    Opened {
        subscription_id: WorkbenchRequestId,
        cursor: SemanticEventCursor,
        existing: bool,
    },
    Events {
        subscription_id: WorkbenchRequestId,
        cursor: SemanticEventCursor,
        events: Vec<SemanticEvent>,
        #[serde(deserialize_with = "super::json_fields::deserialize_nullable")]
        gap: Option<SemanticEventGap>,
        more: bool,
    },
    Matched {
        subscription_id: WorkbenchRequestId,
        cursor: SemanticEventCursor,
        event: Box<SemanticEvent>,
    },
    TimedOut {
        subscription_id: WorkbenchRequestId,
        cursor: SemanticEventCursor,
    },
    Gap {
        subscription_id: WorkbenchRequestId,
        cursor: SemanticEventCursor,
        gap: SemanticEventGap,
    },
    Closed {
        subscription_id: WorkbenchRequestId,
    },
    Failed {
        reason: SemanticEventsFailure,
    },
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SemanticEventsResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    #[serde(rename = "sessionId")]
    pub session_id: SessionId,
    pub outcome: SemanticEventsOutcome,
}
impl SemanticEventsResult {
    pub fn validate(&self) -> Result<(), ContractError> {
        match &self.outcome {
            SemanticEventsOutcome::Events {
                cursor,
                events,
                gap,
                subscription_id,
                ..
            } => {
                if events.len() > MAXIMUM_EVENT_PAGE {
                    return Err(ContractError::InvalidDocument);
                }
                let mut last = 0;
                let mut last_probe = 0;
                for event in events {
                    event.validate()?;
                    match &event.position {
                        SemanticEventPosition::Journal { cursor: position } => {
                            if position.epoch != cursor.epoch
                                || position.sequence.value() <= last
                                || position.sequence > cursor.sequence
                            {
                                return Err(ContractError::InvalidDocument);
                            }
                            last = position.sequence.value();
                        }
                        SemanticEventPosition::Probe {
                            subscription_id: actual,
                            sequence,
                        } => {
                            if actual != subscription_id || sequence.value() <= last_probe {
                                return Err(ContractError::InvalidDocument);
                            }
                            last_probe = sequence.value();
                        }
                    }
                }
                if gap
                    .as_ref()
                    .is_some_and(|gap| gap.after >= gap.through || gap.through > cursor.sequence)
                {
                    return Err(ContractError::InvalidDocument);
                }
            }
            SemanticEventsOutcome::Matched {
                cursor,
                event,
                subscription_id,
            } => {
                event.validate()?;
                match &event.position {
                    SemanticEventPosition::Journal { cursor: position }
                        if position.epoch != cursor.epoch
                            || position.sequence > cursor.sequence =>
                    {
                        return Err(ContractError::InvalidDocument);
                    }
                    SemanticEventPosition::Probe {
                        subscription_id: actual,
                        ..
                    } if actual != subscription_id => return Err(ContractError::InvalidDocument),
                    SemanticEventPosition::Journal { .. } | SemanticEventPosition::Probe { .. } => {
                    }
                }
            }
            SemanticEventsOutcome::Gap { cursor, gap, .. }
                if gap.after >= gap.through || gap.through > cursor.sequence =>
            {
                return Err(ContractError::InvalidDocument);
            }
            SemanticEventsOutcome::Opened { .. }
            | SemanticEventsOutcome::TimedOut { .. }
            | SemanticEventsOutcome::Gap { .. }
            | SemanticEventsOutcome::Closed { .. }
            | SemanticEventsOutcome::Failed { .. } => {}
        }
        Ok(())
    }
    #[must_use]
    pub fn answers(&self, request: &SemanticEventsRequest) -> bool {
        use SemanticEventsAction as A;
        use SemanticEventsOutcome as O;
        self.request_id == request.request_id
            && self.session_id == request.session_id
            && self.validate().is_ok()
            && {
                let shared_failure = matches!(&self.outcome, O::Failed { .. });
                match &request.action {
                    A::Subscribe {
                        subscription_id, ..
                    } => {
                        matches!(&self.outcome, O::Opened {
                        subscription_id: actual,
                        ..
                    } if subscription_id == actual)
                            || shared_failure
                    }
                    A::Read {
                        subscription_id, ..
                    } => {
                        matches!(&self.outcome, O::Events {
                        subscription_id: actual,
                        ..
                    } if subscription_id == actual)
                            || shared_failure
                    }
                    A::Wait {
                        subscription_id, ..
                    } => {
                        matches!(&self.outcome, O::Matched {
                        subscription_id: actual,
                        ..
                    }
                    | O::TimedOut {
                        subscription_id: actual,
                        ..
                    }
                    | O::Gap {
                        subscription_id: actual,
                        ..
                    } if subscription_id == actual)
                            || shared_failure
                    }
                    A::Close { subscription_id } => {
                        matches!(&self.outcome, O::Closed {
                        subscription_id: actual,
                    } if subscription_id == actual)
                            || shared_failure
                    }
                }
            }
    }
}
