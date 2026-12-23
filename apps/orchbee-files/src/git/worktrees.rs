//! `git.worktrees`: the working trees that share the repository, and for a Client that asks, how
//! many uncommitted changes each holds. A view shows them beside the history, so one that is slow
//! or refuses to be read is answered without its changes rather than keeping the others waiting.

use super::{
    command::{self, Access},
    discovery::Found,
    errors::{Classifier, GitError},
    native_paths,
    output::GitOutput,
    runner::{self, Limits},
    show::lock,
    status::{self, Counts},
};
use orchbee_files_protocol::ErrorCode;
use std::{
    sync::{Arc, Mutex, atomic::Ordering},
    thread,
    time::{Duration, Instant},
};

/// The most working trees an answer lists.
const WORKTREES: usize = 100;
/// Git 2.36 added `-z`, without which a path that holds a line end cannot be read.
const NUL_VERSION: (u32, u32, u32) = (2, 36, 0);
/// Statuses read at once, how long each may take, and how long after the first one starts another
/// one may.
const CONCURRENCY: usize = 4;
const STATUS_DEADLINE: Duration = Duration::from_secs(10);
const STATUSES_DEADLINE: Duration = Duration::from_secs(30);

/// One of a repository's working trees.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(super) struct Worktree {
    /// Its native path.
    pub(super) path: String,
    /// The commit checked out; none while its branch has no commit, or when it is bare.
    pub(super) commit: Option<String>,
    /// The full name of the branch checked out; none when HEAD is detached.
    pub(super) branch: Option<String>,
    /// The repository has no working tree of its own.
    pub(super) bare: bool,
    /// Git keeps it even when its folder is not there.
    pub(super) locked: bool,
    /// Its folder is gone.
    pub(super) prunable: bool,
    pub(super) changes: Option<Counts>,
}

/// The working trees, the main one first, each with its changes when `changes` asks for them.
pub(super) fn worktrees(
    found: &Found,
    version: (u32, u32, u32),
    changes: bool,
    limits: &Limits,
    output: &Mutex<GitOutput>,
) -> Result<Vec<Worktree>, GitError> {
    let mut command = found.command(Access::Read, None);
    command.args(["worktree", "list", "--porcelain"]);
    let end = if version >= NUL_VERSION {
        command.arg("-z");
        '\0'
    } else {
        '\n'
    };
    let ran = runner::run(command, Vec::new(), limits, output)?.checked(Classifier::General)?;
    let mut worktrees = parse(&String::from_utf8_lossy(&ran.stdout), end);
    if let Some(main) = worktrees.first_mut()
        && found.git_dir == found.common_dir
    {
        // Git would name the Git directory of a submodule, which lies elsewhere.
        main.path.clone_from(&found.toplevel);
    }
    if changes {
        count(&mut worktrees, limits, output);
        if limits.cancel.load(Ordering::Acquire) {
            return Err(GitError::new(ErrorCode::Cancelled));
        }
    }
    Ok(worktrees)
}

/// Records of one attribute a line, which starts with its name; each begins with the path.
fn parse(listed: &str, end: char) -> Vec<Worktree> {
    let mut worktrees = Vec::<Worktree>::new();
    for line in listed.split(end) {
        let (attribute, value) = line.split_once(' ').unwrap_or((line, ""));
        if attribute == "worktree" {
            if worktrees.len() == WORKTREES {
                break;
            }
            worktrees.push(Worktree {
                path: native_paths::from_git(value),
                ..Worktree::default()
            });
            continue;
        }
        let Some(worktree) = worktrees.last_mut() else {
            continue;
        };
        match attribute {
            // A branch without a commit reads as a name of zeros.
            "HEAD" if command::is_object_name(value) && value.contains(|digit| digit != '0') => {
                worktree.commit = Some(value.to_owned());
            }
            "branch" => worktree.branch = Some(value.to_owned()),
            "bare" => worktree.bare = true,
            "locked" => worktree.locked = true,
            "prunable" => worktree.prunable = true,
            _ => {}
        }
    }
    worktrees
}

/// Counts the changes of each working tree that is there.
fn count(worktrees: &mut [Worktree], limits: &Limits, output: &Mutex<GitOutput>) {
    let limits = Limits::new("status", STATUS_DEADLINE, Arc::clone(&limits.cancel));
    let started = Instant::now();
    let threads = CONCURRENCY.min(worktrees.len());
    let left = Mutex::new(
        worktrees
            .iter_mut()
            .filter(|worktree| !worktree.bare && !worktree.prunable),
    );
    thread::scope(|scope| {
        for _ in 0..threads {
            scope.spawn(|| {
                while started.elapsed() < STATUSES_DEADLINE {
                    let next = lock(&left).next();
                    let Some(worktree) = next else {
                        break;
                    };
                    worktree.changes = status::uncommitted(&worktree.path, &limits, output).ok();
                }
            });
        }
    });
}
