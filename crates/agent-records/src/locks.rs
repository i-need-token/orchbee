//! The files Agents hold open for the conversations they are in, mostly a lock `<id>.lock` each in one
//! folder of the Agent's, and which of them a run's own processes hold.
//!
//! macOS and Linux name the files a process holds open. Windows names the processes that hold a
//! file, one file at a time, so there only the locks another handle holds locked now are asked
//! about, each once for as long as the answer stands.

#[cfg(unix)]
use crate::files::holds_open;
use crate::{
    RunAnchor,
    files::{listed, modified},
    is_conversation_id,
    run::identity,
};
use std::{
    cmp::Reverse,
    collections::HashMap,
    path::{Path, PathBuf},
};
#[cfg(windows)]
use std::{
    collections::BTreeMap,
    sync::{Mutex, PoisonError},
    time::{Duration, Instant},
};

#[cfg(all(test, windows))]
mod tests;

/// The locks of one Agent, those made last, that are looked at: a person returns to one of the
/// latest conversations.
const MAXIMUM_LOCKS: usize = 256;
/// The most files of one Agent held at once whose holders Windows is asked for.
#[cfg(windows)]
const MAXIMUM_HELD: usize = 32;
/// How long one read goes on asking Windows; the next one asks for the rest.
#[cfg(windows)]
const ASKING_BUDGET: Duration = Duration::from_secs(2);

/// The conversations whose lock in `folder` a process holds now, each with when the
/// lock was made in Unix milliseconds: no Agent writes one. macOS and Linux cannot tell a held lock
/// from one a crash left behind without taking it, which the Agent could meet, so there every lock
/// counts.
pub(crate) fn open(folder: &Path) -> HashMap<String, u64> {
    locks([folder], ".lock")
        .into_iter()
        .filter(|(_, id, _)| is_conversation_id(id))
        .map(|(made, id, _)| (id, made))
        .collect()
}

/// The locks `<id>` and `ending` in `folders` that a process holds now, as [`open`] tells them, each
/// with when it was made and its file.
pub(crate) fn locks<'a>(
    folders: impl IntoIterator<Item = &'a Path>,
    ending: &str,
) -> Vec<(u64, String, PathBuf)> {
    let mut locks: Vec<_> = (folders.into_iter())
        .flat_map(listed)
        .filter_map(|(name, file, metadata)| {
            let id = name.strip_suffix(ending)?;
            let lock = metadata.is_file() && identity(id);
            lock.then_some((modified(&metadata)?, id.to_owned(), file))
        })
        .collect();
    locks.sort_unstable_by_key(|(made, _, _)| Reverse(*made));
    locks.truncate(MAXIMUM_LOCKS);
    #[cfg(windows)]
    locks.retain(|(_, _, file)| locked(file));
    locks
}

/// The conversations `wanted` admits whose lock in `folder` one of `processes`
/// holds open: none when no process's open files could be read.
#[cfg(unix)]
pub(crate) fn held(
    folder: &Path,
    processes: &[RunAnchor],
    wanted: impl Fn(&str) -> bool,
) -> Option<Vec<String>> {
    let mut read = false;
    let mut held = Vec::new();
    for process in processes {
        let Some(names) =
            orchbee_local_runtime::open_files_in((process.pid, process.created), folder)
        else {
            continue;
        };
        read = true;
        held.extend(names.iter().filter_map(|name| {
            let id = name.to_str()?.strip_suffix(".lock")?;
            (is_conversation_id(id) && wanted(id)).then(|| id.to_owned())
        }));
    }
    read.then_some(held)
}

/// The conversations `wanted` admits whose lock in `folder` one of `processes`
/// holds open, as [`holding`] tells them.
#[cfg(windows)]
pub(crate) fn held(
    folder: &Path,
    processes: &[RunAnchor],
    wanted: impl Fn(&str) -> bool,
) -> Option<Vec<String>> {
    let files = (locks([folder], ".lock").into_iter())
        .filter(|(_, id, _)| is_conversation_id(id) && wanted(id))
        .map(|(_, _, file)| file)
        .collect();
    let held = holding(folder, files, processes)?;
    let ids = held.iter().filter_map(|file| file.file_stem()?.to_str());
    Some(ids.map(str::to_owned).collect())
}

/// Which of `files`, which lie beneath `root`, one of `processes` holds open: none when no process's
/// open files could be read.
#[cfg(unix)]
pub(crate) fn holding(
    root: &Path,
    mut files: Vec<PathBuf>,
    processes: &[RunAnchor],
) -> Option<Vec<PathBuf>> {
    let mut open = processes
        .iter()
        .filter_map(|process| {
            orchbee_local_runtime::open_files_beneath((process.pid, process.created), root)
        })
        .peekable();
    open.peek()?;
    let open: Vec<PathBuf> = open.flatten().collect();
    files.retain(|file| {
        let relative = file.strip_prefix(root);
        relative.is_ok_and(|relative| open.iter().any(|held| held == relative))
    });
    Some(files)
}

/// Which of `files`, which lie beneath `root` and are held open now, one of `processes` holds: none
/// when Windows cannot name the holders within [`ASKING_BUDGET`], or of more than [`MAXIMUM_HELD`].
#[cfg(windows)]
pub(crate) fn holding(
    root: &Path,
    mut files: Vec<PathBuf>,
    processes: &[RunAnchor],
) -> Option<Vec<PathBuf>> {
    if files.len() > MAXIMUM_HELD {
        return None;
    }
    let until = Instant::now() + ASKING_BUDGET;
    // The answers hold no invariant a panicking holder could break, so a poisoned lock is reused.
    let mut holders = HOLDERS.lock().unwrap_or_else(PoisonError::into_inner);
    holders.learn(
        root,
        &files,
        |process| orchbee_local_runtime::live_process(process.0) == Some(process),
        |file| {
            (Instant::now() < until)
                .then(|| orchbee_local_runtime::file_holders(file))
                .flatten()
        },
    )?;
    files.retain(|file| {
        (processes.iter()).any(|process| holders.holds((process.pid, process.created), file))
    });
    Some(files)
}

/// Which of `files`, which lie beneath `root`, one of `processes` has open to write, as [`holding`]
/// tells it: none when no process's open files could be read.
pub(crate) fn writing(
    root: &Path,
    files: Vec<PathBuf>,
    processes: &[RunAnchor],
) -> Option<Vec<PathBuf>> {
    #[cfg(windows)]
    let files = files.into_iter().filter(|file| written(file)).collect();
    holding(root, files, processes)
}

/// Whether a process holds `file` locked now: macOS and Linux tell it only of the processes `among`.
#[cfg(unix)]
pub(crate) fn taken(file: &Path, among: &[RunAnchor]) -> bool {
    among.iter().any(|process| holds_open(*process, file))
}

/// Whether a process holds `file` locked now, be it one of `among` or not.
#[cfg(windows)]
pub(crate) fn taken(file: &Path, _among: &[RunAnchor]) -> bool {
    locked(file)
}

/// A process by its ID and creation time.
#[cfg(windows)]
type Process = (u32, u64);

/// The processes Windows named for each lock held now. Naming one file's holders takes Windows
/// tens of milliseconds of processor time, and a conversation stream reads every second, so an
/// answer stands while its lock stays held and its holders live and take no other lock: a process
/// that takes another may have left the first, which a third can hold by then.
#[cfg(windows)]
struct Holders(BTreeMap<PathBuf, Vec<Process>>);

#[cfg(windows)]
static HOLDERS: Mutex<Holders> = Mutex::new(Holders(BTreeMap::new()));

#[cfg(windows)]
impl Holders {
    /// Learns the holders of `files`, those beneath `root` held now, from `holders_of` where no
    /// answer stands. Once it names none, what was learned until then is kept for the next read.
    fn learn(
        &mut self,
        root: &Path,
        files: &[PathBuf],
        alive: impl Fn(Process) -> bool,
        holders_of: impl Fn(&Path) -> Option<Vec<Process>>,
    ) -> Option<()> {
        self.0.retain(|file, holders| {
            !file.starts_with(root)
                || (files.contains(file)
                    && !holders.is_empty()
                    && holders.iter().all(|holder| alive(*holder)))
        });
        let mut asked = BTreeMap::new();
        let all = loop {
            let unknown = files
                .iter()
                .find(|file| !self.0.contains_key(*file) && !asked.contains_key(*file));
            let Some(file) = unknown else {
                break true;
            };
            let Some(holders) = holders_of(file) else {
                break false;
            };
            self.0
                .retain(|_, others| !others.iter().any(|other| holders.contains(other)));
            asked.insert(file.clone(), holders);
        };
        self.0.extend(asked);
        all.then_some(())
    }

    /// Whether `process` held `file` when Windows was last asked.
    fn holds(&self, process: Process, file: &Path) -> bool {
        self.0
            .get(file)
            .is_some_and(|holders| holders.contains(&process))
    }
}

/// Whether a process has `file` open to write, as Windows then refuses to open it without sharing
/// that.
#[cfg(windows)]
fn written(file: &Path) -> bool {
    use std::os::windows::fs::OpenOptionsExt;
    /// `FILE_SHARE_READ | FILE_SHARE_DELETE`.
    const SHARE_ALL_BUT_WRITING: u32 = 0x5;
    /// `ERROR_SHARING_VIOLATION`.
    const SHARING_VIOLATION: i32 = 32;
    std::fs::OpenOptions::new()
        .read(true)
        .share_mode(SHARE_ALL_BUT_WRITING)
        .open(file)
        .is_err_and(|error| error.raw_os_error() == Some(SHARING_VIOLATION))
}

/// Whether another handle holds `file` locked, so its first byte cannot be read. The file is opened
/// for reading only, sharing every access, so the holder's own opens and writes go on.
#[cfg(windows)]
fn locked(file: &Path) -> bool {
    use std::io::Read;
    use std::os::windows::fs::OpenOptionsExt;
    /// `FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE`.
    const SHARE_ALL: u32 = 0x7;
    /// `ERROR_LOCK_VIOLATION`.
    const LOCK_VIOLATION: i32 = 33;
    std::fs::OpenOptions::new()
        .read(true)
        .share_mode(SHARE_ALL)
        .open(file)
        .is_ok_and(|mut opened| {
            opened
                .read(&mut [0; 1])
                .is_err_and(|error| error.raw_os_error() == Some(LOCK_VIOLATION))
        })
}
