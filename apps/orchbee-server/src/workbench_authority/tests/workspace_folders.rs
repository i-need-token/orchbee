use super::*;
use orchbee_workbench_protocol::{WorkbenchDirectoryPath, WorkbenchMachineId, WorkbenchPlacement};
use serde_json::{Value, json};

fn path(value: &str) -> WorkbenchDirectoryPath {
    WorkbenchDirectoryPath::parse(value).unwrap()
}

/// A Workspace on this computer in `/srv/project`, outside any home, with its grant.
fn workspace() -> (WorkbenchAuthority, WorkbenchGrant, WorkbenchWorkspaceId) {
    let (mut authority, grant) = empty_authority();
    let grant = grant.with_directory_association();
    let created = submit(
        &mut authority,
        &grant,
        command(
            201,
            0,
            WorkbenchAction::WorkspaceCreate {
                project_id: None,
                label: WorkbenchLabel::parse("project").unwrap(),
            },
        ),
    );
    let WorkbenchCommandOutcome::WorkspaceCreated { workspace_id, .. } = created.outcome else {
        panic!("expected Workspace: {created:?}");
    };
    let associate = command(
        202,
        1,
        WorkbenchAction::WorkspacePrimaryDirectoryAccept {
            workspace_id: workspace_id.clone(),
            path: path("/srv/project"),
        },
    );
    let accepted = authority.accept_workspace_directory(Some(&grant), associate, local_worker());
    assert!(
        matches!(
            accepted.outcome,
            WorkbenchCommandOutcome::WorkspacePrimaryDirectoryAccepted { .. }
        ),
        "{accepted:?}"
    );
    (authority, grant, workspace_id)
}

fn local_worker() -> WorkerId {
    WorkerId::parse(&identity(800)).unwrap()
}

fn other_machine() -> WorkbenchPlacement {
    WorkbenchPlacement::Machine(WorkbenchMachineId::parse(&identity(900)).unwrap())
}

fn set_machine(
    authority: &WorkbenchAuthority,
    workspace_id: &WorkbenchWorkspaceId,
    machine: &WorkbenchPlacement,
) -> WorkbenchCommand {
    let revision = authority.snapshot().revision.value();
    command(
        300 + u128::from(revision),
        revision,
        WorkbenchAction::WorkspaceSetMachine {
            workspace_id: workspace_id.clone(),
            machine: machine.clone(),
        },
    )
}

/// The folder the Workspace last used on `machine`, as a change to it would offer.
fn last_folder(
    authority: &WorkbenchAuthority,
    grant: &WorkbenchGrant,
    workspace_id: &WorkbenchWorkspaceId,
    machine: &WorkbenchPlacement,
) -> Option<WorkbenchDirectoryPath> {
    let command = set_machine(authority, workspace_id, machine);
    let WorkspaceMachinePreflight::Change(change) =
        authority.preflight_workspace_machine(Some(grant), &command)
    else {
        panic!("expected a change");
    };
    change.last_folder
}

/// Moves the Workspace to `machine`, into the `folder` the machine was found to have.
fn move_to(
    authority: &mut WorkbenchAuthority,
    grant: &WorkbenchGrant,
    workspace_id: &WorkbenchWorkspaceId,
    machine: &WorkbenchPlacement,
    (worker_id, folder): (WorkerId, &str),
) {
    let command = set_machine(authority, workspace_id, machine);
    let directory = WorkspaceMachineDirectory {
        worker_id,
        path: path(folder),
    };
    let result = authority.set_workspace_machine(Some(grant), command, Some(directory));
    assert!(
        matches!(
            result.outcome,
            WorkbenchCommandOutcome::WorkspacePrimaryDirectoryAccepted { .. }
        ),
        "{result:?}"
    );
}

/// A Workspace moved to another machine and back finds the folder it left on each, and a
/// checkpoint keeps those folders as a strict list that a Session without them omits.
#[test]
fn a_workspace_moved_back_finds_the_folder_it_left_there_across_a_checkpoint() {
    let (mut authority, grant, workspace_id) = workspace();
    let node_worker = WorkerId::parse(&identity(901)).unwrap();
    let remote = other_machine();
    let local = WorkbenchPlacement::Local;
    // A Session whose Workspaces never changed machine writes what earlier builds read.
    let unmoved: Value =
        serde_json::from_slice(&authority.checkpoint(&local_worker()).unwrap()).unwrap();
    assert!(unmoved.get("workspaceFolders").is_none());

    assert_eq!(
        last_folder(&authority, &grant, &workspace_id, &remote),
        None
    );
    move_to(
        &mut authority,
        &grant,
        &workspace_id,
        &remote,
        (node_worker.clone(), "/home/me"),
    );
    assert_eq!(
        last_folder(&authority, &grant, &workspace_id, &local),
        Some(path("/srv/project"))
    );
    move_to(
        &mut authority,
        &grant,
        &workspace_id,
        &local,
        (local_worker(), "/srv/project"),
    );
    // The folder it uses now is no longer kept for this computer.
    assert_eq!(
        last_folder(&authority, &grant, &workspace_id, &remote),
        Some(path("/home/me"))
    );

    let encoded = authority.checkpoint(&local_worker()).unwrap();
    let document: Value = serde_json::from_slice(&encoded).unwrap();
    let row = json!({"workspaceId": workspace_id, "machine": identity(900), "path": "/home/me"});
    assert_eq!(document["workspaceFolders"], json!([row]));
    let restore = |document: &Value| {
        WorkbenchAuthority::from_checkpoint(
            &serde_json::to_vec(document).unwrap(),
            SessionId::parse(&identity(100)).unwrap(),
            &WorkerId::parse(&identity(802)).unwrap(),
        )
    };
    let restored = restore(&document).unwrap();
    assert_eq!(
        last_folder(&restored, &grant, &workspace_id, &remote),
        Some(path("/home/me"))
    );
    // An omitted list reads as empty.
    let mut omitted = document.clone();
    omitted.as_object_mut().unwrap().remove("workspaceFolders");
    let restored = restore(&omitted).unwrap();
    assert_eq!(last_folder(&restored, &grant, &workspace_id, &remote), None);
    // A present list is strict.
    let many: Vec<Value> = (0..1_025_u128)
        .map(|machine| json!({"workspaceId": workspace_id, "machine": identity(10_000 + machine), "path": "/srv"}))
        .collect();
    let invalid = WorkbenchCheckpointError::InvalidDocument;
    let refused = WorkbenchCheckpointError::InvalidWorkspaceFolder;
    for (list, error) in [
        (json!(null), invalid),
        (
            json!([{"workspaceId": workspace_id, "path": "relative"}]),
            invalid,
        ),
        (
            json!([{"workspaceId": workspace_id, "path": "/srv", "label": "x"}]),
            invalid,
        ),
        (json!([row, row]), refused),
        (
            json!([{"workspaceId": identity(999), "path": "/srv"}]),
            refused,
        ),
        (json!(many), refused),
    ] {
        let mut changed = document.clone();
        changed["workspaceFolders"] = list;
        assert_eq!(
            restore(&changed).err(),
            Some(error),
            "{}",
            changed["workspaceFolders"]
        );
    }
}
