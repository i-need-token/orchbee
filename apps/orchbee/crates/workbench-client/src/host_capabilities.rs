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
