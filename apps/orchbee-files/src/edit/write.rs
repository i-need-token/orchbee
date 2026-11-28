//! `fs.write`: the editor's text, encoded into the file in place. Nothing changes before the commit
//! point, where the file is cut, so a failure before it leaves the file as it was; from the commit
//! point on, a failure is `write-incomplete` with its cause.
//!
//! 1. The new content is measured first: its size, its SHA-256 digest and the characters its
//!    encoding replaces, encoded piece by piece and never held whole.
//! 2. The precondition is checked as VS Code's `validateWriteFile` checks it, except that the
//!    content's digest decides where VS Code compares times and sizes: a version precondition
//!    holds while the file still has its digest, or already holds the new content, and
//!    `content-newer` otherwise; a file the same size as neither is not read. `create` needs
//!    nothing at the path, and `none` checks nothing. A directory is `is-directory`, and anything
//!    that is neither file nor directory is refused, since opening it could block.
//! 3. A read-only file is `read-only`, once its digest has been checked, unless `unlock` clears its
//!    read-only attribute or owner write bit first, which a failure before the commit point sets
//!    again. A save leaves it writable, as VS Code does.
//! 4. The file opens for writing without truncation and the digest is checked through that
//!    handle, so content another writer saved before it opened is `content-newer` rather than
//!    overwritten. On Windows the handle keeps other writers, renames and deletions out while the
//!    save runs; where another program already holds the file open for writing, it opens shared,
//!    as VS Code's save does. A missing file is created exclusively, and the folders missing above
//!    it first, as VS Code creates them.
//! 5. The commit point: the file is cut to nothing through that handle and rewritten from its
//!    start, so its hidden attribute, alternate data streams, ownership, hard links and link target
//!    survive, as in VS Code. Before each piece and after the last its length must be what the save
//!    wrote, and outside Windows the path must still name it: another writer that cut, extended or
//!    replaced the file meanwhile stops the save as `content-newer`, so the save never fills with
//!    zeros what that writer cut, nor reports as saved what that writer replaced. No fsync.
//!
//! Each filesystem call runs on a helper under its deadline, reading or writing at most one piece.
//! Writes to one path run one at a time in this process, so two Clients saving one file meet the
//! precondition in turn rather than interleave.

use std::{
    collections::HashMap,
    fs::{self, File, OpenOptions, Permissions},
    io::{self, Read as _, Seek as _, SeekFrom, Write as _},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard, PoisonError},
};

use orchbee_files_protocol::{
    ErrorCode, FilesError, FsWriteResult, Operation, SafeInteger, Sha256Digest, Signed,
    WritePrecondition,
};
use sha2::{Digest as _, Sha256};

use super::entries;
use crate::{
    blocking::Helpers,
    entry, error,
    fs::{Encoder, Target},
};

/// The most bytes one helper call reads or writes.
const PIECE: usize = 1024 * 1024;

/// What one write puts where.
pub(super) struct Write {
    /// The file, as scope admitted it.
    pub(super) path: PathBuf,
    /// The text, as the Client sent it.
    pub(super) text: String,
    pub(super) target: Target,
    pub(super) precondition: WritePrecondition,
    pub(super) unlock: bool,
}

/// What is at a write's path, following links.
#[derive(Clone, Debug)]
pub(super) struct Found {
    kind: FoundKind,
    permissions: Permissions,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum FoundKind {
    File,
    Directory,
    Other,
}

/// How the commit point opens the file.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Open {
    /// The file exists and is rewritten in place.
    Existing,
    /// Nothing may be at the path.
    New,
    /// Whatever is at the path, or a new file.
    Any,
}

/// The filesystem calls a write makes, so tests can fail each one. Each runs on a helper.
pub(super) trait Disk: Clone + Send + Sync + 'static {
    type File: Send + 'static;

    /// What is at `path`, following links; `None` when nothing is.
    fn inspect(&self, path: &Path) -> io::Result<Option<Found>>;
    fn open_read(&self, path: &Path) -> io::Result<Self::File>;
    /// Fills `buffer` as far as the file goes; fewer bytes mean its end.
    fn read(&self, file: &mut Self::File, buffer: &mut [u8]) -> io::Result<usize>;
    fn set_permissions(&self, path: &Path, permissions: Permissions) -> io::Result<()>;
    fn create_folders(&self, path: &Path) -> io::Result<()>;
    /// Opens the file for writing, and for reading as well with `read`, keeping other writers out
    /// where the system can.
    fn open_write(&self, path: &Path, open: Open, read: bool) -> io::Result<Self::File>;
    /// The open file's length now.
    fn length(&self, file: &Self::File) -> io::Result<u64>;
    /// Cuts the file to nothing and goes back to its start.
    fn truncate(&self, file: &mut Self::File) -> io::Result<()>;
    fn write(&self, file: &mut Self::File, bytes: &[u8]) -> io::Result<()>;
    /// Whether `path` still names the open file, which a rename over the path would replace.
    fn names(&self, path: &Path, file: &Self::File) -> io::Result<bool>;
    fn close(&self, file: Self::File) -> io::Result<()>;
    /// The file's size and modification time once it closed.
    fn written(&self, path: &Path) -> io::Result<(u64, Signed)>;
}

/// This machine's filesystem.
#[derive(Clone, Copy)]
pub(super) struct System;

impl Disk for System {
    type File = File;

    fn inspect(&self, path: &Path) -> io::Result<Option<Found>> {
        let metadata = match fs::metadata(path) {
            Ok(metadata) => metadata,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(error),
        };
        let kind = if metadata.is_file() {
            FoundKind::File
        } else if metadata.is_dir() {
            FoundKind::Directory
        } else {
            FoundKind::Other
        };
        Ok(Some(Found {
            kind,
            permissions: metadata.permissions(),
        }))
    }

    fn open_read(&self, path: &Path) -> io::Result<File> {
        File::open(path)
    }

    fn read(&self, file: &mut File, buffer: &mut [u8]) -> io::Result<usize> {
        let mut filled = 0;
        while filled < buffer.len() {
            match file.read(&mut buffer[filled..]) {
                Ok(0) => break,
                Ok(read) => filled += read,
                Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
                Err(error) => return Err(error),
            }
        }
        Ok(filled)
    }

    fn set_permissions(&self, path: &Path, permissions: Permissions) -> io::Result<()> {
        set_permissions(path, permissions)
    }

    fn create_folders(&self, path: &Path) -> io::Result<()> {
        match path.parent() {
            Some(parent) => entries::create_folders(parent),
            None => Ok(()),
        }
    }

    fn open_write(&self, path: &Path, open: Open, read: bool) -> io::Result<File> {
        let options = |exclusive: bool| {
            let mut options = OpenOptions::new();
            options.read(read).write(true);
            match open {
                Open::Existing => {}
                Open::New => {
                    options.create_new(true);
                }
                Open::Any => {
                    options.create(true);
                }
            }
            if exclusive {
                keep_writers_out(&mut options);
            }
            options
        };
        match options(true).open(path) {
            // Another program holds the file open for writing; VS Code's save shares it.
            Err(error) if error::sharing_violation(&error) => options(false).open(path),
            opened => opened,
        }
    }

    fn length(&self, file: &File) -> io::Result<u64> {
        Ok(file.metadata()?.len())
    }

    fn truncate(&self, file: &mut File) -> io::Result<()> {
        file.set_len(0)?;
        file.seek(SeekFrom::Start(0)).map(|_| ())
    }

    fn write(&self, file: &mut File, bytes: &[u8]) -> io::Result<()> {
        file.write_all(bytes)
    }

    fn names(&self, path: &Path, file: &File) -> io::Result<bool> {
        names(path, file)
    }

    fn close(&self, file: File) -> io::Result<()> {
        drop(file);
        Ok(())
    }

    fn written(&self, path: &Path) -> io::Result<(u64, Signed)> {
        let metadata = fs::metadata(path)?;
        Ok((metadata.len(), entry::milliseconds(metadata.modified())))
    }
}

/// Sets the permissions of what `path` names, through a link: on Windows through a handle opened
/// only to write attributes, which a read-only file admits.
#[cfg(windows)]
fn set_permissions(path: &Path, permissions: Permissions) -> io::Result<()> {
    use std::os::windows::fs::OpenOptionsExt as _;
    /// `FILE_WRITE_ATTRIBUTES` (`winnt.h`).
    const WRITE_ATTRIBUTES: u32 = 0x0100;
    OpenOptions::new()
        .access_mode(WRITE_ATTRIBUTES)
        .open(path)?
        .set_permissions(permissions)
}

#[cfg(not(windows))]
fn set_permissions(path: &Path, permissions: Permissions) -> io::Result<()> {
    fs::set_permissions(path, permissions)
}

/// Lets other handles only read the file while the save holds it: on Windows, sharing neither
/// writing nor deleting keeps other writers, renames over the file and deletions out.
#[cfg(windows)]
fn keep_writers_out(options: &mut OpenOptions) {
    use std::os::windows::fs::OpenOptionsExt as _;
    /// `FILE_SHARE_READ` (`winnt.h`).
    const SHARE_READ: u32 = 0x0000_0001;
    options.share_mode(SHARE_READ);
}

#[cfg(not(windows))]
const fn keep_writers_out(_options: &mut OpenOptions) {}

/// Whether `path` names the same file as `file`, by device and inode.
#[cfg(unix)]
fn names(path: &Path, file: &File) -> io::Result<bool> {
    use std::os::unix::fs::MetadataExt as _;
    let (named, open) = (fs::metadata(path)?, file.metadata()?);
    Ok(named.dev() == open.dev() && named.ino() == open.ino())
}

/// Windows tells a file's identity only through unsafe calls. While the handle shares no deletion
/// no rename can replace the file; a handle opened shared cannot tell.
#[cfg(not(unix))]
#[expect(
    clippy::unnecessary_wraps,
    reason = "the Unix check can fail, and both share one signature"
)]
const fn names(_path: &Path, _file: &File) -> io::Result<bool> {
    Ok(true)
}

/// The writes running in this process, by path, each held while its write runs.
#[derive(Default)]
pub(super) struct Writing {
    paths: Mutex<HashMap<String, Arc<Mutex<()>>>>,
}

impl Writing {
    /// Runs `work` once no other write of the path keyed `key` runs.
    pub(super) fn exclusive<T>(&self, key: String, work: impl FnOnce() -> T) -> T {
        let path = Arc::clone(lock(&self.paths).entry(key.clone()).or_default());
        let result = {
            let _held = lock(&path);
            work()
        };
        let mut paths = lock(&self.paths);
        // The map's own reference and this one: no other write waits for the path.
        if Arc::strong_count(&path) == 2 {
            paths.remove(&key);
        }
        result
    }
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Runs `write` on `disk` through `helpers`, unless `cancelled` says its Client gave up before the
/// commit point.
pub(super) fn run<D: Disk>(
    helpers: &Helpers,
    disk: &D,
    write: &Write,
    cancelled: &dyn Fn() -> bool,
) -> Result<FsWriteResult, FilesError> {
    let measured = measure(write.target, &write.text);
    let path = &write.path;
    let found = call(helpers, disk, path, D::inspect)?;
    let open = admit(write, found.as_ref())?;
    let check =
        open == Open::Existing && matches!(write.precondition, WritePrecondition::Version { .. });
    let relock = match &found {
        Some(found) if readonly(&found.permissions) => {
            // A changed file is reported before a locked one, as VS Code reports them.
            if check {
                let file = call(helpers, disk, path, D::open_read)?;
                let (file, holds) = holds(helpers, disk, write, &measured, file)?;
                close(helpers, disk, file)?;
                if !holds {
                    return Err(FilesError::new(ErrorCode::ContentNewer));
                }
            }
            if !write.unlock {
                return Err(FilesError::new(ErrorCode::ReadOnly));
            }
            let mut writable = found.permissions.clone();
            make_writable(&mut writable);
            call(helpers, disk, path, move |disk, path| {
                disk.set_permissions(path, writable)
            })?;
            Some(found.permissions.clone())
        }
        _ => None,
    };
    let file =
        commit(helpers, disk, write, open, check, &measured, cancelled).inspect_err(|_| {
            if let Some(permissions) = relock {
                // The write failed already; a relock that fails leaves the file writable.
                let _ = call(helpers, disk, path, move |disk, path| {
                    disk.set_permissions(path, permissions)
                });
            }
        })?;
    rewrite(helpers, disk, write, &measured, file, open)?;
    // The content is written; a file that cannot be read back now is reported as written.
    let (size, mtime_ms) =
        call(helpers, disk, path, D::written).unwrap_or((measured.size, Signed::default()));
    Ok(FsWriteResult {
        mtime_ms,
        size: SafeInteger::new(size).unwrap_or_default(),
        replaced: SafeInteger::new(measured.replaced).unwrap_or_default(),
        sha256: measured.digest,
    })
}

/// The new content's facts.
struct Measured {
    size: u64,
    digest: Sha256Digest,
    replaced: u64,
}

fn measure(target: Target, text: &str) -> Measured {
    let mut encoder = Encoder::new(target, text);
    let (mut piece, mut digest, mut size) = (Vec::new(), Sha256::new(), 0_u64);
    while encoder.next(&mut piece) {
        digest.update(&piece);
        size += piece.len() as u64;
    }
    Measured {
        size,
        digest: Sha256Digest::from_bytes(digest.finalize().into()),
        replaced: encoder.replaced(),
    }
}

/// Decides how the file opens for what `found` is at the path, before any content is read.
fn admit(write: &Write, found: Option<&Found>) -> Result<Open, FilesError> {
    let Some(found) = found else {
        return Ok(match write.precondition {
            WritePrecondition::None => Open::Any,
            WritePrecondition::Create | WritePrecondition::Version { .. } => Open::New,
        });
    };
    match found.kind {
        FoundKind::File => {}
        FoundKind::Directory => return Err(FilesError::new(ErrorCode::IsDirectory)),
        FoundKind::Other => return Err(FilesError::new(ErrorCode::Failed)),
    }
    match write.precondition {
        WritePrecondition::Create => Err(FilesError::new(ErrorCode::Exists)),
        WritePrecondition::None | WritePrecondition::Version { .. } => Ok(Open::Existing),
    }
}

/// Whether the open `file` meets a version precondition: it still has the version's digest, or
/// already holds the new content. A file the same size as neither is not read. Hands the file
/// back read to its end.
fn holds<D: Disk>(
    helpers: &Helpers,
    disk: &D,
    write: &Write,
    measured: &Measured,
    file: D::File,
) -> Result<(D::File, bool), FilesError> {
    let WritePrecondition::Version { size, sha256, .. } = write.precondition else {
        return Ok((file, true));
    };
    let measuring = disk.clone();
    let (file, length) = helpers.run(Operation::FsWrite, move || {
        let length = measuring.length(&file);
        (file, length)
    })?;
    let length = length.map_err(|failure| error::from_io(&failure))?;
    if length != size.get() && length != measured.size {
        return Ok((file, false));
    }
    let (file, digest) = read_digest(helpers, disk, file)?;
    Ok((file, digest == sha256 || digest == measured.digest))
}

/// The digest of the open `file` from where it stands, read one piece per helper call; hands the
/// file back read to its end.
fn read_digest<D: Disk>(
    helpers: &Helpers,
    disk: &D,
    mut file: D::File,
) -> Result<(D::File, Sha256Digest), FilesError> {
    let mut digest = Sha256::new();
    let mut buffer = vec![0; PIECE];
    loop {
        let disk = disk.clone();
        let (returned, filled, read) = helpers.run(Operation::FsWrite, move || {
            let mut file = file;
            let mut buffer = buffer;
            let read = disk.read(&mut file, &mut buffer);
            (file, buffer, read)
        })?;
        let read = read.map_err(|failure| error::from_io(&failure))?;
        digest.update(&filled[..read]);
        if read < filled.len() {
            return Ok((returned, Sha256Digest::from_bytes(digest.finalize().into())));
        }
        (file, buffer) = (returned, filled);
    }
}

/// Opens the file for the write and checks a version precondition through that handle, unless the
/// Client gave up first.
fn commit<D: Disk>(
    helpers: &Helpers,
    disk: &D,
    write: &Write,
    open: Open,
    check: bool,
    measured: &Measured,
    cancelled: &dyn Fn() -> bool,
) -> Result<D::File, FilesError> {
    if cancelled() {
        return Err(FilesError::new(ErrorCode::Cancelled));
    }
    let path = &write.path;
    if open != Open::Existing {
        call(helpers, disk, path, D::create_folders)?;
    }
    let opened = call(helpers, disk, path, move |disk, path| {
        disk.open_write(path, open, check)
    });
    let file = match opened {
        Err(error) if open == Open::New && error.code == ErrorCode::Exists => {
            // Something appeared at the path since it was inspected.
            let code = match write.precondition {
                WritePrecondition::Create => ErrorCode::Exists,
                WritePrecondition::Version { .. } | WritePrecondition::None => {
                    ErrorCode::ContentNewer
                }
            };
            return Err(FilesError::new(code));
        }
        opened => opened?,
    };
    if !check {
        return Ok(file);
    }
    let (file, holds) = holds(helpers, disk, write, measured, file)?;
    if !holds {
        close(helpers, disk, file)?;
        return Err(FilesError::new(ErrorCode::ContentNewer));
    }
    if cancelled() {
        close(helpers, disk, file)?;
        return Err(FilesError::new(ErrorCode::Cancelled));
    }
    Ok(file)
}

/// Cuts `file` to nothing unless the write created it, writes the new content from its start and
/// closes it. A failure is `write-incomplete` with its cause, and another writer's change to the
/// file meanwhile is `content-newer`.
fn rewrite<D: Disk>(
    helpers: &Helpers,
    disk: &D,
    write: &Write,
    measured: &Measured,
    file: D::File,
    open: Open,
) -> Result<(), FilesError> {
    match write_content(helpers, disk, write, measured, file, open) {
        Ok(true) => Ok(()),
        Ok(false) => Err(FilesError::new(ErrorCode::ContentNewer)),
        Err(cause) => Err(incomplete(&cause)),
    }
}

/// Writes the content as `rewrite` does: false when another writer changed the file meanwhile,
/// which closes it and writes no more.
fn write_content<D: Disk>(
    helpers: &Helpers,
    disk: &D,
    write: &Write,
    measured: &Measured,
    mut file: D::File,
    open: Open,
) -> Result<bool, FilesError> {
    if open != Open::New {
        let cutter = disk.clone();
        let (returned, cut) = helpers.run(Operation::FsWrite, move || {
            let mut file = file;
            let cut = cutter.truncate(&mut file);
            (file, cut)
        })?;
        cut.map_err(|failure| error::from_io(&failure))?;
        file = returned;
    }
    let mut encoder = Encoder::new(write.target, &write.text);
    let mut piece = Vec::new();
    let mut pending = Vec::new();
    let mut written = 0_u64;
    loop {
        let more = encoder.next(&mut piece);
        pending.extend_from_slice(&piece);
        if pending.len() >= PIECE || (!more && !pending.is_empty()) {
            let writer = disk.clone();
            let bytes = std::mem::take(&mut pending);
            let (returned, mut bytes, outcome) = helpers.run(Operation::FsWrite, move || {
                let mut file = file;
                // Another writer cut or extended the file since the last piece: writing on would
                // fill with zeros what it cut, or mix the two.
                let outcome = match writer.length(&file) {
                    Ok(length) if length == written => {
                        writer.write(&mut file, &bytes).map(|()| true)
                    }
                    Ok(_) => Ok(false),
                    Err(error) => Err(error),
                };
                (file, bytes, outcome)
            })?;
            file = returned;
            if !outcome.map_err(|failure| error::from_io(&failure))? {
                let _ = close(helpers, disk, file);
                return Ok(false);
            }
            written += bytes.len() as u64;
            bytes.clear();
            pending = bytes;
        }
        if !more {
            break;
        }
    }
    let checker = disk.clone();
    let path = write.path.clone();
    let size = measured.size;
    let (file, intact) = helpers.run(Operation::FsWrite, move || {
        let intact = checker
            .length(&file)
            .and_then(|length| Ok(length == size && checker.names(&path, &file)?));
        (file, intact)
    })?;
    if !intact.map_err(|failure| error::from_io(&failure))? {
        let _ = close(helpers, disk, file);
        return Ok(false);
    }
    close(helpers, disk, file)?;
    Ok(true)
}

fn close<D: Disk>(helpers: &Helpers, disk: &D, file: D::File) -> Result<(), FilesError> {
    let disk = disk.clone();
    helpers
        .run(Operation::FsWrite, move || disk.close(file))?
        .map_err(|failure| error::from_io(&failure))
}

/// Runs `work` with a clone of `disk` and `path` on a helper.
fn call<D: Disk, T: Send + 'static>(
    helpers: &Helpers,
    disk: &D,
    path: &Path,
    work: impl FnOnce(&D, &Path) -> io::Result<T> + Send + 'static,
) -> Result<T, FilesError> {
    let (disk, path) = (disk.clone(), path.to_path_buf());
    helpers
        .run(Operation::FsWrite, move || work(&disk, &path))?
        .map_err(|failure| error::from_io(&failure))
}

/// A failure after the commit point, which keeps its cause's operating system error.
fn incomplete(cause: &FilesError) -> FilesError {
    let mut failure = FilesError::new(ErrorCode::WriteIncomplete);
    failure.os_error = cause.os_error;
    failure
}

fn readonly(permissions: &Permissions) -> bool {
    entry::readonly(permissions)
}

/// Clears the read-only attribute on Windows, or sets the owner write bit elsewhere.
#[cfg(windows)]
fn make_writable(permissions: &mut Permissions) {
    permissions.set_readonly(false);
}

#[cfg(unix)]
fn make_writable(permissions: &mut Permissions) {
    use std::os::unix::fs::PermissionsExt as _;
    permissions.set_mode(permissions.mode() | 0o200);
}

#[cfg(test)]
mod tests;
