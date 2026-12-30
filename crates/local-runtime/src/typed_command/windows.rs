//! PowerShell with the person's profile reads the script on its standard input, so nothing in it is
//! parsed as a command-line argument.

use std::{ffi::OsStr, io, path::Path, process::Command, time::Instant};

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
    let mut values = 0;
    let mut carried = |value: &OsStr| {
        values += 1;
        let name = format!("{VALUE}_{values}");
        child.env(&name, value);
        name
    };
    let mut script = String::from("[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)\n");
    for (name, value) in typed.variables {
        script.push_str(&match value {
            Some(value) => format!("$env:{name} = $env:{}\n", carried(value)),
            None => format!("Remove-Item Env:{name} -ErrorAction Ignore\n"),
        });
    }
    let kinds = if typed.itself {
        " -CommandType Application,ExternalScript"
    } else {
        ""
    };
    // PowerShell reads its script line by line, and the command reads the same input. So nothing of
    // the script may be left once the marker is printed: the command and what tells how it ended
    // stand in the marker's line, the last one. A function of the person's that throws would leave
    // PowerShell waiting for more, so that ends it too.
    script.push_str(&format!(
        "$c = Get-Command '{}'{kinds} -ErrorAction Stop | Select-Object -First 1\n'{MARKER} ' + $c.CommandType; try {{ & $c",
        typed.name
    ));
    for argument in typed.arguments {
        script.push_str(&if argument.is_ascii() {
            format!(" '{}'", argument.replace('\'', "''"))
        } else {
            format!(" $env:{}", carried(OsStr::new(argument)))
        });
    }
    script.push_str(" } catch { [Console]::Error.WriteLine($_); exit 1 }; exit $LASTEXITCODE\n");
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
