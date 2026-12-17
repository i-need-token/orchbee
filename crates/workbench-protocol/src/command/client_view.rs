//! Ephemeral Client-owned selection and connection-scoped, acknowledged navigation.
use super::client_attention::{
    ClientAgentAttentionSnapshot, ClientTerminalAgentAttentionSnapshot, validate_sessions,
    validate_terminal_bindings,
};
use super::{
    client_layout::{ClientPanelDirection, ClientPanelLayout, ClientSplitRatio},
    client_layout_adjustment::{
        ClientLayoutAdjustment, ClientLayoutChange, ClientResizeAmount, ClientSplitIdentity,
        ClientSplitPath,
    },
    client_navigation::{ClientNavigationSnapshot, validate_contexts},
    json_fields::{deserialize_nullable, deserialize_present},
    shown_tabs::ShownTabs,
    unsaved_contents::UnsavedContents,
};
use crate::identity::WorkbenchClientId;
use crate::{
    ContractError, ProtocolVersion, SessionId, WorkbenchContentId, WorkbenchPanelId,
    WorkbenchRequestId, WorkbenchRevision, WorkbenchTabId, WorkbenchTerminalContextId,
};
use orchbee_agent_observation_protocol::AgentSessionId;
use serde::{Deserialize, Deserializer, Serialize, Serializer, de};
use std::{collections::BTreeSet, num::NonZeroU64};

pub const MAXIMUM_CLIENT_VIEWS: usize = 32;
pub const MAXIMUM_ENCODED_CLIENT_VIEW_RESULT_BYTES: usize = 64 * 1024;

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub struct ClientViewSequence(NonZeroU64);

impl ClientViewSequence {
    pub fn new(value: u64) -> Result<Self, ContractError> {
        NonZeroU64::new(value)
            .map(Self)
            .ok_or(ContractError::InvalidDocument)
    }
    #[must_use]
    pub const fn value(self) -> u64 {
        self.0.get()
    }
}
impl Serialize for ClientViewSequence {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.value().to_string())
    }
}
impl<'de> Deserialize<'de> for ClientViewSequence {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = WorkbenchRevision::deserialize(deserializer)?;
        Self::new(value.value()).map_err(de::Error::custom)
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ClientViewPhase {
    Starting,
    Ready,
    Busy,
    Unavailable,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClientViewSelection {
    pub terminal_context_id: WorkbenchTerminalContextId,
    #[serde(deserialize_with = "deserialize_nullable")]
    pub tab_id: Option<WorkbenchTabId>,
    #[serde(deserialize_with = "deserialize_nullable")]
    pub panel_id: Option<WorkbenchPanelId>,
    pub zoomed: bool,
    pub panel_count: u16,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClientViewObservation {
    pub workbench_revision: WorkbenchRevision,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub split_revision: Option<WorkbenchRevision>,
    pub phase: ClientViewPhase,
    #[serde(deserialize_with = "deserialize_nullable")]
    pub selection: Option<ClientViewSelection>,
    /// The Tab each Area of Tabs of the shown Workspace shows, docked or floating, folded or
    /// picture-in-picture: the selection's Tab first, then the other Areas' in layout order, up to
    /// [`MAXIMUM_SHOWN_TABS`](crate::MAXIMUM_SHOWN_TABS). Absent where the Client names none, and in
    /// every view a Server sends to a peer that does not list `workbench-areas`.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub shown_tab_ids: Option<ShownTabs>,
}
impl ClientViewObservation {
    pub fn validate(&self) -> Result<(), ContractError> {
        if self.split_revision.is_some() && self.selection.is_none() {
            return Err(ContractError::InvalidDocument);
        }
        if self.selection.as_ref().is_some_and(|selection| {
            (selection.tab_id.is_some() != (selection.panel_count > 0))
                || (selection.panel_id.is_some() && selection.tab_id.is_none())
                || (selection.zoomed && selection.panel_id.is_none())
        }) {
            return Err(ContractError::InvalidDocument);
        }
        // Only a shown Workspace has Areas, and the focused one's Tab leads.
        if let Some(shown) = &self.shown_tab_ids
            && self.selection.as_ref().is_none_or(|selection| {
                selection
                    .tab_id
                    .as_ref()
                    .is_some_and(|tab| shown.ids().first() != Some(tab))
            })
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(())
    }
}

// The check relates a Workspace view to the Client view it was read in, so it sits with that view:
// the Workspace view module then needs nothing from this one.
impl super::client_workspace_view::ClientWorkspaceView {
    /// Whether this answers a read of `workspace_id` made at `minimum` in the view the Client
    /// answered in, whose selected Area shows the selected Tab.
    #[must_use]
    pub fn answers(
        &self,
        workspace_id: &crate::WorkbenchWorkspaceId,
        view: &ClientViewObservation,
        minimum: WorkbenchRevision,
    ) -> bool {
        self.validate().is_ok()
            && self.workspace_id == *workspace_id
            && self.workbench_revision >= minimum
            && self.workbench_revision >= view.workbench_revision
            && view.selection.as_ref().is_none_or(|selection| {
                self.areas
                    .iter()
                    .find(|area| area.terminal_context_id == selection.terminal_context_id)
                    .is_none_or(|area| area.shown_tab_id == selection.tab_id)
            })
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ClientViewAvailability {
    Current,
    Stale,
}
/// Which kind of Client publishes a view: a Desktop window or a TUI.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ClientKind {
    Desktop,
    Tui,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClientViewRecord {
    pub client_id: WorkbenchClientId,
    pub heartbeat: ClientViewSequence,
    pub view_revision: ClientViewSequence,
    pub view: ClientViewObservation,
    pub availability: ClientViewAvailability,
    /// The kind the Client named when it synchronized; absent for a Client that named none, and in
    /// every record a Server sends to a peer that does not list `client-kind`.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub client_kind: Option<ClientKind>,
    /// The file contents whose text the Client holds unsaved changes for; absent for none, and in
    /// every record a Server sends to a peer that does not list `workbench-areas`.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub unsaved_contents: Option<UnsavedContents>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum ClientViewIntent {
    CommandPopupOpen {
        spec: Box<crate::ConfiguredCommandPopupSpec>,
    },
    PopupOpen {
        spec: Box<crate::PluginPopupSpec>,
    },
    PopupClose {},
    Overlay {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        presentation_id: crate::TerminalPresentationId,
        expected_binding: crate::PresentationBinding,
        return_to: ClientOverlayMember,
        previously_zoomed: bool,
    },
    AgentFocus {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        presentation_id: crate::TerminalPresentationId,
        target: orchbee_agent_observation_protocol::AgentNameTarget,
    },
    /// Show one Panel and, in it, one exact terminal, which takes the keyboard: the Panel's main
    /// terminal, or a child terminal its drawer then shows. Only a Client whose handshake lists
    /// `terminal-focus` is sent one.
    TerminalFocus {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        presentation_id: crate::TerminalPresentationId,
    },
    /// Show one Panel and, in it, one content, which takes the keyboard where the Client lets it:
    /// a file, or a terminal content, named by its primary Presentation. Only a Client whose
    /// handshake lists `workbench-areas` is sent one.
    ContentFocus {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        content_id: WorkbenchContentId,
    },
    /// Open `url` in the window's Peek, over what it shows, on `machine` with `profile`: a page the
    /// Session's page host registers, whose identity the receipt names. A window whose Peek the
    /// person is using answers `peek-busy`. Only a Client whose handshake lists
    /// `workbench-web-pages` is sent one, and a TUI answers it as `unsupported`.
    Peek {
        url: crate::WebContentUrl,
        machine: crate::WorkbenchPlacement,
        profile: crate::WebContentProfileChoice,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "super::json_fields::deserialize_present"
        )]
        opener: Option<crate::WebContentOpener>,
    },
    Presentation {
        panel_id: WorkbenchPanelId,
    },
    Viewports {
        panel_ids: Vec<WorkbenchPanelId>,
    },
    Selections {
        terminal_context_ids: Vec<WorkbenchTerminalContextId>,
    },
    /// Read how this window shows one Workspace: what each of its Areas shows, where the keys
    /// are and how the window lays the Areas out. Only a Client whose handshake lists
    /// `workbench-areas` is sent one.
    WorkspaceView {
        workspace_id: crate::WorkbenchWorkspaceId,
    },
    TerminalAgentAttention {
        bindings: Vec<orchbee_agent_observation_protocol::AgentLaunchBinding>,
    },
    AgentAttention {
        session_ids: Vec<AgentSessionId>,
    },
    Resize {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        direction: ClientPanelDirection,
        amount: ClientResizeAmount,
    },
    SetSplitRatio {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        path: ClientSplitPath,
        ratio: ClientSplitRatio,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_expected_split"
        )]
        expected_split: Option<ClientSplitIdentity>,
    },
    FocusDirection {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        direction: ClientPanelDirection,
        /// Whether a move past the source's Area's edge goes on into the Area of Tabs beyond, as
        /// the Client's keys do, instead of leaving the focus where it is. Sent only to a Server
        /// that lists `workbench-areas`, which leaves it out of the control it delivers to a Client
        /// that does not; omitted when false, so earlier bytes are unchanged.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        across_areas: bool,
    },
    Layout {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
    },
    Context {
        terminal_context_id: WorkbenchTerminalContextId,
    },
    Tab {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
    },
    Panel {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
    },
    ToggleZoom {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
    },
    Zoom {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        enabled: bool,
    },
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClientOverlayMember {
    pub panel_id: WorkbenchPanelId,
    pub presentation_id: crate::TerminalPresentationId,
    #[serde(deserialize_with = "super::json_fields::deserialize_nullable")]
    pub binding: Option<crate::PresentationBinding>,
}
impl ClientViewIntent {
    #[must_use]
    pub fn popup_source(&self) -> Option<&crate::ClientPopupSource> {
        match self {
            Self::CommandPopupOpen { spec } => Some(&spec.source),
            Self::PopupOpen { spec } => Some(&spec.source),
            // Only popup intents capture a source presentation.
            _ => None,
        }
    }
    /// Panel, terminal and Agent focus own a cancellable-mode preflight in the Client, remaining
    /// effects.
    #[must_use]
    pub fn blocked_by_busy_phase(&self, phase: ClientViewPhase) -> bool {
        !self.is_passive_read()
            && match phase {
                ClientViewPhase::Starting => true,
                ClientViewPhase::Busy => !matches!(
                    self,
                    Self::AgentFocus { .. }
                        | Self::TerminalFocus { .. }
                        | Self::ContentFocus { .. }
                        | Self::Peek { .. }
                        | Self::Panel { .. }
                        | Self::FocusDirection { .. }
                        | Self::PopupClose {}
                ),
                ClientViewPhase::Ready | ClientViewPhase::Unavailable => false,
            }
    }
    /// Whether the Server refuses this intent for the Client's published phase instead of
    /// delivering it. A busy Client still receives a popup intent: only the Client knows whether
    /// a modal surface, a window too small for the popup or a transient step holds it, and its
    /// refusal names that cause.
    #[must_use]
    pub fn refused_before_delivery(&self, phase: ClientViewPhase) -> bool {
        self.blocked_by_busy_phase(phase)
            && !(phase == ClientViewPhase::Busy && self.popup_source().is_some())
    }
    #[must_use]
    pub fn is_passive_read(&self) -> bool {
        matches!(
            self,
            Self::Presentation { .. }
                | Self::Viewports { .. }
                | Self::WorkspaceView { .. }
                | Self::AgentAttention { .. }
                | Self::TerminalAgentAttention { .. }
        )
    }
    #[must_use]
    pub fn is_attention_read(&self) -> bool {
        matches!(
            self,
            Self::AgentAttention { .. } | Self::TerminalAgentAttention { .. }
        )
    }
    /// Pin one previously resolved directional neighbor as an exact navigation target.
    #[must_use]
    pub fn directional_target(&self, destination: &WorkbenchPanelId) -> Option<Self> {
        let Self::FocusDirection {
            terminal_context_id,
            tab_id,
            panel_id,
            ..
        } = self
        else {
            return None;
        };
        (destination != panel_id).then(|| Self::Panel {
            terminal_context_id: terminal_context_id.clone(),
            tab_id: tab_id.clone(),
            panel_id: destination.clone(),
        })
    }
    /// Pin the Area of Tabs beyond the source's Area, `beyond`, as an exact navigation target, for a
    /// directional intent that goes on across Areas.
    #[must_use]
    pub fn crossing_target(&self, beyond: &super::client_layout::ClientAreaBeyond) -> Option<Self> {
        let Self::FocusDirection {
            terminal_context_id,
            panel_id,
            across_areas: true,
            ..
        } = self
        else {
            return None;
        };
        (beyond.terminal_context_id != *terminal_context_id && beyond.panel_id != *panel_id).then(
            || Self::Panel {
                terminal_context_id: beyond.terminal_context_id.clone(),
                tab_id: beyond.tab_id.clone(),
                panel_id: beyond.panel_id.clone(),
            },
        )
    }
    /// Leave out what only a Client that lists `workbench-areas` reads: a directional intent then
    /// stays in its Tab, as such a Client's keys do.
    pub fn stay_in_area(&mut self) {
        if let Self::FocusDirection { across_areas, .. } = self {
            *across_areas = false;
        }
    }
    #[must_use]
    pub fn is_single_panel_zoom_observed(
        &self,
        view: &ClientViewObservation,
        minimum: WorkbenchRevision,
    ) -> bool {
        let (terminal_context_id, tab_id, panel_id) = match self {
            Self::Zoom {
                terminal_context_id,
                tab_id,
                panel_id,
                enabled: true,
            }
            | Self::ToggleZoom {
                terminal_context_id,
                tab_id,
                panel_id,
            } => (terminal_context_id, tab_id, panel_id),
            // Only zoom intents admit the single-Panel no-op observation.
            _ => return false,
        };
        view.selection
            .as_ref()
            .is_some_and(|selection| selection.panel_count == 1 && !selection.zoomed)
            && Self::Panel {
                terminal_context_id: terminal_context_id.clone(),
                tab_id: tab_id.clone(),
                panel_id: panel_id.clone(),
            }
            .is_observed(view, minimum)
    }
    #[must_use]
    pub fn is_toggle_observed(
        &self,
        view: &ClientViewObservation,
        minimum: WorkbenchRevision,
        previously_zoomed: bool,
    ) -> bool {
        let Self::ToggleZoom {
            terminal_context_id,
            tab_id,
            panel_id,
        } = self
        else {
            return false;
        };
        Self::Zoom {
            terminal_context_id: terminal_context_id.clone(),
            tab_id: tab_id.clone(),
            panel_id: panel_id.clone(),
            enabled: !previously_zoomed,
        }
        .is_observed(view, minimum)
            && view
                .selection
                .as_ref()
                .is_some_and(|selection| selection.panel_count > 1)
    }
    /// Whether `view` shows this intent's target. A Client's view names its Panel, not the terminal
    /// or content the Panel shows, so terminal and content focus are observed by their Panel, as
    /// Agent focus is, and the Client owns showing them before it answers.
    #[must_use]
    pub fn is_observed(&self, view: &ClientViewObservation, minimum: WorkbenchRevision) -> bool {
        if matches!(
            self,
            Self::AgentFocus { .. } | Self::TerminalFocus { .. } | Self::ContentFocus { .. }
        ) && view.phase != ClientViewPhase::Ready
        {
            return false;
        }
        if view.workbench_revision.value() < minimum.value()
            || matches!(
                view.phase,
                ClientViewPhase::Starting | ClientViewPhase::Busy
            )
        {
            return false;
        }
        let Some(selection) = &view.selection else {
            return false;
        };
        match self {
            Self::CommandPopupOpen { .. }
            | Self::PopupOpen { .. }
            | Self::PopupClose {}
            | Self::Peek { .. }
            | Self::TerminalAgentAttention { .. }
            | Self::AgentAttention { .. }
            | Self::Presentation { .. }
            | Self::Viewports { .. }
            | Self::Selections { .. }
            | Self::WorkspaceView { .. }
            | Self::ToggleZoom { .. }
            | Self::Layout { .. }
            | Self::FocusDirection { .. }
            | Self::Resize { .. }
            | Self::SetSplitRatio { .. } => false,
            Self::Context {
                terminal_context_id,
            } => selection.terminal_context_id == *terminal_context_id,
            Self::Tab {
                terminal_context_id,
                tab_id,
            } => {
                selection.terminal_context_id == *terminal_context_id
                    && selection.tab_id.as_ref() == Some(tab_id)
            }
            Self::Panel {
                terminal_context_id,
                tab_id,
                panel_id,
            }
            | Self::AgentFocus {
                terminal_context_id,
                tab_id,
                panel_id,
                ..
            }
            | Self::TerminalFocus {
                terminal_context_id,
                tab_id,
                panel_id,
                ..
            }
            | Self::ContentFocus {
                terminal_context_id,
                tab_id,
                panel_id,
                ..
            } => {
                selection.terminal_context_id == *terminal_context_id
                    && selection.tab_id.as_ref() == Some(tab_id)
                    && selection.panel_id.as_ref() == Some(panel_id)
            }
            Self::Overlay {
                terminal_context_id,
                tab_id,
                panel_id,
                ..
            } => {
                selection.terminal_context_id == *terminal_context_id
                    && selection.tab_id.as_ref() == Some(tab_id)
                    && selection.panel_id.as_ref() == Some(panel_id)
                    && selection.zoomed
                    && selection.panel_count > 1
            }
            Self::Zoom {
                terminal_context_id,
                tab_id,
                panel_id,
                enabled,
            } => {
                selection.terminal_context_id == *terminal_context_id
                    && selection.tab_id.as_ref() == Some(tab_id)
                    && selection.panel_id.as_ref() == Some(panel_id)
                    && selection.zoomed == *enabled
            }
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClientViewControl {
    pub operation_id: WorkbenchRequestId,
    pub client_id: WorkbenchClientId,
    pub expected_view_revision: ClientViewSequence,
    pub minimum_workbench_revision: WorkbenchRevision,
    pub intent: ClientViewIntent,
}
impl ClientViewControl {
    pub fn validate(&self) -> Result<(), ContractError> {
        if let ClientViewIntent::CommandPopupOpen { spec } = &self.intent {
            spec.validate()?;
        }
        if let ClientViewIntent::PopupOpen { spec } = &self.intent {
            spec.validate()?;
        }
        if let ClientViewIntent::Overlay {
            panel_id,
            presentation_id,
            return_to,
            ..
        } = &self.intent
            && (panel_id == &return_to.panel_id || presentation_id == &return_to.presentation_id)
        {
            return Err(ContractError::InvalidDocument);
        }
        if let ClientViewIntent::AgentFocus {
            presentation_id,
            target: orchbee_agent_observation_protocol::AgentNameTarget::Terminal { binding },
            ..
        } = &self.intent
        {
            validate_terminal_bindings(std::slice::from_ref(binding))?;
            if presentation_id.as_str() != binding.presentation_id.as_str() {
                return Err(ContractError::InvalidDocument);
            }
        }
        if let ClientViewIntent::Viewports { panel_ids } = &self.intent {
            super::client_viewport::validate_panels(panel_ids)?;
        }
        if let ClientViewIntent::Selections {
            terminal_context_ids,
        } = &self.intent
        {
            validate_contexts(terminal_context_ids)?;
        }
        if let ClientViewIntent::TerminalAgentAttention { bindings } = &self.intent {
            validate_terminal_bindings(bindings)?;
        }
        if let ClientViewIntent::AgentAttention { session_ids } = &self.intent {
            validate_sessions(session_ids)?;
        }
        if let ClientViewIntent::SetSplitRatio {
            expected_split: Some(identity),
            ..
        } = &self.intent
        {
            identity.validate()?;
        }
        Ok(())
    }
}

fn deserialize_expected_split<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<ClientSplitIdentity>, D::Error> {
    let identity = ClientSplitIdentity::deserialize(deserializer)?;
    identity.validate().map_err(de::Error::custom)?;
    Ok(Some(identity))
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ClientViewControlReason {
    Busy,
    /// Another popup, overlay, dialog, history view, or input mode owns the Client's input.
    ModalOpen,
    /// The Client surface is absent or smaller than the smallest popup frame.
    InsufficientSpace,
    StaleView,
    TargetUnavailable,
    ProjectionUnavailable,
    Interrupted,
    ClientDisconnected,
    Expired,
    Unsupported,
    /// The person is using the window's Peek: it holds the keyboard, or they typed or navigated
    /// in it. A Peek never replaces it.
    PeekBusy,
    /// The setting that lets Agents use web pages is off, so the Server refuses a Peek that comes
    /// through the Session API.
    AgentPagesDisabled,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum ClientViewCompletionOutcome {
    PopupOpened {
        popup_id: WorkbenchRequestId,
    },
    PopupClosed {
        had_popup: bool,
    },
    PresentationRead {
        presentation: Box<super::client_presentation::ClientPresentationSnapshot>,
    },
    ViewportRead {
        viewport: Box<super::client_viewport::ClientViewportSnapshot>,
    },
    NavigationRead {
        navigation: Box<ClientNavigationSnapshot>,
    },
    TerminalAttentionRead {
        attention: Box<ClientTerminalAgentAttentionSnapshot>,
    },
    AttentionRead {
        attention: Box<ClientAgentAttentionSnapshot>,
    },
    LayoutAdjusted {
        adjustment: ClientLayoutAdjustment,
    },
    DirectionFocused {
        panel_id: WorkbenchPanelId,
    },
    DirectionUnchanged {
        layout_revision: WorkbenchRevision,
    },
    LayoutRead {
        layout: Box<ClientPanelLayout>,
    },
    WorkspaceViewRead {
        workspace: Box<super::client_workspace_view::ClientWorkspaceView>,
    },
    /// The Peek shows the page the Session's page host registered as `content_id`.
    PeekOpened {
        content_id: WorkbenchContentId,
    },
    Applied {},
    ZoomUnchanged {},
    ZoomToggled {
        previously_zoomed: bool,
    },
    Rejected {
        reason: ClientViewControlReason,
    },
    Incomplete {
        reason: ClientViewControlReason,
    },
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClientViewCompletion {
    pub operation_id: WorkbenchRequestId,
    pub outcome: ClientViewCompletionOutcome,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum ClientViewControlStatus {
    PopupOpened {
        popup_id: WorkbenchRequestId,
        view: ClientViewObservation,
    },
    PopupClosed {
        had_popup: bool,
        view: ClientViewObservation,
    },
    PresentationRead {
        presentation: Box<super::client_presentation::ClientPresentationSnapshot>,
        view: ClientViewObservation,
    },
    ViewportRead {
        viewport: Box<super::client_viewport::ClientViewportSnapshot>,
        view: ClientViewObservation,
    },
    NavigationRead {
        navigation: Box<ClientNavigationSnapshot>,
        view: ClientViewObservation,
    },
    TerminalAttentionRead {
        attention: Box<ClientTerminalAgentAttentionSnapshot>,
        view: ClientViewObservation,
    },
    AttentionRead {
        attention: Box<ClientAgentAttentionSnapshot>,
        view: ClientViewObservation,
    },
    LayoutAdjusted {
        adjustment: ClientLayoutAdjustment,
        view: ClientViewObservation,
    },
    DirectionFocused {
        panel_id: WorkbenchPanelId,
        view: ClientViewObservation,
    },
    DirectionUnchanged {
        layout_revision: WorkbenchRevision,
        view: ClientViewObservation,
    },
    LayoutRead {
        layout: Box<ClientPanelLayout>,
        view: ClientViewObservation,
    },
    WorkspaceViewRead {
        workspace: Box<super::client_workspace_view::ClientWorkspaceView>,
        view: ClientViewObservation,
    },
    PeekOpened {
        content_id: WorkbenchContentId,
        view: ClientViewObservation,
    },
    Queued {},
    Delivered {},
    Applied {
        view: ClientViewObservation,
    },
    ZoomUnchanged {
        view: ClientViewObservation,
    },
    ZoomToggled {
        previously_zoomed: bool,
        view: ClientViewObservation,
    },
    Rejected {
        reason: ClientViewControlReason,
    },
    Incomplete {
        reason: ClientViewControlReason,
        #[serde(deserialize_with = "deserialize_nullable")]
        view: Option<ClientViewObservation>,
    },
}
impl ClientViewControlStatus {
    #[must_use]
    pub fn pending(&self) -> bool {
        matches!(self, Self::Queued {} | Self::Delivered {})
    }

    /// The view the Client answered in, which a Server trims for a peer that cannot read all of it.
    pub fn view_mut(&mut self) -> Option<&mut ClientViewObservation> {
        match self {
            Self::PopupOpened { view, .. }
            | Self::PopupClosed { view, .. }
            | Self::PresentationRead { view, .. }
            | Self::ViewportRead { view, .. }
            | Self::NavigationRead { view, .. }
            | Self::TerminalAttentionRead { view, .. }
            | Self::AttentionRead { view, .. }
            | Self::LayoutAdjusted { view, .. }
            | Self::DirectionFocused { view, .. }
            | Self::DirectionUnchanged { view, .. }
            | Self::LayoutRead { view, .. }
            | Self::WorkspaceViewRead { view, .. }
            | Self::PeekOpened { view, .. }
            | Self::Applied { view }
            | Self::ZoomUnchanged { view }
            | Self::ZoomToggled { view, .. } => Some(view),
            Self::Incomplete { view, .. } => view.as_mut(),
            Self::Queued {} | Self::Delivered {} | Self::Rejected { .. } => None,
        }
    }
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClientViewOperation {
    pub command: ClientViewControl,
    pub status: ClientViewControlStatus,
}
impl ClientViewOperation {
    pub fn validate(&self) -> Result<(), ContractError> {
        self.command.validate()?;
        match &self.status {
            ClientViewControlStatus::PopupOpened { popup_id, view } => {
                let Some(source) = self.command.intent.popup_source() else {
                    return Err(ContractError::InvalidDocument);
                };
                view.validate()?;
                if *popup_id != self.command.operation_id
                    || view.phase != ClientViewPhase::Busy
                    || view.workbench_revision < self.command.minimum_workbench_revision
                    || !view.selection.as_ref().is_some_and(|selected| {
                        selected.terminal_context_id == source.terminal_context_id
                            && selected.tab_id.as_ref() == Some(&source.tab_id)
                            && selected.panel_id.as_ref() == Some(&source.panel_id)
                    })
                {
                    return Err(ContractError::InvalidDocument);
                }
            }
            ClientViewControlStatus::PopupClosed { had_popup, view } => {
                if !matches!(self.command.intent, ClientViewIntent::PopupClose {})
                    || view.phase == ClientViewPhase::Starting
                    || *had_popup && view.phase == ClientViewPhase::Busy
                    || view.workbench_revision < self.command.minimum_workbench_revision
                {
                    return Err(ContractError::InvalidDocument);
                }
                view.validate()?;
            }
            ClientViewControlStatus::PresentationRead { presentation, view } => {
                view.validate()?;
                let ClientViewIntent::Presentation { panel_id } = &self.command.intent else {
                    return Err(ContractError::InvalidDocument);
                };
                if !presentation.answers(panel_id, view, self.command.minimum_workbench_revision) {
                    return Err(ContractError::InvalidDocument);
                }
            }
            ClientViewControlStatus::ViewportRead { viewport, view } => {
                view.validate()?;
                let ClientViewIntent::Viewports { panel_ids } = &self.command.intent else {
                    return Err(ContractError::InvalidDocument);
                };
                if !viewport.answers(panel_ids, view, self.command.minimum_workbench_revision) {
                    return Err(ContractError::InvalidDocument);
                }
            }
            ClientViewControlStatus::NavigationRead { navigation, view } => {
                view.validate()?;
                let ClientViewIntent::Selections {
                    terminal_context_ids,
                } = &self.command.intent
                else {
                    return Err(ContractError::InvalidDocument);
                };
                if !navigation.answers(
                    terminal_context_ids,
                    view,
                    self.command.minimum_workbench_revision,
                ) {
                    return Err(ContractError::InvalidDocument);
                }
            }
            ClientViewControlStatus::WorkspaceViewRead { workspace, view } => {
                view.validate()?;
                let ClientViewIntent::WorkspaceView { workspace_id } = &self.command.intent else {
                    return Err(ContractError::InvalidDocument);
                };
                if !workspace.answers(workspace_id, view, self.command.minimum_workbench_revision) {
                    return Err(ContractError::InvalidDocument);
                }
            }
            ClientViewControlStatus::TerminalAttentionRead { attention, view } => {
                view.validate()?;
                let ClientViewIntent::TerminalAgentAttention { bindings } = &self.command.intent
                else {
                    return Err(ContractError::InvalidDocument);
                };
                if !attention.answers(bindings) {
                    return Err(ContractError::InvalidDocument);
                }
            }
            ClientViewControlStatus::AttentionRead { attention, view } => {
                view.validate()?;
                let ClientViewIntent::AgentAttention { session_ids } = &self.command.intent else {
                    return Err(ContractError::InvalidDocument);
                };
                if !attention.answers(session_ids) {
                    return Err(ContractError::InvalidDocument);
                }
            }
            ClientViewControlStatus::LayoutAdjusted { adjustment, view } => {
                adjustment.validate()?;
                view.validate()?;
                let (context, tab, expected) = match (&self.command.intent, &adjustment.change) {
                    (
                        ClientViewIntent::SetSplitRatio {
                            terminal_context_id,
                            tab_id,
                            ratio,
                            expected_split,
                            ..
                        },
                        ClientLayoutChange::Split { split },
                    ) => (
                        terminal_context_id,
                        tab_id,
                        split.ratio == *ratio
                            && expected_split.as_ref().is_none_or(|identity| {
                                identity.split_id == split.split_id
                                    && identity.first_slot_id == split.first_slot_id
                                    && identity.second_slot_id == split.second_slot_id
                            }),
                    ),
                    (
                        ClientViewIntent::Resize {
                            terminal_context_id,
                            tab_id,
                            direction,
                            amount,
                            ..
                        },
                        change,
                    ) => (
                        terminal_context_id,
                        tab_id,
                        match change {
                            ClientLayoutChange::NoSplit {} => true,
                            ClientLayoutChange::Split { split } => {
                                amount.apply(split.previous_ratio, *direction) == split.ratio
                            }
                        },
                    ),
                    // Only split-ratio/resize intents can carry layout-adjustment receipts.
                    _ => return Err(ContractError::InvalidDocument),
                };
                let selected = view.selection.as_ref().is_some_and(|selection| {
                    &selection.terminal_context_id == context
                        && selection.tab_id.as_ref() == Some(tab)
                });
                if !expected
                    || &adjustment.terminal_context_id != context
                    || &adjustment.tab_id != tab
                    || adjustment.workbench_revision < self.command.minimum_workbench_revision
                    || adjustment.selected != selected
                    || (selected && adjustment.workbench_revision != view.workbench_revision)
                    || matches!(
                        view.phase,
                        ClientViewPhase::Starting | ClientViewPhase::Busy
                    )
                {
                    return Err(ContractError::InvalidDocument);
                }
            }
            ClientViewControlStatus::DirectionFocused { panel_id, view } => {
                view.validate()?;
                let observed = |target: Option<ClientViewIntent>| {
                    target.is_some_and(|target| {
                        target.is_observed(view, self.command.minimum_workbench_revision)
                    })
                };
                // A move that went on across Areas lands in the Area the view's selection names.
                let crossed = view.selection.as_ref().and_then(|selection| {
                    self.command
                        .intent
                        .crossing_target(&super::client_layout::ClientAreaBeyond {
                            terminal_context_id: selection.terminal_context_id.clone(),
                            tab_id: selection.tab_id.clone()?,
                            panel_id: panel_id.clone(),
                        })
                });
                if !observed(self.command.intent.directional_target(panel_id)) && !observed(crossed)
                {
                    return Err(ContractError::InvalidDocument);
                }
            }
            ClientViewControlStatus::DirectionUnchanged {
                layout_revision,
                view,
            } => {
                view.validate()?;
                let ClientViewIntent::FocusDirection {
                    terminal_context_id,
                    tab_id,
                    ..
                } = &self.command.intent
                else {
                    return Err(ContractError::InvalidDocument);
                };
                let selected = view.selection.as_ref().is_some_and(|selection| {
                    &selection.terminal_context_id == terminal_context_id
                        && selection.tab_id.as_ref() == Some(tab_id)
                });
                if *layout_revision < self.command.minimum_workbench_revision
                    || view.phase == ClientViewPhase::Starting
                    || (selected && *layout_revision != view.workbench_revision)
                {
                    return Err(ContractError::InvalidDocument);
                }
            }
            ClientViewControlStatus::LayoutRead { layout, view } => {
                layout.validate()?;
                view.validate()?;
                let ClientViewIntent::Layout {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                } = &self.command.intent
                else {
                    return Err(ContractError::InvalidDocument);
                };
                let selected = view.selection.as_ref().is_some_and(|selection| {
                    &selection.terminal_context_id == terminal_context_id
                        && selection.tab_id.as_ref() == Some(tab_id)
                });
                if &layout.terminal_context_id != terminal_context_id
                    || &layout.tab_id != tab_id
                    || &layout.source_panel_id != panel_id
                    || layout.workbench_revision < self.command.minimum_workbench_revision
                    || layout.selected != selected
                    || (selected
                        && view.selection.as_ref().is_none_or(|selection| {
                            layout.focused_panel_id != selection.panel_id
                                || layout.zoomed != selection.zoomed
                                || layout.panels.len() != usize::from(selection.panel_count)
                                || layout.workbench_revision != view.workbench_revision
                        }))
                {
                    return Err(ContractError::InvalidDocument);
                }
            }
            ClientViewControlStatus::ZoomToggled {
                previously_zoomed,
                view,
            } => {
                view.validate()?;
                if !self.command.intent.is_toggle_observed(
                    view,
                    self.command.minimum_workbench_revision,
                    *previously_zoomed,
                ) {
                    return Err(ContractError::InvalidDocument);
                }
            }
            ClientViewControlStatus::PeekOpened { view, .. } => {
                view.validate()?;
                if !matches!(self.command.intent, ClientViewIntent::Peek { .. }) {
                    return Err(ContractError::InvalidDocument);
                }
            }
            ClientViewControlStatus::Applied { view } => {
                view.validate()?;
                if !self
                    .command
                    .intent
                    .is_observed(view, self.command.minimum_workbench_revision)
                {
                    return Err(ContractError::InvalidDocument);
                }
            }
            ClientViewControlStatus::ZoomUnchanged { view } => {
                view.validate()?;
                if !self
                    .command
                    .intent
                    .is_single_panel_zoom_observed(view, self.command.minimum_workbench_revision)
                {
                    return Err(ContractError::InvalidDocument);
                }
            }
            ClientViewControlStatus::Incomplete {
                view: Some(view), ..
            } => view.validate()?,
            ClientViewControlStatus::Queued {}
            | ClientViewControlStatus::Delivered {}
            | ClientViewControlStatus::Rejected { .. }
            | ClientViewControlStatus::Incomplete { view: None, .. } => {}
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
pub enum ClientViewAction {
    Synchronize {
        heartbeat: ClientViewSequence,
        view_revision: ClientViewSequence,
        view: Box<ClientViewObservation>,
        #[serde(deserialize_with = "deserialize_nullable")]
        completion: Option<ClientViewCompletion>,
        /// The kind of this Client, sent only to a Server that lists `client-kind`.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        client_kind: Option<ClientKind>,
        /// The file contents whose text this Client holds unsaved changes for, which no request
        /// removes meanwhile; absent for none. Sent only to a Server that lists `workbench-areas`.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        unsaved_contents: Option<UnsavedContents>,
    },
    List {},
    Get {
        client_id: WorkbenchClientId,
    },
    Submit {
        command: Box<ClientViewControl>,
    },
    Read {
        operation_id: WorkbenchRequestId,
    },
}
impl ClientViewAction {
    /// Whether only a Client whose handshake answer lists `workbench-web-pages` sends the action:
    /// the submission of a Peek.
    #[must_use]
    pub(crate) fn names_web_pages(&self) -> bool {
        matches!(self, Self::Submit { command } if matches!(command.intent, ClientViewIntent::Peek { .. }))
    }

    /// Admits this action's result and echoed payload; connection identity is checked separately.
    #[must_use]
    pub fn admits(&self, outcome: &ClientViewOutcome) -> bool {
        let failed = matches!(
            outcome,
            ClientViewOutcome::Denied {}
                | ClientViewOutcome::Conflict {}
                | ClientViewOutcome::Unavailable { .. }
        );
        match self {
            Self::Synchronize {
                heartbeat,
                view_revision,
                view,
                ..
            } => {
                matches!(outcome, ClientViewOutcome::Synchronized { client, .. }
                if client.heartbeat == *heartbeat
                    && client.view_revision == *view_revision
                    && client.view == **view)
                    || failed
            }
            Self::List {} => matches!(outcome, ClientViewOutcome::Listed { .. }) || failed,
            Self::Get { client_id } => {
                matches!(outcome, ClientViewOutcome::Found { client } if *client_id == client.client_id)
                    || matches!(outcome, ClientViewOutcome::NotFound {})
                    || failed
            }
            Self::Submit { command } => {
                matches!(outcome, ClientViewOutcome::Operation { operation } if **command == operation.command)
                    || failed
            }
            Self::Read { operation_id } => {
                matches!(outcome, ClientViewOutcome::Operation { operation } if *operation_id == operation.command.operation_id)
                    || matches!(outcome, ClientViewOutcome::NotFound {})
                    || failed
            }
        }
    }
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkbenchClientViewRequest {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    #[serde(rename = "sessionId")]
    pub session_id: SessionId,
    pub action: ClientViewAction,
}
impl WorkbenchClientViewRequest {
    pub(crate) fn carries_attention(&self) -> bool {
        matches!(&self.action, ClientViewAction::Submit { command } if command.intent.is_attention_read())
            || matches!(
                &self.action,
                ClientViewAction::Synchronize {
                    completion: Some(ClientViewCompletion {
                        outcome: ClientViewCompletionOutcome::AttentionRead { .. }
                            | ClientViewCompletionOutcome::TerminalAttentionRead { .. },
                        ..
                    }),
                    ..
                }
            )
    }
    pub fn validate(&self) -> Result<(), ContractError> {
        if let ClientViewAction::Submit { command } = &self.action {
            command.validate()?;
        }
        if let ClientViewAction::Synchronize {
            view, completion, ..
        } = &self.action
        {
            view.validate()?;
            if let Some(ClientViewCompletion {
                outcome: ClientViewCompletionOutcome::PresentationRead { presentation },
                ..
            }) = completion
            {
                presentation.validate()?;
            }
            if let Some(ClientViewCompletion {
                outcome: ClientViewCompletionOutcome::ViewportRead { viewport },
                ..
            }) = completion
            {
                viewport.validate()?;
            }
            if let Some(ClientViewCompletion {
                outcome: ClientViewCompletionOutcome::NavigationRead { navigation },
                ..
            }) = completion
            {
                navigation.validate()?;
            }
            if let Some(ClientViewCompletion {
                outcome: ClientViewCompletionOutcome::TerminalAttentionRead { attention },
                ..
            }) = completion
            {
                attention.validate()?;
            }
            if let Some(ClientViewCompletion {
                outcome: ClientViewCompletionOutcome::AttentionRead { attention },
                ..
            }) = completion
            {
                attention.validate()?;
            }
            if let Some(ClientViewCompletion {
                outcome: ClientViewCompletionOutcome::LayoutRead { layout },
                ..
            }) = completion
            {
                layout.validate()?;
            }
            if let Some(ClientViewCompletion {
                outcome: ClientViewCompletionOutcome::WorkspaceViewRead { workspace },
                ..
            }) = completion
            {
                workspace.validate()?;
            }
            if let Some(ClientViewCompletion {
                outcome: ClientViewCompletionOutcome::LayoutAdjusted { adjustment },
                ..
            }) = completion
            {
                adjustment.validate()?;
            }
        }
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ClientViewUnavailable {
    ClientUnavailable,
    ServerBusy,
    ReceiptCapacity,
    Unsupported,
    SequenceExhausted,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum ClientViewOutcome {
    Synchronized {
        client: Box<ClientViewRecord>,
        #[serde(deserialize_with = "deserialize_nullable")]
        control: Option<Box<ClientViewControl>>,
    },
    Listed {
        clients: Vec<ClientViewRecord>,
    },
    Found {
        client: Box<ClientViewRecord>,
    },
    Operation {
        operation: Box<ClientViewOperation>,
    },
    NotFound {},
    Conflict {},
    Denied {},
    Unavailable {
        reason: ClientViewUnavailable,
    },
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkbenchClientViewResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    #[serde(rename = "sessionId")]
    pub session_id: SessionId,
    pub outcome: ClientViewOutcome,
}
impl WorkbenchClientViewResult {
    pub fn validate(&self) -> Result<(), ContractError> {
        match &self.outcome {
            ClientViewOutcome::Synchronized { client, control } => {
                client.view.validate()?;
                if let Some(control) = control {
                    control.validate()?;
                }
                if control.as_ref().is_some_and(|control| {
                    control.client_id != client.client_id
                        || control.expected_view_revision != client.view_revision
                        || client.availability != ClientViewAvailability::Current
                }) {
                    return Err(ContractError::InvalidDocument);
                }
            }
            ClientViewOutcome::Found { client } => client.view.validate()?,
            ClientViewOutcome::Listed { clients } => {
                if clients.len() > MAXIMUM_CLIENT_VIEWS {
                    return Err(ContractError::InvalidDocument);
                }
                let mut seen = BTreeSet::new();
                for client in clients {
                    client.view.validate()?;
                    if !seen.insert(&client.client_id) {
                        return Err(ContractError::InvalidDocument);
                    }
                }
            }
            ClientViewOutcome::Operation { operation } => operation.validate()?,
            ClientViewOutcome::NotFound {}
            | ClientViewOutcome::Conflict {}
            | ClientViewOutcome::Denied {}
            | ClientViewOutcome::Unavailable { .. } => {}
        }
        Ok(())
    }
}
