//! `git.show`: a file's content at `HEAD`, in the index, on a side of a conflict or at a commit, as
//! VS Code's Git extension reads it with `git show --textconv`, served through the read transfer the
//! file engine opened.
//! Each show asks which blob the reference names and keeps content by repository, path and that
//! blob, so a reference that moved never answers with its old content. One command names the blob
//! and reads it, since starting a command takes most of a show. Content stays for 3 minutes after
//! its last read ends, swept every 5 minutes, and at most 64 MiB stays in all.
//! Content past the Client's limit is `too-large`, and a version without the path is `not-found`.
//!
//! A version that has a submodule at the path reads as the line `git diff` prints for the commit it
//! names. A submodule's change reads as the text of its diff, which no blob holds, so none is kept.
//!
//! A repository its Workspace does not display is read for a file the connection opened alone, and
//! runs nothing it configures: its blobs read as Git stores them, and a submodule's change as none.

use super::{
    command::{self, Access},
    discovery::Found,
    errors::{Classifier, GitError},
    output::GitOutput,
    ports::{Content, ShowRead},
    runner::{self, Flow, Limits},
};
use orchbee_files_protocol::ErrorCode;
use std::{
    collections::HashMap,
    process::Command,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};

/// The most content kept in all, in bytes.
const KEPT_BYTES: usize = 64 * 1024 * 1024;
/// How long content stays after its last read ends.
const KEPT_FOR: Duration = Duration::from_secs(3 * 60);
/// How often content that outlived its stay is dropped.
pub(super) const SWEEP_EVERY: Duration = Duration::from_secs(5 * 60);
/// The deadline of each of a show's commands.
const DEADLINE: Duration = Duration::from_secs(30);
/// The most the line takes in which Git tells the object it read: its name, its type and its size.
const OBJECT_LINE: usize = 256;

/// The version of a file a show reads.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum Reference {
    Head,
    Index,
    Base,
    Ours,
    Theirs,
    /// A full object name.
    Commit(String),
    /// A submodule's staged change.
    SubmoduleIndex,
    /// A submodule's change that is not staged.
    SubmoduleWorktree,
}

/// Where Git finds a version of a path.
enum Place<'a> {
    Tree(&'a str),
    /// A stage of the index, always named, so a path that starts with a digit and a colon is never
    /// read as one.
    Stage(u8),
    /// The diff of a submodule's change.
    Diff {
        staged: bool,
    },
}

impl Reference {
    fn place(&self) -> Place<'_> {
        match self {
            Self::Head => Place::Tree("HEAD"),
            Self::Index => Place::Stage(0),
            Self::Base => Place::Stage(1),
            Self::Ours => Place::Stage(2),
            Self::Theirs => Place::Stage(3),
            Self::Commit(commit) => Place::Tree(commit),
            Self::SubmoduleIndex => Place::Diff { staged: true },
            Self::SubmoduleWorktree => Place::Diff { staged: false },
        }
    }
}

/// The repository a show reads.
pub(super) struct Source<'a> {
    pub(super) found: &'a Found,
    /// Whether its Workspace displays it. Nobody agreed to run what any other repository configures.
    pub(super) displayed: bool,
}

impl Source<'_> {
    fn command(&self) -> Command {
        let mut command = self.found.command(Access::Read, None);
        if !self.displayed {
            // Reading the index asks the monitor it was written with, and a blob that a partial
            // clone lacks is fetched, both by programs the repository may name.
            command
                .args(["-c", "core.fsmonitor=false"])
                .env("GIT_ALLOW_PROTOCOL", "none");
        }
        command
    }
}

/// Serves `path`'s content in `reference` through `read`, from `shows` or from Git.
pub(super) fn serve(
    source: &Source<'_>,
    reference: &Reference,
    path: &str,
    shows: &Mutex<Shows>,
    read: Box<dyn ShowRead>,
    output: &Mutex<GitOutput>,
) {
    let limits = Limits::new("show", DEADLINE, read.cancellation());
    match content(
        source,
        reference,
        path,
        shows,
        read.limit(),
        &limits,
        output,
    ) {
        Ok(content) => read.supply(content),
        Err(error) => fail(read, error),
    }
}

/// Answers `read` with `error`.
pub(super) fn fail(read: Box<dyn ShowRead>, error: GitError) {
    read.fail(error.into_wire());
}

/// `path`'s content in `reference`, at most `limit` bytes of it.
///
/// # Errors
///
/// `outside-scope` for a path outside the repository, `not-found` when the version has no such
/// path, `too-large` past `limit`, or how Git failed.
pub(super) fn content(
    source: &Source<'_>,
    reference: &Reference,
    path: &str,
    shows: &Mutex<Shows>,
    limit: u64,
    limits: &Limits,
    output: &Mutex<GitOutput>,
) -> Result<Content, GitError> {
    let relative = source.found.relative(path)?;
    let place = reference.place();
    let object = match place {
        Place::Tree(tree) => format!("{tree}:{relative}"),
        Place::Stage(stage) => format!(":{stage}:{relative}"),
        Place::Diff { .. } if !source.displayed => {
            return Err(GitError::new(ErrorCode::NotFound));
        }
        Place::Diff { staged } => {
            return submodule_diff(source, staged, &relative, limit, limits, output);
        }
    };
    if let Some(content) = blob(source, &object, &relative, shows, limit, limits, output)? {
        return Ok(content);
    }
    let mut command = source.command();
    command
        .args(["rev-parse", "--verify", "--quiet"])
        .arg(object);
    let named = runner::run(command, Vec::new(), limits, output)?;
    // `--quiet` turns a name that resolves to nothing into exit status 1 without a message.
    if named.exited_with(1) {
        return Err(GitError::new(ErrorCode::NotFound));
    }
    let named = named.checked(Classifier::General)?;
    let blob = String::from_utf8_lossy(&named.stdout).trim().to_owned();
    if !command::is_object_name(&blob) {
        return Err(GitError::new(ErrorCode::Failed));
    }
    let key = Key {
        repository: source.found.toplevel.clone(),
        path: relative,
        blob,
        converted: source.displayed,
    };
    if let Some(kept) = lock(shows).get(&key) {
        return within(kept, limit);
    }
    // The blob is read by its name with the path beside it, as `git show --textconv` reads
    // `<ref>:<path>`, so a reference that moves meanwhile cannot change what is kept for it.
    let mut command = source.command();
    command.arg("cat-file");
    if source.displayed {
        command
            .arg("--textconv")
            .arg(format!("--path={}", key.path));
    } else {
        command.arg("blob");
    }
    command.arg(&key.blob);
    let bytes = match bounded(command, limit, limits, output) {
        Ok(bytes) => bytes,
        // A submodule's commit is an object of its own repository, not of this one.
        Err(error) => submodule_commit(source, &place, &key, limits, output).ok_or(error)?,
    };
    Ok(lock(shows).insert(key, bytes))
}

/// The content of the blob `object` names, which is at `relative`, or what is kept of it; none where
/// the commands that take it apart can tell more: a name of no blob, a path that `--batch` would end
/// at its whitespace, and a command that failed.
fn blob(
    source: &Source<'_>,
    object: &str,
    relative: &str,
    shows: &Mutex<Shows>,
    limit: u64,
    limits: &Limits,
    output: &Mutex<GitOutput>,
) -> Result<Option<Content>, GitError> {
    if relative.contains(char::is_whitespace) {
        return Ok(None);
    }
    let mut command = source.command();
    command.args(["cat-file", "--batch"]);
    let input = if source.displayed {
        command.arg("--textconv");
        format!("{object} {relative}\n")
    } else {
        format!("{object}\n")
    };
    let mut line = Vec::new();
    let mut key = None;
    let mut kept = None;
    let mut bytes = Vec::new();
    let mut over = false;
    let ran = runner::stream(command, input.into_bytes(), limits, output, |mut piece| {
        if key.is_none() {
            let end = piece.iter().position(|byte| *byte == b'\n');
            let (told, rest) = piece.split_at(end.unwrap_or(piece.len()));
            line.extend_from_slice(told);
            if end.is_none() && line.len() <= OBJECT_LINE {
                return Flow::More;
            }
            let Some(name) = blob_name(&line) else {
                return Flow::Enough;
            };
            let named = Key {
                repository: source.found.toplevel.clone(),
                path: relative.to_owned(),
                blob: name,
                converted: source.displayed,
            };
            kept = lock(shows).get(&named);
            key = Some(named);
            if kept.is_some() {
                return Flow::Enough;
            }
            piece = rest.get(1..).unwrap_or_default();
        }
        // Git ends the content with a line feed of its own.
        if (bytes.len() + piece.len()) as u64 > limit.saturating_add(1) {
            over = true;
            return Flow::Enough;
        }
        bytes.extend_from_slice(piece);
        Flow::More
    })?;
    if let Some(kept) = kept {
        return within(kept, limit).map(Some);
    }
    let Some(key) = key else {
        return Ok(None);
    };
    if over {
        return Err(GitError::new(ErrorCode::TooLarge));
    }
    if ran.checked(Classifier::General).is_err() || bytes.pop() != Some(b'\n') {
        return Ok(None);
    }
    Ok(Some(lock(shows).insert(key, bytes)))
}

/// The name of the blob that `line` tells of; none where it tells of anything else.
fn blob_name(line: &[u8]) -> Option<String> {
    let mut words = std::str::from_utf8(line).ok()?.split(' ');
    let name = words.next().filter(|name| command::is_object_name(name))?;
    (words.next() == Some("blob")).then(|| name.to_owned())
}

/// `content`, unless it is larger than `limit`.
fn within(content: Content, limit: u64) -> Result<Content, GitError> {
    if (*content).as_ref().len() as u64 > limit {
        return Err(GitError::new(ErrorCode::TooLarge));
    }
    Ok(content)
}

/// What `command` wrote, at most `limit` bytes of it.
fn bounded(
    command: Command,
    limit: u64,
    limits: &Limits,
    output: &Mutex<GitOutput>,
) -> Result<Vec<u8>, GitError> {
    let mut bytes = Vec::new();
    let mut over = false;
    let ran = runner::stream(command, Vec::new(), limits, output, |piece| {
        if (bytes.len() + piece.len()) as u64 > limit {
            over = true;
            return Flow::Enough;
        }
        bytes.extend_from_slice(piece);
        Flow::More
    })?;
    if over {
        return Err(GitError::new(ErrorCode::TooLarge));
    }
    ran.checked(Classifier::General)?;
    Ok(bytes)
}

/// The line `git diff` prints for the commit a submodule is at, where `key`'s object is one.
fn submodule_commit(
    source: &Source<'_>,
    place: &Place<'_>,
    key: &Key,
    limits: &Limits,
    output: &Mutex<GitOutput>,
) -> Option<Vec<u8>> {
    let mut command = source.command();
    command.arg("--literal-pathspecs");
    match place {
        Place::Tree(tree) => command.args(["ls-tree", tree]),
        Place::Stage(_) | Place::Diff { .. } => command.args(["ls-files", "--stage"]),
    };
    command.arg("--").arg(&key.path);
    let listed = runner::run(command, Vec::new(), limits, output).ok()?;
    String::from_utf8_lossy(&listed.stdout)
        .lines()
        .any(|entry| entry.starts_with("160000 ") && entry.contains(&key.blob))
        .then(|| format!("Subproject commit {}\n", key.blob).into_bytes())
}

/// The diff of a submodule's change as Git prints it, as VS Code's Git extension reads it.
fn submodule_diff(
    source: &Source<'_>,
    staged: bool,
    relative: &str,
    limit: u64,
    limits: &Limits,
    output: &Mutex<GitOutput>,
) -> Result<Content, GitError> {
    let mut command = source.command();
    command.args(["--literal-pathspecs", "diff", "--no-ext-diff", "--no-color"]);
    if staged {
        command.arg("--cached");
    }
    command.arg("--").arg(relative);
    let bytes = bounded(command, limit, limits, output)?;
    Ok(Arc::new(bytes))
}

/// Content is kept by repository, path below it, the blob a reference named, and whether the
/// repository's textconv made it.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
struct Key {
    repository: String,
    path: String,
    blob: String,
    converted: bool,
}

/// One version's content and when its last read ended.
struct Kept {
    bytes: Vec<u8>,
    ended: Mutex<Option<Instant>>,
}

/// What a read holds of kept content; its drop is the read's end, from which the stay counts.
struct Lease(Arc<Kept>);

impl AsRef<[u8]> for Lease {
    fn as_ref(&self) -> &[u8] {
        &self.0.bytes
    }
}

impl Drop for Lease {
    fn drop(&mut self) {
        *lock(&self.0.ended) = Some(Instant::now());
    }
}

/// The content `git.show` keeps. Content a read holds is never dropped; the bound makes room by
/// dropping the content whose last read ended longest ago, and content that cannot fit is served
/// without being kept.
pub(super) struct Shows {
    kept: HashMap<Key, Arc<Kept>>,
    bytes: usize,
    capacity: usize,
}

impl Shows {
    pub(super) fn new() -> Self {
        Self::with_capacity(KEPT_BYTES)
    }

    fn with_capacity(capacity: usize) -> Self {
        Self {
            kept: HashMap::new(),
            bytes: 0,
            capacity,
        }
    }

    fn get(&self, key: &Key) -> Option<Content> {
        self.kept.get(key).map(lease)
    }

    /// Keeps `bytes` under `key` when they fit, and returns them for a read; content another
    /// show kept under `key` meanwhile is returned instead.
    fn insert(&mut self, key: Key, bytes: Vec<u8>) -> Content {
        if let Some(kept) = self.kept.get(&key) {
            return lease(kept);
        }
        let size = bytes.len();
        let kept = Arc::new(Kept {
            bytes,
            ended: Mutex::new(None),
        });
        if self.make_room(size) {
            self.bytes += size;
            self.kept.insert(key, Arc::clone(&kept));
        }
        lease(&kept)
    }

    /// Drops content no read holds, the longest ended first, until `size` more bytes fit; false,
    /// with nothing dropped, when they cannot.
    fn make_room(&mut self, size: usize) -> bool {
        let mut idle = self
            .kept
            .iter()
            .filter(|(_, kept)| Arc::strong_count(kept) == 1)
            .map(|(key, kept)| (*lock(&kept.ended), kept.bytes.len(), key.clone()))
            .collect::<Vec<_>>();
        let freeable = idle.iter().map(|(_, bytes, _)| bytes).sum::<usize>();
        if (self.bytes - freeable).saturating_add(size) > self.capacity {
            return false;
        }
        idle.sort_by_key(|(ended, _, _)| *ended);
        let mut idle = idle.into_iter();
        while self.bytes + size > self.capacity {
            let Some((_, bytes, key)) = idle.next() else {
                break;
            };
            self.kept.remove(&key);
            self.bytes -= bytes;
        }
        true
    }

    /// Drops the content no read holds whose last read ended at least 3 minutes before `now`.
    pub(super) fn sweep(&mut self, now: Instant) {
        self.kept.retain(|_, kept| {
            Arc::strong_count(kept) > 1
                || lock(&kept.ended)
                    .is_some_and(|ended| now.saturating_duration_since(ended) < KEPT_FOR)
        });
        self.bytes = self.kept.values().map(|kept| kept.bytes.len()).sum();
    }
}

fn lease(kept: &Arc<Kept>) -> Content {
    Arc::new(Lease(Arc::clone(kept)))
}

/// A panic ends the process, so a poisoned lock is never observed.
pub(super) fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

#[cfg(test)]
mod tests;
