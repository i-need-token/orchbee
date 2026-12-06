//! Adapts the existing default-shell capability without introducing another launch policy.
use orchbee_local_runtime::{DefaultInteractiveLaunch, DefaultInteractiveLaunchError};

fn resolve() -> Result<DefaultInteractiveLaunch, DefaultInteractiveLaunchError> {
    orchbee_local_runtime::resolve_default_interactive_launch()
}

/// The System shell a launch profile starts on this computer. A login shell takes `-l`, as the
/// Worker starts the default profile's login shell. `Err` when this computer has no usable shell,
/// or no login shell.
pub(super) fn launch(login: bool) -> Result<(String, Vec<String>), ()> {
    if login && !crate::host_capabilities::login_shell_available() {
        return Err(());
    }
    let mut launch = resolve().map_err(|_| ())?;
    if login {
        launch.arguments.push("-l".into());
    }
    Ok((launch.executable, launch.arguments))
}
