//! The worktrees of several repositories, which one operation makes or removes in one folder, and
//! those that no Workspace has, which one deletes by their folder.
use super::restoration::{add_shell, complete_job, disposed_before_remove, git_failed, launch};
use super::restoration::{reply_launch, started};
use super::*;
use orchbee_capability_node_protocol::WorktreeBranchDeletionOutcome;
use orchbee_workbench_protocol::{
    WorktreeBranchDeletion, WorktreeBranchOutcome, WorktreeCommit, WorktreeGitEffect,
    WorktreeReference, WorktreeSetRemoval, WorktreeSetRepository,
};

const FOLDER: &str = "C:/mall/Project-worktrees/topic";

fn directory(path: &str) -> WorkbenchDirectoryPath {
    WorkbenchDirectoryPath::parse(path).unwrap()
}
fn cwd(path: &str) -> AbsoluteCwd {
    AbsoluteCwd::new(path).unwrap()
}
/// A checkout of the repository at `C:/mall/<name>`.
fn checkout_of(name: &str, path: &str, branch: &str) -> Completion {
    checkout_with(name, path, branch, false)
}
fn checkout_with(name: &str, path: &str, branch: &str, dirty: bool) -> Completion {
    Completion::Checkout(
        WorktreeCheckout::new(
            cwd(&format!("C:/mall/{name}")),
            cwd(&format!("C:/mall/{name}/.git")),
            cwd(path),
            Some(GitReference::new(branch).unwrap()),
            dirty,
        )
        .unwrap(),
    )
}
fn removed(path: &str) -> Completion {
    Completion::Removed {
        path: cwd(path),
        branch: None,
        holder_kept: false,
    }
}
fn mutation(request: &WorktreeMutationRequest) -> &WorktreeMutation {
    let WorktreeMutationJobAction::Start(intent) = &request.action else {
        panic!("job start")
    };
    intent.mutation()
}
/// Answers what a create asks each repository before it makes anything.
fn inspect(fixture: &mut Fixture) {
    for name in ["web", "api"] {
        let root = format!("C:/mall/{name}");
        fixture.finish_job(checkout_of(name, &root, "main"));
    }
    for name in ["web", "api"] {
        let request = fixture.finish_job(Completion::CreateInspected(WorktreeCreateFacts {
            repository_root: cwd(&format!("C:/mall/{name}")),
            common_directory: cwd(&format!("C:/mall/{name}/.git")),
            present: false,
            origin: WorktreeBranchOrigin::New,
            tip: GitObjectId::new(&"a".repeat(40)).unwrap(),
        }));
        assert!(
            matches!(mutation(&request), WorktreeMutation::InspectCreate { path, .. }
                if path.as_str().replace('\\', "/") == format!("{FOLDER}/{name}")),
            "{request:?}"
        );
    }
}

#[test]
fn a_create_in_several_repositories_makes_all_of_its_worktrees_or_none() {
    let mut fixture = Fixture::new();
    let before = snapshot(&fixture.service);
    fixture.start(WorktreeIntent::Create {
        source: WorktreeSource::Workspace {
            workspace_id: fixture.workspace.clone(),
        },
        branch: Some(WorktreeReference::parse("topic").unwrap()),
        base: None,
        path: None,
        label: None,
        geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
        trust_repository: false,
        agent_start: None,
        agent_choices: None,
        agent_message: None,
        repositories: ["C:/mall/web", "C:/mall/api"]
            .map(|path| WorktreeSetRepository {
                directory: directory(path),
                base: None,
            })
            .into(),
    });
    inspect(&mut fixture);
    fixture.finish_job(checkout_of("web", &format!("{FOLDER}/web"), "topic"));
    fixture.finish_job(git_failed());
    for name in ["api", "web"] {
        let back = fixture.finish_job(Completion::Removed {
            path: cwd(&format!("{FOLDER}/{name}")),
            branch: Some(WorktreeBranchDeletionOutcome::Deleted),
            holder_kept: false,
        });
        assert!(
            matches!(mutation(&back), WorktreeMutation::Remove {
                path, force: false, delete_branch: Some(branch), with_holder: true, ..
            } if path.as_str().ends_with(name) && branch.branch.as_str() == "topic"),
            "{back:?}"
        );
    }
    assert!(
        matches!(fixture.settled(), Status::Failed { progress, resumable: true, .. }
            if progress.git_effect == WorktreeGitEffect::None
                && progress.repository.as_deref() == Some("api"))
    );
    assert_eq!(snapshot(&fixture.service), before);

    fixture.apply(Action::Resume {
        operation_id: id(40),
        expected_attempt: 1,
    });
    inspect(&mut fixture);
    for name in ["web", "api"] {
        fixture.finish_job(checkout_of(name, &format!("{FOLDER}/{name}"), "topic"));
    }
    let shell = launch(&mut fixture);
    assert_eq!(shell.cwd().unwrap().as_str().replace('\\', "/"), FOLDER);
    let outcome = started(&shell, 1);
    reply_launch(&mut fixture, &shell, outcome);
    let Status::Opened {
        workspace_id,
        members,
        reused: false,
        ..
    } = fixture.settled()
    else {
        panic!("one Workspace has both")
    };
    assert_eq!(members.len(), 2);
    let after = snapshot(&fixture.service);
    assert_eq!(after.navigation.workspaces.len(), 2);
    let own = after.navigation.workspace_directory(&workspace_id).unwrap();
    assert_eq!(own.path.as_str().replace('\\', "/"), FOLDER);
}

#[test]
fn a_removal_goes_on_with_the_worktrees_that_an_earlier_attempt_left() {
    let mut fixture = Fixture::new();
    add_shell(&mut fixture, 1);
    let tip = "a".repeat(40);
    fixture.start(WorktreeIntent::Remove {
        workspace_id: fixture.workspace.clone(),
        force: false,
        trust_repository: false,
        delete_branch: None,
        leave_confirmed: false,
        members: vec![
            WorktreeSetRemoval {
                path: directory("C:/w/web"),
                delete_branch: Some(WorktreeBranchDeletion {
                    branch: WorktreeReference::parse("topic").unwrap(),
                    tip: WorktreeCommit::parse(&tip).unwrap(),
                }),
            },
            WorktreeSetRemoval {
                path: directory("C:/w/api"),
                delete_branch: None,
            },
        ],
    });
    for name in ["web", "api"] {
        fixture.finish_job(checkout_of(name, &format!("C:/w/{name}"), "topic"));
    }
    let web = disposed_before_remove(&mut fixture, 1);
    assert!(matches!(
        mutation(&web),
        WorktreeMutation::Remove {
            delete_branch: Some(_),
            with_holder: false,
            ..
        }
    ));
    complete_job(
        &mut fixture,
        &web,
        Completion::Removed {
            path: cwd("C:/w/web"),
            branch: Some(WorktreeBranchDeletionOutcome::Deleted),
            holder_kept: false,
        },
    );
    fixture.finish_job(git_failed());
    // The Workspace comes back for the one that is left.
    fixture.finish_job(checkout_of("api", "C:/w/api", "topic"));
    let shell = launch(&mut fixture);
    assert_eq!(shell.cwd().unwrap().as_str(), "C:/w");
    let outcome = started(&shell, 2);
    reply_launch(&mut fixture, &shell, outcome);
    assert!(
        matches!(fixture.settled(), Status::Failed { progress, resumable: true, .. }
            if matches!(progress.workspace, WorktreeWorkspaceDisposition::Open { .. })
                && progress.repository.as_deref() == Some("api"))
    );

    fixture.apply(Action::Resume {
        operation_id: id(40),
        expected_attempt: 1,
    });
    fixture.finish_job(checkout_of("api", "C:/w/api", "topic"));
    let api = disposed_before_remove(&mut fixture, 1);
    assert!(matches!(
        mutation(&api),
        WorktreeMutation::Remove { path, with_holder: true, .. } if path.as_str() == "C:/w/api"
    ));
    complete_job(
        &mut fixture,
        &api,
        Completion::Removed {
            path: cwd("C:/w/api"),
            branch: None,
            holder_kept: true,
        },
    );
    let Status::Removed {
        path,
        members,
        folder_kept: true,
        ..
    } = fixture.settled()
    else {
        panic!("both are gone, and the folder stays for what else is in it")
    };
    assert_eq!(path, directory("C:/w"));
    assert_eq!(
        members
            .iter()
            .map(|member| (member.path.as_str(), member.branch.clone()))
            .collect::<Vec<_>>(),
        [
            ("C:/w/web", Some(WorktreeBranchOutcome::Deleted {})),
            ("C:/w/api", None)
        ]
    );
}

#[test]
fn worktrees_that_no_workspace_has_go_by_their_folder_and_leave_every_workspace_alone() {
    let mut fixture = Fixture::new();
    let before = snapshot(&fixture.service);
    let of = |name| format!("{FOLDER}/{name}");
    fixture.start(WorktreeIntent::Delete {
        path: directory(FOLDER),
        force: false,
        trust_repository: false,
        delete_branch: None,
        members: ["web", "api"]
            .map(|name| WorktreeSetRemoval {
                path: directory(&of(name)),
                delete_branch: None,
            })
            .into(),
    });
    for name in ["web", "api"] {
        fixture.finish_job(checkout_of(name, &of(name), "topic"));
    }
    for (name, last) in [("web", false), ("api", true)] {
        let request = fixture.finish_job(removed(&of(name)));
        assert!(
            matches!(mutation(&request), WorktreeMutation::Remove { path, force: false, with_holder, .. }
                if path.as_str().ends_with(name) && *with_holder == last),
            "{request:?}"
        );
    }
    let Status::Deleted {
        path,
        members,
        folder_kept: false,
        ..
    } = fixture.settled()
    else {
        panic!("both are gone, and their folder with them")
    };
    assert_eq!(path, directory(FOLDER));
    assert_eq!(members.len(), 2);
    assert_eq!(snapshot(&fixture.service), before);
}

#[test]
fn a_removal_by_folder_keeps_changes_until_it_is_told_to_and_a_folder_that_a_workspace_has() {
    let mut fixture = Fixture::new();
    let left = format!("{FOLDER}/web");
    let delete = |path: &str, force| WorktreeIntent::Delete {
        path: directory(path),
        force,
        trust_repository: false,
        delete_branch: None,
        members: vec![],
    };
    fixture.start(delete(&left, false));
    fixture.finish_job(checkout_with("web", &left, "topic", true));
    assert!(matches!(
        fixture.settled(),
        Status::Failed {
            reason: Failure::Git {
                error: WorktreeGitError::Dirty,
                ..
            },
            ..
        }
    ));
    // The person then says to delete them too, which is another operation on the same folder.
    let again = |operation, intent| Action::Start {
        operation_id: id(operation),
        project_id: None,
        intent,
    };
    fixture.apply(again(41, delete(&left, true)));
    fixture.finish_job(checkout_with("web", &left, "topic", true));
    let request = fixture.finish_job(removed(&left));
    // Its folder was made for it alone, as a create for one of several repositories makes one.
    assert!(
        matches!(
            mutation(&request),
            WorktreeMutation::Remove {
                force: true,
                with_holder: true,
                ..
            }
        ),
        "{request:?}"
    );
    assert!(matches!(
        fixture.settled_operation(41),
        Status::Deleted { .. }
    ));

    fixture.apply(again(42, delete("C:/w", true)));
    fixture.finish_job(checkout(false));
    assert!(matches!(
        fixture.settled_operation(42),
        Status::Failed {
            reason: Failure::CheckoutInUse {},
            ..
        }
    ));
}
