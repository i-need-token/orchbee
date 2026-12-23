//! `git.merge-with`. Git merges by itself, except that it never commits a squash: that takes a merge
//! that stages the result, then a commit. Here both happen or neither does, unless the merge stops
//! at a conflict, which leaves the state Git leaves.
//!
//! Git applies stashed changes again when a merge is committed, but at once when the branch could
//! just have moved forward, where a squash would then commit what was staged before. That one keeps
//! its stash until the squash is committed.

use super::{idle, once, run, run_with};
use crate::git::{
    branching::{NOTHING_TO_STASH, mentions, name, resolve},
    discovery::Found,
    errors::{Classifier, GitError, GitErrorCode, GraphStep},
    mutations::{Context, retried},
};
use orchbee_files_protocol::FastForward;

/// `git.merge-with`.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(in crate::git) struct MergeWith {
    pub(in crate::git) revision: String,
    pub(in crate::git) fast_forward: FastForward,
    /// Takes the changes as one ordinary commit instead of a merge.
    pub(in crate::git) squash: bool,
    /// Commits the result; otherwise it stays as staged changes.
    pub(in crate::git) commit: bool,
    /// The new commit's message; none takes the one Git writes.
    pub(in crate::git) message: Option<String>,
    /// Stashes uncommitted changes meanwhile.
    pub(in crate::git) autostash: bool,
}

/// `git.merge-with`.
pub(super) fn merge(
    found: &Found,
    merge: &MergeWith,
    context: &Context<'_>,
) -> Result<(), GitError> {
    idle(found)?;
    if merge.squash && merge.commit {
        return squash(found, merge, context);
    }
    let autostash = autostash(merge.autostash);
    let mut arguments = vec!["-c", &autostash, "merge"];
    if merge.squash {
        arguments.extend(["--squash", forward(merge.fast_forward)]);
    } else {
        arguments.push("--no-squash");
        arguments.push(match merge.fast_forward {
            FastForward::Never => "--no-ff",
            allowed => forward(allowed),
        });
        arguments.push(if merge.commit {
            "--commit"
        } else {
            "--no-commit"
        });
    }
    match message(merge) {
        Some(message) => arguments.extend(["-m", message]),
        None => arguments.push("--no-edit"),
    }
    arguments.push(name(&merge.revision)?);
    run(found, &arguments, GraphStep::Merge, context).map(drop)
}

/// A squash and its commit.
fn squash(found: &Found, merge: &MergeWith, context: &Context<'_>) -> Result<(), GitError> {
    let revision = name(&merge.revision)?;
    let ancestor = once(
        found,
        &["merge-base", "--is-ancestor", "HEAD", revision],
        &[],
        context,
    )?;
    let forwards = !ancestor.exited_with(1);
    if forwards {
        ancestor.checked(Classifier::General)?;
    }
    if !merge.autostash && staged(found, context)? {
        // They would become part of the squash.
        return Err(GitError::git(GitErrorCode::DirtyWorkTree));
    }
    let stashed = if merge.autostash && forwards {
        stash(found, context)?
    } else {
        None
    };
    let kept = autostash(merge.autostash && !forwards);
    let arguments = [
        "-c",
        &kept,
        "merge",
        "--squash",
        forward(merge.fast_forward),
        revision,
    ];
    if let Err(error) = run(found, &arguments, GraphStep::Merge, context) {
        // Only a merge that is no fast-forward conflicts, and Git holds the stash of that one.
        restore(found, stashed.as_deref(), context);
        return Err(error);
    }
    let committed = if staged(found, context)? {
        let mut arguments = vec!["commit", "--quiet"];
        let message = message(merge);
        arguments.extend(match message {
            Some(_) => ["--file", "-"].as_slice(),
            None => &["--no-edit"],
        });
        let message = message.unwrap_or_default().as_bytes();
        run_with(found, &arguments, message, GraphStep::Merge, context).map(drop)
    } else {
        Err(GitError::git(GitErrorCode::NothingToCommit))
    };
    if committed.is_ok() {
        restore(found, stashed.as_deref(), context);
        return Ok(());
    }
    // Taking the squash back also moves a stash that Git holds to the list.
    let before = resolve(found, "refs/stash", context)?;
    run(
        found,
        &["reset", "--quiet", "--merge"],
        GraphStep::Reset,
        context,
    )?;
    let listed = resolve(found, "refs/stash", context)?;
    let held = listed.filter(|listed| Some(listed) != before.as_ref());
    restore(found, stashed.as_deref().or(held.as_deref()), context);
    committed
}

/// The message the request gives; an empty one is none.
fn message(merge: &MergeWith) -> Option<&str> {
    merge
        .message
        .as_deref()
        .filter(|message| !message.trim().is_empty())
}

/// How a merge may move the branch forward, for one that need not make a merge commit.
const fn forward(fast_forward: FastForward) -> &'static str {
    match fast_forward {
        FastForward::Only => "--ff-only",
        FastForward::Allow | FastForward::Never => "--ff",
    }
}

/// The setting that makes a merge stash uncommitted changes meanwhile or not, whatever the user's
/// configuration says. A Git too old for it passes over it.
fn autostash(stash: bool) -> String {
    format!("merge.autoStash={stash}")
}

/// Whether anything is staged.
fn staged(found: &Found, context: &Context<'_>) -> Result<bool, GitError> {
    let ran = once(found, &["diff", "--cached", "--quiet", "--"], &[], context)?;
    if ran.exited_with(1) {
        return Ok(true);
    }
    ran.checked(Classifier::General).map(|_| false)
}

/// Stashes the uncommitted changes; the stash's commit, or none without changes.
fn stash(found: &Found, context: &Context<'_>) -> Result<Option<String>, GitError> {
    let ran = retried(context, || {
        // Git's own name for what it stashes meanwhile.
        once(
            found,
            &["stash", "push", "--message", "autostash"],
            &[],
            context,
        )?
        .checked(Classifier::Stash)
    })?;
    if mentions(&ran, NOTHING_TO_STASH) {
        return Ok(None);
    }
    resolve(found, "refs/stash", context)
}

/// Applies the changes stashed as `stash` again, staged ones as staged where that is possible. When
/// they conflict they also stay in the list, as Git keeps those it stashed itself, so whether this
/// succeeds does not change what became of the merge.
fn restore(found: &Found, stash: Option<&str>, context: &Context<'_>) {
    let Some(stash) = stash else {
        return;
    };
    // Another process may have stashed something meanwhile.
    let newest = resolve(found, "refs/stash", context).ok().flatten();
    let entry = if newest.as_deref() == Some(stash) {
        ["pop", "stash@{0}"]
    } else {
        ["apply", stash]
    };
    for options in [["--index", "--quiet"].as_slice(), &["--quiet"]] {
        let mut arguments = vec!["stash", entry[0]];
        arguments.extend(options);
        arguments.push(entry[1]);
        if run(found, &arguments, GraphStep::StashBranch, context).is_ok() {
            return;
        }
    }
}
