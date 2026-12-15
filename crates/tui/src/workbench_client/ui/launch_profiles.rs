//! A saved profile becomes one explicit creation request, without writing device defaults.
use super::{NoticeContext, WorkbenchClientNotice, WorkbenchClientUi};
use crate::client_view::ClientActionDisposition;
use orchbee_workbench_protocol::{LaunchSelection, UserLaunchCommand, UserLaunchProfile};
use std::time::Duration;

#[cfg(test)]
mod tests;

/// Resolves this computer's System shell as the executable and arguments that start it, a login
/// shell when asked; `Err` when it has no usable shell, or no login shell.
pub(crate) type SystemShell = fn(login: bool) -> Result<(String, Vec<String>), ()>;

#[derive(Default)]
pub(super) struct Coordinator {
    local_system_shell: bool,
    /// How this computer's System shell resolves; without it, no profile starts it here.
    system_shell: Option<SystemShell>,
}

impl Coordinator {
    pub(super) fn set_origin(&mut self, origin: &dyn crate::workbench_port::WorkbenchPort) {
        // A managed Session admits only its same-device Worker. Until an origin
        // establishes direct local IPC, this Client cannot resolve that Worker's shell.
        self.local_system_shell = origin.is_local();
    }

    pub(super) fn set_system_shell(&mut self, resolve: SystemShell) {
        self.system_shell = Some(resolve);
    }

    fn resolve(&self, profile: &UserLaunchProfile) -> Result<LaunchSelection, ()> {
        let (executable, arguments) = match &profile.command {
            UserLaunchCommand::CustomExecutable {
                executable,
                arguments,
            } => (executable.clone(), arguments.clone()),
            UserLaunchCommand::SystemShell { login } => match self.system_shell {
                Some(resolve) if self.local_system_shell => resolve(*login)?,
                _ => return Err(()),
            },
        };
        LaunchSelection::new(executable, arguments).map_err(|_| ())
    }
}

/// Whether the main terminal `main` shows runs on another machine than this computer. Its Panel's
/// new child terminals run there too, and a start in that Panel types there.
pub(super) fn main_elsewhere(
    placements: &crate::machine_marks::Placements,
    main: &orchbee_workbench_protocol::TerminalPresentationId,
) -> bool {
    placements
        .terminal(main)
        .is_some_and(|(machine, _)| machine.machine().is_some())
}

/// Where a new terminal opens, which decides what it may start with.
#[derive(Clone, Copy)]
pub(super) enum NewTerminal<'a> {
    /// A new Tab of the current Workspace, on that Workspace's machine.
    Tab,
    /// A split of the focused Panel, or a new terminal content of a Panel, on its Tab's machine.
    Split,
    /// A child terminal of the painted Panel, on its main terminal's machine.
    Child(&'a crate::tui_hit_map::DrawnPresentationTarget),
}

impl WorkbenchClientUi {
    /// Whether a new terminal of `place` runs on another machine than this computer. Only that
    /// machine's System shell starts there, since the saved profiles name programs of this
    /// computer; a launch that names no program starts it.
    pub(super) fn starts_elsewhere(&self, place: NewTerminal<'_>) -> bool {
        let Some(state) = self.state.as_ref() else {
            return false;
        };
        let Some(context) = state.cache().terminal_context_id() else {
            return false;
        };
        let snapshot = state.cache().canonical_snapshot();
        match place {
            NewTerminal::Tab => snapshot
                .navigation
                .context_placement(context)
                .machine()
                .is_some(),
            NewTerminal::Split => state
                .active()
                .and_then(|active| state.cache().tabs().get(active.index()))
                .is_some_and(|tab| {
                    crate::machine_marks::Placements::of(snapshot, context)
                        .tab(tab.tab_id())
                        .is_some_and(|machine| machine.machine().is_some())
                }),
            NewTerminal::Child(drawn) => self
                .resolve_drawn_panel(drawn)
                .and_then(|(_, panel)| panel.main_of(drawn.presentation()))
                .is_some_and(|main| {
                    main_elsewhere(
                        &crate::machine_marks::Placements::of(snapshot, context),
                        main.presentation_id(),
                    )
                }),
        }
    }

    /// Whether the focused Panel's main terminal, which a start in this Panel types into, runs on
    /// another machine than this computer.
    pub(super) fn focused_main_elsewhere(&self) -> bool {
        let Some(state) = self.state.as_ref() else {
            return false;
        };
        let (Some(context), Some(focus), Some(active)) = (
            state.cache().terminal_context_id(),
            state.focus_panel_id(),
            state.active(),
        ) else {
            return false;
        };
        state
            .cache()
            .tabs()
            .get(active.index())
            .and_then(|tab| tab.panel_by_id(focus))
            .and_then(|panel| panel.main_of(state.selected_presentation(panel)?.presentation_id()))
            .is_some_and(|main| {
                main_elsewhere(
                    &crate::machine_marks::Placements::of(
                        state.cache().canonical_snapshot(),
                        context,
                    ),
                    main.presentation_id(),
                )
            })
    }

    /// The saved profiles a new terminal of `place` may start with, in their saved order; on
    /// another machine, that machine's System shell alone, in the default's place.
    pub(super) fn creation_profiles(&self, place: NewTerminal<'_>) -> Vec<UserLaunchProfile> {
        let profiles = &self.preferences.launch_profiles;
        if self.starts_elsewhere(place) {
            return vec![UserLaunchProfile {
                id: profiles.default_profile_id.clone(),
                name: None,
                command: UserLaunchCommand::BUILT_IN,
            }];
        }
        profiles.profiles.clone()
    }

    pub(super) fn saved_launch_profile(
        &self,
        profile: &UserLaunchProfile,
    ) -> Option<LaunchSelection> {
        self.preferences
            .launch_profiles
            .profiles
            .iter()
            .find(|saved| *saved == profile)
            .and_then(|saved| self.launch_profiles.resolve(saved).ok())
    }

    /// Submits one confirmed saved choice through ordinary creation without writing preferences.
    pub(super) fn create_tab_with_profile(
        &mut self,
        profile: &UserLaunchProfile,
    ) -> ClientActionDisposition {
        // Another machine starts its own System shell, the one choice it offers.
        if self.starts_elsewhere(NewTerminal::Tab) {
            return self.create_tab_launch(None, None, None, None);
        }
        self.command_notice
            .set_context(NoticeContext::LaunchProfile(profile.into()));
        // A removed or edited profile cannot be silently replaced by the new default.
        let launch = self.saved_launch_profile(profile);
        let Some(launch) = launch.filter(|_| !self.view().no_current_workspace()) else {
            self.command_notice.set(Some((
                WorkbenchClientNotice::LaunchProfileUnavailable,
                self.clock.now() + Duration::from_secs(5),
            )));
            return ClientActionDisposition::KeepNavigator;
        };
        let description = crate::workbench_state::LaunchDescription {
            profile: profile.into(),
            executable: Some(launch.executable().to_owned()),
        };
        let disposition = self.create_tab_launch(None, Some(launch), Some(description), None);
        // A terminal that starts with the chosen profile says nothing more.
        self.command_notice.set(
            (disposition != ClientActionDisposition::DismissNavigator).then(|| {
                (
                    WorkbenchClientNotice::LaunchProfileUnavailable,
                    self.clock.now() + Duration::from_secs(5),
                )
            }),
        );
        disposition
    }
}
