//! What macOS and Linux ask of a deletion. A file goes also while a program has it open, but only
//! from a folder its owner may write, and another volume mounted in the folder is not part of it.
use std::{
    fs, io, iter,
    os::unix::fs::{MetadataExt, PermissionsExt},
    path::{Path, PathBuf},
};

pub(super) const GIVES_ACCESS: bool = true;
pub(super) const KEEPS_OPEN_FILES: bool = false;

/// Nothing keeps a file from being deleted, so there is nothing to look for.
pub(super) struct Survey;

impl Survey {
    pub(super) fn new() -> Self {
        Self
    }

    pub(super) fn look(&mut self, _path: &Path) -> io::Result<()> {
        Ok(())
    }

    pub(super) fn loaded(self) -> impl Iterator<Item = PathBuf> {
        iter::empty()
    }
}

pub(super) fn unloaded(_path: &Path) -> io::Result<()> {
    Ok(())
}

/// Whether the refusal means that something uses the entry.
pub(super) fn in_use(error: &io::Error) -> bool {
    error.kind() == io::ErrorKind::ResourceBusy
}

pub(super) fn may_pass(_error: &io::Error) -> bool {
    false
}

pub(super) fn program_using(_path: &Path) -> Option<String> {
    None
}

/// The volume the worktree is on.
pub(super) struct Volume(u64);

impl Volume {
    pub(super) fn of(root: &Path) -> io::Result<Self> {
        Ok(Self(fs::symlink_metadata(root)?.dev()))
    }

    /// Refuses a folder on another volume, which is mounted there and holds somebody else's files.
    pub(super) fn admit(&self, folder: &Path) -> io::Result<()> {
        if fs::symlink_metadata(folder)?.dev() == self.0 {
            Ok(())
        } else {
            Err(io::Error::new(
                io::ErrorKind::CrossesDevices,
                "another volume is mounted there",
            ))
        }
    }
}

/// Lets the owner read and change `folder`, as a tool that marks its downloads read-only takes away.
pub(super) fn give_access(folder: &Path) -> bool {
    let Ok(metadata) = fs::symlink_metadata(folder) else {
        return false;
    };
    let mode = metadata.mode() & 0o7777;
    metadata.is_dir()
        && mode & 0o700 != 0o700
        && fs::set_permissions(folder, fs::Permissions::from_mode(mode | 0o700)).is_ok()
}

/// The folder that holds an entry decides whether the entry may go. The one that holds the worktree
/// is not the worktree's.
pub(super) fn unprotect(path: &Path, root: &Path) -> bool {
    path != root && path.parent().is_some_and(give_access)
}

pub(super) fn remove_link(path: &Path) -> io::Result<()> {
    fs::remove_file(path)
}
