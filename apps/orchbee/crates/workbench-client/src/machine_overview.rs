//! Settled discovery values: one saved machine's row observation and the bounded overview of its
//! canonical navigation. Discovery produces them; Client state and every interface's explanation
//! of a machine's state hold them.

// module-layer: values

use crate::client_context::{ClientContextLocation, ClientContextTarget};
use crate::terminal_text::sanitize_terminal_text;
use orchbee_machine_protocol::{
    HostKey,
    hub::{LoginFailedCause, MachineState, MachineStateName, NeedsLoginCause},
};
use orchbee_workbench_protocol::{SessionId, Snapshot, WorkbenchProjectId, WorkbenchRevision};
use unicode_segmentation::UnicodeSegmentation;

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Overview {
    pub(crate) session: SessionId,
    pub(crate) revision: WorkbenchRevision,
    pub(crate) projects: usize,
    pub(crate) workspaces: usize,
    pub(crate) tabs: usize,
    /// The terminals the Session holds: one per Panel of every Tab.
    pub(crate) terminals: usize,
    pub(crate) labels: Vec<String>,
    pub(crate) contexts: std::sync::Arc<[Context]>,
}
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Context {
    pub target: ClientContextTarget,
    /// Organizational metadata; changing it must not change the terminal target.
    pub project_id: Option<WorkbenchProjectId>,
    pub project: Option<String>,
    pub workspace: Option<String>,
}
impl Overview {
    pub(crate) fn from_snapshot(snapshot: &Snapshot) -> Result<Self, ()> {
        let mut labels = Vec::new();
        for project in &snapshot.navigation.projects {
            if labels.len() < 8 {
                labels.push(display_label(&project.label));
            }
        }
        for workspace in &snapshot.navigation.workspaces {
            if labels.len() < 8 {
                labels.push(display_label(&workspace.label));
            }
        }
        let mut contexts = Vec::new();
        // The wire boundary has already validated ordering, membership and protocol limits.
        {
            let ordered = snapshot.navigation.ordered_workspaces().map_err(|_| ())?;
            contexts.extend(ordered.into_iter().map(|(project, workspace)| Context {
                target: ClientContextTarget {
                    session_id: snapshot.session_id.clone(),
                    location: ClientContextLocation::Workspace {
                        workspace_id: workspace.workspace_id.clone(),
                        terminal_context_id: workspace.terminal_context_id.clone(),
                    },
                },
                project_id: workspace.project_id.clone(),
                project: project.map(|project| display_label(&project.label)),
                workspace: Some(display_label(&workspace.label)),
            }));
        }
        Ok(Self {
            session: snapshot.session_id.clone(),
            revision: snapshot.revision,
            projects: snapshot.navigation.projects.len(),
            workspaces: contexts.len(),
            tabs: snapshot
                .terminal_contexts
                .iter()
                .map(|c| c.tabs.len())
                .sum(),
            terminals: snapshot
                .terminal_contexts
                .iter()
                .flat_map(|c| &c.tabs)
                .map(|tab| panels(&tab.root))
                .sum(),
            labels,
            contexts: contexts.into(),
        })
    }
}
/// The Panels of one Tab's layout tree.
fn panels(node: &orchbee_workbench_protocol::PanelNode) -> usize {
    match node {
        orchbee_workbench_protocol::PanelNode::Panel { .. } => 1,
        orchbee_workbench_protocol::PanelNode::Split { children, .. } => {
            children.iter().map(|child| panels(&child.node)).sum()
        }
    }
}
pub fn display_label(value: &str) -> String {
    let sanitized = sanitize_terminal_text(value);
    let mut label = String::new();
    let mut scalars = 0;
    for grapheme in sanitized.graphemes(true) {
        let length = grapheme.chars().count();
        if scalars + length > 80 {
            break;
        }
        label.push_str(grapheme);
        scalars += length;
    }
    label
}
/// A saved machine's row: the hub's current state of the Machine, its overview while one is
/// observed, or why no state of the hub's holds now.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Observation {
    /// The TUI holds no live connection to a hub that reports the Machine.
    Hub(HubStatus),
    /// The hub's state, without a current overview.
    State(MachineStateName),
    /// A login state, with the facts its detail names.
    Login(LoginState),
    /// The hub reads the Machine `online` and its observer holds a current overview.
    Online(Overview),
}
/// A Machine state that waits for a person's login, with what its detail says.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum LoginState {
    NeedsLogin(Option<NeedsLoginCause>),
    LoginFailed(Option<LoginFailedCause>),
    /// The new host's offered key.
    Untrusted(HostKey),
    /// The offered key, when known, and the name `ssh-keygen -R` forgets: `[host]:port` off port
    /// 22.
    KeyChanged {
        host_key: Option<HostKey>,
        host: String,
    },
}
impl LoginState {
    /// The login state `state` is, for the Machine whose `ssh` target names `host`.
    pub(crate) fn of(state: &MachineState, host: &str) -> Option<Self> {
        Some(match state {
            MachineState::NeedsLogin { cause } => Self::NeedsLogin(*cause),
            MachineState::LoginFailed { cause } => Self::LoginFailed(*cause),
            MachineState::Untrusted { host_key } => Self::Untrusted(host_key.clone()),
            MachineState::KeyChanged { host_key } => Self::KeyChanged {
                host_key: host_key.clone(),
                host: host.to_owned(),
            },
            _ => return None,
        })
    }
    pub(crate) const fn name(&self) -> MachineStateName {
        match self {
            Self::NeedsLogin(_) => MachineStateName::NeedsLogin,
            Self::LoginFailed(_) => MachineStateName::LoginFailed,
            Self::Untrusted(_) => MachineStateName::Untrusted,
            Self::KeyChanged { .. } => MachineStateName::KeyChanged,
        }
    }
}
/// Why no Machine state of the hub's holds now.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum HubStatus {
    /// An attachment is being made or restored, the hub is closing, or the hub has not reported
    /// the Machine: its state is not known now.
    Unknown,
    /// The hub was asked to stop; a selection starts one.
    Stopped,
    /// No hub could be started or reached; the TUI tries again.
    Unavailable,
    /// A failure that trying again cannot cure, until its cause goes or a selection asks again.
    Blocked(Blocked),
}
/// A hub failure that trying again cannot cure.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Blocked {
    /// A hub of another version runs, held by a Session or a client of that version.
    Held { version: String },
    /// A build of another environment serves this data root.
    Environment { environment: String },
    /// The endpoint refused this process, or another user's hub serves it.
    Denied,
    /// A hub started as administrator serves it and refused this standard process.
    Elevated,
    /// The hub answered outside the contract.
    Protocol,
    /// The data root or its machines folder is unavailable.
    DataRoot,
}
/// What a row's word means at a glance; render chooses the color.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Tone {
    Success,
    Progress,
    Neutral,
    Warning,
    Error,
}
impl Observation {
    /// The observation of a Machine the hub reports in `state` without an overview, for the
    /// Machine whose host `ssh-keygen -R` forgets is `host`.
    pub(crate) fn reported(state: &MachineState, host: &str) -> Self {
        LoginState::of(state, host).map_or(Self::State(state.name()), Self::Login)
    }

    /// The picker message of the row's word.
    pub(crate) fn key(&self) -> &'static str {
        match self {
            Self::Login(state) => Self::State(state.name()).key(),
            Self::Hub(HubStatus::Unknown) => "unknown",
            Self::Hub(HubStatus::Stopped) => "hub-stopped",
            Self::Hub(HubStatus::Unavailable | HubStatus::Blocked(_)) => "hub-unavailable",
            Self::Online(_) => "online",
            Self::State(name) => match name {
                MachineStateName::Online => "online",
                // "connecting" is the picker's message while a selection waits.
                MachineStateName::Connecting => "opening",
                MachineStateName::Reconnecting => "reconnecting",
                MachineStateName::Offline => "offline",
                MachineStateName::Disabled => "disabled",
                MachineStateName::NeedsLogin => "needs-login",
                MachineStateName::Unresponsive => "unresponsive",
                MachineStateName::Untrusted => "untrusted",
                MachineStateName::NotInstalled => "not-installed",
                MachineStateName::Installing => "installing",
                MachineStateName::NeedsUpdate => "needs-update",
                MachineStateName::LocalNeedsUpdate => "local-needs-update",
                MachineStateName::LoginFailed => "login-failed",
                MachineStateName::KeyChanged => "key-changed",
                MachineStateName::Unsupported => "unsupported",
                MachineStateName::Incompatible => "incompatible",
                MachineStateName::Unknown => "unknown",
            },
        }
    }
    pub(crate) fn tone(&self) -> Tone {
        match self {
            Self::Login(state) => Self::State(state.name()).tone(),
            Self::Hub(HubStatus::Unknown | HubStatus::Stopped) => Tone::Neutral,
            Self::Hub(HubStatus::Unavailable) => Tone::Warning,
            Self::Hub(HubStatus::Blocked(_)) => Tone::Error,
            Self::Online(_) => Tone::Success,
            Self::State(name) => match name {
                MachineStateName::Online => Tone::Success,
                MachineStateName::Connecting
                | MachineStateName::Reconnecting
                | MachineStateName::Installing => Tone::Progress,
                MachineStateName::Offline
                | MachineStateName::Disabled
                | MachineStateName::NeedsLogin
                | MachineStateName::Unknown => Tone::Neutral,
                MachineStateName::Unresponsive
                | MachineStateName::Untrusted
                | MachineStateName::NotInstalled
                | MachineStateName::NeedsUpdate
                | MachineStateName::LocalNeedsUpdate => Tone::Warning,
                MachineStateName::LoginFailed
                | MachineStateName::KeyChanged
                | MachineStateName::Unsupported
                | MachineStateName::Incompatible => Tone::Error,
            },
        }
    }
}
