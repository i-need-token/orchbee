//! Defines canonical Workbench topology, presentation bindings, snapshots, and publication
//! documents with explicit identity relationships. It represents state without owning its live
//! writer, selecting Client-local focus, or performing terminal effects.

use serde::{Deserialize, Serialize};

use crate::directory::WorkbenchDirectoryPath;
use crate::identity::{
    ProtocolVersion, SessionId, TerminalId, TerminalPresentationId, WorkbenchDirectoryId,
    WorkbenchPanelId, WorkbenchPanelSlotId, WorkbenchProjectId, WorkbenchRequestId,
    WorkbenchRevision, WorkbenchSplitId, WorkbenchTabGroupId, WorkbenchTabId,
    WorkbenchTerminalContextId, WorkbenchWorkspaceId, WorkerId,
};

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SnapshotReadIntent {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PresentationBinding {
    pub terminal_id: TerminalId,
    pub worker_id: WorkerId,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Presentation {
    /// The Server's one-shot fact that it gave up resuming a retained Agent conversation in the
    /// current binding's terminal, typing nothing. Never persisted or carried across a rebinding.
    /// Boxed so a Panel's inline primary Presentation stays small.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent_not_resumed: Option<Box<PresentationAgentNotResumed>>,
    /// The Server's one-shot fact that the Agent start its creation carried did not happen in the
    /// current binding's terminal. Never persisted or carried across a rebinding. Boxed so a
    /// Panel's inline primary Presentation stays small.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent_start_failure: Option<Box<PresentationAgentStartFailure>>,
    pub binding: Option<PresentationBinding>,
    #[serde(deserialize_with = "Option::deserialize")]
    pub custom_label: Option<crate::PanelCustomLabel>,
    pub label: String,
    /// Runtime fact about the current binding, never persisted or carried across a rebinding.
    /// Boxed so a Panel's inline primary Presentation stays small.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub launch_failure: Option<Box<PresentationLaunchFailure>>,
    /// The file name of the program the current binding launches, committed with that binding and
    /// never persisted or carried across a rebinding.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub launch_program: Option<crate::PresentationLaunchProgram>,
    /// Where its terminal runs, present only while that differs from its Workspace's machine.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub machine: Option<crate::WorkbenchPlacement>,
    pub presentation_id: TerminalPresentationId,
}

impl Presentation {
    /// Where its terminal runs: its own machine, else `workspace`, its Workspace's.
    #[must_use]
    pub fn placement(&self, workspace: &crate::WorkbenchPlacement) -> crate::WorkbenchPlacement {
        self.machine.clone().unwrap_or_else(|| workspace.clone())
    }
}

/// The Server's committed fact that a Presentation's terminal never started. A creation failure
/// describes the current binding and names the launched executable only; arguments and environment
/// never enter the projection. When the terminal's directory kept it from starting, the failure
/// also names that directory and its cause. A restore that found the saved directory unavailable
/// holds an unbound Presentation and names that directory instead.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PresentationLaunchFailure {
    /// Null when the Worker resolved its default shell rather than an explicit executable, and
    /// always null for an unavailable directory.
    #[serde(deserialize_with = "deserialize_required_nullable")]
    pub executable: Option<String>,
    pub reason: PresentationLaunchFailureReason,
    /// The saved directory a restore could not reach, present exactly with `DirectoryUnavailable`;
    /// or the directory a creation was to start in, present exactly with `cause`. Boxed so a
    /// Panel's inline primary Presentation stays small.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub directory: Option<Box<WorkbenchDirectoryPath>>,
    /// With `TerminalCreateFailed` only: what the machine that runs the terminal found at
    /// `directory` after its process did not start there. Present only for a Client that
    /// negotiated `launch-failure-cause`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cause: Option<PresentationLaunchFailureCause>,
    /// With `DirectoryUnavailable` only: a retained Agent conversation waits to resume in that
    /// directory. Starting elsewhere drops it.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub agent_resume: bool,
}

impl PresentationLaunchFailure {
    /// A terminal creation under the current binding failed.
    #[must_use]
    pub const fn terminal_create(executable: Option<String>) -> Self {
        Self {
            executable,
            reason: PresentationLaunchFailureReason::TerminalCreateFailed,
            directory: None,
            cause: None,
            agent_resume: false,
        }
    }

    /// A terminal creation under the current binding failed because of `directory`, the one it
    /// was to start in, for `cause`.
    #[must_use]
    pub fn terminal_create_in(
        executable: Option<String>,
        directory: WorkbenchDirectoryPath,
        cause: PresentationLaunchFailureCause,
    ) -> Self {
        Self {
            directory: Some(Box::new(directory)),
            cause: Some(cause),
            ..Self::terminal_create(executable)
        }
    }

    /// A restore found `directory` unavailable and held the Presentation unbound.
    #[must_use]
    pub fn directory_unavailable(directory: WorkbenchDirectoryPath, agent_resume: bool) -> Self {
        Self {
            executable: None,
            reason: PresentationLaunchFailureReason::DirectoryUnavailable,
            directory: Some(Box::new(directory)),
            cause: None,
            agent_resume,
        }
    }

    /// The saved directory a held restore waits for.
    #[must_use]
    pub fn unavailable_directory(&self) -> Option<&WorkbenchDirectoryPath> {
        match self.reason {
            PresentationLaunchFailureReason::DirectoryUnavailable => self.directory.as_deref(),
            PresentationLaunchFailureReason::TerminalCreateFailed => None,
        }
    }

    /// The directory a failed creation was to start in, with what kept it from starting there.
    #[must_use]
    pub fn directory_cause(
        &self,
    ) -> Option<(&WorkbenchDirectoryPath, PresentationLaunchFailureCause)> {
        match self.reason {
            PresentationLaunchFailureReason::TerminalCreateFailed => {
                Some((self.directory.as_deref()?, self.cause?))
            }
            PresentationLaunchFailureReason::DirectoryUnavailable => None,
        }
    }

    /// Drops `cause` and the directory beside it, as a Client without `launch-failure-cause`
    /// reads the failure.
    pub fn forget_cause(&mut self) {
        if self.cause.take().is_some() {
            self.directory = None;
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PresentationLaunchFailureReason {
    TerminalCreateFailed,
    DirectoryUnavailable,
}

/// What the machine that runs a terminal found at the directory its creation was to start in.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PresentationLaunchFailureCause {
    /// Nothing exists there, or a component of its path is not a directory.
    DirectoryMissing,
    /// Something other than a directory exists there.
    NotADirectory,
    /// The directory exists but cannot be opened.
    DirectoryInaccessible,
}

/// The Server gave up resuming a retained Agent conversation after a restart and typed nothing.
/// It names the provider and why, never the session. Clients show it once, near `at`.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PresentationAgentNotResumed {
    /// When the Server gave up, in Unix milliseconds: at least 1 and at most 2^53 - 1.
    pub at: u64,
    pub provider_id: orchbee_agent_observation_protocol::AgentProviderId,
    pub reason: AgentNotResumedReason,
}

/// Why a resume typed nothing.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentNotResumedReason {
    /// The shell's prompt could not be confirmed before the attempt's deadline: it was busy, not
    /// an interactive shell Orchbee marks, or never at a fresh empty prompt.
    PromptUnconfirmed,
    /// The terminal's Host predates the prompt gate.
    TerminalTooOld,
}

/// The Server found that the Agent start a Tab, split or Workspace creation carried did not happen
/// in the new terminal. It names the provider and why. Clients show it once, near `at`.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PresentationAgentStartFailure {
    /// When the Server found it, in Unix milliseconds: at least 1 and at most 2^53 - 1.
    pub at: u64,
    /// The startable provider the creation named.
    pub provider_id: crate::AgentStartSelector,
    pub reason: AgentStartFailureReason,
}

/// Why an Agent start did not happen.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentStartFailureReason {
    /// The shell came back to its prompt and no process of the provider was seen: its command was
    /// not found or failed before the Agent appeared.
    NotFound,
    /// A process of the provider was seen, then the shell came back to its prompt.
    Exited,
    /// The shell takes no start command: neither managed PowerShell nor a cmd Orchbee marks.
    UnsupportedShell,
    /// The cmd shell's prompt could not be confirmed in time, so nothing was typed.
    PromptUnconfirmed,
    /// The terminal's Host predates the prompt gate, so nothing was typed.
    TerminalTooOld,
}

impl Presentation {
    #[must_use]
    pub fn display_label(&self) -> &str {
        self.custom_label
            .as_ref()
            .map_or(self.label.as_str(), crate::PanelCustomLabel::as_str)
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PanelOrientation {
    Horizontal,
    Vertical,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PanelSlot {
    pub node: PanelNode,
    pub slot_id: WorkbenchPanelSlotId,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "lowercase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum PanelNode {
    Panel {
        child_presentations: Vec<Presentation>,
        panel_id: WorkbenchPanelId,
        primary_presentation: Presentation,
    },
    Split {
        children: Box<[PanelSlot; 2]>,
        orientation: PanelOrientation,
        split_id: WorkbenchSplitId,
        #[serde(default, skip_serializing_if = "crate::WorkbenchSplitRatio::is_half")]
        ratio: crate::WorkbenchSplitRatio,
    },
}

impl PanelNode {
    /// Drops every launch failure's `cause` in this tree, as a Client without
    /// `launch-failure-cause` reads it.
    pub fn forget_launch_failure_causes(&mut self) {
        match self {
            Self::Panel {
                child_presentations,
                primary_presentation,
                ..
            } => {
                for presentation in std::iter::once(primary_presentation).chain(child_presentations)
                {
                    if let Some(failure) = &mut presentation.launch_failure {
                        failure.forget_cause();
                    }
                }
            }
            Self::Split { children, .. } => {
                for child in children.iter_mut() {
                    child.node.forget_launch_failure_causes();
                }
            }
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TabGroupColor {
    Blue,
    Cyan,
    Green,
    Grey,
    Orange,
    Pink,
    Purple,
    Red,
    Yellow,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TabGroup {
    pub color: TabGroupColor,
    pub group_id: WorkbenchTabGroupId,
    pub label: String,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Tab {
    #[serde(default, skip_serializing_if = "is_false")]
    pub automatic_label: bool,
    pub group_id: Option<WorkbenchTabGroupId>,
    pub label: String,
    /// Where its new Panels place their terminals, present only while that differs from its
    /// Workspace's machine.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub machine: Option<crate::WorkbenchPlacement>,
    pub pinned: bool,
    pub root: PanelNode,
    pub tab_id: WorkbenchTabId,
}

impl Tab {
    /// Where its new Panels place their terminals: its own machine, else `workspace`, its
    /// Workspace's.
    #[must_use]
    pub fn placement(&self, workspace: &crate::WorkbenchPlacement) -> crate::WorkbenchPlacement {
        self.machine.clone().unwrap_or_else(|| workspace.clone())
    }

    /// Effective name at a zero-based position in the owning terminal context.
    #[must_use]
    pub fn display_label(&self, position: usize) -> std::borrow::Cow<'_, str> {
        tab_display_label(&self.label, self.automatic_label, position)
    }
}

/// Project canonical naming metadata without mutating a Tab or its order.
/// `position` is a valid zero-based index in its bounded terminal context.
#[must_use]
pub fn tab_display_label(
    label: &str,
    automatic: bool,
    position: usize,
) -> std::borrow::Cow<'_, str> {
    if automatic {
        std::borrow::Cow::Owned((position + 1).to_string())
    } else {
        std::borrow::Cow::Borrowed(label)
    }
}

pub(crate) const fn is_false(value: &bool) -> bool {
    !*value
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TerminalContext {
    pub groups: Vec<TabGroup>,
    pub tabs: Vec<Tab>,
    pub terminal_context_id: WorkbenchTerminalContextId,
}

impl TerminalContext {
    /// Drops every launch failure's `cause` in its Tabs, as a Client without
    /// `launch-failure-cause` reads them.
    pub fn forget_launch_failure_causes(&mut self) {
        for tab in &mut self.tabs {
            tab.root.forget_launch_failure_causes();
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Workspace {
    /// The label follows the first terminal's directory until a rename fixes it. Omission is
    /// fixed, so legacy Workspaces keep their exact names.
    #[serde(default, skip_serializing_if = "is_false")]
    pub automatic_label: bool,
    pub label: String,
    /// Optional organization; changing it never changes the Workspace's resources.
    #[serde(deserialize_with = "deserialize_required_nullable")]
    pub project_id: Option<WorkbenchProjectId>,
    #[serde(deserialize_with = "deserialize_required_nullable")]
    pub primary_directory_id: Option<WorkbenchDirectoryId>,
    pub terminal_context_id: WorkbenchTerminalContextId,
    /// The working directory Server last observed in the first terminal, present only while it
    /// differs from the primary Directory. It is an observation, never Directory identity.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub terminal_directory: Option<WorkbenchDirectoryPath>,
    pub workspace_id: WorkbenchWorkspaceId,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Directory {
    pub directory_id: WorkbenchDirectoryId,
    pub worker_id: WorkerId,
    pub path: WorkbenchDirectoryPath,
    /// The machine whose remote node serves the Directory, through the Worker `worker_id` names;
    /// absent for this computer.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub machine: Option<crate::WorkbenchMachineId>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Project {
    pub label: String,
    pub project_id: WorkbenchProjectId,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Navigation {
    pub directories: Vec<Directory>,
    pub projects: Vec<Project>,
    pub workspaces: Vec<Workspace>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub workspace_order: Vec<WorkbenchWorkspaceId>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub project_order: Vec<WorkbenchProjectId>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Snapshot {
    pub navigation: Navigation,
    pub protocol_version: ProtocolVersion,
    pub revision: WorkbenchRevision,
    #[serde(rename = "sessionId")]
    pub session_id: SessionId,
    pub terminal_contexts: Vec<TerminalContext>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum DeltaChange {
    NavigationReplaced {
        navigation: Navigation,
    },
    TerminalContextUpserted {
        terminal_context: TerminalContext,
    },
    TerminalContextRemoved {
        terminal_context_id: WorkbenchTerminalContextId,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Delta {
    pub base_revision: WorkbenchRevision,
    pub changes: Vec<DeltaChange>,
    pub protocol_version: ProtocolVersion,
    pub revision: WorkbenchRevision,
    #[serde(rename = "sessionId")]
    pub session_id: SessionId,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind")]
pub enum WorkbenchProtocolDocument {
    #[serde(rename = "workbench.snapshot.read")]
    SnapshotRead(SnapshotReadIntent),
    #[serde(rename = "workbench.snapshot")]
    Snapshot(Snapshot),
    #[serde(rename = "workbench.delta")]
    Delta(Delta),
}

/// A committed projection document inside a `published` outcome; read intents are not admitted.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind")]
pub enum WorkbenchPublicationDocument {
    #[serde(rename = "workbench.snapshot")]
    Snapshot(Snapshot),
    #[serde(rename = "workbench.delta")]
    Delta(Delta),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum DeltaRejectionReason {
    BaseRevisionMismatch,
    DuplicateChangeTarget,
    InvalidProjection,
    NonIncreasingRevision,
    #[serde(rename = "session-mismatch")]
    SessionMismatch,
}

fn deserialize_required_nullable<'de, D, Value>(deserializer: D) -> Result<Option<Value>, D::Error>
where
    D: serde::Deserializer<'de>,
    Value: Deserialize<'de>,
{
    Option::<Value>::deserialize(deserializer)
}
