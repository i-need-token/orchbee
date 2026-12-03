//! The Session this Server process serves, which its managed start names once from the Session's
//! runtime folder. What each Session chooses for itself, such as which plugins it enables, is read
//! as that Session chose it; a process that serves no Session, such as a test, reads the choice
//! every Session shares.

use orchbee_local_runtime::{PluginRegistry, PluginRegistryError, SessionName};
use std::sync::OnceLock;

static SERVED: OnceLock<SessionName> = OnceLock::new();

/// Names the Session this process serves; a later name leaves the first in place.
pub fn serve_session(name: SessionName) {
    let _ = SERVED.set(name);
}

/// The plugin store of this process's data root as the Session it serves sees it.
pub fn plugin_registry() -> Result<PluginRegistry, PluginRegistryError> {
    PluginRegistry::from_environment(|name| std::env::var_os(name), SERVED.get().cloned())
}
