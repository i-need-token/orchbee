//! This build's admission of each optional host effect: the adapters this platform has and, for
//! the session-dependent ones, what this session supports.

use super::{Capabilities, Capability, Unsupported, login_shell_available};

/// Whether this build and session admit `capability`.
pub fn available(capability: Capability) -> bool {
    // The terminal, local transport, shared Workbench operations and client-local interaction
    // are separate capabilities. The macOS and Linux adapters of the session-dependent effects
    // admit what this session's frozen facts support.
    match capability {
        Capability::Clipboard
        | Capability::Browser
        | Capability::SystemNotification
        | Capability::WindowTitle => session_admits(capability),
        // Every platform's shells get the managed prompt and run prefix; every platform keeps
        // the position record and `config.toml` under its data root, resolves a typed folder in
        // its own grammar from its launch folder, and its Server serves Worktree operations and
        // Panel graphics. Graphics admits only the outer terminal's probe; its replies, never
        // the terminal's name, select the renderer. The machine hub, its carriers and the far
        // end run over the system `ssh`.
        Capability::AgentLaunch
        | Capability::PositionStorage
        | Capability::ConfigurationFile
        | Capability::DirectoryInput
        | Capability::Worktrees
        | Capability::Graphics
        | Capability::SavedMachines => true,
    }
}

/// Refuses `capability` before any effect when this build or session does not admit it.
pub fn require(capability: Capability) -> Result<(), Unsupported> {
    available(capability)
        .then_some(())
        .ok_or(Unsupported(capability))
}

/// Admits exactly the effects whose host adapters exist on this build and, for the
/// session-dependent ones, can reach this session.
pub fn for_host() -> Capabilities {
    let mut capabilities = Capabilities::none();
    for capability in Capability::ALL {
        if available(capability) {
            capabilities = capabilities.admitting(capability);
        }
    }
    capabilities
        .with_login_shell(login_shell_available())
        .with_half_cells(half_cells())
}

/// Whether the outer terminal is a text console, whose own font has half blocks and no eighths. That
/// of Windows names itself nowhere, so there it is every terminal that does not say what it is.
fn half_cells() -> bool {
    let named = ["WT_SESSION", "TERM_PROGRAM", "TERM", "COLORTERM"];
    std::env::var_os("TERM").is_some_and(|term| term == "linux")
        || cfg!(windows) && !named.iter().any(|name| std::env::var_os(name).is_some())
}

#[cfg(windows)]
const fn session_admits(_capability: Capability) -> bool {
    true
}
#[cfg(not(windows))]
fn session_admits(capability: Capability) -> bool {
    super::unix::admits(capability)
}

/// Whether this Client runs in a remote login, so the clipboard a paste comes from is another
/// computer's.
pub fn remote_login() -> bool {
    super::remote_login(|name| std::env::var_os(name))
}

/// Whether this session shows on a desktop of this computer's own, where the desktop app could
/// open; a remote login and a Linux text console have none.
pub fn desktop_session() -> bool {
    #[cfg(windows)]
    {
        !remote_login()
    }
    #[cfg(not(windows))]
    {
        super::unix::facts().desktop
    }
}

/// Whether the outer terminal is one known to print a capability query it cannot parse. Such a
/// host receives no graphics probe and no DECRQM query; each capability keeps the value an
/// unanswered probe settles to.
pub fn host_prints_unparsed_queries() -> bool {
    #[cfg(windows)]
    {
        false
    }
    #[cfg(not(windows))]
    {
        super::unix::facts().query_echo
    }
}
