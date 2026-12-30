//! The launches the Host gives the managed zsh, bash or fish startup, and their first command.

use orchbee_capability_node_protocol::AgentStartCommand;
use orchbee_local_runtime::posix_command_line;

/// Whether the Host runs a launch as managed zsh, bash or fish. This mirrors its rule
/// (`posix_shell_integration.zig`): `zsh`, `bash` or `fish` with only `-i`, `-l`, `-il`, `-li` or
/// `--login`.
pub(super) fn is_managed(executable: &str, arguments: &[String]) -> bool {
    let name = executable.rsplit('/').next().unwrap_or(executable);
    matches!(name, "zsh" | "bash" | "fish")
        && arguments
            .iter()
            .all(|argument| matches!(argument.as_str(), "-i" | "-l" | "-il" | "-li" | "--login"))
}

/// The first-command line for a managed launch, whose startup alone reads it; any other program
/// starts without one. A Host that finds no managed startup to give removes the variable itself.
pub(super) fn agent_start(
    executable: &str,
    arguments: &[String],
    start: Option<&AgentStartCommand>,
) -> Option<String> {
    let start = start.filter(|_| is_managed(executable, arguments))?;
    // The line runs as typed, so the person's own alias or function of the program's name runs,
    // as it would for a line they typed; a typed start in an existing shell reads the same way.
    posix_command_line(start.program(), start.arguments())
}
