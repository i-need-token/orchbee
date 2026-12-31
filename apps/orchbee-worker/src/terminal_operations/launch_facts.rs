//! Resolves literal per-launch cwd, environment, program, and terminal profile facts for
//! the Host adapter on the current platform. It does not issue authorization, start a Host, or
//! submit a terminal creation request.

use std::{error::Error, io, time::Duration};

#[cfg(all(test, windows))]
mod tests;

#[cfg(unix)]
mod posix;
#[cfg(windows)]
mod powershell;
#[cfg(unix)]
use self::posix as shells;
#[cfg(windows)]
use self::powershell as shells;

#[cfg(unix)]
use nix::unistd::{Uid, User};
use orchbee_capability_node_protocol::{
    AbsoluteCwd, AuthorizedTerminalLaunch, DefaultLaunchProgram, TerminalLaunchPreferences,
};
#[cfg(windows)]
use orchbee_capability_node_protocol::{LaunchPreferences, TerminalLaunchMode};
use orchbee_local_runtime::DefaultInteractiveLaunchError;
use orchbee_terminal_protocol::{
    CreationId, CursorShape, DeviceAttributes, LaunchEnvironmentEntry, TerminalProfile,
    TerminalTheme,
};

#[cfg(windows)]
use crate::antigravity_limits::Shell;
use crate::{
    bounded_helper::HelperPool,
    default_interactive_launch::{SystemShell, default_launch_environment},
    terminal_host_launch_adapter::ResolvedTerminalLaunchFacts,
    worker_identity::fresh_identity,
};

pub(super) fn resolve(
    launch: &AuthorizedTerminalLaunch,
    preferences: Option<&TerminalLaunchPreferences>,
    system_shell: &SystemShell,
    host_colors: orchbee_local_runtime::UserTerminalColors,
) -> Result<ResolvedTerminalLaunchFacts, Box<dyn Error>> {
    let selection = launch.launch();
    let plugin_environment = launch.plugin_environment();
    if plugin_environment.is_some() && (!cfg!(windows) || selection.is_none()) {
        return Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "plugin terminal environment requires an explicit Windows launch",
        )
        .into());
    }
    let (executable, arguments) = program(launch, preferences, system_shell)?;
    #[cfg(windows)]
    let arguments = shells::interactive_arguments(&executable, arguments);
    let agent_start = shells::agent_start(&executable, &arguments, launch.agent_start());
    let mut environment = launch_environment(launch.environment(), plugin_environment, agent_start);
    // A program started without a shell gets the `PATH` a new terminal's shell would have, unless
    // the creation names its own.
    #[cfg(target_os = "macos")]
    if selection.is_some()
        && !environment.iter().any(|entry| entry.name == "PATH")
        && let Some(path) = system_shell.launch_path()
    {
        environment.push(LaunchEnvironmentEntry {
            name: "PATH".into(),
            value: Some(path.to_owned()),
        });
    }
    // `orchbee` in a development Session's terminal is that build's own, unless the creation names
    // a `PATH`.
    #[cfg(windows)]
    if !environment
        .iter()
        .any(|entry| entry.name.eq_ignore_ascii_case("PATH"))
        && let Some(path) = orchbee_local_runtime::development_terminal_path()
    {
        environment.push(LaunchEnvironmentEntry {
            name: "PATH".into(),
            value: Some(path),
        });
    }
    let limits = preferences.is_some_and(TerminalLaunchPreferences::plan_limits);
    crate::claude_code_limits::settle(&mut environment, limits);
    let shell = shells::with_agy(&executable, &arguments).filter(|_| limits);
    crate::antigravity_limits::settle(&mut environment, shell);
    // An explicit authorized path requires no home-directory lookup or translation.
    let themes = launch_themes(preferences);
    let cwd = match launch.cwd() {
        Some(cwd) => cwd.clone(),
        None => {
            let home_path = bounded_home()?;
            let home = home_path.to_str().ok_or_else(|| {
                io::Error::new(io::ErrorKind::InvalidData, "Worker home is not UTF-8")
            })?;
            AbsoluteCwd::new(home)?
        }
    };
    Ok(ResolvedTerminalLaunchFacts::new(
        CreationId::from_bytes(fresh_identity()?)?,
        executable,
        arguments,
        environment,
        cwd,
        terminal_profile(
            preferences
                .and_then(TerminalLaunchPreferences::colors)
                .map_or(host_colors, |colors| {
                    orchbee_local_runtime::UserTerminalColors::with_scheme(
                        colors.foreground,
                        colors.background,
                        colors.dark,
                    )
                }),
            &themes,
        ),
        preferences.map(
            |preferences| orchbee_terminal_protocol::TerminalConfiguration {
                scrollback_bytes: preferences.scrollback_bytes(),
            },
        ),
    ))
}

/// The program a launch runs and its arguments, before the startup of a managed shell is added.
fn program(
    launch: &AuthorizedTerminalLaunch,
    preferences: Option<&TerminalLaunchPreferences>,
    system_shell: &SystemShell,
) -> Result<(String, Vec<String>), DefaultInteractiveLaunchError> {
    // An authorized selection keeps its executable: no PATH search, no shell
    // resolution, and no silent fallback to the default launch. The default
    // environment entries are protocol-fixed, so an explicit selection does
    // not depend on a usable shell existing on this Worker.
    if let Some(selection) = launch.launch() {
        return Ok((
            selection.executable().to_owned(),
            selection.arguments().to_vec(),
        ));
    }
    // The Session supplies only the selected profile; this Worker generation's single System
    // shell resolution supplies the shell.
    let login = match preferences.and_then(TerminalLaunchPreferences::program) {
        Some(DefaultLaunchProgram::Custom(program)) => {
            return Ok((
                program.executable().to_owned(),
                program.arguments().to_vec(),
            ));
        }
        Some(&DefaultLaunchProgram::SystemShell { login }) => login,
        None => false,
    };
    let mut launch = system_shell.launch()?;
    if login {
        launch.arguments.push("-l".into());
    }
    Ok((launch.executable, launch.arguments))
}

/// Whether a cmd whose console gets `agy` starts with the launch itself.
#[cfg(windows)]
pub(super) fn starts_cmd_with_agy(
    launch: &AuthorizedTerminalLaunch,
    system_shell: &SystemShell,
) -> bool {
    matches!(launch.mode(), TerminalLaunchMode::Immediate(_))
        && runs_cmd_with_agy(launch, system_shell)
}

/// Whether `launch` runs a cmd whose console gets `agy` once it started.
#[cfg(windows)]
pub(super) fn runs_cmd_with_agy(
    launch: &AuthorizedTerminalLaunch,
    system_shell: &SystemShell,
) -> bool {
    let LaunchPreferences::Available(preferences) = launch.preferences() else {
        return false;
    };
    preferences.plan_limits()
        && program(launch, Some(preferences), system_shell).is_ok_and(|(executable, arguments)| {
            shells::with_agy(&executable, &arguments) == Some(Shell::Cmd)
        })
}

/// The slots a launch takes cursor and ANSI colors from: the Session's capture, or the Orchbee pair
/// for an adapter without a preference owner.
pub(super) fn launch_themes(
    preferences: Option<&TerminalLaunchPreferences>,
) -> orchbee_local_runtime::UserColorThemes {
    preferences.map_or_else(
        orchbee_local_runtime::UserColorThemes::default,
        |preferences| {
            let themes = preferences.themes();
            orchbee_local_runtime::UserColorThemes::new(
                themes.light().to_owned(),
                themes.dark().to_owned(),
            )
        },
    )
}

/// `agent_start` is the first-command line for a shell that runs the managed startup. Every launch
/// sets or removes the variable, so a value inherited from the Worker's environment never starts
/// anything.
fn launch_environment(
    environment: &orchbee_capability_node_protocol::LaunchEnvironment,
    plugin: Option<&orchbee_capability_node_protocol::PluginTerminalEnvironment>,
    agent_start: Option<String>,
) -> Vec<LaunchEnvironmentEntry> {
    let mut entries: Vec<_> = default_launch_environment()
        .into_iter()
        .map(|entry| LaunchEnvironmentEntry {
            name: entry.name,
            value: Some(entry.value),
        })
        .chain(
            environment
                .entries()
                .iter()
                .map(|(name, value)| LaunchEnvironmentEntry {
                    name: name.clone(),
                    value: Some(value.clone()),
                }),
        )
        .collect();
    if cfg!(windows) {
        for name in orchbee_capability_node_protocol::PLUGIN_TERMINAL_ENVIRONMENT_NAMES {
            let value = plugin
                .and_then(|plugin| plugin.entries().iter().find(|(key, _)| key == name))
                .map(|(_, value)| value.clone());
            entries.push(LaunchEnvironmentEntry {
                name: name.into(),
                value,
            });
        }
        // Action, link and hook invocations can be ancestors of a newly started Session too.
        for name in [
            "ORCHBEE_PLUGIN_ACTION_ID",
            "ORCHBEE_PLUGIN_CLICKED_URL",
            "ORCHBEE_PLUGIN_LINK_HANDLER_ID",
            "ORCHBEE_PLUGIN_EVENT",
            "ORCHBEE_PLUGIN_EVENT_JSON",
        ] {
            entries.push(LaunchEnvironmentEntry {
                name: name.into(),
                value: None,
            });
        }
    }
    // The terminal starts with the Worker's environment under these entries.
    #[cfg(unix)]
    let locale = orchbee_local_runtime::character_locale_entry(|name| {
        match entries.iter().rev().find(|entry| entry.name == name) {
            Some(entry) => entry.value.clone(),
            None => std::env::var_os(name).map(|value| value.to_string_lossy().into_owned()),
        }
    });
    #[cfg(unix)]
    entries.extend(locale.map(|entry| LaunchEnvironmentEntry {
        name: entry.name,
        value: Some(entry.value),
    }));
    entries.push(LaunchEnvironmentEntry {
        name: orchbee_local_runtime::AGENT_START_VARIABLE.into(),
        value: agent_start,
    });
    // A Windows Server started by an announced TUI inherits the launcher's relaunch variable, which
    // no terminal receives in either spelling. A Server a command of Codex started inherits that
    // command's conversation, which would make every command typed in a terminal one of Codex.
    let relaunch = orchbee_local_runtime::RELAUNCH_PROTOCOL_VARIABLE;
    let conversation = orchbee_local_runtime::CODEX_CONVERSATION_VARIABLE;
    entries.extend(
        [relaunch.current, relaunch.earlier, conversation].map(|name| LaunchEnvironmentEntry {
            name: name.into(),
            value: None,
        }),
    );
    entries
}

/// The profile a recovered terminal starts with: the system's display mode and the default color
/// themes, since a recovery runs with no Client preference at hand.
pub(super) fn recovery_profile() -> TerminalProfile {
    terminal_profile(
        super::system_terminal_colors(),
        &orchbee_local_runtime::UserColorThemes::default(),
    )
}

// The effective default colors choose the scheme, cursor, and palette through the terminal theme;
// the cursor style, device attributes, and query responses are the same for every launch.
fn terminal_profile(
    colors: orchbee_local_runtime::UserTerminalColors,
    themes: &orchbee_local_runtime::UserColorThemes,
) -> TerminalProfile {
    let TerminalTheme {
        color_scheme,
        default_background_rgb,
        default_cursor_rgb,
        default_foreground_rgb,
        palette,
    } = crate::terminal_theme::effective(colors, themes);
    TerminalProfile {
        color_scheme,
        default_background_rgb,
        default_cursor_blinking: false,
        default_cursor_rgb,
        default_cursor_shape: CursorShape::Block,
        default_foreground_rgb,
        device_attributes: DeviceAttributes {
            primary_conformance_level: 62,
            primary_features: vec![22],
            secondary_device_type: 1,
            secondary_firmware_version: 0,
            secondary_rom_cartridge: 0,
            tertiary_unit_id: 0,
        },
        enquiry_response: String::new(),
        palette,
        version_response: "Orchbee".to_owned(),
    }
}

/// A home folder lookup that has not answered by then fails its Launch before handoff.
const HOME_LOOKUP_DEADLINE: Duration = Duration::from_secs(2);
/// Lookups still running, stalled ones included; at four, a Launch that needs one fails without
/// starting another.
static HOME_LOOKUPS: HelperPool = HelperPool::new(4);

/// The account's home folder, looked up on a helper thread under [`HOME_LOOKUP_DEADLINE`]: an
/// account service that does not answer, or a profile folder on an unreachable share, must not hold
/// the serving thread.
fn bounded_home() -> io::Result<std::path::PathBuf> {
    HOME_LOOKUPS
        .run("home-lookup", HOME_LOOKUP_DEADLINE, default_home)
        .unwrap_or_else(|| {
            Err(io::Error::new(
                io::ErrorKind::TimedOut,
                "Worker home folder lookup did not answer in time",
            ))
        })
}

#[cfg(unix)]
fn default_home() -> io::Result<std::path::PathBuf> {
    Ok(User::from_uid(Uid::effective())?
        .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "Worker account is unavailable"))?
        .dir)
}
#[cfg(windows)]
fn default_home() -> io::Result<std::path::PathBuf> {
    let home = std::env::var_os("USERPROFILE")
        .map(std::path::PathBuf::from)
        .ok_or(io::ErrorKind::NotFound)?;
    if !home.is_absolute() || !home.is_dir() {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    Ok(home)
}
