//! Bounded reads of the folders and files Agents write: a listing, a file's times, its leading
//! lines or a small one whole, and whether a process holds a file open. A read that fails or passes
//! its bound gives nothing.

use crate::{RunAnchor, times::since};
use std::{
    fs::{File, Metadata},
    io::{self, BufRead, BufReader, Read, Seek, SeekFrom},
    ops::Range,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

/// At most this many entries of one directory listing are looked at.
const MAXIMUM_LISTED: usize = 4_096;
/// A session file's leading line larger than this is not its header.
const MAXIMUM_LINE_BYTES: u64 = 256 * 1024;
/// A whole JSON file larger than this is not one an Agent keeps for its runs.
const MAXIMUM_FILE_BYTES: u64 = 1024 * 1024;

/// Up to [`MAXIMUM_LISTED`] entries of `directory`, each with its name and metadata.
pub(crate) fn listed(directory: &Path) -> Vec<(String, PathBuf, Metadata)> {
    let Ok(entries) = std::fs::read_dir(directory) else {
        return Vec::new();
    };
    entries
        .take(MAXIMUM_LISTED)
        .filter_map(|entry| {
            let entry = entry.ok()?;
            let name = entry.file_name().into_string().ok()?;
            let metadata = entry.metadata().ok()?;
            Some((name, entry.path(), metadata))
        })
        .collect()
}

/// The folder a program keeps its data in, in the home folder `home`: `roaming` in the person's
/// application data on Windows, `elsewhere` on other systems.
pub(crate) fn data_folder(home: &Path, roaming: &str, elsewhere: &str) -> PathBuf {
    if cfg!(windows) {
        home.join("AppData").join("Roaming").join(roaming)
    } else {
        home.join(elsewhere)
    }
}

/// The configuration directories an Agent may use with the home folder `home`: the one the reading
/// process's own `variable` names, the Agent's `usual` one in `home`, and each other folder there
/// whose name begins with that one's, as a person keeps for another account and gives a run with
/// that variable.
pub(crate) fn configuration_directories(home: &Path, variable: &str, usual: &str) -> Vec<PathBuf> {
    let configured = std::env::var_os(variable).filter(|value| !value.is_empty());
    let mut others: Vec<PathBuf> = (listed(home).into_iter())
        .filter(|(name, path, _)| name.starts_with(usual) && path.is_dir())
        .map(|(_, path, _)| path)
        .collect();
    others.sort();
    let mut directories = Vec::new();
    for directory in (configured.map(PathBuf::from).into_iter())
        .chain([home.join(usual)])
        .chain(others)
    {
        if !directories.contains(&directory) {
            directories.push(directory);
        }
    }
    directories
}

/// The folders in `folder`.
pub(crate) fn folders(folder: &Path) -> Vec<PathBuf> {
    (listed(folder).into_iter())
        .filter(|(_, _, metadata)| metadata.is_dir())
        .map(|(_, path, _)| path)
        .collect()
}

/// A time the filesystem gives, in Unix milliseconds.
pub fn system_milliseconds(time: std::io::Result<SystemTime>) -> Option<u64> {
    let elapsed = time.ok()?.duration_since(UNIX_EPOCH).ok()?;
    u64::try_from(elapsed.as_millis()).ok()
}

/// When `metadata`'s file was last written, in Unix milliseconds.
pub(crate) fn modified(metadata: &Metadata) -> Option<u64> {
    system_milliseconds(metadata.modified())
}

/// When `metadata`'s file was created, in Unix milliseconds.
pub(crate) fn created(metadata: &Metadata) -> Option<u64> {
    system_milliseconds(metadata.created())
}

/// Whether `path` was written at or after `instant`.
pub(crate) fn written_since(path: &Path, instant: u64) -> bool {
    std::fs::metadata(path)
        .ok()
        .and_then(|metadata| modified(&metadata))
        .is_some_and(|written| since(written, instant))
}

/// The subdirectories of `directory` written at or after `instant`: those a new entry was added to
/// since then.
pub(crate) fn directories_since(directory: &Path, instant: u64) -> Vec<(String, PathBuf)> {
    listed(directory)
        .into_iter()
        .filter(|(_, _, metadata)| {
            metadata.is_dir() && modified(metadata).is_some_and(|written| since(written, instant))
        })
        .map(|(name, path, _)| (name, path))
        .collect()
}

/// The files of `directory` with `suffix` written at or after `instant`.
pub(crate) fn files_since(directory: &Path, suffix: &str, instant: u64) -> Vec<PathBuf> {
    listed(directory)
        .into_iter()
        .filter(|(name, _, metadata)| {
            metadata.is_file()
                && name.ends_with(suffix)
                && modified(metadata).is_some_and(|written| since(written, instant))
        })
        .map(|(_, path, _)| path)
        .collect()
}

/// A whole file, when it is a regular file of at most `most` bytes.
fn small_file(path: &Path, most: u64) -> Option<Vec<u8>> {
    let file = File::open(path).ok()?;
    let metadata = file.metadata().ok()?;
    if !metadata.is_file() || metadata.len() > most {
        return None;
    }
    let mut bytes = Vec::new();
    file.take(most + 1).read_to_end(&mut bytes).ok()?;
    (u64::try_from(bytes.len()).ok()? <= most).then_some(bytes)
}

/// A small file parsed as one JSON value of type `T`.
pub(crate) fn json_file<T: serde::de::DeserializeOwned>(path: &Path) -> Option<T> {
    json_file_within(path, MAXIMUM_FILE_BYTES)
}

/// A file of at most `most` bytes parsed as one JSON value of type `T`.
pub(crate) fn json_file_within<T: serde::de::DeserializeOwned>(
    path: &Path,
    most: u64,
) -> Option<T> {
    serde_json::from_slice(&small_file(path, most)?).ok()
}

/// Whether `process` holds `file` open, as far as the system tells.
#[cfg(unix)]
pub(crate) fn holds_open(process: RunAnchor, file: &Path) -> bool {
    (file.parent().zip(file.file_name())).is_some_and(|(folder, name)| {
        orchbee_local_runtime::open_files_in((process.pid, process.created), folder)
            .is_some_and(|names| names.iter().any(|held| held == name))
    })
}

/// Whether `process` holds `file` open, as far as the system tells.
#[cfg(windows)]
pub(crate) fn holds_open(process: RunAnchor, file: &Path) -> bool {
    orchbee_local_runtime::file_holders(file)
        .is_some_and(|holders| holders.contains(&(process.pid, process.created)))
}

/// The first `count` lines of a JSON Lines file parsed as JSON values, each within
/// [`MAXIMUM_LINE_BYTES`]; it stops at the first line that is not.
pub(crate) fn leading_lines(path: &Path, count: usize) -> Vec<serde_json::Value> {
    let Ok(file) = File::open(path) else {
        return Vec::new();
    };
    let mut reader = BufReader::new(file);
    let mut values = Vec::new();
    for _ in 0..count {
        let mut line = Vec::new();
        let read = (&mut reader)
            .take(MAXIMUM_LINE_BYTES + 1)
            .read_until(b'\n', &mut line);
        if !matches!(read, Ok(1..)) || line.last() != Some(&b'\n') {
            break;
        }
        match serde_json::from_slice(&line) {
            Ok(value) => values.push(value),
            Err(_) => break,
        }
    }
    values
}

/// The last `most` bytes of the file at `path`, from the start of a line.
pub(crate) fn tail_text(path: &Path, most: u64) -> io::Result<String> {
    let mut file = File::open(path)?;
    let start = file.metadata()?.len().saturating_sub(most);
    file.seek(SeekFrom::Start(start))?;
    let mut bytes = Vec::new();
    file.take(most).read_to_end(&mut bytes)?;
    let text = String::from_utf8_lossy(&bytes);
    Ok(match (start, text.find('\n')) {
        (0, _) => text.into_owned(),
        (_, Some(end)) => text[end + 1..].to_owned(),
        (_, None) => String::new(),
    })
}

/// The whole lines of `log` behind `from`, where a line ended, the last `most` bytes of them, and
/// where they stand. A log in which none ends there any more was begun anew.
pub(crate) fn lines_since(log: &Path, from: u64, most: u64) -> io::Result<(String, Range<u64>)> {
    let mut file = File::open(log)?;
    let length = file.metadata()?.len();
    let mut goes_on = from <= length;
    if goes_on && from > 0 {
        let mut before = [0];
        file.seek(SeekFrom::Start(from - 1))?;
        file.read_exact(&mut before)?;
        goes_on = before == *b"\n";
    }
    let start = (if goes_on { from } else { 0 }).max(length.saturating_sub(most));
    file.seek(SeekFrom::Start(start))?;
    let mut bytes = Vec::new();
    file.take(length - start).read_to_end(&mut bytes)?;
    let whole = (bytes.iter().rposition(|byte| *byte == b'\n')).map_or(0, |end| end + 1);
    bytes.truncate(whole);
    let text = String::from_utf8_lossy(&bytes).into_owned();
    Ok((text, start..start + whole as u64))
}

/// A text field of a JSON object.
pub(crate) fn text<'a>(value: &'a serde_json::Value, field: &str) -> Option<&'a str> {
    value.get(field)?.as_str()
}

/// Whether two directory paths name the same directory as Agents write them: separators and a
/// trailing separator aside, and on Windows without regard to case.
pub fn same_directory(left: &str, right: &str) -> bool {
    let normal = |path: &str| {
        let path = path.trim_end_matches(['\\', '/']);
        if cfg!(windows) {
            path.replace('/', "\\").to_lowercase()
        } else {
            path.to_owned()
        }
    };
    !left.is_empty() && normal(left) == normal(right)
}
