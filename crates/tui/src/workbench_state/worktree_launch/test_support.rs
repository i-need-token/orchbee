//! Drawn worktree drafts, Sessions, and listings that unit tests and the Workbench Client's
//! worktree lane tests start from.

pub mod removal;

use super::{
    Discovery, Launcher, Origin, Plan, WorktreeMode, WorktreeSource, WorktreeToken, addressed,
};
use crate::localization::Locale;
use crate::workbench_projection::project_preferred_workspace;
use crate::workbench_state::OperationDeadlines;
use crate::workbench_state::test_support::{ready_with_cache, snapshot};
use orchbee_workbench_protocol::{
    Project, Snapshot, WorkbenchDirectoryPath, WorkbenchProjectId, WorkbenchRequestId,
    WorktreeEntry, WorktreeEntryText, WorktreeQueryEntry, WorktreeQuerySource,
};
use std::time::Instant;

/// The request id whose protocol spelling is `n`.
pub fn request(n: u128) -> WorkbenchRequestId {
    WorkbenchRequestId::parse(&format!("{n:032x}")).unwrap()
}
/// The directory path `s`.
pub fn path(s: &str) -> WorkbenchDirectoryPath {
    WorkbenchDirectoryPath::parse(s).unwrap()
}
/// A drawn `mode` draft over a Session with `projects` Projects, whose source lists `discovery`.
pub(crate) fn fixture(projects: usize, mode: WorktreeMode) -> (Launcher, Origin) {
    fixture_with_discovery(projects, mode, discovery())
}
/// A drawn `mode` draft over a Session with `projects` Projects, whose source lists `discovery`.
pub(crate) fn fixture_with_discovery(
    projects: usize,
    mode: WorktreeMode,
    discovery: Discovery,
) -> (Launcher, Origin) {
    fixture_starting(projects, mode, discovery, None)
}
/// A drawn draft whose preparation came from the Start Agent picker with `agent`.
pub(crate) fn fixture_starting(
    projects: usize,
    mode: WorktreeMode,
    discovery: Discovery,
    agent: Option<&'static str>,
) -> (Launcher, Origin) {
    let snapshot = canonical(projects, 1);
    let state = ready_with_cache(project_preferred_workspace(&snapshot).unwrap());
    let p = state
        .worktree_preparation(
            mode,
            1,
            WorktreeToken(0),
            OperationDeadlines::from_sample(Instant::now()).unwrap(),
        )
        .unwrap()
        .starting(agent);
    let origin = p.origin.clone();
    let mut launcher = Launcher::default();
    assert!(launcher.open(p));
    let p = launcher.preparation().unwrap().clone();
    let source = WorktreeSource::Directory {
        path: path("C:/repo"),
    };
    assert!(launcher.prepared(&p, Some(source)));
    let token = launcher.token().unwrap();
    assert!(launcher.discovered(token, Ok(discovery)));
    let token = launcher.token().unwrap();
    launcher.draw(Some(token));
    (launcher, origin)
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
/// The worktrees of `C:/repo`: its main checkout and one linked checkout on the same branch.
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
        configured_root: None,
        entries: ["C:/repo", "C:/trees/猫"]
            .into_iter()
            .enumerate()
            .map(|(n, p)| WorktreeQueryEntry {
                linked: n > 0,
                workspaces: Vec::new(),
                checkout: WorktreeEntry {
                    path: WorktreeEntryText::Utf8(p.into()),
                    head: Some("a".repeat(40)),
                    branch: Some(WorktreeEntryText::Utf8("refs/heads/same".into())),
                    bare: false,
                    detached: false,
                    locked: false,
                    prunable: false,
                },
            })
            .collect(),
    }
}
/// Draws the launcher's draft and confirms it from `origin` in English.
pub(crate) fn confirm(l: &mut Launcher, origin: &Origin) -> Option<Plan> {
    let token = l.token().unwrap();
    l.draw(Some(token));
    l.confirm(token, request(90), origin, Locale::EnUs)
}
/// The confirmed plan that opens a checkout from a one-Project draft.
pub fn open_plan() -> Plan {
    let (mut l, o) = fixture(1, WorktreeMode::Open);
    confirm(&mut l, &o).unwrap()
}
/// The origin and discovery of a worktree started from the sidebar's first Project.
pub fn sidebar_fixture() -> (Origin, addressed::SidebarDiscovery) {
    let snapshot = addressed::test_support::fixture();
    let state = ready_with_cache(project_preferred_workspace(&snapshot).unwrap());
    let origin = state.worktree_origin().unwrap();
    let addressed = addressed::AddressedWorktreeSource::capture(
        &snapshot,
        &addressed::SidebarWorktreeTarget::Project(
            snapshot.navigation.projects[0].project_id.clone(),
        ),
    )
    .unwrap();
    let mut discovery = discovery();
    discovery.worker = addressed.primary.as_ref().unwrap().worker_id().clone();
    let sidebar = addressed::SidebarDiscovery {
        addressed,
        observed: Some(path("C:/repo")),
        source: WorktreeSource::Directory {
            path: path("C:/repo"),
        },
        discovery,
    };
    assert!(sidebar.valid(&snapshot));
    (origin, sidebar)
}
/// The confirmed plan that opens `C:/trees/猫` for the sidebar's first Project.
pub fn sidebar_open_plan() -> Plan {
    let (origin, sidebar) = sidebar_fixture();
    let mut launcher = Launcher::default();
    assert!(launcher.open_sidebar(
        origin.clone(),
        sidebar,
        WorktreeMode::Open,
        Some(&path("C:/trees/猫"))
    ));
    confirm(&mut launcher, &origin).unwrap()
}
