//! The command in the words of `sh`, which Antigravity gives it to on macOS and Linux.

use orchbee_local_runtime::posix_shell_word;

use super::{Command, OPTION, PASS, REMOVE};

/// Hands over where the program is still there, and has the person's own command write the line. None
/// where that command cannot stand in it.
pub(super) fn command(command: &Command<'_>) -> Option<String> {
    let program = posix_shell_word(command.program)?;
    let folder = posix_shell_word(command.folder)?;
    let tells = format!("{program} {OPTION} tell {folder}");
    let removes = match command.copy {
        Some(copy) => format!(" {REMOVE} {}", posix_shell_word(copy)?),
        None => String::new(),
    };
    let Some(theirs) = command.theirs else {
        return Some(format!("if [ -x {program} ]; then {tells}{removes}; fi"));
    };
    // It would take the end of its line for a part of it.
    if theirs.ends_with('\\') {
        return None;
    }
    let theirs = format!("{{ {theirs}\n}}");
    Some(format!(
        "if [ -x {program} ]; then {tells} {PASS}{removes} | {theirs}; else {theirs}; fi"
    ))
}
