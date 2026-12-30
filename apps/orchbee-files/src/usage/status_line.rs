//! This program as the command of Antigravity's status line, by which Antigravity hands over what it
//! knows of its account's limits. A terminal starts Antigravity with settings for that one run whose
//! command is this; the rest of the person's settings stays in force, and nothing is written into
//! them. The person's own status line writes its line as it would alone.
//!
//! - `--status-line prepare` lays the settings down and prints their path. It prints nothing where
//!   Antigravity is better started without: where it is too old, or where the person's settings
//!   cannot be read or name a command that cannot stand beside this one.
//! - `--status-line tell <folder> [--pass]` is the command. It keeps the numbers in `folder` and
//!   prints nothing but, with `--pass`, what it was given, for the person's own command. Antigravity
//!   shows a command that fails to the person, so this one ends well whatever happens.

use std::{
    ffi::OsString,
    fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
    process::ExitCode,
    thread,
    time::Duration,
};

use orchbee_agent_records::usage::{antigravity_status_line, antigravity_told};
use orchbee_local_runtime::{DataRoot, PrivateCache, current_executable};
use serde_json::{Value, json};

use super::stamp::{digest, now};

#[cfg(unix)]
mod posix;
#[cfg(test)]
mod tests;
#[cfg(windows)]
mod windows;
#[cfg(unix)]
use posix as platform;
#[cfg(windows)]
use windows as platform;

const OPTION: &str = "--status-line";
/// More than this Antigravity does not tell its command.
const MAXIMUM_BYTES: usize = 1024 * 1024;
/// How often, and how far apart, a file is tried that another process writes at the moment.
const TRIES: usize = 10;
const GAP: Duration = Duration::from_millis(20);

/// The command of a status line, in the words of the shell Antigravity gives it to.
struct Command<'a> {
    program: &'a str,
    /// Where the numbers are kept.
    folder: &'a str,
    /// The person's own command.
    theirs: Option<&'a str>,
}

/// Acts as the command where `arguments`, without the program, ask for it.
pub(crate) fn status_line(arguments: &[OsString]) -> Option<ExitCode> {
    let (option, arguments) = arguments.split_first()?;
    if option != OPTION {
        return None;
    }
    match arguments {
        [wanted] if wanted == "prepare" => {
            if let Some(settings) = prepare().as_deref().and_then(Path::to_str) {
                // The Worker that no longer waits for it starts Antigravity without.
                let _ = io::stdout().write_all(settings.as_bytes());
            }
        }
        [wanted, folder] if wanted == "tell" => tell(folder.as_ref(), false),
        [wanted, folder, passes] if wanted == "tell" => tell(folder.as_ref(), passes == "--pass"),
        _ => {}
    }
    Some(ExitCode::SUCCESS)
}

/// Lays the settings down for the next run of Antigravity.
fn prepare() -> Option<PathBuf> {
    let home = std::env::home_dir()?;
    let mut line = antigravity_status_line(&home)?;
    let root = DataRoot::resolve(|name| std::env::var_os(name)).ok()?;
    root.admit_layout().ok()?;
    let told = root.told_limits();
    // The command creates no folder, so that it leaves none behind once Orchbee is gone.
    PrivateCache::prepare(&told).ok()?;
    let theirs = line.get("command").and_then(Value::as_str);
    let own = theirs.is_none();
    let command = platform::command(&Command {
        program: current_executable().ok()?.to_str()?,
        folder: told.to_str()?,
        theirs,
    })?;
    line.insert("type".to_owned(), "command".into());
    line.insert("command".to_owned(), command.into());
    line.insert("enabled".to_owned(), true.into());
    if own {
        // A command that prints nothing leaves Antigravity's own line as it is.
        line.insert("padding".to_owned(), 0.into());
        line.insert("stack_with_default".to_owned(), true.into());
    }
    let settings = serde_json::to_vec(&json!({ "statusLine": line })).ok()?;
    lay(&root.antigravity_limits(), "settings", &settings).ok()
}

/// Has the file of `record` in `folder` hold `bytes`, and gives its path.
fn lay(folder: &Path, record: &str, bytes: &[u8]) -> io::Result<PathBuf> {
    let name = format!("{record}.json");
    // One that cannot be read is replaced, or that fails and says why.
    let found = PrivateCache::read_existing(folder, &name, MAXIMUM_BYTES);
    if !matches!(found, Ok(Some(found)) if found == bytes) {
        held(folder, record)?.replace(&name, bytes)?;
    }
    Ok(folder.join(name))
}

/// Keeps what Antigravity tells on the standard input, and passes it on where that is wanted.
fn tell(folder: &Path, passes: bool) {
    let mut input = Vec::new();
    let mut told = io::stdin().lock();
    let limit = u64::try_from(MAXIMUM_BYTES).unwrap_or(u64::MAX);
    if told.by_ref().take(limit).read_to_end(&mut input).is_err() {
        return;
    }
    if passes {
        let mut out = io::stdout().lock();
        // The person's own command may end before it has read all.
        let _ = out
            .write_all(&input)
            .and_then(|()| io::copy(&mut told, &mut out))
            .and_then(|_| out.flush());
    }
    // What cannot be kept now is told again after the next answer.
    let _ = keep(folder, &input);
}

fn keep(folder: &Path, input: &[u8]) -> io::Result<()> {
    if !fs::metadata(folder)?.is_dir() {
        return Err(io::ErrorKind::NotADirectory.into());
    }
    let home = std::env::home_dir().ok_or(io::ErrorKind::NotFound)?;
    let home = home.join(".gemini").join("antigravity-cli");
    let record = format!(
        "antigravity-{}",
        digest(home.as_os_str().as_encoded_bytes())
    );
    let name = format!("{record}.json");
    let news = |before: Option<Vec<u8>>| antigravity_told(before.as_deref(), input, &home, now());
    // Most of the time there is no news, and then nobody has to wait for anybody.
    if news(PrivateCache::read_existing(folder, &name, MAXIMUM_BYTES)?).is_none() {
        return Ok(());
    }
    let mut cache = held(folder, &record)?;
    match news(cache.read(&name, MAXIMUM_BYTES)?) {
        Some(told) => cache.replace(&name, &told),
        None => Ok(()),
    }
}

/// The file of `record` in `folder`, held against the other processes that write it.
fn held(folder: &Path, record: &str) -> io::Result<PrivateCache> {
    for _ in 1..TRIES {
        match PrivateCache::acquire(folder, record) {
            Err(error) if error.kind() == io::ErrorKind::WouldBlock => thread::sleep(GAP),
            held => return held,
        }
    }
    PrivateCache::acquire(folder, record)
}
