//! This machine's names. Its network host name is what `gethostname` reports: the name zsh, bash
//! and fish write into an OSC 7 URI and show at a prompt. It is not a display name such as the
//! macOS computer name, which may hold spaces and other characters a host name cannot. Its
//! computer name is what a window title shows and what it calls itself to the machines it borrows.

/// This machine's host name, or `None` when it cannot be read, is empty or is not UTF-8.
#[cfg(unix)]
#[must_use]
pub fn local_host_name() -> Option<String> {
    nix::unistd::gethostname()
        .ok()?
        .into_string()
        .ok()
        .filter(|name| !name.is_empty())
}

/// This machine's computer name: the Windows computer name, and on macOS and Linux the host name
/// up to its first dot, as a shell prompt shows it; `None` when it cannot be read.
#[must_use]
pub fn computer_name() -> Option<String> {
    #[cfg(windows)]
    let name = winsafe::GetComputerName().ok();
    #[cfg(unix)]
    let name = local_host_name()?.split('.').next().map(str::to_owned);
    #[cfg(not(any(windows, unix)))]
    let name = None;
    name.filter(|name| !name.is_empty())
}
