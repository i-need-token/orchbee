//! The `files-graph` Git operations as the dispatch reaches them: a graph reaches the chunk
//! requests sent behind it, and not again to a Client that holds it; the commits it names are
//! described in the order they were asked for; and a write answers under its identity.

use super::{super::fixture::Fixture, Harness, connection};
use crate::{blocking::Helpers, fs::Engine, scope::Scopes, subscriptions::Subscriptions};
use orchbee_files_protocol::{
    ChunkLength, CommitName, Counter, FilesReply, FsReadChunk, GitCommits, GitGraph, GitReset,
    Integer, List, Operation, ReadMode, RequestId, ResetMode, SafeInteger, Token, TransferId,
    WorkspaceId, WorkspaceScope,
};
use serde_json::{Value, json};
use std::sync::Arc;

#[test]
fn a_graph_its_commits_and_a_write_reach_their_client() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let commits = [0, 1].map(|minutes| {
        let message = format!("commit {minutes}");
        let arguments = ["commit", "-q", "--allow-empty", "-m", &message];
        fixture.git_at("repo", &arguments, minutes);
        CommitName::new(fixture.commit_of("repo", "HEAD")).unwrap()
    });

    let harness = Harness::new();
    let workspace = WorkspaceId::from_bytes([7; 16]).unwrap();
    harness.state(workspace, WorkspaceScope::Root(fixture.path("repo")));
    harness.service().subscribe(harness.open(1), workspace);
    let repository = harness.summary(1, |summary| {
        let shown = summary.repositories.as_slice().first()?;
        Some(shown.repository.clone())
    });
    let files = Engine::new(
        Helpers::new(),
        Arc::new(Scopes::new()),
        Arc::new(Subscriptions::new()),
    );
    let graph = |id: u64, state: Option<&str>| -> Value {
        let transfer = TransferId::new(id).unwrap();
        let limit = SafeInteger::new(1 << 20).unwrap();
        let request = GitGraph {
            workspace_id: workspace,
            transfer,
            repository: repository.clone(),
            limit,
            commits: Integer::new(100).unwrap(),
            revisions: None,
            state: state.map(|state| Token::new(state).unwrap()),
        };
        harness.service().graph(harness.open(id), &request, |call| {
            files.show_read(call, transfer, ReadMode::Bytes, None, limit.get())
        });
        let pull = FsReadChunk {
            workspace_id: workspace,
            transfer,
            offset: Counter::new(0),
            length: ChunkLength::new(16_384).unwrap(),
        };
        files.read_chunk(harness.open(id + 1), &pull);
        let FilesReply::Read(facts) = harness.reply(id, Operation::GitGraph) else {
            panic!("expected the content's facts");
        };
        let chunk = harness.chunk(id + 1);
        assert_eq!(chunk.bytes.len() as u64, facts.size.get());
        serde_json::from_slice(&chunk.bytes).unwrap()
    };
    let read = graph(2, None);
    assert_eq!(read["head"]["commit"], commits[1].as_str());
    let again = graph(4, read["state"].as_str());
    assert_eq!(again, json!({"kind": "unchanged"}));

    let request = GitCommits {
        workspace_id: workspace,
        repository: repository.clone(),
        commits: List::new(commits.to_vec()).unwrap(),
        statistics: false,
    };
    harness.service().commits(harness.open(6), &request);
    let FilesReply::GitCommits(described) = harness.reply(6, Operation::GitCommits) else {
        panic!("expected the commits");
    };
    let told = described.commits.as_slice().iter();
    let told = told.map(|commit| (commit.commit.clone(), commit.commit_time.get()));
    assert_eq!(
        told.collect::<Vec<_>>(),
        [
            (commits[0].clone(), 1_700_000_000_000),
            (commits[1].clone(), 1_700_000_060_000),
        ]
    );
    assert_eq!(described.taken.get(), 2);

    let view = harness
        .scopes
        .view(workspace, connection(), Operation::GitReset)
        .unwrap();
    let reset = GitReset {
        workspace_id: workspace,
        request_id: RequestId::from_bytes([9; 16]).unwrap(),
        repository: repository.clone(),
        commit: commits[0].clone(),
        mode: ResetMode::Hard,
        head: commits[1].clone(),
    };
    harness.service().reset(harness.open(7), view, &reset);
    assert_eq!(harness.reply(7, Operation::GitReset), FilesReply::Empty);
    let changed = graph(8, read["state"].as_str());
    assert_eq!(changed["kind"], "changes");
    assert_eq!(changed["head"]["commit"], commits[0].as_str());
}
