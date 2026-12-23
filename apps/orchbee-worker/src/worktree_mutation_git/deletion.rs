//! Deletes a worktree's folder: everything that stands in it, and nothing that a link in it leads
//! to. Where the system keeps a file that a program has open, a survey finds such a file before the
//! first one is deleted, so that a removal that could not finish does not begin.
use std::{
    cmp::Reverse,
    ffi::OsString,
    fs, io,
    path::{Path, PathBuf},
    thread,
    time::{Duration, Instant},
};

#[cfg(unix)]
mod unix;
#[cfg(windows)]
mod windows;

#[cfg(unix)]
use unix as platform;
#[cfg(windows)]
use windows as platform;

/// How long the system may refuse an entry before that counts: a virus scanner or an indexer lets
/// go in a moment.
const PATIENCE: Duration = Duration::from_secs(2);
const RETRY: Duration = Duration::from_millis(50);

/// Why a survey or a deletion ended early.
pub(super) enum Stop<E> {
    /// The caller ended it.
    Caller(E),
    /// The system does not let this entry go.
    Refused { path: PathBuf, error: io::Error },
}

/// Why the system refused an entry.
pub(super) enum Refusal {
    InUse {
        /// The file name of the program that uses the entry, where the system names one.
        program: Option<String>,
    },
    Other,
}

impl Refusal {
    pub(super) fn of(path: &Path, error: &io::Error) -> Self {
        // A folder that never gets empty is one that a program goes on writing to.
        let used = platform::in_use(error) || error.kind() == io::ErrorKind::DirectoryNotEmpty;
        match platform::program_using(path) {
            None if !used => Self::Other,
            program => Self::InUse { program },
        }
    }
}

/// Counts the files in `root`, and finds one that a program keeps from being deleted.
pub(super) fn survey<E>(
    root: &Path,
    mut check: impl FnMut() -> Result<(), E>,
) -> Result<u32, Stop<E>> {
    let mut survey = platform::Survey::new();
    let mut files = 0u32;
    let mut folders = vec![root.to_owned()];
    while let Some(folder) = folders.pop() {
        patiently(&folder, &mut check, || survey.look(&folder))?;
        let entries = match read(&folder) {
            Ok(entries) => entries,
            // The deletion gives itself access to such a folder.
            Err(error) if platform::GIVES_ACCESS && denied(&error) => continue,
            Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
            Err(error) => {
                return Err(Stop::Refused {
                    path: folder,
                    error,
                });
            }
        };
        for entry in entries {
            check().map_err(Stop::Caller)?;
            let path = folder.join(entry.name);
            if matches!(entry.kind, Kind::Folder) {
                folders.push(path);
            } else {
                patiently(&path, &mut check, || survey.look(&path))?;
                files = files.saturating_add(1);
            }
        }
    }
    for path in survey.loaded() {
        patiently(&path, &mut check, || platform::unloaded(&path))?;
    }
    Ok(files)
}

/// Deletes `root` and everything in it. `check` runs before each entry with the number of files
/// deleted so far, and may end the deletion. In each folder `.gitignore` goes last, so that what it
/// ignores never outlives it, and `.git` is the last file of all, so that the folder stays the
/// worktree it is until nothing else is left in it.
pub(super) fn delete<E>(
    root: &Path,
    mut check: impl FnMut(u32) -> Result<(), E>,
) -> Result<(), Stop<E>> {
    let volume = platform::Volume::of(root).map_err(|error| Stop::Refused {
        path: root.to_owned(),
        error,
    })?;
    let mut deleted = 0u32;
    let mut open = Vec::from_iter(OpenFolder::enter(root.to_owned(), root, &volume)?);
    while let Some(folder) = open.last_mut() {
        check(deleted).map_err(Stop::Caller)?;
        if let Some(entry) = folder.entries.pop() {
            let path = folder.path.join(entry.name);
            // The listing may be old by now, so a folder is looked at again before it is entered:
            // it may have become a link.
            let kind = match entry.kind {
                Kind::Folder => match fs::symlink_metadata(&path) {
                    Ok(metadata) => Kind::of(metadata.file_type()),
                    Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
                    Err(error) => return Err(Stop::Refused { path, error }),
                },
                kind => kind,
            };
            match kind {
                Kind::Folder => open.extend(OpenFolder::enter(path, root, &volume)?),
                Kind::Link | Kind::File => {
                    remove(
                        &path,
                        root,
                        || check(deleted),
                        || match kind {
                            Kind::Link => platform::remove_link(&path),
                            _ => fs::remove_file(&path),
                        },
                    )?;
                    deleted = deleted.saturating_add(1);
                }
            }
            continue;
        }
        let path = folder.path.clone();
        match remove(&path, root, || check(deleted), || fs::remove_dir(&path)) {
            Ok(()) => {
                open.pop();
            }
            // Something was put into the folder since it was listed.
            Err(Stop::Refused { error, .. })
                if error.kind() == io::ErrorKind::DirectoryNotEmpty
                    && folder.refilled.get_or_insert_with(Instant::now).elapsed() < PATIENCE =>
            {
                thread::sleep(RETRY);
                folder.entries = listed(&path, root, &volume)?.unwrap_or_default();
            }
            Err(stop) => return Err(stop),
        }
    }
    Ok(())
}

/// Deletes `root` if it is a folder that holds no file at any depth, only folders and links, and
/// answers whether it did.
pub(super) fn delete_without_files<E>(
    root: &Path,
    mut check: impl FnMut() -> Result<(), E>,
) -> Result<bool, Stop<E>> {
    let refused = |path: &Path, error| Stop::Refused {
        path: path.to_owned(),
        error,
    };
    let metadata = fs::symlink_metadata(root).map_err(|error| refused(root, error))?;
    if !matches!(Kind::of(metadata.file_type()), Kind::Folder) {
        return Ok(false);
    }
    let volume = platform::Volume::of(root).map_err(|error| refused(root, error))?;
    let mut links = Vec::new();
    // Each folder comes after the one that holds it.
    let mut folders = vec![root.to_owned()];
    let mut next = 0;
    while let Some(folder) = folders.get(next).cloned() {
        next += 1;
        let entries = volume
            .admit(&folder)
            .and_then(|()| read(&folder))
            .map_err(|error| refused(&folder, error))?;
        for entry in entries {
            check().map_err(Stop::Caller)?;
            let path = folder.join(entry.name);
            match entry.kind {
                Kind::File => return Ok(false),
                Kind::Folder => folders.push(path),
                Kind::Link => links.push(path),
            }
        }
    }
    for link in &links {
        remove(link, root, &mut check, || platform::remove_link(link))?;
    }
    for folder in folders.iter().rev() {
        match remove(folder, root, &mut check, || fs::remove_dir(folder)) {
            Err(Stop::Refused { error, .. })
                if error.kind() == io::ErrorKind::DirectoryNotEmpty =>
            {
                return Ok(false);
            }
            result => result?,
        }
    }
    Ok(true)
}

/// Deletes the lock file `lock` where the system refuses that while a program holds it. Elsewhere a
/// lock that is held looks like one that was left behind, so it stays, and Git says what to do.
pub(super) fn delete_abandoned<E>(
    lock: &Path,
    check: impl FnMut() -> Result<(), E>,
) -> Result<(), Stop<E>> {
    if !platform::KEEPS_OPEN_FILES {
        return Ok(());
    }
    patiently(lock, check, || fs::remove_file(lock))
}

/// Removes `path` if it is a link.
pub(super) fn delete_link(path: &Path) -> io::Result<()> {
    if fs::symlink_metadata(path)?.is_symlink() {
        platform::remove_link(path)
    } else {
        Ok(())
    }
}

#[derive(Clone, Copy)]
enum Kind {
    File,
    Folder,
    /// A link of any kind, a Windows junction included.
    Link,
}

impl Kind {
    fn of(file_type: fs::FileType) -> Self {
        if file_type.is_symlink() {
            Self::Link
        } else if file_type.is_dir() {
            Self::Folder
        } else {
            Self::File
        }
    }
}

struct Entry {
    name: OsString,
    kind: Kind,
}

/// A folder whose contents are being deleted.
struct OpenFolder {
    path: PathBuf,
    /// The next to delete is the last.
    entries: Vec<Entry>,
    /// When the folder was first found with new contents although everything in it was deleted.
    refilled: Option<Instant>,
}

impl OpenFolder {
    /// Lists `path`; none once it is gone.
    fn enter<E>(
        path: PathBuf,
        root: &Path,
        volume: &platform::Volume,
    ) -> Result<Option<Self>, Stop<E>> {
        Ok(listed(&path, root, volume)?.map(|entries| Self {
            path,
            entries,
            refilled: None,
        }))
    }
}

/// The entries of `folder`, the first to delete last; none once the folder is gone.
fn listed<E>(
    folder: &Path,
    root: &Path,
    volume: &platform::Volume,
) -> Result<Option<Vec<Entry>>, Stop<E>> {
    let entries = volume.admit(folder).and_then(|()| match read(folder) {
        Err(error) if denied(&error) && platform::give_access(folder) => read(folder),
        entries => entries,
    });
    match entries {
        Ok(mut entries) => {
            entries.sort_by_key(|entry| {
                Reverse(if folder == root && entry.name == ".git" {
                    2
                } else {
                    u8::from(entry.name == ".gitignore")
                })
            });
            Ok(Some(entries))
        }
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(Stop::Refused {
            path: folder.to_owned(),
            error,
        }),
    }
}

fn read(folder: &Path) -> io::Result<Vec<Entry>> {
    fs::read_dir(folder)?
        .map(|entry| {
            let entry = entry?;
            Ok(Entry {
                kind: Kind::of(entry.file_type()?),
                name: entry.file_name(),
            })
        })
        .collect()
}

/// Removes the entry at `path`, taking away once what protects the entry itself.
fn remove<E>(
    path: &Path,
    root: &Path,
    check: impl FnMut() -> Result<(), E>,
    mut action: impl FnMut() -> io::Result<()>,
) -> Result<(), Stop<E>> {
    let mut protected = true;
    patiently(path, check, || match action() {
        Err(error)
            if denied(&error)
                && std::mem::take(&mut protected)
                && platform::unprotect(path, root) =>
        {
            action()
        }
        result => result,
    })
}

/// Repeats `action` while the system's refusal may pass. An entry that is gone needs nothing more.
fn patiently<E>(
    path: &Path,
    mut check: impl FnMut() -> Result<(), E>,
    mut action: impl FnMut() -> io::Result<()>,
) -> Result<(), Stop<E>> {
    let began = Instant::now();
    loop {
        match action() {
            Ok(()) => return Ok(()),
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
            Err(error) if platform::may_pass(&error) && began.elapsed() < PATIENCE => {
                check().map_err(Stop::Caller)?;
                thread::sleep(RETRY);
            }
            Err(error) => {
                return Err(Stop::Refused {
                    path: path.to_owned(),
                    error,
                });
            }
        }
    }
}

fn denied(error: &io::Error) -> bool {
    error.kind() == io::ErrorKind::PermissionDenied
}
