//! This program as the command of Antigravity's status line, by which Antigravity hands over what it
//! knows of its account's limits. [`super::agy`] starts Antigravity with settings for that one run
//! whose command is this; the rest of the person's settings stays in force, and nothing is written
//! into them. The person's own status line writes its line as it would alone.
//!
//! `--status-line tell <folder> [--pass] [--remove <copy>]` is the command. It keeps the numbers in
//! `folder` and prints nothing but, with `--pass`, what it was given, for the person's own command.
//! `copy` holds what the person named to the run, which Antigravity has read once this runs, so it
//! goes. Antigravity shows a command that fails to the person, so this one ends well whatever
//! happens.

use std::{
    ffi::{OsStr, OsString},
    fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
    process::{self, ExitCode},
    thread,
    time::Duration,
};

use orchbee_agent_records::{
    Version,
    usage::{antigravity_status_line, antigravity_told},
};
use orchbee_local_runtime::{DataRoot, PrivateCache};
use serde_json::Value;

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
const PASS: &str = "--pass";
const REMOVE: &str = "--remove";
/// The settings of the runs that are named none by the person, and the lock of all.
const SHARED: &str = "settings";
/// How the settings of one run begin, which hold what the person named to it.
const COPY: &str = "run-";
/// A copy that is older was never read.
const COPY_LASTS: Duration = Duration::from_secs(60);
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
    /// The settings that go once it runs.
    copy: Option<&'a str>,
}

/// Acts as the command where `arguments`, without the program, ask for it.
pub(crate) fn status_line(arguments: &[OsString]) -> Option<ExitCode> {
    let (option, arguments) = arguments.split_first()?;
    if option != OPTION {
        return None;
    }
    // Asked nothing it ends well, which shows a Worker that it runs where it was laid.
    if let [wanted, folder, more @ ..] = arguments
        && wanted == "tell"
    {
        if let [.., option, copy] = more
            && option == REMOVE
        {
            remove(Path::new(copy));
        }
        tell(folder.as_ref(), more.iter().any(|option| option == PASS));
    }
    Some(ExitCode::SUCCESS)
}

/// Lays down the settings for a run of Antigravity, whose command is `program`, and gives their path.
/// `named` is the value of the `--settings` that the person gave the run: Antigravity will not take
/// that one, so what it says stands in a copy for this run alone. `release` asks Antigravity for its
/// own, which takes a moment. None where Antigravity is better started without: where it is too old,
/// where settings cannot be read, and where they name a command that cannot stand beside this one.
pub(super) fn settings(
    root: &DataRoot,
    program: &Path,
    named: Option<&str>,
    release: impl FnOnce() -> Option<Version>,
) -> Option<PathBuf> {
    let home = std::env::home_dir()?;
    let (mut settings, mut line) = antigravity_status_line(&home, named, release)?;
    root.admit_layout().ok()?;
    let (told, folder) = (root.told_limits(), root.antigravity_limits());
    // The command creates no folder, so that it leaves none behind once Orchbee is gone.
    PrivateCache::prepare(&told).ok()?;
    let copy = named.map(|_| format!("{COPY}{}-{}", process::id(), now()));
    let record = copy.as_deref().unwrap_or(SHARED);
    let file = folder.join(format!("{record}.json"));
    let theirs = line.get("command").and_then(Value::as_str);
    let own = theirs.is_none();
    let command = platform::command(&Command {
        program: program.to_str()?,
        folder: told.to_str()?,
        theirs,
        copy: copy.is_some().then(|| file.to_str()).flatten(),
    })?;
    line.insert("type".to_owned(), "command".into());
    line.insert("command".to_owned(), command.into());
    line.insert("enabled".to_owned(), true.into());
    if own {
        // A command that prints nothing leaves Antigravity's own line as it is.
        line.insert("padding".to_owned(), 0.into());
        line.insert("stack_with_default".to_owned(), true.into());
    }
    settings.insert("statusLine".to_owned(), line.into());
    let settings = serde_json::to_vec(&settings).ok()?;
    lay(&folder, record, &settings).ok()?;
    Some(file)
}

/// Has the file of `record` in `folder` hold `bytes`.
fn lay(folder: &Path, record: &str, bytes: &[u8]) -> io::Result<()> {
    let name = format!("{record}.json");
    // One that cannot be read is replaced, or that fails and says why.
    let found = PrivateCache::read_existing(folder, &name, MAXIMUM_BYTES);
    if matches!(found, Ok(Some(found)) if found == bytes) {
        return Ok(());
    }
    held(folder, SHARED, record)?.replace(&name, bytes)
}

/// Removes the copies in `root` that no run came to read.
pub(super) fn clear(root: &DataRoot) {
    let Ok(files) = fs::read_dir(root.antigravity_limits()) else {
        return;
    };
    for file in files.flatten() {
        let written = file.metadata().and_then(|metadata| metadata.modified());
        let age = written.ok().and_then(|written| written.elapsed().ok());
        if age.is_some_and(|age| age > COPY_LASTS) {
            remove(&file.path());
        }
    }
}

/// Removes `file` where it is a copy.
fn remove(file: &Path) {
    let name = file.file_name().and_then(OsStr::to_str);
    let copy = name.is_some_and(|name| name.starts_with(COPY));
    if copy && file.to_str().is_some_and(DataRoot::is_antigravity_limits) {
        // Every later run of the command finds it gone.
        let _ = fs::remove_file(file);
    }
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
    let mut cache = held(folder, &record, &record)?;
    match news(cache.read(&name, MAXIMUM_BYTES)?) {
        Some(told) => cache.replace(&name, &told),
        None => Ok(()),
    }
}

/// The file of `record` in `folder`, held by `lock` against the other processes that write it.
fn held(folder: &Path, lock: &str, record: &str) -> io::Result<PrivateCache> {
    for _ in 1..TRIES {
        match PrivateCache::acquire_with_lock(folder, lock, record) {
            Err(error) if error.kind() == io::ErrorKind::WouldBlock => thread::sleep(GAP),
            held => return held,
        }
    }
    PrivateCache::acquire_with_lock(folder, lock, record)
}
