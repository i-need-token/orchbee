//! One creation's launch capture: the Session preferences read once before admission, the System
//! shell of the Worker generation that launches it and, for a configured command's Panel, the
//! program its launch presents. The dispatched launch, the launched program published with its
//! binding, whether that launch runs an interactive Shell and whether a restart starts it again all
//! derive from this value; it performs no I/O.

use orchbee_capability_node_protocol::{DefaultLaunchProgram, LaunchPreferences, LaunchSelection};
use orchbee_local_runtime::TypedLineShell;
use orchbee_workbench_protocol::{
    AgentStartSelector, PresentationLaunchProgram, UserAgentLaunch, UserAgentLaunchSettings,
    WorkbenchMachineId,
};

#[derive(Clone, Debug)]
pub(crate) struct LaunchCapture {
    /// What an explicit selection carries: the confirmed scrollback and colors, never a program.
    explicit: LaunchPreferences,
    /// What a default launch carries, including the default profile's program.
    default: LaunchPreferences,
    /// What a default launch carries on another machine than this computer, where that differs: the
    /// System shell in place of a program of this one's.
    other_machine: Option<LaunchPreferences>,
    agent_launch: UserAgentLaunchSettings,
    system_shell: Option<PresentationLaunchProgram>,
    /// The program an explicit launch presents in place of the adapter it dispatches.
    presented: Option<PresentationLaunchProgram>,
    /// The programs of the Session's launch profiles, each with its arguments.
    profiles: Vec<(String, Vec<String>)>,
}

impl LaunchCapture {
    pub(crate) const fn new(explicit: LaunchPreferences, default: LaunchPreferences) -> Self {
        Self {
            explicit,
            default,
            other_machine: None,
            agent_launch: UserAgentLaunchSettings::new(),
            system_shell: None,
            presented: None,
            profiles: Vec::new(),
        }
    }

    pub(crate) fn with_agent_launch(mut self, settings: UserAgentLaunchSettings) -> Self {
        self.agent_launch = settings;
        self
    }

    /// Adds the programs of the Session's launch profiles, each with its arguments.
    #[must_use]
    pub(crate) fn with_profiles(mut self, profiles: Vec<(String, Vec<String>)>) -> Self {
        self.profiles = profiles;
        self
    }

    /// Adds what a default launch carries on another machine than this computer.
    #[must_use]
    pub(crate) fn with_other_machine(mut self, preferences: LaunchPreferences) -> Self {
        self.other_machine = Some(preferences);
        self
    }

    /// The capture of a terminal that runs on `machine`, none for this computer: there a default
    /// launch carries what [`with_other_machine`](Self::with_other_machine) added.
    #[must_use]
    pub(crate) fn placed_on(mut self, machine: Option<&WorkbenchMachineId>) -> Self {
        if machine.is_some()
            && let Some(preferences) = self.other_machine.take()
        {
            self.default = preferences;
        }
        self
    }

    /// The capture of a terminal that an Agent comes back in: a default program that leaves no
    /// shell at its prompt, as one that connects elsewhere, gives way to the System shell.
    #[must_use]
    pub(crate) fn for_agent(mut self) -> Self {
        if let LaunchPreferences::Available(preferences) = &self.default
            && let Some(DefaultLaunchProgram::Custom(program)) = preferences.program()
            && prompting_shell(program.executable(), program.arguments()).is_none()
            && let Some(system_shell) = self.other_machine.take()
        {
            self.default = system_shell;
        }
        self
    }

    pub(crate) fn agent_launch(&self, selector: AgentStartSelector) -> Option<&UserAgentLaunch> {
        self.agent_launch.get(&selector)
    }

    /// A capture whose every launch the Worker refuses, for requests that never create.
    pub(crate) const fn unavailable() -> Self {
        Self::new(
            LaunchPreferences::Unavailable,
            LaunchPreferences::Unavailable,
        )
    }

    /// The device defaults of an adapter without a Session preference owner.
    #[cfg(test)]
    pub(crate) const fn absent() -> Self {
        Self::new(LaunchPreferences::Absent, LaunchPreferences::Absent)
    }

    /// Adds the System shell file name of the Worker generation the creation targets; only
    /// [`CreateInputs`](super::CreateInputs) supplies it, from that generation's request handle.
    #[must_use]
    pub(super) fn with_system_shell(
        mut self,
        system_shell: Option<PresentationLaunchProgram>,
    ) -> Self {
        self.system_shell = system_shell;
        self
    }

    /// Names the program an explicit launch presents when its argv starts that program through an
    /// adapter that hides it, as a Windows configured command's PowerShell adapter does; only that
    /// configured-command Panel creation supplies it. A default launch never reads it.
    #[must_use]
    pub(crate) fn presenting(mut self, program: Option<PresentationLaunchProgram>) -> Self {
        self.presented = program;
        self
    }

    pub(crate) fn preferences(&self, selection: Option<&LaunchSelection>) -> LaunchPreferences {
        if selection.is_some() {
            self.explicit.clone()
        } else {
            self.default.clone()
        }
    }

    /// The file name of the program a launch with this selection requests: the program an explicit
    /// selection presents or starts, else the default profile's custom executable, else this
    /// generation's System shell. A default launch whose capture is unavailable, which the Worker
    /// refuses, requests no known program.
    pub(super) fn launch_program(
        &self,
        selection: Option<&LaunchSelection>,
    ) -> Option<PresentationLaunchProgram> {
        if let Some(selection) = selection {
            return self
                .presented
                .clone()
                .or_else(|| explicit_program(selection.executable(), selection.arguments()));
        }
        match &self.default {
            LaunchPreferences::Available(preferences) => match preferences.program() {
                Some(DefaultLaunchProgram::Custom(program)) => {
                    PresentationLaunchProgram::from_executable(program.executable())
                }
                Some(DefaultLaunchProgram::SystemShell { .. }) | None => self.system_shell.clone(),
            },
            LaunchPreferences::Absent => self.system_shell.clone(),
            LaunchPreferences::Unavailable => None,
        }
    }

    /// Whether a launch with this selection runs an interactive Shell, judged from the argv it
    /// dispatches: the explicit selection, else the default profile's custom program with its
    /// literal argv. A default launch of the System shell always qualifies.
    pub(super) fn launches_interactive_shell(&self, selection: Option<&LaunchSelection>) -> bool {
        if let Some(selection) = selection {
            return interactive_shell_launch(selection.executable(), selection.arguments());
        }
        match &self.default {
            LaunchPreferences::Available(preferences) => match preferences.program() {
                Some(DefaultLaunchProgram::Custom(program)) => {
                    interactive_shell_launch(program.executable(), program.arguments())
                }
                Some(DefaultLaunchProgram::SystemShell { .. }) | None => true,
            },
            // The Worker refuses an unavailable capture, so its launch never starts.
            LaunchPreferences::Absent | LaunchPreferences::Unavailable => true,
        }
    }

    /// Whether a restart starts the explicit program `launch` names again: a launch profile's, or a
    /// shell given nothing to run. Any other program is a command, which never runs again.
    pub(super) fn restarts(
        &self,
        launch: &orchbee_client_server_protocol::LaunchSelection,
    ) -> bool {
        let (executable, arguments) = (launch.executable(), launch.arguments());
        self.profiles
            .iter()
            .any(|(program, given)| program == executable && given == arguments)
            || shell_without_command(executable, arguments)
    }
}

/// The program an explicit launch starts, by file name. `/usr/bin/env` only sets its leading
/// `NAME=value` operands and starts the next one, so the launch names that program, as a terminal
/// names the process it shows. A POSIX shell that env starts to run one `-c` command line, as a
/// macOS custom command runs, names the program that line starts when its first word is a plain
/// program name; any other line names the shell. Windows never launches `/usr/bin/env`.
fn explicit_program(executable: &str, arguments: &[String]) -> Option<PresentationLaunchProgram> {
    if executable != "/usr/bin/env" {
        return PresentationLaunchProgram::from_executable(executable);
    }
    let mut operands = arguments.iter().map(String::as_str);
    let Some(program) = operands.by_ref().find(|operand| !operand.contains('=')) else {
        return PresentationLaunchProgram::from_executable(executable);
    };
    if program.starts_with('-') {
        return PresentationLaunchProgram::from_executable(executable);
    }
    let shell = program.rsplit('/').next().unwrap_or(program);
    let command = match operands.collect::<Vec<_>>().as_slice() {
        ["-l", "-c", command] | ["-c", command]
            if ["sh", "bash", "zsh", "dash", "ksh", "csh", "tcsh", "fish"].contains(&shell) =>
        {
            command_program(command)
        }
        _ => None,
    };
    command.or_else(|| PresentationLaunchProgram::from_executable(program))
}

/// The program a shell command line starts with: its first word, when that word is a plain file
/// name or path rather than an assignment, a quoted or expanded word, a shell keyword or a builtin
/// that starts no program of its name.
fn command_program(command: &str) -> Option<PresentationLaunchProgram> {
    const NOT_PROGRAMS: [&str; 18] = [
        ".", "builtin", "case", "cd", "command", "eval", "exec", "export", "for", "function", "if",
        "select", "set", "source", "time", "unset", "until", "while",
    ];
    let word = command.split_whitespace().next()?;
    let plain = word.bytes().all(|byte| {
        byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-' | b'+' | b'/' | b'@')
    });
    if !plain || NOT_PROGRAMS.contains(&word) || word.ends_with('/') {
        return None;
    }
    PresentationLaunchProgram::from_executable(word)
}

/// The Host's interactive Shell launch rule (`interactive_shell.zig`) applied to a dispatched argv:
/// PowerShell with only plain interactive flags, `cmd` with only `/D` or `/Q`, and POSIX shells
/// with only interactive or login flags. Commands, scripts and other programs return false. The
/// PowerShell startup that Orchbee prepares later is never part of the argv, so its exact
/// recognition stays with the Host.
fn interactive_shell_launch(executable: &str, arguments: &[String]) -> bool {
    let name = program_name(executable);
    let flags: &[&str] =
        if name.eq_ignore_ascii_case("pwsh") || name.eq_ignore_ascii_case("powershell") {
            &["-NoLogo", "-NoProfile", "-NoExit", "-Login", "-l"]
        } else if name.eq_ignore_ascii_case("cmd") {
            &["/D", "/Q"]
        } else if ["sh", "bash", "zsh", "fish", "dash", "ksh", "csh", "tcsh"].contains(&name) {
            &["-i", "-l", "-il", "-li", "--login", "--noprofile", "--norc"]
        } else {
            return false;
        };
    arguments.iter().all(|argument| any_of(flags, argument))
}

/// The shell whose prompt a program started with `arguments` comes to, by the line it reads there:
/// one given nothing to run, or one that stays after what it was given, as the prompts of Visual
/// Studio and Anaconda do. Nothing for any other program.
pub(crate) fn prompting_shell(executable: &str, arguments: &[String]) -> Option<TypedLineShell> {
    let name = program_name(executable);
    let given = run_by_shell(executable, arguments)?
        .map(|index| (&arguments[..index], arguments[index].as_str()));
    if name.eq_ignore_ascii_case("cmd") {
        given
            .is_none_or(|(_, first)| {
                (first.get(..2)).is_some_and(|switch| switch.eq_ignore_ascii_case("/K"))
            })
            .then_some(TypedLineShell::Cmd)
    } else if any_of(&["pwsh", "powershell"], name) {
        given
            .is_none_or(|(before, _)| {
                (before.iter()).any(|flag| any_of(&["-NoExit", "-noe"], flag))
            })
            .then_some(TypedLineShell::Powershell)
    } else {
        given.is_none().then_some(TypedLineShell::Plain)
    }
}

/// Whether a launch is a shell given nothing to run, however it is set up.
fn shell_without_command(executable: &str, arguments: &[String]) -> bool {
    run_by_shell(executable, arguments) == Some(None)
}

/// Where among its `arguments` a shell is given something to run, if it is; nothing for a program
/// that is no shell. Any argument that is neither an option known to only set the shell up nor the
/// value of one counts as something to run.
fn run_by_shell(executable: &str, arguments: &[String]) -> Option<Option<usize>> {
    let name = program_name(executable);
    let (sets_up, valued): (fn(&str) -> bool, &[&str]) = if name.eq_ignore_ascii_case("cmd") {
        // `/C`, `/K` and `/R` run a command.
        let sets_up = |argument: &str| {
            // One argument can hold several switches, as `/V:ON/C` does.
            any_of(&["/A", "/U", "/Q", "/D", "/S"], argument)
                || argument
                    .get(..3)
                    .is_some_and(|switch| any_of(&["/E:", "/F:", "/V:", "/T:"], switch))
                    && argument.matches('/').count() == 1
        };
        (sets_up, &[])
    } else if any_of(&["pwsh", "powershell"], name) {
        let sets_up = |argument: &str| {
            any_of(
                &[
                    "-NoLogo",
                    "-nol",
                    "-NoProfile",
                    "-nop",
                    "-NoExit",
                    "-noe",
                    "-Interactive",
                    "-Login",
                    "-l",
                    "-Sta",
                    "-Mta",
                ],
                argument,
            )
        };
        (
            sets_up,
            &["-ExecutionPolicy", "-ex", "-ep", "-WorkingDirectory", "-wd"],
        )
    } else if [
        "sh", "bash", "zsh", "fish", "dash", "ksh", "csh", "tcsh", "nu", "elvish", "xonsh",
    ]
    .contains(&name)
    {
        let sets_up = |argument: &str| {
            if argument.starts_with("--") {
                return any_of(
                    &[
                        "--login",
                        "--interactive",
                        "--noprofile",
                        "--norc",
                        "--no-rcs",
                        "--no-config",
                        "--no-config-file",
                        "--posix",
                        "--private",
                    ],
                    argument,
                );
            }
            // `c`, and `C` in fish, runs a command wherever it stands in a cluster.
            argument.starts_with(['-', '+']) && !argument.contains(['c', 'C'])
        };
        (sets_up, &["-o", "+o", "--rcfile", "--init-file"])
    } else {
        return None;
    };
    let mut arguments = arguments.iter().enumerate();
    while let Some((index, argument)) = arguments.next() {
        if any_of(valued, argument) {
            arguments.next();
        } else if !sets_up(argument) {
            return Some(Some(index));
        }
    }
    Some(None)
}

/// The file name `executable` ends in, without `.exe`.
fn program_name(executable: &str) -> &str {
    let filename = executable.rsplit(['/', '\\']).next().unwrap_or(executable);
    match filename.split_at_checked(filename.len().saturating_sub(4)) {
        Some((stem, extension)) if extension.eq_ignore_ascii_case(".exe") => stem,
        _ => filename,
    }
}

fn any_of(choices: &[&str], value: &str) -> bool {
    choices
        .iter()
        .any(|choice| value.eq_ignore_ascii_case(choice))
}

#[cfg(test)]
mod tests;
