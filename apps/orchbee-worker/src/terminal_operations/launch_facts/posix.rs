//! The first-command line for a POSIX launch the Host gives the managed zsh, bash or fish startup.

use orchbee_capability_node_protocol::AgentStartCommand;
use orchbee_local_runtime::posix_command_line;

use crate::antigravity_limits::OPTION;

#[cfg(test)]
mod tests;

/// The first-command line for a launch the Host runs as managed zsh, bash or fish, whose startup
/// alone reads it; any other program starts without one. This mirrors the Host's launch rule
/// (`posix_shell_integration.zig`): `zsh`, `bash` or `fish` with only `-i`, `-l`, `-il`, `-li` or
/// `--login`. A Host that finds no managed startup to give removes the variable itself.
pub(super) fn agent_start(
    executable: &str,
    arguments: &[String],
    start: Option<&AgentStartCommand>,
) -> Option<String> {
    let start = start?;
    let name = executable.rsplit('/').next().unwrap_or(executable);
    let managed = matches!(name, "zsh" | "bash" | "fish")
        && arguments
            .iter()
            .all(|argument| matches!(argument.as_str(), "-i" | "-l" | "-il" | "-li" | "--login"));
    // The line runs as typed, so the person's own alias or function of the program's name runs,
    // as it would for a line they typed; a typed start in an existing shell reads the same way.
    managed
        .then(|| posix_command_line(start.program(), start.arguments()))
        .flatten()
}

/// The line of `start` that names the file `settings` for the run where that stands for the program
/// itself, once the person's startup files ran, and is the same as ever where the name is a function,
/// an alias or a script of theirs. The shell is `executable`.
pub(super) fn with_settings(
    executable: &str,
    start: &AgentStartCommand,
    settings: &str,
) -> Option<String> {
    let program = start.program();
    let line = posix_command_line(program, start.arguments())?;
    let own = [OPTION, settings].map(str::to_owned);
    let arguments: Vec<_> = own.iter().chain(start.arguments()).cloned().collect();
    let named = posix_command_line(program, &arguments)?;
    Some(if executable.rsplit('/').next() == Some("fish") {
        format!(
            "if string match -q file (type -t {program} 2>/dev/null); \
             and not string match -q '#!' (command head -c 2 (command -s {program})); \
             {named}; else; {line}; end"
        )
    } else {
        // Of a function `command -v` says the name, and of an alias what it stands for.
        format!(
            "if case $(command -v {program}) in /*) \
             [ \"$(command head -c 2 \"$(command -v {program})\")\" != '#!' ];; *) false;; esac; \
             then {named}; else {line}; fi"
        )
    })
}
