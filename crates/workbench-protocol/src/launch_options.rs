//! One launch's cwd and environment overrides. These do not select a program,
//! mutate a catalog profile, or change Workspace directory membership.
use crate::{
    AgentChoices, AgentMessage, AgentStartSelector, LaunchEnvironment, WorkbenchDirectoryPath,
};
use serde::{Deserialize, Serialize};

/// Catalog identity only. The Server, never the caller, resolves executable intent.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    rename_all = "camelCase",
    deny_unknown_fields,
    try_from = "PluginPaneSelectorWire"
)]
pub struct PluginPaneSelector {
    pub plugin_id: String,
    pub entrypoint_id: String,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct PluginPaneSelectorWire {
    plugin_id: String,
    entrypoint_id: String,
}
impl TryFrom<PluginPaneSelectorWire> for PluginPaneSelector {
    type Error = &'static str;
    fn try_from(value: PluginPaneSelectorWire) -> Result<Self, Self::Error> {
        Self::new(value.plugin_id, value.entrypoint_id)
    }
}
impl PluginPaneSelector {
    pub fn new(plugin_id: String, entrypoint_id: String) -> Result<Self, &'static str> {
        if !crate::plugin_identifier(&plugin_id, 120)
            || !crate::plugin_identifier(&entrypoint_id, 120)
            || entrypoint_id.contains('.')
        {
            return Err("invalid plugin Panel selector");
        }
        Ok(Self {
            plugin_id,
            entrypoint_id,
        })
    }
}

/// Validated per-launch overrides; empty options preserve the request's selected defaults.
#[derive(Clone, Default, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LaunchOptions {
    /// Absolute literal launch directory, checked for existence by the execution owner.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cwd: Option<WorkbenchDirectoryPath>,
    /// Bounded literal environment overlay, never emitted through debug formatting.
    #[serde(default, skip_serializing_if = "LaunchEnvironment::is_empty")]
    pub environment: LaunchEnvironment,
    /// Server-owned plugin Panel launch, exclusive with explicit launch/profile.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plugin_panel: Option<PluginPaneSelector>,
    /// Observed source display data; never executable, directory or Worker authority.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plugin_context: Option<Box<crate::PluginInvocationContext>>,
    /// The Agent the new shell runs as its first command, once, leaving the shell behind when
    /// it exits. Exclusive with a plugin Panel; a shell that cannot take a first command starts
    /// without it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent_start: Option<AgentStartSelector>,
    /// What a person chose for that run of the Agent, only beside `agent_start` and only to a
    /// Server that lists `agent-start-choices`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent_choices: Option<AgentChoices>,
    /// The person's first message to that Agent, which the Server holds in memory only; only
    /// beside `agent_start` and only to a Server that lists `agent-start-message`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent_message: Option<AgentMessage>,
    /// Hold a draft of that Agent's start in place of a terminal, which starts nothing until a
    /// person starts it: only on a new Tab or split, and only to a Server that lists
    /// `agent-drafts`.
    #[serde(default, skip_serializing_if = "crate::model::is_false")]
    pub agent_draft: bool,
    /// Close the new Panel after its program exits with code 0, as an interactive Shell's Panel
    /// closes; a default Shell launch closes so already.
    #[serde(default, skip_serializing_if = "crate::model::is_false")]
    pub close_on_exit: bool,
    /// Where the new terminal runs: this computer, or a machine of the Session's catalog through
    /// its remote node. A Workspace launch without one runs on this computer; any other creation
    /// without one takes its parent's machine. A Tab, a split or a new child terminal names one
    /// only where the Server lists `machine-placement`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub machine: Option<crate::WorkbenchPlacement>,
}
impl LaunchOptions {
    /// Whether the start's choices and first message stand beside the Agent start they belong
    /// to, and are ones its provider takes.
    #[must_use]
    pub fn agent_start_consistent(&self) -> bool {
        crate::agent_start_consistent(
            self.agent_start,
            self.agent_choices.as_ref(),
            self.agent_message.as_ref(),
        )
    }

    /// Whether no per-launch override is requested.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.cwd.is_none()
            && self.environment.is_empty()
            && self.plugin_panel.is_none()
            && self.plugin_context.is_none()
            && self.agent_start.is_none()
            && self.agent_choices.is_none()
            && self.agent_message.is_none()
            && !self.agent_draft
            && !self.close_on_exit
            && self.machine.is_none()
    }
}

impl std::fmt::Debug for LaunchOptions {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("LaunchOptions")
            .field("cwd", &self.cwd)
            .field("environment", &self.environment)
            .field("plugin_panel", &self.plugin_panel)
            .field("plugin_context_present", &self.plugin_context.is_some())
            .field("agent_start", &self.agent_start)
            .field("agent_choices", &self.agent_choices)
            .field("agent_message", &self.agent_message)
            .field("agent_draft", &self.agent_draft)
            .field("close_on_exit", &self.close_on_exit)
            .field("machine", &self.machine)
            .finish()
    }
}

impl LaunchOptions {
    /// Whether a draft it asks for stands beside its Agent start and nothing a draft cannot hold:
    /// no first message, environment, plugin Panel or close on exit.
    #[must_use]
    pub fn agent_draft_consistent(&self) -> bool {
        !self.agent_draft
            || (self.agent_start.is_some()
                && self.agent_message.is_none()
                && self.environment.is_empty()
                && self.plugin_panel.is_none()
                && self.plugin_context.is_none()
                && !self.close_on_exit)
    }

    /// The draft these options ask a new Tab or split to hold, starting on `machine` unless they
    /// name one; none when they ask for no draft.
    #[must_use]
    pub fn agent_draft(&self, machine: &crate::WorkbenchPlacement) -> Option<crate::AgentDraft> {
        Some(crate::AgentDraft {
            provider_id: self.agent_start.filter(|_| self.agent_draft)?,
            choices: self.agent_choices.clone(),
            directory: self.cwd.clone(),
            machine: self.machine.clone().unwrap_or_else(|| machine.clone()),
        })
    }
}
