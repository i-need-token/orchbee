//! Private cache files; applications own record semantics, names, versions, content validation and
//! publication policy.
use crate::{HeldLock, private_filesystem as permissions};
use std::{
    fs::{self, File, TryLockError},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};
const LOCK_EXTENSION: &str = "lock";
const PENDING_EXTENSION: &str = "pending";
/// How often [`PrivateCache::acquire_waiting`] tries a held lock, and for how long.
const LOCK_RETRY: Duration = Duration::from_millis(50);
const LOCK_BOUND: Duration = Duration::from_secs(2);

/// Pins private cache ancestors and holds the cross-process writer lock of one record until
/// dropped. The lock `<lock>.lock`, normally `<record>.lock`, and the staging file
/// `<record>.pending` belong to this owner, not user inputs; both sit beside the record's files
/// unless the owner keeps the lock elsewhere.
pub struct PrivateCache {
    path: PathBuf,
    record: String,
    lock: String,
    pending: PathBuf,
    _lock: HeldLock,
    _pins: Vec<File>,
}

/// One read whose admitted private ancestors remain pinned until validation completes.
pub(crate) struct PrivateRead {
    bytes: Option<Vec<u8>>,
    _pins: Vec<File>,
}

impl PrivateRead {
    pub(crate) fn bytes(&self) -> Option<&[u8]> {
        self.bytes.as_deref()
    }

    fn into_bytes(self) -> Option<Vec<u8>> {
        self.bytes
    }
}

impl PrivateCache {
    /// Guards `record` in `directory`, creating missing private directories and rejecting unsafe
    /// existing objects without repair. `record` names the lock and staging file: `machines`
    /// guards `machines.json` with `machines.lock` and `machines.pending`.
    pub fn acquire(directory: &Path, record: &str) -> io::Result<Self> {
        Self::acquire_with_lock_in(directory, record, directory)
    }
    /// Like [`Self::acquire`], but waits up to two seconds for a writer that holds the lock, as one
    /// that reads the record and writes it once does.
    pub fn acquire_waiting(directory: &Path, record: &str) -> io::Result<Self> {
        let give_up = Instant::now() + LOCK_BOUND;
        loop {
            match Self::acquire(directory, record) {
                Err(error)
                    if error.kind() == io::ErrorKind::WouldBlock && Instant::now() < give_up =>
                {
                    std::thread::sleep(LOCK_RETRY);
                }
                settled => return settled,
            }
        }
    }
    /// Like [`Self::acquire`], but takes the folder's lock `<lock>.lock` instead of
    /// `<record>.lock`, for a folder whose one writer lock guards more than this record:
    /// `install` and `active` guard `active.json` with `install.lock` and `active.pending`.
    pub fn acquire_with_lock(directory: &Path, lock: &str, record: &str) -> io::Result<Self> {
        Self::acquire_parts(directory, record, directory, lock)
    }
    /// Like [`Self::acquire`], but keeps the persistent lock in `lock_directory`, so a record in a
    /// folder a person or another program reads gains only a staging file, and only while a write
    /// runs.
    pub fn acquire_with_lock_in(
        directory: &Path,
        record: &str,
        lock_directory: &Path,
    ) -> io::Result<Self> {
        Self::acquire_parts(directory, record, lock_directory, record)
    }
    fn acquire_parts(
        directory: &Path,
        record: &str,
        lock_directory: &Path,
        lock_name: &str,
    ) -> io::Result<Self> {
        if !valid_record(record) || !valid_record(lock_name) {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        let mut pins = crate::data_root::create_state_directory(directory)?;
        if lock_directory != directory {
            pins.extend(crate::data_root::create_state_directory(lock_directory)?);
        }
        let lock_path = lock_directory.join(format!("{lock_name}.{LOCK_EXTENSION}"));
        let lock = match permissions::open_file(&lock_path, true, true) {
            Ok(file) => file,
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {
                permissions::open_file(&lock_path, false, true)?
            }
            Err(error) => return Err(error),
        };
        let lock = match HeldLock::try_exclusive(lock) {
            Ok(lock) => lock,
            Err(TryLockError::WouldBlock) => return Err(io::ErrorKind::WouldBlock.into()),
            Err(TryLockError::Error(error)) => return Err(error),
        };
        let mut cache = Self {
            path: directory.to_owned(),
            record: record.to_owned(),
            lock: lock_name.to_owned(),
            pending: directory.join(format!("{record}.{PENDING_EXTENSION}")),
            _lock: lock,
            _pins: pins,
        };
        cache.recover_pending()?;
        Ok(cache)
    }
    /// Creates missing private directories and admits existing ones without taking a lock, for a
    /// folder whose contents another owner writes.
    pub fn prepare(directory: &Path) -> io::Result<()> {
        crate::data_root::create_state_directory(directory).map(drop)
    }
    /// No symbolic links or reparse points, hard links, nonregular files, or files others can reach
    /// are followed.
    pub fn read(&self, name: &str, maximum: usize) -> io::Result<Option<Vec<u8>>> {
        read_leaf(&self.leaf(name)?, maximum)
    }
    /// Reads an existing private cache without creating directories or acquiring a writer lock.
    pub fn read_existing(path: &Path, name: &str, maximum: usize) -> io::Result<Option<Vec<u8>>> {
        Self::read_existing_pinned(path, name, maximum).map(PrivateRead::into_bytes)
    }
    /// Reads while retaining every admitted ancestor handle for caller-side content validation.
    pub(crate) fn read_existing_pinned(
        path: &Path,
        name: &str,
        maximum: usize,
    ) -> io::Result<PrivateRead> {
        let leaf = cache_leaf(path, name)?;
        let pins = match permissions::open_tree(path) {
            Ok(pins) => pins,
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                return Ok(PrivateRead {
                    bytes: None,
                    _pins: Vec::new(),
                });
            }
            Err(error) => return Err(error),
        };
        let bytes = read_leaf(&leaf, maximum)?;
        Ok(PrivateRead { bytes, _pins: pins })
    }
    /// Flushes a complete new value before replacing the admitted leaf. No partial target is visible.
    pub fn replace(&mut self, name: &str, bytes: &[u8]) -> io::Result<()> {
        let target = self.leaf(name)?;
        match permissions::open_file(&target, false, false) {
            Ok(file) => drop(file),
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => return Err(error),
        }
        self.recover_pending()?;
        let pending = self.pending.clone();
        let mut file = permissions::open_file(&pending, true, true)?;
        let write = file.write_all(bytes).and_then(|()| file.sync_all());
        drop(file);
        let result = write.and_then(|()| permissions::replace(&pending, &target));
        if result.is_err() {
            self.recover_pending()?;
        }
        result
    }
    /// Removes one admitted leaf under the writer lock; an absent leaf is already removed.
    pub fn remove(&mut self, name: &str) -> io::Result<()> {
        let target = self.leaf(name)?;
        match permissions::open_file(&target, false, false) {
            Ok(file) => drop(file),
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
            Err(error) => return Err(error),
        }
        fs::remove_file(target)
    }
    fn leaf(&self, name: &str) -> io::Result<PathBuf> {
        self.require_unreserved(name)?;
        cache_leaf(&self.path, name)
    }
    /// The lock and staging file are this owner's, never a record a caller reads or replaces.
    fn require_unreserved(&self, name: &str) -> io::Result<()> {
        let reserved = [
            format!("{}.{LOCK_EXTENSION}", self.record),
            format!("{}.{LOCK_EXTENSION}", self.lock),
            format!("{}.{PENDING_EXTENSION}", self.record),
        ]
        .iter()
        .any(|reserved| name.eq_ignore_ascii_case(reserved));
        if reserved {
            Err(io::ErrorKind::InvalidInput.into())
        } else {
            Ok(())
        }
    }
    fn recover_pending(&mut self) -> io::Result<()> {
        match permissions::open_file(&self.pending, false, false) {
            Ok(file) => {
                drop(file);
                fs::remove_file(&self.pending)
            }
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
            Err(error) => Err(error),
        }
    }
}
fn cache_leaf(path: &Path, name: &str) -> io::Result<PathBuf> {
    if name.is_empty()
        || name.len() > 96
        || name.starts_with('.')
        || !name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
    {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    Ok(path.join(name))
}
fn read_leaf(path: &Path, maximum: usize) -> io::Result<Option<Vec<u8>>> {
    let file = match permissions::open_file(path, false, false) {
        Ok(file) => file,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error),
    };
    let bound = u64::try_from(maximum).map_err(|_| io::ErrorKind::InvalidInput)?;
    if file.metadata()?.len() > bound {
        return Err(io::ErrorKind::FileTooLarge.into());
    }
    let mut bytes = Vec::new();
    file.take(bound.saturating_add(1)).read_to_end(&mut bytes)?;
    if bytes.len() > maximum {
        return Err(io::ErrorKind::FileTooLarge.into());
    }
    Ok(Some(bytes))
}
/// A record name is one plain word or hyphenated phrase, so its lock and staging names stay plain.
fn valid_record(record: &str) -> bool {
    !record.is_empty()
        && record.len() <= 64
        && record
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
}

#[cfg(test)]
mod tests;
