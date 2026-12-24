//! Counts the lines a checkout's uncommitted changes add and remove: tracked changes from Git's own
//! short statistics against `HEAD`, and the files Git lists as untracked by their lines, within one
//! count's time and byte bounds. A surprise, a failure or an overrun leaves the count unknown, never
//! partial. The listing that names the changed files also names the branch and what a count passes
//! over.

use super::{
    JobOutcome, LineChanges, OwnerReport, Stage, StageOutput, StageRun, TestHooks,
    checkouts::{Apart, Changes},
    owner_report, read_command, run_stage,
};
use std::{
    ffi::{OsStr, OsString},
    fs::{self, File, OpenOptions},
    io::{self, Read},
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};

/// The longest one count may take with its listing, within its job's own deadline.
pub(super) const BUDGET: Duration = Duration::from_secs(1);
/// The most bytes one count reads of Git's output: what is changed, untracked or ignored in a large
/// checkout takes some megabytes.
const MAXIMUM_LISTED_BYTES: usize = 16 * 1024 * 1024;
/// The most bytes of listed files one count reads.
const MAXIMUM_COUNTED_BYTES: usize = 16 * 1024 * 1024;
/// Git's own binary test: a NUL among a file's first 8000 bytes.
const BINARY_PROBE_BYTES: usize = 8000;
const READ_BYTES: usize = 64 * 1024;
/// Up to these bounds `git diff-index` compares only the changed tracked paths by name; beyond
/// them, every tracked file.
const MAXIMUM_NAMED_PATHS: usize = 256;
const MAXIMUM_NAMED_PATH_BYTES: usize = 16 * 1024;

/// Git in one checkout, for one job.
pub(super) struct Git<'a> {
    pub(super) root: &'a Path,
    pub(super) cancel: &'a AtomicBool,
    pub(super) hooks: Option<&'a TestHooks>,
}

impl Git<'_> {
    pub(super) fn run(
        &self,
        stage: Stage,
        args: impl IntoIterator<Item = impl Into<OsString>>,
        deadline: Instant,
        output: &mut StageOutput<'_>,
    ) -> StageRun {
        let command = read_command(self.root, args);
        run_stage(&command, stage, self.cancel, deadline, output, self.hooks)
    }
}

/// Why a count gives no lines.
pub(super) enum Short {
    /// They are unknown: Git refused or answered unexpectedly, a file could not be read, or the
    /// count ran out of time or bytes.
    Without(Changes),
    /// The job ends with this report: cancelled, or with a Git start whose end is unproven.
    Ended(Box<OwnerReport>),
}

/// Lists the branch, the changed tracked paths, the untracked files and what is ignored, in the
/// form [`Listing::parse`] reads.
pub(super) fn list(git: &Git<'_>, budget: Instant) -> Result<Vec<u8>, Short> {
    let args = [
        "status",
        "--porcelain=v2",
        "--branch",
        "-z",
        "--no-renames",
        "--untracked-files=all",
        "--ignored=matching",
        "--ignore-submodules=all",
    ];
    start(git, args, budget)
}

/// Counts the lines of the listed changes. Before the first commit every tracked file is added,
/// whole.
pub(super) fn count(
    git: &Git<'_>,
    listing: &Listing<'_>,
    budget: Instant,
) -> Result<LineChanges, Short> {
    let unknown = || Short::Without(Changes::Unknown);
    let mut files = listing.untracked.clone();
    let (mut added, mut removed) = (0, 0);
    if listing.unborn() {
        files.extend(&listing.tracked);
    } else if !listing.tracked.is_empty() {
        let statistics = start(git, difference(&listing.tracked), budget)?;
        (added, removed) = shortstat(&statistics).ok_or_else(unknown)?;
    }
    let lines = match count_lines(git.root, files, budget, git.cancel) {
        Ok(lines) => lines,
        Err(Stop::Unknown) => return Err(unknown()),
        Err(Stop::Overran) => return Err(Short::Without(Changes::Overran)),
        Err(Stop::Cancelled) => {
            return Err(Short::Ended(Box::new(owner_report(JobOutcome::Cancelled))));
        }
    };
    let added = added
        .checked_add(lines)
        .and_then(|added| u32::try_from(added).ok());
    added
        .zip(u32::try_from(removed).ok())
        .map(|(added, removed)| LineChanges { added, removed })
        .ok_or_else(unknown)
}

/// The short statistics of the tracked changes against `HEAD`. Plumbing, unlike `git diff`, never
/// writes the index.
fn difference(tracked: &[&[u8]]) -> Vec<OsString> {
    [
        "diff-index",
        "--shortstat",
        "-M",
        "--no-ext-diff",
        "--no-textconv",
        "--ignore-submodules=all",
        "HEAD",
        "--",
    ]
    .into_iter()
    .map(OsString::from)
    .chain(named(tracked).unwrap_or_default())
    .collect()
}

/// Runs one Git start of a count to its exit. It has its own output bound, and its diagnostics stay
/// out of the result.
fn start(
    git: &Git<'_>,
    args: impl IntoIterator<Item = impl Into<OsString>>,
    budget: Instant,
) -> Result<Vec<u8>, Short> {
    let (mut room, mut stderr) = (MAXIMUM_LISTED_BYTES, Vec::new());
    let mut output = StageOutput {
        room: &mut room,
        stderr: &mut stderr,
    };
    let report = match git.run(Stage::List, args, budget, &mut output) {
        StageRun::Exited {
            status_code: Some(0),
            stdout,
        } => return Ok(stdout),
        StageRun::Exited { .. } => return Err(Short::Without(Changes::Unknown)),
        StageRun::Ended(report) => report,
    };
    Err(match report.outcome {
        JobOutcome::Cancelled => Short::Ended(Box::new(report)),
        _ if !report.child_reaped => Short::Ended(Box::new(report)),
        JobOutcome::Timeout | JobOutcome::TooLarge { .. } => Short::Without(Changes::Overran),
        _ => Short::Without(Changes::Unknown),
    })
}

/// What `git status --porcelain=v2 -z --no-renames` lists, each path relative to the checkout.
#[derive(Debug, Default, Eq, PartialEq)]
pub(super) struct Listing<'a> {
    /// The branch headers.
    headers: Vec<&'a [u8]>,
    /// Changed tracked paths, submodules left out.
    tracked: Vec<&'a [u8]>,
    /// Untracked files, and folders that hold a repository of their own, which end in `/`.
    untracked: Vec<&'a [u8]>,
    /// Ignored files, and folders, which end in `/`.
    ignored: Vec<&'a [u8]>,
}

impl<'a> Listing<'a> {
    /// Reads the records; `None` for any that form does not write.
    pub(super) fn parse(stdout: &'a [u8]) -> Option<Self> {
        let mut listing = Self::default();
        let Some(records) = stdout.strip_suffix(b"\0") else {
            return stdout.is_empty().then_some(listing);
        };
        for record in records.split(|byte| *byte == 0) {
            // A path, the last field, may itself hold spaces.
            let fields = match record.first() {
                Some(b'1') => 9,
                Some(b'u') => 11,
                Some(b'?' | b'!') => 2,
                Some(b'#') => {
                    // The person's settings may add other headers, such as the stash.
                    if record.starts_with(b"# branch.") {
                        listing.headers.push(record);
                    }
                    continue;
                }
                _ => return None,
            };
            let parts: Vec<_> = record.splitn(fields, |byte| *byte == b' ').collect();
            let path = *parts.last()?;
            if parts.len() != fields || parts[0].len() != 1 || path.is_empty() {
                return None;
            }
            match parts[0] {
                b"?" => listing.untracked.push(path),
                b"!" => listing.ignored.push(path),
                _ if parts[2].first() == Some(&b'N') => listing.tracked.push(path),
                _ => {}
            }
        }
        Some(listing)
    }

    /// The branch headers as lines.
    pub(super) fn branch(&self) -> Vec<u8> {
        self.headers
            .iter()
            .flat_map(|header| [*header, b"\n"])
            .flatten()
            .copied()
            .collect()
    }

    /// Whether the branch has no commit yet, so there is no `HEAD` to compare with.
    fn unborn(&self) -> bool {
        self.headers.contains(&&b"# branch.oid (initial)"[..])
    }

    /// What no count depends on: ignored entries and repositories inside the checkout.
    pub(super) fn apart(&self) -> Apart {
        let folder = |path: &[u8]| path.ends_with(b"/");
        let named = |path: &'a [u8]| os_str(path.strip_suffix(b"/").unwrap_or(path));
        Apart::new(
            self.ignored
                .iter()
                .filter_map(|path| Some((Path::new(named(path)?), folder(path)))),
            self.untracked
                .iter()
                .filter(|path| folder(path))
                .filter_map(|path| named(path).map(Path::new)),
        )
    }
}

/// The insertions and deletions in `git diff-index --shortstat` output under `LC_ALL=C`: nothing
/// without changes, otherwise one line such as ` 2 files changed, 3 insertions(+), 1 deletion(-)`,
/// which leaves out a zero count when the other is not zero.
fn shortstat(stdout: &[u8]) -> Option<(usize, usize)> {
    if stdout.is_empty() {
        return Some((0, 0));
    }
    let line = std::str::from_utf8(stdout).ok()?.strip_suffix('\n')?;
    let mut parts = line.strip_prefix(' ')?.split(", ");
    let (files, changed) = parts.next()?.split_once(' ')?;
    files.parse::<usize>().ok()?;
    if !matches!(changed, "file changed" | "files changed") {
        return None;
    }
    let (mut insertions, mut deletions) = (None, None);
    for part in parts {
        let (count, kind) = part.split_once(' ')?;
        let count = count.parse::<usize>().ok()?;
        let slot = match kind {
            "insertion(+)" | "insertions(+)" => &mut insertions,
            "deletion(-)" | "deletions(-)" => &mut deletions,
            _ => return None,
        };
        if slot.replace(count).is_some() {
            return None;
        }
    }
    Some((insertions.unwrap_or(0), deletions.unwrap_or(0)))
}

/// `git diff-index` pathspecs that name exactly `paths` below the checkout; `None` when they are
/// too many to name, or one cannot be named.
fn named(paths: &[&[u8]]) -> Option<Vec<OsString>> {
    if paths.len() > MAXIMUM_NAMED_PATHS
        || paths.iter().map(|path| path.len()).sum::<usize>() > MAXIMUM_NAMED_PATH_BYTES
    {
        return None;
    }
    paths
        .iter()
        .map(|path| {
            let mut spec = OsString::from(":(top,literal)");
            spec.push(os_str(path)?);
            Some(spec)
        })
        .collect()
}

/// Why lines could not be counted.
#[derive(Debug, Eq, PartialEq)]
enum Stop {
    Unknown,
    Overran,
    Cancelled,
}

/// The lines of the files Git listed below `root`, counted as Git counts an added file: a last line
/// without a line feed still counts. A binary file counts nothing, as does a folder, which names a
/// nested repository, and a file gone since the listing; a symbolic link counts the one line of its
/// target and is never followed.
fn count_lines<'a>(
    root: &Path,
    paths: impl IntoIterator<Item = &'a [u8]>,
    deadline: Instant,
    cancel: &AtomicBool,
) -> Result<usize, Stop> {
    let mut budget = MAXIMUM_COUNTED_BYTES;
    let mut buffer = vec![0; READ_BYTES];
    let mut total = 0usize;
    for path in paths {
        if cancel.load(Ordering::Relaxed) {
            return Err(Stop::Cancelled);
        }
        if Instant::now() >= deadline {
            return Err(Stop::Overran);
        }
        if path.ends_with(b"/") {
            continue;
        }
        let file = resolve(root, path).ok_or(Stop::Unknown)?;
        let lines = file_lines(&file, &mut buffer, &mut budget, deadline, cancel)?;
        total = total.checked_add(lines).ok_or(Stop::Unknown)?;
    }
    Ok(total)
}

/// `root` extended by a `/`-separated path Git listed below it.
fn resolve(root: &Path, path: &[u8]) -> Option<PathBuf> {
    let mut file = root.to_path_buf();
    for part in path.split(|byte| *byte == b'/') {
        if matches!(part, b"" | b"." | b"..") {
            return None;
        }
        file.push(os_str(part)?);
    }
    Some(file)
}

#[cfg(unix)]
fn os_str(bytes: &[u8]) -> Option<&OsStr> {
    use std::os::unix::ffi::OsStrExt;
    Some(OsStr::from_bytes(bytes))
}

/// Git for Windows lists paths as UTF-8 with forward slashes.
#[cfg(windows)]
fn os_str(bytes: &[u8]) -> Option<&OsStr> {
    std::str::from_utf8(bytes)
        .ok()
        .filter(|text| !text.contains('\\'))
        .map(OsStr::new)
}

fn file_lines(
    path: &Path,
    buffer: &mut [u8],
    budget: &mut usize,
    deadline: Instant,
    cancel: &AtomicBool,
) -> Result<usize, Stop> {
    let gone = |error: io::Error| {
        if error.kind() == io::ErrorKind::NotFound {
            Ok(0)
        } else {
            Err(Stop::Unknown)
        }
    };
    let kind = match fs::symlink_metadata(path) {
        Ok(metadata) => metadata.file_type(),
        Err(error) => return gone(error),
    };
    if kind.is_symlink() {
        return Ok(1);
    }
    if !kind.is_file() {
        return Ok(0);
    }
    let mut file = match open(path) {
        Ok(file) => file,
        Err(error) => return gone(error),
    };
    // The name may have come to name something else since it was looked at.
    let size = match file.metadata() {
        Ok(metadata) if metadata.is_file() => usize::try_from(metadata.len()).unwrap_or(usize::MAX),
        Ok(_) => return Ok(0),
        Err(_) => return Err(Stop::Unknown),
    };
    let (mut read, mut lines, mut last) = (0usize, 0usize, None);
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Err(Stop::Cancelled);
        }
        if Instant::now() >= deadline {
            return Err(Stop::Overran);
        }
        let count = match file.read(buffer) {
            Ok(0) => break,
            Ok(count) => count,
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(_) => return Err(Stop::Unknown),
        };
        let chunk = &buffer[..count];
        if read < BINARY_PROBE_BYTES && chunk[..count.min(BINARY_PROBE_BYTES - read)].contains(&0) {
            return Ok(0);
        }
        *budget = budget.checked_sub(count).ok_or(Stop::Overran)?;
        read += count;
        // Once Git's binary test has passed, a text file longer than the bytes left overruns
        // before the rest of it is read.
        if read >= BINARY_PROBE_BYTES && size.saturating_sub(read) > *budget {
            return Err(Stop::Overran);
        }
        lines += chunk.iter().filter(|byte| **byte == b'\n').count();
        last = chunk.last().copied();
    }
    Ok(lines + usize::from(last.is_some_and(|byte| byte != b'\n')))
}

/// Opens a listed file without following a link the name became, and on Unix without waiting on a
/// FIFO it became, which would block until a writer came.
fn open(path: &Path) -> io::Result<File> {
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    {
        use nix::fcntl::OFlag;
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags((OFlag::O_NONBLOCK | OFlag::O_NOFOLLOW).bits());
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        options.custom_flags(winsafe::co::FILE_FLAG::OPEN_REPARSE_POINT.raw());
    }
    options.open(path)
}

#[cfg(test)]
mod tests;
