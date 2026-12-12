//! The native admission of the host's capabilities over [`orchbee_tui::host_capabilities`]: which
//! of them this host admits, and the Unix host facts behind them. It re-exports the capability
//! values its children and the rest of the Client name.

// module-layer: values

pub(crate) mod admission;
#[cfg(not(windows))]
pub(crate) mod unix;

use orchbee_tui::host_capabilities::Capabilities;
pub use orchbee_tui::host_capabilities::Unsupported;
pub(crate) use orchbee_tui::host_capabilities::{
    Capability, RecoveryCheckpoint, login_shell_available, startup_recovery_checkpoint,
};
use std::ffi::OsString;

/// A remote login: the outer terminal, its desktop, its appearance and the clipboard a paste comes
/// from belong to another machine. OpenSSH names the connection alike on every platform.
pub(crate) fn remote_login(env: impl Fn(&str) -> Option<OsString>) -> bool {
    ["SSH_CONNECTION", "SSH_CLIENT", "SSH_TTY"]
        .into_iter()
        .any(|name| env(name).is_some_and(|value| !value.is_empty()))
}
