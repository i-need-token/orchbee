//! The writes that start from a commit, a branch, a tag or a stash of the graph, where they go beyond
//! what VS Code's Git extension runs: moving the current branch, applying and taking back commits,
//! merging and rebasing with choices, rewriting commits, going on with what stopped, and moving,
//! fetching, pushing and tracking branches that are not checked out.
//!
//! None of them opens an editor, so each message is Git's own or the request's. A write that names
//! the commit a branch, HEAD or a stash must still be answers `stale-revision` when another process
//! moved it, and changes nothing. A conflict leaves the state Git leaves, which `git.sequence`
//! continues, and any other refusal leaves none.

mod applying;
mod merging;
mod rewriting;

pub(super) use applying::{Applied, Apply};
pub(super) use merging::MergeWith;
pub(super) use rewriting::Rewrite;

use super::{
    branching::{self, name, resolve, stash_entry},
    command::{self, Access},
    discovery::Found,
    errors::{Classifier, GitError, GitErrorCode, GraphStep, PushMode},
    mutations::{Context, identity_failure, retried, retried_while},
    remote,
    runner::{self, Ran},
    status,
};
use orchbee_files_protocol::{
    ErrorCode, PushForce, RepositoryOperation, ResetMode, SequenceAction, SequenceOperation,
};
use std::{process::Command, time::Duration};

/// Commits that would take an identity Git guesses are refused, as `git.commit` refuses them.
const IDENTITY: [&str; 2] = ["-c", "user.useConfigOnly=true"];

/// A write of the graph.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum GraphWrite {
    /// `git.reset` of the current branch to `commit`, while HEAD names `head`.
    Reset {
        commit: String,
        mode: ResetMode,
        head: String,
    },
    /// `git.pick` or `git.revert`.
    Apply(Apply),
    MergeWith(MergeWith),
    /// `git.rebase-onto`; with `upstream`, of the commits after it alone.
    RebaseOnto {
        onto: String,
        upstream: Option<String>,
        autostash: bool,
    },
    Rewrite(Rewrite),
    Sequence {
        operation: SequenceOperation,
        action: SequenceAction,
    },
    /// `git.branch-move` of a branch to `commit`, while it names `from`.
    BranchMove {
        name: String,
        commit: String,
        from: String,
    },
    BranchRename {
        from: String,
        to: String,
    },
    BranchFetch {
        remote: String,
        branch: String,
        into: String,
    },
    PushRefs {
        remote: String,
        references: Vec<PushedRef>,
        force: PushForce,
        set_upstream: bool,
    },
    /// `git.branch-track`; without `upstream`, the branch tracks nothing from now on.
    BranchTrack {
        name: String,
        upstream: Option<String>,
    },
    /// `git.stash-branch` of `stash@{index}`, which must still be `commit`.
    StashBranch {
        index: u64,
        commit: String,
        name: String,
    },
    StashStore {
        commit: String,
        message: String,
    },
}

/// One reference on a remote that a push changes.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct PushedRef {
    /// A reference's full name or a commit; none deletes the target.
    pub(super) source: Option<String>,
    /// The full name on the remote.
    pub(super) target: String,
    /// The object the target must still name for a lease; none when it must not exist.
    pub(super) expected: Option<String>,
}

impl GraphWrite {
    /// Whether it talks to a remote, so its commands may ask for credentials.
    pub(super) const fn prompts(&self) -> bool {
        matches!(self, Self::BranchFetch { .. } | Self::PushRefs { .. })
    }

    /// The kind of command for the diagnostic log, the deadline, and the idle limit of a command
    /// that talks to a remote.
    pub(super) const fn limits(&self) -> (&'static str, Duration, Option<Duration>) {
        match self {
            Self::Reset { .. } => ("reset", branching::WORKING_TREE_DEADLINE, None),
            Self::Apply(_) => ("cherry-pick", branching::MERGE_DEADLINE, None),
            Self::MergeWith(_) => ("merge", branching::MERGE_DEADLINE, None),
            Self::RebaseOnto { .. } | Self::Rewrite(_) => {
                ("rebase", branching::MERGE_DEADLINE, None)
            }
            Self::Sequence { .. } => ("sequence", branching::MERGE_DEADLINE, None),
            Self::BranchMove { .. } | Self::BranchRename { .. } | Self::BranchTrack { .. } => {
                ("branch", branching::REFERENCE_DEADLINE, None)
            }
            Self::BranchFetch { .. } => ("fetch", remote::DEADLINE, Some(remote::IDLE)),
            Self::PushRefs { .. } => ("push", remote::DEADLINE, Some(remote::IDLE)),
            Self::StashBranch { .. } => ("stash", branching::WORKING_TREE_DEADLINE, None),
            Self::StashStore { .. } => ("stash", branching::REFERENCE_DEADLINE, None),
        }
    }
}

/// Runs `write` in the repository.
pub(super) fn execute(
    found: &Found,
    write: &GraphWrite,
    context: &Context<'_>,
) -> Result<(), GitError> {
    match write {
        GraphWrite::Reset { commit, mode, head } => {
            still(found, "HEAD", head, context)?;
            let mode = match mode {
                ResetMode::Soft => "--soft",
                ResetMode::Mixed => "--mixed",
                ResetMode::Keep => "--keep",
                ResetMode::Hard => "--hard",
            };
            let arguments = ["reset", "--quiet", mode, object(commit)?, "--"];
            run(found, &arguments, GraphStep::Reset, context).map(drop)
        }
        GraphWrite::Apply(apply) => applying::apply(found, apply, context),
        GraphWrite::MergeWith(merge) => merging::merge(found, merge, context),
        GraphWrite::RebaseOnto {
            onto,
            upstream,
            autostash,
        } => {
            idle(found)?;
            let autostash = format!("rebase.autoStash={autostash}");
            let mut arguments = vec!["-c", &autostash, "rebase"];
            match upstream {
                Some(upstream) => arguments.extend(["--onto", name(onto)?, name(upstream)?]),
                None => arguments.push(name(onto)?),
            }
            begin(found, &arguments, GraphStep::Rebase, context).map(drop)
        }
        GraphWrite::Rewrite(rewrite) => rewriting::rewrite(found, rewrite, context),
        GraphWrite::Sequence { operation, action } => {
            applying::sequence(found, *operation, *action, context)
        }
        GraphWrite::BranchMove {
            name: branch,
            commit,
            from,
        } => {
            let branch = name(branch)?;
            still(found, &format!("refs/heads/{branch}"), from, context)?;
            let arguments = ["branch", "--force", branch, object(commit)?];
            run(found, &arguments, GraphStep::BranchMove, context).map(drop)
        }
        GraphWrite::BranchRename { from, to } => {
            let arguments = ["branch", "-m", name(from)?, name(to)?];
            write_with(found, &arguments, Classifier::Branch, context)
        }
        GraphWrite::BranchFetch {
            remote: from,
            branch,
            into,
        } => {
            let refspec = format!("refs/heads/{}:refs/heads/{}", part(branch)?, part(into)?);
            let arguments = ["fetch", "--progress", name(from)?, &refspec];
            let classifier = Classifier::Graph(GraphStep::BranchFetch);
            retried_while(context, &remote::REMOTE_RETRIES, &mut || {
                once(found, &arguments, &[], context)?.checked(classifier)
            })
            .map(drop)
        }
        GraphWrite::PushRefs {
            remote,
            references,
            force,
            set_upstream,
        } => push(found, remote, references, *force, *set_upstream, context),
        GraphWrite::BranchTrack {
            name: branch,
            upstream,
        } => track(found, branch, upstream.as_deref(), context),
        GraphWrite::StashBranch {
            index,
            commit,
            name: branch,
        } => {
            let entry = stash_entry(found, *index, commit, context)?;
            let arguments = ["stash", "branch", name(branch)?, &entry];
            run(found, &arguments, GraphStep::StashBranch, context).map(drop)
        }
        GraphWrite::StashStore { commit, message } => {
            let mut arguments = vec!["stash", "store"];
            if !message.is_empty() {
                arguments.extend(["--message", message]);
            }
            arguments.push(object(commit)?);
            write_with(found, &arguments, Classifier::General, context)
        }
    }
}

/// Pushes every one of `references` at once. A lease names what each target must still be, since
/// the plain option trusts the remote branches here, which any fetch in between moves.
fn push(
    found: &Found,
    remote: &str,
    references: &[PushedRef],
    force: PushForce,
    set_upstream: bool,
    context: &Context<'_>,
) -> Result<(), GitError> {
    let mut arguments = vec!["push".to_owned(), "--progress".to_owned()];
    let mode = match force {
        PushForce::None => PushMode::None,
        PushForce::Lease => PushMode::Lease,
        PushForce::Force => {
            arguments.push("--force".to_owned());
            PushMode::Force
        }
    };
    if force == PushForce::Lease {
        for pushed in references {
            let expected = pushed.expected.as_deref().map_or(Ok(""), object)?;
            let target = part(&pushed.target)?;
            arguments.push(format!("--force-with-lease={target}:{expected}"));
        }
    }
    if set_upstream {
        arguments.push("--set-upstream".to_owned());
    }
    arguments.push(name(remote)?.to_owned());
    for pushed in references {
        let source = pushed.source.as_deref().map_or(Ok(""), part)?;
        arguments.push(format!("{source}:{}", part(&pushed.target)?));
    }
    let arguments = arguments.iter().map(String::as_str).collect::<Vec<_>>();
    write_with(found, &arguments, Classifier::Push(mode), context)
}

/// Makes `branch` track `upstream`, or nothing. One that tracks nothing already is as asked.
fn track(
    found: &Found,
    branch: &str,
    upstream: Option<&str>,
    context: &Context<'_>,
) -> Result<(), GitError> {
    let branch = name(branch)?;
    let Some(upstream) = upstream else {
        return retried(context, || {
            let ran = once(found, &["branch", "--unset-upstream", branch], &[], context)?;
            if branching::mentions(&ran, "has no upstream information") {
                return Ok(());
            }
            ran.checked(Classifier::General).map(drop)
        });
    };
    let upstream = format!("--set-upstream-to={}", name(upstream)?);
    let arguments = ["branch", &upstream, branch];
    write_with(found, &arguments, Classifier::General, context)
}

/// `operation-in-progress` while a merge, a rebase, a cherry-pick or a revert is. Git would refuse
/// most of what starts another one too, but not all of it, and what then clears up after a failure
/// could take that for its own.
fn idle(found: &Found) -> Result<(), GitError> {
    if status::operation(&found.git_dir) == RepositoryOperation::None {
        Ok(())
    } else {
        Err(GitError::git(GitErrorCode::OperationInProgress))
    }
}

/// `stale-revision` unless `revision` still names `commit`.
fn still(
    found: &Found,
    revision: &str,
    commit: &str,
    context: &Context<'_>,
) -> Result<(), GitError> {
    if resolve(found, revision, context)?.as_deref() == Some(object(commit)?) {
        Ok(())
    } else {
        Err(GitError::new(ErrorCode::StaleRevision))
    }
}

/// A full object name.
fn object(name: &str) -> Result<&str, GitError> {
    if command::is_object_name(name) {
        Ok(name)
    } else {
        Err(GitError::new(ErrorCode::InvalidRequest))
    }
}

/// A name that is one side of a refspec, which nothing in it may end or turn into a pattern.
fn part(value: &str) -> Result<&str, GitError> {
    if value.contains([':', '*', '+', '^']) {
        Err(GitError::new(ErrorCode::InvalidRequest))
    } else {
        name(value)
    }
}

/// A write that opens no editor.
fn git(found: &Found, arguments: &[&str], context: &Context<'_>) -> Command {
    let mut command = found.command(Access::Write, context.relay);
    // Git takes this one for an editor that leaves every message as it is, and starts none.
    command.env("GIT_EDITOR", ":");
    command.args(IDENTITY).args(arguments);
    command
}

/// Runs a write once.
fn once(
    found: &Found,
    arguments: &[&str],
    input: &[u8],
    context: &Context<'_>,
) -> Result<Ran, GitError> {
    let command = git(found, arguments, context);
    runner::run(command, input.to_vec(), context.limits, context.output)
}

/// Runs a write, retried while another process holds a lock.
fn write_with(
    found: &Found,
    arguments: &[&str],
    classifier: Classifier,
    context: &Context<'_>,
) -> Result<(), GitError> {
    retried(context, || {
        once(found, arguments, &[], context)?.checked(classifier)
    })
    .map(drop)
}

/// Runs a step of the graph's writes, retried while another process holds a lock.
fn run(
    found: &Found,
    arguments: &[&str],
    step: GraphStep,
    context: &Context<'_>,
) -> Result<Ran, GitError> {
    run_with(found, arguments, &[], step, context)
}

/// [`run`] with `input` as the command's standard input.
fn run_with(
    found: &Found,
    arguments: &[&str],
    input: &[u8],
    step: GraphStep,
    context: &Context<'_>,
) -> Result<Ran, GitError> {
    retried(context, || {
        once(found, arguments, input, context)?.checked(Classifier::Graph(step))
    })
    .map_err(|error| named_identity(found, error, context))
}

/// Starts a step that applies commits one after another, so that it may stop on the way. A lock that
/// stops it there is its failure: started again, it would only find itself in progress.
fn begin(
    found: &Found,
    arguments: &[&str],
    step: GraphStep,
    context: &Context<'_>,
) -> Result<Ran, GitError> {
    begin_with(found, context, || {
        once(found, arguments, &[], context)?.checked(Classifier::Graph(step))
    })
}

/// [`begin`] of the command that `start` runs.
fn begin_with(
    found: &Found,
    context: &Context<'_>,
    mut start: impl FnMut() -> Result<Ran, GitError>,
) -> Result<Ran, GitError> {
    retried(context, || match start() {
        Err(error)
            if error.git_error_code == Some(GitErrorCode::RepositoryIsLocked)
                && status::operation(&found.git_dir) != RepositoryOperation::None =>
        {
            Ok(Err(error))
        }
        ran => ran.map(Ok),
    })?
    .map_err(|error| named_identity(found, error, context))
}

/// `error`, with which part of the identity is missing when it is one that names none.
fn named_identity(found: &Found, error: GitError, context: &Context<'_>) -> GitError {
    if error.git_error_code == Some(GitErrorCode::NoUserNameConfigured) {
        identity_failure(found, error, context)
    } else {
        error
    }
}
