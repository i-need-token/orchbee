//! Identity-only Client navigation locations shared by view selection and Workbench projection.
//! This value grants no snapshot, terminal attachment or mutation authority.

// module-layer: values

use orchbee_workbench_protocol::{
    SessionId, TerminalPresentationId, WorkbenchPanelId, WorkbenchTabId,
    WorkbenchTerminalContextId, WorkbenchWorkspaceId,
};

#[derive(Clone, Debug, Eq, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(tag = "kind", content = "identity", deny_unknown_fields)]
pub enum ClientContextLocation {
    /// No Workspace is open. This UI location has no terminal Context or persistent identity.
    #[serde(skip)]
    NoWorkspace,
    Workspace {
        workspace_id: WorkbenchWorkspaceId,
        terminal_context_id: WorkbenchTerminalContextId,
    },
}

impl ClientContextLocation {
    /// The exact terminal context when this navigation location has one.
    pub(crate) fn terminal_context_id(&self) -> Option<&WorkbenchTerminalContextId> {
        match self {
            Self::NoWorkspace => None,
            Self::Workspace {
                terminal_context_id,
                ..
            } => Some(terminal_context_id),
        }
    }
}

/// An explicit destination is bound to a Session as well as its navigation identity.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClientContextTarget {
    pub session_id: SessionId,
    pub location: ClientContextLocation,
}

/// The logical identity of a terminal in its Tab and Panel.
#[derive(Clone, Debug, Eq, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ClientMemberTarget {
    pub(crate) tab: WorkbenchTabId,
    pub(crate) panel: WorkbenchPanelId,
    pub(crate) presentation: TerminalPresentationId,
}
