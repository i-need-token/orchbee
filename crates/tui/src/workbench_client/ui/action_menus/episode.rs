//! The action-menu episode: the menu a person opened with its confirmation stage, the parents of an
//! open submenu, the observed geometry, and the sidebar worktree discovery that the open menu waits
//! on.
//!
//! This module is the episode's only writer. The UI composition evaluates availability and target
//! validity against the other owners, advances navigation, and drives the worktree lane.

// module-layer: state

use crate::action_menu::{
    ActionMenu, MenuAction, MenuAnchor, MenuInputContext, MenuTarget, MenuView, RetainedMenu,
};
use crate::tui_capabilities::Capabilities;
use crate::workbench_projection::{ClientContextLocation, ClientTab, MenuContextSource};
use crate::workbench_state::worktree_launch::Survey;
use crate::workbench_state::worktree_launch::addressed::AddressedWorktreeSource;
use crate::workbench_state::{PaneKey, PaneRef, WorkbenchClientState};
use orchbee_client_exchange::time::Instant;
use orchbee_client_server_protocol::Geometry;
use orchbee_workbench_protocol::{WorkbenchDirectoryPath, WorkbenchWorkspaceId};
mod discovery;
mod tab_source;
use discovery::Remembered;
pub(super) use discovery::{Answer, Discovery};
pub(super) use tab_source::TabResolverSource;

/// The Client facts a menu opened against; a changed origin retires an unconfirmed menu.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum Origin {
    Unavailable,
    Context(Box<ContextOrigin>),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct ContextOrigin {
    selected: Vec<ClientTab>,
    groups: Vec<orchbee_workbench_protocol::TabGroup>,
    session: orchbee_workbench_protocol::SessionId,
    location: ClientContextLocation,
    desired: Option<PaneKey>,
    focus: Option<PaneRef>,
    tab: Option<ClientTab>,
    source: Option<MenuContextSource>,
}

impl Origin {
    pub(super) fn capture(state: Option<&WorkbenchClientState>) -> Self {
        state.map_or(Self::Unavailable, |state| {
            Self::Context(Box::new(ContextOrigin {
                selected: state
                    .selected_tab_ids()
                    .iter()
                    .filter_map(|id| state.cache().tab_index(id))
                    .filter_map(|index| state.cache().tabs().get(index))
                    .cloned()
                    .collect(),
                groups: state.cache().groups().to_vec(),
                session: state.cache().session_id().clone(),
                location: state.cache().location().clone(),
                desired: state.desired().cloned(),
                focus: state.focus_pane_ref(),
                tab: state
                    .desired()
                    .and_then(|key| state.cache().tab_index(key.anchor().tab_id()))
                    .and_then(|i| state.cache().tabs().get(i))
                    .cloned(),
                source: state.cache().menu_context_source(state.cache().location()),
            }))
        })
    }
}

/// The subject a menu acts on, with the canonical facts that prove it unchanged.
#[derive(Clone)]
pub(super) enum Target {
    Global,
    Pane {
        pane: PaneRef,
        presentation: orchbee_workbench_protocol::TerminalPresentationId,
        source: MenuContextSource,
    },
    Tab {
        location: ClientContextLocation,
        tab: Box<ClientTab>,
        source: MenuContextSource,
        resolver: TabResolverSource,
    },
    Workspace {
        location: ClientContextLocation,
        source: MenuContextSource,
    },
    Project {
        project: Box<orchbee_workbench_protocol::Project>,
        context: Option<Box<ProjectContext>>,
    },
    MainTerminal {
        context: crate::client_context::ClientContextTarget,
        member: Box<crate::workbench_projection::ClientMemberTarget>,
    },
    /// One Agent row's Panel, which the menu focuses before a Rename or Close runs there.
    Agent {
        target: Box<crate::machine_agents::Target>,
    },
}

#[derive(Clone)]
pub(super) struct ProjectContext {
    pub(super) location: ClientContextLocation,
    pub(super) source: MenuContextSource,
}

pub(super) enum Stage {
    Open,
    Confirmed(Instant),
    Context {
        generation: u64,
        prepared: bool,
        deadline: Instant,
    },
    Tab {
        generation: u64,
        prepared: bool,
        deadline: Instant,
    },
    Wait(Origin, Instant),
    /// Waits until an Agent's Panel holds focus, whose origin the navigation itself changes.
    Reach(Instant),
    Offered(Origin, Instant),
}

impl Stage {
    pub(super) fn deadline(&self) -> Option<Instant> {
        match self {
            Self::Open => None,
            Self::Confirmed(deadline)
            | Self::Context { deadline, .. }
            | Self::Tab { deadline, .. }
            | Self::Wait(_, deadline)
            | Self::Reach(deadline)
            | Self::Offered(_, deadline) => Some(*deadline),
        }
    }
}

/// Refresh and attachment generations belong to separate monotonic domains.
#[derive(Clone, Copy, Eq, PartialEq)]
pub(in crate::workbench_client::ui) enum NavigationKey {
    Context(u64),
    Tab(u64),
}

/// A Change machine list's rows in the order it opened with, and whether a move is under way.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct MachineChoices {
    pub(super) rows: Vec<crate::machine_change::Row>,
    pub(super) moving: bool,
}

/// The open menu's subject, the origin it opened against, and its confirmation stage.
pub(super) struct Intent {
    capabilities: Capabilities,
    entry: MenuTarget,
    target: Target,
    origin: Origin,
    stage: Stage,
    zoomed: bool,
    pointer_released: bool,
    /// The Workspace that the menu's new work starts from; none where it starts none.
    work: Option<WorkbenchWorkspaceId>,
    project_choices: Option<Vec<orchbee_workbench_protocol::Project>>,
    machines: Option<MachineChoices>,
}

impl Intent {
    /// An open menu that captures its origin and zoom from `state`.
    pub(super) fn open(
        capabilities: Capabilities,
        entry: MenuTarget,
        target: Target,
        state: Option<&WorkbenchClientState>,
        pointer_released: bool,
        project_choices: Option<Vec<orchbee_workbench_protocol::Project>>,
    ) -> Self {
        Self {
            capabilities,
            entry,
            target,
            origin: Origin::capture(state),
            stage: Stage::Open,
            zoomed: state.is_some_and(WorkbenchClientState::zoom_active),
            pointer_released,
            work: None,
            project_choices,
            machines: None,
        }
    }

    /// The intent of a menu whose new work starts from `workspace`.
    pub(super) fn with_work(mut self, workspace: Option<WorkbenchWorkspaceId>) -> Self {
        self.work = workspace;
        self
    }

    pub(super) const fn work(&self) -> Option<&WorkbenchWorkspaceId> {
        self.work.as_ref()
    }

    /// The intent of a Change machine list, which acts on these rows by their place.
    pub(super) fn with_machines(mut self, machines: MachineChoices) -> Self {
        self.machines = Some(machines);
        self
    }

    pub(super) const fn machines(&self) -> Option<&MachineChoices> {
        self.machines.as_ref()
    }

    pub(super) const fn capabilities(&self) -> Capabilities {
        self.capabilities
    }

    pub(super) const fn entry(&self) -> &MenuTarget {
        &self.entry
    }

    pub(super) const fn target(&self) -> &Target {
        &self.target
    }

    pub(super) const fn origin(&self) -> &Origin {
        &self.origin
    }

    pub(super) const fn stage(&self) -> &Stage {
        &self.stage
    }

    pub(super) const fn zoomed(&self) -> bool {
        self.zoomed
    }

    pub(super) const fn pointer_released(&self) -> bool {
        self.pointer_released
    }

    pub(super) fn project_choices(&self) -> Option<&[orchbee_workbench_protocol::Project]> {
        self.project_choices.as_deref()
    }

    /// Whether the navigation that `navigation` names belongs to this intent.
    pub(super) fn owns_navigation(&self, navigation: NavigationKey) -> bool {
        matches!(
            (&self.stage, navigation),
            (Stage::Context { generation: owned, .. }, NavigationKey::Context(generation))
                | (Stage::Tab { generation: owned, .. }, NavigationKey::Tab(generation))
                if *owned == generation
        )
    }

    /// Whether this intent owns `navigation` and its candidate was prepared.
    pub(super) fn navigation_prepared(&self, navigation: NavigationKey) -> bool {
        matches!(
            (&self.stage, navigation),
            (
                Stage::Context { generation: owned, prepared: true, .. },
                NavigationKey::Context(generation)
            ) | (
                Stage::Tab { generation: owned, prepared: true, .. },
                NavigationKey::Tab(generation)
            ) if *owned == generation
        )
    }

    /// Moves a confirmed or waiting intent on; the composition chooses `next` from the confirmed
    /// action's subject and the navigation it started.
    pub(super) fn advance(&mut self, next: Stage) {
        self.stage = next;
    }
}

/// A menu beneath an open submenu, restored when the submenu returns.
pub(super) struct ParentMenu {
    pub(super) target: MenuTarget,
    pub(super) anchor: Option<MenuAnchor>,
    pub(super) selected: MenuAction,
    pub(super) query: Option<String>,
    /// The filter a Search parent opens on again; none for any other menu.
    pub(super) search: Option<crate::localization::SearchFilter>,
    /// The painted parent of a cascaded context submenu; a replaced page retains none.
    pub(super) retained: Option<RetainedMenu>,
}

#[derive(Default)]
pub(in crate::workbench_client::ui) struct MenuEpisode {
    pub(super) menu: ActionMenu,
    intent: Option<Intent>,
    geometry: Option<Geometry>,
    parents: Vec<ParentMenu>,
    discovery: Option<Discovery>,
    remembered: Remembered,
    /// Where the Workspace that the menu about to open starts from stands, while its sidebar row
    /// shows a branch or the repositories there.
    sidebar_git: Option<WorkbenchDirectoryPath>,
}

impl MenuEpisode {
    pub(super) fn view(&self) -> Option<MenuView<'_>> {
        self.intent.as_ref()?;
        self.menu.view().map(|mut menu| {
            menu.has_parent = !self.parents.is_empty();
            if let Some(parent) = self.parents.first() {
                menu.context_menu = parent.target.context_menu();
                menu.in_box = matches!(parent.target, MenuTarget::Global);
            }
            menu.opened_by = self.parents.last().map(|parent| &parent.selected);
            menu
        })
    }

    /// The painted parents of a cascade, root first; empty while a child replaces its parent.
    pub(super) fn cascade(&self) -> Vec<MenuView<'_>> {
        if self.intent.is_none() {
            return Vec::new();
        }
        self.parents
            .iter()
            .enumerate()
            .map(|(level, parent)| parent.retained.as_ref().map(|menu| menu.view(level > 0)))
            .collect::<Option<Vec<_>>>()
            .unwrap_or_default()
    }

    /// The target and anchor of the menu a person opened, beneath any submenu.
    pub(super) fn root(&self) -> Option<(&MenuTarget, Option<MenuAnchor>)> {
        self.intent.as_ref()?;
        match self.parents.first() {
            Some(parent) => Some((&parent.target, parent.anchor)),
            None => self.menu.view().map(|menu| (menu.source, menu.anchor)),
        }
    }

    pub(super) fn input_context(&self) -> Option<MenuInputContext> {
        let intent = self.intent.as_ref()?;
        let context = self.menu.input_context()?;
        Some(if matches!(intent.stage, Stage::Open) {
            context
        } else {
            context.recovery_only()
        })
    }

    pub(super) const fn intent(&self) -> Option<&Intent> {
        self.intent.as_ref()
    }

    /// Takes newer machine facts into an open Change machine list: what its rows say and whether
    /// they can be chosen, never their order; `moving` says a change of a level's machine is under
    /// way. True when the list needs a new draw.
    pub(super) fn refresh_machines(
        &mut self,
        facts: &crate::machine_change::Facts,
        moving: bool,
    ) -> bool {
        let Some(choices) = self
            .intent
            .as_mut()
            .and_then(|intent| intent.machines.as_mut())
        else {
            return false;
        };
        let before = choices.clone();
        for row in &mut choices.rows {
            row.refresh(facts);
        }
        choices.moving = moving;
        if *choices == before {
            return false;
        }
        let rows = choices.rows.clone();
        self.menu.set_machines(rows);
        // The caller refreshes availability, which reads the refreshed intent.
        true
    }

    /// The open menu for its own transitions, beside the episode facts its rows read.
    pub(super) fn menu_with_facts(
        &mut self,
    ) -> (&mut ActionMenu, Option<&Intent>, Option<&Discovery>) {
        (
            &mut self.menu,
            self.intent.as_ref(),
            self.discovery.as_ref(),
        )
    }

    /// Records the geometry a frame used; a change revokes the painted menu's activation proof.
    pub(super) fn observe_geometry(&mut self, geometry: Geometry) {
        if self
            .geometry
            .replace(geometry)
            .is_some_and(|old| old != geometry)
        {
            self.menu.not_presented();
        }
    }

    /// Adopts `latest` when no frame has reported geometry; reports whether geometry is known.
    pub(super) fn ensure_geometry(&mut self, latest: impl FnOnce() -> Option<Geometry>) -> bool {
        if self.geometry.is_none() {
            self.geometry = latest();
        }
        self.geometry.is_some()
    }

    /// Opens the episode of a menu whose rows are already published.
    pub(super) fn begin(&mut self, intent: Intent) {
        self.intent = Some(intent);
    }

    /// Closes the menu and everything the episode retained for it.
    pub(super) fn cancel(&mut self) {
        self.menu.cancel();
        self.intent = None;
        self.parents.clear();
        self.discovery = None;
    }

    /// Ends the episode after its menu closed.
    pub(super) fn end(&mut self) {
        self.intent = None;
        self.parents.clear();
        self.discovery = None;
    }

    /// Drops the intent while its menu is replaced by a parent or child page.
    pub(super) fn release_intent(&mut self) {
        self.intent = None;
    }

    /// Moves the intent out while the composition validates it against other owners.
    pub(super) fn take_intent(&mut self) -> Option<Intent> {
        self.intent.take()
    }

    /// Returns a validated intent; a menu that closed meanwhile keeps none.
    pub(super) fn restore_intent(&mut self, intent: Intent) {
        if self.menu.active() {
            self.intent = Some(intent);
        }
    }

    /// Confirms the open intent's candidate until `deadline`.
    pub(super) fn confirm(&mut self, deadline: Instant) {
        if let Some(intent) = &mut self.intent
            && matches!(intent.stage, Stage::Open)
        {
            intent.stage = Stage::Confirmed(deadline);
        }
    }

    /// Marks the owned navigation candidate prepared.
    pub(super) fn mark_navigation_prepared(&mut self) {
        if let Some(Intent {
            stage: Stage::Context { prepared, .. } | Stage::Tab { prepared, .. },
            ..
        }) = &mut self.intent
        {
            *prepared = true;
        }
    }

    /// Waits for the installed navigation to settle at `expected` before offering the action.
    pub(super) fn await_origin(&mut self, expected: Origin) {
        if let Some(intent) = &mut self.intent
            && let Some(deadline) = intent.stage.deadline()
        {
            intent.stage = Stage::Wait(expected, deadline);
        }
    }

    /// Names the open menu and the painted parents of its cascade `title`, which all address one
    /// Workspace; reports whether the menu needs a new draw.
    pub(super) fn set_workspace_title(&mut self, title: &str) -> bool {
        for parent in &mut self.parents {
            if let Some(retained) = &mut parent.retained {
                retained.set_title(title);
            }
        }
        self.menu.set_title(title)
    }

    /// Whether a submenu opened from the open menu goes on in the global menu's box: the global
    /// menu or Search is where the cascade started.
    pub(super) fn opens_in_box(&self) -> bool {
        self.parents.first().map_or_else(
            || {
                self.intent
                    .as_ref()
                    .is_some_and(|intent| matches!(intent.entry(), MenuTarget::Global))
            },
            |root| matches!(root.target, MenuTarget::Global),
        )
    }

    pub(super) fn push_parent(&mut self, parent: ParentMenu) {
        self.parents.push(parent);
    }

    pub(super) fn pop_parent(&mut self) -> Option<ParentMenu> {
        self.parents.pop()
    }

    pub(super) fn clear_parents(&mut self) {
        self.parents.clear();
    }

    pub(super) const fn discovery(&self) -> Option<&Discovery> {
        self.discovery.as_ref()
    }

    pub(super) fn clear_discovery(&mut self) {
        self.discovery = None;
    }

    pub(super) fn observe_sidebar_git(&mut self, directory: Option<WorkbenchDirectoryPath>) {
        self.sidebar_git = directory;
    }

    /// Begins to read what is in reach of `source`, keeping from before its first terminal moved
    /// only what still speaks for where it stands. The menu waits for the answer until `deadline`;
    /// one that only takes a `hint` from it waits where nothing known gives one.
    pub(super) fn begin_discovery(
        &mut self,
        source: AddressedWorktreeSource,
        deadline: Instant,
        hint: bool,
    ) {
        let known_git = self
            .sidebar_git
            .take()
            .is_some_and(|directory| source.stands_in() == Some(&directory))
            || self
                .discovery
                .take()
                .is_some_and(|discovery| discovery.known_git_for(&source));
        let earlier = self.remembered.recall(&source);
        let waits = !hint || (!known_git && earlier.is_none());
        self.discovery = Some(Discovery::begin(
            source,
            waits.then_some(deadline),
            known_git,
            earlier,
        ));
    }

    /// Gives up a discovery still pending at its deadline; reports whether it did.
    pub(super) fn expire_discovery(&mut self, now: Instant) -> bool {
        self.discovery
            .as_mut()
            .is_some_and(|discovery| discovery.expire(now))
    }

    /// The Workspace whose reach the open menu waits for.
    pub(in crate::workbench_client::ui) fn survey_wanted(
        &self,
    ) -> Option<&AddressedWorktreeSource> {
        self.discovery.as_ref()?.wanted()
    }

    /// Gives the discovery that waits for `source` what was found there, and remembers it for
    /// later menus. Reports whether there was one.
    pub(super) fn settle_discovery(
        &mut self,
        source: &AddressedWorktreeSource,
        answer: Answer,
    ) -> bool {
        self.remembered.keep(source, &answer);
        self.discovery
            .as_mut()
            .is_some_and(|discovery| discovery.settle(source, answer))
    }

    /// Follows the text typed into the open list of branches; reports whether other rows stand.
    pub(super) fn follow_branches(&mut self, now: Instant) -> bool {
        let Some(menu) = self.menu.view().filter(|menu| menu.source.lists_branches()) else {
            return false;
        };
        let text = menu.query.unwrap_or_default();
        self.discovery
            .as_mut()
            .is_some_and(|discovery| discovery.follow(text, now))
    }

    /// The text to ask the Server for more branches with, once the person paused.
    pub(in crate::workbench_client::ui) fn typed_wanted(
        &self,
        now: Instant,
    ) -> Option<(
        &AddressedWorktreeSource,
        &orchbee_workbench_protocol::WorktreeReference,
    )> {
        self.discovery.as_ref()?.typed_wanted(now)
    }

    /// When the typed text is asked about.
    pub(in crate::workbench_client::ui) fn typed_wake(&self) -> Option<Instant> {
        self.discovery.as_ref()?.typed_wake()
    }

    /// Takes the branches whose names hold `text`; `None` when nobody said which.
    pub(super) fn settle_typed(
        &mut self,
        source: &AddressedWorktreeSource,
        text: &orchbee_workbench_protocol::WorktreeReference,
        found: Option<Survey>,
    ) -> bool {
        self.discovery
            .as_mut()
            .is_some_and(|discovery| discovery.settle_typed(source, text, found))
    }

    #[cfg(test)]
    pub(super) fn parent_count(&self) -> usize {
        self.parents.len()
    }

    #[cfg(test)]
    pub(super) fn forget_geometry(&mut self) {
        self.geometry = None;
    }
}
