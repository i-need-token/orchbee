//! What Windows asks of a deletion. A file or folder that a program has open without letting others
//! delete it cannot go, and neither can the last link of a file that a program runs or has loaded.
use std::{
    collections::HashMap,
    fs::{self, File, OpenOptions},
    io,
    os::windows::fs::{FileTypeExt, OpenOptionsExt},
    path::{Path, PathBuf},
};

const ERROR_ACCESS_DENIED: i32 = 5;
const ERROR_SHARING_VIOLATION: i32 = 32;
const ERROR_LOCK_VIOLATION: i32 = 33;
const ERROR_DELETE_PENDING: i32 = 303;
const ERROR_USER_MAPPED_FILE: i32 = 1224;

const DELETE: u32 = 0x0001_0000;
const FILE_WRITE_DATA: u32 = 0x0000_0002;
const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
const FILE_FLAG_OPEN_REPARSE_POINT: u32 = 0x0020_0000;

/// The files that programs run or load. Windows answers an open for deletion as if such a file were
/// free, and refuses only the deletion itself.
const LOADED: [&str; 4] = ["exe", "dll", "node", "pyd"];

/// A closed folder is somebody's decision here, not a leftover mode bit.
pub(super) const GIVES_ACCESS: bool = false;
/// Git lets nobody delete a file it writes.
pub(super) const KEEPS_OPEN_FILES: bool = true;

/// What a survey has seen of the files that programs run or have loaded, by their identity on the
/// volume.
pub(super) struct Survey(HashMap<u64, Loaded>);

struct Loaded {
    path: PathBuf,
    seen: u64,
    links: u64,
}

impl Survey {
    pub(super) fn new() -> Self {
        Self(HashMap::new())
    }

    /// Fails while a program has the entry at `path` open and lets nobody delete it.
    pub(super) fn look(&mut self, path: &Path) -> io::Result<()> {
        let file = open(path, DELETE)?;
        if unloaded(path).is_err() {
            let information = winapi_util::file::information(&file)?;
            self.0
                .entry(information.file_index())
                .or_insert_with(|| Loaded {
                    path: path.to_owned(),
                    seen: 0,
                    links: information.number_of_links(),
                })
                .seen += 1;
        }
        Ok(())
    }

    /// The loaded files that would lose their last link. pnpm links one file into many checkouts,
    /// and such a file goes from one of them while a program has it loaded from another.
    pub(super) fn loaded(self) -> impl Iterator<Item = PathBuf> {
        self.0
            .into_values()
            .filter(|file| file.seen >= file.links)
            .map(|file| file.path)
    }
}

/// Fails while a program runs the file at `path` or has it loaded, which Windows shows by refusing
/// to open it for writing.
pub(super) fn unloaded(path: &Path) -> io::Result<()> {
    let loadable = path.extension().is_some_and(|extension| {
        LOADED
            .iter()
            .any(|loaded| extension.eq_ignore_ascii_case(loaded))
    });
    if !loadable {
        return Ok(());
    }
    match open(path, DELETE | FILE_WRITE_DATA) {
        Err(error) if error.raw_os_error() == Some(ERROR_SHARING_VIOLATION) => Err(error),
        _ => Ok(()),
    }
}

/// Opens the entry itself, never what a link leads to, and shares everything.
fn open(path: &Path, access: u32) -> io::Result<File> {
    OpenOptions::new()
        .access_mode(access)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT)
        .open(path)
}

/// Whether the refusal means that a program has the entry open.
pub(super) fn in_use(error: &io::Error) -> bool {
    matches!(
        error.raw_os_error(),
        Some(
            ERROR_SHARING_VIOLATION
                | ERROR_LOCK_VIOLATION
                | ERROR_DELETE_PENDING
                | ERROR_USER_MAPPED_FILE
        )
    )
}

pub(super) fn may_pass(error: &io::Error) -> bool {
    in_use(error) || error.raw_os_error() == Some(ERROR_ACCESS_DENIED)
}

/// The file name of a program that has the file at `path` open, runs it or has it loaded. Windows
/// names none for a folder.
pub(super) fn program_using(path: &Path) -> Option<String> {
    let file = orchbee_git_process::canonical_path(path).ok()?;
    let program = orchbee_local_runtime::file_holders(Path::new(file.as_native()))?
        .into_iter()
        .filter(|(process, _)| *process != std::process::id())
        .find_map(orchbee_local_runtime::running_program)?;
    Some(program.file_name()?.to_str()?.to_owned())
}

/// A volume mounted in a folder is a link here, which is never entered.
pub(super) struct Volume;

impl Volume {
    pub(super) fn of(_root: &Path) -> io::Result<Self> {
        Ok(Self)
    }

    pub(super) fn admit(&self, _folder: &Path) -> io::Result<()> {
        Ok(())
    }
}

pub(super) fn give_access(_folder: &Path) -> bool {
    false
}

/// Clears the read-only attribute, which keeps a folder from being removed.
pub(super) fn unprotect(path: &Path, _root: &Path) -> bool {
    let Ok(metadata) = fs::symlink_metadata(path) else {
        return false;
    };
    let mut permissions = metadata.permissions();
    if !permissions.readonly() {
        return false;
    }
    #[expect(
        clippy::permissions_set_readonly_false,
        reason = "the lint is about Unix mode bits, and the entry is deleted next"
    )]
    permissions.set_readonly(false);
    fs::set_permissions(path, permissions).is_ok()
}

pub(super) fn remove_link(path: &Path) -> io::Result<()> {
    if fs::symlink_metadata(path)?.file_type().is_symlink_dir() {
        fs::remove_dir(path)
    } else {
        fs::remove_file(path)
    }
}
