//! Git worktree effects; the job slot owns this function's whole lifetime.
use crate::{
    git_repository::canonical_path,
    worktree_listing::{self, Entry},
    worktree_mutation_job::Progress,
};
use orchbee_capability_node_protocol::{
    AbsoluteCwd, WorktreeBranchDeletionOutcome as Branch, WorktreeCheckout,
    WorktreeCheckoutSelector, WorktreeMutation, WorktreeMutationCompletion as Completion,
    WorktreeMutationEffect, WorktreeMutationError as Error, WorktreeMutationFailure,
    WorktreeMutationIntent, WorktreeMutationStage as Stage,
};
use orchbee_git_process::checkout_spelling;
use std::{
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};

mod command;
mod creation;
mod deletion;
mod linked;
mod partial;
mod removal;

struct Context<'a> {
    /// Whether the job was told to end.
    cancelled: &'a dyn Fn() -> bool,
    progress: &'a Progress,
    /// How long a command that reads or writes the checkout's files may say nothing.
    files_silence: Duration,
    trust: bool,
    changed: bool,
    stage: Stage,
}

enum Abort {
    Known(WorktreeMutationFailure),
    PhysicalUnknown,
}

struct Repository {
    root: AbsoluteCwd,
    common: AbsoluteCwd,
    entries: Vec<Entry>,
}

/// Options for a Git that only looks at a checkout: it starts no file system monitor, which would
/// stay in a folder that is to be deleted, and takes no answer from one.
const LOOKING: [&str; 4] = [
    "-c",
    "core.fsmonitor=false",
    "-c",
    "core.untrackedCache=false",
];

pub(crate) fn run(
    intent: WorktreeMutationIntent,
    cancel: &AtomicBool,
    progress: &Progress,
) -> Result<Completion, ()> {
    run_until(intent, &|| cancel.load(Ordering::Relaxed), progress)
}

fn run_until(
    intent: WorktreeMutationIntent,
    cancelled: &dyn Fn() -> bool,
    progress: &Progress,
) -> Result<Completion, ()> {
    let mut context = Context {
        cancelled,
        progress,
        files_silence: command::FILES_SILENCE,
        trust: intent.trust_repository(),
        changed: false,
        stage: Stage::Probe,
    };
    match execute(&mut context, &intent) {
        Ok(value) => Ok(value),
        Err(Abort::Known(failure)) => Ok(Completion::Failed(failure)),
        Err(Abort::PhysicalUnknown) => Err(()),
    }
}

fn execute(
    context: &mut Context<'_>,
    intent: &WorktreeMutationIntent,
) -> Result<Completion, Abort> {
    context.check()?;
    let source = canonical_path(Path::new(intent.source().as_str()))
        .map_err(|_| context.failure(Error::InvalidRepository, vec![]))?;
    let repository = context.repository(source.as_str())?;
    match intent.mutation() {
        WorktreeMutation::InspectSource => {
            let top = context.required(
                source.as_str(),
                &["rev-parse", "--show-toplevel"],
                Stage::Probe,
                false,
            )?;
            let top = std::str::from_utf8(&top)
                .map_err(|_| context.failure(Error::InvalidRepository, vec![]))?;
            let path = canonical_path(Path::new(top.trim_end_matches(['\r', '\n'])))
                .map_err(|_| context.failure(Error::InvalidRepository, vec![]))?;
            let entry =
                context.select(&repository, &WorktreeCheckoutSelector::Path(path), false)?;
            context
                .observe(&repository, entry)
                .map(Completion::Checkout)
        }
        WorktreeMutation::Create {
            path,
            branch,
            base,
            base_optional,
            repeated,
            follow_remote,
        } => context
            .create(
                source.as_str(),
                repository,
                &creation::Creation {
                    path,
                    branch,
                    base,
                    base_optional: *base_optional,
                    repeated: *repeated,
                    follow_remote: *follow_remote,
                },
            )
            .map(Completion::Checkout),
        WorktreeMutation::InspectCreate {
            path,
            branch,
            base,
            base_optional,
            follow_remote,
        } => context
            .inspect_create(
                source.as_str(),
                &repository,
                &creation::Creation {
                    path,
                    branch,
                    base,
                    base_optional: *base_optional,
                    repeated: false,
                    follow_remote: *follow_remote,
                },
            )
            .map(Completion::CreateInspected),
        WorktreeMutation::Open(selector) => {
            let entry = context.select(&repository, selector, false)?;
            if entry.unfinished() && !context.finish(&repository, entry)? {
                return Err(context.failure(Error::CheckoutNotFound, vec![]));
            }
            context
                .observe(&repository, entry)
                .map(Completion::Checkout)
        }
        WorktreeMutation::InspectRemove { path } => context.inspect_removal(&repository, path),
        WorktreeMutation::Remove {
            path,
            expected_common_directory,
            force,
            delete_branch,
            with_holder,
        } => {
            let expected = canonical_path(Path::new(expected_common_directory.as_str()))
                .map_err(|_| context.failure(Error::RepositoryChanged, vec![]))?;
            if expected != repository.common {
                return Err(context.failure(Error::RepositoryChanged, vec![]));
            }
            let removed = context.remove(&repository, path, *force)?;
            let removed = if *with_holder {
                removal::with_holder(removed)
            } else {
                removed
            };
            // The checkout may have been the source, and it is gone now.
            context.with_branch(repository.root.as_str(), removed, delete_branch.as_ref())
        }
    }
}

impl Context<'_> {
    fn repository(&mut self, source: &str) -> Result<Repository, Abort> {
        let stage = if self.changed {
            Stage::Verify
        } else {
            Stage::Probe
        };
        let common = self.required(
            source,
            &["rev-parse", "--path-format=absolute", "--git-common-dir"],
            stage,
            false,
        )?;
        let common = std::str::from_utf8(&common)
            .map_err(|_| self.failure(Error::InvalidRepository, vec![]))?;
        let common = canonical_path(Path::new(common.trim_end_matches(['\r', '\n'])))
            .map_err(|_| self.failure(Error::InvalidRepository, vec![]))?;
        let listing = self.required(
            source,
            &["worktree", "list", "--porcelain", "-z"],
            stage,
            false,
        )?;
        let entries = worktree_listing::parse(&listing)
            .map_err(|_| self.failure(Error::InvalidRepository, vec![]))?;
        let first = entries
            .first()
            .ok_or_else(|| self.failure(Error::InvalidRepository, vec![]))?;
        let root = canonical_path(Path::new(first.path.as_str()))
            .map_err(|_| self.failure(Error::InvalidRepository, vec![]))?;
        Ok(Repository {
            root,
            common,
            entries,
        })
    }

    fn select<'a>(
        &mut self,
        repository: &'a Repository,
        selector: &WorktreeCheckoutSelector,
        linked_only: bool,
    ) -> Result<&'a Entry, Abort> {
        self.stage = if self.changed {
            Stage::Verify
        } else {
            Stage::Select
        };
        let target = match selector {
            WorktreeCheckoutSelector::Path(path) => Some(
                canonical_path(Path::new(path.as_str()))
                    .map_err(|_| self.failure(Error::CheckoutNotFound, vec![]))?,
            ),
            WorktreeCheckoutSelector::Branch(_) => None,
        };
        let mut matching =
            repository
                .entries
                .iter()
                .enumerate()
                .filter(|(_, entry)| match selector {
                    WorktreeCheckoutSelector::Path(_) => {
                        canonical_path(Path::new(entry.path.as_str())).ok().as_ref()
                            == target.as_ref()
                    }
                    WorktreeCheckoutSelector::Branch(branch) => {
                        entry.branch.as_ref() == Some(branch)
                    }
                });
        let Some((index, entry)) = matching.next() else {
            return Err(self.failure(Error::CheckoutNotFound, vec![]));
        };
        if matching.next().is_some() {
            return Err(self.failure(Error::AmbiguousCheckout, vec![]));
        }
        if (linked_only && index == 0) || entry.bare {
            return Err(self.failure(Error::MainCheckout, vec![]));
        }
        Ok(entry)
    }

    fn observe(
        &mut self,
        repository: &Repository,
        entry: &Entry,
    ) -> Result<WorktreeCheckout, Abort> {
        let path = canonical_path(Path::new(entry.path.as_str()))
            .map_err(|_| self.failure(Error::CheckoutNotFound, vec![]))?;
        let common = self.required(
            path.as_str(),
            &["rev-parse", "--path-format=absolute", "--git-common-dir"],
            Stage::Verify,
            false,
        )?;
        let common = std::str::from_utf8(&common)
            .map_err(|_| self.failure(Error::RepositoryChanged, vec![]))?;
        if canonical_path(Path::new(common.trim_end_matches(['\r', '\n'])))
            .ok()
            .as_ref()
            != Some(&repository.common)
        {
            return Err(self.failure(Error::RepositoryChanged, vec![]));
        }
        let changes = self.status(path.as_str(), &[], None, "normal", 1)?;
        WorktreeCheckout::new(
            repository.root.clone(),
            repository.common.clone(),
            path,
            entry.branch.clone(),
            !changes.is_empty(),
        )
        .map_err(|_| self.failure(Error::TooLarge, vec![]))
    }

    /// What `git status` lists in the checkout at `at`, or in the one `selection` names, until
    /// `enough` bytes are there: nothing where a commit has everything. `index` stands in for the
    /// checkout's own.
    fn status(
        &mut self,
        at: &str,
        selection: &[&str],
        index: Option<&Path>,
        untracked: &str,
        enough: usize,
    ) -> Result<Vec<u8>, Abort> {
        let untracked = format!("--untracked-files={untracked}");
        let mut args = LOOKING.to_vec();
        args.extend(selection);
        args.extend([
            "status",
            "--porcelain=v1",
            "-z",
            &untracked,
            "--ignore-submodules=none",
        ]);
        let mut listed = Vec::new();
        let exit = self.run(
            command::Call {
                at,
                args: &args,
                stage: Stage::DirtyCheck,
                mutation: false,
                files: true,
                index,
                input: vec![],
            },
            |bytes| {
                listed.extend_from_slice(bytes);
                listed.len() < enough
            },
        )?;
        self.succeeded(exit)?;
        Ok(listed)
    }
}

/// Git lists checkout paths as recorded; compare them without touching the filesystem.
fn registered(repository: &Repository, path: &AbsoluteCwd) -> bool {
    let path = checkout_spelling(path.as_str());
    repository
        .entries
        .iter()
        .any(|entry| checkout_spelling(entry.path.as_str()) == path)
}

fn failed(stage: Stage, changed: bool, error: Error, diagnostics: Vec<u8>) -> Abort {
    Abort::Known(
        WorktreeMutationFailure::new(
            stage,
            if changed {
                WorktreeMutationEffect::MayHaveChanged
            } else {
                WorktreeMutationEffect::None
            },
            error,
            diagnostics,
        )
        .expect("bounded Git diagnostics"),
    )
}

#[cfg(test)]
mod tests;
