//! What a launch of a recognized Windows shell gets beside its own arguments: a PowerShell its
//! managed startup and first command, and each of them a way to have `agy`.

use crate::antigravity_limits::Shell;
use orchbee_capability_node_protocol::AgentStartCommand;
use orchbee_local_runtime::{
    windows_agent_start_command, windows_interactive_powershell_initialization,
};

/// Whether the Host runs a launch as managed PowerShell. This mirrors its classification: PowerShell
/// with only plain flags, which the Host completes with the managed startup, or with the exact
/// managed startup already prepared; never cmd or a custom shell.
fn is_managed(executable: &str, arguments: &[String]) -> bool {
    const PLAIN: [&str; 5] = ["-NoLogo", "-NoProfile", "-NoExit", "-Login", "-l"];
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
    is_powershell(executable) && (prepared || plain(arguments))
}

/// The first-command line for a managed launch, whose startup alone reads it; any other program
/// starts without one.
pub(super) fn agent_start(
    executable: &str,
    arguments: &[String],
    start: Option<&AgentStartCommand>,
) -> Option<String> {
    let start = start.filter(|_| is_managed(executable, arguments))?;
    windows_agent_start_command(start.program(), start.arguments())
}

/// How a launch gets its `agy`, where it runs a shell that can have one.
pub(super) fn with_agy(executable: &str, arguments: &[String]) -> Option<Shell> {
    if is_managed(executable, arguments) {
        return Some(Shell::Managed);
    }
    let name = program_name(executable);
    if name.eq_ignore_ascii_case("bash") {
        return Some(Shell::Bash);
    }
    // These run a command and end.
    let ends = |argument: &String| {
        let switch = argument.get(..2);
        switch.is_some_and(|switch| {
            ["/c", "/r"]
                .iter()
                .any(|run| switch.eq_ignore_ascii_case(run))
        })
    };
    (name.eq_ignore_ascii_case("cmd") && !arguments.iter().any(ends)).then_some(Shell::Cmd)
}

fn is_powershell(executable: &str) -> bool {
    let name = program_name(executable);
    name.eq_ignore_ascii_case("pwsh") || name.eq_ignore_ascii_case("powershell")
}

fn program_name(executable: &str) -> &str {
    let name = executable.rsplit(['/', '\\']).next().unwrap_or(executable);
    name.get(name.len().saturating_sub(4)..)
        .filter(|suffix| suffix.eq_ignore_ascii_case(".exe"))
        .map_or(name, |_| &name[..name.len() - 4])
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
