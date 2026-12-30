//! `git.line-counts`: how many lines each uncommitted change of one group adds and removes, as Git's
//! own `--numstat` counts them, and an untracked file by its lines. One count has a deadline of its
//! own and bounds on what it reads, because it runs again after every change to a repository of any
//! size: what does not fit is left out, and a status that was cut short is not counted at all.

use super::{
    command::Access,
    discovery::Found,
    errors::{Classifier, GitError},
    history::numstat_entry,
    native_paths,
    output::GitOutput,
    porcelain::EntryKind,
    runner::{self, Limits},
    status::Snapshot,
};
use orchbee_files_protocol::ErrorCode;
use std::{
    collections::HashSet,
    fs::{self, File},
    io::{self, Read},
    path::Path,
    sync::{
        Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

/// The longest one count may take.
pub(super) const DEADLINE: Duration = Duration::from_secs(3);
/// The most changes of a group one count takes, untracked files included, so that its answer fits a
/// record: a group with more is not counted at all.
const CHANGE_LIMIT: usize = 1000;
/// The most bytes of untracked files one count reads.
const BYTE_LIMIT: u64 = 16 * 1024 * 1024;
/// Git's own binary test: a NUL among a file's first 8000 bytes.
const BINARY_PROBE: usize = 8000;

/// What one change adds and removes.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct LineCount {
    /// The native path the status lists it under.
    pub(super) path: String,
    pub(super) insertions: u64,
    pub(super) deletions: u64,
}

/// Counts what `snapshot`, the repository's last status, lists as staged, or else as not staged.
pub(super) fn count(
    found: &Found,
    snapshot: Option<&Snapshot>,
    staged: bool,
    limits: &Limits,
    output: &Mutex<GitOutput>,
) -> Result<Vec<LineCount>, GitError> {
    let Some(snapshot) = snapshot.filter(|snapshot| !snapshot.truncated) else {
        return Ok(Vec::new());
    };
    let deadline = Instant::now() + limits.deadline;
    let (tracked_changes, untracked_files) = if staged {
        (snapshot.counts.index, 0)
    } else {
        (snapshot.counts.working_tree, snapshot.counts.untracked)
    };
    if tracked_changes + untracked_files > CHANGE_LIMIT {
        return Ok(Vec::new());
    }
    let mut counted = if tracked_changes > 0 {
        tracked(found, snapshot, staged, limits, output)?
    } else {
        Vec::new()
    };
    if untracked_files > 0 {
        untracked(found, snapshot, &limits.cancel, deadline, &mut counted)?;
    }
    Ok(counted)
}

/// What Git counts: from HEAD to the index, or from the index to the working tree. Renames follow
/// the user's configuration, as they do in the status. A conflict, which Git compares with one side
/// of it, is no change of either group, and a submodule's one line names a commit.
fn tracked(
    found: &Found,
    snapshot: &Snapshot,
    staged: bool,
    limits: &Limits,
    output: &Mutex<GitOutput>,
) -> Result<Vec<LineCount>, GitError> {
    let mut command = found.command(Access::Read, None);
    command.arg("diff");
    if staged {
        command.arg("--cached");
    }
    command.args([
        "--numstat",
        "-z",
        "--ignore-submodules=all",
        "--no-ext-diff",
        "--",
    ]);
    let ran = runner::run(command, Vec::new(), limits, output)?.checked(Classifier::General)?;
    let conflicts = snapshot
        .entries
        .iter()
        .filter(|entry| entry.kind == EntryKind::Unmerged)
        .map(|entry| entry.path.as_slice())
        .collect::<HashSet<_>>();
    let mut fields = ran.stdout.split(|byte| *byte == 0);
    let mut counted = Vec::new();
    while let Some(field) = fields.next().filter(|field| !field.is_empty()) {
        let Some(entry) = numstat_entry(field, &mut fields) else {
            break;
        };
        if conflicts.contains(entry.path) {
            continue;
        }
        // Git counts no lines of a binary file.
        if let (Some(insertions), Some(deletions), Ok(relative)) = (
            entry.insertions,
            entry.deletions,
            std::str::from_utf8(entry.path),
        ) {
            counted.push(LineCount {
                path: native_paths::join(&found.toplevel, relative),
                insertions,
                deletions,
            });
        }
    }
    Ok(counted)
}

/// Adds the untracked files of `snapshot` that are text, in Git's order, until the deadline.
fn untracked(
    found: &Found,
    snapshot: &Snapshot,
    cancel: &AtomicBool,
    deadline: Instant,
    counted: &mut Vec<LineCount>,
) -> Result<(), GitError> {
    let mut left = BYTE_LIMIT;
    let files = snapshot
        .entries
        .iter()
        .filter(|entry| entry.kind == EntryKind::Untracked)
        .filter_map(|entry| std::str::from_utf8(&entry.path).ok());
    for relative in files {
        if cancel.load(Ordering::Acquire) {
            return Err(GitError::new(ErrorCode::Cancelled));
        }
        if Instant::now() >= deadline {
            break;
        }
        let path = native_paths::join(&found.toplevel, relative);
        // A file that is gone, cannot be read or does not fit shows no count.
        if let Ok(Some(insertions)) = lines(Path::new(&path), &mut left) {
            counted.push(LineCount {
                path,
                insertions,
                deletions: 0,
            });
        }
    }
    Ok(())
}

/// The lines of the text file at `path`, a last one without its break included, when all of it fits
/// what is `left` to read; none for anything else, a link and an untracked repository among them.
fn lines(path: &Path, left: &mut u64) -> io::Result<Option<u64>> {
    let metadata = fs::symlink_metadata(path)?;
    if !metadata.is_file() || metadata.len() > *left {
        return Ok(None);
    }
    // The file may grow while it is read.
    let mut file = File::open(path)?.take(*left);
    let mut buffer = vec![0; 64 * 1024];
    let (mut read, mut lines, mut last) = (0, 0, b'\n');
    loop {
        let count = match file.read(&mut buffer) {
            Ok(0) => break,
            Ok(count) => count,
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(error) => return Err(error),
        };
        let bytes = &buffer[..count];
        *left -= count as u64;
        if bytes[..count.min(BINARY_PROBE.saturating_sub(read))].contains(&0) {
            return Ok(None);
        }
        read += count;
        lines += bytes.iter().filter(|byte| **byte == b'\n').count() as u64;
        last = bytes[count - 1];
    }
    Ok(Some(lines + u64::from(last != b'\n')))
}
