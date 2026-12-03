//! Shared Windows plugin catalog. Executing declared commands belongs to the runtime.
mod manifest;
mod root_spelling;
pub(crate) mod session_plugins;
mod source;
mod store;
pub use manifest::{
    PluginActionDefinition, PluginManifest, PluginPaneDefinition, PluginPanePlacement,
    PluginPlatform, PluginPopupSize, plugin_identifier,
};
use serde::{Deserialize, Serialize};
pub use source::{PluginGithubSource, PluginManagedSource, plugin_git_reference};
pub use store::{
    PluginProvisionCommand, PluginProvisionExecutor, PluginProvisionFailure, PluginProvisionOutput,
    PluginProvisionReport, PluginProvisionStage, PluginRegisteredCatalog, PluginRegistry,
    PluginRegistryEntry, PluginRegistryMutation, PluginRegistryResult,
};

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PluginRegistryError {
    Unsupported,
    InvalidManifest,
    InvalidIdentifier,
    InvalidPath,
    InvalidRegistry,
    /// The registry's version is one this build cannot use: saved by a newer version of Orchbee,
    /// or an earlier one no step updates. Plugins read as none, and changes are refused. A
    /// Session's choice of enabled plugins in such a version refuses its changes the same way,
    /// while the Session enables what it would without it.
    UnusableRegistry,
    ManifestUnavailable,
    PluginNotFound,
    LimitExceeded,
    Busy,
    StorageUnavailable,
}
impl std::fmt::Display for PluginRegistryError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{self:?}")
    }
}
impl std::error::Error for PluginRegistryError {}

/// Gives the Session `to`, which `session create --copy` makes, the plugins `from` enables. A
/// build whose Session settings are not live keeps one choice for every Session and copies none.
pub(crate) fn copy_session_plugins(
    root: &crate::DataRoot,
    from: &crate::SessionName,
    to: &crate::SessionName,
) -> std::io::Result<()> {
    if !crate::session_settings_live() {
        return Ok(());
    }
    session_plugins::copy(root, from, to, || store::shared_flags(root))
}

#[cfg(test)]
mod tests;
