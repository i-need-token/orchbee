//! The lock files Agents hold on the conversations they have open, `<id>.lock` each in one folder
//! of the Agent's, and which of them a run's own processes hold.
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

/// The locks of one folder, those made last, that are looked at: a person returns to one of the
/// latest conversations.
const MAXIMUM_LOCKS: usize = 256;
/// The most locks of one folder held at once whose holders Windows is asked for.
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
    locks(folder)
        .into_iter()
        .map(|(made, id, _)| (id, made))
        .collect()
}

/// The locks [`open`] counts, each with when it was made and its file.
fn locks(folder: &Path) -> Vec<(u64, String, PathBuf)> {
    let mut locks: Vec<_> = listed(folder)
        .into_iter()
        .filter_map(|(name, file, metadata)| {
            let id = name.strip_suffix(".lock")?;
            let lock = metadata.is_file() && is_conversation_id(id);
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
/// holds open: none when Windows cannot name the holders within [`ASKING_BUDGET`], or while more
/// than [`MAXIMUM_HELD`] such locks are held.
#[cfg(windows)]
pub(crate) fn held(
    folder: &Path,
    processes: &[RunAnchor],
    wanted: impl Fn(&str) -> bool,
) -> Option<Vec<String>> {
    let (ids, files): (Vec<_>, Vec<_>) = locks(folder)
        .into_iter()
        .filter(|(_, id, _)| wanted(id))
        .map(|(_, id, file)| (id, file))
        .unzip();
    if files.len() > MAXIMUM_HELD {
        return None;
    }
    let until = Instant::now() + ASKING_BUDGET;
    // The answers hold no invariant a panicking holder could break, so a poisoned lock is reused.
    let mut holders = HOLDERS.lock().unwrap_or_else(PoisonError::into_inner);
    holders.learn(
        folder,
        &files,
        |process| orchbee_local_runtime::live_process(process.0) == Some(process),
        |file| {
            (Instant::now() < until)
                .then(|| orchbee_local_runtime::file_holders(file))
                .flatten()
        },
    )?;
    Some(
        ids.into_iter()
            .zip(files)
            .filter(|(_, file)| {
                processes
                    .iter()
                    .any(|process| holders.holds((process.pid, process.created), file))
            })
            .map(|(id, _)| id)
            .collect(),
    )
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
    /// Learns the holders of `files`, the locks of `folder` held now, from `holders_of` where no
    /// answer stands. Once it names none, what was learned until then is kept for the next read.
    fn learn(
        &mut self,
        folder: &Path,
        files: &[PathBuf],
        alive: impl Fn(Process) -> bool,
        holders_of: impl Fn(&Path) -> Option<Vec<Process>>,
    ) -> Option<()> {
        self.0.retain(|file, holders| {
            file.parent() != Some(folder)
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
