//! Defines canonical Workbench topology, presentation bindings, snapshots, and publication
//! documents with explicit identity relationships. It represents state without owning its live
//! writer, selecting Client-local focus, or performing terminal effects.

use serde::{Deserialize, Deserializer, Serialize};

mod area_layout;
mod browser_profile;
mod panel_content;
mod processes_content;
mod usage_content;
mod web_content;

pub use area_layout::{AreaNode, AreaSlot, FileBarSide, FloatingArea, WorkspaceLayout};
pub use browser_profile::{
    BrowserProfile, BrowserProfileName, BrowserProfileNameError,
    MAXIMUM_BROWSER_PROFILE_NAME_BYTES, MAXIMUM_BROWSER_PROFILES, RESERVED_BROWSER_PROFILE_NAMES,
};
pub use panel_content::{
    FileContent, FileContentEditor, FileContentEditorError, MAXIMUM_FILE_EDITOR_BYTES, Panel,
    PanelContent, TerminalContent,
};
pub use processes_content::{ProcessesContent, ProcessesView};
pub use usage_content::UsageContent;
pub use web_content::{
    MAXIMUM_WEB_CONTENT_TITLE_LENGTH, MAXIMUM_WEB_CONTENT_URL_BYTES, WebContent, WebContentAddress,
    WebContentFileUrl, WebContentFileUrlError, WebContentOpener, WebContentProfile,
    WebContentTitle, WebContentTitleError, WebContentUrl, WebContentUrlError,
};

use crate::directory::WorkbenchDirectoryPath;
use crate::identity::{
    ProtocolVersion, SessionId, TerminalId, TerminalPresentationId, WorkbenchDirectoryId,
    WorkbenchPanelId, WorkbenchPanelSlotId, WorkbenchProjectId, WorkbenchRequestId,
    WorkbenchRevision, WorkbenchSplitId, WorkbenchTabGroupId, WorkbenchTabId,
    WorkbenchTerminalContextId, WorkbenchWorkspaceId, WorkerId,
};

/// Reads a field of a content that may be absent but is never null.
pub(crate) fn present<'de, D, Value>(deserializer: D) -> Result<Option<Value>, D::Error>
where
    D: Deserializer<'de>,
    Value: Deserialize<'de>,
{
    Value::deserialize(deserializer).map(Some)
}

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
    /// The start of an Agent this Presentation holds in place of a terminal until a person starts
    /// it: only on a Panel's unbound primary Presentation, and only for a Client that negotiated
    /// `agent-drafts`. Boxed so a Panel's inline primary Presentation stays small.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent_draft: Option<Box<crate::AgentDraft>>,
    /// The Server's one-shot fact that it gave up resuming a retained Agent conversation in the
    /// current binding's terminal, typing nothing. Never persisted or carried across a rebinding.
    /// Boxed so a Panel's inline primary Presentation stays small.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent_not_resumed: Option<Box<PresentationAgentNotResumed>>,
    /// The Server's one-shot fact that the Agent start its creation carried, or a typed start in
    /// its running terminal, did not happen in the current binding's terminal. Never persisted or
    /// carried across a rebinding. Boxed so a Panel's inline primary Presentation stays small.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent_start_failure: Option<Box<PresentationAgentStartFailure>>,
    pub binding: Option<PresentationBinding>,
    /// The title of the conversation the Agent in the current binding's terminal holds, which the
    /// Server reads from the Agent's own record: the title the Agent gave it, else the first line
    /// of the person's first message that is more than a slash command. Present only while that
    /// Agent runs there and its conversation has one, and only for a Client that negotiated
    /// `agent-conversation-title`.
    /// Never persisted or carried across a rebinding.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub conversation_title: Option<crate::PresentationConversationTitle>,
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
    /// The Agent a draft's start runs in the current binding's terminal, from that start until the
    /// Agent exits or its start fails, while Clients name the Presentation after a new
    /// conversation with it; only for a Client that negotiated `agent-new-conversation`. Never
    /// carried across a rebinding.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub new_conversation: Option<PresentationNewConversation>,
    pub presentation_id: TerminalPresentationId,
}

impl Presentation {
    /// Where its terminal runs: where its draft starts, else its own machine, else `workspace`,
    /// its Workspace's.
    #[must_use]
    pub fn placement(&self, workspace: &crate::WorkbenchPlacement) -> crate::WorkbenchPlacement {
        self.agent_draft
            .as_ref()
            .map(|draft| draft.machine.clone())
            .or_else(|| self.machine.clone())
            .unwrap_or_else(|| workspace.clone())
    }
}

/// The Server's committed fact that a Presentation's terminal never started. A creation failure
/// describes the current binding and names the launched executable only; arguments and environment
/// never enter the projection. When the terminal's directory kept it from starting, the failure
/// also names that directory and its cause. A restore that found the saved directory unavailable
/// holds an unbound Presentation and names that directory instead, and one whose terminal had
/// ended before the restart holds it unbound and names how it ended.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PresentationLaunchFailure {
    /// Null when the Worker resolved its default shell rather than an explicit executable, and
    /// always null for an unavailable directory.
    #[serde(deserialize_with = "deserialize_required_nullable")]
    pub executable: Option<String>,
    pub reason: PresentationLaunchFailureReason,
    /// The saved directory a restore could not reach, present exactly with `DirectoryUnavailable`;
    /// the directory a creation was to start in, present exactly with `cause`; or, with
    /// `EndedBeforeRestart`, the directory a shell reopened in its place starts in when that is not
    /// the home folder. Boxed so a Panel's inline primary Presentation stays small.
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
    /// How the terminal ended, present exactly with `EndedBeforeRestart`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub end: Option<PresentationTerminalEnd>,
}

/// How a terminal ended before a Server restart, as its Host settled it.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", from = "TerminalEndFields")]
pub enum PresentationTerminalEnd {
    /// Its process exited with `code`, which keeps a Windows status unsigned.
    Exited { code: u32 },
    /// A signal ended its process.
    Signaled { signal: u32 },
    /// Its process ended without an exit code the Host could read.
    Unknown,
    /// The terminal stopped after a runtime failure.
    Failed,
}

/// The form a [`PresentationTerminalEnd`] is read in, whose kinds without fields still refuse any
/// field: serde admits extra fields beside the tag of a field-less variant.
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", deny_unknown_fields)]
enum TerminalEndFields {
    Exited { code: u32 },
    Signaled { signal: u32 },
    Unknown {},
    Failed {},
}

impl From<TerminalEndFields> for PresentationTerminalEnd {
    fn from(end: TerminalEndFields) -> Self {
        match end {
            TerminalEndFields::Exited { code } => Self::Exited { code },
            TerminalEndFields::Signaled { signal } => Self::Signaled { signal },
            TerminalEndFields::Unknown {} => Self::Unknown,
            TerminalEndFields::Failed {} => Self::Failed,
        }
    }
}

/// Why a restore held an unbound Presentation instead of starting its terminal.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PresentationHold<'failure> {
    /// The saved directory was unavailable.
    DirectoryUnavailable {
        directory: &'failure WorkbenchDirectoryPath,
    },
    /// Its terminal had ended before the restart; it starts again in `directory`, or in the home
    /// folder where there is none.
    EndedBeforeRestart {
        end: PresentationTerminalEnd,
        directory: Option<&'failure WorkbenchDirectoryPath>,
    },
}

impl PresentationHold<'_> {
    /// The directory starting the held terminal in its saved place uses; none for the home folder.
    #[must_use]
    pub const fn saved_directory(&self) -> Option<&WorkbenchDirectoryPath> {
        match *self {
            Self::DirectoryUnavailable { directory } => Some(directory),
            Self::EndedBeforeRestart { directory, .. } => directory,
        }
    }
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
            end: None,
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
            end: None,
        }
    }

    /// A restore kept a terminal that had ended before the restart as `end` says, unbound, to
    /// start again in `directory`, or in the home folder where there is none.
    #[must_use]
    pub fn ended_before_restart(
        end: PresentationTerminalEnd,
        directory: Option<WorkbenchDirectoryPath>,
    ) -> Self {
        Self {
            executable: None,
            reason: PresentationLaunchFailureReason::EndedBeforeRestart,
            directory: directory.map(Box::new),
            cause: None,
            agent_resume: false,
            end: Some(end),
        }
    }

    /// The saved directory a held restore waits for.
    #[must_use]
    pub fn unavailable_directory(&self) -> Option<&WorkbenchDirectoryPath> {
        match self.reason {
            PresentationLaunchFailureReason::DirectoryUnavailable => self.directory.as_deref(),
            PresentationLaunchFailureReason::TerminalCreateFailed
            | PresentationLaunchFailureReason::EndedBeforeRestart => None,
        }
    }

    /// Why a restore held its unbound Presentation, if it did.
    #[must_use]
    pub fn hold(&self) -> Option<PresentationHold<'_>> {
        match self.reason {
            PresentationLaunchFailureReason::DirectoryUnavailable => {
                Some(PresentationHold::DirectoryUnavailable {
                    directory: self.directory.as_deref()?,
                })
            }
            PresentationLaunchFailureReason::EndedBeforeRestart => {
                Some(PresentationHold::EndedBeforeRestart {
                    end: self.end?,
                    directory: self.directory.as_deref(),
                })
            }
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
            PresentationLaunchFailureReason::DirectoryUnavailable
            | PresentationLaunchFailureReason::EndedBeforeRestart => None,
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
    /// A restore kept a terminal that had ended before the restart ended. Present only for a
    /// Client that negotiated `ended-before-restart`.
    EndedBeforeRestart,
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
/// in the new terminal, or that a `typed-start` Panel Agent action did not happen in the running
/// terminal it named. It names the provider and why. Clients show it once, near `at`.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PresentationAgentStartFailure {
    /// When the Server found it, in Unix milliseconds: at least 1 and at most 2^53 - 1.
    pub at: u64,
    /// The startable provider the creation or the typed start named.
    pub provider_id: crate::AgentStartSelector,
    pub reason: AgentStartFailureReason,
}

/// The Agent a draft's start runs in a Presentation's terminal, whose new conversation names the
/// Presentation until the Agent exits or its start fails.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PresentationNewConversation {
    /// The startable provider of the draft that started it.
    pub provider_id: crate::AgentStartSelector,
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
    /// The shell takes no start command: neither a managed shell nor a cmd Orchbee marks.
    UnsupportedShell,
    /// The shell's prompt could not be confirmed, so nothing was typed: a creation's cmd not in
    /// time, a typed start's shell not at a fresh, empty prompt.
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
#[allow(
    clippy::large_enum_variant,
    reason = "Every Split joins two nodes, so a tree holds fewer Splits than Panels, and layout \
              walks read Panels most: Panels stay inline, and Presentation boxes its optional \
              facts to keep the gap small. Not `expect`, as 32-bit targets stay under the \
              threshold."
)]
pub enum PanelNode {
    Panel(Panel),
    Split {
        children: Box<[PanelSlot; 2]>,
        orientation: PanelOrientation,
        split_id: WorkbenchSplitId,
        #[serde(default, skip_serializing_if = "crate::WorkbenchSplitRatio::is_half")]
        ratio: crate::WorkbenchSplitRatio,
    },
}

impl PanelNode {
    /// A Panel holding one terminal: `primary` with its child terminals.
    #[must_use]
    pub fn terminal_panel(
        panel_id: WorkbenchPanelId,
        primary: Presentation,
        children: Vec<Presentation>,
    ) -> Self {
        Self::Panel(Panel::terminal(panel_id, primary, children))
    }

    /// Visits every Presentation in this tree, each terminal's main terminal before its children.
    pub fn visit_presentations_mut(&mut self, visit: &mut impl FnMut(&mut Presentation)) {
        match self {
            Self::Panel(panel) => {
                for presentation in panel.presentations_mut() {
                    visit(presentation);
                }
            }
            Self::Split { children, .. } => {
                for child in children.iter_mut() {
                    child.node.visit_presentations_mut(visit);
                }
            }
        }
    }

    /// How many nodes this tree holds, Panels and splits alike, as the per-context node bound
    /// counts them.
    #[must_use]
    pub fn node_count(&self) -> usize {
        match self {
            Self::Panel(_) => 1,
            Self::Split { children, .. } => {
                1 + children
                    .iter()
                    .map(|child| child.node.node_count())
                    .sum::<usize>()
            }
        }
    }

    /// Every Panel of this tree, first child before second.
    #[must_use]
    pub fn panels(&self) -> Vec<&Panel> {
        let mut panels = Vec::new();
        self.collect_panels(&mut panels);
        panels
    }

    fn collect_panels<'node>(&'node self, panels: &mut Vec<&'node Panel>) {
        match self {
            Self::Panel(panel) => panels.push(panel),
            Self::Split { children, .. } => {
                for child in children.iter() {
                    child.node.collect_panels(panels);
                }
            }
        }
    }

    /// Every Panel of this tree, first child before second, to change.
    pub fn visit_panels_mut(&mut self, visit: &mut impl FnMut(&mut Panel)) {
        match self {
            Self::Panel(panel) => visit(panel),
            Self::Split { children, .. } => {
                for child in children.iter_mut() {
                    child.node.visit_panels_mut(visit);
                }
            }
        }
    }

    /// The Panel `panel_id` names in this tree.
    #[must_use]
    pub fn panel(&self, panel_id: &WorkbenchPanelId) -> Option<&Panel> {
        match self {
            Self::Panel(panel) => (&panel.panel_id == panel_id).then_some(panel),
            Self::Split { children, .. } => {
                children.iter().find_map(|child| child.node.panel(panel_id))
            }
        }
    }

    /// The Panel `panel_id` names in this tree, to change.
    pub fn panel_mut(&mut self, panel_id: &WorkbenchPanelId) -> Option<&mut Panel> {
        match self {
            Self::Panel(panel) => (&panel.panel_id == panel_id).then_some(panel),
            Self::Split { children, .. } => children
                .iter_mut()
                .find_map(|child| child.node.panel_mut(panel_id)),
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
    /// Visits every Presentation in its Tabs.
    pub fn visit_presentations_mut(&mut self, visit: &mut impl FnMut(&mut Presentation)) {
        for tab in &mut self.tabs {
            tab.root.visit_presentations_mut(visit);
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
    /// Its first Area of Tabs in its layout, left to right and top to bottom, and its only one
    /// without a layout.
    pub terminal_context_id: WorkbenchTerminalContextId,
    /// The working directory Server last observed in the first terminal, present only while it
    /// differs from the primary Directory. It is an observation, never Directory identity.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub terminal_directory: Option<WorkbenchDirectoryPath>,
    /// Its Areas. A Server sends it only to a Client that reads `workbench-areas`, and only while it
    /// differs from what a Workspace without one shows: its one Area of Tabs,
    /// `terminal_context_id`, with the File Bar on its right.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub layout: Option<WorkspaceLayout>,
    pub workspace_id: WorkbenchWorkspaceId,
}

impl Workspace {
    /// Its Areas of Tabs: the split tree's, left to right and top to bottom, then the floating
    /// ones.
    #[must_use]
    pub fn terminal_contexts(&self) -> Vec<&WorkbenchTerminalContextId> {
        self.layout.as_ref().map_or_else(
            || vec![&self.terminal_context_id],
            WorkspaceLayout::terminal_contexts,
        )
    }

    /// Whether `terminal_context_id` names one of its Areas of Tabs, docked or floating.
    #[must_use]
    pub fn holds_terminal_context(&self, terminal_context_id: &WorkbenchTerminalContextId) -> bool {
        self.terminal_context_id == *terminal_context_id
            || self
                .layout
                .as_ref()
                .is_some_and(|layout| layout.holds_terminal_context(terminal_context_id))
    }

    /// Whether `terminal_context_id` names one of its floating Areas.
    #[must_use]
    pub fn floats(&self, terminal_context_id: &WorkbenchTerminalContextId) -> bool {
        self.layout
            .as_ref()
            .is_some_and(|layout| layout.floats(terminal_context_id))
    }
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
    /// The Session's named browser profiles, in identity order. A Server sends them only to a
    /// Client that reads `workbench-web-pages`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub browser_profiles: Vec<BrowserProfile>,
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
