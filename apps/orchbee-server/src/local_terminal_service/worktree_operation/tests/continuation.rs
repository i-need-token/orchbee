//! How an operation goes on after a job that ran long, failed or was lost with its Worker.
use super::restoration::{complete_job, disposed_before_remove, half_removed};
use super::*;
use orchbee_capability_node_protocol::{WorktreeEntryInUse, WorktreeMutationFiles};
use orchbee_workbench_protocol::{WorktreeFileCount, WorktreeReference};

fn create(fixture: &Fixture) -> WorktreeIntent {
    WorktreeIntent::Create {
        source: WorktreeSource::Workspace {
            workspace_id: fixture.workspace.clone(),
        },
        branch: Some(WorktreeReference::parse("topic").unwrap()),
        base: None,
        path: Some(WorkbenchDirectoryPath::parse("C:/new-checkout").unwrap()),
        label: None,
        geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
        trust_repository: false,
        agent_start: None,
        agent_choices: None,
        agent_message: None,
        repositories: vec![],
    }
}

fn remove(fixture: &Fixture) -> WorktreeIntent {
    WorktreeIntent::Remove {
        workspace_id: fixture.workspace.clone(),
        force: false,
        trust_repository: false,
        delete_branch: None,
        leave_confirmed: false,
        members: vec![],
    }
}

fn failed(error: WorktreeMutationError, effect: WorktreeMutationEffect) -> Completion {
    let stage = match effect {
        WorktreeMutationEffect::None => WorktreeMutationStage::Probe,
        _ => WorktreeMutationStage::Mutate,
    };
    Completion::Failed(WorktreeMutationFailure::new(stage, effect, error, vec![]).unwrap())
}

fn removed() -> Completion {
    Completion::Removed {
        path: AbsoluteCwd::new("C:/w").unwrap(),
        branch: None,
        holder_kept: false,
    }
}

/// Where a job runs and what it does.
fn job(request: &WorktreeMutationRequest) -> (&str, &WorktreeMutation) {
    let WorktreeMutationJobAction::Start(intent) = &request.action else {
        panic!("job start")
    };
    (intent.source().as_str(), intent.mutation())
}

/// Whether a create may take what an earlier one left at its path.
fn repeated(request: &WorktreeMutationRequest) -> bool {
    let WorktreeMutation::Create { path, repeated, .. } = job(request).1 else {
        panic!("create")
    };
    assert_eq!(path.as_str(), "C:/new-checkout");
    *repeated
}

/// Going on with a failed create sends it again, as its own as soon as Git may have changed
/// something, so that the Worker finishes the half checkout; merely opening the path would take
/// that half for the whole.
#[test]
fn a_create_is_sent_again_as_its_own_once_git_may_have_changed_something() {
    let mut fixture = Fixture::new();
    fixture.start(create(&fixture));
    for (attempt, effect, expected) in [
        (1, WorktreeMutationEffect::None, false),
        (2, WorktreeMutationEffect::MayHaveChanged, false),
        (3, WorktreeMutationEffect::None, true),
    ] {
        if attempt > 1 {
            assert!(matches!(
                fixture.apply(Action::Resume {
                    operation_id: id(40),
                    expected_attempt: attempt - 1,
                }),
                Outcome::Available { attempt: next, .. } if next == attempt
            ));
        }
        fixture.finish_job(checkout(false));
        fixture.finish_job(can_create());
        let create = fixture.finish_job(failed(WorktreeMutationError::Timeout, effect));
        assert_eq!(repeated(&create), expected);
        assert!(matches!(
            fixture.settled(),
            Status::Failed {
                resumable: true,
                ..
            }
        ));
    }
}

#[test]
fn the_files_a_job_has_done_are_shown_until_it_ends() {
    let mut fixture = Fixture::new();
    fixture.start(create(&fixture));
    fixture.finish_job(checkout(false));
    fixture.finish_job(can_create());
    let started = fixture.receive();
    fixture.reply(
        &started,
        WorktreeMutationOutcome::Start(WorktreeMutationStartOutcome::Accepted),
    );
    let poll = fixture.receive();
    fixture.reply(
        &poll,
        WorktreeMutationOutcome::Poll(WorktreeMutationPollOutcome::Pending(Some(
            WorktreeMutationFiles { done: 3, total: 9 },
        ))),
    );
    // The count is published before the next poll leaves.
    let poll = fixture.receive();
    assert!(
        matches!(fixture.read(), Outcome::Available { status, .. } if matches!(&*status, Status::Pending { progress, .. }
            if progress.files == Some(WorktreeFileCount { done: 3, total: 9 })))
    );
    fixture.reply(
        &poll,
        WorktreeMutationOutcome::Poll(WorktreeMutationPollOutcome::Completed(failed(
            WorktreeMutationError::Timeout,
            WorktreeMutationEffect::MayHaveChanged,
        ))),
    );
    assert!(
        matches!(fixture.settled(), Status::Failed { progress, .. } if progress.files.is_none())
    );
}

/// A Worker that ends takes its job with it, and the step begins again on the next one.
#[test]
fn an_operation_goes_on_with_the_worker_that_replaces_its_own() {
    let mut fixture = Fixture::new();
    fixture.start(create(&fixture));
    fixture.finish_job(checkout(false));
    fixture.finish_job(can_create());
    let started = fixture.receive();
    assert!(!repeated(&started));
    fixture.reply(
        &started,
        WorktreeMutationOutcome::Start(WorktreeMutationStartOutcome::Accepted),
    );
    let _poll = fixture.receive();
    fixture.replace_worker();
    let again = fixture.finish_job(failed(
        WorktreeMutationError::Timeout,
        WorktreeMutationEffect::MayHaveChanged,
    ));
    assert!(repeated(&again));
    assert!(matches!(fixture.settled(), Status::Failed { .. }));
}

#[test]
fn a_removal_names_what_is_in_use_and_gives_the_workspace_back() {
    let mut fixture = Fixture::new();
    fixture.start(remove(&fixture));
    fixture.finish_job(checkout(false));
    fixture.finish_job(failed(
        WorktreeMutationError::InUse(
            WorktreeEntryInUse::new(Some("target/app.exe".into()), Some("app.exe".into())).unwrap(),
        ),
        WorktreeMutationEffect::MayHaveChanged,
    ));
    // The checkout still stands, so its Workspace stays open.
    fixture.finish_job(checkout(false));
    let status = fixture.settled();
    assert!(
        matches!(&status, Status::Failed {
            reason: Failure::FileInUse { path: Some(path), program: Some(program) },
            progress,
            resumable: true,
        } if path == "target/app.exe" && program == "app.exe"
            && matches!(progress.workspace, WorktreeWorkspaceDisposition::Open { .. })),
        "{status:?}"
    );
}

/// A folder that lost its `.git` cannot name its repository, so the folders around it and the
/// other Workspaces of its Project are asked.
#[test]
fn a_removal_finds_the_repository_of_a_folder_git_does_not_know_from_inside() {
    let mut fixture = Fixture::new();
    let WorkbenchCommandOutcome::WorkspaceCreated { workspace_id, .. } = navigation(
        &fixture.service,
        50,
        WorkbenchAction::WorkspaceCreate {
            project_id: Some(fixture.project.clone()),
            label: WorkbenchLabel::parse("Main").unwrap(),
        },
    ) else {
        panic!("workspace")
    };
    accept_directory(&fixture.service, 51, &workspace_id, "C:/repo/sub");
    fixture.start(remove(&fixture));
    for (source, completion) in [
        (
            "C:/w",
            failed(
                WorktreeMutationError::InvalidRepository,
                WorktreeMutationEffect::None,
            ),
        ),
        (
            "C:/",
            failed(
                WorktreeMutationError::InvalidRepository,
                WorktreeMutationEffect::None,
            ),
        ),
        ("C:/repo/sub", checkout(false)),
    ] {
        let inspect = fixture.finish_job(completion);
        assert!(
            matches!(job(&inspect), (from, WorktreeMutation::InspectRemove { path })
            if from == source && path.as_str() == "C:/w")
        );
    }
    let remove = fixture.finish_job(removed());
    assert!(matches!(
        job(&remove),
        ("C:/repo", WorktreeMutation::Remove { .. })
    ));
    assert!(matches!(fixture.settled(), Status::Removed { .. }));
}

/// A Workspace whose removal failed for good is not stuck: the next removal carries on from the
/// Close the failed one left open, which only the newer of the two can finish.
#[test]
fn another_removal_carries_on_from_the_close_a_failed_one_left_open() {
    let mut fixture = Fixture::new();
    half_removed(&mut fixture);
    assert!(matches!(
        fixture.apply(Action::Start {
            operation_id: id(41),
            project_id: None,
            intent: remove(&fixture),
        }),
        Outcome::Available { attempt: 1, .. }
    ));
    assert!(matches!(
        fixture.settled(),
        Status::Failed {
            resumable: false,
            ..
        }
    ));
    fixture.finish_job(checkout(false));
    let remove = disposed_before_remove(&mut fixture, 0);
    complete_job(&mut fixture, &remove, removed());
    assert!(matches!(
        fixture.settled_operation(41),
        Status::Removed { .. }
    ));
    let deadline = Instant::now() + Duration::from_secs(3);
    while !snapshot(&fixture.service).navigation.workspaces.is_empty() {
        assert!(Instant::now() < deadline, "the Workspace goes with it");
        thread::sleep(Duration::from_millis(10));
    }
}
