//! What is found of several repositories at once: those in reach of a place, and the worktrees that
//! one Workspace's folder holds.
use super::*;
use orchbee_capability_node_protocol::{
    AbsoluteCwd, GitReference, WorktreeLineChanges, WorktreeMemberStatus, WorktreeSurvey,
    WorktreeSurveyCheckout, WorktreeSurveyRepository,
};
use orchbee_workbench_protocol::{
    GitChanges, RepositoriesFailure, RepositoriesOutcome, RepositoriesRequest, RepositoriesResult,
    RepositoriesScope, WorkspaceGitOutcome, WorkspaceGitRequest,
};

const FOLDER: &str = "C:/mall/Repo-worktrees/topic";

fn repository(name: &str, main: &str, standing: bool) -> WorktreeSurveyRepository {
    let cwd = |path: String| AbsoluteCwd::new(&path).unwrap();
    let checkout = |path: String, branch: &str, linked| WorktreeSurveyCheckout {
        path: cwd(path),
        branch: Some(GitReference::new(branch).unwrap()),
        linked,
        missing: false,
    };
    WorktreeSurveyRepository {
        root: cwd(format!("C:/mall/{name}")),
        common_directory: cwd(format!("C:/mall/{name}/.git")),
        standing: standing.then_some(0),
        checkouts: vec![
            checkout(format!("C:/mall/{name}"), main, false),
            checkout(format!("{FOLDER}/{name}"), "topic", true),
        ],
        branches: vec![],
        more_branches: false,
        has_base: false,
    }
}

fn ask(fixture: &Fixture, workspace_id: &WorkbenchWorkspaceId) -> JoinHandle<RepositoriesResult> {
    let request = RepositoriesRequest {
        protocol_version: ProtocolVersion,
        request_id: id(960),
        session_id: fixture.snapshot().session_id,
        scope: RepositoriesScope::Workspace {
            workspace_id: workspace_id.clone(),
        },
        branches_like: None,
        trust_repository: false,
    };
    let service = Arc::clone(&fixture.service);
    thread::spawn(move || service.execute_repositories(request))
}

#[test]
fn the_repositories_in_reach_are_put_together_and_name_the_workspace_that_has_their_folder() {
    let mut fixture = Fixture::new();
    let project = fixture.project();
    let here = fixture.workspace(&project, 10, "C:/mall/web");
    let topic = fixture.workspace(&project, 20, FOLDER);
    let read = ask(&fixture, &here);
    let start = fixture.receive();
    let WorktreeJobAction::StartSurvey(scope) = &start.action else {
        panic!("survey")
    };
    let paths = |folders: &[AbsoluteCwd]| {
        folders
            .iter()
            .map(|folder| folder.as_str().to_owned())
            .collect::<Vec<_>>()
    };
    assert_eq!(paths(scope.own()), ["C:/mall/web"]);
    assert_eq!(paths(scope.others()), [FOLDER]);
    fixture.reply(
        &start,
        WorktreeJobOutcome::Start(WorktreeJobStartOutcome::Accepted),
    );
    // One frame does not hold them, so they come in parts.
    let bytes = WorktreeSurvey {
        repositories: vec![
            repository("web", "main", true),
            repository("api", "develop", false),
        ],
    }
    .encode()
    .unwrap();
    let total = u32::try_from(bytes.len()).unwrap();
    let (first, rest) = bytes.split_at(bytes.len() / 2);
    for (offset, part) in [(0, first), (first.len(), rest)] {
        let poll = fixture.receive();
        let asked = match poll.action {
            WorktreeJobAction::Poll { .. } => 0,
            WorktreeJobAction::PollPart { offset, .. } => offset as usize,
            _ => panic!("poll"),
        };
        assert_eq!(asked, offset);
        fixture.reply(
            &poll,
            WorktreeJobOutcome::Poll(WorktreeJobPollOutcome::SurveyPart {
                total,
                part: part.to_vec(),
            }),
        );
    }
    let result = read.join().unwrap();
    assert!(result.validate().is_ok());
    let RepositoriesOutcome::Found {
        group_name,
        repositories,
        ..
    } = result.outcome
    else {
        panic!("found")
    };
    assert_eq!(group_name.as_deref(), Some("Repo"));
    assert_eq!(
        repositories
            .iter()
            .map(|found| (found.name.as_str(), found.base.as_str()))
            .collect::<Vec<_>>(),
        [("web", "main"), ("api", "develop")],
        "a new branch starts where each repository stands"
    );
    for found in &repositories {
        let [main, linked] = found.checkouts.as_slice() else {
            panic!("two checkouts")
        };
        let stand = |workspaces: &[orchbee_workbench_protocol::WorktreeWorkspaceAssociation]| {
            workspaces
                .iter()
                .map(|workspace| workspace.workspace_id.clone())
                .collect::<Vec<_>>()
        };
        assert_eq!(stand(&linked.workspaces), std::slice::from_ref(&topic));
        let stands = if found.name == "web" {
            vec![here.clone()]
        } else {
            vec![]
        };
        assert_eq!(stand(&main.workspaces), stands);
    }
}

#[test]
fn a_worker_that_predates_the_survey_leaves_the_repositories_unavailable() {
    let mut fixture = Fixture::new();
    let project = fixture.project();
    let here = fixture.workspace(&project, 10, "C:/mall/web");
    let read = ask(&fixture, &here);
    fixture.receive();
    write_message(
        &mut fixture.peer,
        &CapabilityNodeMessage::WorkerRequestUnreadable,
    )
    .unwrap();
    assert_eq!(
        read.join().unwrap().outcome,
        RepositoriesOutcome::Failed {
            reason: RepositoriesFailure::Unavailable
        }
    );
}

#[test]
fn a_folder_of_worktrees_shows_the_branch_they_share_and_all_of_their_changes() {
    for (api, shared) in [("topic", Some("topic")), ("other", None)] {
        let mut fixture = Fixture::new();
        let project = fixture.project();
        let request = WorkspaceGitRequest {
            protocol_version: ProtocolVersion,
            request_id: id(970),
            session_id: fixture.snapshot().session_id,
            workspace_id: fixture.workspace(&project, 10, FOLDER),
        };
        let service = Arc::clone(&fixture.service);
        let shown = ShownGitFacts {
            changes: true,
            repositories: true,
        };
        let read = thread::spawn(move || service.execute_workspace_git(request, shown));
        let poll = fixture.admit(
            WorktreeJobAction::start_folder_status(FOLDER.into(), FOLDER.into(), true).unwrap(),
        );
        let member = |folder: &str, branch: &str, added| WorktreeMemberStatus {
            folder: folder.into(),
            status: format!("# branch.oid (initial)\n# branch.head {branch}\n").into_bytes(),
            changes: Some(WorktreeLineChanges { added, removed: 1 }),
        };
        fixture.reply(
            &poll,
            WorktreeJobOutcome::Poll(WorktreeJobPollOutcome::FolderStatusCompleted(vec![
                member("api", api, 5),
                member("web", "topic", 2),
            ])),
        );
        let WorkspaceGitOutcome::Observed {
            branch,
            changes,
            repositories,
            ..
        } = read.join().unwrap().outcome
        else {
            panic!("observed")
        };
        assert_eq!(branch.as_deref(), shared);
        assert_eq!(
            changes,
            Some(GitChanges {
                added: 7,
                removed: 2
            })
        );
        assert_eq!(
            repositories
                .iter()
                .map(|repository| (repository.folder.as_str(), repository.branch.as_deref()))
                .collect::<Vec<_>>(),
            [("api", Some(api)), ("web", Some("topic"))]
        );
    }
}
