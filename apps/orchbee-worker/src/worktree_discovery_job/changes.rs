//! Counts the lines a checkout's uncommitted changes add and remove once a status job has read its
//! branch: tracked changes from Git's own short statistics against `HEAD`, and the files Git lists
//! as untracked by their lines, within one count's time and byte bounds. A surprise, a failure or an
//! overrun leaves the count unknown, never partial, and a folder whose count overran is not counted
//! again for a while. A count stands for later reads of its folder for a few seconds while the
//! status headers stay the same.

use super::{
    CommandSpec, JobOutcome, OwnerReport, Program, Stage, StageOutput, StageRun, TestHooks,
    owner_report, run_stage,
};
use std::{
    ffi::{OsStr, OsString},
    fs::{self, File, OpenOptions},
    io::{self, Read},
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex, MutexGuard, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

/// The longest one count may take, within its job's own deadline.
const COUNT_BUDGET: Duration = Duration::from_secs(1);
/// How long a count stands for later jobs that name the same folder while its status headers are
/// unchanged. Clients read every Workspace every few seconds, and a count costs several times the
/// status, so a folder is counted at most this often; a commit or a branch change counts at once.
const RECOUNT_AFTER: Duration = Duration::from_secs(10);
/// How long a folder whose count overran its bounds goes uncounted.
const REST_AFTER_OVERRUN: Duration = Duration::from_secs(60);
const MEMO_FOLDERS: usize = 64;
/// The most bytes of listed files one count reads.
const MAXIMUM_COUNTED_BYTES: usize = 16 * 1024 * 1024;
/// Git's own binary test: a NUL among a file's first 8000 bytes.
const BINARY_PROBE_BYTES: usize = 8000;
const READ_BYTES: usize = 64 * 1024;
/// Up to these bounds `git diff-index` compares only the changed tracked paths by name; beyond
/// them, every tracked file.
const MAXIMUM_NAMED_PATHS: usize = 256;
const MAXIMUM_NAMED_PATH_BYTES: usize = 16 * 1024;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct LineChanges {
    pub(crate) added: u32,
    pub(crate) removed: u32,
}

/// The counting part of a counted status job.
pub(super) struct Count {
    directory: PathBuf,
    memo: Arc<Mutex<Memo>>,
}

impl Count {
    pub(super) fn new(directory: &Path, memo: Arc<Mutex<Memo>>) -> Self {
        Self {
            directory: directory.to_owned(),
            memo,
        }
    }

    /// Lists the changed tracked paths and the untracked files that are not ignored, each path
    /// relative to the checkout and NUL-terminated.
    fn listing(&self) -> CommandSpec {
        self.git([
            "status",
            "--porcelain=v2",
            "-z",
            "--no-renames",
            "--untracked-files=all",
            "--ignore-submodules=all",
        ])
    }

    /// The short statistics of the tracked changes against `HEAD`. Plumbing, unlike `git diff`,
    /// never writes the index.
    fn difference(&self, tracked: &[&[u8]]) -> CommandSpec {
        let mut spec = self.git([
            "diff-index",
            "--shortstat",
            "-M",
            "--no-ext-diff",
            "--no-textconv",
            "--ignore-submodules=all",
            "HEAD",
            "--",
        ]);
        spec.args.extend(named(tracked).unwrap_or_default());
        spec
    }

    fn git<const N: usize>(&self, args: [&str; N]) -> CommandSpec {
        CommandSpec {
            git_context: Some((self.directory.clone(), false)),
            // Git can start clean filters, which may need the launcher's search path.
            program: Program::Exact(orchbee_git_process::GIT_PROGRAM.into()),
            args: [
                "-c",
                "core.fsmonitor=false",
                "-c",
                "core.untrackedCache=false",
            ]
            .into_iter()
            .chain(args)
            .map(OsString::from)
            .collect(),
        }
    }
}

/// What earlier counts leave for later ones, by the folder each job named.
#[derive(Default)]
pub(super) struct Memo {
    folders: Vec<Remembered>,
}

struct Remembered {
    directory: PathBuf,
    /// When the count began.
    at: Instant,
    count: Remembers,
}

enum Remembers {
    Counted {
        status: Vec<u8>,
        changes: Option<LineChanges>,
    },
    Overran,
}

/// What a counted job does after its status.
#[derive(Debug, Eq, PartialEq)]
enum Plan {
    Known(Option<LineChanges>),
    Count,
}

impl Memo {
    fn plan(&self, directory: &Path, status: &[u8], now: Instant) -> Plan {
        let Some(folder) = self
            .folders
            .iter()
            .find(|folder| folder.directory == directory)
        else {
            return Plan::Count;
        };
        let age = now.saturating_duration_since(folder.at);
        match &folder.count {
            Remembers::Overran if age < REST_AFTER_OVERRUN => Plan::Known(None),
            Remembers::Counted {
                status: counted,
                changes,
            } if age < RECOUNT_AFTER && counted == status => Plan::Known(*changes),
            Remembers::Overran | Remembers::Counted { .. } => Plan::Count,
        }
    }

    fn remember(&mut self, directory: &Path, at: Instant, count: Remembers) {
        self.folders.retain(|folder| folder.directory != directory);
        if self.folders.len() >= MEMO_FOLDERS
            && let Some(oldest) =
                (0..self.folders.len()).min_by_key(|&index| self.folders[index].at)
        {
            self.folders.swap_remove(oldest);
        }
        self.folders.push(Remembered {
            directory: directory.to_owned(),
            at,
            count,
        });
    }
}

fn lock(memo: &Mutex<Memo>) -> MutexGuard<'_, Memo> {
    memo.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Ends a counted status job whose status Git has read.
pub(super) fn run(
    count: &Count,
    status: Vec<u8>,
    stderr: Vec<u8>,
    cancel: &AtomicBool,
    deadline: Instant,
    hooks: Option<&TestHooks>,
) -> OwnerReport {
    let began = Instant::now();
    let plan = lock(&count.memo).plan(&count.directory, &status, began);
    let changes = match plan {
        Plan::Known(changes) => changes,
        Plan::Count => {
            let budget = deadline.min(began + COUNT_BUDGET);
            let (changes, overran) = match counted(count, &status, cancel, budget, hooks) {
                Counted::Lines(changes) => (Some(changes), false),
                Counted::Unknown => (None, false),
                Counted::Overran => (None, true),
                Counted::Ended(report) => return ended(*report, status, stderr),
            };
            let remembers = if overran {
                Remembers::Overran
            } else {
                Remembers::Counted {
                    status: status.clone(),
                    changes,
                }
            };
            lock(&count.memo).remember(&count.directory, began, remembers);
            changes
        }
    };
    owner_report(JobOutcome::StatusWithChangesCompleted {
        status,
        stderr,
        changes,
    })
}

/// A count that ends its job: cancelled, or with a Git start whose end is unproven. Once that start
/// is proven ended, the job still reports its status, without counts.
fn ended(mut report: OwnerReport, status: Vec<u8>, stderr: Vec<u8>) -> OwnerReport {
    if report.outcome != JobOutcome::Cancelled {
        report.outcome = JobOutcome::StatusWithChangesCompleted {
            status,
            stderr,
            changes: None,
        };
    }
    report
}

enum Counted {
    Lines(LineChanges),
    /// Git refused or answered unexpectedly, or a file could not be read.
    Unknown,
    /// The count ran out of time or bytes.
    Overran,
    Ended(Box<OwnerReport>),
}

fn counted(
    count: &Count,
    status: &[u8],
    cancel: &AtomicBool,
    budget: Instant,
    hooks: Option<&TestHooks>,
) -> Counted {
    // Counting has its own output bound, and its diagnostics stay out of the status result.
    let (mut stdout_total, mut stderr) = (0, Vec::new());
    let mut output = StageOutput {
        stdout_total: &mut stdout_total,
        stderr: &mut stderr,
    };
    let listing = match git(&count.listing(), cancel, budget, &mut output, hooks) {
        Ok(listing) => listing,
        Err(end) => return end,
    };
    let Some(entries) = entries(&listing) else {
        return Counted::Unknown;
    };
    let born = !unborn(status);
    let (mut added, mut removed) = (0, 0);
    if born && !entries.tracked.is_empty() {
        let difference = count.difference(&entries.tracked);
        let statistics = match git(&difference, cancel, budget, &mut output, hooks) {
            Ok(statistics) => statistics,
            Err(end) => return end,
        };
        let Some(counts) = shortstat(&statistics) else {
            return Counted::Unknown;
        };
        (added, removed) = counts;
    }
    let Some(root) = checkout_root(&count.directory) else {
        return Counted::Unknown;
    };
    // Before the first commit every tracked file is added, whole.
    let tracked: &[&[u8]] = if born { &[] } else { &entries.tracked };
    let files = entries.untracked.iter().chain(tracked).copied();
    let lines = match count_lines(&root, files, budget, cancel) {
        Ok(lines) => lines,
        Err(Stop::Unknown) => return Counted::Unknown,
        Err(Stop::Overran) => return Counted::Overran,
        Err(Stop::Cancelled) => {
            return Counted::Ended(Box::new(owner_report(JobOutcome::Cancelled)));
        }
    };
    match added
        .checked_add(lines)
        .and_then(|added| u32::try_from(added).ok())
        .zip(u32::try_from(removed).ok())
    {
        Some((added, removed)) => Counted::Lines(LineChanges { added, removed }),
        None => Counted::Unknown,
    }
}

/// Runs one counting Git start to its exit.
fn git(
    spec: &CommandSpec,
    cancel: &AtomicBool,
    budget: Instant,
    output: &mut StageOutput<'_>,
    hooks: Option<&TestHooks>,
) -> Result<Vec<u8>, Counted> {
    match run_stage(spec, Stage::List, cancel, budget, output, hooks) {
        StageRun::Exited {
            status_code: Some(0),
            stdout,
        } => Ok(stdout),
        StageRun::Exited { .. } => Err(Counted::Unknown),
        StageRun::Ended(report) if !report.child_reaped => Err(Counted::Ended(Box::new(report))),
        StageRun::Ended(report) => Err(match report.outcome {
            JobOutcome::Cancelled => Counted::Ended(Box::new(report)),
            JobOutcome::Timeout | JobOutcome::TooLarge { .. } => Counted::Overran,
            _ => Counted::Unknown,
        }),
    }
}

/// Whether status headers name an unborn branch, which has no `HEAD` to compare against.
fn unborn(status: &[u8]) -> bool {
    status
        .split(|byte| *byte == b'\n')
        .any(|line| line == b"# branch.oid (initial)")
}

#[derive(Debug, Default, Eq, PartialEq)]
struct Entries<'a> {
    /// Changed tracked paths, submodules left out.
    tracked: Vec<&'a [u8]>,
    untracked: Vec<&'a [u8]>,
}

/// The paths in `git status --porcelain=v2 -z --no-renames` records without headers, relative to
/// the checkout; `None` for any record that form does not write.
fn entries(stdout: &[u8]) -> Option<Entries<'_>> {
    let mut entries = Entries::default();
    let Some(records) = stdout.strip_suffix(b"\0") else {
        return stdout.is_empty().then_some(entries);
    };
    for record in records.split(|byte| *byte == 0) {
        // A path, the last field, may itself hold spaces.
        let fields = match record.first() {
            Some(b'1') => 9,
            Some(b'u') => 11,
            Some(b'?') => 2,
            _ => return None,
        };
        let parts: Vec<_> = record.splitn(fields, |byte| *byte == b' ').collect();
        let path = *parts.last()?;
        if parts.len() != fields || parts[0].len() != 1 || path.is_empty() {
            return None;
        }
        if fields == 2 {
            entries.untracked.push(path);
        } else if parts[2].first() == Some(&b'N') {
            entries.tracked.push(path);
        }
    }
    Some(entries)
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

/// The checkout that holds `directory` as Git finds it: the nearest folder holding a `.git` entry,
/// from `directory` as the filesystem resolves it.
fn checkout_root(directory: &Path) -> Option<PathBuf> {
    let canonical = crate::git_repository::canonical_path(directory).ok()?;
    Path::new(canonical.as_str())
        .ancestors()
        .find(|folder| folder.join(".git").exists())
        .map(Path::to_path_buf)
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
