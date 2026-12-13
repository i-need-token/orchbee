//! Sidebar composition projects exact typed organization choices, never labels as identity.
use super::episode::{Answer, DiscoveryState};
use super::{
    ClientContextLocation, Discovery, MenuAction, MenuContextSource, MenuTarget, RowFacts, Stage,
    Target, WorkbenchClientState, WorkbenchClientUi, intent_availability, visible_unavailable,
};
use crate::client_actions::ProjectFolder;
use crate::workbench_client::worktree_port::Action;
use crate::workbench_state::worktree_launch::addressed::SidebarWorktreeTarget;
use crate::workbench_state::worktree_launch::addressed::{
    AddressedWorktreeSource, SidebarDiscovery,
};
use crate::workbench_state::worktree_launch::{Removal, WorktreeNotice};

#[cfg(test)]
mod tests;

pub(super) fn target(
    entry: &MenuTarget,
    target: &Target,
    state: &WorkbenchClientState,
) -> Option<SidebarWorktreeTarget> {
    match (entry, target) {
        (MenuTarget::Global | MenuTarget::TabCreate(_) | MenuTarget::TabProfiles(_), _) => None,
        (_, Target::Project { project, .. }) => {
            Some(SidebarWorktreeTarget::Project(project.project_id.clone()))
        }
        (
            _,
            Target::Workspace {
                location: ClientContextLocation::Workspace { workspace_id, .. },
                ..
            },
        ) => Some(SidebarWorktreeTarget::Workspace(workspace_id.clone())),
        (MenuTarget::Create(None) | MenuTarget::CreationWorktrees(None), Target::Global) => {
            match state.cache().location() {
                ClientContextLocation::Workspace { workspace_id, .. } => {
                    Some(SidebarWorktreeTarget::Workspace(workspace_id.clone()))
                }
                _ => None,
            }
        }
        _ => None,
    }
}

fn belongs(entry: &MenuTarget, episode: &Discovery) -> bool {
    match (entry, &episode.source().target) {
        // Only a Workspace's own list waits on its Git answer.
        (MenuTarget::Machines(level), _) => {
            matches!(**level, MenuTarget::Workspace(_)) && belongs(level, episode)
        }
        (
            MenuTarget::WorkspaceCreation(project) | MenuTarget::CreationWorktrees(Some(project)),
            SidebarWorktreeTarget::Project(id),
        ) => project == id,
        (
            MenuTarget::Workspace(ClientContextLocation::Workspace { workspace_id, .. })
            | MenuTarget::WorkspaceWorktrees(ClientContextLocation::Workspace {
                workspace_id, ..
            }),
            SidebarWorktreeTarget::Workspace(id),
        ) => workspace_id == id,
        (
            MenuTarget::Project(project) | MenuTarget::Create(Some(project)),
            SidebarWorktreeTarget::Project(id),
        ) => project == id,
        (
            MenuTarget::Create(None) | MenuTarget::CreationWorktrees(None),
            SidebarWorktreeTarget::Workspace(_),
        ) => true,
        _ => false,
    }
}

/// Display text for folder and checkout rows, which name a path rather than an action.
pub(super) struct ChoiceLabels(Vec<(MenuAction, String)>);

impl ChoiceLabels {
    pub(super) fn new(actions: &[MenuAction], episode: Option<&Discovery>) -> Self {
        let folders: Vec<_> = actions
            .iter()
            .filter_map(|action| match action {
                MenuAction::WorkspaceInFolder(folder) => Some(folder),
                _ => None,
            })
            .collect();
        let base = |path: &orchbee_workbench_protocol::WorkbenchDirectoryPath| {
            path.as_str()
                .trim_end_matches(['/', '\\'])
                .rsplit(['/', '\\'])
                .next()
                .filter(|name| !name.is_empty())
                .unwrap_or(path.as_str())
                .to_owned()
        };
        let mut labels = Vec::new();
        for folder in &folders {
            let name = base(&folder.path);
            // A folder name shared on one machine is ambiguous, so those rows show their whole
            // path; on different machines the rows' machine marks tell them apart.
            let label = if folders
                .iter()
                .filter(|other| {
                    other.machine == folder.machine && base(&other.path).eq_ignore_ascii_case(&name)
                })
                .count()
                > 1
            {
                folder.path.as_str().to_owned()
            } else {
                name
            };
            labels.push((MenuAction::WorkspaceInFolder((*folder).clone()), label));
        }
        let entries = episode
            .and_then(Discovery::recognized)
            .map_or(&[][..], |ready| &ready.discovery.entries[..]);
        for action in actions {
            let MenuAction::OpenWorktreeAt(path) = action else {
                continue;
            };
            let branch = entries.iter().find_map(|entry| {
                let orchbee_workbench_protocol::WorktreeEntryText::Utf8(entry_path) =
                    &entry.checkout.path
                else {
                    return None;
                };
                if entry_path != path.as_str() {
                    return None;
                }
                match &entry.checkout.branch {
                    Some(orchbee_workbench_protocol::WorktreeEntryText::Utf8(branch)) => Some(
                        branch
                            .strip_prefix("refs/heads/")
                            .unwrap_or(branch)
                            .to_owned(),
                    ),
                    _ => None,
                }
            });
            labels.push((
                action.clone(),
                branch.unwrap_or_else(|| path.as_str().to_owned()),
            ));
        }
        Self(labels)
    }

    pub(super) fn label(&self, action: &MenuAction) -> Option<String> {
        self.0
            .iter()
            .find(|(candidate, _)| candidate == action)
            .map(|(_, label)| label.clone())
    }
}

fn checkout_actions(discovery: &SidebarDiscovery) -> Vec<MenuAction> {
    checkouts(discovery, |_| true)
}

/// A Workspace's Worktrees submenu lists every other openable checkout.
fn other_checkout_actions(discovery: &SidebarDiscovery) -> Vec<MenuAction> {
    checkouts(discovery, |entry| !discovery.own_checkout(entry))
}

fn checkouts(
    discovery: &SidebarDiscovery,
    keep: impl Fn(&orchbee_workbench_protocol::WorktreeQueryEntry) -> bool,
) -> Vec<MenuAction> {
    discovery
        .discovery
        .entries
        .iter()
        .filter(|entry| !entry.checkout.bare && keep(entry))
        .filter_map(|entry| {
            let orchbee_workbench_protocol::WorktreeEntryText::Utf8(path) = &entry.checkout.path
            else {
                return None;
            };
            Some(MenuAction::OpenWorktreeAt(
                orchbee_workbench_protocol::WorkbenchDirectoryPath::parse(path).ok()?,
            ))
        })
        .collect()
}

/// The folders a Project's creation menu offers: its Workspaces' current directories, each on the
/// machine of the Workspace that stands there.
pub(super) fn creation_folders(
    entry: &MenuTarget,
    state: Option<&WorkbenchClientState>,
) -> Vec<ProjectFolder> {
    let (MenuTarget::WorkspaceCreation(project) | MenuTarget::Create(Some(project))) = entry else {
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

pub(super) fn actions(
    entry: &MenuTarget,
    actions: Vec<MenuAction>,
    episode: Option<&Discovery>,
    folders: &[ProjectFolder],
    visible: impl Fn(&MenuAction) -> bool,
) -> Vec<MenuAction> {
    let episode = episode.filter(|episode| belongs(entry, episode));
    let ready = episode.and_then(Discovery::recognized);
    let outside_git = !episode.is_some_and(Discovery::git_known);
    // Worktrees ▸ and every row of its submenu are Git-only.
    let worktrees = (!outside_git).then_some(MenuAction::WorkspaceWorktrees);
    let actions = match entry {
        MenuTarget::Workspace(_) | MenuTarget::Project(_) => actions
            .into_iter()
            .filter(|action| !(outside_git && *action == MenuAction::WorkspaceWorktrees))
            .collect(),
        // New Worktree… leads; the checkouts follow once Git lists them. Removal is offered only
        // for a proven linked checkout and comes last, so its late arrival leaves every row above
        // it in place.
        MenuTarget::WorkspaceWorktrees(_) | MenuTarget::CreationWorktrees(_) if outside_git => {
            Vec::new()
        }
        MenuTarget::WorkspaceWorktrees(_) => {
            let mut actions = vec![MenuAction::NewWorktree];
            if let Some(ready) = ready {
                actions.extend(other_checkout_actions(ready));
                if Removal::capture(ready).is_some() {
                    actions.push(MenuAction::RemoveWorktree);
                }
            }
            actions
        }
        MenuTarget::CreationWorktrees(_) => {
            let mut actions = vec![MenuAction::NewWorktree];
            actions.extend(ready.map(checkout_actions).unwrap_or_default());
            actions
        }
        // A Project's New Workspace ▸ creates in its folders; its menu's Worktrees ▸ holds the
        // checkouts. A `+` menu has no such neighbour, so it leads with Worktrees ▸ itself.
        MenuTarget::WorkspaceCreation(_) | MenuTarget::Create(_) => {
            let project = !matches!(entry, MenuTarget::Create(None));
            let mut actions = vec![if project {
                MenuAction::QuickWorkspace
            } else {
                MenuAction::NewWorkspace
            }];
            actions.push(MenuAction::WorkspaceAtDirectory);
            if matches!(entry, MenuTarget::Create(_)) {
                actions.extend(worktrees);
            }
            if project {
                actions.extend(folders.iter().cloned().map(MenuAction::WorkspaceInFolder));
            }
            actions
        }
        _ => actions,
    };
    actions.into_iter().filter(visible).collect()
}

pub(super) fn unavailable(
    entry: &MenuTarget,
    episode: Option<&Discovery>,
    action: &MenuAction,
) -> Option<crate::action_menu::MenuUnavailable> {
    use crate::action_menu::MenuUnavailable;
    // A Workspace in a linked worktree stays with its repository; every row of its list says so,
    // and so does its Change machine row. Without Git's answer yet they stay choosable, and the
    // change itself refuses a worktree.
    let worktree_stays = |entry: &MenuTarget| {
        episode
            .filter(|episode| belongs(entry, episode))
            .and_then(Discovery::recognized)
            .is_some_and(|ready| Removal::capture(ready).is_some())
            .then_some(MenuUnavailable::WorktreeStays)
    };
    if matches!(action, MenuAction::MoveToMachine(_)) {
        return worktree_stays(entry);
    }
    if *action == MenuAction::ChangeMachine && matches!(entry, MenuTarget::Workspace(_)) {
        return worktree_stays(entry);
    }
    // Worktrees ▸ and New Worktree… wait for the addressed source's Git discovery. A checkout or
    // removal row exists only by an earlier answer, so one chosen while the Workspace leaves it, or
    // Git no longer answers, must not wait out the menu's deadline.
    let submenu = matches!(
        entry,
        MenuTarget::WorkspaceWorktrees(_) | MenuTarget::CreationWorktrees(_)
    );
    let waits = match action {
        MenuAction::WorkspaceWorktrees => matches!(
            entry,
            MenuTarget::Workspace(_) | MenuTarget::Project(_) | MenuTarget::Create(_)
        ),
        MenuAction::NewWorktree | MenuAction::OpenWorktreeAt(_) | MenuAction::RemoveWorktree => {
            submenu
        }
        _ => false,
    };
    if !waits {
        return None;
    }
    let Some(episode) = episode.filter(|episode| belongs(entry, episode)) else {
        return Some(MenuUnavailable::WorktreeUnavailable);
    };
    match episode.shown() {
        DiscoveryState::Ready(_) => None,
        // Git facts prove Worktrees ▸ and New Worktree…; the other rows depend on the checkout
        // list.
        DiscoveryState::Waiting | DiscoveryState::Querying => (!matches!(
            action,
            MenuAction::NewWorktree | MenuAction::WorkspaceWorktrees
        ) || !episode.known_git())
        .then_some(MenuUnavailable::WorktreeChecking),
        DiscoveryState::NotGit => Some(MenuUnavailable::NotGitRepository),
        DiscoveryState::Absent => Some(MenuUnavailable::WorktreeUnavailable),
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

impl WorkbenchClientUi {
    /// The shell reports where the sidebar row of the menu about to open stands, while that row
    /// shows a branch for it. The menu's New Worktree… then starts enabled instead of waiting.
    pub fn observe_sidebar_git(
        &mut self,
        directory: Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
    ) {
        self.menus.observe_sidebar_git(directory);
    }

    pub(super) fn prepare_sidebar_worktrees(&mut self) {
        let Some(intent) = self.menus.intent() else {
            return;
        };
        let Some(state) = self.state.as_ref() else {
            return;
        };
        let Some(target) = target(intent.entry(), intent.target(), state) else {
            return;
        };
        if self.menus.discovery().is_some_and(|episode| {
            episode.source().target == target
                && episode
                    .source()
                    .unchanged(state.cache().canonical_snapshot())
                && match episode.state() {
                    // Git's own answer for an unchanged source holds until the source changes.
                    DiscoveryState::Ready(_) | DiscoveryState::NotGit => true,
                    // A failure is no answer, so the next opening of the menu asks Git again.
                    DiscoveryState::Absent => false,
                    // A query still in flight is awaited until its own deadline.
                    DiscoveryState::Waiting | DiscoveryState::Querying => {
                        self.clock.now() < episode.deadline()
                    }
                }
        }) {
            return;
        }
        let Some(source) =
            AddressedWorktreeSource::capture(state.cache().canonical_snapshot(), &target)
        else {
            self.menus.clear_discovery();
            return;
        };
        if !self.menus.begin_discovery(source, || self.clock.now()) {
            return;
        }
        // Opening must publish the pending reason before its first paint or input snapshot.
        // Otherwise the first input revises availability and invalidates its own menu proof.
        self.recompose_sidebar_menu();
    }

    pub(super) fn sidebar_worktree_source_current(&self) -> bool {
        self.menus.discovery().is_none_or(|episode| {
            self.state
                .as_ref()
                .is_some_and(|state| episode.source().current(state.cache().canonical_snapshot()))
        })
    }

    pub(in crate::workbench_client::ui) fn drive_sidebar_worktrees(&mut self) -> bool {
        if !self.action_menu_active() || self.menus.discovery().is_none() {
            return false;
        }
        if !self.sidebar_worktree_source_current() {
            self.fail_action_menu();
            return true;
        }
        // The first terminal moved under the open menu: ask Git about where it stands now.
        if self.menus.discovery().is_some_and(|episode| {
            self.state.as_ref().is_some_and(|state| {
                !episode
                    .source()
                    .unchanged(state.cache().canonical_snapshot())
            })
        }) {
            self.prepare_sidebar_worktrees();
            return true;
        }
        if self.menus.expire_discovery(self.clock.now()) {
            return self.recompose_sidebar_menu();
        }
        let Some((id, source, deadline)) = self
            .menus
            .discovery()
            .filter(|episode| matches!(episode.state(), DiscoveryState::Waiting))
            .map(|episode| (episode.id(), episode.source().clone(), episode.deadline()))
        else {
            return false;
        };
        if self.issue_worktree_before(
            Action::SidebarQuery {
                episode: id,
                source: Box::new(source),
            },
            deadline,
        ) {
            self.menus.mark_discovery_querying();
        }
        false
    }

    pub(in crate::workbench_client::ui) fn settle_sidebar_worktrees(
        &mut self,
        id: u64,
        result: Result<Box<SidebarDiscovery>, WorktreeNotice>,
    ) {
        let state = self.state.as_ref();
        let answer = match result {
            Ok(found) => Answer::Found(found),
            Err(WorktreeNotice::NotRepository) => Answer::NotGit,
            Err(_) => Answer::Failed,
        };
        if self.menus.settle_discovery(
            id,
            answer,
            || self.clock.now(),
            |discovery| {
                state.is_some_and(|state| discovery.valid(state.cache().canonical_snapshot()))
            },
            |source| {
                state.is_some_and(|state| source.unchanged(state.cache().canonical_snapshot()))
            },
        ) {
            self.recompose_sidebar_menu();
        }
    }

    fn recompose_sidebar_menu(&mut self) -> bool {
        let state = self.state.as_ref();
        // Only Workspace, Project, and Create entries recompose here; none names a Pane, so the
        // Pane-only Copy selection row stays hidden.
        let facts = RowFacts {
            machine_placement: self.machine_placement_offered(),
            ..RowFacts::NONE
        };
        let (menu, intent, discovery) = self.menus.menu_with_facts();
        let Some(intent) = intent.filter(|intent| matches!(intent.stage(), Stage::Open)) else {
            return false;
        };
        // A Change machine list keeps its rows and their names; Git's answer only says whether a
        // worktree disables them.
        if matches!(intent.entry(), MenuTarget::Machines(_)) {
            return menu.refresh_availability(|action| {
                visible_unavailable(intent_availability(intent, state, discovery, action, facts))
            });
        }
        if !matches!(
            intent.entry(),
            MenuTarget::Workspace(_)
                | MenuTarget::WorkspaceWorktrees(_)
                | MenuTarget::CreationWorktrees(_)
                | MenuTarget::Project(_)
                | MenuTarget::Create(_)
                | MenuTarget::WorkspaceCreation(_)
        ) {
            return false;
        }
        let Some(view) = menu.view() else {
            return false;
        };
        // Rebuild Workspace and Project rows from their vocabulary: discovery may add back
        // Worktrees ▸ after a refusal omitted it. Availability still owns capability filtering.
        // Start Agent ▸ was fixed when the menu opened and keeps its place.
        let base = match intent.entry() {
            MenuTarget::Workspace(_) => view
                .actions
                .first()
                .filter(|action| **action == MenuAction::WorkspaceAgents)
                .into_iter()
                .chain(crate::action_menu::WORKSPACE_ACTIONS)
                .cloned()
                .collect(),
            MenuTarget::Project(_) => crate::action_menu::PROJECT_ACTIONS.to_vec(),
            _ => view.actions.to_vec(),
        };
        let folders = creation_folders(intent.entry(), state);
        let actions = actions(intent.entry(), base, discovery, &folders, |action| {
            !intent_availability(intent, state, discovery, action.clone(), facts).is_hidden()
        });
        let labels = ChoiceLabels::new(&actions, discovery);
        if actions == view.actions {
            menu.set_labels(|action| labels.label(&action));
            return menu.refresh_availability(|action| {
                visible_unavailable(intent_availability(intent, state, discovery, action, facts))
            });
        }
        if actions.is_empty() {
            self.fail_action_menu();
            return true;
        }
        let (entry, title, anchor, hidden, query) = (
            intent.entry().clone(),
            view.title.to_owned(),
            view.anchor,
            view.candidate_hidden,
            view.query.map(str::to_owned),
        );
        let selected = menu.selected_action();
        menu.cancel();
        if !menu.open_for(entry, title, actions, anchor) {
            self.fail_action_menu();
            return true;
        }
        // A search typed into a Worktrees submenu goes on over the rows Git's answer brings.
        menu.set_query(query.as_deref());
        menu.set_labels(|action| labels.label(&action));
        if hidden {
            menu.hide_candidate();
        } else if let Some(selected) = selected {
            menu.select_action(selected);
        }
        menu.refresh_availability(|action| {
            visible_unavailable(intent_availability(intent, state, discovery, action, facts))
        });
        true
    }

    pub(super) fn open_sidebar_worktree(
        &mut self,
        discovery: SidebarDiscovery,
        checkout: Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
    ) -> bool {
        if self.modal_owns_input() || self.retirement_failure.is_some() {
            return false;
        }
        let Some(origin) = self
            .state
            .as_ref()
            .and_then(WorkbenchClientState::worktree_origin)
        else {
            return false;
        };
        self.worktrees
            .open_sidebar(origin, discovery, checkout.as_ref())
    }

    pub(super) fn remove_sidebar_worktree(&mut self, discovery: SidebarDiscovery) -> bool {
        if self.modal_owns_input() || self.retirement_failure.is_some() {
            return false;
        }
        let Some(origin) = self
            .state
            .as_ref()
            .and_then(WorkbenchClientState::worktree_origin)
        else {
            return false;
        };
        self.worktrees.remove_sidebar(origin, discovery)
    }
}
