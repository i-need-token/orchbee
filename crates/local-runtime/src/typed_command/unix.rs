//! The person's shell, as an interactive login shell, evaluates the line in its own grammar once
//! its startup files have run.

use std::{io, path::Path, process::Command, time::Instant};

use nix::sys::signal::SigSet;

use super::{MARKER, OUTPUT_LIMIT, TypedCommand, VALUE};
use crate::{
    CommandOutput,
    command_child::{CommandInput, Dialogue, run_unix_command_with},
    posix_shell_word,
};

const HANDOFF: &str = "eval \"$ORCHBEE_TYPED_COMMAND\"";

pub(super) fn run(
    shell: &str,
    typed: &TypedCommand<'_>,
    dialogue: Option<Dialogue<'_>>,
    deadline: Instant,
    interrupted: impl FnMut() -> io::Result<bool>,
) -> Option<CommandOutput> {
    // A child keeps the signal mask of the thread that starts it.
    SigSet::empty().thread_set_mask().ok()?;
    // fish has a grammar of its own, and its aliases are functions.
    let fish = Path::new(shell)
        .file_name()
        .is_some_and(|name| name == "fish");
    let mut child = Command::new(shell);
    let mut line = String::new();
    for (place, (name, value)) in typed.variables.iter().enumerate() {
        let carried = format!("{VALUE}_{place}");
        line.push_str(&match value {
            Some(_) if fish => format!("set -gx {name} \"${carried}\"; "),
            None if fish => format!("set -e {name}; "),
            Some(_) => format!("export {name}=\"${carried}\"; "),
            None => format!("unset {name}; "),
        });
        if let Some(value) = value {
            child.env(carried, value);
        }
    }
    let name = typed.name;
    line.push_str(&if typed.itself {
        format!("echo {MARKER} Application; command {name}")
    } else if fish {
        format!(
            "if functions -q {name}; echo {MARKER} Function; else; echo {MARKER} Application; end; {name}"
        )
    } else {
        format!(
            "case \"$(type {name} 2>/dev/null)\" in *function*) k=Function;; *alias*) k=Alias;; *) k=Application;; esac; echo \"{MARKER} $k\"; {name}"
        )
    });
    for argument in typed.arguments {
        line.push(' ');
        line.push_str(&posix_shell_word(argument)?);
    }
    child
        .args(["-i", "-l", "-c", HANDOFF])
        .env("ORCHBEE_TYPED_COMMAND", line);
    if let Some(folder) = typed.folder {
        child.current_dir(folder);
    } else if let Some(home) = std::env::var_os("HOME") {
        child.current_dir(home);
    }
    Some(run_unix_command_with(
        child,
        dialogue.map_or(CommandInput::Nothing, |dialogue| CommandInput::Asked {
            opening: &[],
            dialogue,
        }),
        OUTPUT_LIMIT,
        Some(deadline),
        interrupted,
    ))
}

/// Asks the shell itself, whose startup files are what sets its search path.
pub(super) fn finds(name: &str, deadline: Instant) -> bool {
    let look = TypedCommand {
        name: "command",
        arguments: &["-v", name],
        ..TypedCommand::default()
    };
    let found = look.run(deadline, || Ok(false));
    found.is_some_and(|found| found.succeeded())
}
