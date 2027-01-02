//! Owns CLI help and human-result formatting over the lower locale value.
//! Grammar, failure details and terminal escaping stay here; machine envelope fields are unchanged.

// module-layer: presentation
// It never reaches back into `cli`.

mod client_control;
mod client_layout;
mod close_facts;
pub(crate) use close_facts::Stops;
mod help;
mod help_arguments;
mod help_options;
pub(crate) use help::{HelpDetails, HelpText};
mod destructive_request;
mod details;
mod diagnostics;
mod doctor;
pub(crate) mod escape;
mod layouts;
mod named_sessions;
mod organization;
mod panel_agent;
mod panel_metadata;
mod panel_relocation;
mod panel_terminal_creation;
mod readable;
mod receipt;
pub(crate) use details::DetailLabel;
mod runtime_status;
mod schema_export;
mod workspace_metadata;
use crate::cli_outcome::Failure;
use crate::localization::Locale;
mod agent;
mod agent_diagnostics;
mod agent_message;
pub(crate) use agent_message::{MessagePeer, MessageSender, PeerMachine, SentMessage};
mod agent_prompt;
mod agent_start;
mod agent_wait;
pub(crate) use agent_start::{AfterStart, StartedAt};
mod command_help;
mod configuration;
mod content;
#[cfg(test)]
pub(crate) use configuration::CONFIGURATION_FILE_PLACEHOLDER;
pub(crate) use configuration::fill_environment_placeholders;
mod failure;
mod labels;
mod launch_profile;
mod panel;
mod project;
mod repository;
mod server;
mod tab;
mod terminal;
mod terminal_attach;
mod terminal_clear;
mod usage;
mod workbench;
mod workspace;
mod workspace_creation;
mod workspace_group_close;
mod workspace_layout;
mod worktree;
pub(crate) use labels::CliLabels;
pub(crate) use worktree::WorktreeSubject;

/// The start of a command that a message suggests: `orchbee`, with the Session `session` that this
/// invocation selected, since the same handle names another place in another Session.
fn orchbee(session: Option<&str>) -> String {
    match session {
        // A name that starts with `-` is read as the option's value only in the joined form.
        Some(name) if name.starts_with('-') => format!("orchbee --session={name}"),
        Some(name) => format!("orchbee --session {name}"),
        None => "orchbee".to_owned(),
    }
}

/// [`orchbee`] with the Session that this invocation selected.
fn orchbee_here() -> String {
    orchbee(crate::local_activation::selected_session_name().as_deref())
}

/// Each failure `resource` token with the word text names it by and the
/// command that lists its valid targets; an unnamed resource is a Project.
const FAILURE_RESOURCES: [(&str, &str, &str); 10] = [
    ("project", "project", "orchbee project list"),
    ("workspace", "workspace", "orchbee workspace list"),
    ("tab", "tab", "orchbee tab list"),
    ("panel", "panel", "orchbee panel list"),
    ("terminal", "terminal", "orchbee terminal list"),
    ("area", "area", "orchbee workspace layout"),
    ("content", "content", "orchbee workspace layout"),
    ("schema", "schema", "orchbee api schema"),
    ("directory", "directory", "orchbee project get <project>"),
    (
        "launch-profile",
        "launch profile",
        "orchbee launch-profile list",
    ),
];

fn failure_resource(failure: &Failure) -> (&'static str, &'static str) {
    let token = failure
        .details
        .as_ref()
        .and_then(|details| details.get("resource"))
        .and_then(|value| value.as_str());
    let (_, word, list) = FAILURE_RESOURCES
        .iter()
        .find(|(known, ..)| Some(*known) == token)
        .unwrap_or(&FAILURE_RESOURCES[0]);
    (word, list)
}

/// The command a not-found refusal of this failure's resource points to.
fn failure_list_command(failure: &Failure) -> &'static str {
    failure_resource(failure).1
}

fn failure_target(failure: &Failure) -> (&'static str, String) {
    let resource = failure_resource(failure).0;
    let target = failure
        .details
        .as_ref()
        .and_then(|details| details.get("target"))
        .and_then(|value| value.as_str())
        .unwrap_or("")
        .to_owned();
    (resource, target)
}

mod agent_manifests;
mod agent_projection;
mod configured_commands;
mod events;
mod machine_change;
pub(crate) use machine_change::Place;
mod browser;
mod lent;
mod machines;
pub(crate) use machines::{MachineQuestion, RememberedLine};
mod notification;
mod operation;
mod pane_graphics;
mod plugins;
mod ports;
pub(crate) use ports::MachineName;
mod runtime_configuration;
mod uninstall;
mod update;
mod window_title;

/// CLI presentation context. It owns grammar/result formatting without extending the lower locale type.
#[derive(Clone, Copy)]
pub(crate) struct CliText {
    locale: Locale,
}

impl CliText {
    /// Bind existing CLI formatters to a locale without reading environment or performing effects.
    pub(crate) const fn new(locale: Locale) -> Self {
        Self { locale }
    }
}

#[cfg(test)]
mod tests;
