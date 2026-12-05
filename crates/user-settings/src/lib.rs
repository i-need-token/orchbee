//! The user settings model: the registry that declares every `config.toml` key and the reference
//! derived from it, the common values the Clients present, the key, notification, sidebar, and
//! terminal color settings with their profiles, the diagnostics of their admission, the shells a
//! new launch profile can start, the user path grammars that path settings and operands follow, the
//! Session name grammar that a Session's folder and a saved machine's Session follow, the name of
//! a remote node, the local date and minute a computer's time zone gives an instant, and the
//! literal POSIX command line that Settings shows an Agent's command in. It also builds for
//! `wasm32-unknown-unknown`, so it performs no I/O and reads no clock or environment; the local
//! runtime reads and edits the files and converts the instants.

pub mod diagnostics;
pub mod installed_shells;
pub mod keys;
pub mod local_clock;
pub mod node_name;
pub mod notification_policy;
pub mod notifications;
pub mod posix_command_line;
pub mod reference;
pub mod registry;
pub mod session_name;
pub mod sidebar_tokens;
pub mod space_sidebar;
pub mod terminal_colors;
pub mod user_path;
pub mod values;

use diagnostics::{DiagnosticsCollector, SettingsDiagnosticDisposition, unknown_field};
use registry::{Scalar, user_config_has_child};
use sidebar_tokens::SidebarTokenStyle;
use user_path::USER_PATH_LIMIT;

/// A setting the reader refuses: the field it names and why.
#[derive(Debug, Eq, PartialEq)]
pub struct SettingsError {
    pub field: &'static str,
    pub reason: &'static str,
}
impl SettingsError {
    pub const fn new(field: &'static str, reason: &'static str) -> Self {
        Self { field, reason }
    }
}

impl std::fmt::Display for SettingsError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "invalid configuration: {} ({})", self.field, self.reason)
    }
}
impl std::error::Error for SettingsError {}
