//! Terminal Host conventions: which shells a Host starts as a terminal's interactive root, by the
//! system the sampled process runs on, and how a POSIX Host writes a command line.
use orchbee_agent_observation_protocol::{InteractiveShells, ShellRoot, classify_shell_root};
use orchbee_terminal_protocol::{TerminalHostSystem, TerminalProcess};
#[cfg(not(windows))]
use std::borrow::Cow;

/// The command line a POSIX Host writes for `argv`: each argument quoted as Python's `shlex.quote`
/// quotes it, joined by one space, so [`TerminalProcess::arguments`] splits it back. An empty
/// vector has none.
#[cfg(not(windows))]
pub(super) fn line(argv: &[String]) -> Option<String> {
    (!argv.is_empty()).then(|| argv.iter().map(|a| quoted(a)).collect::<Vec<_>>().join(" "))
}

#[cfg(not(windows))]
fn quoted(argument: &str) -> Cow<'_, str> {
    let bare = |c: char| c.is_ascii_alphanumeric() || "_@%+=:,./-".contains(c);
    if !argument.is_empty() && argument.chars().all(bare) {
        Cow::Borrowed(argument)
    } else {
        Cow::Owned(format!("'{}'", argument.replace('\'', "'\"'\"'")))
    }
}

/// How a sampled terminal root reads among the interactive shells its Host starts, where a Windows
/// one includes the fixed PowerShell initialization of this Worker or an earlier one.
pub(crate) fn root_shell(root: &TerminalProcess) -> ShellRoot {
    let (image, argv) = (root.image.as_deref(), root.arguments());
    let classify = |shells| classify_shell_root(image, argv.as_deref(), shells);
    match root.host_system() {
        None => ShellRoot::Unreadable,
        Some(TerminalHostSystem::Posix) => classify(InteractiveShells::Posix),
        Some(TerminalHostSystem::Windows) => classify(InteractiveShells::Windows {
            initializations: &orchbee_local_runtime::windows_interactive_powershell_initializations(
            ),
        }),
    }
}
