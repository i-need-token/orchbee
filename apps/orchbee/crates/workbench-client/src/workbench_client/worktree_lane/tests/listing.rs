use super::*;
use crate::workbench_state::worktree_launch::Survey;
use crate::workbench_state::worktree_launch::addressed::test_support::captured;
use crate::workbench_state::worktree_launch::test_support::{discovery, path};

/// Answers the lane's `workbench.current-directory` read, which must name `workspace_id`.
fn directory_reply(
    stream: &mut LocalStream,
    workspace_id: &WorkbenchWorkspaceId,
    outcome: CurrentDirectoryOutcome,
) -> io::Result<()> {
    let WorkbenchRequest::CurrentDirectory(request) =
        read_workbench_request(stream).map_err(io::Error::other)?
    else {
        panic!("the Server's current-directory answer, not a terminal attachment");
    };
    assert_eq!(&request.workspace_id, workspace_id);
    write_workbench_response(
        stream,
        &WorkbenchResponse::CurrentDirectory(CurrentDirectoryResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            workspace_id: request.workspace_id,
            panel: request.panel,
            outcome,
        }),
    )
    .map_err(io::Error::other)
}

/// Answers the lane's one Git listing, which must read `source`.
fn query_reply(
    stream: &mut LocalStream,
    source: &WorktreeSource,
    outcome: WorkbenchWorktreeQueryOutcome,
) -> io::Result<()> {
    let WorkbenchRequest::WorktreeQuery(request) =
        read_workbench_request(stream).map_err(io::Error::other)?
    else {
        panic!("Git lists the repository where the Workspace stands");
    };
    assert_eq!(&request.source, source);
    write_workbench_response(
        stream,
        &WorkbenchResponse::WorktreeQuery(WorkbenchWorktreeQueryResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            outcome,
        }),
    )
    .map_err(io::Error::other)
}

/// What the lane says of the Workspace 80 of `snapshot` while `serve` plays its Server, which sees
/// no request after its own.
fn listed(
    snapshot: &Snapshot,
    serve: impl Fn(&mut LocalStream) -> io::Result<()> + Send + Sync + 'static,
) -> Result<Box<Survey>, WorktreeNotice> {
    let server = FakeServer::start_connections(2, move |index, mut stream| {
        handshake(&mut stream, index as u64 + 1)?;
        if index == 0 {
            return Ok(());
        }
        serve(&mut stream)?;
        assert_eq!(
            stream.read(&mut [0])?,
            0,
            "no terminal attachment, fallback query or Start"
        );
        Ok(())
    })
    .unwrap();
    let mut lane = lane(&server);
    assert!(lane.submit(job(Action::Listing {
        addressed: Box::new(captured(snapshot, 80)),
        source: None,
    })));
    let Reply::Listing(result) = take(&lane) else {
        panic!("a listing");
    };
    assert!(lane.close());
    server.finish().unwrap();
    result
}

#[test]
fn git_is_read_where_the_server_says_that_the_workspace_stands() {
    let nested = path("C:/first-repository/nested");
    let unanswered = CurrentDirectoryOutcome::Failed {
        reason: CurrentDirectoryFailure::Unavailable,
    };
    let workspace = fixture().navigation.workspaces[1].workspace_id.clone();
    let cases = [
        (
            CurrentDirectoryOutcome::Observed {
                directory: nested.clone(),
                home: None,
            },
            true,
            Some(WorktreeSource::WorkspaceDirectory {
                workspace_id: workspace.clone(),
                path: nested.clone(),
            }),
        ),
        // Without an answer Git reads the Workspace's own directory, where it has one.
        (
            unanswered.clone(),
            true,
            Some(WorktreeSource::Workspace {
                workspace_id: workspace.clone(),
            }),
        ),
        (unanswered, false, None),
    ];
    for (outcome, has_directory, source) in cases {
        let mut canonical = fixture();
        if !has_directory {
            canonical.navigation.workspaces[1].primary_directory_id = None;
        }
        let mut found = discovery();
        found.worker = canonical.navigation.directories[0].worker_id.clone();
        found.source = WorktreeQuerySource {
            requested_path: match &source {
                Some(WorktreeSource::WorkspaceDirectory { path, .. }) => path.clone(),
                _ => path("C:/first-repository"),
            },
            repository_root: path("C:/first-repository"),
            common_directory: path("C:/first-repository/.git"),
            checkout_path: path("C:/first-repository"),
            workspace_id: Some(workspace.clone()),
        };
        found.entries[0].checkout.path = WorktreeEntryText::Utf8("C:/first-repository".into());
        let member = &canonical.navigation.workspaces[1];
        found.entries[0]
            .workspaces
            .push(WorktreeWorkspaceAssociation {
                workspace_id: workspace.clone(),
                project_id: member.project_id.clone(),
                label: WorkbenchLabel::parse(&member.label).unwrap(),
            });
        let (snapshot, workspace, asked) = (canonical.clone(), workspace.clone(), source.clone());
        let result = listed(&canonical, move |stream| {
            snapshot_reply(stream, snapshot.clone())?;
            directory_reply(stream, &workspace, outcome.clone())?;
            let Some(source) = &asked else {
                return Ok(());
            };
            query_reply(
                stream,
                source,
                WorkbenchWorktreeQueryOutcome::Found {
                    session_id: snapshot.session_id.clone(),
                    workbench_revision: snapshot.revision,
                    worker_id: found.worker.clone(),
                    source: found.source.clone(),
                    entries: found.entries.clone(),
                },
            )?;
            snapshot_reply(stream, snapshot.clone())
        });
        match source {
            Some(_) => assert!(result.unwrap().valid(&canonical)),
            None => assert_eq!(result.unwrap_err(), WorktreeNotice::SourceUnavailable),
        }
    }
}

#[test]
fn a_folder_without_git_is_told_apart_from_a_listing_that_failed() {
    for (reason, notice) in [
        (
            WorktreeQueryFailure::GitFailed {
                stage: WorktreeListStage::Probe,
                status: Some(128),
            },
            WorktreeNotice::NotRepository,
        ),
        (
            WorktreeQueryFailure::NotFound {},
            WorktreeNotice::ListingUnavailable,
        ),
    ] {
        let canonical = fixture();
        let workspace = canonical.navigation.workspaces[1].workspace_id.clone();
        let snapshot = canonical.clone();
        let result = listed(&canonical, move |stream| {
            snapshot_reply(stream, snapshot.clone())?;
            directory_reply(
                stream,
                &workspace,
                CurrentDirectoryOutcome::Observed {
                    directory: path("C:/first-repository"),
                    home: None,
                },
            )?;
            query_reply(
                stream,
                &WorktreeSource::Workspace {
                    workspace_id: workspace.clone(),
                },
                WorkbenchWorktreeQueryOutcome::Failed {
                    reason: reason.clone(),
                },
            )
        });
        assert_eq!(result.unwrap_err(), notice);
    }
}

#[test]
fn a_workspace_that_changed_since_is_refused_before_any_directory_read_or_query() {
    let canonical = fixture();
    let mut changed = canonical.clone();
    changed.revision = WorkbenchRevision::new(changed.revision.value() + 1);
    changed.terminal_contexts[1].tabs.remove(0);
    let result = listed(&canonical, move |stream| {
        snapshot_reply(stream, changed.clone())
    });
    assert_eq!(result.unwrap_err(), WorktreeNotice::SourceChanged);
}
