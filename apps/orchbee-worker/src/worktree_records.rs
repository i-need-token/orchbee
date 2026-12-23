//! The folder in which a repository keeps its records of one linked worktree, `worktrees/<id>` below
//! the common directory: finding it, and the mark a removal leaves there before it deletes the first
//! file. It starts no Git and decides nothing about a worktree's contents.
use orchbee_git_process::checkout_spelling;
use std::{
    fs, io,
    path::{Component, Path, PathBuf},
};

/// A file Git does not know and deletes together with the records.
const REMOVAL_MARK: &str = "orchbee-removal";

/// What the `.git` in a folder says about the folder.
#[derive(Debug, Eq, PartialEq)]
pub(crate) enum GitFile {
    Absent,
    /// It names these records, whether they exist or not.
    Names(PathBuf),
    /// A repository of its own, or anything else that names no worktree's records.
    Other,
}

/// Reads the `.git` in `folder`.
pub(crate) fn git_file(folder: &Path) -> io::Result<GitFile> {
    let file = folder.join(".git");
    match fs::symlink_metadata(&file) {
        Ok(metadata) if metadata.is_file() => {}
        Ok(_) => return Ok(GitFile::Other),
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(GitFile::Absent),
        Err(error) => return Err(error),
    }
    Ok(match fs::read_to_string(file)?.strip_prefix("gitdir: ") {
        Some(records) => GitFile::Names(recorded(folder, records)),
        None => GitFile::Other,
    })
}

/// The records of the worktree that Git lists at `worktree`, among those below `common`.
pub(crate) fn find(common: &Path, worktree: &str) -> io::Result<Option<PathBuf>> {
    let worktree = checkout_spelling(worktree);
    for entry in fs::read_dir(common.join("worktrees"))? {
        let records = entry?.path();
        let Ok(file) = fs::read_to_string(records.join("gitdir")) else {
            continue;
        };
        let recorded = recorded(&records, &file);
        if recorded
            .parent()
            .and_then(Path::to_str)
            .is_some_and(|path| checkout_spelling(path) == worktree)
        {
            return Ok(Some(records));
        }
    }
    Ok(None)
}

/// A path Git wrote into a file of its own, relative to that file's folder where the repository
/// keeps relative worktree paths.
fn recorded(folder: &Path, line: &str) -> PathBuf {
    let mut path = PathBuf::new();
    for component in folder
        .join(line.trim_end_matches(['\r', '\n']))
        .components()
    {
        match component {
            Component::ParentDir => {
                path.pop();
            }
            Component::CurDir => {}
            other => path.push(other),
        }
    }
    path
}

/// Notes in `records` that a removal is about to delete the worktree's files, so that whoever looks
/// next knows a missing file as deleted by the removal and not by a person.
pub(crate) fn mark_removal(records: &Path) -> io::Result<()> {
    fs::write(
        records.join(REMOVAL_MARK),
        "Orchbee began to delete this worktree.\n",
    )
}

/// Whether a removal began to delete the worktree and nobody has restored it since: Git writes the
/// index whenever it brings files back, which ends the mark.
pub(crate) fn removal_began(records: &Path) -> bool {
    let written = |name| fs::metadata(records.join(name)).and_then(|file| file.modified());
    match (written(REMOVAL_MARK), written("index")) {
        (Ok(mark), Ok(index)) => mark >= index,
        (mark, Err(_)) => mark.is_ok(),
        (Err(_), Ok(_)) => false,
    }
}
