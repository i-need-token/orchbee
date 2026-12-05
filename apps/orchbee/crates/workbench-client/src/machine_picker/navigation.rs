//! Sidebar hierarchy and keyboard focus over the Picker's existing canonical rows.
use super::{
    Choice, ClientContextTarget, Context, KeyCode, KeyEvent, KeyKind, Modifiers, Picker, Row,
    Selection,
};
use crate::client_view::{Binding, KeyLabelGlyphs, LabelStyle, format_binding_with_glyphs};
use crate::machine_agents::Row as Agent;
use crate::workbench_projection::ClientContextLocation;
use orchbee_workbench_protocol::{SessionId, WorkbenchProjectId};
use std::sync::Arc;

mod agent_groups;
pub(crate) use agent_groups::{PanelAgents, main_label};

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum SidebarTarget {
    Project {
        machine: Choice,
        session_id: SessionId,
        project_id: WorkbenchProjectId,
    },
    /// The heading over one Session's Workspaces outside any Project; it folds but never activates.
    Recents {
        machine: Choice,
        session_id: SessionId,
    },
    Context {
        machine: Choice,
        target: ClientContextTarget,
    },
    Agent {
        machine: Choice,
        target: Box<crate::machine_agents::checkpoint::Target>,
    },
    MainTerminal {
        machine: Choice,
        context: ClientContextTarget,
        member: Box<crate::workbench_projection::ClientMemberTarget>,
    },
}
impl SidebarTarget {
    pub(crate) fn machine(&self) -> &Choice {
        match self {
            Self::Project { machine, .. }
            | Self::Recents { machine, .. }
            | Self::Context { machine, .. }
            | Self::Agent { machine, .. }
            | Self::MainTerminal { machine, .. } => machine,
        }
    }
    pub(crate) fn session_id(&self) -> &SessionId {
        match self {
            Self::Project { session_id, .. } | Self::Recents { session_id, .. } => session_id,
            Self::Context { target, .. }
            | Self::MainTerminal {
                context: target, ..
            } => &target.session_id,
            Self::Agent { target, .. } => &target.context.session_id,
        }
    }

    pub(crate) fn selected_terminal(selected: &Selection) -> Option<Self> {
        use crate::startup_directory::ClientStartupTarget;
        let machine = selected.machine.clone();
        match selected.context.as_ref()? {
            ClientStartupTarget::Agent(target) => Some(Self::Agent {
                machine,
                target: target.clone(),
            }),
            ClientStartupTarget::MainTerminal(context, member) => Some(Self::MainTerminal {
                machine,
                context: context.clone(),
                member: member.clone(),
            }),
            _ => None,
        }
    }

    pub(crate) fn terminal_context(&self) -> Option<&ClientContextTarget> {
        match self {
            Self::Agent { target, .. } => Some(&target.context),
            Self::MainTerminal { context, .. } => Some(context),
            _ => None,
        }
    }

    /// Project and Recents headings group rows; they fold and never become current.
    pub(crate) const fn is_group(&self) -> bool {
        matches!(self, Self::Project { .. } | Self::Recents { .. })
    }

    pub(crate) fn selection(&self) -> Option<Selection> {
        match self {
            Self::Project { .. } | Self::Recents { .. } => None,
            Self::Context { machine, target } => Some(Selection {
                machine: machine.clone(),
                context: Some(target.clone().into()),
            }),
            Self::MainTerminal {
                machine,
                context,
                member,
            } => Some(Selection {
                machine: machine.clone(),
                context: Some(crate::startup_directory::ClientStartupTarget::MainTerminal(
                    context.clone(),
                    member.clone(),
                )),
            }),
            Self::Agent { machine, target } => Some(Selection {
                machine: machine.clone(),
                context: Some(crate::startup_directory::ClientStartupTarget::Agent(
                    target.clone(),
                )),
            }),
        }
    }
}

/// An action associated with a painted Sidebar row; Menu is a secondary-button
/// and keyboard capability, without a separate visible control extent.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SidebarPart {
    Primary,
    Disclosure,
    Menu,
    Create,
    /// Pointer-revealed close request for one exact Workspace.
    Close,
    /// One Agent's state glyph on its folded Workspace's status line, which opens that Agent.
    Status,
    /// The `@machine` mark of a row, or of a simple Workspace's main terminal, which opens that
    /// level's Change machine list wherever its menu offers one.
    Mark,
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct SidebarCatalogRow {
    target: SidebarTarget,
    parent: Option<SidebarTarget>,
    disclosure: bool,
    menu: bool,
    create: bool,
    close: bool,
    /// The Agents a folded Workspace's status line shows, in an order no state change moves.
    status: Vec<SidebarTarget>,
    simple_main: Option<SidebarTarget>,
}

/// Value-semantic action projection for one successfully painted Sidebar frame.
///
/// Presentation-only labels, statuses, theme roles, keyboard focus, pointer state and scroll
/// position are deliberately absent. Topology and action eligibility remain so an armed frame is
/// retired when its semantic catalog changes.
#[derive(Clone, Debug, Eq, PartialEq)]
struct SidebarCatalog {
    admitted: bool,
    settings_admitted: bool,
    rows: Vec<SidebarCatalogRow>,
}

impl SidebarCatalog {
    fn has_part(&self, target: &SidebarTarget, part: SidebarPart) -> bool {
        self.rows.iter().any(|row| match part {
            // A status glyph belongs to its Workspace's row and names one of its Agents.
            SidebarPart::Status => row.status.contains(target),
            SidebarPart::Primary => {
                row.target == *target || row.simple_main.as_ref() == Some(target)
            }
            SidebarPart::Disclosure => row.target == *target && row.disclosure,
            SidebarPart::Menu | SidebarPart::Mark => {
                row.menu && (row.target == *target || row.simple_main.as_ref() == Some(target))
            }
            SidebarPart::Create => row.target == *target && row.create,
            SidebarPart::Close => row.target == *target && row.close,
        })
    }

    fn admits(&self, target: &SidebarTarget, part: SidebarPart) -> bool {
        self.admitted && self.has_part(target, part)
    }
}

/// One immutable Sidebar source shared by every target painted in the same frame.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct SidebarSource(Arc<SidebarCatalog>);

impl SidebarSource {
    /// The sidebar and native snapshot arrive through separate read lanes. A current
    /// native revision alone cannot authorize a drag against older grouping/order.
    pub(crate) fn matches_navigation(
        &self,
        machine: &Choice,
        session: &SessionId,
        navigation: &orchbee_workbench_protocol::Navigation,
    ) -> bool {
        let rows = self
            .0
            .rows
            .iter()
            .filter(|row| row.target.machine() == machine && row.target.session_id() == session)
            .collect::<Vec<_>>();
        let projects = rows
            .iter()
            .filter_map(|row| match &row.target {
                SidebarTarget::Project { project_id, .. } => Some(project_id),
                _ => None,
            })
            .collect::<Vec<_>>();
        let Ok(ordered) = navigation.ordered_projects() else {
            return false;
        };
        if projects
            != ordered
                .iter()
                .map(|project| &project.project_id)
                .collect::<Vec<_>>()
        {
            return false;
        }
        let workspaces = navigation
            .workspaces
            .iter()
            .map(|workspace| (&workspace.workspace_id, workspace))
            .collect::<std::collections::HashMap<_, _>>();
        let mut shown = std::collections::HashMap::<
            Option<&WorkbenchProjectId>,
            Vec<&orchbee_workbench_protocol::WorkbenchWorkspaceId>,
        >::new();
        for row in &rows {
            if let SidebarTarget::Context { target, .. } = &row.target
                && let ClientContextLocation::Workspace { workspace_id, .. } = &target.location
            {
                let Some(workspace) = workspaces.get(workspace_id) else {
                    return false;
                };
                shown
                    .entry(workspace.project_id.as_ref())
                    .or_default()
                    .push(workspace_id);
            }
        }
        let visible = shown
            .values()
            .flatten()
            .copied()
            .collect::<std::collections::HashSet<_>>();
        let Ok(ordered) = navigation.ordered_workspaces() else {
            return false;
        };
        let mut expected = std::collections::HashMap::<
            Option<&WorkbenchProjectId>,
            Vec<&orchbee_workbench_protocol::WorkbenchWorkspaceId>,
        >::new();
        for (_, workspace) in ordered {
            if visible.contains(&workspace.workspace_id) {
                expected
                    .entry(workspace.project_id.as_ref())
                    .or_default()
                    .push(&workspace.workspace_id);
            }
        }
        if shown != expected {
            return false;
        }
        rows.into_iter().all(|row| match &row.target {
            SidebarTarget::Context { target, .. } => match &target.location {
                ClientContextLocation::NoWorkspace => false,
                ClientContextLocation::Workspace {
                    workspace_id,
                    terminal_context_id,
                } => workspaces.get(workspace_id).is_some_and(|workspace| {
                    &workspace.terminal_context_id == terminal_context_id
                        && match (&row.parent, &workspace.project_id) {
                            (
                                Some(SidebarTarget::Recents {
                                    machine: parent_machine,
                                    session_id: parent_session,
                                }),
                                None,
                            ) => parent_machine == machine && parent_session == session,
                            (
                                Some(SidebarTarget::Project {
                                    machine: parent_machine,
                                    session_id: parent_session,
                                    project_id: parent,
                                }),
                                Some(project),
                            ) => {
                                parent_machine == machine
                                    && parent_session == session
                                    && parent == project
                            }
                            _ => false,
                        }
                }),
            },
            SidebarTarget::Project { .. }
            | SidebarTarget::Recents { .. }
            | SidebarTarget::Agent { .. }
            | SidebarTarget::MainTerminal { .. } => true,
        })
    }

    /// Returns whether this exact semantic catalog contains one row part.
    ///
    /// Layout preflight and painting use the same answer so rows reserve
    /// auxiliary cells only for controls that semantically exist. Transient
    /// surface admission remains independent and cannot move row geometry.
    pub(crate) fn has_part(&self, target: &SidebarTarget, part: SidebarPart) -> bool {
        self.0.has_part(target, part)
    }

    pub(crate) fn drawn(
        &self,
        target: SidebarTarget,
        part: SidebarPart,
        window: SidebarWindow,
    ) -> Option<DrawnSidebarTarget> {
        self.0.admits(&target, part).then(|| DrawnSidebarTarget {
            source: self.clone(),
            target,
            part,
            window,
        })
    }
}

/// Row window of one painted Sidebar or Picker list.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct SidebarWindow {
    pub(crate) top: usize,
    pub(crate) capacity: usize,
    pub(crate) total: usize,
    pub(crate) maximum: usize,
    /// An inert provisional row participates in geometry, but owns no canonical identity.
    pub(crate) insertion: Option<usize>,
}
impl SidebarWindow {
    pub(crate) fn end(self) -> usize {
        self.top.saturating_add(self.capacity).min(self.total)
    }
}

/// Exact semantic target and window geometry admitted by one Sidebar frame.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DrawnSidebarTarget {
    source: SidebarSource,
    target: SidebarTarget,
    part: SidebarPart,
    window: SidebarWindow,
}

/// Stable identity of a fixed action on the painted Sidebar surface.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SidebarFixedAction {
    NewWorkspace,
    Search,
    Settings,
}

/// A fixed Sidebar action bound to the same immutable source as the tree frame.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DrawnSidebarFixedTarget {
    source: SidebarSource,
    action: SidebarFixedAction,
    scope: Option<Selection>,
}

impl DrawnSidebarFixedTarget {
    pub(crate) const fn action(&self) -> SidebarFixedAction {
        self.action
    }
}

/// Existing effect selected by a live, exact fixed-action release.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SidebarFixedActivation {
    NewWorkspace,
    Search,
    Settings,
}

impl DrawnSidebarTarget {
    pub(crate) const fn part(&self) -> SidebarPart {
        self.part
    }

    pub(crate) fn target(&self) -> &SidebarTarget {
        &self.target
    }

    pub(crate) const fn window(&self) -> SidebarWindow {
        self.window
    }

    pub(crate) fn selection(&self) -> Option<Selection> {
        self.target.selection()
    }

    /// What a press on the row opens: a simple Workspace's row stands for its main terminal.
    pub(crate) fn opened_target(&self) -> &SidebarTarget {
        self.source
            .0
            .rows
            .iter()
            .find(|row| row.target == self.target)
            .and_then(|row| row.simple_main.as_ref())
            .unwrap_or(&self.target)
    }

    pub(crate) fn status_owner(&self) -> Option<&SidebarTarget> {
        self.source
            .0
            .rows
            .iter()
            .find(|row| row.status.contains(&self.target))
            .map(|row| &row.target)
    }
}

/// Existing Picker transition selected by an accepted ordinary row release.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum SidebarActivation {
    /// Folds or opens a Project or Recents heading.
    ToggleGroup(SidebarTarget),
    ToggleContext(SidebarTarget),
    ToggleMain(SidebarTarget),
    Activate(Selection),
    CloseWorkspace(orchbee_workbench_protocol::WorkbenchWorkspaceId),
}

pub(crate) enum SidebarRow<'a> {
    Project {
        machine: &'a Choice,
        session_id: &'a SessionId,
        project_id: &'a WorkbenchProjectId,
        label: &'a str,
    },
    Recents {
        machine: &'a Choice,
        session_id: &'a SessionId,
    },
    Context {
        row: &'a Row,
        has_agents: bool,
    },
    Agent {
        machine: &'a Choice,
        agent: &'a Agent,
    },
    MainTerminal {
        machine: &'a Choice,
        child: &'a Agent,
    },
}
impl<'a> SidebarRow<'a> {
    pub(crate) const fn is_terminal(&self) -> bool {
        matches!(self, Self::Agent { .. } | Self::MainTerminal { .. })
    }

    pub(crate) fn agent(&self) -> Option<&'a Agent> {
        match self {
            Self::Agent { agent, .. } => Some(agent),
            _ => None,
        }
    }

    pub(crate) fn plain_main(&self) -> Option<&'a crate::machine_agents::checkpoint::MainTerminal> {
        match self {
            Self::MainTerminal { child, .. } => child.primary.as_deref(),
            _ => None,
        }
    }

    pub(crate) fn target(&self) -> SidebarTarget {
        match self {
            Self::Project {
                machine,
                session_id,
                project_id,
                ..
            } => SidebarTarget::Project {
                machine: (*machine).clone(),
                session_id: (*session_id).clone(),
                project_id: (*project_id).clone(),
            },
            Self::Recents {
                machine,
                session_id,
            } => SidebarTarget::Recents {
                machine: (*machine).clone(),
                session_id: (*session_id).clone(),
            },
            Self::Context { row, .. } => row
                .sidebar_target()
                .expect("a sidebar Context row has its canonical target"),
            Self::Agent { machine, agent } => SidebarTarget::Agent {
                machine: (*machine).clone(),
                target: Box::new(agent.target.clone()),
            },
            Self::MainTerminal { machine, child } => agent_groups::main_target(machine, child)
                .expect("a child Agent observation names its main terminal"),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SidebarCommand {
    MoveUp,
    MoveDown,
    NewWorkspace,
    Search,
    Previous,
    Next,
    First,
    Last,
    Expand,
    Collapse,
    Activate,
    OpenMenu,
    Exit,
}
impl From<SidebarCommand> for crate::localization::SidebarActionLabel {
    fn from(action: SidebarCommand) -> Self {
        match action {
            SidebarCommand::MoveUp => Self::MoveUp,
            SidebarCommand::MoveDown => Self::MoveDown,
            SidebarCommand::NewWorkspace => Self::NewWorkspace,
            SidebarCommand::Search => Self::Search,
            SidebarCommand::Previous => Self::Previous,
            SidebarCommand::Next => Self::Next,
            SidebarCommand::First => Self::First,
            SidebarCommand::Last => Self::Last,
            SidebarCommand::Expand => Self::Expand,
            SidebarCommand::Collapse => Self::Collapse,
            SidebarCommand::Activate => Self::Activate,
            SidebarCommand::OpenMenu => Self::OpenMenu,
            SidebarCommand::Exit => Self::Exit,
        }
    }
}

pub(crate) const SIDEBAR_BINDINGS: &[(Binding, SidebarCommand)] = &[
    (
        Binding::new(KeyCode::Up, Modifiers::CTRL),
        SidebarCommand::MoveUp,
    ),
    (
        Binding::new(KeyCode::Down, Modifiers::CTRL),
        SidebarCommand::MoveDown,
    ),
    (
        Binding::new(KeyCode::Char('n'), Modifiers::NONE.with_shift()),
        SidebarCommand::NewWorkspace,
    ),
    (
        Binding::new(KeyCode::Char('/'), Modifiers::NONE),
        SidebarCommand::Search,
    ),
    (
        Binding::new(KeyCode::Up, Modifiers::NONE),
        SidebarCommand::Previous,
    ),
    (
        Binding::new(KeyCode::Down, Modifiers::NONE),
        SidebarCommand::Next,
    ),
    (
        Binding::new(KeyCode::Home, Modifiers::NONE),
        SidebarCommand::First,
    ),
    (
        Binding::new(KeyCode::End, Modifiers::NONE),
        SidebarCommand::Last,
    ),
    (
        Binding::new(KeyCode::Right, Modifiers::NONE),
        SidebarCommand::Expand,
    ),
    (
        Binding::new(KeyCode::Left, Modifiers::NONE),
        SidebarCommand::Collapse,
    ),
    (
        Binding::new(KeyCode::Enter, Modifiers::NONE),
        SidebarCommand::Activate,
    ),
    (
        Binding::new(KeyCode::F(2), Modifiers::NONE),
        SidebarCommand::OpenMenu,
    ),
    (
        Binding::new(KeyCode::Esc, Modifiers::NONE),
        SidebarCommand::Exit,
    ),
];

pub(crate) fn sidebar_binding_label(
    command: SidebarCommand,
    glyphs: KeyLabelGlyphs,
) -> Option<String> {
    SIDEBAR_BINDINGS
        .iter()
        .find(|(_, candidate)| *candidate == command)
        .map(|(binding, _)| format_binding_with_glyphs(binding, LabelStyle::for_host(), glyphs))
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum SidebarIntent {
    None,
    NewWorkspace,
    Search,
    Activate(Selection),
    OpenMenu(SidebarTarget),
    Reorder { target: SidebarTarget, up: bool },
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct Focus {
    target: SidebarTarget,
    position: usize,
    // Last accepted ancestry is used only when the focused identity disappears.
    // Existing Workspaces always resolve their possibly changed Project from live metadata.
    ancestors: Vec<SidebarTarget>,
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(super) struct SidebarNavigation {
    active: bool,
    focus: Option<Focus>,
    // Focus can arrive before the command lane publishes the new Workspace's parent.
    pub(super) reveal_workspace: Option<SidebarTarget>,
    // Folded Project and Recents headings; every group starts expanded.
    collapsed: Vec<SidebarTarget>,
    // A Context with one main row starts folded and one with more starts expanded; retain the
    // explicit choices either way, through main rows that come and go.
    collapsed_agents: Vec<SidebarTarget>,
    expanded_agents: Vec<SidebarTarget>,
    // A Panel starts folded. Keys follow its primary presentation when the Panel moves.
    expanded_main: Vec<agent_groups::MainKey>,
}

impl SidebarNavigation {
    /// Whether a Context's Agent rows show: as last chosen, else folded while it has one main row,
    /// which the Workspace row then stands for, and shown with more.
    fn context_unfolded(&self, target: &SidebarTarget, main_rows: usize) -> bool {
        self.expanded_agents.contains(target)
            || (!self.collapsed_agents.contains(target) && main_rows != 1)
    }
}

impl Row {
    pub(crate) fn sidebar_target(&self) -> Option<SidebarTarget> {
        Some(SidebarTarget::Context {
            machine: self.choice.clone(),
            target: self.context.as_ref()?.target.clone(),
        })
    }
}

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
enum MachineIdentity<'a> {
    Local,
    Remote(&'a str),
}

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
enum ContextLocationIdentity<'a> {
    NoWorkspace,
    Workspace {
        workspace: &'a str,
        terminal: &'a str,
    },
}

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(super) struct ContextIdentity<'a> {
    machine: MachineIdentity<'a>,
    session: &'a str,
    location: ContextLocationIdentity<'a>,
}

/// Shared join key for Agent rows and counts; Project membership is presentation metadata.
pub(super) fn context_identity<'a>(
    machine: &'a Choice,
    target: &'a ClientContextTarget,
) -> ContextIdentity<'a> {
    ContextIdentity {
        machine: match machine {
            Choice::Local => MachineIdentity::Local,
            Choice::Remote(id) => MachineIdentity::Remote(id.as_str()),
        },
        session: target.session_id.as_str(),
        location: match &target.location {
            ClientContextLocation::NoWorkspace => ContextLocationIdentity::NoWorkspace,
            ClientContextLocation::Workspace {
                workspace_id,
                terminal_context_id,
            } => ContextLocationIdentity::Workspace {
                workspace: workspace_id.as_str(),
                terminal: terminal_context_id.as_str(),
            },
        },
    }
}

/// Appends a Workspace's row, then its Agents' rows where `navigation` shows them; without
/// `navigation`, every Agent's row, as Search lists them.
fn append_context<'a>(
    navigation: Option<&SidebarNavigation>,
    held: Option<&SidebarTarget>,
    agent_children: &std::collections::BTreeMap<ContextIdentity<'a>, Vec<PanelAgents<'a>>>,
    entries: &mut Vec<SidebarRow<'a>>,
    row: &'a Row,
) {
    let Some(target) = row.sidebar_target() else {
        return;
    };
    let context = row
        .context
        .as_ref()
        .expect("a sidebar Context row has canonical Context data");
    let children = agent_children.get(&context_identity(&row.choice, &context.target));
    entries.push(SidebarRow::Context {
        row,
        has_agents: children.is_some_and(|children| !children.is_empty()),
    });
    let Some(groups) = children else {
        return;
    };
    let Some(navigation) = navigation else {
        for group in groups {
            entries.push(group.main());
            entries.extend(group.child_rows());
        }
        return;
    };
    // A held Workspace moves as its one row; its Agents return when the drag ends.
    if held == Some(&target) || !navigation.context_unfolded(&target, groups.len()) {
        return;
    }
    for group in groups {
        entries.push(group.main());
        if navigation.expanded_main.contains(&group.key()) {
            entries.extend(group.child_rows());
        }
    }
}

impl Picker {
    pub(super) fn checkpoint_contexts(&self, machine: &Choice) -> Option<Vec<Context>> {
        let checkpoint = self.space_checkpoint(machine)?;
        Some(
            checkpoint
                .rows
                .iter()
                .map(|row| Context {
                    target: row.target.clone(),
                    project_id: row.project_id.clone(),
                    workspace: row.label.clone(),
                    project: row.project_id.as_ref().and_then(|project_id| {
                        checkpoint
                            .projects
                            .iter()
                            .find(|project| &project.project_id == project_id)
                            .map(|project| project.label.clone())
                    }),
                })
                .collect(),
        )
    }

    pub(crate) fn sidebar_navigation_rows(&self) -> Vec<SidebarRow<'_>> {
        self.navigation_rows(true)
    }

    /// The sidebar's rows in its order: as it shows them with `folds`, else every row whatever is
    /// folded or held, as Search lists them.
    pub(super) fn navigation_rows(&self, folds: bool) -> Vec<SidebarRow<'_>> {
        let navigation = folds.then_some(&self.navigation);
        let held = self.reorder_held.as_ref().filter(|_| folds);
        // Join the accepted Agent projection to its exact endpoint + Session + Context once.
        // Labels and physical placement are presentation data, never ownership keys.
        let agent_children = agent_groups::by_workspace(&self.agent_rows);
        // Projects come first and merge across machines by ID; the copy on the first enabled
        // machine in picker order (this computer, then catalog order) names and represents one.
        // Inside a Project, this computer's Workspaces come first, then each machine's.
        let mut projects = Vec::new();
        let mut ungrouped = Vec::new();
        let mut known = std::collections::BTreeSet::new();
        let mut children = std::collections::BTreeMap::new();
        for machine in self.rows.iter().filter(|machine| machine.enabled) {
            if let Some(checkpoint) = self.space_checkpoint(&machine.choice) {
                for project in checkpoint.projects.iter() {
                    if known.insert(project.project_id.as_str()) {
                        projects.push((
                            &machine.choice,
                            &checkpoint.session_id,
                            &project.project_id,
                            project.label.as_str(),
                        ));
                    }
                }
            }
            for row in self
                .workspace_rows
                .iter()
                .filter(|row| row.enabled && row.choice == machine.choice)
            {
                let Some(context) = row.context.as_ref() else {
                    continue;
                };
                match &context.project_id {
                    None => ungrouped.push(row),
                    Some(project_id) => {
                        children
                            .entry(project_id.as_str())
                            .or_insert_with(Vec::new)
                            .push(row);
                        if known.insert(project_id.as_str()) {
                            projects.push((
                                &machine.choice,
                                &context.target.session_id,
                                project_id,
                                context.project.as_deref().unwrap_or(""),
                            ));
                        }
                    }
                }
            }
        }
        let mut entries = Vec::new();
        for (machine, session_id, project_id, label) in projects {
            let target = SidebarTarget::Project {
                machine: machine.clone(),
                session_id: session_id.clone(),
                project_id: project_id.clone(),
            };
            let expanded = !folds || self.sidebar_group_expanded(&target);
            entries.push(SidebarRow::Project {
                machine,
                session_id,
                project_id,
                label,
            });
            if expanded && let Some(rows) = children.get(project_id.as_str()) {
                for row in rows {
                    append_context(navigation, held, &agent_children, &mut entries, row);
                }
            }
        }
        // Workspaces outside any Project come last, under one heading for every machine.
        if let Some(first) = ungrouped.first() {
            let heading = SidebarRow::Recents {
                machine: &first.choice,
                session_id: &first
                    .context
                    .as_ref()
                    .expect("an ungrouped sidebar row has Context data")
                    .target
                    .session_id,
            };
            let expanded = !folds || self.sidebar_group_expanded(&heading.target());
            entries.push(heading);
            if expanded {
                for row in ungrouped {
                    append_context(navigation, held, &agent_children, &mut entries, row);
                }
            }
        }
        entries
    }

    /// The heading target that represents a Project merged across machines: its copy on the first
    /// enabled machine in picker order that holds it, as `sidebar_navigation_rows` draws it.
    fn merged_project_target(&self, project_id: &WorkbenchProjectId) -> Option<SidebarTarget> {
        self.rows
            .iter()
            .filter(|machine| machine.enabled)
            .find_map(|machine| {
                let session_id = self
                    .space_checkpoint(&machine.choice)
                    .filter(|checkpoint| {
                        checkpoint
                            .projects
                            .iter()
                            .any(|project| &project.project_id == project_id)
                    })
                    .map(|checkpoint| checkpoint.session_id.clone())
                    .or_else(|| {
                        self.workspace_rows.iter().find_map(|row| {
                            row.context
                                .as_ref()
                                .filter(|context| {
                                    row.enabled
                                        && row.choice == machine.choice
                                        && context.project_id.as_ref() == Some(project_id)
                                })
                                .map(|context| context.target.session_id.clone())
                        })
                    })?;
                Some(SidebarTarget::Project {
                    machine: machine.choice.clone(),
                    session_id,
                    project_id: project_id.clone(),
                })
            })
    }

    /// The one heading over every machine's Workspaces outside a Project, as drawn.
    fn merged_recents_target(&self) -> Option<SidebarTarget> {
        self.rows
            .iter()
            .filter(|machine| machine.enabled)
            .find_map(|machine| {
                self.workspace_rows.iter().find_map(|row| {
                    row.context
                        .as_ref()
                        .filter(|context| {
                            row.enabled
                                && row.choice == machine.choice
                                && context.project_id.is_none()
                        })
                        .map(|context| SidebarTarget::Recents {
                            machine: machine.choice.clone(),
                            session_id: context.target.session_id.clone(),
                        })
                })
            })
    }

    /// Captures only the live semantics that can change a Sidebar target's release result.
    /// Renderers call this once per candidate frame and clone its `Arc` into painted targets.
    pub(crate) fn sidebar_source(&self) -> SidebarSource {
        let admitted = self.available && self.spaces.visible() && !self.open;
        // With no Workspace open there is no current Context, yet the attached Client still owns
        // its Session's empty Projects.
        let menu_session = self
            .current_context
            .as_ref()
            .map(|context| &context.session_id)
            .or_else(|| {
                self.native_navigation
                    .as_ref()
                    .filter(|(machine, _)| machine == &self.current)
                    .map(|(_, navigation)| &navigation.snapshot.session_id)
            });
        let rows = self
            .sidebar_navigation_rows()
            .into_iter()
            .map(|row| {
                let target = row.target();
                let menu = matches!(
                    &target,
                    SidebarTarget::Project { .. }
                        | SidebarTarget::Context { .. }
                        | SidebarTarget::Agent { .. }
                        | SidebarTarget::MainTerminal { .. }
                ) && target.machine() == &self.current
                    && menu_session == Some(target.session_id());
                SidebarCatalogRow {
                    parent: self.sidebar_parent(&target),
                    disclosure: match row {
                        SidebarRow::Project { .. } | SidebarRow::Recents { .. } => true,
                        SidebarRow::Context { has_agents, .. } => {
                            has_agents && self.reorder_held.as_ref() != Some(&target)
                        }
                        SidebarRow::Agent { .. } | SidebarRow::MainTerminal { .. } => {
                            self.sidebar_main_expanded(&target).is_some()
                        }
                    },
                    create: menu && matches!(&target, SidebarTarget::Project { .. }),
                    // Session Close requires the endpoint menu capability, and a machine that
                    // is not connected offers no Close.
                    close: menu
                        && self.unconnected_state(target.machine()).is_none()
                        && matches!(
                            &target,
                            SidebarTarget::Context {
                                target: ClientContextTarget {
                                    location: ClientContextLocation::Workspace { .. },
                                    ..
                                },
                                ..
                            }
                        ),
                    status: self.sidebar_status_agents(&row),
                    simple_main: self.sidebar_simple_main(&row).map(|main| main.target()),
                    menu,
                    target,
                }
            })
            .collect();
        SidebarSource(Arc::new(SidebarCatalog {
            admitted,
            // Settings is global chrome. It remains a valid semantic action even when
            // the machine-backed tree is unavailable; the shell decides whether this
            // particular Sidebar surface is paintable.
            settings_admitted: true,
            rows,
        }))
    }

    fn sidebar_fixed_scope(&self, action: SidebarFixedAction) -> Option<Selection> {
        matches!(action, SidebarFixedAction::NewWorkspace).then(|| Selection {
            machine: self.current.clone(),
            context: self.current_context.clone().map(Into::into),
        })
    }

    /// Binds a fixed action to this frame's source and the action's current effect scope.
    pub(crate) fn drawn_sidebar_fixed(
        &self,
        source: &SidebarSource,
        action: SidebarFixedAction,
    ) -> DrawnSidebarFixedTarget {
        DrawnSidebarFixedTarget {
            source: source.clone(),
            action,
            scope: self.sidebar_fixed_scope(action),
        }
    }

    /// Rebuilds the pure action projection once at release and selects an existing owner effect.
    pub(crate) fn sidebar_activation(
        &self,
        drawn: &DrawnSidebarTarget,
    ) -> Option<SidebarActivation> {
        let live = self.sidebar_source();
        if live != drawn.source.clone() || !live.0.admits(&drawn.target, drawn.part) {
            return None;
        }
        match (&drawn.target, drawn.part) {
            // A heading folds only through its disclosure glyph; its row body stays inert.
            (
                SidebarTarget::Project { .. } | SidebarTarget::Recents { .. },
                SidebarPart::Disclosure,
            ) => Some(SidebarActivation::ToggleGroup(drawn.target.clone())),
            (SidebarTarget::Context { .. }, SidebarPart::Disclosure) => {
                Some(SidebarActivation::ToggleContext(drawn.target.clone()))
            }
            (
                SidebarTarget::Agent { .. } | SidebarTarget::MainTerminal { .. },
                SidebarPart::Disclosure,
            ) => Some(SidebarActivation::ToggleMain(drawn.target.clone())),
            (
                SidebarTarget::Context { .. }
                | SidebarTarget::Agent { .. }
                | SidebarTarget::MainTerminal { .. },
                SidebarPart::Primary,
            ) => drawn
                .opened_target()
                .selection()
                .map(SidebarActivation::Activate),
            (
                SidebarTarget::Agent { .. } | SidebarTarget::MainTerminal { .. },
                SidebarPart::Status,
            ) => drawn.target.selection().map(SidebarActivation::Activate),
            (
                SidebarTarget::Context {
                    target:
                        ClientContextTarget {
                            location: ClientContextLocation::Workspace { workspace_id, .. },
                            ..
                        },
                    ..
                },
                SidebarPart::Close,
            ) => Some(SidebarActivation::CloseWorkspace(workspace_id.clone())),
            (
                _,
                SidebarPart::Menu | SidebarPart::Create | SidebarPart::Close | SidebarPart::Mark,
            ) => None,
            (
                SidebarTarget::Project { .. } | SidebarTarget::Recents { .. },
                SidebarPart::Primary,
            )
            | (
                SidebarTarget::Project { .. }
                | SidebarTarget::Recents { .. }
                | SidebarTarget::Context { .. },
                SidebarPart::Status,
            ) => None,
        }
    }

    pub(crate) fn sidebar_status_groups<'a>(
        &'a self,
        row: &SidebarRow<'a>,
    ) -> Vec<PanelAgents<'a>> {
        let target = row.target();
        if self.unconnected_state(target.machine()).is_some() {
            return Vec::new();
        }
        match row {
            SidebarRow::Context {
                row,
                has_agents: true,
            } if !self.sidebar_context_agents_expanded(&target) => {
                let groups = agent_groups::group(
                    self.workspace_agents(row)
                        .into_iter()
                        .map(|agent| (&row.choice, agent))
                        .collect(),
                );
                // One main row without sub-Agents is named on the Workspace's second line instead.
                match groups.as_slice() {
                    [group] if group.children.is_empty() => Vec::new(),
                    _ => groups,
                }
            }
            row if row.is_terminal() && self.sidebar_main_expanded(&target) == Some(false) => {
                self.main_group(&target).into_iter().collect()
            }
            _ => Vec::new(),
        }
    }

    pub(super) fn sidebar_status_agents(&self, row: &SidebarRow<'_>) -> Vec<SidebarTarget> {
        let include_main = matches!(row, SidebarRow::Context { .. });
        let mut targets = Vec::new();
        for group in self.sidebar_status_groups(row) {
            if include_main {
                targets.push(group.main().target());
            }
            targets.extend(group.child_rows().map(|row| row.target()));
        }
        targets
    }

    fn workspace_panel_groups(&self, target: &SidebarTarget) -> Vec<PanelAgents<'_>> {
        let SidebarTarget::Context { machine, target } = target else {
            return Vec::new();
        };
        self.panel_groups_for(machine, target)
    }

    fn panel_groups_for(
        &self,
        machine: &Choice,
        target: &ClientContextTarget,
    ) -> Vec<PanelAgents<'_>> {
        agent_groups::group(
            self.agent_rows
                .iter()
                .filter(|row| row.enabled && &row.choice == machine)
                .filter_map(|row| Some((&row.choice, row.agent.as_ref()?)))
                .filter(|(_, agent)| &agent.target.context == target)
                .collect(),
        )
    }

    pub(crate) fn sidebar_simple_main(&self, row: &SidebarRow<'_>) -> Option<SidebarRow<'_>> {
        if !matches!(row, SidebarRow::Context { .. }) {
            return None;
        }
        self.simple_main(&row.target())
    }

    /// A folded Workspace with one main row stands for that row.
    fn simple_main(&self, target: &SidebarTarget) -> Option<SidebarRow<'_>> {
        let groups = self.workspace_panel_groups(target);
        match groups.as_slice() {
            [group] if !self.navigation.context_unfolded(target, 1) => Some(group.main()),
            _ => None,
        }
    }

    pub(crate) fn sidebar_main_terminal(
        &self,
        target: &SidebarTarget,
    ) -> Option<&crate::machine_agents::checkpoint::MainTerminal> {
        if !matches!(target, SidebarTarget::MainTerminal { .. }) {
            return None;
        }
        self.panel_groups_for(target.machine(), target.terminal_context()?)
            .into_iter()
            .find_map(|group| {
                let main = group.main();
                (main.target() == *target)
                    .then(|| main.plain_main())
                    .flatten()
            })
    }

    fn main_group(&self, target: &SidebarTarget) -> Option<PanelAgents<'_>> {
        self.panel_groups_for(target.machine(), target.terminal_context()?)
            .into_iter()
            .find(|group| group.main().target() == *target)
    }

    pub(crate) fn sidebar_main_expanded(&self, target: &SidebarTarget) -> Option<bool> {
        let group = self.main_group(target)?;
        (!group.children.is_empty()).then(|| self.navigation.expanded_main.contains(&group.key()))
    }

    pub(crate) fn toggle_sidebar_main(&mut self, target: &SidebarTarget) -> bool {
        if !self.available
            || self.open
            || !self
                .sidebar_navigation_rows()
                .iter()
                .any(|row| &row.target() == target)
        {
            return false;
        }
        let Some(group) = self
            .main_group(target)
            .filter(|group| !group.children.is_empty())
        else {
            return false;
        };
        let key = group.key();
        if let Some(index) = self
            .navigation
            .expanded_main
            .iter()
            .position(|held| held == &key)
        {
            self.navigation.expanded_main.remove(index);
        } else {
            self.navigation.expanded_main.push(key);
        }
        self.spaces.scroll = None;
        self.reconcile_sidebar_navigation();
        self.spaces.reveal();
        true
    }

    /// Unfolds a Workspace and its main rows, as a person does, so every Agent row under it shows.
    #[cfg(test)]
    pub(crate) fn unfold_sidebar_agents(&mut self, owner: &SidebarTarget) {
        if !self.sidebar_context_agents_expanded(owner) {
            assert!(self.toggle_sidebar_context_agents(owner));
        }
        let folded: Vec<_> = self
            .sidebar_navigation_rows()
            .iter()
            .map(SidebarRow::target)
            .filter(|target| {
                self.sidebar_parent(target).as_ref() == Some(owner)
                    && self.sidebar_main_expanded(target) == Some(false)
            })
            .collect();
        for main in folded {
            assert!(self.toggle_sidebar_main(&main));
        }
    }

    pub(crate) fn sidebar_current_terminal(&self, target: &SidebarTarget) -> bool {
        if target.machine() != &self.current
            || target.terminal_context() != self.current_context.as_ref()
        {
            return false;
        }
        let Some(member) = self.current_member.as_ref() else {
            return false;
        };
        match target {
            SidebarTarget::Agent { target, .. } => {
                member.tab == target.tab
                    && member.panel == target.panel
                    && member.presentation == target.member
            }
            SidebarTarget::MainTerminal {
                member: primary, ..
            } => member == primary.as_ref(),
            _ => false,
        }
    }

    /// Rebuilds the semantic source once and authorizes no stale fixed-action effect.
    pub(crate) fn sidebar_fixed_activation(
        &self,
        drawn: &DrawnSidebarFixedTarget,
    ) -> Option<SidebarFixedActivation> {
        let live = self.sidebar_source();
        if live != drawn.source || self.sidebar_fixed_scope(drawn.action) != drawn.scope {
            return None;
        }
        match drawn.action {
            SidebarFixedAction::NewWorkspace if live.0.admitted => {
                Some(SidebarFixedActivation::NewWorkspace)
            }
            SidebarFixedAction::Search if live.0.admitted => Some(SidebarFixedActivation::Search),
            SidebarFixedAction::Settings if live.0.settings_admitted => {
                Some(SidebarFixedActivation::Settings)
            }
            SidebarFixedAction::NewWorkspace
            | SidebarFixedAction::Search
            | SidebarFixedAction::Settings => None,
        }
    }

    pub(crate) fn sidebar_target_exists(&self, target: &SidebarTarget) -> bool {
        if !self
            .rows
            .iter()
            .any(|row| row.enabled && &row.choice == target.machine())
        {
            return false;
        }
        match target {
            SidebarTarget::Context { machine, target } => self.workspace_rows.iter().any(|row| {
                &row.choice == machine
                    && row
                        .context
                        .as_ref()
                        .is_some_and(|context| &context.target == target)
            }),
            // A heading exists only as the copy that represents its merged group.
            SidebarTarget::Project { project_id, .. } => {
                self.merged_project_target(project_id).as_ref() == Some(target)
            }
            SidebarTarget::Recents { .. } => self.merged_recents_target().as_ref() == Some(target),
            SidebarTarget::MainTerminal {
                context, machine, ..
            } => self
                .panel_groups_for(machine, context)
                .iter()
                .any(|group| group.main().target() == *target),
            SidebarTarget::Agent { machine, target } => {
                self.workspace_rows.iter().any(|row| {
                    row.enabled
                        && &row.choice == machine
                        && row
                            .context
                            .as_ref()
                            .is_some_and(|context| context.target == target.context)
                }) && self.agent_rows.iter().any(|row| {
                    row.enabled
                        && &row.choice == machine
                        && row
                            .agent
                            .as_ref()
                            .is_some_and(|agent| &agent.target == target.as_ref())
                })
            }
        }
    }

    /// The Agent a sidebar Agent row shows, and the machine it runs on, while the row is listed.
    pub(crate) fn sidebar_agent(
        &self,
        target: &SidebarTarget,
    ) -> Option<(&Choice, &crate::machine_agents::checkpoint::Row)> {
        let SidebarTarget::Agent { machine, target } = target else {
            return None;
        };
        self.agent_rows
            .iter()
            .filter(|row| row.enabled && &row.choice == machine)
            .find_map(|row| {
                row.agent
                    .as_ref()
                    .filter(|agent| &agent.target == target.as_ref())
                    .map(|agent| (&row.choice, agent))
            })
    }

    /// The name an Agent row shows, which the Agent's row menu is titled with.
    pub(crate) fn sidebar_agent_title(&self, target: &SidebarTarget) -> Option<String> {
        self.sidebar_agent(target)
            .map(|(_, agent)| agent)
            .map(|agent| {
                agent
                    .identity_title()
                    .unwrap_or_else(|| agent.provider().to_owned())
            })
    }
    /// Whether a Project or Recents heading shows its Workspaces.
    pub(crate) fn sidebar_group_expanded(&self, target: &SidebarTarget) -> bool {
        !self.navigation.collapsed.contains(target)
    }
    /// Resolve organizational ancestry from current metadata, never from terminal identity.
    pub(crate) fn sidebar_parent(&self, target: &SidebarTarget) -> Option<SidebarTarget> {
        match target {
            SidebarTarget::Agent { machine, target } => {
                let groups = self.panel_groups_for(machine, &target.context);
                if let Some(group) = groups.iter().find(|group| {
                    group
                        .children
                        .iter()
                        .any(|agent| &agent.target == target.as_ref())
                }) {
                    return Some(group.main().target());
                }
                Some(SidebarTarget::Context {
                    machine: machine.clone(),
                    target: target.context.clone(),
                })
            }
            SidebarTarget::MainTerminal {
                machine, context, ..
            } => Some(SidebarTarget::Context {
                machine: machine.clone(),
                target: context.clone(),
            }),
            SidebarTarget::Context { machine, target } => {
                let context = self.workspace_rows.iter().find_map(|row| {
                    row.context
                        .as_ref()
                        .filter(|context| &row.choice == machine && &context.target == target)
                })?;
                match &context.project_id {
                    Some(project_id) => self.merged_project_target(project_id),
                    None => self.merged_recents_target(),
                }
            }
            SidebarTarget::Project { .. } | SidebarTarget::Recents { .. } => None,
        }
    }
    fn sidebar_ancestors(&self, target: &SidebarTarget) -> Vec<SidebarTarget> {
        let mut result = Vec::new();
        let mut parent = self.sidebar_parent(target);
        while let Some(target) = parent {
            parent = self.sidebar_parent(&target);
            result.push(target);
        }
        result
    }
    #[cfg(test)]
    pub(crate) fn sidebar_context_has_agents(&self, target: &SidebarTarget) -> bool {
        let SidebarTarget::Context { machine, target } = target else {
            return false;
        };
        self.agent_rows.iter().any(|row| {
            row.enabled
                && &row.choice == machine
                && row
                    .agent
                    .as_ref()
                    .is_some_and(|agent| agent.target.context == *target)
        })
    }
    fn sidebar_context_foldable(&self, target: &SidebarTarget) -> bool {
        !self.workspace_panel_groups(target).is_empty()
    }

    pub(crate) fn sidebar_context_agents_expanded(&self, target: &SidebarTarget) -> bool {
        self.sidebar_target_exists(target)
            && self.reorder_held.as_ref() != Some(target)
            && match self.workspace_panel_groups(target).len() {
                0 => false,
                main_rows => self.navigation.context_unfolded(target, main_rows),
            }
    }
    fn sidebar_context_visible(&self, target: &SidebarTarget) -> bool {
        matches!(target, SidebarTarget::Context { .. })
            && self.sidebar_target_exists(target)
            && self
                .sidebar_parent(target)
                .is_none_or(|parent| self.sidebar_group_expanded(&parent))
    }
    pub fn sidebar_navigation_active(&self) -> bool {
        self.navigation.active
    }
    pub(crate) fn sidebar_focused_target(&self) -> Option<&SidebarTarget> {
        self.navigation
            .active
            .then_some(self.navigation.focus.as_ref())
            .flatten()
            .map(|focus| &focus.target)
    }
    pub(crate) fn enter_sidebar_navigation(&mut self) -> bool {
        if !self.available || self.open {
            return false;
        }
        self.navigation.active = true;
        self.reconcile_sidebar_navigation();
        self.spaces.reveal();
        true
    }
    pub(crate) fn leave_sidebar_navigation(&mut self) {
        self.navigation.active = false;
        self.spaces.scroll = None;
    }
    fn focus_sidebar_position(&mut self, index: usize) {
        let targets = self.sidebar_navigation_rows();
        self.navigation.focus = targets.get(index).map(|row| Focus {
            target: row.target(),
            position: index,
            ancestors: self.sidebar_ancestors(&row.target()),
        });
        self.spaces.reveal();
    }
    #[cfg(any(test, feature = "test-support"))]
    pub fn focus_sidebar_target(&mut self, target: &SidebarTarget) -> bool {
        if !self.available || self.open || !self.spaces.visible() {
            return false;
        }
        let Some(position) = self
            .sidebar_navigation_rows()
            .iter()
            .position(|row| &row.target() == target)
        else {
            return false;
        };
        self.navigation.active = true;
        self.focus_sidebar_position(position);
        true
    }
    pub(crate) fn toggle_sidebar_group(&mut self, target: &SidebarTarget) -> bool {
        if !self.available || self.open || !target.is_group() || !self.sidebar_target_exists(target)
        {
            return false;
        }
        if let Some(index) = self
            .navigation
            .collapsed
            .iter()
            .position(|held| held == target)
        {
            self.navigation.collapsed.remove(index);
        } else {
            self.navigation.collapsed.push(target.clone());
        }
        self.reconcile_sidebar_navigation();
        self.spaces.reveal();
        true
    }
    pub(crate) fn toggle_sidebar_context_agents(&mut self, target: &SidebarTarget) -> bool {
        if !self.available
            || self.open
            || !self.sidebar_context_visible(target)
            || !self.sidebar_context_foldable(target)
        {
            return false;
        }
        // A wheel packet is tied to the row geometry of the frame that published it.
        // Preserve the settled manual position while discarding work from that old tree.
        self.spaces.scroll = None;
        let unfolded = self
            .navigation
            .context_unfolded(target, self.workspace_panel_groups(target).len());
        let navigation = &mut self.navigation;
        navigation.collapsed_agents.retain(|held| held != target);
        navigation.expanded_agents.retain(|held| held != target);
        if unfolded {
            navigation.collapsed_agents.push(target.clone());
        } else {
            navigation.expanded_agents.push(target.clone());
        }
        self.reconcile_sidebar_navigation();
        true
    }

    pub(super) fn reconcile_sidebar_navigation(&mut self) {
        if let Some(target) = self.navigation.reveal_workspace.as_ref()
            && let Some(parent) = self.sidebar_parent(target)
        {
            self.navigation.collapsed.retain(|held| held != &parent);
            self.navigation.reveal_workspace = None;
            self.navigation.focus = None;
            self.spaces.reveal();
        }
        let collapsed = std::mem::take(&mut self.navigation.collapsed);
        self.navigation.collapsed = collapsed
            .into_iter()
            .filter(|target| self.sidebar_target_exists(target))
            .collect();
        let collapsed_agents = std::mem::take(&mut self.navigation.collapsed_agents);
        self.navigation.collapsed_agents = collapsed_agents
            .into_iter()
            .filter(|target| self.sidebar_target_exists(target))
            .collect();
        let expanded_agents = std::mem::take(&mut self.navigation.expanded_agents);
        self.navigation.expanded_agents = expanded_agents
            .into_iter()
            .filter(|target| self.sidebar_target_exists(target))
            .collect();
        let targets: Vec<_> = self
            .sidebar_navigation_rows()
            .iter()
            .map(SidebarRow::target)
            .collect();
        self.spaces.reconcile(&targets);
        if !self.navigation.active && self.navigation.focus.is_none() {
            return;
        }
        let previous = self.navigation.focus.clone();
        let selected = previous
            .as_ref()
            .map(|focus| focus.target.clone())
            .or_else(|| {
                self.workspace_rows
                    .iter()
                    .find(|row| self.current_workspace(row))
                    .and_then(Row::sidebar_target)
            });
        let position = selected
            .as_ref()
            .and_then(|target| targets.iter().position(|row| row == target))
            .or_else(|| {
                let selected = selected.as_ref()?;
                let ancestors = if self.sidebar_target_exists(selected) {
                    self.sidebar_ancestors(selected)
                } else {
                    previous
                        .as_ref()
                        .map(|focus| focus.ancestors.clone())
                        .unwrap_or_default()
                };
                ancestors
                    .iter()
                    .find_map(|target| targets.iter().position(|row| row == target))
            })
            .unwrap_or_else(|| {
                previous
                    .as_ref()
                    .map_or(0, |focus| focus.position)
                    .min(targets.len().saturating_sub(1))
            });
        self.navigation.focus = targets.get(position).cloned().map(|target| Focus {
            ancestors: self.sidebar_ancestors(&target),
            target,
            position,
        });
        if self.navigation.active
            && self.navigation.focus.as_ref().map(|focus| &focus.target)
                != previous.as_ref().map(|focus| &focus.target)
        {
            self.spaces.reveal();
        }
    }
    pub(crate) fn sidebar_key(&mut self, key: KeyEvent) -> SidebarIntent {
        if !self.navigation.active || key.kind == KeyKind::Release {
            return SidebarIntent::None;
        }
        let Some((_, command)) = SIDEBAR_BINDINGS
            .iter()
            .find(|(binding, _)| binding.matches(key))
        else {
            return SidebarIntent::None;
        };
        match command {
            SidebarCommand::NewWorkspace => {
                return if key.kind == KeyKind::Press {
                    SidebarIntent::NewWorkspace
                } else {
                    SidebarIntent::None
                };
            }
            SidebarCommand::Search => return SidebarIntent::Search,
            SidebarCommand::Exit => {
                self.leave_sidebar_navigation();
                return SidebarIntent::None;
            }
            _ => {}
        }
        let targets: Vec<_> = self
            .sidebar_navigation_rows()
            .iter()
            .map(SidebarRow::target)
            .collect();
        let Some(focus) = self.navigation.focus.clone() else {
            return SidebarIntent::None;
        };
        match command {
            SidebarCommand::MoveUp | SidebarCommand::MoveDown => {
                // Recents is a fixed trailing heading, never a reorder source.
                if key.kind == KeyKind::Press
                    && !matches!(focus.target, SidebarTarget::Recents { .. })
                {
                    return SidebarIntent::Reorder {
                        target: focus.target,
                        up: *command == SidebarCommand::MoveUp,
                    };
                }
            }
            SidebarCommand::Previous => {
                self.focus_sidebar_position(focus.position.saturating_sub(1))
            }
            SidebarCommand::Next => self
                .focus_sidebar_position((focus.position + 1).min(targets.len().saturating_sub(1))),
            SidebarCommand::First => self.focus_sidebar_position(0),
            SidebarCommand::Last => self.focus_sidebar_position(targets.len().saturating_sub(1)),
            SidebarCommand::Expand => match &focus.target {
                SidebarTarget::Project { .. } | SidebarTarget::Recents { .. } => {
                    if !self.sidebar_group_expanded(&focus.target) {
                        self.toggle_sidebar_group(&focus.target);
                    } else if targets
                        .get(focus.position + 1)
                        .and_then(|target| self.sidebar_parent(target))
                        .as_ref()
                        == Some(&focus.target)
                    {
                        self.focus_sidebar_position(focus.position + 1);
                    }
                }
                SidebarTarget::Context { .. } if self.sidebar_context_foldable(&focus.target) => {
                    if !self.sidebar_context_agents_expanded(&focus.target) {
                        self.toggle_sidebar_context_agents(&focus.target);
                        self.spaces.reveal();
                    } else if targets
                        .get(focus.position + 1)
                        .and_then(|target| self.sidebar_parent(target))
                        .as_ref()
                        == Some(&focus.target)
                    {
                        self.focus_sidebar_position(focus.position + 1);
                    }
                }
                SidebarTarget::Agent { .. } | SidebarTarget::MainTerminal { .. } => {
                    match self.sidebar_main_expanded(&focus.target) {
                        Some(false) => {
                            self.toggle_sidebar_main(&focus.target);
                        }
                        Some(true)
                            if targets
                                .get(focus.position + 1)
                                .and_then(|target| self.sidebar_parent(target))
                                .as_ref()
                                == Some(&focus.target) =>
                        {
                            self.focus_sidebar_position(focus.position + 1);
                        }
                        _ => {}
                    }
                }
                SidebarTarget::Context { .. } => {}
            },
            SidebarCommand::Collapse => match &focus.target {
                SidebarTarget::Agent { .. } | SidebarTarget::MainTerminal { .. } => {
                    if self.sidebar_main_expanded(&focus.target) == Some(true) {
                        self.toggle_sidebar_main(&focus.target);
                    } else if let Some(parent) = self.sidebar_parent(&focus.target)
                        && let Some(position) = targets.iter().position(|target| target == &parent)
                    {
                        self.focus_sidebar_position(position);
                    }
                }
                SidebarTarget::Context { .. }
                    if self.sidebar_context_foldable(&focus.target)
                        && self.sidebar_context_agents_expanded(&focus.target) =>
                {
                    self.toggle_sidebar_context_agents(&focus.target);
                    self.spaces.reveal();
                }
                SidebarTarget::Context { .. } => {
                    if let Some(parent) = self.sidebar_parent(&focus.target)
                        && let Some(position) = targets.iter().position(|target| target == &parent)
                    {
                        self.focus_sidebar_position(position);
                    }
                }
                SidebarTarget::Project { .. } | SidebarTarget::Recents { .. }
                    if self.sidebar_group_expanded(&focus.target) =>
                {
                    self.toggle_sidebar_group(&focus.target);
                }
                SidebarTarget::Project { .. } | SidebarTarget::Recents { .. } => {}
            },
            SidebarCommand::Activate => match &focus.target {
                SidebarTarget::Project { .. } | SidebarTarget::Recents { .. } => {
                    self.toggle_sidebar_group(&focus.target);
                }
                target if self.sidebar_target_exists(target) => {
                    let main = self.simple_main(target).map(|row| row.target());
                    if let Some(selection) = main.as_ref().unwrap_or(target).selection() {
                        return SidebarIntent::Activate(selection);
                    }
                }
                _ => {}
            },
            SidebarCommand::OpenMenu
                if matches!(
                    focus.target,
                    SidebarTarget::Project { .. }
                        | SidebarTarget::Context { .. }
                        | SidebarTarget::Agent { .. }
                        | SidebarTarget::MainTerminal { .. }
                ) && self.sidebar_target_exists(&focus.target) =>
            {
                return SidebarIntent::OpenMenu(focus.target);
            }
            _ => {}
        }
        SidebarIntent::None
    }
}
