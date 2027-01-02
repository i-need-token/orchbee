//! The rows that start work, in every menu that has them: the Workspace they start from, which of
//! them stand there, the branches and folders their submenus list, and what choosing one of them
//! does. A row names a Workspace, a folder or a branch by its identity, never by its label.
use super::episode::Answer;
use super::{
    ClientContextLocation, Discovery, Intent, MenuAction, MenuContextSource, MenuEpisode,
    MenuTarget, MenuUnavailable, Stage, Target, WorkbenchClientState, WorkbenchClientUi,
    intent_availability, visible_unavailable,
};
use crate::action_menu::{MAXIMUM_BRANCH_ROWS, PROJECT_ACTIONS, START_ACTIONS, WORKSPACE_ACTIONS};
use crate::client_actions::ProjectFolder;
use crate::existing_branch::{BranchesNote, Opens};
use crate::tui_capabilities::Capability;
use crate::workbench_state::workspace_setup::quick::{QuickPlace, QuickWorkspaceRequest};
use crate::workbench_state::worktree_launch::addressed::AddressedWorktreeSource;
use crate::workbench_state::worktree_launch::{Removal, Survey, WorktreeNotice};
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{WorkbenchDirectoryPath, WorkbenchWorkspaceId, WorktreeReference};
use std::time::Duration;

#[cfg(test)]
mod tests;

/// How long an open menu waits to hear what is in reach of its Workspace.
const DISCOVERY_WINDOW: Duration = Duration::from_secs(10);

/// The Workspace that the work of a menu starts from; none for a menu that starts none, and where
/// there is no Workspace to start from.
pub(super) fn source(
    entry: &MenuTarget,
    state: &WorkbenchClientState,
) -> Option<WorkbenchWorkspaceId> {
    match entry {
        MenuTarget::Drawn { target, .. } => source(target, state),
        MenuTarget::Global | MenuTarget::Create(None) | MenuTarget::Branches(None) => {
            state.active_workspace().cloned()
        }
        MenuTarget::Project(project)
        | MenuTarget::Create(Some(project))
        | MenuTarget::Branches(Some(project))
        | MenuTarget::WorkspaceFolders(project) => state.project_source(project),
        MenuTarget::Workspace(ClientContextLocation::Workspace { workspace_id, .. })
        | MenuTarget::WorkspaceBranches(ClientContextLocation::Workspace {
            workspace_id, ..
        }) => Some(workspace_id.clone()),
        // A Workspace with worktrees of its own stays on its machine, which its list says.
        MenuTarget::Machines(level) if matches!(**level, MenuTarget::Workspace(_)) => {
            source(level, state)
        }
        _ => None,
    }
}

/// Has a menu of `entry` read what is in reach of `source`, unless what it knows serves that menu
/// too. The global menu and Search ask only where nothing says yet if a repository is there.
pub(super) fn discover(
    menus: &mut MenuEpisode,
    entry: &MenuTarget,
    source: &WorkbenchWorkspaceId,
    state: &WorkbenchClientState,
    now: Instant,
) {
    let Some(source) = AddressedWorktreeSource::capture(state.cache().canonical_snapshot(), source)
    else {
        menus.clear_discovery();
        return;
    };
    let hint = matches!(entry, MenuTarget::Global);
    if menus
        .discovery()
        .is_some_and(|discovery| discovery.serves(&source, !hint, now))
    {
        return;
    }
    let Some(deadline) = now.checked_add(DISCOVERY_WINDOW) else {
        menus.clear_discovery();
        return;
    };
    menus.begin_discovery(source, deadline, hint);
}

/// What the rows of one menu stand on.
pub(super) struct Work<'a> {
    /// Whether there is a Workspace to start from.
    sourced: bool,
    /// What is known to be in its reach.
    discovery: Option<&'a Discovery>,
    /// The folders that the menu's Project stands in, each on the machine of a Workspace there.
    folders: Vec<ProjectFolder>,
}

impl<'a> Work<'a> {
    pub(super) fn of(
        entry: &MenuTarget,
        source: Option<&WorkbenchWorkspaceId>,
        state: Option<&WorkbenchClientState>,
        discovery: Option<&'a Discovery>,
    ) -> Self {
        Self {
            sourced: source.is_some(),
            discovery: about(discovery, source),
            folders: folders(entry, state),
        }
    }

    fn git(&self) -> bool {
        self.discovery.is_some_and(Discovery::git_known)
    }

    fn stands_in_git(&self) -> bool {
        self.discovery.is_some_and(Discovery::stands_in_git)
    }

    fn survey(&self) -> Option<&Survey> {
        self.discovery?.recognized()
    }

    /// The rows of the menu `entry`; `base` is what it holds whatever it starts from.
    pub(super) fn rows(&self, entry: &MenuTarget, base: Vec<MenuAction>) -> Vec<MenuAction> {
        match entry {
            MenuTarget::Workspace(_) => base
                .into_iter()
                .filter(|action| match action {
                    // Others of its Project may stand in a repository where this one does not:
                    // their branches are the Project's menu's.
                    MenuAction::NewWorktree | MenuAction::OpenWorktree => self.stands_in_git(),
                    MenuAction::AddRepository => self.survey().is_some_and(Survey::takes_another),
                    // It comes last, so its late arrival leaves every row above it in place.
                    MenuAction::RemoveWorktree => {
                        self.survey().and_then(Removal::capture).is_some()
                    }
                    _ => true,
                })
                .collect(),
            MenuTarget::Create(project) => self.start_rows(project.is_some()),
            MenuTarget::Project(_) => self
                .start_rows(true)
                .into_iter()
                .chain(PROJECT_ACTIONS.iter().cloned())
                .collect(),
            MenuTarget::WorkspaceBranches(_) | MenuTarget::Branches(_) => self.branch_rows(),
            MenuTarget::WorkspaceFolders(_) => self
                .folders
                .iter()
                .cloned()
                .map(MenuAction::WorkspaceInFolder)
                .collect(),
            // While nothing is open there are two ways to start, which ask for no place.
            MenuTarget::Global if !self.sourced => base
                .into_iter()
                .filter(|action| {
                    !matches!(
                        action,
                        MenuAction::NewWorktree
                            | MenuAction::OpenWorktree
                            | MenuAction::WorkspaceAtDirectory
                    )
                })
                .collect(),
            _ => base,
        }
    }

    /// The rows that start work from the place in hand, or from a Project.
    fn start_rows(&self, project: bool) -> Vec<MenuAction> {
        START_ACTIONS
            .iter()
            .filter_map(|action| match action {
                MenuAction::NewProject if project => None,
                MenuAction::NewWorktree | MenuAction::OpenWorktree if !self.git() => None,
                // While nothing is open there are two ways to start, which ask for no place.
                MenuAction::WorkspaceAtDirectory if !project && !self.sourced => None,
                // A Project in several folders asks which of them it is.
                MenuAction::QuickWorkspace if project && self.folders.len() > 1 => {
                    Some(MenuAction::WorkspaceFolders)
                }
                action => Some(action.clone()),
            })
            .collect()
    }

    /// The branches that exist already, then what else there is to say of them.
    fn branch_rows(&self) -> Vec<MenuAction> {
        let Some(survey) = self.discovery.and_then(Discovery::listed) else {
            return vec![MenuAction::BranchesNote(
                match self.discovery.and_then(Discovery::shown) {
                    Some(Answer::Failed) => BranchesNote::Unavailable,
                    Some(Answer::NotGit) => BranchesNote::NotGit,
                    None if !self.sourced => BranchesNote::NotGit,
                    Some(Answer::Found(_)) | None => BranchesNote::Reading,
                },
            )];
        };
        let mut rows: Vec<_> = survey
            .branches()
            .into_iter()
            .take(MAXIMUM_BRANCH_ROWS - 1)
            .map(|branch| MenuAction::OpenBranch(Box::new(branch)))
            .collect();
        let note = if self.discovery.is_some_and(Discovery::searches) {
            Some(BranchesNote::Reading)
        } else if survey.more_branches() {
            Some(BranchesNote::More)
        } else {
            rows.is_empty().then_some(BranchesNote::Empty)
        };
        rows.extend(note.map(MenuAction::BranchesNote));
        rows
    }
}

/// What is known about `source`, and not about another Workspace.
fn about<'a>(
    discovery: Option<&'a Discovery>,
    source: Option<&WorkbenchWorkspaceId>,
) -> Option<&'a Discovery> {
    discovery.filter(|discovery| Some(discovery.source().workspace_id()) == source)
}

fn folders(entry: &MenuTarget, state: Option<&WorkbenchClientState>) -> Vec<ProjectFolder> {
    let (MenuTarget::Project(project)
    | MenuTarget::Create(Some(project))
    | MenuTarget::WorkspaceFolders(project)) = entry
    else {
        return Vec::new();
    };
    state
        .map(|state| {
            state
                .cache()
                .canonical_snapshot()
                .navigation
                .project_folders(project)
                .into_iter()
                .map(|(directory, path)| ProjectFolder {
                    path: path.clone(),
                    machine: directory.machine.clone(),
                })
                .collect()
        })
        .unwrap_or_default()
}

/// What each folder row among `actions` is called: its folder's name, or its whole path where two
/// folders on one machine share a name. On different machines the rows' machine marks tell them
/// apart.
pub(super) fn folder_names(actions: &[MenuAction]) -> Vec<(ProjectFolder, String)> {
    let base = |path: &WorkbenchDirectoryPath| {
        path.as_str()
            .trim_end_matches(['/', '\\'])
            .rsplit(['/', '\\'])
            .next()
            .filter(|name| !name.is_empty())
            .unwrap_or(path.as_str())
            .to_owned()
    };
    let folders: Vec<_> = actions
        .iter()
        .filter_map(|action| match action {
            MenuAction::WorkspaceInFolder(folder) => Some((folder, base(&folder.path))),
            _ => None,
        })
        .collect();
    folders
        .iter()
        .map(|(folder, name)| {
            let shared = folders
                .iter()
                .filter(|(other, known)| {
                    other.machine == folder.machine && known.eq_ignore_ascii_case(name)
                })
                .count()
                > 1;
            let name = if shared {
                folder.path.as_str()
            } else {
                name.as_str()
            };
            ((*folder).clone(), name.to_owned())
        })
        .collect()
}

pub(super) fn unavailable(
    intent: &Intent,
    discovery: Option<&Discovery>,
    action: &MenuAction,
) -> Option<MenuUnavailable> {
    let discovery = about(discovery, intent.work());
    match (intent.entry(), action) {
        (_, MenuAction::BranchesNote(_)) => Some(MenuUnavailable::NothingListed),
        // The global menu keeps its rows while it is open, and lists the two about branches once a
        // repository is known to be there.
        (MenuTarget::Global, MenuAction::NewWorktree | MenuAction::OpenWorktree) => {
            (!discovery.is_some_and(Discovery::git_known)).then_some(MenuUnavailable::OutsideGit)
        }
        // A Workspace in a worktree of its own stays with its repository; every row of its list
        // says so, and so does its Change machine row. Before Git answers they stay choosable, and
        // the change itself refuses a worktree.
        (MenuTarget::Machines(_), MenuAction::MoveToMachine(_))
        | (MenuTarget::Workspace(_), MenuAction::ChangeMachine) => discovery
            .and_then(Discovery::recognized)
            .and_then(Removal::capture)
            .map(|_| MenuUnavailable::WorktreeStays),
        _ => None,
    }
}

/// Whether `action` opens or removes worktrees, which one operation does at a time.
pub(super) fn worktree_row(action: &MenuAction) -> bool {
    match action {
        MenuAction::NewWorktree | MenuAction::AddRepository | MenuAction::RemoveWorktree => true,
        MenuAction::OpenBranch(branch) => !matches!(branch.opens, Opens::Workspace(_)),
        _ => false,
    }
}

pub(super) fn project_choices(
    state: &WorkbenchClientState,
    target: &Target,
) -> Option<(Vec<orchbee_workbench_protocol::Project>, Vec<MenuAction>)> {
    let Target::Workspace {
        source: MenuContextSource::Workspace { workspace, .. },
        ..
    } = target
    else {
        return None;
    };
    let projects: Vec<_> = state
        .cache()
        .canonical_snapshot()
        .navigation
        .ordered_projects()
        .ok()?
        .into_iter()
        .cloned()
        .collect();
    // The other Projects first, then a new Project and, for a member, leaving its Project.
    let mut actions: Vec<_> = projects
        .iter()
        .filter(|project| workspace.project_id.as_ref() != Some(&project.project_id))
        .map(|project| MenuAction::JoinWorkspaceProject(project.project_id.clone()))
        .collect();
    actions.push(MenuAction::CreateWorkspaceProject);
    if workspace.project_id.is_some() {
        actions.push(MenuAction::LeaveWorkspaceProject);
    }
    Some((projects, actions))
}

/// Whether two rows stand for the same branch, which a newer answer may open in another way.
fn same_branch(one: &MenuAction, other: &MenuAction) -> bool {
    matches!((one, other), (MenuAction::OpenBranch(one), MenuAction::OpenBranch(other))
        if one.name() == other.name())
}

impl WorkbenchClientUi {
    /// The Workspace that the work of the menu about to open starts from, whose sidebar row then
    /// says what it shows of Git there.
    pub fn menu_work_source(&self, entry: &MenuTarget) -> Option<WorkbenchWorkspaceId> {
        source(entry, self.state.as_ref()?)
    }

    /// The shell reports where the Workspace that the menu about to open starts from stands, while
    /// its sidebar row shows a branch or repositories there. The rows about branches then stand
    /// from the menu's first frame.
    pub fn observe_sidebar_git(&mut self, directory: Option<WorkbenchDirectoryPath>) {
        self.menus.observe_sidebar_git(directory);
    }

    pub(super) fn sidebar_worktree_source_current(&self) -> bool {
        self.menus.discovery().is_none_or(|discovery| {
            self.state.as_ref().is_some_and(|state| {
                discovery
                    .source()
                    .current(state.cache().canonical_snapshot())
            })
        })
    }

    /// Follows what an open menu knows of its Workspace's reach: where the first terminal stands,
    /// how long the menu waits, and what is typed into a list of branches. The survey reader asks.
    pub(in crate::workbench_client::ui) fn drive_sidebar_worktrees(&mut self) -> bool {
        if !self.action_menu_active() || self.menus.discovery().is_none() {
            return false;
        }
        if !self.sidebar_worktree_source_current() {
            self.fail_action_menu();
            return true;
        }
        let now = self.clock.now();
        let moved =
            self.menus
                .discovery()
                .zip(self.state.as_ref())
                .is_some_and(|(discovery, state)| {
                    !discovery
                        .source()
                        .unchanged(state.cache().canonical_snapshot())
                });
        if moved {
            let asks = self
                .menus
                .intent()
                .and_then(|intent| Some((intent.entry().clone(), intent.work()?.clone())));
            if let (Some((entry, work)), Some(state)) = (asks, self.state.as_ref()) {
                discover(&mut self.menus, &entry, &work, state, now);
            } else {
                // A submenu that starts no work waits for nothing.
                self.menus.clear_discovery();
            }
            self.recompose_sidebar_menu();
            return true;
        }
        let expired = self.menus.expire_discovery(now);
        let followed = self.menus.follow_branches(now);
        (expired || followed) && self.recompose_sidebar_menu()
    }

    /// Gives an open menu what was found in reach of `source`, which later menus remember.
    pub(in crate::workbench_client::ui) fn settle_sidebar_survey(
        &mut self,
        source: &AddressedWorktreeSource,
        found: &Result<Survey, WorktreeNotice>,
    ) -> bool {
        let answer = match found {
            Ok(survey) => Answer::Found(Box::new(survey.clone())),
            Err(WorktreeNotice::NotRepository) => Answer::NotGit,
            Err(_) => Answer::Failed,
        };
        self.menus.settle_discovery(source, answer) && self.recompose_sidebar_menu()
    }

    /// Gives an open list of branches those whose names hold `text`.
    pub(in crate::workbench_client::ui) fn settle_typed_branches(
        &mut self,
        source: &AddressedWorktreeSource,
        text: &WorktreeReference,
        found: Result<Survey, WorktreeNotice>,
    ) -> bool {
        self.menus.settle_typed(source, text, found.ok()) && self.recompose_sidebar_menu()
    }

    /// Brings the rows of the open menu to what is known now. Reports whether it needs a new draw.
    fn recompose_sidebar_menu(&mut self) -> bool {
        let Some(intent) = self
            .menus
            .intent()
            .filter(|intent| matches!(intent.stage(), Stage::Open))
        else {
            return false;
        };
        // The facts the menu opened with, read again, so no row leaves because Git answered.
        let facts = self.row_facts(intent.entry(), intent.target());
        let state = self.state.as_ref();
        let (menu, intent, discovery) = self.menus.menu_with_facts();
        let (Some(intent), Some(view)) = (intent, menu.view()) else {
            return false;
        };
        let base = match intent.entry() {
            // Start Agent ▸ was fixed when the menu opened and keeps its place.
            MenuTarget::Workspace(_) => Some(
                view.actions
                    .first()
                    .filter(|action| **action == MenuAction::WorkspaceAgents)
                    .into_iter()
                    .chain(WORKSPACE_ACTIONS)
                    .cloned()
                    .collect(),
            ),
            MenuTarget::Project(_)
            | MenuTarget::Create(_)
            | MenuTarget::WorkspaceBranches(_)
            | MenuTarget::Branches(_) => Some(Vec::new()),
            // Every other menu keeps its rows; what is known only says which of them can run.
            _ => None,
        };
        let mut changed = false;
        if let Some(base) = base {
            let rows: Vec<_> = Work::of(intent.entry(), intent.work(), state, discovery)
                .rows(intent.entry(), base)
                .into_iter()
                .filter(|action| {
                    !intent_availability(intent, state, discovery, action.clone(), facts)
                        .is_hidden()
                })
                .collect();
            changed = rows != view.actions;
            menu.set_actions(rows, same_branch);
        }
        if !menu.active() {
            self.menus.end();
            self.note_action_menu_unavailable();
            return true;
        }
        let refreshed = menu.refresh_availability(|action| {
            visible_unavailable(intent_availability(intent, state, discovery, action, facts))
        });
        changed | refreshed
    }

    /// Runs `action`, a row about worktrees, from `work`, the Workspace its menu starts from, on
    /// `found`, what the row stood on. Reports whether anything opened.
    pub(super) fn run_worktree_row(
        &mut self,
        work: &WorkbenchWorkspaceId,
        action: &MenuAction,
        found: Option<Survey>,
    ) -> bool {
        if self.modal_owns_input() || self.retirement_failure.is_some() {
            return false;
        }
        if *action == MenuAction::NewWorktree
            && self
                .state
                .as_ref()
                .is_some_and(|state| state.active_workspace() == Some(work))
        {
            // The focused Panel says where the work starts, and a refusal why, as for the key.
            let _disposition = self.request_worktree(None, found.map(Box::new));
            return true;
        }
        let Some(origin) = self
            .state
            .as_ref()
            .and_then(WorkbenchClientState::worktree_origin)
        else {
            return false;
        };
        let snapshot = origin.cache.canonical_snapshot();
        let Some(addressed) = AddressedWorktreeSource::capture(snapshot, work) else {
            return false;
        };
        let survey = found.map(|survey| survey.readdressed(&addressed));
        let now = self.clock.now();
        match (action, survey) {
            (MenuAction::NewWorktree, survey) => {
                self.worktrees.open_new_branch(snapshot, addressed, survey)
            }
            (MenuAction::AddRepository, Some(survey)) => {
                self.worktrees.open_addition(snapshot, survey)
            }
            (MenuAction::RemoveWorktree, Some(survey)) => {
                self.worktrees.ask_removal(snapshot, &survey, now)
            }
            (MenuAction::OpenBranch(branch), Some(survey)) => {
                self.open_branch(origin, &survey, branch)
            }
            _ => false,
        }
    }

    /// What a row that makes a Workspace at once, or asks for its folder, hands over: the Project
    /// that the Workspace joins and where it starts.
    pub(super) fn workspace_request(
        &self,
        intent: &Intent,
        action: &MenuAction,
    ) -> Option<QuickWorkspaceRequest> {
        let state = self.state.as_ref()?;
        let project = match intent.target() {
            Target::Project { project, .. } => Some(project.as_ref()),
            Target::Workspace {
                source: MenuContextSource::Workspace { workspace, .. },
                ..
            } => workspace.project_id.as_ref().and_then(|id| {
                let mut projects = state.cache().projects().iter();
                projects.find(|project| project.project_id == *id)
            }),
            _ => None,
        };
        let place = match action {
            MenuAction::WorkspaceInFolder(folder) => Some(QuickPlace::Folder(folder.clone())),
            _ => match intent.work() {
                // Beside the Workspace the person is in, the focused Panel says where.
                Some(work) => (state.active_workspace() != Some(work))
                    .then(|| QuickPlace::Beside(work.clone())),
                None => self.home_place(),
            },
        };
        QuickWorkspaceRequest::capture(state, project, place, intent.stage().deadline()?)
    }

    /// Goes to `workspace`, as its sidebar row does; the one the person is in stays.
    pub(in crate::workbench_client::ui) fn enter_workspace(
        &mut self,
        workspace: &WorkbenchWorkspaceId,
    ) -> bool {
        let Some(state) = self.state.as_ref() else {
            return false;
        };
        if state.active_workspace() != Some(workspace) {
            let position = state.display_navigation().iter().position(|entry| {
                matches!(&entry.location, ClientContextLocation::Workspace { workspace_id, .. }
                    if workspace_id == workspace)
            });
            if position
                .and_then(|position| self.select_context_at_generation(position))
                .is_none()
            {
                return false;
            }
        }
        self.workspace_entered = true;
        true
    }

    /// Whether work that a person started went to its Workspace since the last call.
    pub(in crate::workbench_client) const fn take_workspace_entered(&mut self) -> bool {
        std::mem::replace(&mut self.workspace_entered, false)
    }

    /// Whether this host can make and open worktrees at all.
    pub(super) fn makes_worktrees(&self) -> bool {
        self.capabilities.supports(Capability::Worktrees)
    }
}
