//! Surveys, drawn forms and confirmed plans that unit tests and the Workbench Client's worktree
//! lane tests start from.

#[cfg(test)]
pub(crate) mod form;
pub mod removal;

use super::addressed::AddressedWorktreeSource;
use super::{Confirmed, Discovery, Launcher, Origin, Plan, Survey};
use crate::workbench_projection::project_preferred_workspace;
use crate::workbench_state::test_support::{ready_with_cache, snapshot};
use orchbee_workbench_protocol::{
    Project, Snapshot, SurveyedCheckout, SurveyedRepository, WorkbenchDirectoryPath,
    WorkbenchProjectId, WorkbenchRequestId, WorktreeEntry, WorktreeEntryText, WorktreeQueryEntry,
    WorktreeQuerySource, WorktreeReference, repository_name,
};

/// The request id whose protocol spelling is `n`.
pub fn request(n: u128) -> WorkbenchRequestId {
    WorkbenchRequestId::parse(&format!("{n:032x}")).unwrap()
}
/// The directory path `s`.
pub fn path(s: &str) -> WorkbenchDirectoryPath {
    WorkbenchDirectoryPath::parse(s).unwrap()
}
/// The branch `s`.
pub fn branch(s: &str) -> WorktreeReference {
    WorktreeReference::parse(s).unwrap()
}
/// The repository whose main checkout is `root`, on `main`, and which the person stands in. Each of
/// its `linked` checkouts is a path and its branch.
pub fn repository(root: &str, linked: &[(&str, &str)]) -> SurveyedRepository {
    let checkout = |path: WorkbenchDirectoryPath, name: &str, linked: bool| SurveyedCheckout {
        path,
        branch: Some(branch(name)),
        linked,
        missing: false,
        workspaces: Vec::new(),
    };
    SurveyedRepository {
        name: repository_name(&path(root)).to_owned(),
        root: path(root),
        common_directory: path(&format!("{root}/.git")),
        checkout: Some(path(root)),
        base: branch("main"),
        checkouts: std::iter::once(checkout(path(root), "main", false))
            .chain(
                linked
                    .iter()
                    .map(|(place, name)| checkout(path(place), name, true)),
            )
            .collect(),
        branches: Vec::new(),
        more_branches: false,
    }
}
/// The repository `C:/repo` with the linked checkout `C:/trees/猫` of the branch `猫`.
pub fn cat_repository() -> SurveyedRepository {
    repository("C:/repo", &[("C:/trees/猫", "猫")])
}
/// The one-Tab Session at `revision` with `projects` Projects that share one label.
pub fn canonical(projects: usize, revision: u64) -> Snapshot {
    let mut snapshot = snapshot(1, revision, None);
    for n in 0..projects {
        snapshot.navigation.projects.push(Project {
            project_id: WorkbenchProjectId::parse(&format!("{:032x}", 70 + n)).unwrap(),
            label: "duplicate".into(),
        });
    }
    snapshot
}
/// The view of a Client that shows the Workspace `snapshot` prefers.
pub(crate) fn origin(snapshot: &Snapshot) -> Origin {
    ready_with_cache(project_preferred_workspace(snapshot).unwrap())
        .worktree_origin()
        .unwrap()
}
/// What the Server found around the Session's first Workspace; several repositories share the group
/// name `code`.
pub(crate) fn survey(snapshot: &Snapshot, repositories: Vec<SurveyedRepository>) -> Survey {
    let workspace = &snapshot.navigation.workspaces[0].workspace_id;
    let addressed = AddressedWorktreeSource::capture(snapshot, workspace).unwrap();
    let group = (repositories.len() > 1).then(|| "code".to_owned());
    Survey::found(addressed, group, repositories).unwrap()
}
/// Draws the launcher's form or question and confirms the operation it starts.
pub(crate) fn confirm(launcher: &mut Launcher, origin: &Origin) -> Option<Plan> {
    let token = launcher.token().unwrap();
    launcher.draw(Some(token));
    match launcher.confirm(token, request(90), origin)? {
        Confirmed::Start(plan) => Some(*plan),
        Confirmed::Enter(workspace) => panic!("nothing starts, it goes to {workspace:?}"),
    }
}
/// The surface of the checkout `C:/trees/猫`, chosen in the list of branches and not drawn yet.
pub(crate) fn chosen() -> Launcher {
    let snapshot = canonical(1, 1);
    let survey = survey(&snapshot, vec![cat_repository()]);
    let row = survey
        .branches()
        .into_iter()
        .find(|row| row.name() == "猫")
        .unwrap();
    let mut launcher = Launcher::default();
    assert!(launcher.open_existing(origin(&snapshot), &survey, &row, request(90)));
    launcher
}
/// That surface once its first frame sent the operation, with what it sent.
pub(crate) fn opening() -> (Launcher, Plan) {
    let mut launcher = chosen();
    launcher.draw(launcher.token());
    let plan = launcher.take_unsent().unwrap();
    (launcher, plan)
}
/// The plan that opens the checkout `C:/trees/猫`.
pub fn open_plan() -> Plan {
    opening().1
}
/// The checkouts of `C:/repo` as a Server without `worktree-sets` lists them: the main one and a
/// linked one.
pub fn discovery() -> Discovery {
    Discovery {
        worker: orchbee_workbench_protocol::WorkerId::parse(&format!("{:032x}", 1003)).unwrap(),
        source: WorktreeQuerySource {
            requested_path: path("C:/repo"),
            repository_root: path("C:/repo"),
            common_directory: path("C:/repo/.git"),
            checkout_path: path("C:/repo"),
            workspace_id: None,
        },
        entries: [("C:/repo", "main"), ("C:/trees/猫", "猫")]
            .into_iter()
            .enumerate()
            .map(|(n, (path, branch))| WorktreeQueryEntry {
                linked: n > 0,
                workspaces: Vec::new(),
                checkout: WorktreeEntry {
                    path: WorktreeEntryText::Utf8(path.into()),
                    head: Some("a".repeat(40)),
                    branch: Some(WorktreeEntryText::Utf8(format!("refs/heads/{branch}"))),
                    bare: false,
                    detached: false,
                    locked: false,
                    prunable: false,
                },
            })
            .collect(),
    }
}
