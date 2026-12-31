//! This program as `agy`. The shells of terminals run a copy of it, named
//! [`DataRoot::antigravity_program_name`], in place of Antigravity, so that every run hands over its
//! account's limits, whether the person typed it or an alias or a function of theirs starts it.
//!
//! It starts the Antigravity that comes first on the search path. To a run that draws a status line
//! it also names settings, for that run alone, whose command is this program again
//! ([`super::status_line`]). Whatever keeps it from that, Antigravity gets exactly the person's
//! arguments.

use std::{
    env,
    ffi::OsString,
    fs,
    io::{self, IsTerminal, Write},
    path::{Path, PathBuf},
    process::{Command, ExitCode},
    time::{Duration, Instant},
};

use orchbee_agent_records::Version;
use orchbee_local_runtime::{DataRoot, current_executable};

use super::status_line;

#[cfg(unix)]
mod posix;
#[cfg(test)]
mod tests;
#[cfg(windows)]
mod windows;
#[cfg(unix)]
use self::posix as platform;
#[cfg(windows)]
use self::windows as platform;

const NAME: &str = "agy";
/// The option that names settings for one run, inline or as a file. Antigravity takes its options
/// with one hyphen too.
const SETTINGS: &str = "settings";
/// The options of a run that draws no status line, and the one of a run in another folder, whose
/// settings and account are not those of the home folder.
const WITHOUT: [&str; 8] = [
    "p",
    "print",
    "prompt",
    "hub",
    "help",
    "h",
    "version",
    "gemini_dir",
];
/// Antigravity says its release within a fraction of this, and the person waits for that.
const SAYS_RELEASE: Duration = Duration::from_secs(2);

/// Acts as Antigravity with `arguments`, without the program, where this program goes by that name.
pub(crate) fn antigravity(arguments: &[OsString]) -> Option<ExitCode> {
    let program = current_executable().ok()?;
    if program.file_name()? != DataRoot::antigravity_program_name().as_str() {
        return None;
    }
    let arguments = platform::typed(arguments);
    let Some(antigravity) = found(&program) else {
        return Some(refused("command not found", 127));
    };
    let named = with_settings(&program, &antigravity, arguments);
    let error = platform::start(&antigravity, named.as_deref().unwrap_or(arguments));
    Some(refused(&error.to_string(), 126))
}

/// Says why nothing starts, as a shell does.
fn refused(why: &str, code: u8) -> ExitCode {
    let _ = writeln!(io::stderr(), "{NAME}: {why}");
    ExitCode::from(code)
}

/// The Antigravity that comes first on the search path. It is never `program`, this one.
fn found(program: &Path) -> Option<PathBuf> {
    let own = fs::canonicalize(program).ok();
    // Only the shells of macOS and Linux look in relative folders too, an empty name for the current
    // one.
    let folders = env::var_os("PATH")?;
    let folders = env::split_paths(&folders).filter(|folder| cfg!(unix) || folder.is_absolute());
    let name = format!("{NAME}{}", env::consts::EXE_SUFFIX);
    folders
        .filter_map(|folder| std::path::absolute(folder.join(&name)).ok())
        .find(|found| platform::runs(found) && fs::canonicalize(found).ok() != own)
}

/// `arguments` and the settings by which the run of `antigravity` hands over its limits, where it may
/// have them.
fn with_settings(
    program: &Path,
    antigravity: &Path,
    arguments: &[OsString],
) -> Option<Vec<OsString>> {
    if !in_terminal() {
        return None;
    }
    let root = DataRoot::of_antigravity_program(program)?;
    status_line::clear(&root);
    let words: Option<Vec<_>> = arguments.iter().map(|argument| argument.to_str()).collect();
    let (place, own) = place(&words?)?;
    if !platform::reaches_shell() {
        return None;
    }
    let settings = status_line::settings(&root, program, own, || release(antigravity))?;
    let mut named = arguments.to_vec();
    named.splice(
        place..place,
        [format!("--{SETTINGS}").into(), settings.into()],
    );
    Some(named)
}

fn in_terminal() -> bool {
    io::stdin().is_terminal() && io::stdout().is_terminal()
}

/// The release that `antigravity` says it is.
fn release(antigravity: &Path) -> Option<Version> {
    let mut command = Command::new(antigravity);
    command.arg("--version");
    let ran = platform::run(command, Instant::now() + SAYS_RELEASE);
    let said = ran.failure.is_none().then_some(ran.stdout)?;
    Version::parse(str::from_utf8(&said).ok()?)
}

/// Where a run with `arguments` is named settings, and the value of the `--settings` it has already:
/// behind that one, since Antigravity takes the last one alone. None for a run that gets none.
fn place<'a>(arguments: &[&'a str]) -> Option<(usize, Option<&'a str>)> {
    // Anything else than an option is a command of Antigravity, such as `usage`.
    if arguments
        .first()
        .is_some_and(|first| !first.starts_with('-'))
    {
        return None;
    }
    let mut place = (0, None);
    for (at, argument) in arguments.iter().enumerate() {
        // Nothing behind this one is an option.
        if *argument == "--" {
            break;
        }
        let Some(option) = argument.strip_prefix('-') else {
            continue;
        };
        let option = option.strip_prefix('-').unwrap_or(option);
        let (name, value) = match option.split_once('=') {
            Some((name, value)) => (name, Some(value)),
            None => (option, None),
        };
        if WITHOUT.contains(&name) {
            return None;
        }
        if name == SETTINGS {
            place = match value {
                Some(value) => (at + 1, Some(value)),
                None => (at + 2, Some(*arguments.get(at + 1)?)),
            };
        }
    }
    Some(place)
}
