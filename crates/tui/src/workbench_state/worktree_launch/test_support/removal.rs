//! The question before a Workspace closes with its worktrees, and the removal it confirms.

use super::super::addressed::{self, AddressedWorktreeSource};
use super::super::{Launcher, Origin, Plan, Survey};
use super::{confirm, origin, path};
use orchbee_workbench_protocol::{
    SurveyedRepository, WorkbenchWorktreeOutcome, WorktreeGitEffect, WorktreeGitError,
    WorktreeGitStage, WorktreeOperationFailure, WorktreeOperationStatus, WorktreeProgress,
    WorktreeWorkspaceDisposition,
};

/// The question over the Workspace `Task 猫`, whose folder is the linked checkout `C:/trees/猫`,
/// with the Client's view and what the Server found there.
pub(crate) fn fixture() -> (Launcher, Origin, Survey) {
    let mut cat = super::cat_repository();
    cat.checkout = Some(path("C:/trees/猫"));
    asked("C:/trees/猫", vec![cat])
}
/// The question over that Workspace whose folder `C:/trees/feature` holds a worktree of `api` and
/// one of `web`, both on `feature`.
#[cfg(test)]
pub(crate) fn several() -> (Launcher, Origin, Survey) {
    let repositories = ["api", "web"]
        .map(|name| {
            let worktree = format!("C:/trees/feature/{name}");
            let mut repository =
                super::repository(&format!("C:/code/{name}"), &[(&worktree, "feature")]);
            repository.checkout = Some(path(&worktree));
            repository
        })
        .to_vec();
    asked("C:/trees/feature", repositories)
}
fn asked(directory: &str, repositories: Vec<SurveyedRepository>) -> (Launcher, Origin, Survey) {
    let mut snapshot = addressed::test_support::fixture();
    snapshot.navigation.directories[0].path = path(directory);
    snapshot.navigation.workspaces[1].label = "Task 猫".into();
    let workspace = addressed::test_support::workspace(80);
    let addressed = AddressedWorktreeSource::capture(&snapshot, &workspace).unwrap();
    let survey = Survey::found(addressed, None, repositories).unwrap();
    let mut launcher = Launcher::default();
    assert!(launcher.ask_removal(&snapshot, &survey));
    (launcher, origin(&snapshot), survey)
}
/// The confirmed plan that closes the Workspace `Task 猫` and removes its checkout.
pub fn plan() -> Plan {
    let (mut launcher, origin, _) = fixture();
    confirm(&mut launcher, &origin).unwrap()
}
/// Removal attempt `attempt`, refused because the checkout has uncommitted changes.
pub fn failure(attempt: u32, resumable: bool) -> WorkbenchWorktreeOutcome {
    WorkbenchWorktreeOutcome::Available {
        project_id: None,
        attempt,
        status: Box::new(WorktreeOperationStatus::Failed {
            reason: WorktreeOperationFailure::Git {
                stage: WorktreeGitStage::DirtyCheck,
                error: WorktreeGitError::Dirty,
                status: None,
                diagnostics: Vec::new(),
            },
            progress: WorktreeProgress {
                path: Some(path("C:/trees/猫")),
                checkout: None,
                workspace: WorktreeWorkspaceDisposition::Open {
                    workspace_id: addressed::test_support::workspace(80),
                },
                git_effect: WorktreeGitEffect::None,
                files: None,
                repository: None,
                restoration: None,
            },
            resumable,
        }),
    }
}
