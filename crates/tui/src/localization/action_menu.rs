use super::{Locale, PanelDirection};
use std::borrow::Cow;

/// A labeled group inside a submenu; never a candidate and never an action.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MenuHeading {
    /// A Project's folders in its New Workspace menus, where a choice creates a Workspace.
    Folders,
    /// The checkouts a Worktrees submenu opens, those no Workspace stands in.
    OpenWorktree,
    /// The new-Tab menu's Agents, after its shells.
    Agents,
    /// The machines a Change machine lists: where a Workspace runs, or where a terminal runs.
    RunsOn,
    /// The machines a Workspace's or a Tab's Change machine lists where remote nodes run, where its
    /// later terminals start.
    NewTerminalsOpenOn,
    /// The global menu's Actions run in this run, before any text; in Search, what was chosen.
    Recent,
    /// The global menu's Actions of one category, before any text: the category's name; in
    /// Search, a setting's too.
    Category(super::Words),
    /// Search's best result, above every kind.
    TopHit,
    /// Search's Agents that wait for the person, before any text.
    Waiting,
    /// What Search suggests before any text.
    Suggested,
    /// Search's results of one kind, in All.
    Kind(super::SearchKind),
    /// The line that says Search's text matched nothing under a filter, above where else to look.
    NoMatch(super::SearchFilter),
    /// Move to…'s other Panels of the content's Tab, which it joins.
    JoinPanel,
    /// Move to…'s other Tabs of the content's Area, at whose right end it goes.
    IntoTab,
    /// Move to…'s other Areas of Tabs of the content's Workspace, each of which it becomes a new
    /// Tab of.
    NewTabInArea,
    /// Move to…'s other Workspaces, a new Tab of whose layout it becomes.
    OtherWorkspace,
    /// Move Tab To…'s other Areas of Tabs of the Tab's Workspace, at whose end it goes.
    Area,
}

/// Secondary text that ends a row, such as the default launch profile's mark.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum MenuRowNote {
    DefaultProfile,
    /// The row holds the value in force; it shows as the row's check, not as words.
    Applied,
    /// The Area of Tabs a Move to… row names is a floating window.
    FloatingWindow,
    /// Where the Area of the layout a Move to… row names sits, while another row names one alike.
    AreaPlace(super::AreaPlace),
}

/// Why the action owner has withheld a menu action; never inferred from translated text. Only a
/// few reasons have words: see [`Locale::menu_unavailable`].
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MenuUnavailable {
    WorkspaceRequired,
    FocusedPanelRequired,
    /// No Panel lies on that side of the focused one.
    NoPanel(PanelDirection),
    PanelMaximized,
    /// One Panel already fills its Tab, so there is nothing to maximize.
    MultiplePanelsRequired,
    /// Last Panel has no earlier Panel that still exists.
    NoEarlierPanel,
    /// The focused Panel holds only its main terminal, so there is no other terminal to select.
    NoChildTerminals,
    /// A Tab moves only among Tabs pinned as it is; these name why it has none to pass.
    OnlyOneTab,
    NoOtherPinnedTab,
    NoOtherUnpinnedTab,
    /// The Tab already stands at that end of the Tabs pinned as it is, outside any group.
    TabAlreadyFirst,
    TabAlreadyLast,
    /// The focused terminal lost its connection and waits to reattach.
    TerminalDisconnected,
    ProjectWorkspaceRequired,
    OperationBusy,
    PointerReleased,
    NoMatchingTabs,
    WorktreeChecking,
    WorktreeUnavailable,
    NotGitRepository,
    NoSelection,
    /// A key row's key works only in keyboard copy mode.
    KeyInCopyMode,
    /// A key row's key works only while the sidebar has the keyboard.
    KeyInSidebar,
    /// A key row's key picks among targets the menu cannot choose, so only the key runs it.
    KeyOnly,
    /// A Workspace in a linked worktree cannot change machine.
    WorktreeStays,
    /// An Agent would start on another machine than this computer, whose installed Agents
    /// nothing reads yet.
    OtherMachine,
    /// Splitting from a Panel that holds only this content would only move the Panel.
    OnlyContent,
    /// A new Tab for all a Tab holds would only move the Tab.
    AloneInTab,
    /// The row says itself that its list holds nothing.
    NothingListed,
    /// Rename names the terminal a Panel shows; this one shows a file beside several terminals.
    ShowTerminalToRename,
    /// The Panel is all its floating window holds, so floating it changes nothing.
    AlreadyFloating,
    /// The content is all its floating window holds, so a new one would only move the window.
    AloneInFloatingWindow,
    /// The Tab is all its Area of the layout holds, so a new Area would only move that Area.
    AloneInArea,
}

impl Locale {
    /// A Panel's terminal by its place among the Panel's terminals, from 0: the Main terminal,
    /// else a child counted from 1 in their current order, as the GUI locates a child terminal.
    pub(crate) fn panel_terminal_label(self, index: usize) -> std::borrow::Cow<'static, str> {
        match (self, index) {
            (Self::EnUs, 0) => "Main terminal".into(),
            (Self::ZhCn, 0) => "主终端".into(),
            (Self::EnUs, child) => format!("Terminal {child}").into(),
            (Self::ZhCn, child) => format!("终端 {child}").into(),
        }
    }

    pub(crate) const fn menu_search_label(self) -> &'static str {
        match self {
            Self::EnUs => "Search",
            Self::ZhCn => "搜索",
        }
    }

    /// What a submenu's query in the global menu's box shows until something is typed.
    pub(crate) const fn submenu_placeholder(self) -> &'static str {
        match self {
            Self::EnUs => "Search this list…",
            Self::ZhCn => "搜索此列表…",
        }
    }

    pub(crate) fn menu_search_count(self, count: usize) -> String {
        match self {
            Self::EnUs if count == 1 => "1 match".to_owned(),
            Self::EnUs => format!("{count} matches"),
            Self::ZhCn => format!("{count} 项匹配"),
        }
    }

    /// How many results a search found, as Search counts them.
    pub(crate) fn search_result_count(self, count: usize) -> String {
        match self {
            Self::EnUs if count == 1 => "1 result".to_owned(),
            Self::EnUs => format!("{count} results"),
            Self::ZhCn => format!("{count} 个结果"),
        }
    }

    /// The New Tab menu holds shells and Agents, so its empty result names neither.
    pub(crate) const fn new_tab_menu_no_results(self) -> &'static str {
        match self {
            Self::EnUs => "No matches.",
            Self::ZhCn => "没有匹配项。",
        }
    }

    pub(crate) const fn menu_search_no_results(self) -> &'static str {
        match self {
            Self::EnUs => "No actions match this query.",
            Self::ZhCn => "没有符合此搜索的动作。",
        }
    }

    /// The words a note ends its row with; a note shown another way has none.
    pub(crate) fn menu_row_note(self, note: MenuRowNote) -> Option<Cow<'static, str>> {
        match (self, note) {
            (Self::EnUs, MenuRowNote::DefaultProfile) => Some("Default".into()),
            (Self::ZhCn, MenuRowNote::DefaultProfile) => Some("默认".into()),
            (Self::EnUs, MenuRowNote::FloatingWindow) => Some("Floating window".into()),
            (Self::ZhCn, MenuRowNote::FloatingWindow) => Some("浮窗".into()),
            (_, MenuRowNote::AreaPlace(place)) => Some(self.area_place_note(place)),
            (_, MenuRowNote::Applied) => None,
        }
    }

    /// A saved launch profile's name, which is user data, else the kind of command it starts, as
    /// the GUI names it.
    pub(crate) fn launch_profile_label(self, profile: &super::LaunchProfileName) -> String {
        use super::LaunchProfileName;
        match (self, profile) {
            (_, LaunchProfileName::Named(name)) => {
                crate::terminal_text::sanitize_terminal_text(name).into_owned()
            }
            (Self::EnUs, LaunchProfileName::SystemShell) => "System shell".to_owned(),
            (Self::ZhCn, LaunchProfileName::SystemShell) => "系统 Shell".to_owned(),
            (Self::EnUs, LaunchProfileName::CustomExecutable) => "Custom executable".to_owned(),
            (Self::ZhCn, LaunchProfileName::CustomExecutable) => "自定义可执行文件".to_owned(),
        }
    }
    pub(crate) const fn menu_back_button(self) -> &'static str {
        match self {
            Self::EnUs => "Back",
            Self::ZhCn => "返回",
        }
    }
    pub(crate) const fn menu_close_button(self) -> &'static str {
        match self {
            Self::EnUs => "Close",
            Self::ZhCn => "关闭",
        }
    }
    pub(crate) const fn menu_cancel_hint(self) -> &'static str {
        match self {
            Self::EnUs => "Cancel",
            Self::ZhCn => "取消",
        }
    }
    pub(crate) const fn menu_run_hint(self) -> &'static str {
        match self {
            Self::EnUs => "Run",
            Self::ZhCn => "执行",
        }
    }
    pub(crate) const fn menu_select_hint(self) -> &'static str {
        match self {
            Self::EnUs => "Select",
            Self::ZhCn => "选择",
        }
    }
    pub(crate) fn tab_drag_hint(self, count: usize, valid: bool) -> String {
        let noun = if count == 1 { "Tab" } else { "Tabs" };
        match (self, valid) {
            (Self::EnUs, true) => format!("Move {count} {noun} · release to place · Esc cancel"),
            (Self::ZhCn, true) => format!("移动 {count} 个标签页 · 松手放置 · Esc 取消"),
            (Self::EnUs, false) => {
                format!("Move {count} {noun} · release here to cancel · Esc cancel")
            }
            (Self::ZhCn, false) => format!("移动 {count} 个标签页 · 此处松手取消 · Esc 取消"),
        }
    }
    /// The words a grey row shows: on the row itself in the global menu's listing, and elsewhere
    /// when it is the candidate. Only a reason whose fix is not obvious has words; every other
    /// unavailable row is simply grey.
    pub const fn menu_unavailable(self, reason: MenuUnavailable) -> Option<&'static str> {
        Some(match (self, reason) {
            (Self::EnUs, MenuUnavailable::TerminalDisconnected) => "Terminal disconnected",
            (Self::ZhCn, MenuUnavailable::TerminalDisconnected) => "终端已断开",
            (Self::EnUs, MenuUnavailable::NotGitRepository) => "Not in a Git repository",
            (Self::ZhCn, MenuUnavailable::NotGitRepository) => "不在 Git 仓库里",
            (Self::EnUs, MenuUnavailable::NoSelection) => "Select text first",
            (Self::ZhCn, MenuUnavailable::NoSelection) => "请先选中文本",
            (Self::EnUs, MenuUnavailable::WorktreeStays) => "A worktree stays with its repository",
            (Self::ZhCn, MenuUnavailable::WorktreeStays) => "工作树跟着它的仓库，不能换机器",
            (Self::EnUs, MenuUnavailable::OtherMachine) => {
                "Agents can’t start on another machine yet"
            }
            (Self::ZhCn, MenuUnavailable::OtherMachine) => "暂时不能在别的机器上启动 Agent",
            (Self::EnUs, MenuUnavailable::OnlyContent) => "The Panel holds only this",
            (Self::ZhCn, MenuUnavailable::OnlyContent) => "面板里只有它",
            (Self::EnUs, MenuUnavailable::AloneInTab) => "Already alone in its Tab",
            (Self::ZhCn, MenuUnavailable::AloneInTab) => "已独占一个标签页",
            (Self::EnUs, MenuUnavailable::ShowTerminalToRename) => {
                "Show the terminal to rename first"
            }
            (Self::ZhCn, MenuUnavailable::ShowTerminalToRename) => "请先显示要重命名的终端",
            (Self::EnUs, MenuUnavailable::AlreadyFloating) => "Already a floating window",
            (Self::ZhCn, MenuUnavailable::AlreadyFloating) => "已经是浮窗",
            (Self::EnUs, MenuUnavailable::AloneInFloatingWindow) => {
                "Already alone in a floating window"
            }
            (Self::ZhCn, MenuUnavailable::AloneInFloatingWindow) => "已独占一个浮窗",
            (Self::EnUs, MenuUnavailable::AloneInArea) => "Already alone in its Area",
            (Self::ZhCn, MenuUnavailable::AloneInArea) => "已独占一个区域",
            _ => return None,
        })
    }
    /// The mode a key row's key works in, which leads the row: `Copy mode · Search …`.
    pub(crate) const fn menu_key_mode(self, sidebar: bool) -> &'static str {
        match (self, sidebar) {
            (Self::EnUs, false) => "Copy mode",
            (Self::ZhCn, false) => "复制模式",
            (Self::EnUs, true) => "Sidebar",
            (Self::ZhCn, true) => "边栏",
        }
    }

    /// A heading's words; the text a line that says nothing matched shows as typed.
    pub fn menu_heading(self, heading: MenuHeading, query: &str) -> Cow<'static, str> {
        Cow::Borrowed(match (self, heading) {
            (Self::EnUs, MenuHeading::Folders) => "New Workspace in folder",
            (Self::ZhCn, MenuHeading::Folders) => "在文件夹中新建工作区",
            (Self::EnUs, MenuHeading::OpenWorktree) => "Open existing Worktree",
            (Self::ZhCn, MenuHeading::OpenWorktree) => "打开已有工作树",
            (Self::EnUs, MenuHeading::Agents) => "Agents",
            (Self::ZhCn, MenuHeading::Agents) => "Agent",
            (Self::EnUs, MenuHeading::RunsOn) => "Runs on",
            (Self::ZhCn, MenuHeading::RunsOn) => "运行在",
            (Self::EnUs, MenuHeading::NewTerminalsOpenOn) => "New terminals open on",
            (Self::ZhCn, MenuHeading::NewTerminalsOpenOn) => "新终端开在",
            (Self::EnUs, MenuHeading::Recent) => "Recent",
            (Self::ZhCn, MenuHeading::Recent) => "最近",
            (locale, MenuHeading::Category(words)) => locale.words(words),
            (Self::EnUs, MenuHeading::TopHit) => "Top hit",
            (Self::ZhCn, MenuHeading::TopHit) => "最佳匹配",
            (Self::EnUs, MenuHeading::Waiting) => "Waiting for you",
            (Self::ZhCn, MenuHeading::Waiting) => "等你处理",
            (Self::EnUs, MenuHeading::Suggested) => "Suggested",
            (Self::ZhCn, MenuHeading::Suggested) => "建议",
            (locale, MenuHeading::Kind(kind)) => locale.search_kind(kind),
            (locale, MenuHeading::NoMatch(filter)) => {
                return Cow::Owned(locale.search_no_match(filter, query));
            }
            (Self::EnUs, MenuHeading::JoinPanel) => "Join Panel",
            (Self::ZhCn, MenuHeading::JoinPanel) => "并入面板",
            (Self::EnUs, MenuHeading::IntoTab) => "Into Tab",
            (Self::ZhCn, MenuHeading::IntoTab) => "放进标签页",
            (Self::EnUs, MenuHeading::NewTabInArea) => "New Tab in Area",
            (Self::ZhCn, MenuHeading::NewTabInArea) => "成为区域的新标签页",
            (Self::EnUs, MenuHeading::OtherWorkspace) => "Other Workspace",
            (Self::ZhCn, MenuHeading::OtherWorkspace) => "其他工作区",
            (Self::EnUs, MenuHeading::Area) => "Area",
            (Self::ZhCn, MenuHeading::Area) => "区域",
        })
    }
    /// `[v]` beside the Tab strip's `[+]`, which opens the new-Tab menu.
    pub(crate) const fn new_tab_menu_label(self) -> &'static str {
        match self {
            Self::EnUs => "New Tab menu",
            Self::ZhCn => "新建标签页菜单",
        }
    }
    pub(crate) const fn menu_title(self) -> &'static str {
        match self {
            Self::EnUs => "Actions",
            Self::ZhCn => "操作",
        }
    }
}
