//! Creates a worktree, or finishes one that Git was ended in the middle of creating: Git keeps its
//! own lock on such a worktree, and its folder holds the files it had written until then.
use super::{
    Abort, Context, Repository,
    command::Call,
    deletion,
    linked::{Folder, Linked},
};
use crate::worktree_listing::{self, Entry};
use orchbee_capability_node_protocol::{
    AbsoluteCwd, GitReference, WorktreeCheckout, WorktreeCheckoutSelector,
    WorktreeMutationError as Error, WorktreeMutationStage as Stage,
};
use orchbee_git_process::ENDS_WITH_OWNER;
use std::{
    fs,
    io::Read,
    path::Path,
    thread,
    time::{Duration, Instant},
};

/// How long a repeated create waits for the Git of an earlier attempt whose Worker died.
const EARLIER_GIT: Duration = Duration::from_secs(10);

/// What a create was asked for.
pub(super) struct Creation<'a> {
    pub(super) path: &'a AbsoluteCwd,
    pub(super) branch: &'a GitReference,
    pub(super) base: &'a GitReference,
    pub(super) base_optional: bool,
    /// The checkout may be there already, made by an earlier attempt.
    pub(super) repeated: bool,
}

impl Creation<'_> {
    /// The worktree of this branch at this path, where Git lists one.
    fn begun<'r>(&self, repository: &'r Repository) -> Option<&'r Entry> {
        let entries = &repository.entries;
        worktree_listing::position(entries, Path::new(self.path.as_str()))
            .map(|index| &entries[index])
            .filter(|entry| entry.branch.as_ref() == Some(self.branch))
    }

    fn worktree_add(&self) -> [&str; 5] {
        let (path, branch) = (self.path.as_str(), self.branch.as_str());
        ["worktree", "add", "--", path, branch]
    }
}

impl Context<'_> {
    pub(super) fn create(
        &mut self,
        source: &str,
        mut repository: Repository,
        creation: &Creation<'_>,
    ) -> Result<WorktreeCheckout, Abort> {
        let Creation { path, branch, .. } = creation;
        if creation.repeated && !ENDS_WITH_OWNER {
            repository = self.outlast_earlier_git(source, repository, creation)?;
        }
        let complete = match creation.begun(&repository) {
            Some(entry) if entry.unfinished() => self.finish(&repository, entry)?,
            Some(_) if !creation.repeated => {
                // Git refuses it, and before it changes anything, so no later attempt may take it
                // for what this one left.
                self.checkout(source, &creation.worktree_add(), false)?;
                true
            }
            Some(_) => true,
            None => false,
        };
        if !complete {
            self.add(source, creation)?;
        }
        let observed = self.repository(source)?;
        if observed.common != repository.common {
            return Err(self.failure(Error::RepositoryChanged, vec![]));
        }
        let entry = self.select(
            &observed,
            &WorktreeCheckoutSelector::Path((*path).clone()),
            true,
        )?;
        let checkout = self.observe(&observed, entry)?;
        if checkout.branch() != Some(*branch) {
            return Err(self.failure(Error::RepositoryChanged, vec![]));
        }
        Ok(checkout)
    }

    /// Waits for the Git of an earlier attempt whose Worker died. It goes on until it next reports
    /// on the checkout, which ends it, and then takes its worktree away, the record before the
    /// folder.
    fn outlast_earlier_git(
        &mut self,
        source: &str,
        mut repository: Repository,
        creation: &Creation<'_>,
    ) -> Result<Repository, Abort> {
        let began = Instant::now();
        let mut seen = false;
        while began.elapsed() < EARLIER_GIT {
            let at_work = match creation.begun(&repository) {
                Some(entry) => entry.unfinished(),
                None => seen && Path::new(creation.path.as_str()).exists(),
            };
            if !at_work {
                break;
            }
            seen = true;
            self.check()?;
            thread::sleep(Duration::from_millis(100));
            repository = self.repository(source)?;
        }
        Ok(repository)
    }

    fn add(&mut self, source: &str, creation: &Creation<'_>) -> Result<(), Abort> {
        let Creation { branch, base, .. } = creation;
        let branch_ref = format!("refs/heads/{}", branch.as_str());
        let checked = self.git(
            source,
            &["check-ref-format", &branch_ref],
            Stage::CheckBranch,
            false,
        )?;
        if !checked.status.success() {
            return Err(self.failure(Error::InvalidReference, checked.stderr));
        }
        let exists = self.git(
            source,
            &["show-ref", "--verify", "--quiet", &branch_ref],
            Stage::CheckBranch,
            false,
        )?;
        match exists.status.code() {
            Some(0) => {}
            Some(1) => {
                let base = if creation.base_optional && !self.has_commit(source, base)? {
                    "HEAD"
                } else {
                    base.as_str()
                };
                let made = self.branch(source, &["--", branch.as_str(), base])?;
                if !made.status.success() {
                    return Err(self.failure(Error::GitFailed(made.status.code()), made.stderr));
                }
            }
            _ => {
                return Err(self.failure(Error::GitFailed(exists.status.code()), exists.stderr));
            }
        }
        self.checkout(source, &creation.worktree_add(), true)
    }

    /// Runs a command that writes a checkout's files and reports on them as it goes.
    fn checkout(&mut self, at: &str, args: &[&str], mutation: bool) -> Result<(), Abort> {
        let output = self.output(Call {
            at,
            args,
            stage: Stage::Mutate,
            mutation,
            files: true,
            index: None,
            input: vec![],
        })?;
        if !output.status.success() {
            return Err(self.failure(Error::GitFailed(output.status.code()), output.stderr));
        }
        Ok(())
    }

    /// Whether `reference` names a commit here, read before the create changes anything.
    fn has_commit(&mut self, source: &str, reference: &GitReference) -> Result<bool, Abort> {
        let commit = format!("{}^{{commit}}", reference.as_str());
        let found = self.git(
            source,
            &["rev-parse", "--verify", "--quiet", &commit],
            Stage::CheckBranch,
            false,
        )?;
        Ok(found.status.success())
    }

    /// Does what Git still had to do for the unfinished worktree `entry`. Answers `false` where its
    /// folder is gone, so that nothing of it is left and it can be created anew.
    ///
    /// Fails with `Dirty` where somebody has changed a file since, and with `InUse` while another
    /// Git still writes the checkout.
    pub(super) fn finish(&mut self, repository: &Repository, entry: &Entry) -> Result<bool, Abort> {
        let Some(worktree) = self.linked(repository, &entry.path)? else {
            return Err(self.failure(Error::CheckoutNotFound, vec![]));
        };
        let Some(folder) = worktree.folder.path() else {
            self.forget(repository, entry)?;
            return Ok(false);
        };
        let at = repository.root.as_str();
        let path = entry.path.as_str();
        // Git writes the index last, so the files are complete once there is one.
        if !worktree.records.join("index").exists() {
            self.refuse_changed_files(repository, &worktree, folder)?;
            self.release_index(&worktree)?;
            let (records, tree) = worktree.selection(folder);
            self.checkout(
                at,
                &[
                    &records,
                    &tree,
                    "reset",
                    "--hard",
                    "--no-recurse-submodules",
                ],
                true,
            )?;
        }
        if matches!(worktree.folder, Folder::Stripped(_)) {
            self.required(at, &["worktree", "repair", "--", path], Stage::Mutate, true)?;
        }
        self.required(at, &["worktree", "unlock", "--", path], Stage::Mutate, true)?;
        self.run_post_checkout(path)?;
        Ok(true)
    }

    /// Removes the lock that a Git which was ended left on the index.
    fn release_index(&mut self, worktree: &Linked<'_>) -> Result<(), Abort> {
        self.stage = Stage::Mutate;
        let lock = worktree.records.join("index.lock");
        deletion::delete_abandoned(&lock, || self.check())
            .map_err(|stop| self.stopped(&worktree.records, stop))
    }

    /// Fails with `Dirty` where a file holds anything but what Git writes there, or the beginning of
    /// it, as the file does that Git was writing when it was ended.
    fn refuse_changed_files(
        &mut self,
        repository: &Repository,
        worktree: &Linked<'_>,
        folder: &Path,
    ) -> Result<(), Abort> {
        let index = self.index_of_the_rest(repository, worktree, folder)?;
        let (records, tree) = worktree.selection(folder);
        let changed = self.status(
            repository.root.as_str(),
            &[&records, &tree],
            Some(index.path()),
            "no",
            64 * 1024,
        )?;
        for record in changed
            .split(|byte| *byte == 0)
            .filter(|record| !record.is_empty())
        {
            let path = record
                .get(3..)
                .and_then(|path| std::str::from_utf8(path).ok());
            let written_by_git = match path {
                Some(path) => self.written_by_git(repository, worktree, folder, path)?,
                None => false,
            };
            if !written_by_git {
                return Err(self.failure(Error::Dirty, vec![]));
            }
        }
        Ok(())
    }

    /// Whether the file at `path` holds what a checkout writes there, or the beginning of it.
    fn written_by_git(
        &mut self,
        repository: &Repository,
        worktree: &Linked<'_>,
        folder: &Path,
        path: &str,
    ) -> Result<bool, Abort> {
        let Ok(mut file) = fs::File::open(folder.join(path)) else {
            return Ok(false);
        };
        let (records, tree) = worktree.selection(folder);
        let object = format!("HEAD:{path}");
        let mut same = true;
        let exit = self.run(
            Call {
                at: repository.root.as_str(),
                args: &[&records, &tree, "cat-file", "--filters", &object],
                stage: Stage::DirtyCheck,
                mutation: false,
                files: true,
                index: None,
                input: vec![],
            },
            |committed| {
                let mut held = Vec::with_capacity(committed.len());
                let read = (&mut file)
                    .take(committed.len() as u64)
                    .read_to_end(&mut held);
                same = read.is_ok() && committed.starts_with(&held);
                same && held.len() == committed.len()
            },
        )?;
        // Where Git wrote the whole file, nothing may follow it.
        let ended =
            exit.is_none_or(|exit| exit.status.success() && matches!(file.read(&mut [0]), Ok(0)));
        Ok(same && ended)
    }

    /// Runs the hook Git runs once it has created a worktree, whose failure changes nothing about
    /// the finished checkout.
    fn run_post_checkout(&mut self, path: &str) -> Result<(), Abort> {
        let head = self.required(path, &["rev-parse", "HEAD"], Stage::Mutate, false)?;
        let head = String::from_utf8_lossy(&head);
        let head = head.trim_end();
        let before = "0".repeat(head.len());
        let hook = self.run(
            Call {
                at: path,
                args: &[
                    "hook",
                    "run",
                    "--ignore-missing",
                    "post-checkout",
                    "--",
                    &before,
                    head,
                    "1",
                ],
                stage: Stage::Mutate,
                mutation: true,
                files: true,
                index: None,
                input: vec![],
            },
            |_| true,
        );
        match hook {
            Err(Abort::Known(failure)) if failure.error != Error::Cancelled => Ok(()),
            Err(abort) => Err(abort),
            Ok(_) => Ok(()),
        }
    }
}
