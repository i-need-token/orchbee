//! Bounded reads of the folders and files Agents write: a listing, a file's times and its leading
//! lines, and whether a process holds a file open. A read that fails or passes its bound gives
//! nothing.

use crate::RunAnchor;
use std::{
    fs::{File, Metadata},
    io::{BufRead, BufReader, Read},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

/// At most this many entries of one directory listing are looked at.
const MAXIMUM_LISTED: usize = 4_096;
/// A session file's leading line larger than this is not its header.
const MAXIMUM_LINE_BYTES: u64 = 256 * 1024;

/// Up to [`MAXIMUM_LISTED`] entries of `directory`, each with its name and metadata.
pub fn listed(directory: &Path) -> Vec<(String, PathBuf, Metadata)> {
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

/// A time the filesystem gives, in Unix milliseconds.
pub fn system_milliseconds(time: std::io::Result<SystemTime>) -> Option<u64> {
    let elapsed = time.ok()?.duration_since(UNIX_EPOCH).ok()?;
    u64::try_from(elapsed.as_millis()).ok()
}

/// When `metadata`'s file was last written, in Unix milliseconds.
pub fn modified(metadata: &Metadata) -> Option<u64> {
    system_milliseconds(metadata.modified())
}

/// Whether `process` holds `file` open, as far as the system tells.
#[cfg(unix)]
#[must_use]
pub fn holds_open(process: RunAnchor, file: &Path) -> bool {
    (file.parent().zip(file.file_name())).is_some_and(|(folder, name)| {
        orchbee_local_runtime::open_files_in((process.pid, process.created), folder)
            .is_some_and(|names| names.iter().any(|held| held == name))
    })
}

/// Whether `process` holds `file` open, as far as the system tells.
#[cfg(windows)]
#[must_use]
pub fn holds_open(process: RunAnchor, file: &Path) -> bool {
    orchbee_local_runtime::file_holders(file)
        .is_some_and(|holders| holders.contains(&(process.pid, process.created)))
}

/// The first `count` lines of a JSON Lines file parsed as JSON values, each within
/// [`MAXIMUM_LINE_BYTES`]; it stops at the first line that is not.
pub fn leading_lines(path: &Path, count: usize) -> Vec<serde_json::Value> {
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

/// A text field of a JSON object.
pub fn text<'a>(value: &'a serde_json::Value, field: &str) -> Option<&'a str> {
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
