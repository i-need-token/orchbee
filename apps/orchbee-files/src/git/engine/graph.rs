//! The engine's side of the `files-graph` reads. Each runs on a thread of its own once the engine
//! found the repository, as the other reads do, under the deadline of the history reads, which only a
//! search may pass.

use super::{
    super::{
        commits::{self, Details, Search, Summaries, Tag},
        errors::GitError,
        graph,
        history::{self, Change, CompareQuery, Paged},
        ports::ShowRead,
        preview::{self, PreviewQuery},
        reflog::{self, Entry},
        runner::Limits,
        show,
        worktrees::{self, Worktree},
    },
    Git, Reading, Reply,
};
use orchbee_files_protocol::WorkspaceId;
use std::sync::{Arc, atomic::AtomicBool};

impl Git {
    /// `git.graph`, served through `read` from the answers the engine remembers or from Git.
    pub(in crate::git) fn graph(
        &self,
        workspace: WorkspaceId,
        repository: String,
        query: graph::Query,
        read: Box<dyn ShowRead>,
    ) {
        let memory = Arc::clone(&self.graphs);
        self.read(workspace, repository, move |reading| match reading {
            Ok(reading) => {
                let (found, version) = (&reading.found, reading.version);
                graph::serve(found, version, &query, &memory, read, &reading.output);
            }
            Err(error) => show::fail(read, error),
        });
    }

    /// `git.commits`.
    pub(in crate::git) fn commits(
        &self,
        workspace: WorkspaceId,
        repository: String,
        names: Vec<String>,
        statistics: bool,
        cancel: Arc<AtomicBool>,
        reply: Reply<Summaries>,
    ) {
        self.read_limited(
            workspace,
            repository,
            "log",
            cancel,
            reply,
            move |git, limits| {
                let (found, version) = (&git.found, git.version);
                commits::summaries(found, version, &names, statistics, limits, &git.output)
            },
        );
    }

    /// `git.commit-details`.
    pub(in crate::git) fn commit_details(
        &self,
        workspace: WorkspaceId,
        repository: String,
        commit: String,
        cancel: Arc<AtomicBool>,
        reply: Reply<Details>,
    ) {
        self.read_limited(
            workspace,
            repository,
            "log",
            cancel,
            reply,
            move |git, limits| {
                commits::details(&git.found, git.version, &commit, limits, &git.output)
            },
        );
    }

    /// `git.tag-details`.
    pub(in crate::git) fn tag_details(
        &self,
        workspace: WorkspaceId,
        repository: String,
        name: String,
        cancel: Arc<AtomicBool>,
        reply: Reply<Tag>,
    ) {
        self.read_limited(
            workspace,
            repository,
            "refs",
            cancel,
            reply,
            move |git, limits| commits::tag(&git.found, &name, limits, &git.output),
        );
    }

    /// `git.compare`: the changes from `start` on.
    pub(in crate::git) fn compare(
        &self,
        workspace: WorkspaceId,
        repository: String,
        query: CompareQuery,
        start: u64,
        cancel: Arc<AtomicBool>,
        reply: Reply<Paged<Vec<Change>>>,
    ) {
        self.read_limited(
            workspace,
            repository,
            "diff",
            cancel,
            reply,
            move |git, limits| {
                let mut changes = history::compare(&git.found, &query, limits, &git.output)?;
                history::skip(&mut changes, start);
                Ok(Paged {
                    start,
                    value: changes,
                })
            },
        );
    }

    /// `git.find-commits`: one page of names from `search.skip` on, and whether others may follow.
    pub(in crate::git) fn find_commits(
        &self,
        workspace: WorkspaceId,
        repository: String,
        search: Search,
        cancel: Arc<AtomicBool>,
        reply: Reply<Paged<(Vec<String>, bool)>>,
    ) {
        self.read(workspace, repository, move |reading| {
            let limits = Limits::new("log", commits::SEARCH_DEADLINE, cancel);
            let find = |git: Reading| commits::find(&git.found, &search, &limits, &git.output);
            reply(reading.and_then(find));
        });
    }

    /// `git.preview-merge`: the paths that would conflict, or `None` when Git cannot tell.
    pub(in crate::git) fn preview_merge(
        &self,
        workspace: WorkspaceId,
        repository: String,
        query: PreviewQuery,
        cancel: Arc<AtomicBool>,
        reply: Reply<Option<Vec<String>>>,
    ) {
        self.read_limited(
            workspace,
            repository,
            "merge-tree",
            cancel,
            reply,
            move |git, limits| {
                preview::preview(&git.found, git.version, &query, limits, &git.output)
            },
        );
    }

    /// `git.reflog`: the newest `limit` entries of the log of `reference`.
    pub(in crate::git) fn reflog(
        &self,
        workspace: WorkspaceId,
        repository: String,
        reference: String,
        limit: usize,
        cancel: Arc<AtomicBool>,
        reply: Reply<Vec<Entry>>,
    ) {
        self.read_limited(
            workspace,
            repository,
            "log",
            cancel,
            reply,
            move |git, limits| reflog::entries(&git.found, &reference, limit, limits, &git.output),
        );
    }

    /// `git.worktrees`, with the uncommitted changes of each when `changes` asks for them.
    pub(in crate::git) fn worktrees(
        &self,
        workspace: WorkspaceId,
        repository: String,
        changes: bool,
        cancel: Arc<AtomicBool>,
        reply: Reply<Vec<Worktree>>,
    ) {
        self.read_limited(
            workspace,
            repository,
            "worktree",
            cancel,
            reply,
            move |git, limits| {
                worktrees::worktrees(&git.found, git.version, changes, limits, &git.output)
            },
        );
    }

    /// Answers `reply` with what `read` finds in the repository; `kind` names its command in the
    /// diagnostic log.
    fn read_limited<T: 'static>(
        &self,
        workspace: WorkspaceId,
        repository: String,
        kind: &'static str,
        cancel: Arc<AtomicBool>,
        reply: Reply<T>,
        read: impl FnOnce(&Reading, &Limits) -> Result<T, GitError> + Send + 'static,
    ) {
        self.read(workspace, repository, move |reading| {
            let limits = Limits::new(kind, history::DEADLINE, cancel);
            reply(reading.and_then(|reading| read(&reading, &limits)));
        });
    }
}
