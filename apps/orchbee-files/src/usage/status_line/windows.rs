//! The command in the words of `cmd`, which Antigravity gives it to on Windows.

use super::{Command, OPTION};

/// Hands over where the program is still there, and has the person's own command write the line. None
/// where that command, or a path, cannot stand in it.
pub(super) fn command(command: &Command<'_>) -> Option<String> {
    let (program, folder) = (command.program, command.folder);
    // Even between quotes cmd reads the name of a variable between two of these.
    if [program, folder].iter().any(|path| path.contains('%')) {
        return None;
    }
    let tells = format!("\"{program}\" {OPTION} tell \"{folder}\"");
    let Some(theirs) = command.theirs else {
        return Some(format!("if exist \"{program}\" {tells}"));
    };
    if !is_one_command(theirs) {
        return None;
    }
    // Antigravity itself replaces this one only where the whole command begins with it.
    let theirs = match theirs.strip_prefix('~') {
        Some(rest) if rest.starts_with(['/', '\\']) => {
            format!("{}{rest}", std::env::home_dir()?.to_str()?)
        }
        _ => theirs.to_owned(),
    };
    Some(format!(
        "if exist \"{program}\" ({tells} --pass | {theirs}) else {theirs}"
    ))
}

/// Whether `command` is one program with its arguments, which means the same behind another one.
fn is_one_command(command: &str) -> bool {
    let mut quoted = false;
    let plain = command.chars().all(|character| {
        quoted ^= character == '"';
        !character.is_control() && (quoted || !"&|<>()^".contains(character))
    });
    plain && !quoted
}
