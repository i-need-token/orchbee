use super::{authority, command, create, identity, project_id, submit};
use crate::{WorkbenchAuthority, WorkbenchGrant};
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchDirectoryPath, WorkbenchProjectId, WorkbenchRequestId,
    WorkbenchTerminalGeometry, WorkbenchWorktreeAction as Action,
    WorkbenchWorktreeOutcome as Outcome, WorkbenchWorktreeRequest as Request, WorkerId,
    WorktreeAdmissionFailure, WorktreeIntent, WorktreeOperationFailure as Failure,
    WorktreeOperationPhase as Phase, WorktreeOperationStatus as Status, WorktreeReference,
    WorktreeSource,
};
use std::num::NonZeroU64;
fn setup() -> (WorkbenchAuthority, WorkbenchGrant, WorkbenchProjectId) {
    let (mut authority, navigation) = authority();
    let project = project_id(&submit(
        &mut authority,
        &navigation,
        command(10, 0, create("repo")),
    ));
    let grant =
        WorkbenchGrant::manage_navigation_and_terminal_create(authority.session_id().clone())
            .with_directory_association()
            .with_terminal_lifecycle();
    (authority, grant, project)
}
fn intent() -> WorktreeIntent {
    WorktreeIntent::Create {
        source: WorktreeSource::Directory {
            path: WorkbenchDirectoryPath::parse("C:/repo/subdir").unwrap(),
        },
        branch: None,
        base: None,
        path: None,
        label: None,
        geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
        trust_repository: false,
        agent_start: None,
        agent_choices: None,
        agent_message: None,
        repositories: vec![],
    }
}
fn start(project: &WorkbenchProjectId, id: u128) -> Action {
    Action::Start {
        operation_id: WorkbenchRequestId::parse(&identity(id)).unwrap(),
        project_id: Some(project.clone()),
        intent: intent(),
    }
}
fn apply(
    authority: &mut WorkbenchAuthority,
    grant: Option<&WorkbenchGrant>,
    action: Action,
    available: bool,
) -> Outcome {
    let request = Request {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&identity(10000)).unwrap(),
        session_id: authority.session_id().clone(),
        action,
    };
    authority
        .execute_worktree_request(
            grant,
            request,
            Some((WorkerId::parse(&identity(20)).unwrap(), NonZeroU64::MIN)),
            available,
        )
        .outcome
}
#[test]
fn read_is_pure_replay_is_retained_and_changed_intent_cannot_mutate() {
    let (mut authority, grant, project) = setup();
    let action = start(&project, 40);
    assert_eq!(
        apply(&mut authority, None, action.clone(), true),
        Outcome::Denied {}
    );
    assert!(authority.claim_worktree_operation().is_none());
    let accepted = apply(&mut authority, Some(&grant), action.clone(), true);
    let Action::Start { operation_id, .. } = &action else {
        unreachable!()
    };
    assert_eq!(
        apply(
            &mut authority,
            Some(&grant),
            Action::Read {
                operation_id: operation_id.clone()
            },
            false
        ),
        accepted
    );
    assert_eq!(
        apply(&mut authority, Some(&grant), action.clone(), false),
        accepted
    );
    let mut changed = action.clone();
    let Action::Start {
        intent: WorktreeIntent::Create { branch, .. },
        ..
    } = &mut changed
    else {
        unreachable!()
    };
    *branch = Some(WorktreeReference::parse("different").unwrap());
    assert_eq!(
        apply(&mut authority, Some(&grant), changed, true),
        Outcome::Conflict {}
    );
    let plan = authority.claim_worktree_operation().unwrap();
    assert!(plan.source.directory_id.is_none());
    assert_eq!(plan.source.path.as_str(), "C:/repo/subdir");
    assert!(authority.claim_worktree_operation().is_none());
    let failed = Status::Failed {
        reason: Failure::WorkerBusy {},
        progress: plan.progress.clone(),
        resumable: true,
    };
    assert!(authority.publish_worktree_operation(&plan, failed.clone()));
    assert!(!authority.publish_worktree_operation(&plan, failed));
    assert!(
        matches!(apply(&mut authority, Some(&grant), action, false), Outcome::Available { status, .. } if matches!(*status, Status::Failed { .. }))
    );
}

/// The Worker runs a bounded number of operations at once, and a removal has its Workspace alone:
/// neither may begin while the other still works from there.
#[test]
fn operations_run_side_by_side_except_past_the_bound_and_around_a_removal() {
    let (mut authority, grant, project) = setup();
    let workspace_id = workspace_at(&mut authority, &grant, &project, "C:/w");
    let busy = Outcome::Unavailable {
        reason: WorktreeAdmissionFailure::Busy,
    };
    let from_workspace = |id| {
        let mut action = start(&project, id);
        let Action::Start {
            intent: WorktreeIntent::Create { source, .. },
            ..
        } = &mut action
        else {
            unreachable!()
        };
        *source = WorktreeSource::Workspace {
            workspace_id: workspace_id.clone(),
        };
        action
    };
    let remove = |id| Action::Start {
        operation_id: WorkbenchRequestId::parse(&identity(id)).unwrap(),
        project_id: None,
        intent: WorktreeIntent::Remove {
            workspace_id: workspace_id.clone(),
            force: false,
            trust_repository: false,
            delete_branch: None,
            leave_confirmed: false,
            members: vec![],
        },
    };
    let fail = |authority: &mut WorkbenchAuthority| {
        let plan = authority.claim_worktree_operation().unwrap();
        assert!(authority.publish_worktree_operation(
            &plan,
            Status::Failed {
                reason: Failure::WorkerBusy {},
                progress: plan.progress.clone(),
                resumable: true
            }
        ));
    };
    let admitted = |authority: &mut WorkbenchAuthority, action| {
        matches!(
            apply(authority, Some(&grant), action, true),
            Outcome::Available { attempt: 1, .. }
        )
    };
    assert!(admitted(&mut authority, from_workspace(40)));
    assert_eq!(apply(&mut authority, Some(&grant), remove(41), true), busy);
    fail(&mut authority);
    assert!(admitted(&mut authority, remove(41)));
    assert_eq!(
        apply(&mut authority, Some(&grant), from_workspace(42), true),
        busy
    );
    assert!(authority.worktree_removal_deletes(&WorkbenchDirectoryPath::parse("C:/w/a").unwrap()));
    assert!(!authority.worktree_removal_deletes(&WorkbenchDirectoryPath::parse("C:/w2").unwrap()));
    for id in 43..46 {
        assert!(admitted(&mut authority, start(&project, id)));
    }
    assert_eq!(
        apply(&mut authority, Some(&grant), start(&project, 46), true),
        busy
    );
    fail(&mut authority);
    assert!(admitted(&mut authority, start(&project, 46)));
}

/// Gives `project` a Workspace whose own folder is `path`.
fn workspace_at(
    authority: &mut WorkbenchAuthority,
    grant: &WorkbenchGrant,
    project: &WorkbenchProjectId,
    path: &str,
) -> orchbee_workbench_protocol::WorkbenchWorkspaceId {
    use orchbee_workbench_protocol::{WorkbenchAction, WorkbenchCommandOutcome, WorkbenchLabel};
    let created = submit(
        authority,
        grant,
        command(
            11,
            1,
            WorkbenchAction::WorkspaceCreate {
                project_id: Some(project.clone()),
                label: WorkbenchLabel::parse("main").unwrap(),
            },
        ),
    );
    let WorkbenchCommandOutcome::WorkspaceCreated { workspace_id, .. } = created.outcome else {
        panic!("workspace");
    };
    let result = authority.accept_workspace_directory(
        Some(grant),
        command(
            12,
            2,
            WorkbenchAction::WorkspacePrimaryDirectoryAccept {
                workspace_id: workspace_id.clone(),
                path: WorkbenchDirectoryPath::parse(path).unwrap(),
            },
        ),
        WorkerId::parse(&identity(20)).unwrap(),
    );
    assert!(matches!(
        result.outcome,
        WorkbenchCommandOutcome::WorkspacePrimaryDirectoryAccepted { .. }
    ));
    workspace_id
}

#[test]
fn an_old_attempt_or_generation_cannot_publish_into_the_one_that_goes_on() {
    let (mut authority, grant, project) = setup();
    apply(&mut authority, Some(&grant), start(&project, 40), true);
    let old = authority.claim_worktree_operation().unwrap();
    assert!(authority.publish_worktree_operation(
        &old,
        Status::Failed {
            reason: Failure::WorkerBusy {},
            progress: old.progress.clone(),
            resumable: true
        }
    ));
    let resume = Action::Resume {
        operation_id: old.operation_id.clone(),
        expected_attempt: 1,
    };
    assert!(matches!(
        apply(&mut authority, Some(&grant), resume.clone(), true),
        Outcome::Available { attempt: 2, .. }
    ));
    assert_eq!(
        apply(&mut authority, Some(&grant), resume, true),
        Outcome::Conflict {}
    );
    let current = authority.claim_worktree_operation().unwrap();
    assert_eq!(current.attempt, 2);
    assert!(!authority.publish_worktree_operation(
        &old,
        Status::Failed {
            reason: Failure::WorkerBusy {},
            progress: old.progress.clone(),
            resumable: true
        }
    ));
    // The Worker ended and its next generation carries the attempt on.
    let (mut old, mut current, ended) = (old, current.clone(), current);
    let next = NonZeroU64::new(7).unwrap();
    assert!(!authority.continue_worktree_operation(&mut old, next));
    assert!(authority.continue_worktree_operation(&mut current, next));
    assert!(!authority.publish_worktree_operation(
        &ended,
        Status::Pending {
            phase: Phase::Creating,
            progress: ended.progress.clone()
        }
    ));
    let mut forged = current.clone();
    forged.project_id = Some(WorkbenchProjectId::parse(&identity(88)).unwrap());
    assert!(!authority.publish_worktree_operation(
        &forged,
        Status::Pending {
            phase: Phase::Creating,
            progress: forged.progress.clone()
        }
    ));
    assert!(!authority.publish_worktree_operation(
        &current,
        Status::Pending {
            phase: Phase::Removing,
            progress: current.progress.clone()
        }
    ));
    assert!(authority.publish_worktree_operation(
        &current,
        Status::Pending {
            phase: Phase::Creating,
            progress: current.progress.clone()
        }
    ));
}
#[test]
fn an_unknown_failure_is_replayed_and_cannot_resume() {
    let (mut authority, grant, project) = setup();
    fail_unknown(&mut authority, &grant, &project, 100);
    assert!(matches!(
        apply(&mut authority, Some(&grant), start(&project, 100), false),
        Outcome::Available { attempt: 1, .. }
    ));
    let resume = Action::Resume {
        operation_id: WorkbenchRequestId::parse(&identity(100)).unwrap(),
        expected_attempt: 1,
    };
    assert!(
        matches!(apply(&mut authority, Some(&grant), resume, true), Outcome::Available { attempt: 1, status, .. } if matches!(*status, Status::Failed { resumable: false, .. }))
    );
    assert!(authority.claim_worktree_operation().is_none());
}
#[test]
fn operations_never_run_out_and_one_whose_record_gave_way_never_runs_again() {
    let (mut authority, grant, project) = setup();
    for id in 100..200 {
        fail_unknown(&mut authority, &grant, &project, id);
    }
    let read = |id| Action::Read {
        operation_id: WorkbenchRequestId::parse(&identity(id)).unwrap(),
    };
    assert_eq!(
        apply(&mut authority, Some(&grant), read(100), true),
        Outcome::NotFound {}
    );
    assert_eq!(
        apply(&mut authority, Some(&grant), start(&project, 100), true),
        Outcome::Conflict {}
    );
    assert!(authority.claim_worktree_operation().is_none());
    assert!(matches!(
        apply(&mut authority, Some(&grant), read(199), true),
        Outcome::Available { attempt: 1, .. }
    ));
}
/// Runs the operation `id` to a failure whose physical outcome is unknown.
fn fail_unknown(
    authority: &mut WorkbenchAuthority,
    grant: &WorkbenchGrant,
    project: &WorkbenchProjectId,
    id: u128,
) {
    assert!(matches!(
        apply(authority, Some(grant), start(project, id), true),
        Outcome::Available { attempt: 1, .. }
    ));
    let plan = authority.claim_worktree_operation().unwrap();
    assert!(authority.publish_worktree_operation(
        &plan,
        Status::Failed {
            reason: Failure::PhysicalUnknown {},
            progress: plan.progress.clone(),
            resumable: false
        }
    ));
}
#[test]
fn wrong_session_denies_even_existing_receipts_and_missing_source_never_admits() {
    let (mut authority, grant, project) = setup();
    apply(&mut authority, Some(&grant), start(&project, 40), true);
    let wrong = Request {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&identity(1000)).unwrap(),
        session_id: orchbee_workbench_protocol::SessionId::parse(&identity(200)).unwrap(),
        action: start(&project, 40),
    };
    assert_eq!(
        authority
            .execute_worktree_request(Some(&grant), wrong, None, false)
            .outcome,
        Outcome::Denied {}
    );
    let (mut authority, grant, _) = setup();
    let absent = WorkbenchProjectId::parse(&identity(400)).unwrap();
    assert_eq!(
        apply(&mut authority, Some(&grant), start(&absent, 40), true),
        Outcome::Unavailable {
            reason: WorktreeAdmissionFailure::SourceUnavailable
        }
    );
    assert!(authority.claim_worktree_operation().is_none());
}

#[test]
fn observed_source_subdirectory_keeps_checkout_membership_until_directory_changes() {
    use orchbee_workbench_protocol::WorktreeCheckoutFacts;
    let (mut authority, grant, project) = setup();
    let workspace_id = workspace_at(&mut authority, &grant, &project, "C:/repo/subdir");
    let mut intent = intent();
    let WorktreeIntent::Create { source, .. } = &mut intent else {
        unreachable!()
    };
    *source = WorktreeSource::Workspace {
        workspace_id: workspace_id.clone(),
    };
    apply(
        &mut authority,
        Some(&grant),
        Action::Start {
            operation_id: WorkbenchRequestId::parse(&identity(40)).unwrap(),
            project_id: None,
            intent,
        },
        true,
    );
    let plan = authority.claim_worktree_operation().unwrap();
    let checkout = WorktreeCheckoutFacts {
        repository_root: WorkbenchDirectoryPath::parse("C:/repo").unwrap(),
        common_directory: WorkbenchDirectoryPath::parse("C:/repo/.git").unwrap(),
        path: WorkbenchDirectoryPath::parse("C:/repo").unwrap(),
        branch: None,
        dirty: false,
    };
    assert!(authority.associate_worktree_source(&plan, checkout.clone()));
    assert_eq!(authority.worktree_checkout(&workspace_id), Some(checkout));
    assert!(authority.publish_worktree_operation(
        &plan,
        Status::Failed {
            reason: Failure::SourceChanged {},
            progress: plan.progress.clone(),
            resumable: false
        }
    ));
    let mut changed = authority.snapshot().clone();
    let primary = changed
        .navigation
        .workspace(&workspace_id)
        .unwrap()
        .primary_directory_id
        .clone()
        .unwrap();
    changed
        .navigation
        .directories
        .iter_mut()
        .find(|directory| directory.directory_id == primary)
        .unwrap()
        .path = WorkbenchDirectoryPath::parse("C:/elsewhere").unwrap();
    authority.projection = crate::workbench_projection::WorkbenchProjectionStore::load(
        &orchbee_workbench_protocol::serialize_document(
            &orchbee_workbench_protocol::WorkbenchProtocolDocument::Snapshot(changed),
        )
        .unwrap(),
    )
    .unwrap();
    assert!(authority.worktree_checkout(&workspace_id).is_none());
    assert!(!authority.associate_worktree_source(
        &plan,
        WorktreeCheckoutFacts {
            repository_root: WorkbenchDirectoryPath::parse("C:/repo").unwrap(),
            common_directory: WorkbenchDirectoryPath::parse("C:/repo/.git").unwrap(),
            path: WorkbenchDirectoryPath::parse("C:/repo").unwrap(),
            branch: None,
            dirty: false,
        }
    ));
}
