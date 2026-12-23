//! The `files-graph` side of the Git dispatch: the reads a view of a whole graph makes, of which the
//! graph itself is answered through a read transfer as a show is; and the writes it starts, each a
//! [`Mutation::Graph`] under its request identity as the other writes are.

use super::{
    super::{
        commits::Search,
        engine::Mutation,
        graph,
        graph_writes::{Applied, Apply, GraphWrite, MergeWith, PushedRef, Rewrite},
        history::CompareQuery,
        ports::ShowRead,
        preview::PreviewQuery,
        records,
    },
    Service,
    history::name,
    native, replying,
};
use crate::{calls::Call, scope::View};
use orchbee_files_protocol::{
    CommitName, FilePath, GitBranchFetch, GitBranchMove, GitBranchRenameFrom, GitBranchTrack,
    GitCommitDetails, GitCommits, GitCompare, GitFindCommits, GitGraph, GitMergeWith, GitPick,
    GitPreviewMerge, GitPushRefs, GitRebaseOnto, GitReflog, GitReset, GitRevert, GitRevisions,
    GitRewrite, GitSequence, GitStashBranch, GitStashStore, GitTagDetails, GitWorktrees,
    PushSource, RequestId, WorkspaceId,
};

/// The Workspace, the identity and the repository of a write.
type Target<'a> = (WorkspaceId, RequestId, &'a FilePath);

impl Service {
    /// `git.graph`, answered through the read transfer `open` opens for the call.
    pub(crate) fn graph<R: ShowRead + 'static>(
        &self,
        call: Call,
        request: &GitGraph,
        open: impl FnOnce(Call) -> Option<R>,
    ) {
        let Some((git, call)) = self.engine(call) else {
            return;
        };
        let Some(read) = open(call) else {
            return;
        };
        let query = graph::Query {
            commits: size(request.commits.get()),
            revisions: revisions(request.revisions.as_ref()),
            state: request
                .state
                .as_ref()
                .map(|state| state.as_str().to_owned()),
        };
        let repository = native(&request.repository);
        git.graph(request.workspace_id, repository, query, Box::new(read));
    }

    /// `git.commits`.
    pub(crate) fn commits(&self, call: Call, request: &GitCommits) {
        let Some((git, call)) = self.engine(call) else {
            return;
        };
        let cancel = call.cancellation();
        git.commits(
            request.workspace_id,
            native(&request.repository),
            objects(request.commits.as_slice()),
            request.statistics,
            cancel,
            replying(call, records::graph::commits),
        );
    }

    /// `git.commit-details`.
    pub(crate) fn commit_details(&self, call: Call, request: &GitCommitDetails) {
        let Some((git, call)) = self.engine(call) else {
            return;
        };
        let cancel = call.cancellation();
        git.commit_details(
            request.workspace_id,
            native(&request.repository),
            object(&request.commit),
            cancel,
            replying(call, records::graph::commit_details),
        );
    }

    /// `git.tag-details`.
    pub(crate) fn tag_details(&self, call: Call, request: &GitTagDetails) {
        let Some((git, call)) = self.engine(call) else {
            return;
        };
        let cancel = call.cancellation();
        git.tag_details(
            request.workspace_id,
            native(&request.repository),
            request.name.as_str().to_owned(),
            cancel,
            replying(call, records::graph::tag_details),
        );
    }

    /// `git.compare`.
    pub(crate) fn compare(&self, call: Call, request: &GitCompare) {
        let Some((git, call)) = self.engine(call) else {
            return;
        };
        let query = CompareQuery {
            from: request.from.as_ref().map(object),
            to: request.to.as_ref().map(object),
        };
        let cancel = call.cancellation();
        git.compare(
            request.workspace_id,
            native(&request.repository),
            query,
            request.cursor.map_or(0, records::page_index),
            cancel,
            replying(call, records::changes),
        );
    }

    /// `git.find-commits`.
    pub(crate) fn find_commits(&self, call: Call, request: &GitFindCommits) {
        let Some((git, call)) = self.engine(call) else {
            return;
        };
        let criteria = &request.criteria;
        let search = Search {
            text: criteria.text.as_ref().map(|text| text.as_str().to_owned()),
            author: criteria
                .author
                .as_ref()
                .map(|text| text.as_str().to_owned()),
            path: criteria.path.as_ref().map(|text| text.as_str().to_owned()),
            since: criteria.since.map(|time| time.get()),
            until: criteria.until.map(|time| time.get()),
            regex: criteria.regex,
            case_sensitive: criteria.case_sensitive,
            quick: request.quick,
            revisions: revisions(request.revisions.as_ref()),
            limit: size(request.limit.get()),
            skip: request.cursor.map_or(0, records::page_index),
        };
        let cancel = call.cancellation();
        git.find_commits(
            request.workspace_id,
            native(&request.repository),
            search,
            cancel,
            replying(call, records::graph::find_commits),
        );
    }

    /// `git.preview-merge`.
    pub(crate) fn preview_merge(&self, call: Call, request: &GitPreviewMerge) {
        let Some((git, call)) = self.engine(call) else {
            return;
        };
        let query = PreviewQuery {
            ours: name(&request.ours),
            theirs: name(&request.theirs),
            base: request.base.as_ref().map(name),
        };
        let cancel = call.cancellation();
        git.preview_merge(
            request.workspace_id,
            native(&request.repository),
            query,
            cancel,
            replying(call, records::graph::preview_merge),
        );
    }

    /// `git.reflog`.
    pub(crate) fn reflog(&self, call: Call, request: &GitReflog) {
        let Some((git, call)) = self.engine(call) else {
            return;
        };
        let cancel = call.cancellation();
        git.reflog(
            request.workspace_id,
            native(&request.repository),
            request.reference.as_str().to_owned(),
            size(request.limit.get()),
            cancel,
            replying(call, records::graph::reflog),
        );
    }

    /// `git.worktrees`.
    pub(crate) fn worktrees(&self, call: Call, request: &GitWorktrees) {
        let Some((git, call)) = self.engine(call) else {
            return;
        };
        let cancel = call.cancellation();
        git.worktrees(
            request.workspace_id,
            native(&request.repository),
            request.changes,
            cancel,
            replying(call, records::graph::worktrees),
        );
    }

    /// `git.reset`.
    pub(crate) fn reset(&self, call: Call, view: View, request: &GitReset) {
        let write = GraphWrite::Reset {
            commit: object(&request.commit),
            mode: request.mode,
            head: object(&request.head),
        };
        let target = (
            request.workspace_id,
            request.request_id,
            &request.repository,
        );
        self.write(call, view, target, write);
    }

    /// `git.revert`.
    pub(crate) fn revert(&self, call: Call, view: View, request: &GitRevert) {
        let write = GraphWrite::Apply(Apply {
            what: Applied::Revert,
            commits: objects(request.commits.as_slice()),
            mainline: request.mainline.map(|parent| parent.get()),
            commit: request.commit,
        });
        let target = (
            request.workspace_id,
            request.request_id,
            &request.repository,
        );
        self.write(call, view, target, write);
    }

    /// `git.pick`.
    pub(crate) fn pick(&self, call: Call, view: View, request: &GitPick) {
        let write = GraphWrite::Apply(Apply {
            what: Applied::Pick {
                origin: request.record_origin,
            },
            commits: objects(request.commits.as_slice()),
            mainline: request.mainline.map(|parent| parent.get()),
            commit: request.commit,
        });
        let target = (
            request.workspace_id,
            request.request_id,
            &request.repository,
        );
        self.write(call, view, target, write);
    }

    /// `git.merge-with`.
    pub(crate) fn merge_with(&self, call: Call, view: View, request: &GitMergeWith) {
        let write = GraphWrite::MergeWith(MergeWith {
            revision: name(&request.revision),
            fast_forward: request.fast_forward,
            squash: request.squash,
            commit: request.commit,
            message: request
                .message
                .as_ref()
                .map(|message| message.as_str().to_owned()),
            autostash: request.autostash,
        });
        let target = (
            request.workspace_id,
            request.request_id,
            &request.repository,
        );
        self.write(call, view, target, write);
    }

    /// `git.rebase-onto`.
    pub(crate) fn rebase_onto(&self, call: Call, view: View, request: &GitRebaseOnto) {
        let write = GraphWrite::RebaseOnto {
            onto: name(&request.onto),
            upstream: request.upstream.as_ref().map(name),
            autostash: request.autostash,
        };
        let target = (
            request.workspace_id,
            request.request_id,
            &request.repository,
        );
        self.write(call, view, target, write);
    }

    /// `git.rewrite`.
    pub(crate) fn rewrite(&self, call: Call, view: View, request: &GitRewrite) {
        let write = GraphWrite::Rewrite(Rewrite {
            head: object(&request.head),
            base: request.base.as_ref().map(object),
            steps: request.steps.as_slice().to_vec(),
            autostash: request.autostash,
        });
        let target = (
            request.workspace_id,
            request.request_id,
            &request.repository,
        );
        self.write(call, view, target, write);
    }

    /// `git.sequence`.
    pub(crate) fn sequence(&self, call: Call, view: View, request: &GitSequence) {
        let write = GraphWrite::Sequence {
            operation: request.operation,
            action: request.action,
        };
        let target = (
            request.workspace_id,
            request.request_id,
            &request.repository,
        );
        self.write(call, view, target, write);
    }

    /// `git.branch-move`.
    pub(crate) fn branch_move(&self, call: Call, view: View, request: &GitBranchMove) {
        let write = GraphWrite::BranchMove {
            name: name(&request.name),
            commit: object(&request.commit),
            from: object(&request.from),
        };
        let target = (
            request.workspace_id,
            request.request_id,
            &request.repository,
        );
        self.write(call, view, target, write);
    }

    /// `git.branch-rename-from`.
    pub(crate) fn branch_rename_from(&self, call: Call, view: View, request: &GitBranchRenameFrom) {
        let write = GraphWrite::BranchRename {
            from: name(&request.from),
            to: name(&request.to),
        };
        let target = (
            request.workspace_id,
            request.request_id,
            &request.repository,
        );
        self.write(call, view, target, write);
    }

    /// `git.branch-fetch`.
    pub(crate) fn branch_fetch(&self, call: Call, view: View, request: &GitBranchFetch) {
        let write = GraphWrite::BranchFetch {
            remote: name(&request.remote),
            branch: name(&request.branch),
            into: name(&request.into),
        };
        let target = (
            request.workspace_id,
            request.request_id,
            &request.repository,
        );
        self.write(call, view, target, write);
    }

    /// `git.push-refs`.
    pub(crate) fn push_refs(&self, call: Call, view: View, request: &GitPushRefs) {
        let references = request.refs.as_slice().iter().map(|pushed| PushedRef {
            source: pushed.source.as_ref().map(|source| match source {
                PushSource::Reference(name) => name.as_str().to_owned(),
                PushSource::Commit(commit) => object(commit),
            }),
            target: pushed.target.as_str().to_owned(),
            expected: pushed.expected.as_ref().map(object),
        });
        let write = GraphWrite::PushRefs {
            remote: name(&request.remote),
            references: references.collect(),
            force: request.force,
            set_upstream: request.set_upstream,
        };
        let target = (
            request.workspace_id,
            request.request_id,
            &request.repository,
        );
        self.write(call, view, target, write);
    }

    /// `git.branch-track`.
    pub(crate) fn branch_track(&self, call: Call, view: View, request: &GitBranchTrack) {
        let write = GraphWrite::BranchTrack {
            name: name(&request.name),
            upstream: request
                .upstream
                .as_ref()
                .map(|upstream| upstream.as_str().to_owned()),
        };
        let target = (
            request.workspace_id,
            request.request_id,
            &request.repository,
        );
        self.write(call, view, target, write);
    }

    /// `git.stash-branch`.
    pub(crate) fn stash_branch(&self, call: Call, view: View, request: &GitStashBranch) {
        let write = GraphWrite::StashBranch {
            index: request.index.get(),
            commit: object(&request.commit),
            name: name(&request.name),
        };
        let target = (
            request.workspace_id,
            request.request_id,
            &request.repository,
        );
        self.write(call, view, target, write);
    }

    /// `git.stash-store`.
    pub(crate) fn stash_store(&self, call: Call, view: View, request: &GitStashStore) {
        let write = GraphWrite::StashStore {
            commit: object(&request.commit),
            message: request.message.as_str().to_owned(),
        };
        let target = (
            request.workspace_id,
            request.request_id,
            &request.repository,
        );
        self.write(call, view, target, write);
    }

    fn write(&self, call: Call, view: View, target: Target<'_>, write: GraphWrite) {
        let (workspace, request, repository) = target;
        let mutation = Mutation::Graph(write);
        self.mutate(call, view, workspace, request, repository, mutation);
    }
}

/// A bound of the protocol, which every target's `usize` holds.
fn size(bound: u64) -> usize {
    usize::try_from(bound).unwrap_or(usize::MAX)
}

fn object(commit: &CommitName) -> String {
    commit.as_str().to_owned()
}

fn objects(commits: &[CommitName]) -> Vec<String> {
    commits.iter().map(object).collect()
}

fn revisions(named: Option<&GitRevisions>) -> Vec<String> {
    named.map_or_else(Vec::new, |named| {
        named.as_slice().iter().map(name).collect()
    })
}
