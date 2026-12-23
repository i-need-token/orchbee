//! A linked worktree as its repository records it, and what stands at the recorded path now. Only
//! the worktree's own folder is ever deleted: the one whose `.git` names the record, or, once a
//! removal took that file, the one that was made together with the record. Anything else at the path
//! belongs to somebody else and is left alone.
use super::{Abort, Context, Repository};
use crate::{
    git_repository::canonical_path,
    worktree_listing::{self, Entry},
    worktree_records::{self, GitFile},
};
use orchbee_capability_node_protocol::{
    AbsoluteCwd, WorktreeMutationError as Error, WorktreeMutationStage as Stage,
};
use std::{
    fs, io,
    path::{Path, PathBuf},
    time::Duration,
};

/// How long after a worktree's records Git may make its folder, on a disk that is busy.
const MADE_TOGETHER: Duration = Duration::from_secs(60);

/// A linked worktree Git lists.
pub(super) struct Linked<'a> {
    pub(super) entry: &'a Entry,
    /// Where the repository keeps the worktree's `HEAD` and index.
    pub(super) records: PathBuf,
    pub(super) folder: Folder,
}

/// What stands at a worktree's path. The paths are the system's own spelling of the folder.
pub(super) enum Folder {
    Gone,
    Whole(PathBuf),
    /// The folder without its `.git`, which a removal that was cut off leaves behind.
    Stripped(PathBuf),
}

impl Folder {
    pub(super) fn path(&self) -> Option<&Path> {
        match self {
            Self::Gone => None,
            Self::Whole(path) | Self::Stripped(path) => Some(path),
        }
    }
}

impl Linked<'_> {
    /// The options that have Git act on this worktree in `folder`, whatever the `.git` there says.
    pub(super) fn selection(&self, folder: &Path) -> (String, String) {
        (
            format!("--git-dir={}", self.records.display()),
            format!("--work-tree={}", spelled(folder)),
        )
    }
}

/// A folder as Git takes it, without the prefix Windows gives a canonical path.
fn spelled(folder: &Path) -> String {
    canonical_path(folder).map_or_else(
        |()| folder.display().to_string(),
        |path| path.as_str().to_owned(),
    )
}

impl Context<'_> {
    /// The linked worktree Git lists at `path`; none where it lists none there.
    ///
    /// Fails with `MainCheckout` for the repository's own checkout and with `CheckoutNotFound` where
    /// something other than the worktree stands at its path.
    pub(super) fn linked<'r>(
        &mut self,
        repository: &'r Repository,
        path: &AbsoluteCwd,
    ) -> Result<Option<Linked<'r>>, Abort> {
        self.stage = Stage::Select;
        let Some(index) = worktree_listing::position(&repository.entries, Path::new(path.as_str()))
        else {
            return Ok(None);
        };
        let entry = &repository.entries[index];
        if index == 0 || entry.bare {
            return Err(self.failure(Error::MainCheckout, vec![]));
        }
        let records =
            worktree_records::find(Path::new(repository.common.as_str()), entry.path.as_str())
                .map_err(|_| self.failure(Error::Io, vec![]))?
                .ok_or_else(|| self.failure(Error::InvalidRepository, vec![]))?;
        let folder = standing(Path::new(entry.path.as_str()), &records)
            .map_err(|_| self.failure(Error::Io, vec![]))?
            .ok_or_else(|| self.failure(Error::CheckoutNotFound, vec![]))?;
        Ok(Some(Linked {
            entry,
            records,
            folder,
        }))
    }
}

/// What stands at a recorded path; none where it is not the worktree.
fn standing(recorded: &Path, records: &Path) -> io::Result<Option<Folder>> {
    let metadata = match fs::symlink_metadata(recorded) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == io::ErrorKind::NotFound => {
            // Where not even the drive is there, the folder went with it and comes back with it.
            let reachable = recorded.ancestors().any(Path::exists);
            return Ok(reachable.then_some(Folder::Gone));
        }
        Err(error) => return Err(error),
    };
    let link = !metadata.is_dir();
    // A worktree that was moved can be reached through a link in its place.
    let Ok(folder) = fs::canonicalize(recorded) else {
        return Ok(None);
    };
    if !folder.is_dir() {
        return Ok(None);
    }
    Ok(match worktree_records::git_file(&folder)? {
        GitFile::Names(named) if same(&named, records) => Some(Folder::Whole(folder)),
        GitFile::Absent if !link && made_together(&folder, records) => {
            Some(Folder::Stripped(folder))
        }
        GitFile::Names(_) | GitFile::Absent | GitFile::Other => None,
    })
}

fn same(one: &Path, other: &Path) -> bool {
    matches!((fs::canonicalize(one), fs::canonicalize(other)), (Ok(one), Ok(other)) if one == other)
}

/// Whether `folder` was made when the worktree's records were, as Git makes both. A file system that
/// keeps no creation time proves nothing.
fn made_together(folder: &Path, records: &Path) -> bool {
    let made = |path| fs::metadata(path).and_then(|metadata| metadata.created());
    let (Ok(folder), Ok(records)) = (made(folder), made(records)) else {
        return false;
    };
    folder
        .duration_since(records)
        .unwrap_or_else(|earlier| earlier.duration())
        <= MADE_TOGETHER
}
