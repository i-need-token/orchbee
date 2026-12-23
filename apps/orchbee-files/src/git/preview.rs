//! `git.preview-merge`: what a merge would conflict in, computed by `git merge-tree` without the
//! working tree or the index. The trees and files it makes go to a folder of their own, from which
//! Git reads the repository's objects as those of an alternate, and which goes away with the
//! answer: a preview leaves nothing behind, however often a view asks for one.

mod folder;

use super::{
    command::{self, Access},
    discovery::Found,
    errors::{Classifier, GitError},
    history::walkable,
    native_paths,
    output::GitOutput,
    runner::{self, Limits},
};
use folder::Folder;
use orchbee_files_protocol::ErrorCode;
use std::sync::Mutex;

/// Git 2.38 merges trees without a working tree, and since 2.40 from a base it is given.
const MERGE_TREE_VERSION: (u32, u32, u32) = (2, 38, 0);
pub(super) const MERGE_BASE_VERSION: (u32, u32, u32) = (2, 40, 0);

/// A merge to try.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct PreviewQuery {
    /// The revision the changes would come into.
    pub(super) ours: String,
    pub(super) theirs: String,
    /// The base of a three-way merge; none takes the merge base.
    pub(super) base: Option<String>,
}

/// The native paths a merge would conflict in, none for one that applies by itself; `None` when
/// this machine's Git is too old to tell. A path that is not UTF-8 reads with replacements.
pub(super) fn preview(
    found: &Found,
    version: (u32, u32, u32),
    query: &PreviewQuery,
    limits: &Limits,
    output: &Mutex<GitOutput>,
) -> Result<Option<Vec<String>>, GitError> {
    let revisions = [Some(&query.ours), Some(&query.theirs), query.base.as_ref()];
    if !revisions.into_iter().flatten().all(|name| walkable(name)) {
        return Err(GitError::new(ErrorCode::InvalidRequest));
    }
    let needed = if query.base.is_some() {
        MERGE_BASE_VERSION
    } else {
        MERGE_TREE_VERSION
    };
    if version < needed {
        return Ok(None);
    }
    let folder = Folder::create().map_err(|_| GitError::new(ErrorCode::Failed))?;
    let objects = found.common_dir.join("objects");
    let objects = objects.to_str().ok_or(GitError::new(ErrorCode::Failed))?;
    let mut command = found.command(Access::Read, None);
    command
        .env("GIT_OBJECT_DIRECTORY", folder.path())
        .env("GIT_ALTERNATE_OBJECT_DIRECTORIES", quoted(objects))
        .args(["merge-tree", "--write-tree", "--name-only", "-z"])
        .arg("--no-messages");
    if let Some(base) = &query.base {
        command.arg(format!("--merge-base={base}"));
    }
    command.args([&query.ours, &query.theirs]);
    let ran = runner::run(command, Vec::new(), limits, output)?;
    if ran.exited_with(0) {
        return Ok(Some(Vec::new()));
    }
    // It ends the same way for a conflict and for a revision it cannot merge, which has no tree.
    let listed = String::from_utf8_lossy(&ran.stdout);
    let mut listed = listed.split('\0');
    if !ran.exited_with(1) || !listed.next().is_some_and(command::is_object_name) {
        return Err(GitError::failed(
            Classifier::General,
            &ran.stdout,
            &ran.stderr,
        ));
    }
    Ok(Some(
        listed
            .filter(|path| !path.is_empty())
            .map(|path| native_paths::join(&found.toplevel, path))
            .collect(),
    ))
}

/// A native path as an entry of Git's lists of paths, whose separator it may hold.
fn quoted(path: &str) -> String {
    let path = native_paths::git_relative(path);
    format!("\"{}\"", path.replace('\\', "\\\\").replace('"', "\\\""))
}
