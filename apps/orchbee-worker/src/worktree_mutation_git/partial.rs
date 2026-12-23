//! A checkout that lacks files although nobody deleted them: a removal had begun to delete it, or
//! its creation was cut off. An index of this owner's own leaves the missing files out, so that Git
//! sees only what somebody changed in the rest.
use super::{Abort, Context, LOOKING, Repository, command::Call, linked::Linked};
use orchbee_capability_node_protocol::{
    WorktreeMutationError as Error, WorktreeMutationStage as Stage,
};
use std::{
    fs, io,
    path::{Path, PathBuf},
};

/// The most the names of a checkout's missing files may take.
const MAXIMUM_NAMES_BYTES: usize = 64 * 1024 * 1024;

/// The index of what is left of a checkout. It stands beside the worktree's own and goes with this
/// value.
pub(super) struct RestIndex(PathBuf);

impl RestIndex {
    pub(super) fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for RestIndex {
    fn drop(&mut self) {
        // Git deletes the worktree's records as a whole, so a file left here goes with them.
        let _ = fs::remove_file(&self.0);
    }
}

impl Context<'_> {
    /// An index that knows the worktree's missing files as left out on purpose. A status with it
    /// lists none of them, and still reads the ignore files among them as they were committed, so
    /// that what they ignored does not look new.
    pub(super) fn index_of_the_rest(
        &mut self,
        repository: &Repository,
        worktree: &Linked<'_>,
        folder: &Path,
    ) -> Result<RestIndex, Abort> {
        self.stage = Stage::DirtyCheck;
        let index = RestIndex(worktree.records.join("orchbee-index"));
        // An earlier Worker may have been ended while its Git held this lock.
        let _ = fs::remove_file(worktree.records.join("orchbee-index.lock"));
        let (records, tree) = worktree.selection(folder);
        let own = |context: &mut Self, args: &[&str], input: Vec<u8>, kept: &mut Vec<u8>| {
            let mut all = LOOKING.to_vec();
            all.extend([records.as_str(), tree.as_str()]);
            all.extend(args);
            let ended = context.run(
                Call {
                    at: repository.root.as_str(),
                    args: &all,
                    stage: Stage::DirtyCheck,
                    mutation: false,
                    files: true,
                    index: Some(&index.0),
                    input,
                },
                |bytes| {
                    kept.extend_from_slice(bytes);
                    kept.len() <= MAXIMUM_NAMES_BYTES
                },
            )?;
            match ended {
                Some(exit) => context.succeeded(Some(exit)),
                None => Err(context.failure(Error::TooLarge, vec![])),
            }
        };
        match copied(&worktree.records.join("index"), &index.0) {
            Ok(()) => {}
            // Git writes the index only once a checkout is complete.
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                own(self, &["read-tree", "HEAD"], vec![], &mut Vec::new())?;
            }
            Err(error) => {
                return Err(self.refused(&worktree.records, &index.0, &error));
            }
        }
        let mut missing = Vec::new();
        own(self, &["ls-files", "--deleted", "-z"], vec![], &mut missing)?;
        if !missing.is_empty() {
            own(
                self,
                &["update-index", "-z", "--skip-worktree", "--stdin"],
                missing,
                &mut Vec::new(),
            )?;
        }
        Ok(index)
    }
}

/// Copies an index with the time it was written, which tells Git the files that may have changed in
/// the same moment.
fn copied(from: &Path, to: &Path) -> io::Result<()> {
    let written = fs::metadata(from)?.modified()?;
    fs::copy(from, to)?;
    fs::File::options()
        .write(true)
        .open(to)?
        .set_modified(written)
}
