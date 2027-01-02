//! Deterministic menu capture, selection and successful-draw authority.
//! WorkbenchClientUi alone owns target validation and navigation; this unit cannot execute actions.

// module-layer: state

use crate::client_actions::{ContentMove, PrefixAction, RowEndPart};
use crate::client_view::{
    Binding, ClientAction, KeyCode, KeyEvent, KeyKind, Modifiers, PanelDirection,
};
use crate::one_time_hint::OneTimeHint;
use crate::terminal_text::line_editor::{LengthLimit, LineEditor, LineKey};
use crate::tui_presentation::{GeometrySettlement, PresentationPhase};
use crate::usage_page::keys::Act;

mod labels;
mod listing;
mod search;
mod tab_presentation;
pub(crate) use labels::{action_name, machine_name};
pub(crate) use listing::{Listed, Listing};
pub(crate) use search::SearchView;
pub(crate) use tab_presentation::{TabMenuPresentation, TabMenuScope};

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum MenuTarget {
    Global,
    /// Creation-only entry over the existing global or exact Project actions.
    Create(Option<orchbee_workbench_protocol::WorkbenchProjectId>),
    TabGroups {
        tab_id: orchbee_workbench_protocol::WorkbenchTabId,
        colors: bool,
    },
    TabGroupChoices(orchbee_workbench_protocol::WorkbenchTabId),
    TabCreate(DrawnTabCreate),
    /// The new-Tab button's saved launch profiles, the default first.
    TabProfiles(DrawnTabCreate),
    ChildProfiles(crate::workbench_state::DrawnPresentationTarget),
    PanelTerminals(crate::workbench_state::DrawnPresentationTarget),
    /// Move to… for one content of a Panel of the selected Tab, which its key and the global menu
    /// open on the focused Panel's shown content.
    ContentMoves(crate::workbench_state::DrawnContentTarget),
    /// Move Tab To… for one Tab of the Area of Tabs this window shows, or Move group to… for one
    /// of its Tab Groups, which their menus open.
    TabMoves(crate::client_actions::MovedTabs),
    /// Merge into Area…: the Areas of Tabs the Area this window shows can join.
    AreaMerges,
    /// The menu of the Area of Tabs this window focuses, from its Tab row's blank cells or a
    /// floating window's title row. Without one, a Tab row's opens its new-Tab menu instead.
    AreaMenu(Option<DrawnTabCreate>),
    Pane(crate::workbench_state::PaneRef),
    Tab(orchbee_workbench_protocol::WorkbenchTabId),
    /// Organization actions address the Project directly; terminal actions require a member.
    Project(orchbee_workbench_protocol::WorkbenchProjectId),
    /// One Agent row's terminal, titled by the name the row shows.
    Agent {
        target: Box<crate::machine_agents::Target>,
        title: String,
    },
    /// One plain main terminal row's Panel, titled by the name the row shows.
    MainTerminal {
        context: crate::client_context::ClientContextTarget,
        member: Box<crate::client_context::ClientMemberTarget>,
        main: crate::machine_agents::checkpoint::MainTerminal,
    },
    /// The answers about Orchbee answering one Agent's routine confirmations: an open offer's
    /// three, else the three choices. Without a Presentation it opens on the Agent in the active
    /// Tab with an open offer, else on the focused Panel's.
    AgentConfirmations {
        presentation: Option<orchbee_workbench_protocol::TerminalPresentationId>,
        offer: bool,
    },
    Workspace(crate::workbench_projection::ClientContextLocation),
    WorkspaceProjects(crate::workbench_projection::ClientContextLocation),
    /// Open Existing Branch ▸ of one Workspace's menu: the branches in reach of it.
    WorkspaceBranches(crate::workbench_projection::ClientContextLocation),
    /// Open Existing Branch ▸ of a Project's menu or `+`, or without a Project of the sidebar's
    /// `+`, the global menu and its key: the branches in reach of the Workspace they start from.
    Branches(Option<orchbee_workbench_protocol::WorkbenchProjectId>),
    /// One level's Change machine submenu: This computer and every saved machine. It holds the
    /// entry of the level it changes: a Workspace, a Tab, a Pane, an Agent row or a main terminal
    /// row.
    Machines(Box<Self>),
    /// One Workspace's Start Agent submenu: the Agents the new-Tab menu lists, starting there.
    WorkspaceAgents(crate::workbench_projection::ClientContextLocation),
    /// The More Agents submenu of `level`, a menu that starts Agents: every other Agent than the
    /// ones in `listed`, which that menu lists itself and a search here finds too.
    MoreAgents {
        level: Box<Self>,
        listed: Vec<&'static str>,
    },
    /// New Workspace ▸ of a Project that stands in several folders.
    WorkspaceFolders(orchbee_workbench_protocol::WorkbenchProjectId),
    /// What one row of a Ports & Processes page offers.
    ProcessesRow(DrawnProcessesRow),
    /// What the bars of a usage page can be divided by, and the way to Desktop.
    UsagePage(crate::workbench_state::DrawnContentTarget),
    /// An object entry must still belong to the exact Session snapshot that painted it.
    Drawn {
        source: DrawnMenuSource,
        target: Box<Self>,
    },
}

impl MenuTarget {
    /// Object and creation menus retain context chrome even when entered with the keyboard.
    pub(crate) fn context_menu(&self) -> bool {
        match self {
            Self::Global => false,
            Self::Drawn { target, .. } => target.context_menu(),
            _ => true,
        }
    }

    /// Whether `action` shows only once a search finds it: a key's row, which nothing runs, and in
    /// More Agents ▸ an Agent the menu beneath it lists.
    pub(crate) fn waits_for_search(&self, action: &MenuAction) -> bool {
        match (self, action) {
            (_, MenuAction::Key(_)) => true,
            (
                Self::MoreAgents { listed, .. },
                MenuAction::StartAgentInTab(agent) | MenuAction::StartAgentInChild(agent),
            ) => listed.contains(agent),
            _ => false,
        }
    }

    /// Whether each grey row says why on the row itself rather than as the candidate on the
    /// frame's edge: Move to…, as the GUI's list does.
    pub(crate) const fn reasons_on_rows(&self) -> bool {
        matches!(self, Self::ContentMoves(_) | Self::TabMoves(_))
    }

    /// Whether the menu is Open Existing Branch ▸, from whichever entry.
    pub(crate) const fn lists_branches(&self) -> bool {
        matches!(self, Self::WorkspaceBranches(_) | Self::Branches(_))
    }
}

impl crate::machine_picker::Picker {
    /// Where the row of `workspace` stands, while it shows a branch or the repositories there. A
    /// row with neither proves nothing: the Server answers a folder outside Git and a detached
    /// HEAD alike, with no branch.
    pub(crate) fn sidebar_git_directory(
        &self,
        workspace: &orchbee_workbench_protocol::WorkbenchWorkspaceId,
    ) -> Option<orchbee_workbench_protocol::WorkbenchDirectoryPath> {
        use crate::client_context::ClientContextLocation;
        self.space_checkpoint(&self.current)?
            .rows
            .iter()
            .find(|row| {
                matches!(
                    &row.target.location,
                    ClientContextLocation::Workspace { workspace_id, .. }
                        if workspace_id == workspace
                )
            })
            .filter(|row| {
                !row.git_stale
                    && row
                        .git
                        .as_ref()
                        .is_some_and(|git| git.branch.is_some() || !git.repositories.is_empty())
            })?
            .source_path()
            .cloned()
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DrawnMenuSource {
    pub(crate) session: orchbee_workbench_protocol::SessionId,
    pub(crate) revision: orchbee_workbench_protocol::WorkbenchRevision,
}

/// The exact context and snapshot behind a painted tab-strip create control.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DrawnTabCreate {
    pub(crate) source: DrawnMenuSource,
    pub(crate) location: crate::workbench_projection::ClientContextLocation,
}

/// A row of a painted Ports & Processes page, by what it is about.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DrawnProcessesRow {
    pub(crate) page: crate::workbench_state::DrawnContentTarget,
    pub(crate) row: crate::processes_page::values::RowKey,
}

/// Where a context menu opens; a menu without an anchor is centered in the overlay area.
///
/// Both variants name one cell. The renderer resolves the complete trigger containing it from the
/// frame being drawn, so a moved or covered trigger never leaves the menu on stale geometry.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MenuAnchor {
    /// The pressed cell: the menu opens on the row below its trigger, else above it.
    Pointer { column: u16, row: u16 },
    /// A cell of a keyboard-focused sidebar row: the menu opens beside that row.
    Row { column: u16, row: u16 },
}

impl MenuAnchor {
    pub(crate) const fn pointer(self) -> bool {
        matches!(self, Self::Pointer { .. })
    }
}

impl From<(u16, u16)> for MenuAnchor {
    fn from((column, row): (u16, u16)) -> Self {
        Self::Pointer { column, row }
    }
}

pub(crate) use crate::client_actions::SearchEntry;
pub use crate::client_actions::{KeyRow, MenuAction, SearchRow};

pub(crate) use crate::localization::MenuRowNote;
pub use crate::localization::{MenuHeading, MenuUnavailable};

/// Copy selection leads; the child terminal rows form a group of their own, Start in new child
/// terminal ▸ only where it lists more than the default; Zoom joins only beside another panel; Type
/// here only while another window holds the size. The Workspace's Ports & Processes follows. Change
/// machine ▸, which changes the main terminal's, joins only once another machine is saved and the
/// Session changes machines, just before Close as at every level. Close acts on the terminal the
/// menu opened on: Close panel… on the main terminal, and on a child terminal the drawer shows
/// Close child terminal…, which closes that child alone.
pub(crate) const PANE_ACTIONS: &[MenuAction] = &[
    MenuAction::CopySelection,
    MenuAction::FindInTerminal,
    MenuAction::ClearTerminal,
    MenuAction::RenamePanel,
    MenuAction::SplitPanel(PanelDirection::Right),
    MenuAction::SplitPanel(PanelDirection::Down),
    MenuAction::ChildTerminalCreation,
    MenuAction::ChildTerminalChoices,
    MenuAction::FloatPanel,
    MenuAction::Zoom,
    MenuAction::Takeover,
    MenuAction::OpenProcesses,
    MenuAction::OpenUsage,
    MenuAction::ChangeMachine,
    MenuAction::ClosePane,
    MenuAction::CloseChildTerminal,
];
/// Remove Tab from group and Close other Tabs join only when they apply, Change machine ▸ only
/// once another machine is saved and the Session changes machines.
pub(crate) const TAB_ACTIONS: &[MenuAction] = &[
    MenuAction::TabMoves,
    MenuAction::RenameTab,
    MenuAction::PinTab,
    MenuAction::ManageGroups,
    MenuAction::ChangeMachine,
    MenuAction::CloseSelectedTabs,
    MenuAction::CloseOtherTabs,
];
/// The rows that start work from this Workspace lead, those about branches only where the folder
/// its row shows is known to stand in a repository. Add a Repository… and, under Close, Close and
/// Remove Worktree… join once Git says that the Workspace has worktrees of its own.
pub(crate) const WORKSPACE_ACTIONS: &[MenuAction] = &[
    MenuAction::QuickWorkspace,
    MenuAction::NewWorktree,
    MenuAction::OpenWorktree,
    MenuAction::AddRepository,
    MenuAction::WorkspaceProjects,
    MenuAction::ChangeMachine,
    MenuAction::RenameWorkspace,
    MenuAction::OpenProcesses,
    MenuAction::OpenUsage,
    MenuAction::DeleteWorkspace,
    MenuAction::RemoveWorktree,
];
/// The rows that start work, in the one order every menu lists them. Those about branches stand
/// only where the Workspace they start from is known to stand in a repository, and a Project's
/// menu makes no Project.
pub(crate) const START_ACTIONS: &[MenuAction] = &[
    MenuAction::QuickWorkspace,
    MenuAction::NewProject,
    MenuAction::NewWorktree,
    MenuAction::OpenWorktree,
    MenuAction::WorkspaceAtDirectory,
];
/// What a Project's menu holds below the rows that start work.
pub(crate) const PROJECT_ACTIONS: &[MenuAction] =
    &[MenuAction::RenameProject, MenuAction::DeleteProject];
/// What an Agent's row shows at its end, listed hidden; a menu opens with what its row does now.
const SHOW_TIME: MenuAction = MenuAction::SidebarRowEnd {
    part: RowEndPart::Time,
    shown: false,
};
const SHOW_AGENT: MenuAction = MenuAction::SidebarRowEnd {
    part: RowEndPart::Agent,
    shown: false,
};
/// Rename and Close address the Agent's Panel, which the menu focuses before either runs. Allow
/// confirmations joins only for an Agent the Server can answer for, and Change machine ▸, which
/// changes the Agent's own terminal, only once another machine is saved and the Session changes
/// machines. What rows show at their end is one choice for every Agent's row.
pub(crate) const AGENT_ACTIONS: &[MenuAction] = &[
    MenuAction::RenamePanel,
    MenuAction::AgentConfirmations,
    MenuAction::ChangeMachine,
    SHOW_TIME,
    SHOW_AGENT,
    MenuAction::ClosePane,
    MenuAction::CloseChildTerminal,
];
/// A plain main terminal row's: Change machine ▸ joins only once another machine is saved and
/// the Session changes machines.
pub(crate) const MAIN_TERMINAL_ACTIONS: &[MenuAction] = &[
    MenuAction::RenamePanel,
    MenuAction::ChangeMachine,
    MenuAction::ClosePane,
];
/// The Tab section acts on the current Tab, keeping selection and movement reachable by keyboard.
pub(crate) const GLOBAL_ACTIONS: &[MenuAction] = &[
    MenuAction::TabCreation,
    MenuAction::NewTabToRight,
    MenuAction::DuplicateTab,
    MenuAction::RenameTab,
    MenuAction::NextTab,
    MenuAction::PreviousTab,
    MenuAction::MoveTabPrevious,
    MenuAction::MoveTabNext,
    MenuAction::MoveTabFirst,
    MenuAction::MoveTabLast,
    MenuAction::SelectAllTabs,
    MenuAction::ClearTabSelection,
    MenuAction::CloseTab,
    MenuAction::CloseTrailingTabs,
    MenuAction::LastPanel,
    MenuAction::FocusPanel(PanelDirection::Up),
    MenuAction::FocusPanel(PanelDirection::Down),
    MenuAction::FocusPanel(PanelDirection::Left),
    MenuAction::FocusPanel(PanelDirection::Right),
    MenuAction::ReopenTerminal,
    MenuAction::ClearTerminal,
    MenuAction::RenamePanel,
    MenuAction::SplitPanel(PanelDirection::Up),
    MenuAction::SplitPanel(PanelDirection::Down),
    MenuAction::SplitPanel(PanelDirection::Left),
    MenuAction::SplitPanel(PanelDirection::Right),
    MenuAction::ChildTerminalCreation,
    MenuAction::ChildTerminalChoices,
    MenuAction::PanelTerminals,
    MenuAction::NextChildTerminal,
    MenuAction::PreviousChildTerminal,
    MenuAction::ContentMoves,
    MenuAction::CloseContent,
    MenuAction::FloatPanel,
    MenuAction::ClosePane,
    MenuAction::Zoom,
    MenuAction::MovePanel(PanelDirection::Up),
    MenuAction::MovePanel(PanelDirection::Down),
    MenuAction::MovePanel(PanelDirection::Left),
    MenuAction::MovePanel(PanelDirection::Right),
    MenuAction::ResizePanel(PanelDirection::Up),
    MenuAction::ResizePanel(PanelDirection::Down),
    MenuAction::ResizePanel(PanelDirection::Left),
    MenuAction::ResizePanel(PanelDirection::Right),
    MenuAction::FindInTerminal,
    MenuAction::Copy,
    MenuAction::NextArea,
    MenuAction::ToggleAreaZoom,
    MenuAction::FloatArea,
    MenuAction::PutBackArea,
    MenuAction::AreaMerges,
    MenuAction::CloseArea,
    MenuAction::ShrinkFloatingArea,
    MenuAction::MergeFloatingArea,
    MenuAction::DockFloatingArea,
    MenuAction::CloseFloatingArea,
    MenuAction::NewWorkspace,
    MenuAction::NewProject,
    MenuAction::NewWorktree,
    MenuAction::OpenWorktree,
    MenuAction::WorkspaceAtDirectory,
    MenuAction::NextWorkspace,
    MenuAction::PreviousWorkspace,
    MenuAction::RenameWorkspace,
    MenuAction::OpenProcesses,
    MenuAction::OpenUsage,
    MenuAction::ChangeMachine,
    MenuAction::CloseWorkspace,
    MenuAction::ReopenLeftWorktrees,
    MenuAction::DeleteLeftWorktrees,
    MenuAction::Detach,
    MenuAction::Settings,
    MenuAction::Update,
    MenuAction::ShowLeftTerminals,
    MenuAction::OpenHintPage(OneTimeHint::DesktopApp),
    MenuAction::OpenHintPage(OneTimeHint::Star),
    MenuAction::OpenSearch,
    MenuAction::Machines,
    MenuAction::BrowseMachines,
    MenuAction::Sidebar,
    MenuAction::FocusSidebar,
    SHOW_TIME,
    SHOW_AGENT,
    MenuAction::Navigator,
    MenuAction::StartAgent,
    MenuAction::NextAgent,
    MenuAction::PreviousAgent,
    MenuAction::OpenNotificationTarget,
    MenuAction::AgentConfirmations,
    MenuAction::QuotaResume { resume: true },
    MenuAction::QuotaResume { resume: false },
    MenuAction::ReleasePointer,
];
/// Keys the global menu lists after every runnable row and shows only to a search: each works
/// only in its mode or picks among targets, so its row runs nothing and says where the key works.
pub(crate) const KEY_ROWS: &[MenuAction] = {
    use crate::localization::PrefixDesc as D;
    use crate::machine_picker::SidebarCommand as S;
    &[
        MenuAction::Key(KeyRow::Prefix(D::SelectTabDigit)),
        MenuAction::Key(KeyRow::Prefix(D::LiteralPrefix)),
        MenuAction::Key(KeyRow::Prefix(D::DismissPrefix)),
        MenuAction::Key(KeyRow::Copy(D::CopyMove)),
        MenuAction::Key(KeyRow::Copy(D::CopyWord)),
        MenuAction::Key(KeyRow::Copy(D::CopyParagraph)),
        MenuAction::Key(KeyRow::Copy(D::CopyPage)),
        MenuAction::Key(KeyRow::Copy(D::CopyEnds)),
        MenuAction::Key(KeyRow::Copy(D::CopySearch)),
        MenuAction::Key(KeyRow::Copy(D::CopyRepeatSearch)),
        MenuAction::Key(KeyRow::Copy(D::CopyReverseSearch)),
        MenuAction::Key(KeyRow::Copy(D::CopySelection)),
        MenuAction::Key(KeyRow::Copy(D::CopySubmit)),
        MenuAction::Key(KeyRow::Copy(D::CopyExit)),
        MenuAction::Key(KeyRow::Sidebar(S::Previous)),
        MenuAction::Key(KeyRow::Sidebar(S::Next)),
        MenuAction::Key(KeyRow::Sidebar(S::First)),
        MenuAction::Key(KeyRow::Sidebar(S::Last)),
        MenuAction::Key(KeyRow::Sidebar(S::Expand)),
        MenuAction::Key(KeyRow::Sidebar(S::Collapse)),
        MenuAction::Key(KeyRow::Sidebar(S::Activate)),
        MenuAction::Key(KeyRow::Sidebar(S::OpenMenu)),
        MenuAction::Key(KeyRow::Sidebar(S::MoveUp)),
        MenuAction::Key(KeyRow::Sidebar(S::MoveDown)),
        MenuAction::Key(KeyRow::Sidebar(S::NewWorkspace)),
        MenuAction::Key(KeyRow::Sidebar(S::Search)),
        MenuAction::Key(KeyRow::Sidebar(S::Exit)),
    ]
};

/// Resolves only bindings whose dispatch target has the same meaning as this menu entry.
///
/// Stable metadata identity is deliberately insufficient here: a prefix action aimed at the
/// current Tab, Workspace, or Pane must not be advertised for an exact background menu target.
pub(crate) fn menu_binding_action(
    target: &crate::action_menu::MenuTarget,
    action: crate::action_menu::MenuAction,
) -> Option<PrefixAction> {
    use crate::action_menu::{MenuAction as M, MenuTarget as T};
    use crate::localization::PrefixDesc as D;
    use ClientAction as A;

    if let T::Drawn { target, .. } = target {
        return menu_binding_action(target, action);
    }

    let action = match (target, action) {
        (T::Global, M::NewWorkspace) => PrefixAction::Client(A::RequestWorkspaceCreate),
        (T::Create(None), M::QuickWorkspace) => PrefixAction::Client(A::RequestQuickWorkspace),
        (T::Global | T::Create(None), M::NewWorktree) => {
            PrefixAction::Client(A::RequestWorktreeCreate)
        }
        (T::Global | T::Create(None), M::OpenWorktree) => {
            PrefixAction::Client(A::RequestWorktreeOpen)
        }
        (T::Global, M::SplitPanel(direction)) => PrefixAction::Client(A::SplitPanel(direction)),
        (T::Global, M::ClosePane) => PrefixAction::Client(A::ClosePanel),
        (T::Global, M::CloseTab) => PrefixAction::Client(A::RequestCloseTab),
        (T::Global, M::Zoom) => PrefixAction::Client(A::ToggleZoom),
        (T::Global, M::MovePanel(direction)) => PrefixAction::Client(A::MovePanel(direction)),
        (T::Global, M::RenameTab) => PrefixAction::Client(A::RequestRenameTab),
        (T::Global, M::RenamePanel) => PrefixAction::Client(A::RequestRenamePanel),
        (T::Global, M::ClearTerminal) => PrefixAction::Client(A::ClearTerminal),
        // The Panel menu focuses its Panel first, so the key acts on the same Panel.
        (T::Global | T::Pane(_), M::FindInTerminal) => PrefixAction::Client(A::FindInTerminal),
        (T::Global, M::LastPanel) => PrefixAction::Client(A::FocusLastPanel),
        (T::Global, M::Copy) => PrefixAction::Client(A::EnterCopyMode),
        (T::Global, M::Settings) => PrefixAction::Client(A::OpenSettings),
        (T::Global, M::Update) => PrefixAction::Client(A::Update),
        (T::Global, M::OpenSearch) => PrefixAction::Client(A::OpenSearch),
        (T::Global, M::Machines) => PrefixAction::Client(A::OpenMachines),
        (T::Global, M::BrowseMachines) => PrefixAction::Client(A::BrowseMachines),
        (T::Global, M::Sidebar) => PrefixAction::SidebarToggle,
        (T::Global, M::Navigator) => PrefixAction::NavigatorToggle,
        (T::Global, M::StartAgent) => PrefixAction::Client(A::StartAgent),
        (T::Global, M::OpenNotificationTarget) => PrefixAction::Client(A::OpenNotificationTarget),
        (T::Global, M::AgentConfirmations) => PrefixAction::Client(A::AgentConfirmations),
        (T::Global, M::ReleasePointer) => PrefixAction::Client(A::TogglePointerCapture),
        (T::Global, M::Detach) => PrefixAction::Client(A::Exit),
        (T::Global, M::NextTab) => PrefixAction::Client(A::SelectNextTab),
        (T::Global, M::PreviousTab) => PrefixAction::Client(A::SelectPreviousTab),
        (T::Global, M::NextChildTerminal) => PrefixAction::Client(A::NextPresentation),
        (T::Global, M::PreviousChildTerminal) => PrefixAction::Client(A::PreviousPresentation),
        (T::Global, M::ContentMoves) => PrefixAction::Client(A::OpenContentMoves),
        (T::Global, M::NextArea) => PrefixAction::Client(A::NextArea),
        (T::Global, M::ToggleAreaZoom) => PrefixAction::Client(A::ToggleAreaZoom),
        (T::Global, M::NextWorkspace) => PrefixAction::Client(A::SelectNextContext),
        (T::Global, M::PreviousWorkspace) => PrefixAction::Client(A::SelectPreviousContext),
        (T::Global, M::RenameWorkspace) => PrefixAction::Client(A::RequestWorkspaceRename),
        (T::Global, M::CloseWorkspace) => PrefixAction::Client(A::RequestWorkspaceClose),
        (T::Global, M::FocusPanel(direction)) => PrefixAction::Client(A::MovePanelFocus(direction)),
        (T::Global, M::ResizePanel(direction)) => PrefixAction::Client(A::ResizePane { direction }),
        (T::Global, M::NextAgent) => PrefixAction::Client(A::NextAgent),
        (T::Global, M::PreviousAgent) => PrefixAction::Client(A::PreviousAgent),
        (T::Global, M::FocusSidebar) => PrefixAction::Client(A::FocusBusinessSidebar),
        (T::Global, M::ConfiguredCommand(id)) => PrefixAction::Client(A::ConfiguredCommand(id)),
        (T::Global, M::Key(KeyRow::Prefix(D::SelectTabDigit))) => PrefixAction::SelectTabDigit,
        (T::Global, M::Key(KeyRow::Prefix(D::LiteralPrefix))) => {
            PrefixAction::Client(A::ForwardLiteralPrefix)
        }
        (T::Global, M::Key(KeyRow::Prefix(D::DismissPrefix))) => {
            PrefixAction::Client(A::DismissPrefix)
        }
        (T::TabCreate(_) | T::TabProfiles(_), M::NewTab) => PrefixAction::Client(A::CreateTab),
        _ => return None,
    };
    Some(action)
}
/// One presentation revision of the open menu. Every revision mints a distinct token; an
/// availability refresh, and a Change machine list's newer reading of its machines, keep the
/// lineage of the revision they refresh, because they leave the rows, the selection and the
/// viewport as they were, and the list's rows keep the machine each one names.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct MenuToken {
    revision: u64,
    lineage: u64,
}

impl MenuToken {
    /// Whether this token is `earlier` or a later revision that only refreshed availability since.
    pub(crate) const fn refreshes(self, earlier: Self) -> bool {
        self.lineage == earlier.lineage && self.revision >= earlier.revision
    }
}

/// The local chrome actions owned by an open menu surface.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MenuControl {
    /// Returns from a cascaded submenu to its parent with the opening row as the candidate.
    Back,
    /// Returns from a cascaded submenu to its parent with this other parent row as the candidate.
    ParentRow(usize),
    /// A split row's `▸`: opens the row's submenu instead of running the row.
    OpenSubmenu(usize),
    /// A filter in Search's strip, or the strip's arrow that shows the filter before or after.
    Filter(crate::localization::SearchFilter),
    Close,
}

/// What input the exact retained menu snapshot currently admits.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum MenuInputReadiness {
    /// The owner retains capture, but no ordinary key may mutate this surface.
    Recovery,
    /// The whole surface is still the admitted owner while an exact row proof is renewed.
    Continuation,
    /// The selected row has a fresh exact draw and may activate.
    ActivationReady,
}

/// One exact input snapshot for the retained menu surface.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct MenuInputContext {
    token: MenuToken,
    phase: PresentationPhase,
    readiness: MenuInputReadiness,
}

impl MenuInputContext {
    #[cfg(test)]
    pub(crate) const fn token(self) -> MenuToken {
        self.token
    }

    pub(crate) const fn phase(self) -> PresentationPhase {
        self.phase
    }

    pub(crate) const fn readiness(self) -> MenuInputReadiness {
        self.readiness
    }

    pub(crate) const fn activation_ready(self) -> bool {
        matches!(self.readiness, MenuInputReadiness::ActivationReady)
    }

    pub(crate) const fn recovery_only(mut self) -> Self {
        self.readiness = MenuInputReadiness::Recovery;
        self
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct MenuDraw {
    pub(crate) token: MenuToken,
    pub(crate) first: usize,
    pub(crate) visible_rows: usize,
    pub(crate) selected: usize,
    /// False while a pointer-opened menu has not yet revealed a candidate.
    pub(crate) candidate_visible: bool,
    /// Result positions map back to the admitted action snapshot, including when filtering.
    pub(crate) result_actions: Vec<usize>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct MenuSearchChild {
    pub(crate) parent: MenuAction,
    pub(crate) source: MenuTarget,
    pub(crate) actions: Vec<MenuAction>,
    pub(crate) labels: Vec<Option<String>>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct MenuDrawProof {
    token: MenuToken,
    first: usize,
    visible_rows: usize,
    selected: usize,
    candidate_visible: bool,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum MenuSelection {
    Previous,
    Next,
    First,
    Last,
    /// A window's worth of rows up or down a listing, stopping at its ends.
    PageUp,
    PageDown,
}

pub(crate) struct TerminalCue {
    pub(crate) presentation: orchbee_workbench_protocol::TerminalPresentationId,
    pub(crate) state: Option<orchbee_workbench_protocol::MetadataState>,
    /// The machine the terminal runs on, where that differs from the one above it: a main
    /// terminal's Tab, a child's main terminal.
    pub(crate) mark: Option<crate::machine_marks::Mark>,
}

#[derive(Clone, Copy)]
pub(crate) struct MenuView<'a> {
    pub(crate) source: &'a MenuTarget,
    pub(crate) context_menu: bool,
    pub(crate) has_parent: bool,
    /// A menu opened from the global menu or Search, which goes on in its box: as wide and as
    /// tall, in the same place, without the strip.
    pub(crate) in_box: bool,
    /// The parent's row that opened this submenu, whose name a submenu in the box goes by.
    pub(crate) opened_by: Option<&'a MenuAction>,
    pub(crate) title: &'a str,
    pub(crate) labels: &'a [Option<String>],
    pub(crate) terminal_cues: &'a [TerminalCue],
    /// The machine each folder row's folder is on, by action index, where that is not this
    /// computer.
    pub(crate) folder_marks: &'a [Option<crate::machine_marks::Mark>],
    pub(crate) notes: &'a [Option<MenuRowNote>],
    pub(crate) tabs: Option<&'a TabMenuPresentation>,
    /// A Change machine list's rows, one per `MoveToMachine` index.
    pub(crate) machines: Option<&'a [crate::machine_change::Row]>,
    /// The color of the saved machine the Workspace runs on, which ends its Change machine row.
    pub(crate) here_color: Option<crate::machine_color::MachineColor>,
    pub(crate) actions: &'a [MenuAction],
    pub(crate) unavailable: &'a [Option<MenuUnavailable>],
    #[cfg(test)]
    pub(crate) result_actions: &'a [usize],
    pub(crate) query: Option<&'a str>,
    /// The query cursor's byte offset; always a grapheme boundary of `query`.
    pub(crate) query_cursor: usize,
    pub(crate) search_children: &'a [MenuSearchChild],
    /// The global menu's rows, which its owner lists rather than the renderer filters.
    pub(crate) listing: Option<&'a Listing>,
    /// Search's filter and the rows it adds to the Actions.
    pub(crate) search: Option<SearchView<'a>>,
    pub(crate) selected: usize,
    pub(crate) pending_selected_action: Option<&'a MenuAction>,
    pub(crate) first: usize,
    pub(crate) follow_selection: bool,
    pub(crate) token: MenuToken,
    pub(crate) anchor: Option<MenuAnchor>,
    /// The selected row is retained for navigation but painted and admitted as no candidate.
    pub(crate) candidate_hidden: bool,
    /// The menu's work starts from the Workspace the person is in, as that of the keys does.
    pub(crate) starts_here: bool,
    pub(crate) transferring: bool,
}

impl MenuView<'_> {
    pub(crate) fn result_separator_before(&self, results: &[usize], position: usize) -> bool {
        // A listing's groups are parted by their headings alone.
        self.listing.is_none()
            && position > 0
            && self.query.is_none_or(str::is_empty)
            && separator_before(self.source, self.actions, results[position])
    }

    /// A group heading belongs to the row it introduces, so it is shown even when that row is the
    /// first one visible.
    pub(crate) fn result_heading_before(
        &self,
        results: &[usize],
        position: usize,
    ) -> Option<MenuHeading> {
        if let Some(listing) = self.listing {
            return listing.rows.get(position).and_then(|row| row.heading);
        }
        self.query
            .is_none_or(str::is_empty)
            .then(|| heading_before(self.source, self.actions, results[position]))
            .flatten()
    }

    pub(crate) fn result_row_height(&self, results: &[usize], first: usize, end: usize) -> usize {
        end.saturating_sub(first)
            + (first + 1..end)
                .filter(|position| self.result_separator_before(results, *position))
                .count()
            + (first..end)
                .filter(|position| self.result_heading_before(results, *position).is_some())
                .count()
    }

    pub(crate) fn first_visible_result_row(
        &self,
        rows: usize,
        results: &[usize],
        selected: usize,
    ) -> usize {
        let rows = rows.max(1);
        if results.is_empty() {
            return 0;
        }
        let selected = selected.min(results.len() - 1);
        let mut maximum = results.len().saturating_sub(1);
        while maximum > 0 && self.result_row_height(results, maximum - 1, results.len()) <= rows {
            maximum -= 1;
        }
        let mut first = self.first.min(maximum);
        if !self.follow_selection {
            return first;
        }
        if selected < first {
            first = selected;
        }
        while first < selected && self.result_row_height(results, first, selected + 1) > rows {
            first += 1;
        }
        first.min(maximum)
    }
}

pub(crate) const MAXIMUM_ACTION_MENU_QUERY_BYTES: usize = 128;
/// The longest menu: a Tab menu with every group of its Workspace, or the global menu with every
/// built-in row, every key row and up to 64 configured commands.
const MAXIMUM_MENU_ROWS: usize = orchbee_workbench_protocol::MAXIMUM_TAB_GROUPS_PER_CONTEXT + 128;
/// The longest list of branches: what a Server surveys and the checkouts beside them.
pub(crate) const MAXIMUM_BRANCH_ROWS: usize = 2048;
/// The rows a submenu's list holds without a query leading it, as in the window. More Agents ▸
/// shows no more than these at once.
pub(crate) const ROWS_WITHOUT_QUERY: usize = 12;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum GlobalMenuGroup {
    Tab,
    Panel,
    /// New child terminal and Start in new child terminal ▸, as in the Panel menu.
    ChildCreation,
    /// The Areas of Tabs: the next one, and the floating Area this window shows.
    Area,
    Workspace,
    Client,
    Other,
}

fn global_menu_group(action: &MenuAction) -> GlobalMenuGroup {
    match action {
        MenuAction::TabCreation
        | MenuAction::NewTabToRight
        | MenuAction::DuplicateTab
        | MenuAction::RenameTab
        | MenuAction::NextTab
        | MenuAction::PreviousTab
        | MenuAction::MoveTabPrevious
        | MenuAction::MoveTabNext
        | MenuAction::MoveTabFirst
        | MenuAction::MoveTabLast
        | MenuAction::SelectAllTabs
        | MenuAction::ClearTabSelection
        | MenuAction::CloseTab
        | MenuAction::CloseTrailingTabs
        | MenuAction::TabMoves
        | MenuAction::GroupMoves
        | MenuAction::MoveTab(_) => GlobalMenuGroup::Tab,
        MenuAction::SplitPanel(_)
        | MenuAction::Zoom
        | MenuAction::Copy
        | MenuAction::CopySelection
        | MenuAction::ClosePane
        | MenuAction::MovePanel(_)
        | MenuAction::FocusPanel(_)
        | MenuAction::ResizePanel(_)
        | MenuAction::RenamePanel
        | MenuAction::PanelTerminals
        | MenuAction::NextChildTerminal
        | MenuAction::PreviousChildTerminal
        | MenuAction::ContentMoves
        | MenuAction::MoveContent(_)
        | MenuAction::CloseContent
        | MenuAction::FloatPanel => GlobalMenuGroup::Panel,
        MenuAction::FindInTerminal
        | MenuAction::ClearTerminal
        | MenuAction::ReopenTerminal
        | MenuAction::LastPanel => GlobalMenuGroup::Panel,
        MenuAction::ChildTerminalCreation | MenuAction::ChildTerminalChoices => {
            GlobalMenuGroup::ChildCreation
        }
        MenuAction::NextArea
        | MenuAction::ToggleAreaZoom
        | MenuAction::FloatArea
        | MenuAction::PutBackArea
        | MenuAction::AreaMerges
        | MenuAction::MergeArea(_)
        | MenuAction::CloseArea
        | MenuAction::ShrinkFloatingArea
        | MenuAction::MergeFloatingArea
        | MenuAction::DockFloatingArea
        | MenuAction::CloseFloatingArea => GlobalMenuGroup::Area,
        MenuAction::NewWorkspace
        | MenuAction::NewProject
        | MenuAction::NewWorktree
        | MenuAction::OpenWorktree
        | MenuAction::WorkspaceAtDirectory
        | MenuAction::NextWorkspace
        | MenuAction::PreviousWorkspace
        | MenuAction::RenameWorkspace
        | MenuAction::OpenProcesses
        | MenuAction::OpenUsage
        | MenuAction::ChangeMachine
        | MenuAction::CloseWorkspace
        | MenuAction::ReopenLeftWorktrees
        | MenuAction::DeleteLeftWorktrees => GlobalMenuGroup::Workspace,
        MenuAction::Detach => GlobalMenuGroup::Client,
        _ => GlobalMenuGroup::Other,
    }
}

/// The rows that start an Agent in a new terminal, and the way to more of them.
const fn agent_row(action: &MenuAction) -> bool {
    matches!(
        action,
        MenuAction::StartAgentInTab(_) | MenuAction::StartAgentInChild(_) | MenuAction::MoreAgents
    )
}

/// The heading of a level's Change machine list: a Workspace or a Tab lists where its later
/// terminals start, a Panel or a terminal where it runs.
fn machines_heading(level: &MenuTarget) -> MenuHeading {
    if matches!(level, MenuTarget::Workspace(_) | MenuTarget::Tab(_)) {
        MenuHeading::NewTerminalsOpenOn
    } else {
        MenuHeading::RunsOn
    }
}

fn heading_before(
    source: &MenuTarget,
    actions: &[MenuAction],
    index: usize,
) -> Option<MenuHeading> {
    let previous = index.checked_sub(1).map(|index| &actions[index]);
    if let MenuTarget::Machines(level) = source {
        return (index == 0).then(|| machines_heading(level));
    }
    if matches!(source, MenuTarget::UsagePage(_)) {
        return (index == 0 && matches!(actions[index], MenuAction::UsageAct(Act::Divide(_))))
            .then_some(MenuHeading::DivideBy);
    }
    // Move to… groups the places it lists as the GUI's list does.
    if matches!(source, MenuTarget::ContentMoves(_)) {
        let heading = move_heading(&actions[index])?;
        return (previous.and_then(move_heading) != Some(heading)).then_some(heading);
    }
    // Move Tab To… groups the Areas and Workspaces it lists as the GUI's list does.
    if matches!(source, MenuTarget::TabMoves(_)) {
        let heading = tab_move_heading(&actions[index])?;
        return (previous.and_then(tab_move_heading) != Some(heading)).then_some(heading);
    }
    // The branches on disk lead Open Existing Branch ▸; without any, its rows need no heading.
    let on_disk = |action: &MenuAction| match action {
        MenuAction::OpenBranch(branch) => Some(branch.on_disk),
        _ => None,
    };
    match (previous.and_then(on_disk), on_disk(&actions[index])) {
        (None, Some(true)) => Some(MenuHeading::OnDisk),
        (Some(true), Some(false)) => Some(MenuHeading::OtherBranches),
        _ => None,
    }
}

/// The group of Move to… a row lists its place under; the new Tab and the new floating window lead
/// the list under none.
fn move_heading(action: &MenuAction) -> Option<MenuHeading> {
    let MenuAction::MoveContent(row) = action else {
        return None;
    };
    match row {
        ContentMove::IntoTab(_) | ContentMove::NoOtherTab => Some(MenuHeading::IntoTab),
        ContentMove::Area(_) => Some(MenuHeading::NewTabInArea),
        ContentMove::Workspace(_) => Some(MenuHeading::OtherWorkspace),
        ContentMove::NewTab | ContentMove::Float => None,
    }
}

/// The group of Move Tab To… a row lists its place under; the new Areas and the new floating window
/// lead the list under none.
fn tab_move_heading(action: &MenuAction) -> Option<MenuHeading> {
    match action {
        MenuAction::MoveTab(crate::client_actions::TabMove::Area(_)) => Some(MenuHeading::Area),
        MenuAction::MoveTab(crate::client_actions::TabMove::Workspace(_)) => {
            Some(MenuHeading::OtherWorkspace)
        }
        _ => None,
    }
}

/// The rows that start work, which lead the menu of a Workspace or a Project as one group.
const fn start_row(action: &MenuAction) -> bool {
    matches!(
        action,
        MenuAction::WorkspaceAgents
            | MenuAction::QuickWorkspace
            | MenuAction::WorkspaceFolders
            | MenuAction::NewWorktree
            | MenuAction::OpenWorktree
            | MenuAction::WorkspaceAtDirectory
            | MenuAction::AddRepository
    )
}

fn separator_before(source: &MenuTarget, actions: &[MenuAction], index: usize) -> bool {
    if index == 0 {
        return false;
    }
    let action = &actions[index];
    let previous = &actions[index - 1];
    if matches!(source, MenuTarget::Global) {
        return global_menu_group(previous) != global_menu_group(action);
    }
    // New child terminal and Start in new child terminal ▸ form their own group wherever they
    // stand.
    let child_creation = |action: &MenuAction| {
        matches!(
            action,
            MenuAction::ChildTerminalCreation | MenuAction::ChildTerminalChoices
        )
    };
    if child_creation(action) != child_creation(previous) {
        return true;
    }
    if matches!(source, MenuTarget::Workspace(_)) {
        // The close row forms the trailing section.
        return start_row(previous) && !start_row(action)
            || matches!(action, MenuAction::DeleteWorkspace);
    }
    match action {
        // New Workspace and New Project… ask nothing of Git; the ways into a branch or a folder
        // follow as their own group.
        _ if matches!(previous, MenuAction::NewProject) => true,
        // The rows of a Ports & Processes page group their actions as the GUI's menus do.
        MenuAction::ProcessesAct(act) => {
            !matches!(previous, MenuAction::ProcessesAct(other) if other.group() == act.group())
        }
        MenuAction::RenameProject => start_row(previous),
        // That there are more branches is no branch.
        MenuAction::BranchesNote(_) => true,
        // What every Agent's row shows is no act on this one.
        MenuAction::SidebarRowEnd { .. } => !matches!(previous, MenuAction::SidebarRowEnd { .. }),
        // A menu's Agents follow its shells as their own section.
        action if agent_row(action) => !agent_row(previous),
        // The pane's copy row is its own group above the split and close commands.
        MenuAction::SplitPanel(_) => matches!(previous, MenuAction::CopySelection),
        // A Tab menu's close section starts before its first close row, as an Area menu's does,
        // and a page's own rows stand apart, as in Desktop.
        MenuAction::CloseSelectedTabs | MenuAction::CloseArea | MenuAction::CopyPageUrl => true,
        MenuAction::UsageAct(Act::ShowInDesktop)
        | MenuAction::CreateWorkspaceProject
        | MenuAction::RenameWorkspace
        | MenuAction::DeleteWorkspace
        | MenuAction::DeleteProject
        | MenuAction::RemoveWorktree
        | MenuAction::ManageGroups
        | MenuAction::CreateGroup
        | MenuAction::Ungroup
        | MenuAction::ManageMachines
        | MenuAction::ClosePane
        | MenuAction::CloseChildTerminal
        | MenuAction::CloseContent => true,
        _ => false,
    }
}

struct Menu {
    source: MenuTarget,
    labels: Vec<Option<String>>,
    notes: Vec<Option<MenuRowNote>>,
    tabs: Option<TabMenuPresentation>,
    machines: Option<Vec<crate::machine_change::Row>>,
    here_color: Option<crate::machine_color::MachineColor>,
    title: String,
    actions: Vec<MenuAction>,
    unavailable: Vec<Option<MenuUnavailable>>,
    result_actions: Vec<usize>,
    query: Option<LineEditor>,
    search_children: Vec<MenuSearchChild>,
    /// The global menu lists its rows itself, in its language and by what ran in this run.
    listing: Option<ListingState>,
    pending_selected_action: Option<MenuAction>,
    selected: usize,
    first: usize,
    visible_rows: usize,
    follow_selection: bool,
    token: MenuToken,
    drawn: Option<MenuDrawProof>,
    /// The draw an availability refresh or a machine reading revoked, still on screen until the
    /// next presented frame.
    refreshed_draw: Option<MenuDrawProof>,
    surface_presented: bool,
    anchor: Option<MenuAnchor>,
    candidate_hidden: bool,
    starts_here: bool,
}

/// How many choices the global menu and Search remember, for their ties as well as their rows.
const RECENT_MEMORY: usize = 20;

struct ListingState {
    locale: crate::localization::Locale,
    /// What was chosen in this run, the latest first.
    recent: Vec<MenuAction>,
    listing: Listing,
    /// Search's filter and its rows besides the Actions; none for the global menu.
    search: Option<search::SearchState>,
}

impl Menu {
    /// Every column a row holds follows the rows: the first `kept` rows keep theirs, and the rows
    /// after them start with nothing.
    fn fit_rows(&mut self, kept: usize) {
        let count = self.actions.len();
        self.labels.truncate(kept);
        self.labels.resize(count, None);
        self.notes.truncate(kept);
        self.notes.resize(count, None);
        self.unavailable.truncate(kept);
        self.unavailable.resize(count, None);
        if let Some(tabs) = &mut self.tabs {
            tabs.rows.truncate(kept);
            tabs.rows.resize(count, TabMenuScope::Addressed);
        }
    }

    /// Lists the global menu's rows again for its query and what it knows now. A new query starts
    /// at the first row; anything else keeps the candidate on the row it was, where it still is.
    fn relist(&mut self, query_changed: bool) {
        let Some(state) = &mut self.listing else {
            return;
        };
        let kept = (!query_changed)
            .then(|| {
                self.result_actions
                    .get(self.selected)
                    .and_then(|index| self.actions.get(*index))
                    .cloned()
            })
            .flatten();
        state.listing = listing::list(
            &listing::Rows {
                actions: &self.actions,
                labels: &self.labels,
                scopes: self.tabs.as_ref().map(|tabs| tabs.rows.as_slice()),
                unavailable: &self.unavailable,
                children: &self.search_children,
                locale: state.locale,
                recent: &state.recent,
                search: state.search.as_ref().map(search::SearchState::view),
            },
            self.query.as_ref().map_or("", LineEditor::text),
        );
        self.result_actions = state.listing.rows.iter().map(|row| row.action).collect();
        let selectable =
            |position: &usize| self.unavailable[self.result_actions[*position]].is_none();
        let kept = kept.and_then(|action| {
            (0..self.result_actions.len())
                .find(|position| self.actions[self.result_actions[*position]] == action)
                .filter(selectable)
        });
        let preferred = state
            .listing
            .preferred
            .filter(|position| *position < self.result_actions.len() && selectable(position));
        self.selected = kept
            .or(preferred)
            .or_else(|| (0..self.result_actions.len()).find(selectable))
            .unwrap_or(0);
        if query_changed {
            self.first = 0;
        }
        self.pending_selected_action = None;
    }

    /// Where a key moves a listing's candidate: only to rows that can run, stopping at either end.
    /// After a scroll took the candidate out of view, Up or Down first brings it back.
    fn listed_selection(&self, selection: MenuSelection) -> Option<usize> {
        let selectable =
            |position: &usize| self.unavailable[self.result_actions[*position]].is_none();
        let count = self.result_actions.len();
        let hidden = self.drawn.is_some_and(|draw| {
            !(draw.first..draw.first.saturating_add(draw.visible_rows)).contains(&self.selected)
        });
        if !self.follow_selection
            && hidden
            && !matches!(selection, MenuSelection::First | MenuSelection::Last)
        {
            return Some(self.selected);
        }
        // A page keeps one row of the window it leaves in view.
        let page = self
            .drawn
            .map_or(1, |draw| draw.visible_rows.saturating_sub(1).max(1));
        match selection {
            MenuSelection::Previous => (0..self.selected).rev().find(selectable),
            MenuSelection::Next => (self.selected.saturating_add(1)..count).find(selectable),
            MenuSelection::First => (0..count).find(selectable),
            MenuSelection::Last => (0..count).rev().find(selectable),
            MenuSelection::PageUp => {
                let target = self.selected.saturating_sub(page);
                (target..self.selected)
                    .find(selectable)
                    .or_else(|| (0..target).rev().find(selectable))
            }
            MenuSelection::PageDown => {
                let target = self
                    .selected
                    .saturating_add(page)
                    .min(count.saturating_sub(1));
                (self.selected.saturating_add(1)..=target)
                    .rev()
                    .find(selectable)
                    .or_else(|| (target.saturating_add(1)..count).find(selectable))
            }
        }
    }
}

/// The most rows a menu of `source` holds.
const fn most_rows(source: &MenuTarget) -> usize {
    if source.lists_branches() {
        MAXIMUM_BRANCH_ROWS
    } else {
        MAXIMUM_MENU_ROWS
    }
}

/// Whether a query leads the rows of a menu wherever it opens.
fn leads_with_query(source: &MenuTarget, actions: &[MenuAction]) -> bool {
    match source {
        MenuTarget::Global | MenuTarget::TabCreate(_) => true,
        MenuTarget::MoreAgents { .. }
        | MenuTarget::WorkspaceBranches(_)
        | MenuTarget::Branches(_) => unsearched(source, actions).len() > ROWS_WITHOUT_QUERY,
        // Past eight saved machines the list leads with its query row; This computer is the one
        // row that is no saved machine.
        MenuTarget::Machines(_) => {
            actions
                .iter()
                .filter(|action| matches!(action, MenuAction::MoveToMachine(_)))
                .count()
                > crate::machine_settings::FILTER_THRESHOLD + 1
        }
        _ => false,
    }
}

/// The rows of a menu that no search chose: those that wait for a search are not among them, as
/// the renderer shows it.
fn unsearched(source: &MenuTarget, actions: &[MenuAction]) -> Vec<usize> {
    (0..actions.len())
        .filter(|index| !source.waits_for_search(&actions[*index]))
        .collect()
}

fn empty_query() -> LineEditor {
    LineEditor::new(
        String::new(),
        LengthLimit::Bytes(MAXIMUM_ACTION_MENU_QUERY_BYTES),
    )
}

/// Whether no result names the same action twice.
fn distinct(results: &[usize]) -> bool {
    let mut seen = results.to_vec();
    seen.sort_unstable();
    seen.windows(2).all(|pair| pair[0] != pair[1])
}

/// A parent kept painted, without input, beside its cascaded child.
///
/// It is a frozen projection for drawing only; returning reopens the parent through its owner.
#[derive(Clone, Debug)]
pub(crate) struct RetainedMenu {
    source: MenuTarget,
    title: String,
    labels: Vec<Option<String>>,
    notes: Vec<Option<MenuRowNote>>,
    tabs: Option<TabMenuPresentation>,
    machines: Option<Vec<crate::machine_change::Row>>,
    here_color: Option<crate::machine_color::MachineColor>,
    actions: Vec<MenuAction>,
    unavailable: Vec<Option<MenuUnavailable>>,
    #[cfg(test)]
    result_actions: Vec<usize>,
    first: usize,
    open_row: usize,
    token: MenuToken,
    anchor: Option<MenuAnchor>,
    starts_here: bool,
}

impl RetainedMenu {
    pub(crate) fn set_title(&mut self, title: &str) {
        title.clone_into(&mut self.title);
    }

    /// The parent as last drawn, with its opening row as the selected row. Its window follows that
    /// row, so a resize can never scroll the row a submenu is level with out of view.
    pub(crate) fn view(&self, has_parent: bool) -> MenuView<'_> {
        MenuView {
            source: &self.source,
            context_menu: true,
            has_parent,
            in_box: false,
            opened_by: None,
            title: &self.title,
            labels: &self.labels,
            terminal_cues: &[],
            folder_marks: &[],
            notes: &self.notes,
            tabs: self.tabs.as_ref(),
            machines: self.machines.as_deref(),
            here_color: self.here_color,
            actions: &self.actions,
            unavailable: &self.unavailable,
            #[cfg(test)]
            result_actions: &self.result_actions,
            query: None,
            query_cursor: 0,
            search_children: &[],
            listing: None,
            search: None,
            selected: self.open_row,
            pending_selected_action: None,
            first: self.first,
            follow_selection: true,
            token: self.token,
            anchor: self.anchor,
            candidate_hidden: false,
            starts_here: self.starts_here,
            transferring: false,
        }
    }

    /// The action on one painted row. A cascade parent is a context menu without a query, so its
    /// rows are its actions in order.
    pub(crate) fn row_action(&self, row: usize) -> Option<&MenuAction> {
        self.actions.get(row)
    }
}

#[derive(Default)]
pub(crate) struct ActionMenu {
    next: u64,
    menu: Option<Menu>,
    confirmed: Option<MenuAction>,
    /// A click confirmed the action; a child it opens starts without a candidate.
    confirmed_by_pointer: bool,
    /// Right or the row's `▸` confirmed a split row, so it opens its submenu instead of running.
    confirmed_opening: bool,
    presentation: PresentationPhase,
    /// What the global menu ran in this run, the latest first, which its listing puts first.
    recent: Vec<MenuAction>,
    /// Whether the menu last closed by taking a row; a submenu the row opens starts over.
    chosen: bool,
}

impl ActionMenu {
    fn allocate(&mut self) -> Option<MenuToken> {
        self.next = self.next.checked_add(1)?;
        Some(MenuToken {
            revision: self.next,
            lineage: self.next,
        })
    }

    /// The row the candidate stands on: the one a query's pending choice names, else the selected
    /// row of the results.
    pub(crate) fn selected_action(&self) -> Option<MenuAction> {
        let menu = self.menu.as_ref()?;
        menu.pending_selected_action.clone().or_else(|| {
            menu.result_actions
                .get(menu.selected)
                .and_then(|index| menu.actions.get(*index))
                .cloned()
        })
    }

    pub(crate) fn select_action(&mut self, action: MenuAction) {
        if self.menu.as_ref().is_some_and(|menu| {
            menu.listing.is_none()
                && menu
                    .query
                    .as_ref()
                    .is_some_and(|query| !query.text().is_empty())
                && menu.actions.contains(&action)
        }) {
            let Some(token) = self.allocate() else {
                self.cancel();
                return;
            };
            let Some(menu) = &mut self.menu else {
                return;
            };
            menu.pending_selected_action = Some(action);
            menu.selected = 0;
            menu.first = 0;
            menu.follow_selection = true;
            menu.candidate_hidden = false;
            menu.visible_rows = 0;
            menu.token = token;
            menu.drawn = None;
            return;
        }
        if let Some(index) = self.menu.as_ref().and_then(|menu| {
            // Only a row that can run takes a listing's candidate.
            menu.result_actions.iter().position(|action_index| {
                menu.actions.get(*action_index) == Some(&action)
                    && (menu.listing.is_none() || menu.unavailable[*action_index].is_none())
            })
        }) {
            self.select_row(index);
        }
    }
    /// Puts the candidate on the first row that can run.
    pub(crate) fn select_first_available(&mut self) {
        if let Some(index) = self.menu.as_ref().and_then(|menu| {
            menu.result_actions
                .iter()
                .position(|action_index| menu.unavailable[*action_index].is_none())
        }) {
            self.select_row(index);
        }
    }

    pub(crate) fn key(&mut self, event: KeyEvent) -> bool {
        if event.kind == KeyKind::Release {
            return false;
        }
        if event.code == KeyCode::Esc && event.mods == Modifiers::NONE {
            self.cancel();
            return false;
        }
        let hidden = self.candidate_hidden();
        if Binding::new(KeyCode::Enter, Modifiers::NONE).matches(event) {
            if hidden {
                self.select(MenuSelection::First);
                return false;
            }
            return self.confirm_as(false);
        }
        if let Some(forward) = [true, false].into_iter().find(|forward| {
            let mods = if *forward {
                Modifiers::NONE
            } else {
                Modifiers::NONE.with_shift()
            };
            Binding::new(KeyCode::Tab, mods).matches(event)
        }) && let Some(filter) = self.search_filter()
        {
            self.set_search_filter(filter.cycled(forward));
            return false;
        }
        let searchable = self.menu.as_ref().is_some_and(|menu| menu.query.is_some());
        if searchable && let Some(key) = LineKey::for_key(event) {
            let changed = self
                .menu
                .as_mut()
                .and_then(|menu| menu.query.as_mut())
                .is_some_and(|query| query.apply(key) == Ok(true));
            if changed {
                if key.edits_text() {
                    self.query_changed();
                } else {
                    self.query_cursor_moved();
                }
            }
            return false;
        }
        if searchable {
            match (event.mods, event.code) {
                (Modifiers::NONE, KeyCode::Backspace) => {
                    let changed = self
                        .menu
                        .as_mut()
                        .and_then(|menu| menu.query.as_mut())
                        .is_some_and(LineEditor::backspace);
                    if changed {
                        self.query_changed();
                    }
                    return false;
                }
                (mods, KeyCode::Char(character))
                    if (mods == Modifiers::NONE || mods == Modifiers::NONE.with_shift())
                        && !character.is_control() =>
                {
                    let changed = self
                        .menu
                        .as_mut()
                        .and_then(|menu| menu.query.as_mut())
                        .is_some_and(|query| query.insert(&character.to_string()).is_ok());
                    if changed {
                        self.query_changed();
                    }
                    return false;
                }
                (Modifiers::NONE, KeyCode::Space) => {
                    let changed = self
                        .menu
                        .as_mut()
                        .and_then(|menu| menu.query.as_mut())
                        .is_some_and(|query| query.insert(" ").is_ok());
                    if changed {
                        self.query_changed();
                    }
                    return false;
                }
                _ => {}
            }
        }
        if event.mods != Modifiers::NONE {
            return false;
        }
        if searchable && self.menu.as_ref().is_some_and(|menu| menu.drawn.is_none()) {
            return false;
        }
        match event.code {
            KeyCode::Right if hidden => self.select(MenuSelection::First),
            KeyCode::Right
                if self
                    .menu
                    .as_ref()
                    .and_then(|menu| {
                        menu.result_actions
                            .get(menu.selected)
                            .and_then(|index| menu.actions.get(*index))
                    })
                    .is_some_and(MenuAction::submenu) =>
            {
                return self.confirm_as(true);
            }
            KeyCode::Up | KeyCode::Char('k') => self.select(MenuSelection::Previous),
            KeyCode::Down | KeyCode::Char('j') => self.select(MenuSelection::Next),
            KeyCode::Home => self.select(MenuSelection::First),
            KeyCode::End => self.select(MenuSelection::Last),
            KeyCode::PageUp => self.select(MenuSelection::PageUp),
            KeyCode::PageDown => self.select(MenuSelection::PageDown),
            _ => {}
        }
        false
    }
    pub(crate) fn active(&self) -> bool {
        self.menu.is_some()
    }

    pub(crate) fn input_context(&self) -> Option<MenuInputContext> {
        let menu = self.menu.as_ref()?;
        let exact_selected = self.confirmed.is_none()
            && !menu.candidate_hidden
            && menu.drawn.is_some_and(|draw| {
                draw.token == menu.token
                    && draw.candidate_visible
                    && draw.selected == menu.selected
                    && (draw.first..draw.first.saturating_add(draw.visible_rows))
                        .contains(&menu.selected)
            });
        let readiness = if !self.presentation.interactive() || !menu.surface_presented {
            MenuInputReadiness::Recovery
        } else if exact_selected {
            MenuInputReadiness::ActivationReady
        } else {
            MenuInputReadiness::Continuation
        };
        Some(MenuInputContext {
            token: menu.token,
            phase: self.presentation,
            readiness,
        })
    }

    #[cfg(test)]
    pub(crate) fn open(
        &mut self,
        title: String,
        actions: Vec<MenuAction>,
        anchor: Option<MenuAnchor>,
    ) -> bool {
        self.open_for(MenuTarget::Global, title, actions, anchor)
    }

    pub(crate) fn open_for(
        &mut self,
        source: MenuTarget,
        title: String,
        actions: Vec<MenuAction>,
        anchor: Option<MenuAnchor>,
    ) -> bool {
        if self.active() || actions.is_empty() || actions.len() > most_rows(&source) {
            return false;
        }
        let Some(token) = self.allocate() else {
            return false;
        };
        self.chosen = false;
        let searchable = leads_with_query(&source, &actions);
        let result_actions = unsearched(&source, &actions);
        self.menu = Some(Menu {
            source,
            title,
            labels: vec![None; actions.len()],
            notes: vec![None; actions.len()],
            tabs: None,
            machines: None,
            here_color: None,
            unavailable: vec![None; actions.len()],
            result_actions,
            query: searchable.then(empty_query),
            search_children: Vec::new(),
            listing: None,
            pending_selected_action: None,
            actions,
            selected: 0,
            first: 0,
            visible_rows: 0,
            follow_selection: true,
            token,
            drawn: None,
            refreshed_draw: None,
            surface_presented: false,
            anchor,
            candidate_hidden: false,
            starts_here: false,
        });
        self.confirmed = None;
        self.confirmed_by_pointer = false;
        self.presentation = PresentationPhase::Pending;
        true
    }

    /// Says that the work of the menu that just opened starts where that of the keys does.
    pub(crate) fn set_starts_here(&mut self, starts_here: bool) {
        if let Some(menu) = &mut self.menu {
            menu.starts_here = starts_here;
        }
    }

    /// Starts a menu without a candidate; the first navigation key reveals one.
    pub(crate) fn hide_candidate(&mut self) {
        if self.confirmed.is_some() {
            return;
        }
        let Some(menu) = &mut self.menu else {
            return;
        };
        if menu.candidate_hidden {
            return;
        }
        menu.candidate_hidden = true;
        menu.selected = 0;
        menu.pending_selected_action = None;
        menu.follow_selection = true;
        menu.drawn = None;
        menu.visible_rows = 0;
    }

    /// Makes the open menu list its own rows, as the global menu does, in `locale`: the Actions
    /// it ran in this run lead its rows and win its ties.
    pub(crate) fn set_listing(&mut self, locale: crate::localization::Locale) {
        if self.confirmed.is_some() || self.menu.is_none() {
            return;
        }
        let Some(token) = self.allocate() else {
            self.cancel();
            return;
        };
        let Some(menu) = &mut self.menu else {
            return;
        };
        menu.listing = Some(ListingState {
            locale,
            recent: self.recent.clone(),
            listing: Listing::default(),
            search: None,
        });
        menu.token = token;
        menu.drawn = None;
        menu.visible_rows = 0;
        menu.follow_selection = true;
        menu.relist(true);
    }

    /// Lists the rows again in another language, as a changed language setting asks. Reports
    /// whether it changed.
    pub(crate) fn set_listing_locale(&mut self, locale: crate::localization::Locale) -> bool {
        let Some(state) = self.menu.as_ref().and_then(|menu| menu.listing.as_ref()) else {
            return false;
        };
        if state.locale == locale {
            return false;
        }
        if self.confirmed.is_some() {
            self.cancel();
            return true;
        }
        let Some(token) = self.allocate() else {
            self.cancel();
            return true;
        };
        let Some(menu) = &mut self.menu else {
            return false;
        };
        if let Some(state) = &mut menu.listing {
            state.locale = locale;
        }
        menu.token = token;
        menu.drawn = None;
        menu.visible_rows = 0;
        menu.relist(false);
        true
    }

    /// Makes the open global menu Search, under `filter`: its Actions, then the rows Search adds,
    /// with the entries its owner supplies, so its first list already holds them and starts on
    /// its first row.
    pub(crate) fn set_search(
        &mut self,
        filter: crate::localization::SearchFilter,
        mut entries: Vec<SearchEntry>,
    ) {
        if self.confirmed.is_some()
            || self
                .menu
                .as_ref()
                .and_then(|menu| menu.listing.as_ref())
                .is_none_or(|state| state.search.is_some())
        {
            return;
        }
        let Some(token) = self.allocate() else {
            self.cancel();
            return;
        };
        let Some(menu) = &mut self.menu else {
            return;
        };
        let base = menu.actions.len();
        let mut search = search::SearchState::new(filter, base);
        entries.truncate(search::MAXIMUM_ENTRIES);
        search.entries = entries;
        menu.actions.extend(search.rows());
        menu.fit_rows(base);
        if let Some(state) = &mut menu.listing {
            state.search = Some(search);
        }
        menu.token = token;
        menu.drawn = None;
        menu.visible_rows = 0;
        menu.follow_selection = true;
        menu.relist(true);
    }

    /// Search's filter; none while no Search is open.
    pub(crate) fn search_filter(&self) -> Option<crate::localization::SearchFilter> {
        let state = self.menu.as_ref()?.listing.as_ref()?;
        state.search.as_ref().map(|search| search.filter)
    }

    /// The filter a Search that comes back opens on: the one its `>` left, which its query then
    /// chooses Actions from again.
    pub(crate) fn search_origin(&self) -> Option<crate::localization::SearchFilter> {
        let search = self.menu.as_ref()?.listing.as_ref()?.search.as_ref()?;
        Some(search.prefix_from.unwrap_or(search.filter))
    }

    /// The query as Search's filter matches it, without the `>` that chose Actions.
    pub(crate) fn matched_query(&self) -> Option<&str> {
        let menu = self.menu.as_ref()?;
        let text = menu.query.as_ref()?.text();
        Some(
            match menu
                .listing
                .as_ref()
                .and_then(|state| state.search.as_ref())
            {
                Some(search) => search::matched_text(search.filter, text),
                None => text,
            },
        )
    }

    /// What Search lists of the Agents, the Workspaces and the settings now. Like a machine list's
    /// newer reading, entries that leave every row in its place keep the lineage and the draw
    /// still on screen; entries that move a row start a new one.
    pub(crate) fn set_search_entries(&mut self, mut entries: Vec<SearchEntry>) {
        entries.truncate(search::MAXIMUM_ENTRIES);
        let Some(search) = self
            .menu
            .as_ref()
            .and_then(|menu| menu.listing.as_ref())
            .and_then(|state| state.search.as_ref())
        else {
            return;
        };
        if self.confirmed.is_some() || search.entries == entries {
            return;
        }
        let Some(token) = self.allocate() else {
            self.cancel();
            return;
        };
        let Some(menu) = &mut self.menu else {
            return;
        };
        let Some(search) = menu
            .listing
            .as_mut()
            .and_then(|state| state.search.as_mut())
        else {
            return;
        };
        let moved = search.entries.len() != entries.len()
            || search
                .entries
                .iter()
                .zip(&entries)
                .any(|(was, now)| was.row != now.row);
        search.entries = entries;
        if moved {
            let base = search.base;
            let rows: Vec<MenuAction> = search.rows().collect();
            menu.actions.truncate(base);
            menu.actions.extend(rows);
            menu.fit_rows(base);
        }
        let rows = menu.result_actions.clone();
        menu.relist(false);
        if moved || menu.result_actions != rows {
            menu.token = token;
            menu.drawn = None;
            menu.refreshed_draw = None;
            menu.visible_rows = 0;
            return;
        }
        menu.token = MenuToken {
            lineage: menu.token.lineage,
            ..token
        };
        if let Some(draw) = menu.drawn.take() {
            menu.refreshed_draw = Some(draw);
        }
        menu.visible_rows = 0;
    }

    /// Shows Search's `filter`, keeping the text without a `>` that chose Actions, from its first
    /// row or the one it prefers.
    pub(crate) fn set_search_filter(&mut self, filter: crate::localization::SearchFilter) {
        if self.confirmed.is_some() || self.search_filter().is_none_or(|shown| shown == filter) {
            return;
        }
        let Some(menu) = &mut self.menu else {
            return;
        };
        if let Some(search) = menu
            .listing
            .as_mut()
            .and_then(|state| state.search.as_mut())
        {
            search.filter = filter;
            search.prefix_from = None;
        }
        if let Some(query) = &mut menu.query
            && let Some(text) = query.text().strip_prefix(search::PREFIX)
        {
            let mut next = LineEditor::new(
                String::new(),
                LengthLimit::Bytes(MAXIMUM_ACTION_MENU_QUERY_BYTES),
            );
            let _ = next.insert(text);
            *query = next;
        }
        self.query_changed();
    }

    pub(crate) fn candidate_hidden(&self) -> bool {
        self.menu.as_ref().is_some_and(|menu| menu.candidate_hidden)
    }

    /// Freezes the current menu for painting beside a child it opens.
    pub(crate) fn retain(&self) -> Option<RetainedMenu> {
        let menu = self.menu.as_ref()?;
        Some(RetainedMenu {
            source: menu.source.clone(),
            title: menu.title.clone(),
            labels: menu.labels.clone(),
            notes: menu.notes.clone(),
            tabs: menu.tabs.clone(),
            machines: menu.machines.clone(),
            here_color: menu.here_color,
            actions: menu.actions.clone(),
            unavailable: menu.unavailable.clone(),
            #[cfg(test)]
            result_actions: menu.result_actions.clone(),
            first: menu.first,
            open_row: menu.selected,
            token: menu.token,
            anchor: menu.anchor,
            starts_here: menu.starts_here,
        })
    }

    pub(crate) fn query(&self) -> Option<&str> {
        self.menu.as_ref()?.query.as_ref().map(LineEditor::text)
    }

    /// Gives the open menu a query where it has none, as a submenu in the global menu's box leads
    /// with one whatever it lists.
    pub(crate) fn add_query(&mut self) {
        if let Some(menu) = &mut self.menu
            && menu.query.is_none()
        {
            menu.query = Some(empty_query());
        }
    }

    /// Brings the open menu's rows to `actions`, as what it asked about arrives: no frame shows it
    /// closed, and what was typed stays. The candidate stays on its row, which `same` finds where
    /// the row itself reads otherwise now.
    pub(crate) fn set_actions(
        &mut self,
        actions: Vec<MenuAction>,
        same: impl Fn(&MenuAction, &MenuAction) -> bool,
    ) {
        let Some(menu) = &self.menu else {
            return;
        };
        if menu.actions == actions {
            return;
        }
        if self.confirmed.is_some() || actions.is_empty() || actions.len() > most_rows(&menu.source)
        {
            self.cancel();
            return;
        }
        let candidate = self.selected_action().and_then(|selected| {
            actions
                .iter()
                .position(|action| *action == selected)
                .or_else(|| actions.iter().position(|action| same(action, &selected)))
        });
        let Some(token) = self.allocate() else {
            self.cancel();
            return;
        };
        let Some(menu) = &mut self.menu else {
            return;
        };
        let named: Vec<_> = std::mem::take(&mut menu.actions)
            .into_iter()
            .zip(std::mem::take(&mut menu.labels))
            .filter_map(|(action, label)| Some((action, label?)))
            .collect();
        menu.labels = actions
            .iter()
            .map(|action| {
                named
                    .iter()
                    .find(|(known, _)| known == action)
                    .map(|(_, label)| label.clone())
            })
            .collect();
        menu.notes = vec![None; actions.len()];
        menu.unavailable = vec![None; actions.len()];
        menu.result_actions = unsearched(&menu.source, &actions);
        if menu.query.is_none() && leads_with_query(&menu.source, &actions) {
            menu.query = Some(empty_query());
        }
        let searched = menu
            .query
            .as_ref()
            .is_some_and(|query| !query.text().is_empty());
        let place = candidate.and_then(|candidate| {
            menu.result_actions
                .iter()
                .position(|index| *index == candidate)
        });
        menu.pending_selected_action = candidate
            .filter(|_| searched)
            .map(|candidate| actions[candidate].clone());
        // The renderer finds a searched row among its results.
        menu.selected = place.filter(|_| !searched).unwrap_or_default();
        if place.is_none() {
            menu.first = 0;
            menu.follow_selection = true;
        }
        menu.actions = actions;
        menu.token = token;
        menu.drawn = None;
        menu.refreshed_draw = None;
        menu.visible_rows = 0;
    }

    pub(crate) fn set_query(&mut self, query: Option<&str>) {
        let Some(menu) = &mut self.menu else {
            return;
        };
        let Some(editor) = &mut menu.query else {
            return;
        };
        if editor.text() == query.unwrap_or_default() {
            return;
        }
        let mut next = empty_query();
        if let Some(query) = query {
            let _ = next.insert(query);
        }
        editor.clear();
        *editor = next;
        self.query_changed();
    }

    pub(crate) fn set_search_children(&mut self, children: Vec<MenuSearchChild>) {
        let Some(menu) = &self.menu else {
            return;
        };
        if menu.search_children == children {
            return;
        }
        if self.confirmed.is_some() {
            self.cancel();
            return;
        }
        let Some(token) = self.allocate() else {
            self.cancel();
            return;
        };
        let Some(menu) = &mut self.menu else {
            return;
        };
        menu.search_children = children;
        menu.token = token;
        menu.drawn = None;
        menu.visible_rows = 0;
        menu.relist(false);
    }

    pub(crate) fn set_labels(&mut self, label: impl Fn(MenuAction) -> Option<String>) {
        let Some(menu) = &mut self.menu else {
            return;
        };
        let labels: Vec<_> = menu
            .actions
            .iter()
            .map(|action| label(action.clone()))
            .collect();
        if menu.labels == labels {
            return;
        }
        if self.confirmed.is_some() {
            self.cancel();
            return;
        }
        let Some(token) = self.allocate() else {
            self.cancel();
            return;
        };
        let Some(menu) = &mut self.menu else {
            return;
        };
        menu.labels = labels;
        menu.token = token;
        menu.drawn = None;
        menu.visible_rows = 0;
        menu.relist(false);
    }

    /// The heading is a display fact under the same successful-draw fence as row copy. Reports
    /// whether it changed.
    pub(crate) fn set_title(&mut self, title: &str) -> bool {
        if self.menu.as_ref().is_none_or(|menu| menu.title == title) {
            return false;
        }
        if self.confirmed.is_some() {
            self.cancel();
            return true;
        }
        let Some(token) = self.allocate() else {
            self.cancel();
            return true;
        };
        let Some(menu) = &mut self.menu else {
            return false;
        };
        title.clone_into(&mut menu.title);
        menu.token = token;
        menu.drawn = None;
        menu.visible_rows = 0;
        true
    }

    /// Row notes are display facts under the same successful-draw fence as row copy.
    pub(crate) fn set_notes(&mut self, note: impl Fn(&MenuAction) -> Option<MenuRowNote>) {
        let Some(menu) = &self.menu else {
            return;
        };
        let notes: Vec<_> = menu.actions.iter().map(note).collect();
        if menu.notes == notes {
            return;
        }
        if self.confirmed.is_some() {
            self.cancel();
            return;
        }
        let Some(token) = self.allocate() else {
            self.cancel();
            return;
        };
        let Some(menu) = &mut self.menu else {
            return;
        };
        menu.notes = notes;
        menu.token = token;
        menu.drawn = None;
        menu.visible_rows = 0;
    }

    /// The color of the machine the Workspace runs on; a change redraws the menu.
    pub(crate) fn set_here_color(&mut self, color: Option<crate::machine_color::MachineColor>) {
        if let Some(menu) = &mut self.menu
            && menu.here_color != color
        {
            menu.here_color = color;
            menu.drawn = None;
        }
    }

    /// The rows of a Change machine list. Their order is the list's own; a newer reading of the
    /// same machines changes their words and availability, never which machine a row names or
    /// where it stands, so a row the person already chose keeps its meaning until its transfer
    /// ends. Like an availability refresh, a new reading keeps the lineage and the draw still on
    /// screen, so a press held across it still clicks its row where the row kept its place.
    pub(crate) fn set_machines(&mut self, rows: Vec<crate::machine_change::Row>) {
        let Some(menu) = &self.menu else {
            return;
        };
        if self.confirmed.is_some() || menu.machines.as_ref() == Some(&rows) {
            return;
        }
        let Some(token) = self.allocate() else {
            self.cancel();
            return;
        };
        let Some(menu) = &mut self.menu else {
            return;
        };
        menu.machines = Some(rows);
        menu.token = MenuToken {
            lineage: menu.token.lineage,
            ..token
        };
        if let Some(draw) = menu.drawn.take() {
            menu.refreshed_draw = Some(draw);
        }
        menu.visible_rows = 0;
    }

    /// Replaces captured display facts under the same successful-draw fence as row copy.
    pub(crate) fn set_tab_presentation(
        &mut self,
        scope: TabMenuScope,
        applied_color: Option<orchbee_workbench_protocol::TabGroupColor>,
        row: impl Fn(&MenuAction) -> Option<TabMenuScope>,
    ) {
        let Some(menu) = &self.menu else {
            return;
        };
        let Some(rows) = menu.actions.iter().map(row).collect() else {
            self.cancel();
            return;
        };
        let tabs = TabMenuPresentation {
            scope,
            applied_color,
            rows,
        };
        if menu.tabs.as_ref() == Some(&tabs) {
            return;
        }
        if self.confirmed.is_some() {
            self.cancel();
            return;
        }
        let Some(token) = self.allocate() else {
            self.cancel();
            return;
        };
        let Some(menu) = &mut self.menu else {
            return;
        };
        menu.tabs = Some(tabs);
        menu.token = token;
        menu.drawn = None;
        menu.visible_rows = 0;
        menu.relist(false);
    }

    pub(crate) fn view(&self) -> Option<MenuView<'_>> {
        self.menu.as_ref().map(|menu| MenuView {
            source: &menu.source,
            context_menu: menu.source.context_menu(),
            has_parent: false,
            in_box: false,
            opened_by: None,
            title: &menu.title,
            labels: &menu.labels,
            terminal_cues: &[],
            folder_marks: &[],
            notes: &menu.notes,
            tabs: menu.tabs.as_ref(),
            machines: menu.machines.as_deref(),
            here_color: menu.here_color,
            actions: &menu.actions,
            unavailable: &menu.unavailable,
            #[cfg(test)]
            result_actions: &menu.result_actions,
            query: menu.query.as_ref().map(LineEditor::text),
            query_cursor: menu.query.as_ref().map_or(0, LineEditor::cursor),
            search_children: &menu.search_children,
            listing: menu.listing.as_ref().map(|state| &state.listing),
            search: menu
                .listing
                .as_ref()
                .and_then(|state| state.search.as_ref())
                .map(search::SearchState::view),
            selected: menu.selected,
            pending_selected_action: menu.pending_selected_action.as_ref(),
            first: menu.first,
            follow_selection: menu.follow_selection,
            token: menu.token,
            anchor: menu.anchor,
            candidate_hidden: menu.candidate_hidden,
            starts_here: menu.starts_here,
            transferring: self.confirmed.is_some(),
        })
    }

    /// Commits the exact row window from one completed menu frame.
    pub(crate) fn presented(&mut self, draw: MenuDraw) -> bool {
        let Some(menu) = &self.menu else {
            return false;
        };
        let empty_search_result = menu.query.is_some()
            && draw.result_actions.is_empty()
            && draw.first == 0
            && draw.visible_rows == 0
            && draw.selected == 0;
        if menu.token != draw.token
            || (draw.visible_rows == 0 && !empty_search_result)
            || (!empty_search_result && draw.first >= draw.result_actions.len())
            || (!empty_search_result && draw.selected >= draw.result_actions.len())
            || (draw.selected != menu.selected
                && !menu.pending_selected_action.as_ref().is_some_and(|action| {
                    draw.result_actions
                        .get(draw.selected)
                        .and_then(|index| menu.actions.get(*index))
                        == Some(action)
                })
                && !(menu.selected >= draw.result_actions.len() && draw.selected == 0))
            || draw.candidate_visible == menu.candidate_hidden
            || draw.first.saturating_add(draw.visible_rows) > draw.result_actions.len()
            || draw
                .result_actions
                .iter()
                .any(|index| *index >= menu.actions.len())
            || !distinct(&draw.result_actions)
            || menu.listing.as_ref().is_some_and(|state| {
                !state
                    .listing
                    .rows
                    .iter()
                    .map(|row| row.action)
                    .eq(draw.result_actions.iter().copied())
            })
        {
            self.revoke_exact_draw();
            return false;
        }
        let proof = MenuDrawProof {
            token: draw.token,
            first: draw.first,
            visible_rows: draw.visible_rows,
            selected: draw.selected,
            candidate_visible: draw.candidate_visible,
        };
        let Some(menu) = &mut self.menu else {
            return false;
        };
        menu.result_actions = draw.result_actions;
        menu.selected = draw.selected;
        menu.pending_selected_action = None;
        menu.first = draw.first;
        menu.visible_rows = draw.visible_rows;
        menu.drawn = Some(proof);
        menu.refreshed_draw = None;
        menu.surface_presented = true;
        self.presentation.presented();
        true
    }

    /// Revokes row-level activation while preserving the admitted whole-surface lease.
    fn revoke_exact_draw(&mut self) {
        if let Some(menu) = &mut self.menu {
            menu.drawn = None;
            menu.refreshed_draw = None;
            menu.visible_rows = 0;
        }
    }

    /// Revokes both exact activation and proof that this owner occupied the latest whole frame.
    pub(crate) fn not_presented(&mut self) {
        let rekey = self
            .menu
            .as_ref()
            .is_some_and(|menu| menu.surface_presented || menu.drawn.is_some());
        let token = if rekey {
            let Some(token) = self.allocate() else {
                self.cancel();
                return;
            };
            Some(token)
        } else {
            None
        };
        if let Some(menu) = &mut self.menu {
            if let Some(token) = token {
                menu.token = token;
            }
            menu.drawn = None;
            menu.refreshed_draw = None;
            menu.visible_rows = 0;
            menu.surface_presented = false;
        }
    }

    /// Settles an evaluated geometry block for this retained menu incarnation.
    pub(crate) fn geometry_blocked(&mut self) -> Option<GeometrySettlement> {
        self.menu.as_ref()?;
        self.not_presented();
        let settlement = self.presentation.geometry_blocked();
        if settlement == GeometrySettlement::Refused {
            self.cancel();
        }
        Some(settlement)
    }

    pub(crate) fn select(&mut self, selection: MenuSelection) {
        if self.confirmed.is_some() {
            return;
        }
        let Some(menu) = &mut self.menu else {
            return;
        };
        if menu.result_actions.is_empty() {
            return;
        }
        if menu.listing.is_some() {
            if let Some(selected) = menu.listed_selection(selection) {
                self.select_row(selected);
            }
            return;
        }
        if menu.candidate_hidden {
            // The first key reveals a candidate at the end it names, without moving past it.
            let selected = match selection {
                MenuSelection::Previous | MenuSelection::Last | MenuSelection::PageUp => {
                    menu.result_actions.len() - 1
                }
                MenuSelection::Next | MenuSelection::First | MenuSelection::PageDown => 0,
            };
            menu.follow_selection = false;
            self.select_row(selected);
            return;
        }
        let page = menu.visible_rows.saturating_sub(1).max(1);
        let last = menu.result_actions.len() - 1;
        let selected = match selection {
            MenuSelection::Previous => menu.selected.saturating_sub(1),
            MenuSelection::Next => (menu.selected + 1).min(last),
            MenuSelection::First => 0,
            MenuSelection::Last => last,
            MenuSelection::PageUp => menu.selected.saturating_sub(page),
            MenuSelection::PageDown => menu.selected.saturating_add(page).min(last),
        };
        self.select_row(selected);
    }

    pub(crate) fn scroll(&mut self, token: MenuToken, up: bool, lines: usize) -> Option<MenuToken> {
        let menu = self.menu.as_ref()?;
        let draw = menu.drawn?;
        if self.confirmed.is_some()
            || !self.presentation.interactive()
            || menu.token != token
            || draw.token != token
        {
            return None;
        }
        // Derive the actual terminal-row budget from the admitted window. Separators mean the same
        // budget can contain a different number of actions at the tail.
        let view = self.view()?;
        let rows = view.result_row_height(
            &menu.result_actions,
            draw.first,
            draw.first.saturating_add(draw.visible_rows),
        );
        let mut maximum = menu.result_actions.len().saturating_sub(1);
        while maximum > 0
            && view.result_row_height(&menu.result_actions, maximum - 1, menu.result_actions.len())
                <= rows
        {
            maximum -= 1;
        }
        let first = if up {
            draw.first.saturating_sub(lines)
        } else {
            draw.first.saturating_add(lines).min(maximum)
        };
        if first == draw.first {
            return Some(token);
        }
        let Some(next) = self.allocate() else {
            self.cancel();
            return None;
        };
        let menu = self.menu.as_mut()?;
        menu.first = first;
        menu.follow_selection = false;
        menu.visible_rows = 0;
        menu.token = next;
        menu.drawn = None;
        Some(next)
    }

    fn select_row(&mut self, selected: usize) {
        let Some(menu) = &mut self.menu else {
            return;
        };
        if selected == menu.selected && menu.follow_selection && !menu.candidate_hidden {
            return;
        }
        let Some(token) = self.allocate() else {
            self.cancel();
            return;
        };
        let Some(menu) = &mut self.menu else {
            return;
        };
        menu.selected = selected;
        menu.pending_selected_action = None;
        menu.follow_selection = true;
        menu.candidate_hidden = false;
        menu.visible_rows = 0;
        menu.token = token;
        menu.drawn = None;
    }

    /// A cursor-only query edit repaints the query row without changing results or selection.
    fn query_cursor_moved(&mut self) {
        if self.confirmed.is_some() {
            return;
        }
        let Some(token) = self.allocate() else {
            self.cancel();
            return;
        };
        if let Some(menu) = &mut self.menu {
            menu.token = token;
            menu.drawn = None;
        }
    }

    fn query_changed(&mut self) {
        if self.confirmed.is_some() {
            return;
        }
        let Some(token) = self.allocate() else {
            self.cancel();
            return;
        };
        let Some(menu) = &mut self.menu else {
            return;
        };
        // A leading `>` chooses Actions from any other filter; deleting it shows that filter again.
        let prefixed = menu
            .query
            .as_ref()
            .is_some_and(|query| query.text().starts_with(search::PREFIX));
        if let Some(search) = menu
            .listing
            .as_mut()
            .and_then(|state| state.search.as_mut())
        {
            let actions =
                crate::localization::SearchFilter::Only(crate::localization::SearchKind::Actions);
            if prefixed && search.filter != actions {
                search.prefix_from = Some(search.filter);
                search.filter = actions;
            } else if !prefixed && let Some(previous) = search.prefix_from.take() {
                search.filter = previous;
            }
        }
        menu.token = token;
        menu.selected = 0;
        menu.pending_selected_action = None;
        menu.first = 0;
        menu.visible_rows = 0;
        menu.follow_selection = true;
        menu.drawn = None;
        if menu.listing.is_some() {
            menu.relist(true);
        } else if menu
            .query
            .as_ref()
            .is_some_and(|query| query.text().is_empty())
        {
            menu.result_actions = (0..menu.actions.len()).collect();
        }
    }

    /// Reasons come from the operation owner; changing them revokes the painted proof under a
    /// token of the same lineage. The revoked draw stays recorded only as the frame still on
    /// screen, on which a pointer press may have been made.
    pub(crate) fn refresh_availability(
        &mut self,
        mut query: impl FnMut(MenuAction) -> Option<MenuUnavailable>,
    ) -> bool {
        let Some(menu) = &mut self.menu else {
            return false;
        };
        let unavailable: Vec<_> = menu
            .actions
            .iter()
            .map(|action| query(action.clone()))
            .collect();
        if menu.unavailable == unavailable {
            return false;
        }
        if self.confirmed.is_some() {
            self.cancel();
            return true;
        }
        let Some(token) = self.allocate() else {
            self.cancel();
            return true;
        };
        let Some(menu) = &mut self.menu else {
            return false;
        };
        menu.unavailable = unavailable;
        let rows = menu.result_actions.clone();
        menu.relist(false);
        if menu.listing.is_some() && menu.result_actions != rows {
            // Rows that moved are no longer where a held press found them.
            menu.token = token;
            menu.drawn = None;
            menu.refreshed_draw = None;
            menu.visible_rows = 0;
            return true;
        }
        menu.token = MenuToken {
            lineage: menu.token.lineage,
            ..token
        };
        if let Some(draw) = menu.drawn.take() {
            menu.refreshed_draw = Some(draw);
        }
        menu.visible_rows = 0;
        true
    }

    #[cfg(test)]
    pub(crate) fn confirm(&mut self) -> bool {
        self.confirm_as(false)
    }

    /// Confirms the selected row; `opening` says Right chose it rather than Enter.
    fn confirm_as(&mut self, opening: bool) -> bool {
        if self.confirmed.is_some() {
            return false;
        }
        let Some(menu) = &self.menu else {
            return false;
        };
        let Some(action_index) = menu.result_actions.get(menu.selected).copied() else {
            return false;
        };
        if !self
            .input_context()
            .is_some_and(MenuInputContext::activation_ready)
            || menu.unavailable[action_index].is_some()
        {
            return false;
        }
        let action = menu.actions[action_index].clone();
        if self.shows_filter(&action) {
            return false;
        }
        self.confirmed = Some(action);
        self.confirmed_by_pointer = false;
        self.confirmed_opening = opening;
        true
    }

    /// A row that shows another of Search's filters shows it, keeping the text, rather than being
    /// chosen. Reports whether the row was one.
    fn shows_filter(&mut self, action: &MenuAction) -> bool {
        use crate::localization::SearchFilter;
        let filter = match action {
            MenuAction::Search(SearchRow::ShowAll(kind)) => SearchFilter::Only(*kind),
            MenuAction::Search(SearchRow::SearchEverything) => SearchFilter::All,
            _ => return false,
        };
        self.set_search_filter(filter);
        true
    }

    fn drawn_enabled_row(&self, token: MenuToken, row: usize) -> bool {
        self.menu
            .as_ref()
            .is_some_and(|menu| menu.token == token && self.enabled_row_in(menu.drawn, token, row))
    }

    /// A press and its release are one click when the pressed row is still the same action in
    /// the same place and enabled now: it was pressed under the current token, or under an
    /// earlier one whose draw is still on screen and since which only availability, or what a
    /// machine list's rows say, changed.
    fn clicked_enabled_row(&self, token: MenuToken, row: usize) -> bool {
        self.menu.as_ref().is_some_and(|menu| {
            if menu.token == token {
                self.enabled_row_in(menu.drawn, token, row)
            } else {
                menu.token.refreshes(token) && self.enabled_row_in(menu.refreshed_draw, token, row)
            }
        })
    }

    fn enabled_row_in(&self, draw: Option<MenuDrawProof>, token: MenuToken, row: usize) -> bool {
        let (Some(menu), Some(draw)) = (&self.menu, draw) else {
            return false;
        };
        self.confirmed.is_none()
            && self.presentation.interactive()
            && draw.token == token
            && row < menu.result_actions.len()
            && row >= draw.first
            && row < draw.first.saturating_add(draw.visible_rows)
            && menu
                .result_actions
                .get(row)
                .is_some_and(|index| menu.unavailable[*index].is_none())
    }

    /// Movement changes only the provisional menu candidate, never confirms an action.
    /// The painted window remains anchored until explicit keyboard navigation resumes.
    pub(crate) fn hover(&mut self, token: MenuToken, row: usize) -> bool {
        if !self.drawn_enabled_row(token, row) {
            return false;
        }
        let Some(menu) = &mut self.menu else {
            return false;
        };
        if menu.selected == row && !menu.candidate_hidden {
            return false;
        }
        menu.selected = row;
        menu.candidate_hidden = false;
        menu.pending_selected_action = None;
        menu.follow_selection = false;
        // Hover preserves the exact row window so every motion in a packet can update the
        // candidate. Enter still requires a draw whose selected row matches this candidate.
        true
    }

    pub(crate) fn click(&mut self, token: MenuToken, row: usize) -> bool {
        if !self.clicked_enabled_row(token, row) {
            return false;
        }
        self.activate_row(row, false)
    }

    /// A click on a split row's `▸` opens its submenu as Right does.
    pub(crate) fn click_open(&mut self, token: MenuToken, row: usize) -> bool {
        self.row_action(row).is_some_and(MenuAction::split)
            && self.clicked_enabled_row(token, row)
            && self.activate_row(row, true)
    }

    fn activate_row(&mut self, row: usize, opening: bool) -> bool {
        let Some(action) = self.row_action(row).cloned() else {
            return false;
        };
        if self.shows_filter(&action) {
            return false;
        }
        let Some(menu) = &mut self.menu else {
            return false;
        };
        menu.selected = row;
        menu.candidate_hidden = false;
        self.confirmed = Some(action);
        self.confirmed_by_pointer = true;
        self.confirmed_opening = opening;
        true
    }

    fn row_action(&self, row: usize) -> Option<&MenuAction> {
        let menu = self.menu.as_ref()?;
        menu.actions.get(*menu.result_actions.get(row)?)
    }

    /// A pointer resting on a drawn submenu row opens it as a click would; any other row ignores
    /// the rest, and so does a split row, whose click runs it.
    pub(crate) fn rest(&mut self, token: MenuToken, row: usize) -> bool {
        self.row_action(row)
            .is_some_and(|action| action.submenu() && !action.split())
            && self.drawn_enabled_row(token, row)
            && self.activate_row(row, false)
    }

    pub(crate) fn confirmed(&self) -> Option<MenuAction> {
        self.confirmed.clone()
    }

    pub(crate) const fn confirmed_by_pointer(&self) -> bool {
        self.confirmed_by_pointer
    }

    /// Whether the confirmed split row opens its submenu rather than running: Right or its `▸`
    /// chose it, or a query found it, which a choice inside it may have matched.
    pub(crate) fn confirmed_opening(&self) -> bool {
        self.confirmed_opening
            || self.menu.as_ref().is_some_and(|menu| {
                menu.query
                    .as_ref()
                    .is_some_and(|query| !query.text().is_empty())
                    && menu
                        .search_children
                        .iter()
                        .any(|child| self.confirmed.as_ref() == Some(&child.parent))
            })
    }

    pub(crate) fn take(&mut self) -> Option<MenuAction> {
        let action = self.confirmed.take()?;
        // A row that only offers another place to look, Search's own included, is no place the
        // person went.
        if self
            .menu
            .as_ref()
            .is_some_and(|menu| menu.listing.is_some())
            && !matches!(
                action,
                MenuAction::Search(SearchRow::FindInTerminal) | MenuAction::OpenSearch
            )
        {
            self.note_recent(action.clone());
        }
        self.menu = None;
        self.confirmed_by_pointer = false;
        self.confirmed_opening = false;
        self.presentation = PresentationPhase::Pending;
        self.chosen = true;
        Some(action)
    }

    /// Notes `action` as the latest the person chose or went to, which the lists before any text
    /// show first among the recent ones; a list already shown keeps its order.
    pub(crate) fn note_recent(&mut self, action: MenuAction) {
        self.recent.retain(|recent| *recent != action);
        self.recent.insert(0, action);
        self.recent.truncate(RECENT_MEMORY);
    }

    /// Whether no menu is open and the last one closed by taking a row; none while one is open.
    pub(crate) fn closed_by_choice(&self) -> Option<bool> {
        self.menu.is_none().then_some(self.chosen)
    }

    pub(crate) fn cancel(&mut self) {
        self.chosen = false;
        self.menu = None;
        self.confirmed = None;
        self.confirmed_by_pointer = false;
        self.confirmed_opening = false;
        self.presentation = PresentationPhase::Pending;
    }
}

#[cfg(test)]
mod tests;
