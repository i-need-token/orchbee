//! `git.pick` and `git.revert`: applying commits to the current branch, or taking them back, several
//! at once; and `git.sequence`, which goes on with whatever stopped.
//!
//! A commit that changes nothing here is passed over, as a rebase passes over it: Git would stop at
//! it with nothing to resolve. Only when none of them changes anything is that the answer.

use super::{begin, idle, object, run};
use crate::git::{
    command::Access,
    discovery::Found,
    errors::{Classifier, GitError, GitErrorCode, GraphStep},
    mutations::Context,
    runner, status,
};
use orchbee_files_protocol::{RepositoryOperation, SequenceAction, SequenceOperation};
use std::fs;

/// Commits to apply.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(in crate::git) struct Apply {
    pub(in crate::git) what: Applied,
    /// In the order they are applied.
    pub(in crate::git) commits: Vec<String>,
    /// The parent, from 1, against which a merge's change is taken.
    pub(in crate::git) mainline: Option<u64>,
    /// Commits each; otherwise all of them stay as staged changes.
    pub(in crate::git) commit: bool,
}

/// What of each commit is applied.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::git) enum Applied {
    /// Its change; with `origin`, the new message names it.
    Pick { origin: bool },
    /// Its change taken back.
    Revert,
}

/// `git.pick` or `git.revert`. Unless it stops at a conflict or after the first commit, a failure
/// leaves nothing in progress.
pub(super) fn apply(found: &Found, apply: &Apply, context: &Context<'_>) -> Result<(), GitError> {
    idle(found)?;
    let commits = checked(found, apply, context)?;
    let mainline = apply.mainline.map(|parent| parent.to_string());
    let (command, step) = match apply.what {
        Applied::Pick { .. } => ("cherry-pick", GraphStep::Pick),
        Applied::Revert => ("revert", GraphStep::Revert),
    };
    let mut arguments = vec![command];
    match apply.what {
        Applied::Pick { origin: true } => arguments.push("-x"),
        Applied::Pick { origin: false } => {}
        Applied::Revert => arguments.push("--no-edit"),
    }
    if let Some(mainline) = &mainline {
        arguments.extend(["-m", mainline]);
    }
    if !apply.commit {
        arguments.push("--no-commit");
    }
    arguments.extend(apply.commits.iter().map(String::as_str));
    arguments.push("--");
    let applied = begin(found, &arguments, step, context).map(drop);
    let (ended, passed) = past_empty(found, applied, command, step, context);
    let conflicted = [
        Some(GitErrorCode::CherryPickConflict),
        Some(GitErrorCode::RevertConflict),
    ];
    match ended {
        Ok(()) if passed == commits => Err(GitError::git(GitErrorCode::NothingToCommit)),
        Err(error) if !conflicted.contains(&error.git_error_code) => {
            let left = left(found);
            if left == 0 || left == commits {
                forget(found, command, step, context);
            }
            Err(error)
        }
        ended => ended,
    }
}

/// `git.sequence`.
pub(super) fn sequence(
    found: &Found,
    operation: SequenceOperation,
    action: SequenceAction,
    context: &Context<'_>,
) -> Result<(), GitError> {
    let (command, step) = match operation {
        SequenceOperation::Merge => ("merge", GraphStep::Merge),
        SequenceOperation::Rebase => ("rebase", GraphStep::Rebase),
        SequenceOperation::CherryPick => ("cherry-pick", GraphStep::Pick),
        SequenceOperation::Revert => ("revert", GraphStep::Revert),
    };
    let action = match action {
        SequenceAction::Continue => "--continue",
        SequenceAction::Skip => "--skip",
        SequenceAction::Abort => "--abort",
    };
    let went = run(found, &[command, action], step, context).map(drop);
    past_empty(found, went, command, step, context).0
}

/// How many commits there are to apply. A commit that is not here, and a merge without a parent to
/// take its change against, are refused before anything is applied: Git only meets them on the way.
fn checked(found: &Found, apply: &Apply, context: &Context<'_>) -> Result<usize, GitError> {
    let mut command = found.command(Access::Read, None);
    command.args(["rev-list", "--no-walk=unsorted", "--parents"]);
    for commit in &apply.commits {
        command.arg(object(commit)?);
    }
    command.arg("--");
    let ran = runner::run(command, Vec::new(), context.limits, context.output)?
        .checked(Classifier::General)?;
    let listed = String::from_utf8_lossy(&ran.stdout);
    let merge = listed.lines().any(|line| line.split(' ').count() > 2);
    if merge && apply.mainline.is_none() {
        return Err(GitError::git(GitErrorCode::MainlineRequired));
    }
    Ok(listed.lines().count())
}

/// Goes on past every commit that changes nothing here, from how the command `ended` that met the
/// first; how the last one ended, and how many commits it passed over.
fn past_empty(
    found: &Found,
    ended: Result<(), GitError>,
    command: &str,
    step: GraphStep,
    context: &Context<'_>,
) -> (Result<(), GitError>, usize) {
    let (mut ended, mut passed) = (ended, 0);
    let mut before = usize::MAX;
    while matches!(&ended, Err(error) if error.git_error_code == Some(GitErrorCode::NothingToCommit))
        && status::operation(&found.git_dir) != RepositoryOperation::None
    {
        // Each step takes at least one commit off the list, or it leads nowhere.
        let left = left(found);
        if left >= before {
            break;
        }
        before = left;
        ended = run(found, &[command, "--skip"], step, context).map(drop);
        passed += 1;
    }
    (ended, passed)
}

/// How many of several commits are still to be applied, the one it stopped at included.
fn left(found: &Found) -> usize {
    fs::read_to_string(found.git_dir.join("sequencer/todo"))
        .unwrap_or_default()
        .lines()
        .filter(|line| line.starts_with("pick ") || line.starts_with("revert "))
        .count()
}

/// Leaves no trace of applying commits that applied none. Whether that succeeds is no matter: why
/// they were not applied is the answer.
fn forget(found: &Found, command: &str, step: GraphStep, context: &Context<'_>) {
    let stopped = ["CHERRY_PICK_HEAD", "REVERT_HEAD"]
        .iter()
        .any(|name| found.git_dir.join(name).exists());
    // Without a commit it stopped at, there are no changes of it to take back.
    let action = if stopped { "--abort" } else { "--quit" };
    let _ = run(found, &[command, action], step, context);
}
