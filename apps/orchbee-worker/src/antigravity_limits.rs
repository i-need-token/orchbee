//! Has the Antigravity of a terminal hand over what it knows of its account's limits, so that nobody
//! has to be asked for them.
//!
//! Antigravity tells the command of its status line those limits whenever its state changes. A start
//! that this Worker composes names settings to it for that one run, whose command is the
//! `orchbee-files` beside this Worker: it lays the settings down before the start and keeps what it
//! is told during the run. All else in the person's settings stays in force, their own status line
//! too, and nothing is written into them.
//!
//! Only the last settings that a start names count. So a start that names some keeps them, and the
//! shell itself looks whether the name of the program stands for a function, an alias or a script of
//! the person, which may name some too (`terminal_operations::launch_facts`). No terminal waits long
//! or fails for the settings: without them Antigravity starts as it would alone.
use crate::bounded_helper::HelperPool;
use orchbee_capability_node_protocol::AgentStartCommand;
use orchbee_local_runtime::{Cohort, current_executable};
use std::{
    path::Path,
    process::{Command, Stdio},
    time::Duration,
};

const PROGRAM: &str = "agy";
/// The option of Antigravity that names settings for one run, a file here.
pub(crate) const OPTION: &str = "--settings";

/// How long the start of a terminal waits for the settings at most.
const DEADLINE: Duration = Duration::from_millis(500);
/// Starts that wait for a program that does not answer; further ones go on without the settings.
static STARTS: HelperPool = HelperPool::new(2);

/// The file of the settings that `start` should name, where it is a start of Antigravity that may.
pub(crate) fn settings(start: &AgentStartCommand) -> Option<String> {
    may_name_settings(start)
        .then(|| STARTS.run("antigravity-limits", DEADLINE, laid).flatten())
        .flatten()
}

fn may_name_settings(start: &AgentStartCommand) -> bool {
    let arguments = start.arguments();
    // A first argument that is no option is a command of Antigravity, which draws no status line.
    let runs = arguments.first().is_none_or(|first| first.starts_with('-'));
    start.program() == PROGRAM && runs && !arguments.iter().any(|own| names_settings(own))
}

/// Antigravity takes its options with one hyphen too.
fn names_settings(argument: &str) -> bool {
    let name = argument.split_once('=').map_or(argument, |(name, _)| name);
    name == OPTION || OPTION.strip_prefix('-') == Some(name)
}

/// The path that `orchbee-files` prints once it laid the settings down.
fn laid() -> Option<String> {
    let files = current_executable().ok()?;
    let files = files.with_file_name(Cohort::files_file_name());
    if !files.is_file() {
        return None;
    }
    let mut command = Command::new(files);
    command
        .args(["--status-line", "prepare"])
        .stdin(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt as _;
        command.creation_flags(::windows::Win32::System::Threading::CREATE_NO_WINDOW.0);
    }
    let output = command.output().ok()?;
    let file = String::from_utf8(output.stdout).ok()?;
    (output.status.success() && Path::new(&file).is_absolute()).then_some(file)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Antigravity takes only the last settings that a start names.
    #[test]
    fn a_start_that_names_settings_keeps_them() {
        for (program, arguments, may) in [
            ("agy", &[][..], true),
            ("agy", &["--model", "flash", "--continue"], true),
            ("agy", &["--continue", "--settings", "mine.json"], false),
            ("agy", &["-settings={}"], false),
            ("agy", &["usage", "--json"], false),
            ("claude", &[], false),
        ] {
            let own = arguments.iter().map(|argument| (*argument).to_owned());
            let start = AgentStartCommand::new(program.to_owned(), own.collect()).unwrap();
            assert_eq!(may_name_settings(&start), may, "{program} {arguments:?}");
        }
    }
}
