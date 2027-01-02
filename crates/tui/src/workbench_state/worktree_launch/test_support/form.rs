//! Drawn forms of a new branch, opened over the Workspace its Client shows.

use super::super::addressed::AddressedWorktreeSource;
use super::super::{Launcher, Origin, Survey, WorktreeSource, WorktreeToken};
use super::{canonical, cat_repository, discovery, path, survey};
use crate::workbench_projection::project_preferred_workspace;
use crate::workbench_state::OperationDeadlines;
use crate::workbench_state::test_support::ready_with_cache;
use orchbee_workbench_protocol::{Snapshot, SurveyedRepository};
use std::time::Instant;

/// The form in the repository `C:/repo`, over a Session with one Project.
pub(crate) fn drawn() -> (Launcher, Origin) {
    drawn_over(vec![cat_repository()], None)
}
/// The form over `repositories`, which the Start Agent picker opened where there is an `agent`.
pub(crate) fn drawn_over(
    repositories: Vec<SurveyedRepository>,
    agent: Option<&'static str>,
) -> (Launcher, Origin) {
    let snapshot = canonical(1, 1);
    let survey = survey(&snapshot, repositories);
    answered(&snapshot, survey, agent)
}
/// The form of a Server without `worktree-sets`, where the Workspace stands in `C:/repo`.
pub(crate) fn drawn_listed() -> (Launcher, Origin) {
    let snapshot = canonical(1, 1);
    answered(&snapshot, listed(&snapshot), None)
}
/// The checkouts of `C:/repo` as such a Server lists them for the Session's first Workspace.
pub(crate) fn listed(snapshot: &Snapshot) -> Survey {
    let workspace_id = snapshot.navigation.workspaces[0].workspace_id.clone();
    let addressed = AddressedWorktreeSource::capture(snapshot, &workspace_id).unwrap();
    let mut found = discovery();
    found.source.workspace_id = Some(workspace_id.clone());
    let source = WorktreeSource::WorkspaceDirectory {
        workspace_id,
        path: path("C:/repo"),
    };
    Survey::listed(addressed, source, found).unwrap()
}
fn answered(
    snapshot: &Snapshot,
    survey: Survey,
    agent: Option<&'static str>,
) -> (Launcher, Origin) {
    let preparation = ready_with_cache(project_preferred_workspace(snapshot).unwrap())
        .worktree_preparation(
            1,
            WorktreeToken(0),
            OperationDeadlines::from_sample(Instant::now()).unwrap(),
        )
        .unwrap()
        .starting(agent);
    let origin = preparation.origin.clone();
    let mut launcher = Launcher::default();
    assert!(launcher.open(preparation, None));
    let preparation = launcher.preparation().unwrap().clone();
    let source = WorktreeSource::Workspace {
        workspace_id: survey.addressed.workspace_id().clone(),
    };
    assert!(launcher.prepared(&preparation, Some(source)));
    let wanted = launcher.survey_wanted().unwrap().addressed.clone();
    assert!(launcher.surveyed(&wanted, Ok(survey)));
    launcher.draw(launcher.token());
    (launcher, origin)
}
