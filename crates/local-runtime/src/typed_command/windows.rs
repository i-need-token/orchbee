//! PowerShell with the person's profile reads the script on its standard input, so nothing in it is
//! parsed as a command-line argument.

use std::{io, path::Path, process::Command, time::Instant};

use super::{MARKER, OUTPUT_LIMIT, TypedCommand, VALUE};
use crate::{
    CommandOutput,
    command_child::{CommandInput, Dialogue, run_contained_command},
    shell_search_path,
};

/// What PowerShell runs by a name without its extension.
const EXTENSIONS: [&str; 5] = ["exe", "cmd", "ps1", "bat", "com"];

pub(super) fn run(
    shell: &str,
    typed: &TypedCommand<'_>,
    dialogue: Option<Dialogue<'_>>,
    deadline: Instant,
    interrupted: impl FnMut() -> io::Result<bool>,
) -> Option<CommandOutput> {
    // The search path is the one a new terminal starts with, from the registry.
    let path = shell_search_path()?;
    let mut child = Command::new(shell);
    child
        .args(["-NoLogo", "-NonInteractive", "-Command", "-"])
        .env("PATH", path);
    let mut script = String::from("[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)\n");
    if let Some((name, value)) = typed.variable {
        if let Some(value) = value {
            child.env(VALUE, value);
            script.push_str(&format!("$env:{name} = $env:{VALUE}\n"));
        } else {
            script.push_str(&format!("Remove-Item Env:{name} -ErrorAction Ignore\n"));
        }
    }
    // PowerShell reads its script line by line, and the command reads the same input. So nothing of
    // the script may be left once the marker is printed: the command stands in its line, the last
    // one where the command is asked something.
    script.push_str(&format!(
        "$c = Get-Command '{}' -ErrorAction Stop | Select-Object -First 1\n'{MARKER} ' + $c.CommandType; & $c",
        typed.name
    ));
    for argument in typed.arguments {
        script.push_str(" '");
        script.push_str(&argument.replace('\'', "''"));
        script.push('\'');
    }
    script.push_str(if dialogue.is_some() {
        "\n"
    } else {
        "\nexit $LASTEXITCODE\n"
    });
    if let Some(folder) = typed.folder {
        child.current_dir(folder);
    } else if let Some(home) = std::env::var_os("USERPROFILE") {
        child.current_dir(home);
    }
    let opening = script.as_bytes();
    Some(run_contained_command(
        child,
        dialogue.map_or(CommandInput::Whole(opening), |dialogue| {
            CommandInput::Asked { opening, dialogue }
        }),
        OUTPUT_LIMIT,
        Some(deadline),
        interrupted,
    ))
}

/// Looks for the file alone, on the search path before the profile runs: a wrapper that the profile
/// defines stands in front of one.
pub(super) fn finds(name: &str, _deadline: Instant) -> bool {
    let Some(path) = shell_search_path() else {
        return false;
    };
    let holds = |folder: &Path| {
        let mut files = EXTENSIONS
            .iter()
            .map(|extension| format!("{name}.{extension}"));
        files.any(|file| folder.join(file).is_file())
    };
    std::env::split_paths(&path).any(|folder| folder.is_absolute() && holds(&folder))
}
