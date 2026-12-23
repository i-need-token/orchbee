//! What the Git engine needs from the rest of the process. The file engine owns this process's file
//! watches and the machine's trash and implements [`Watches`] and [`Trash`] for it. The scopes
//! every operation's view reads take the members the engine establishes through [`Members`], and a
//! mutation's call carries the view it started under as its [`Scope`]. `git.show` answers through
//! the read transfer [`ShowRead`] the file engine opened for it.

use orchbee_files_protocol::{ErrorCode, FilesError, WorkspaceId};
use std::{
    path::Path,
    sync::{Arc, atomic::AtomicBool},
};

/// Where a reported change happened, which decides whether a repository past the status limit
/// refreshes: [`Change::Content`] alone does not. One report of several changes is of the greatest
/// kind among them.
#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) enum Change {
    /// Something under the working tree or in the first level of the Git directory that is
    /// neither of the others, and a rescan after events were dropped.
    Content,
    /// Something branches, tags, remotes or HEAD are written in, which the history shows.
    References,
    /// The repository's toplevel itself or its Git directory itself was created, deleted or
    /// renamed.
    Repository,
}

/// Where one watched repository's changes go. Clones report to the same place, from any thread;
/// once the repository is no longer watched, its reports are ignored.
#[derive(Clone)]
pub(crate) struct Report(Arc<dyn Fn(Change) + Send + Sync>);

impl Report {
    pub(crate) fn new(report: impl Fn(Change) + Send + Sync + 'static) -> Self {
        Self(Arc::new(report))
    }

    /// Reports a change. The engine waits out a 1,000 ms debounce of its own, so one report per
    /// delivery window is enough.
    pub(crate) fn changed(&self, change: Change) {
        (self.0)(change);
    }
}

/// Where it is reported that a Workspace's root may hold other repositories than discovery found.
/// Clones report to the same place, from any thread.
#[derive(Clone)]
pub(crate) struct RootReport(Arc<dyn Fn(WorkspaceId) + Send + Sync>);

impl RootReport {
    pub(crate) fn new(report: impl Fn(WorkspaceId) + Send + Sync + 'static) -> Self {
        Self(Arc::new(report))
    }

    /// Reports that a repository may have appeared in `workspace`'s root or left it. The engine
    /// waits out a 500 ms debounce of its own, so one report per delivery window is enough.
    pub(crate) fn repositories_changed(&self, workspace: WorkspaceId) {
        (self.0)(workspace);
    }
}

/// The watches of displayed repositories, and what the watches of roots tell of others.
///
/// The engine calls every method on its own thread, so none may block for long: a walk or a
/// retry runs elsewhere. Each `watch` pairs with one later `unwatch` of the same Workspace and
/// repository; one repository may be watched for several Workspaces at once, each pairing on its
/// own, so watches are counted per path. When the display set changes, every new `watch` comes
/// before the `unwatch` calls it replaces, so a path both share keeps its watch.
pub(crate) trait Watches: Send {
    /// Starts reporting the changes of `repository`, the canonical toplevel in native spelling, for
    /// `workspace`:
    ///
    /// - The working tree, watched as a Workspace root is watched: recursively, with the same
    ///   exclusions, fallbacks and limits, sharing a watch that already covers it. A filesystem
    ///   root, a drive root or the home directory gets no recursive watch. Events inside a `.git`
    ///   directory or file at any depth are not working-tree changes.
    /// - The first level of `git_dir`, which may lie outside the working tree, watched without
    ///   recursion. Events of `index.lock` and of `.watchman-cookie-*` names are dropped: Git's
    ///   own writes produce them and the change that follows reports the write.
    /// - What references are written in below `common_dir`, the Git directory a linked working tree
    ///   shares with its repository's others, and `git_dir` in any other. Events of `*.lock` names
    ///   are dropped there. What else changes in it is another working tree's.
    fn watch(
        &mut self,
        workspace: WorkspaceId,
        repository: &str,
        git_dir: &Path,
        common_dir: &Path,
        report: Report,
    );

    /// Stops the watch that `watch` started for the same Workspace and repository.
    fn unwatch(&mut self, workspace: WorkspaceId, repository: &str);

    /// Reports from now on, for each Workspace whose root is watched, that a `.git` which is no
    /// watched repository's appeared or went away where discovery looks, at the root or in a
    /// folder directly in it, or that such a change may have gone unreported. The engine calls it
    /// once, before any other method.
    fn follow_roots(&mut self, report: RootReport);
}

/// No watches, for tests of the engine alone.
#[cfg(test)]
pub(crate) struct NoWatches;

#[cfg(test)]
impl Watches for NoWatches {
    fn watch(&mut self, _: WorkspaceId, _: &str, _: &Path, _: &Path, _: Report) {}
    fn unwatch(&mut self, _: WorkspaceId, _: &str) {}
    fn follow_roots(&mut self, _: RootReport) {}
}

/// Why the machine's trash did not take a path.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum TrashError {
    /// The machine has no trash for the path's volume, which `trash-unavailable` reports.
    Unavailable,
    /// The trash refused or failed the move, which `trash-failed` reports.
    Failed,
}

/// The trash of the machine this process runs on.
///
/// `git.clean` moves untracked paths of one repository, up to five at once from threads of its
/// own; each path is absolute and native, lies in the repository's working tree, and may be a file,
/// a link, which moves itself and never its target, or a folder, such as an untracked nested
/// repository. `fs.delete` moves the paths a Client deletes in a Workspace's scope, one after
/// another, of the same kinds. The trash never falls back to permanent deletion: only the Client
/// asks for that, after this answers an error.
pub(crate) trait Trash: Send + Sync {
    fn trash(&self, path: &Path) -> Result<(), TrashError>;
}

/// No trash, for tests of the engine alone: every path asks for permanent removal.
#[cfg(test)]
pub(crate) struct NoTrash;

#[cfg(test)]
impl Trash for NoTrash {
    fn trash(&self, _: &Path) -> Result<(), TrashError> {
        Err(TrashError::Unavailable)
    }
}

/// The scope the call of a mutation started under. Each working-tree entry the mutation changes
/// passes it when the mutation's job starts, so a link or junction on the way cannot carry the
/// change outside the scope.
pub(crate) trait Scope: Send + Sync {
    /// Admits a change of the entry at `path`, an absolute native path, itself: creating,
    /// replacing, deleting or trashing it, never what a link there names. It reads the
    /// filesystem, so the job calls it on its own thread.
    ///
    /// # Errors
    ///
    /// The code the scope refuses with, such as `outside-scope` or `link-target-outside`.
    fn entry(&self, path: &str) -> Result<(), ErrorCode>;
}

/// Where the engine states the scope members it establishes in a Workspace: the working trees of
/// its displayed consented repositories and the files its open editor prompts name, each inside
/// its repository's Git directories. A path inside one is read as a path inside the root is.
///
/// The engine calls it on its own thread before the Client learns of the consent or the prompt,
/// so it may not block for long.
pub(crate) trait Members: Send {
    /// Replaces `workspace`'s members, each an absolute native path; none once they all ended.
    fn state(&mut self, workspace: WorkspaceId, members: &[String]);
}

/// A version's content as `git.show` produced it, which the engine may keep for later shows.
pub(crate) type Content = Arc<dyn AsRef<[u8]> + Send + Sync>;

/// The read transfer `git.show` answers through. The file engine opens it on the call's lane
/// before the request reaches the Git engine, so the chunk requests a Client sends behind the
/// request wait for the content, which is then served and decoded as a file's would be.
pub(crate) trait ShowRead: Send {
    /// The largest content the Client accepts, in bytes.
    fn limit(&self) -> u64;
    /// The call's cancellation, which stops the commands that produce the content.
    fn cancellation(&self) -> Arc<AtomicBool>;
    /// Serves `content` and answers the call with what reading it found.
    fn supply(self: Box<Self>, content: Content);
    /// Answers the call with `error` and ends the transfer.
    fn fail(self: Box<Self>, error: FilesError);
}
