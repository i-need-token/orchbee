//! The settings the Session serves and edits, and the readers that take their values from the
//! configuration owner's last valid settings.
use super::LocalTerminalService;
use crate::terminal_coordinator::LaunchCapture;
use orchbee_capability_node_protocol::{
    DefaultCustomProgram, DefaultLaunchProgram, LaunchPreferences, ProtocolError,
    TerminalLaunchColors, TerminalLaunchPreferences, TerminalLaunchThemes,
};
use orchbee_local_runtime::{Scalar, UserSettings, UserTerminalLaunchIntent};
use orchbee_workbench_protocol::{
    ProtocolVersion, SettingsOutcome as Outcome, SettingsRefusal, SettingsRequest, SettingsResult,
    UserLaunchCommand, UserSettingsValues,
};

impl LocalTerminalService {
    /// Reads one creation's launch intent from the last valid settings before the caller takes
    /// any lock, so a committed change reaches only later creations and the dispatched launch and
    /// its published program share this one read. Before startup installs configuration, or for a
    /// program beyond the selection budget, it captures `Unavailable`.
    pub(super) fn launch_capture(&self) -> LaunchCapture {
        self.configuration
            .with_settings(launch_capture)
            .unwrap_or_else(LaunchCapture::unavailable)
    }

    /// Whether a restart brings this Session's terminals back (`terminal.restore_after_restart`):
    /// Agent sessions resume and other terminals replay their kept output. Read before the caller
    /// takes any lock; before startup installs configuration it reads as off.
    pub(crate) fn restores_terminals(&self) -> bool {
        self.configuration
            .with_preferences(|values| values.restore_terminals)
            .unwrap_or(false)
    }

    /// Whether closing Tabs, a Panel or a child terminal asks before it ends what runs there
    /// (`terminal.confirm_close`). Read before the caller takes any lock.
    pub(super) fn asks_before_closing(&self) -> bool {
        self.configuration
            .with_preferences(|values| values.confirm_close)
            .unwrap_or(true)
    }

    /// Whether this Session downloads updates by itself (`update.automatic`), read before each
    /// scheduled run, which only checks while it is off, so a change applies to the next one. Before
    /// startup installs configuration it reads as off.
    pub(crate) fn automatic_updates_enabled(&self) -> bool {
        self.configuration
            .with_preferences(|values| values.automatic_updates)
            .unwrap_or(false)
    }

    pub(crate) fn execute_settings(&self, request: SettingsRequest) -> SettingsResult {
        let outcome = match self.workbench_session_matches(&request.session_id) {
            None => Outcome::refused(SettingsRefusal::Unavailable),
            Some(false) => Outcome::refused(SettingsRefusal::SessionMismatch),
            Some(true) => self.settings_outcome(&request.operation),
        };
        SettingsResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            outcome,
        }
    }
}

/// The launch facts `settings` give: the default profile's program for a creation that names none,
/// the custom programs of every profile, which a restart starts again, and what every creation
/// takes: the scrollback, colors and themes, and whether its Agents hand over their plans' limits
/// (`agents.plan_limits`). Values whose default profile or
/// colors cannot be captured launch the system shell with built-in defaults. On another machine than
/// this computer a custom default profile, whose program is this computer's, gives way to the
/// built-in System shell profile.
pub(super) fn launch_capture(settings: &UserSettings) -> LaunchCapture {
    let values = &settings.values;
    let plan_limits = !matches!(
        settings.file_values.get("agents.plan_limits"),
        Some(Scalar::Boolean(false))
    );
    let intent = UserTerminalLaunchIntent::capture(values, true).unwrap_or_else(|_| {
        UserTerminalLaunchIntent {
            program: Some(UserLaunchCommand::BUILT_IN),
            scrollback_bytes: UserSettingsValues::default().scrollback_bytes,
            colors: None,
            themes: Default::default(),
        }
    });
    let explicit = UserTerminalLaunchIntent {
        program: None,
        scrollback_bytes: intent.scrollback_bytes,
        colors: intent.colors,
        themes: intent.themes.clone(),
    };
    let other_machine = UserTerminalLaunchIntent {
        program: match &intent.program {
            Some(UserLaunchCommand::CustomExecutable { .. }) => Some(UserLaunchCommand::BUILT_IN),
            program => program.clone(),
        },
        scrollback_bytes: intent.scrollback_bytes,
        colors: intent.colors,
        themes: intent.themes.clone(),
    };
    let capture = |intent| {
        launch_preferences(intent)
            .map(|preferences| preferences.with_plan_limits(plan_limits))
            .map_or(LaunchPreferences::Unavailable, LaunchPreferences::Available)
    };
    let profiles = values
        .launch_profiles
        .profiles
        .iter()
        .filter_map(|profile| match &profile.command {
            UserLaunchCommand::CustomExecutable {
                executable,
                arguments,
            } => Some((executable.clone(), arguments.clone())),
            UserLaunchCommand::SystemShell { .. } => None,
        })
        .collect();
    LaunchCapture::new(capture(explicit), capture(intent))
        .with_profiles(profiles)
        .with_other_machine(capture(other_machine))
        .with_agent_launch(values.agent_launch.clone())
}

fn launch_preferences(
    intent: UserTerminalLaunchIntent,
) -> Result<TerminalLaunchPreferences, ProtocolError> {
    let program = match intent.program {
        None => None,
        Some(UserLaunchCommand::SystemShell { login }) => {
            Some(DefaultLaunchProgram::SystemShell { login })
        }
        Some(UserLaunchCommand::CustomExecutable {
            executable,
            arguments,
        }) => Some(DefaultLaunchProgram::Custom(DefaultCustomProgram::new(
            executable, arguments,
        )?)),
    };
    let colors = intent.colors.map(|colors| {
        let (foreground, background) = colors.rgb();
        TerminalLaunchColors {
            foreground,
            background,
            dark: colors.dark(),
        }
    });
    let themes = TerminalLaunchThemes::new(
        intent.themes.light().to_owned(),
        intent.themes.dark().to_owned(),
    )?;
    TerminalLaunchPreferences::new(intent.scrollback_bytes, colors, themes, program)
}

#[cfg(test)]
mod tests;
