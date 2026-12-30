//! Process-local cwd synchronization for recognized interactive Windows shells.

use orchbee_capability_node_protocol::AgentStartCommand;
use orchbee_local_runtime::{
    windows_agent_start_command, windows_interactive_powershell_initialization,
    windows_powershell_agent,
};

use crate::antigravity_limits::OPTION;

/// The first-command line for a launch the Host runs as managed PowerShell, whose startup alone
/// reads it; any other program, cmd and custom shells included, starts without one. This mirrors
/// the Host's launch classification: PowerShell with only plain flags, which the Host completes
/// with the managed startup, or with the exact managed startup already prepared.
pub(super) fn agent_start(
    executable: &str,
    arguments: &[String],
    start: Option<&AgentStartCommand>,
) -> Option<String> {
    const PLAIN: [&str; 5] = ["-NoLogo", "-NoProfile", "-NoExit", "-Login", "-l"];
    let start = start?;
    let plain = |flags: &[String]| {
        flags
            .iter()
            .all(|flag| PLAIN.iter().any(|plain| flag.eq_ignore_ascii_case(plain)))
    };
    let prepared = match arguments {
        [flags @ .., switch, script] => {
            flags
                .iter()
                .any(|flag| flag.eq_ignore_ascii_case("-NoExit"))
                && plain(flags)
                && switch.eq_ignore_ascii_case("-Command")
                && *script == windows_interactive_powershell_initialization()
        }
        _ => false,
    };
    (is_powershell(executable) && (prepared || plain(arguments)))
        .then(|| windows_agent_start_command(start.program(), start.arguments()))
        .flatten()
}

/// The line of `start` that names the file `settings` for the run where that stands for the program
/// itself, once the person's profile ran, and is the same as ever where the name is a function, an
/// alias or a script of theirs. Antigravity gives the command in the settings to the first `cmd` on
/// the search path, so they are named only where that is the system's own.
pub(super) fn with_settings(start: &AgentStartCommand, settings: &str) -> Option<String> {
    let program = start.program();
    let line = windows_agent_start_command(program, start.arguments())?;
    // PowerShell takes typographic quotes for its own.
    if settings.contains(['\u{2018}', '\u{2019}', '\u{201a}', '\u{201b}']) {
        return None;
    }
    let called = windows_powershell_agent(program);
    let named = if let Some(arguments) = line.strip_prefix(&called) {
        let settings = settings.replace('\'', "''");
        format!("{called} '{OPTION}' '{settings}'{arguments}")
    } else {
        let own = [OPTION, settings].map(str::to_owned);
        let arguments: Vec<_> = own.iter().chain(start.arguments()).cloned().collect();
        windows_agent_start_command(program, &arguments)?
    };
    Some(format!(
        "if ((Get-Command '{program}' -ErrorAction Stop | Select-Object -First 1 | \
         Where-Object Source -Like '*.exe') -and \
         (Get-Command 'cmd' -CommandType Application -ErrorAction Ignore | Select-Object -First 1 | \
         Where-Object Source -EQ \"$env:SystemRoot\\System32\\cmd.exe\")) \
         {{ {named} }} else {{ {line} }}"
    ))
}

fn is_powershell(executable: &str) -> bool {
    let name = executable.rsplit(['/', '\\']).next().unwrap_or(executable);
    let name = name
        .get(name.len().saturating_sub(4)..)
        .filter(|suffix| suffix.eq_ignore_ascii_case(".exe"))
        .map_or(name, |_| &name[..name.len() - 4]);
    name.eq_ignore_ascii_case("pwsh") || name.eq_ignore_ascii_case("powershell")
}

pub(super) fn interactive_arguments(executable: &str, mut arguments: Vec<String>) -> Vec<String> {
    let name = executable.rsplit(['/', '\\']).next().unwrap_or(executable);
    if !["powershell", "powershell.exe", "pwsh", "pwsh.exe"]
        .iter()
        .any(|candidate| name.eq_ignore_ascii_case(candidate))
        || arguments.len() > 3
        || arguments.iter().any(|arg| {
            !["-NoLogo", "-NoProfile", "-NoExit"]
                .iter()
                .any(|flag| arg.eq_ignore_ascii_case(flag))
        })
    {
        return arguments;
    }
    if !arguments
        .iter()
        .any(|arg| arg.eq_ignore_ascii_case("-NoExit"))
    {
        arguments.push("-NoExit".to_owned());
    }
    arguments.extend([
        "-Command".to_owned(),
        windows_interactive_powershell_initialization(),
    ]);
    arguments
}

#[cfg(test)]
mod tests;
