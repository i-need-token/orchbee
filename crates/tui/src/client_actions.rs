//! Action definitions shared by bindings, menus, capability policy, and discovery.
//!
//! These are plain typed intents. Execution owners keep exact targets, availability, and effects;
//! [`crate::action_projection`] declares each menu action's title, stable identity and discovery
//! metadata.

// module-layer: values

use crate::existing_branch::{BranchesNote, ExistingBranch};
use crate::localization::{
    BackendAction, LeftWorktreesAnswer, PanelDirection, SearchKind, SearchVerb, Words,
};
use crate::one_time_hint::OneTimeHint;
use orchbee_workbench_protocol::QuotaResumeChoice;

/// A part an Agent's row can show at its end beside its title.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum RowEndPart {
    /// How long the Agent has been in its state.
    Time,
    /// Which Agent it is.
    Agent,
}

impl RowEndPart {
    /// Every part, in the order a row shows them.
    pub const ALL: [Self; 2] = [Self::Time, Self::Agent];
}

/// Plain Client view intent; executable menu captures and their proofs remain with Workbench.
// Not `Copy`: `FocusPanel` carries a `WorkbenchPanelId` (heap identity).
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ClientAction {
    TabMenu {
        action: MenuAction,
        tab_id: Option<orchbee_workbench_protocol::WorkbenchTabId>,
    },
    ToggleTabGroup(orchbee_workbench_protocol::WorkbenchTabGroupId),
    OpenActionMenu,
    /// Opens Search on All. While Search is open, its key shows All, keeping the text, or closes
    /// Search if it already shows All.
    OpenSearch,
    OpenSettings,
    /// Switches this TUI to the newer version the release store names active, keeping every
    /// terminal; only offered while the Update control is Ready.
    Update,
    /// Opens the web page this hint leads to.
    OpenHintPage(OneTimeHint),
    /// A person's word about the usage limit that the focused terminal's Agent stopped at.
    QuotaResume(QuotaResumeChoice),
    /// What becomes of the worktrees that the Workspace closed last left on disk.
    LeftWorktrees(LeftWorktreesAnswer),
    ConfiguredCommand(String),
    EnterCopyMode,
    /// Opens the Find bar over the focused Panel.
    FindInTerminal,
    /// Copies the focused pane's settled Host selection without entering copy mode.
    CopySelection,
    /// Moves the focused Panel's nearest divider one keyboard step in this direction.
    ResizePane {
        direction: PanelDirection,
    },
    RequestWorkspaceCreate,
    RequestQuickWorkspace,
    RequestWorkspaceAtDirectory,
    RequestProjectQuickWorkspace,
    /// A new Workspace of this Project, which has none.
    RequestFirstWorkspace(orchbee_workbench_protocol::WorkbenchProjectId),
    /// Asks for the name of a new Project, which starts without a Workspace.
    RequestProjectCreate,
    RequestWorktreeCreate,
    RequestWorktreeOpen,
    RequestWorkspaceClose,
    RequestWorkspaceCloseAt(orchbee_workbench_protocol::WorkbenchWorkspaceId),
    RequestSidebarWorkspaceDelete,
    RequestControlTakeover,
    RequestWorkspaceRename,
    RequestProjectRename,
    RequestTargetedProjectRename,
    RequestWorkspaceOrganization,
    RequestProjectCloseAll(Option<orchbee_workbench_protocol::WorkbenchProjectId>),
    RequestRenameTab,
    RequestRenamePanel,
    ClearTerminal,
    /// Focuses the most recent previously focused Panel that still exists, in any Tab or
    /// Workspace of the Session Workbench.
    FocusLastPanel,
    RequestCloseTab,
    ConfirmClose,
    CancelClose,
    MovePreviousTab,
    MoveNextTab,
    ToggleBusinessSidebar,
    /// Shows this part at the end of every Agent's row in the sidebar, or hides it there.
    ToggleSidebarRowEnd(RowEndPart),
    FocusBusinessSidebar,
    OpenWorkbenchNavigator,
    OpenMachines,
    /// Opens the machine picker on its list of the saved machines.
    BrowseMachines,
    /// Opens the Session switcher, in builds that offer it.
    OpenSessions,
    PreviousAgent,
    NextAgent,
    FocusAgent(u8),
    /// Opens the Agent the visible notification card announced.
    OpenNotificationTarget,
    /// Opens the answers about Orchbee answering an Agent's routine confirmations: for an Agent
    /// in the active Tab with an open offer, else for the focused Panel's.
    AgentConfirmations,
    CloseWorkbenchNavigator,
    /// `Ctrl+B G` — opens the Start Agent picker.
    StartAgent,
    CreateTab,
    SelectNextTab,
    SelectPreviousTab,
    SelectTab(u8),
    SelectPreviousContext,
    SelectNextContext,
    PreviousPresentation,
    NextPresentation,
    /// `Ctrl+B .`: Move to…, the places the focused Panel's shown content can go.
    OpenContentMoves,
    /// `Ctrl+B F`: the current Workspace's next Area of Tabs, its floating Areas included.
    NextArea,
    /// `Ctrl+B Z`: maximizes the focused Area of Tabs over the layout's others, or restores them;
    /// on a floating window, expands it over the layout or returns it to its box.
    ToggleAreaZoom,
    MovePanelFocus(PanelDirection),
    /// Pointer gesture: focus the panel with this stable identity in the
    /// active tab.
    FocusPanel(orchbee_workbench_protocol::WorkbenchPanelId),
    /// Client-local zoom on the active tab: draw the focused leaf across
    /// the whole pane area while hidden leaves stay attached. Volatile
    /// session view state — never a backend action.
    ToggleZoom,
    SplitPanel(PanelDirection),
    ClosePanel,
    MovePanel(PanelDirection),
    TogglePointerCapture,
    /// `Ctrl+B PageUp` while help is closed: enter retained-history mode on
    /// the focus pane. The session owns admission; an unenterable pane
    /// simply stays Live.
    EnterHistory,
    ForwardLiteralPrefix,
    DismissPrefix,
    UnknownPrefix,
    Exit,
}

impl ClientAction {
    pub(crate) fn backend_action(&self) -> Option<BackendAction> {
        match self {
            Self::OpenActionMenu | Self::OpenSearch | Self::FocusBusinessSidebar => None,
            Self::OpenSettings
            | Self::Update
            | Self::OpenHintPage(_)
            | Self::QuotaResume(_)
            | Self::LeftWorktrees(_) => None,
            Self::EnterCopyMode
            | Self::FindInTerminal
            | Self::CopySelection
            | Self::ResizePane { .. } => None,
            Self::ConfiguredCommand(_) => None,
            Self::OpenMachines
            | Self::BrowseMachines
            | Self::OpenSessions
            | Self::PreviousAgent
            | Self::NextAgent
            | Self::FocusAgent(_)
            | Self::OpenNotificationTarget => None,
            Self::TabMenu { .. } | Self::ToggleTabGroup(_) => None,
            Self::RequestWorkspaceCreate => Some(BackendAction::CreateWorkspace),
            Self::RequestQuickWorkspace
            | Self::RequestWorkspaceAtDirectory
            | Self::RequestProjectQuickWorkspace
            | Self::RequestFirstWorkspace(_) => Some(BackendAction::QuickCreateWorkspace),
            Self::RequestWorktreeCreate => Some(BackendAction::CreateWorktree),
            Self::RequestWorktreeOpen => Some(BackendAction::OpenWorktree),
            Self::RequestWorkspaceClose => Some(BackendAction::CloseWorkspace),
            Self::RequestControlTakeover => None,
            Self::RequestWorkspaceRename => Some(BackendAction::RenameWorkspace),
            Self::RequestProjectRename | Self::RequestTargetedProjectRename => {
                Some(BackendAction::RenameProject)
            }
            Self::RequestWorkspaceCloseAt(_)
            | Self::RequestSidebarWorkspaceDelete
            | Self::RequestWorkspaceOrganization
            | Self::RequestProjectCreate
            | Self::RequestProjectCloseAll(_) => None,
            Self::RequestRenameTab => Some(BackendAction::RenameTab),
            Self::RequestRenamePanel => None,
            Self::ClearTerminal | Self::FocusLastPanel => None,
            Self::RequestCloseTab => Some(BackendAction::CloseTab),
            Self::CreateTab => Some(BackendAction::CreateTab),
            Self::MovePreviousTab => Some(BackendAction::MovePreviousTab),
            Self::MoveNextTab => Some(BackendAction::MoveNextTab),
            Self::SelectNextTab => Some(BackendAction::SelectNextTab),
            Self::SelectPreviousTab => Some(BackendAction::SelectPreviousTab),
            Self::SelectTab(position) => Some(BackendAction::SelectTab(*position)),
            Self::SelectPreviousContext => Some(BackendAction::SelectPreviousContext),
            Self::SelectNextContext => Some(BackendAction::SelectNextContext),
            Self::PreviousPresentation
            | Self::NextPresentation
            | Self::OpenContentMoves
            | Self::NextArea
            | Self::ToggleAreaZoom
            | Self::MovePanelFocus(_)
            | Self::FocusPanel(_)
            | Self::ToggleZoom => None,
            Self::SplitPanel(_) => Some(BackendAction::SplitPanel),
            Self::ClosePanel => Some(BackendAction::ClosePanel),
            Self::MovePanel(_) => Some(BackendAction::MovePanel),
            Self::ToggleBusinessSidebar
            | Self::ToggleSidebarRowEnd(_)
            | Self::ConfirmClose
            | Self::CancelClose
            | Self::OpenWorkbenchNavigator
            | Self::CloseWorkbenchNavigator
            | Self::StartAgent
            | Self::AgentConfirmations
            | Self::TogglePointerCapture
            | Self::EnterHistory
            | Self::ForwardLiteralPrefix
            | Self::DismissPrefix
            | Self::UnknownPrefix
            | Self::Exit => None,
        }
    }
}

/// A folder one of a Project's Workspaces stands in, on the machine that Workspace runs on.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProjectFolder {
    pub path: orchbee_workbench_protocol::WorkbenchDirectoryPath,
    /// The machine whose folder `path` is; none for this computer.
    pub machine: Option<orchbee_workbench_protocol::WorkbenchMachineId>,
}

/// Where a row of Move to… takes one Panel content.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ContentMove {
    /// A new Tab at the end of its Area of Tabs.
    NewTab,
    /// A new Panel at the right end of another Tab.
    IntoTab(orchbee_workbench_protocol::WorkbenchTabId),
    /// The grey row that stands for [`Self::IntoTab`] while its Area holds no other Tab.
    NoOtherTab,
    /// A new Tab of another Area of Tabs of its Workspace: the layout's, or a floating window.
    Area(orchbee_workbench_protocol::WorkbenchTerminalContextId),
    /// A new Tab of another Workspace, named by its first Area of Tabs.
    Workspace(orchbee_workbench_protocol::WorkbenchTerminalContextId),
    /// A new floating Area of its Workspace, holding one Tab with one Panel.
    Float,
}

/// Where a row of Move Tab To… takes one Tab, with all its Panels.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum TabMove {
    /// A new Area of Tabs on that side of its own Area of the layout, or of the Area the layout
    /// takes the focus back on from a floating window.
    NewArea(PanelDirection),
    /// A new floating window of its Workspace.
    Float,
    /// The end of another Area of Tabs of its Workspace: the layout's, or a floating window.
    Area(orchbee_workbench_protocol::WorkbenchTerminalContextId),
    /// The end of another Workspace's first Area of Tabs.
    Workspace(orchbee_workbench_protocol::WorkbenchTerminalContextId),
}

/// What a Tab move carries: one Tab, which leaves its group, or a whole Tab Group, which keeps its
/// name and color.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum MovedTabs {
    Tab(orchbee_workbench_protocol::WorkbenchTabId),
    Group(orchbee_workbench_protocol::WorkbenchTabGroupId),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum MenuAction {
    SplitPanel(PanelDirection),
    Zoom,
    Copy,
    /// Copies the focused pane's settled Host selection; `Copy` enters keyboard copy mode.
    CopySelection,
    Takeover,
    ClosePane,
    MovePanel(PanelDirection),
    NewTab,
    /// A frozen saved choice; never changes the shared default profile.
    NewTabWithProfile(Box<orchbee_workbench_protocol::UserLaunchProfile>),
    /// Starts a child terminal of the addressed Panel with the default launch profile.
    ChildTerminalCreation,
    /// Lists the launch profiles and Agents a child terminal of the addressed Panel may start
    /// with, under a search field.
    ChildTerminalChoices,
    NewChildTerminal(Option<Box<orchbee_workbench_protocol::UserLaunchProfile>>),
    StartAgentInChild(&'static str),
    PanelTerminals,
    ShowPanelTerminal {
        presentation: orchbee_workbench_protocol::TerminalPresentationId,
    },
    CloseChildTerminal,
    /// Shows the focused Panel's next or previous terminal: its main terminal, then each child
    /// terminal, wrapping at both ends.
    NextChildTerminal,
    PreviousChildTerminal,
    /// Move to…: lists where the focused Panel's shown content can go.
    ContentMoves,
    /// One place of Move to…, for the content its list opened on.
    MoveContent(ContentMove),
    /// Moves the addressed Panel to a new floating window of its Workspace.
    FloatPanel,
    /// Shows the current Workspace's next Area of Tabs, its floating Areas included.
    NextArea,
    /// Maximizes the focused Area of Tabs over the layout's others, or restores them.
    ToggleAreaZoom,
    /// Shows the layout again, leaving the floating Area this window shows picture-in-picture.
    ShrinkFloatingArea,
    /// Joins the floating Area this window shows to the end of the Area of Tabs its Workspace's
    /// layout takes the focus back on.
    MergeFloatingArea,
    /// Puts the one Panel of the floating Area this window shows, while that Area holds one Tab
    /// with one Panel, right of the Panels of the Tab its Workspace's layout takes the focus back
    /// on shows.
    DockFloatingArea,
    /// Closes the floating Area this window shows, with all its Tabs.
    CloseFloatingArea,
    /// A Tab's Move Tab To…: lists where the Tab can go.
    TabMoves,
    /// A Tab Group's Move group to…: lists where the whole group can go.
    GroupMoves,
    /// One place of Move Tab To… or Move group to…, for the Tab or the group its list opened on.
    MoveTab(TabMove),
    /// Floats the Area of Tabs this window focuses in its layout.
    FloatArea,
    /// Puts the floating Area this window shows back into its Workspace's layout.
    PutBackArea,
    /// Merge into Area…: lists the Areas of Tabs the Area this window shows can join.
    AreaMerges,
    /// Joins the Area of Tabs this window shows to the end of another of its Workspace's.
    MergeArea(orchbee_workbench_protocol::WorkbenchTerminalContextId),
    /// Closes the Area of Tabs this window focuses in its layout, with all its Tabs.
    CloseArea,
    /// Closes one content of a Panel holding several: the content its menu opened on, or from the
    /// global menu the focused Panel's shown content; a terminal with its child terminals.
    CloseContent,
    TabCreation,
    NewTabToRight,
    NewTabInGroup,
    DuplicateTab,
    MoveTabPrevious,
    MoveTabNext,
    MoveTabFirst,
    MoveTabLast,
    SelectTab,
    SelectAllTabs,
    ClearTabSelection,
    PinTab,
    UnpinTab,
    ManageGroups,
    CreateGroup,
    RenameGroup,
    ChooseGroupColor,
    GroupColor(orchbee_workbench_protocol::TabGroupColor),
    JoinGroup(u16),
    RemoveFromGroup,
    Ungroup,
    RenameTab,
    RenamePanel,
    /// Opens the Find bar on the Panel the menu addresses.
    FindInTerminal,
    ClearTerminal,
    /// The global menu's Reopen terminal: shown only while the focused Panel shows a terminal a
    /// restore holds because it had ended before the restart, which it starts again as that
    /// placeholder's Reopen does.
    ReopenTerminal,
    LastPanel,
    CloseSelectedTabs,
    CloseOtherTabs,
    CloseTrailingTabs,
    CloseGroup,
    /// The global menu's Close Tab: the current Tab through the same close request as its key.
    CloseTab,
    /// A new Workspace beside the one that the menu's work starts from, or in the person's home
    /// folder while there is none.
    QuickWorkspace,
    /// A new Project by the name the person gives it, without a Workspace.
    NewProject,
    /// A new Workspace in a folder the person names.
    WorkspaceAtDirectory,
    RenameWorkspace,
    RenameProject,
    WorkspaceProjects,
    /// `QuickWorkspace` for a Project that stands in several folders, which it lists.
    WorkspaceFolders,
    /// Copies the whole address of the page a Tab that is one web page shows.
    CopyPageUrl,
    /// Shows the Ports & Processes page of the addressed Workspace, a new one where it has none.
    OpenProcesses,
    /// One thing a row of a Ports & Processes page offers, for the row its menu opened on.
    ProcessesAct(crate::processes_page::values::Act),
    /// Shows the usage page of the addressed Workspace, a new one where it has none.
    OpenUsage,
    /// One thing a usage page's menu offers, for the page it opened on.
    UsageAct(crate::usage_page::keys::Act),
    /// A Workspace's Change machine submenu: the machines it can run on.
    ChangeMachine,
    /// A row of that submenu, by its place in the list the submenu took when it opened.
    MoveToMachine(u16),
    /// The submenu's last row: Settings › Machines.
    ManageMachines,
    CreateWorkspaceProject,
    LeaveWorkspaceProject,
    JoinWorkspaceProject(orchbee_workbench_protocol::WorkbenchProjectId),
    /// A new Workspace of the menu's Project in one of its recorded folders.
    WorkspaceInFolder(ProjectFolder),
    /// One row of Open Existing Branch.
    OpenBranch(Box<ExistingBranch>),
    /// What that list says where it has no branch to show, or not all of them.
    BranchesNote(BranchesNote),
    /// Gives the menu's Workspace the worktree of one more repository.
    AddRepository,
    RemoveWorktree,
    DeleteWorkspace,
    DeleteProject,
    CloseProjectWorkspaces,
    CloseWorkspace,
    NewWorkspace,
    /// Asks for the name of a new branch, which gets a worktree of its own.
    NewWorktree,
    /// Lists the branches that exist already.
    OpenWorktree,
    Settings,
    /// Shown only while the Update control is Ready; its row carries the control's tooltip.
    Update,
    /// Terminals on the old version…: shown only while terminals the Session's moves left on older
    /// Terminal Hosts run and no Update is offered; opens their list, where each restarts on this
    /// computer's current Host.
    ShowLeftTerminals,
    /// Opens the web page this hint leads to; the desktop app's only while this computer has none.
    OpenHintPage(OneTimeHint),
    /// Opens Search on All.
    OpenSearch,
    Machines,
    /// Opens the machine picker's list of the saved machines.
    BrowseMachines,
    Sidebar,
    /// Shows `part` at the end of every Agent's row, or hides it while rows show it already.
    SidebarRowEnd {
        part: RowEndPart,
        shown: bool,
    },
    Navigator,
    StartAgent,
    /// A Workspace's Start Agent submenu of the Agents its new Tab can start.
    WorkspaceAgents,
    /// The submenu of the Agents a menu does not list itself.
    MoreAgents,
    /// A new-Tab menu or Start Agent submenu row: starts this provider in a new Tab of the current
    /// Workspace, or of the submenu's Workspace.
    StartAgentInTab(&'static str),
    /// Shown only while an Agent notification card is current.
    OpenNotificationTarget,
    /// Opens the answers about Orchbee answering one Agent's routine confirmations. Shown only
    /// for an Agent the Server can answer for.
    AgentConfirmations,
    /// One of those answers.
    AgentConfirmation(crate::localization::ConfirmationAnswer),
    /// Has the focused terminal's Agent go on by itself after the usage limit it stopped at, or not
    /// to. Each shows only while it would change something.
    QuotaResume {
        resume: bool,
    },
    /// Opens what the Workspace closed last left on disk as a Workspace again. Shown only while the
    /// status line offers it, as is the next.
    ReopenLeftWorktrees,
    /// Deletes it, once a question about it is answered.
    DeleteLeftWorktrees,
    ReleasePointer,
    Detach,
    NextTab,
    PreviousTab,
    NextWorkspace,
    PreviousWorkspace,
    FocusPanel(PanelDirection),
    ResizePanel(PanelDirection),
    NextAgent,
    PreviousAgent,
    FocusSidebar,
    /// An installed configured command, by the identity its key runs.
    ConfiguredCommand(String),
    /// A key the global menu lists only for search; the menu cannot run it.
    Key(KeyRow),
    /// A row Search lists besides the Actions.
    Search(SearchRow),
}

/// A row Search lists besides an Action: a place or a setting it goes to, or a step its text
/// offers. It names its subject by identity alone; what the row shows lives with the open Search.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum SearchRow {
    Agent(orchbee_workbench_protocol::TerminalPresentationId),
    Workspace(crate::client_context::ClientContextLocation),
    /// A setting, by its place among every setting the Settings page can list.
    Setting(u16),
    /// Lists every result of a kind, as its filter does.
    ShowAll(SearchKind),
    /// Searches every kind for a text that the shown filter's kind does not match.
    SearchEverything,
    /// Looks for a text that matched nothing in the terminal in focus.
    FindInTerminal,
}

impl SearchRow {
    /// What Enter does to the row, which the footer names.
    pub(crate) const fn verb(&self) -> SearchVerb {
        match self {
            Self::Agent(_) => SearchVerb::GoToAgent,
            Self::Workspace(_) => SearchVerb::SwitchWorkspace,
            Self::Setting(_) => SearchVerb::OpenSetting,
            Self::ShowAll(_) => SearchVerb::ShowAll,
            Self::SearchEverything => SearchVerb::SearchEverything,
            Self::FindInTerminal => SearchVerb::Find,
        }
    }
}

/// What Search shows of an Agent, a Workspace or a setting, from the owner of each. Its texts are
/// safe to paint as they are: an owner strips what a name it did not write may carry.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct SearchEntry {
    pub(crate) row: SearchRow,
    pub(crate) name: String,
    /// The name in the other language, where it differs, which finds the row as the name does.
    pub(crate) alternate: Option<String>,
    /// Words that also find the row, in either language; never shown.
    pub(crate) aliases: Vec<String>,
    /// What follows the name: where an Agent runs, a Workspace's branch or folder, a setting's
    /// category.
    pub(crate) detail: String,
    /// What ends the row: an Agent's state, Current, what a setting is set to.
    pub(crate) end: Option<String>,
    /// The group a list before any text puts the row under, and the group's place among the
    /// others: a setting's category.
    pub(crate) group: Option<(usize, Words)>,
    /// How soon an Agent wants the person, the most urgent lowest; none for a row that waits for
    /// nobody.
    pub(crate) waiting: Option<u8>,
    /// The Agent or the Workspace the person is in.
    pub(crate) current: bool,
    /// The row's place in its own list: the sidebar's, the Settings window's.
    pub(crate) order: usize,
    /// On a machine that is not connected now; the row dims, and Enter still goes there.
    pub(crate) disconnected: bool,
    /// What the row starts with, as the sidebar marks the same place; none for a setting.
    pub(crate) glyph: Option<SearchGlyph>,
}

/// The mark a Search row starts with: an Agent's state, or whether a Workspace is the current one.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SearchGlyph {
    Agent(orchbee_workbench_protocol::MetadataState),
    Workspace { current: bool },
}

impl SearchEntry {
    pub(crate) const fn kind(&self) -> SearchKind {
        match self.row {
            SearchRow::Agent(_) => SearchKind::Agents,
            SearchRow::Workspace(_) => SearchKind::Workspaces,
            _ => SearchKind::Settings,
        }
    }
}

/// A key without a runnable menu row: it works only inside its mode, or it picks one of many
/// targets. Search finds it by its mode, its words and its key.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum KeyRow {
    /// A prefix chord with no single target, such as a Tab by its number.
    Prefix(crate::localization::PrefixDesc),
    /// A key of keyboard copy mode.
    Copy(crate::localization::PrefixDesc),
    /// A key of the focused sidebar.
    Sidebar(SidebarCommand),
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

impl MenuAction {
    pub(crate) const fn submenu(&self) -> bool {
        matches!(
            self,
            Self::ManageGroups
                | Self::ChooseGroupColor
                | Self::TabCreation
                | Self::ChildTerminalChoices
                | Self::PanelTerminals
                | Self::ContentMoves
                | Self::TabMoves
                | Self::GroupMoves
                | Self::AreaMerges
                | Self::WorkspaceProjects
                | Self::WorkspaceFolders
                | Self::OpenWorktree
                | Self::ChangeMachine
                | Self::WorkspaceAgents
                | Self::MoreAgents
                | Self::AgentConfirmations
        )
    }
    /// A submenu row that is also a command, as a Session switcher row is: Enter or a click
    /// starts one with the default launch profile, and Right or its `▸` opens the choices.
    pub(crate) const fn split(&self) -> bool {
        matches!(self, Self::TabCreation)
    }
    /// Addressed sidebar choices require their menu's frozen source owner.
    /// They cannot fall back to an action on the current Workspace.
    pub(crate) fn client_action(&self) -> Option<ClientAction> {
        Some(match self {
            Self::SplitPanel(direction) => ClientAction::SplitPanel(*direction),
            Self::Zoom => ClientAction::ToggleZoom,
            Self::Copy => ClientAction::EnterCopyMode,
            Self::CopySelection => ClientAction::CopySelection,
            Self::Takeover => ClientAction::RequestControlTakeover,
            Self::ClosePane => ClientAction::ClosePanel,
            Self::MovePanel(direction) => ClientAction::MovePanel(*direction),
            Self::MoveTabPrevious
            | Self::CloseSelectedTabs
            | Self::CloseOtherTabs
            | Self::CloseTrailingTabs
            | Self::CloseGroup
            | Self::MoveTabNext
            | Self::MoveTabFirst
            | Self::MoveTabLast
            | Self::SelectTab
            | Self::SelectAllTabs
            | Self::ClearTabSelection
            | Self::PinTab
            | Self::NewTabInGroup
            | Self::NewTabWithProfile(_)
            | Self::TabCreation
            | Self::NewTabToRight
            | Self::DuplicateTab
            | Self::UnpinTab
            | Self::ManageGroups
            | Self::CreateGroup
            | Self::RenameGroup
            | Self::ChooseGroupColor
            | Self::GroupColor(_)
            | Self::JoinGroup(_)
            | Self::RemoveFromGroup
            | Self::Ungroup
            | Self::CopyPageUrl => ClientAction::TabMenu {
                action: self.clone(),
                tab_id: None,
            },
            Self::NewTab => ClientAction::CreateTab,
            Self::CloseTab => ClientAction::RequestCloseTab,
            Self::RenameTab => ClientAction::RequestRenameTab,
            Self::RenamePanel => ClientAction::RequestRenamePanel,
            Self::FindInTerminal => ClientAction::FindInTerminal,
            Self::ClearTerminal => ClientAction::ClearTerminal,
            Self::LastPanel => ClientAction::FocusLastPanel,
            Self::QuickWorkspace => ClientAction::RequestQuickWorkspace,
            Self::WorkspaceAtDirectory => ClientAction::RequestWorkspaceAtDirectory,
            Self::NewProject => ClientAction::RequestProjectCreate,
            Self::RenameWorkspace => ClientAction::RequestWorkspaceRename,
            Self::RenameProject => ClientAction::RequestProjectRename,
            Self::CloseProjectWorkspaces => ClientAction::RequestProjectCloseAll(None),
            Self::CloseWorkspace => ClientAction::RequestWorkspaceClose,
            Self::NewWorkspace => ClientAction::RequestWorkspaceCreate,
            Self::NewWorktree => ClientAction::RequestWorktreeCreate,
            Self::OpenWorktree => ClientAction::RequestWorktreeOpen,
            Self::Settings => ClientAction::OpenSettings,
            Self::Update => ClientAction::Update,
            Self::OpenHintPage(hint) => ClientAction::OpenHintPage(*hint),
            Self::QuotaResume { resume } => ClientAction::QuotaResume(if *resume {
                QuotaResumeChoice::Resume
            } else {
                QuotaResumeChoice::Decline
            }),
            Self::ReopenLeftWorktrees => ClientAction::LeftWorktrees(LeftWorktreesAnswer::Reopen),
            Self::DeleteLeftWorktrees => ClientAction::LeftWorktrees(LeftWorktreesAnswer::Delete),
            Self::OpenSearch => ClientAction::OpenSearch,
            Self::Machines => ClientAction::OpenMachines,
            Self::BrowseMachines => ClientAction::BrowseMachines,
            Self::Sidebar => ClientAction::ToggleBusinessSidebar,
            Self::SidebarRowEnd { part, .. } => ClientAction::ToggleSidebarRowEnd(*part),
            Self::Navigator => ClientAction::OpenWorkbenchNavigator,
            Self::StartAgent => ClientAction::StartAgent,
            Self::OpenNotificationTarget => ClientAction::OpenNotificationTarget,
            Self::ReleasePointer => ClientAction::TogglePointerCapture,
            Self::Detach => ClientAction::Exit,
            Self::NextTab => ClientAction::SelectNextTab,
            Self::PreviousTab => ClientAction::SelectPreviousTab,
            Self::NextChildTerminal => ClientAction::NextPresentation,
            Self::PreviousChildTerminal => ClientAction::PreviousPresentation,
            Self::NextArea => ClientAction::NextArea,
            Self::ToggleAreaZoom => ClientAction::ToggleAreaZoom,
            Self::NextWorkspace => ClientAction::SelectNextContext,
            Self::PreviousWorkspace => ClientAction::SelectPreviousContext,
            Self::FocusPanel(direction) => ClientAction::MovePanelFocus(*direction),
            Self::ResizePanel(direction) => ClientAction::ResizePane {
                direction: *direction,
            },
            Self::NextAgent => ClientAction::NextAgent,
            Self::PreviousAgent => ClientAction::PreviousAgent,
            Self::FocusSidebar => ClientAction::FocusBusinessSidebar,
            Self::ConfiguredCommand(id) => ClientAction::ConfiguredCommand(id.clone()),
            // Search runs its own rows: each goes to its place, opens its setting, or moves the list.
            Self::Key(_) | Self::Search(_) => return None,
            Self::WorkspaceProjects
            | Self::WorkspaceFolders
            // The menu's owner moves the Workspace its entry names, and opens Settings › Machines.
            | Self::ChangeMachine
            | Self::MoveToMachine(_)
            | Self::ManageMachines
            // The menu's owner shows the list of the terminals left on older Hosts itself.
            | Self::ShowLeftTerminals
            | Self::WorkspaceInFolder(_)
            | Self::CreateWorkspaceProject
            | Self::LeaveWorkspaceProject
            | Self::JoinWorkspaceProject(_)
            | Self::OpenBranch(_)
            | Self::BranchesNote(_)
            | Self::AddRepository
            | Self::RemoveWorktree
            | Self::DeleteWorkspace
            | Self::DeleteProject
            // The menu's owner runs these through the picker's own new-Tab start.
            | Self::WorkspaceAgents
            | Self::MoreAgents
            | Self::StartAgentInTab(_)
            | Self::ChildTerminalCreation
            | Self::ChildTerminalChoices
            | Self::NewChildTerminal(_)
            | Self::StartAgentInChild(_)
            | Self::PanelTerminals
            | Self::ShowPanelTerminal { .. }
            | Self::CloseChildTerminal
            // The menu's owner sends the move or close for the content its list opened on.
            | Self::ContentMoves
            | Self::MoveContent(_)
            | Self::CloseContent
            // The menu's owner floats the Panel, and shrinks, merges, docks or closes the floating
            // Area.
            | Self::FloatPanel
            | Self::ShrinkFloatingArea
            | Self::MergeFloatingArea
            | Self::DockFloatingArea
            | Self::CloseFloatingArea
            // The menu's owner moves the Tab, the group or the Area of Tabs its list opened on.
            | Self::TabMoves
            | Self::GroupMoves
            | Self::MoveTab(_)
            | Self::FloatArea
            | Self::PutBackArea
            | Self::AreaMerges
            | Self::MergeArea(_)
            | Self::CloseArea
            // The menu's owner restores the held terminal through its placeholder's owner.
            | Self::ReopenTerminal
            // A page's own owner opens it, and acts on what its menu opened on.
            | Self::OpenProcesses
            | Self::ProcessesAct(_)
            | Self::OpenUsage
            | Self::UsageAct(_)
            // The menu's owner sends these for the Agent its entry names.
            | Self::AgentConfirmations
            | Self::AgentConfirmation(_) => return None,
        })
    }
}

/// What one member key resolves to when matched under an armed prefix.
/// `Client` actions map one-to-one to `ClientAction`; the toggle intents own
/// their local view effects inside `ClientView::decide_prefix`.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum PrefixAction {
    Client(ClientAction),
    SelectTabDigit,
    SelectAgentDigit,
    SidebarToggle,
    NavigatorToggle,
}
