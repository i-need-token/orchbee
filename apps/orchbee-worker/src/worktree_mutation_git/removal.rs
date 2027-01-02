//! Removes a linked worktree: its folder, which this owner deletes itself, then the repository's
//! record of it, then the branch where the person asked for that. Git's own `worktree remove` drops
//! the record also when files are left, so that a removal that stops halfway could never be
//! repeated, and on Windows it leaves every junction behind and says that it succeeded. Here the
//! record goes last: until then each attempt finds the same worktree and goes on with what is left.
use super::{
    Abort, Branch, Completion, Context, Repository,
    command::Call,
    deletion::{self, Refusal, Stop},
    linked::{Folder, Linked},
    partial::RestIndex,
    registered,
};
use crate::{git_repository::canonical_path, worktree_listing::Entry, worktree_records};
use orchbee_capability_node_protocol::{
    AbsoluteCwd, WorktreeBranchDeletion, WorktreeCheckout, WorktreeEntryInUse,
    WorktreeMutationError as Error, WorktreeMutationStage as Stage,
};
use orchbee_git_process::is_admissible_path;
use std::{fs, io, path::Path};

impl Context<'_> {
    /// What a removal of the worktree at `path` would meet, for the person who asked for it, or
    /// that nothing is left to remove: no record in this repository and nothing at the path.
    pub(super) fn inspect_removal(
        &mut self,
        repository: &Repository,
        path: &AbsoluteCwd,
    ) -> Result<Completion, Abort> {
        let Some(worktree) = self.linked(repository, path)? else {
            return if gone(Path::new(path.as_str())) {
                Ok(Completion::Removed {
                    path: path.clone(),
                    branch: None,
                    holder_kept: false,
                })
            } else {
                Err(self.failure(Error::CheckoutNotFound, vec![]))
            };
        };
        let dirty = self.holds_changes(repository, &worktree)?;
        let path = worktree
            .folder
            .path()
            .and_then(|folder| canonical_path(folder).ok())
            .unwrap_or_else(|| worktree.entry.path.clone());
        WorktreeCheckout::new(
            repository.root.clone(),
            repository.common.clone(),
            path,
            worktree.entry.branch.clone(),
            dirty,
        )
        .map(Completion::Checkout)
        .map_err(|_| self.failure(Error::TooLarge, vec![]))
    }

    pub(super) fn remove(
        &mut self,
        repository: &Repository,
        path: &AbsoluteCwd,
        force: bool,
    ) -> Result<Completion, Abort> {
        let Some(worktree) = self.linked(repository, path)? else {
            return self.retire_unregistered(path);
        };
        self.refuse_as_git_does(repository, &worktree, force)?;
        let removed = worktree
            .folder
            .path()
            .and_then(|folder| canonical_path(folder).ok())
            .unwrap_or_else(|| worktree.entry.path.clone());
        if let Some(folder) = worktree.folder.path() {
            self.stage = Stage::Mutate;
            let files = deletion::survey(folder, || self.check())
                .map_err(|stop| self.stopped(folder, stop))?;
            if !force && self.holds_changes(repository, &worktree)? {
                return Err(self.failure(Error::Dirty, vec![]));
            }
            self.stage = Stage::Mutate;
            // Without the mark, which a full disk may refuse, a removal that is cut off only asks
            // about the files that it deleted itself the next time.
            let _ = worktree_records::mark_removal(&worktree.records);
            self.changed = true;
            let deleted = deletion::delete(folder, |done| {
                self.progress.set(done, files);
                self.check()
            });
            self.progress.clear();
            deleted.map_err(|stop| self.stopped(folder, stop))?;
            self.remove_link(Path::new(worktree.entry.path.as_str()))?;
        }
        self.forget(repository, worktree.entry)?;
        let observed = self.repository(repository.root.as_str())?;
        if observed.common != repository.common
            || registered(&observed, &worktree.entry.path)
            || !gone(Path::new(worktree.entry.path.as_str()))
        {
            return Err(self.failure(Error::RepositoryChanged, vec![]));
        }
        Ok(Completion::Removed {
            path: removed,
            branch: None,
            holder_kept: false,
        })
    }

    /// Has the repository drop its record of a worktree whose folder is gone.
    pub(super) fn forget(&mut self, repository: &Repository, entry: &Entry) -> Result<(), Abort> {
        let mut args = vec!["worktree", "remove"];
        if entry.unfinished() {
            // Git's own lock on a worktree it never finished gives way to nothing less.
            args.extend(["--force", "--force"]);
        }
        args.extend(["--", entry.path.as_str()]);
        self.required(repository.root.as_str(), &args, Stage::Mutate, true)?;
        Ok(())
    }

    /// Removes the link that a moved worktree was reached through, once its folder is gone.
    fn remove_link(&mut self, path: &Path) -> Result<(), Abort> {
        if gone(path) {
            return Ok(());
        }
        deletion::delete_link(path).map_err(|error| self.refused(path, path, &error))
    }

    /// Makes the refusals that `git worktree remove` makes before it touches anything, in its words.
    fn refuse_as_git_does(
        &mut self,
        repository: &Repository,
        worktree: &Linked<'_>,
        force: bool,
    ) -> Result<(), Abort> {
        if let Some(reason) = &worktree.entry.lock
            && !worktree.entry.unfinished()
        {
            let reason = if reason.is_empty() {
                ";".to_owned()
            } else {
                format!(", lock reason: {reason}")
            };
            return Err(self.git_refusal(&format!(
                "fatal: cannot remove a locked working tree{reason}\n\
                 use 'remove -f -f' to override or unlock first\n"
            )));
        }
        if !force
            && let Some(folder) = worktree.folder.path()
            && self.has_submodules(repository, worktree, folder)?
        {
            return Err(self.git_refusal(
                "fatal: working trees containing submodules cannot be moved or removed\n",
            ));
        }
        Ok(())
    }

    pub(super) fn git_refusal(&self, words: &str) -> Abort {
        let mut words = words.as_bytes().to_vec();
        words.truncate(orchbee_capability_node_protocol::MAXIMUM_WORKTREE_DIAGNOSTIC_BYTES);
        self.failure(Error::GitFailed(Some(128)), words)
    }

    /// Whether the worktree has a submodule's repository, whose own commits a status does not show.
    fn has_submodules(
        &mut self,
        repository: &Repository,
        worktree: &Linked<'_>,
        folder: &Path,
    ) -> Result<bool, Abort> {
        if worktree.records.join("modules").is_dir() {
            return Ok(true);
        }
        let (records, tree) = worktree.selection(folder);
        let mut record = Vec::new();
        let mut found = false;
        let exit = self.run(
            Call {
                at: repository.root.as_str(),
                args: &[&records, &tree, "ls-files", "--stage", "-z"],
                stage: Stage::Select,
                mutation: false,
                files: false,
                index: None,
                input: vec![],
            },
            |bytes| {
                for part in bytes.split_inclusive(|byte| *byte == 0) {
                    record.extend_from_slice(part);
                    if record.pop_if(|byte| *byte == 0).is_none() {
                        break;
                    }
                    // `160000 <object> <stage>\t<path>` is a submodule's commit.
                    found |= record.starts_with(b"160000 ")
                        && record
                            .splitn(2, |byte| *byte == b'\t')
                            .nth(1)
                            .and_then(|path| std::str::from_utf8(path).ok())
                            .is_none_or(|path| folder.join(path).join(".git").exists());
                    record.clear();
                }
                !found
            },
        )?;
        self.succeeded(exit)?;
        Ok(found)
    }

    /// Whether the worktree holds work that no commit has, as `git status` counts it. Files that a
    /// removal deleted before it was cut off, or that a checkout never got to, are no such work.
    fn holds_changes(
        &mut self,
        repository: &Repository,
        worktree: &Linked<'_>,
    ) -> Result<bool, Abort> {
        let Some(folder) = worktree.folder.path() else {
            return Ok(false);
        };
        let partial = matches!(worktree.folder, Folder::Stripped(_))
            || worktree.entry.unfinished()
            || worktree_records::removal_began(&worktree.records);
        let index = if partial {
            Some(self.index_of_the_rest(repository, worktree, folder)?)
        } else {
            None
        };
        let (records, tree) = worktree.selection(folder);
        let changes = self.status(
            repository.root.as_str(),
            &[&records, &tree],
            index.as_ref().map(RestIndex::path),
            "normal",
            1,
        )?;
        Ok(!changes.is_empty())
    }

    pub(super) fn stopped(&self, folder: &Path, stop: Stop<Abort>) -> Abort {
        match stop {
            Stop::Caller(abort) => abort,
            Stop::Refused { path, error } => self.refused(folder, &path, &error),
        }
    }

    /// The failure for an entry of `folder` that the system does not let go.
    pub(super) fn refused(&self, folder: &Path, path: &Path, error: &io::Error) -> Abort {
        let relative = path.strip_prefix(folder).unwrap_or(path);
        match Refusal::of(path, error) {
            Refusal::InUse { program } => {
                let entry = WorktreeEntryInUse::new(printable(relative), None).ok();
                let named = WorktreeEntryInUse::new(printable(relative), program).ok();
                match named.or(entry) {
                    Some(entry) => self.failure(Error::InUse(entry), vec![]),
                    None => self.failure(Error::Io, vec![]),
                }
            }
            Refusal::Other => {
                let mut words = format!(
                    "error: failed to delete '{}': {error}\n",
                    if relative.as_os_str().is_empty() {
                        path.display()
                    } else {
                        relative.display()
                    }
                )
                .into_bytes();
                let maximum = orchbee_capability_node_protocol::MAXIMUM_WORKTREE_DIAGNOSTIC_BYTES;
                words.drain(..words.len().saturating_sub(maximum));
                self.failure(Error::Io, words)
            }
        }
    }

    /// Deletes the branch a removal was asked to delete once its checkout is gone, only while the
    /// branch still names the commit the person saw. No branch outcome fails the removal.
    pub(super) fn with_branch(
        &mut self,
        source: &str,
        removed: Completion,
        deletion: Option<&WorktreeBranchDeletion>,
    ) -> Result<Completion, Abort> {
        let (
            Completion::Removed {
                path, holder_kept, ..
            },
            Some(deletion),
        ) = (&removed, deletion)
        else {
            return Ok(removed);
        };
        let holder_kept = *holder_kept;
        let reference = format!("refs/heads/{}", deletion.branch.as_str());
        let named = match self.git(
            source,
            &["rev-parse", "--verify", "--quiet", &reference],
            Stage::Verify,
            false,
        ) {
            Ok(output) => output,
            Err(Abort::PhysicalUnknown) => return Err(Abort::PhysicalUnknown),
            // Nothing was deleted.
            Err(Abort::Known(_)) => {
                return Ok(Completion::Removed {
                    path: path.clone(),
                    branch: Some(Branch::Failed {
                        diagnostics: vec![],
                    }),
                    holder_kept,
                });
            }
        };
        let outcome = match named.status.code() {
            Some(0)
                if named.stdout.strip_suffix(b"\n") == Some(deletion.tip.as_str().as_bytes()) =>
            {
                match self.branch(source, &["-D", "--", deletion.branch.as_str()]) {
                    Ok(output) if output.status.success() => Branch::Deleted,
                    Ok(output) => Branch::failed(output.stderr).unwrap_or(Branch::Unknown),
                    Err(Abort::PhysicalUnknown) => return Err(Abort::PhysicalUnknown),
                    Err(Abort::Known(_)) => Branch::Unknown,
                }
            }
            Some(0) => Branch::Moved,
            // `--verify --quiet` exits 1 for a branch that no longer exists.
            Some(1) if named.stdout.is_empty() => Branch::Deleted,
            _ => Branch::Failed {
                diagnostics: vec![],
            },
        };
        Ok(Completion::Removed {
            path: path.clone(),
            branch: Some(outcome),
            holder_kept,
        })
    }

    /// Settles a worktree Git no longer lists. Without its record nothing proves what a folder at
    /// its path is, so it goes only if it holds no file: `git worktree remove` on Windows forgets a
    /// worktree and leaves the junctions in it, with the folders that hold them.
    fn retire_unregistered(&mut self, path: &AbsoluteCwd) -> Result<Completion, Abort> {
        let target = Path::new(path.as_str());
        let kept = Err(self.failure(Error::CheckoutNotFound, vec![]));
        if !is_admissible_path(target) {
            return kept;
        }
        if !gone(target) {
            self.stage = Stage::Mutate;
            if !deletion::delete_without_files(target, || self.check())
                .map_err(|stop| self.stopped(target, stop))?
            {
                return kept;
            }
            self.changed = true;
        }
        Ok(Completion::Removed {
            path: path.clone(),
            branch: None,
            holder_kept: false,
        })
    }
}

/// The files that a file manager leaves in each folder it shows, and makes again when needed.
const SHOWN_FOLDER_FILES: [&str; 2] = [".DS_Store", "Thumbs.db"];

/// Deletes the folder that held a removed checkout, unless something else is in it. One that is
/// empty and only in use goes unnoticed: nothing of anybody's is left.
pub(super) fn with_holder(removed: Completion) -> Completion {
    let Completion::Removed { path, branch, .. } = removed else {
        return removed;
    };
    let holder = Path::new(path.as_str()).parent();
    let holder_kept = holder.is_some_and(|holder| {
        let Ok(entries) = fs::read_dir(holder) else {
            return false;
        };
        let names: Vec<_> = entries.flatten().map(|entry| entry.file_name()).collect();
        if names
            .iter()
            .any(|name| !SHOWN_FOLDER_FILES.iter().any(|shown| name == shown))
        {
            return true;
        }
        for name in names {
            let _ = fs::remove_file(holder.join(name));
        }
        let _ = fs::remove_dir(holder);
        false
    });
    Completion::Removed {
        path,
        branch,
        holder_kept,
    }
}

/// Whether nothing stands at `path`. A path that cannot be looked at proves nothing.
pub(super) fn gone(path: &Path) -> bool {
    fs::symlink_metadata(path).is_err_and(|error| error.kind() == io::ErrorKind::NotFound)
}

/// An entry's path below the worktree in the form a person reads it, or the folder nearest to it
/// whose path can be shown; none for the worktree's own folder.
fn printable(relative: &Path) -> Option<String> {
    let mut names = relative
        .components()
        .map(|component| component.as_os_str().to_str())
        .take_while(|name| name.is_some_and(|name| !name.contains(char::is_control)))
        .flatten()
        .collect::<Vec<_>>();
    loop {
        let path = names.join("/");
        if path.len() <= orchbee_capability_node_protocol::MAXIMUM_WORKTREE_IN_USE_PATH_BYTES {
            return (!path.is_empty()).then_some(path);
        }
        names.pop();
    }
}
