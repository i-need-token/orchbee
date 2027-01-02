//! One declaration per menu action: its title in every shipped locale, its stable identity, its
//! category, the words a search finds it by, and its tone.
//!
//! A new action is its `MenuAction` variant, its arm here, what it runs
//! (`MenuAction::client_action` or its menu's owner) and its place in a menu's list.

use orchbee_workbench_protocol::TabGroupColor;

use super::{ActionCategory, ActionIdentity, ActionMetadata, ActionTone};
use crate::client_actions::{KeyRow, MenuAction, RowEndPart, SearchRow};
use crate::localization::{ConfirmationAnswer, Locale, PanelDirection, PrefixDesc, Words, words};
use crate::one_time_hint::OneTimeHint;
use crate::processes_page::values::Act;
use crate::usage_page::keys::Act as UsageAct;

/// The words a search finds an action by, beyond its title and its key.
mod alias {
    use crate::localization::{Words, words};

    pub(super) const ACTIONS: Words = words("actions", "动作");
    pub(super) const COMMANDS: Words = words("commands", "命令");
    pub(super) const PREFERENCES: Words = words("preferences", "偏好设置");
    pub(super) const WORKSPACE: Words = words("workspace", "工作区");
    pub(super) const WORKTREE: Words = words("worktree", "工作树");
    pub(super) const BRANCH: Words = words("git branch checkout", "git 分支 检出");
    pub(super) const NEW_WORKSPACE: Words = words("new workspace", "新建工作区");
    pub(super) const DIRECTORY: Words = words("choose directory", "选择目录");
    pub(super) const PROJECT: Words = words("project", "项目");
    pub(super) const TAB: Words = words("tab", "标签页");
    pub(super) const PANE: Words = words("panel", "面板");
    pub(super) const SPLIT: Words = words("split", "拆分 分屏");
    pub(super) const RESIZE: Words = words("resize", "调整大小");
    pub(super) const COPY: Words = words("copy", "复制");
    pub(super) const FIND: Words = words("find search", "查找 搜索");
    pub(super) const CLOSE: Words = words("close", "关闭");
    pub(super) const RENAME: Words = words("rename", "重命名");
    pub(super) const MOVE: Words = words("move", "移动");
    pub(super) const SELECT: Words = words("select", "选择");
    pub(super) const SIDEBAR: Words = words("sidebar", "边栏");
    pub(super) const NAVIGATOR: Words = words("navigator", "导航");
    pub(super) const AGENT: Words = words("agent", "Agent");
    pub(super) const HELP: Words = words("help", "帮助");
    pub(super) const MOUSE: Words = words("mouse", "鼠标");
    // Leaving is also what people call quitting or exiting; the title stays Leave view.
    pub(super) const DETACH: Words = words("detach quit exit", "分离 退出 关闭");
    pub(super) const FLOATING: Words = words("floating window picture", "浮窗 画中画");
    pub(super) const AREA: Words = words("area", "区域");
    pub(super) const PROCESSES: Words = words(
        "servers services localhost forwarding task manager",
        "服务 占用 转发 任务管理器",
    );
    pub(super) const DESKTOP_APP: Words =
        words("download install website gui", "安装 官网 客户端 图形界面");
    pub(super) const REPOSITORY: Words = words("repository source code", "仓库 源码 开源");
    pub(super) const USAGE: Words = words(
        "tokens cost spending quota limits",
        "token 费用 花费 额度 限额",
    );
}

const ACTIONS: &[Words] = &[alias::ACTIONS, alias::COMMANDS];
const PREFERENCES: &[Words] = &[alias::PREFERENCES];
const WORKTREE: &[Words] = &[alias::WORKTREE];
const BRANCH: &[Words] = &[alias::WORKTREE, alias::BRANCH, alias::NEW_WORKSPACE];
const NEW_WORKSPACE: &[Words] = &[alias::NEW_WORKSPACE];
const OPEN_FOLDER: &[Words] = &[alias::NEW_WORKSPACE, alias::DIRECTORY];
const WORKSPACE_TITLE: Words = words("New Workspace", "新建工作区");
const PROJECT_TITLE: Words = words("New Project…", "新建项目…");
const PROJECT: &[Words] = &[alias::PROJECT];
const TAB: &[Words] = &[alias::TAB];
const PANE: &[Words] = &[alias::PANE];
const SPLIT: &[Words] = &[alias::PANE, alias::SPLIT];
const RESIZE: &[Words] = &[alias::PANE, alias::RESIZE];
const COPY: &[Words] = &[alias::COPY];
const FIND: &[Words] = &[alias::COPY, alias::FIND];
const CLOSE_TAB: &[Words] = &[alias::TAB, alias::CLOSE];
const RENAME_TAB: &[Words] = &[alias::TAB, alias::RENAME];
const MOVE_TAB: &[Words] = &[alias::TAB, alias::MOVE];
const SELECT_TAB: &[Words] = &[alias::TAB, alias::SELECT];
const SIDEBAR: &[Words] = &[alias::SIDEBAR];
const ROW_END: &[Words] = &[alias::SIDEBAR, alias::AGENT];
const NAVIGATOR: &[Words] = &[alias::NAVIGATOR];
const AGENT: &[Words] = &[alias::AGENT];
const MOUSE: &[Words] = &[alias::MOUSE];
const DETACH: &[Words] = &[alias::DETACH];
const NONE: &[Words] = &[];
const COMMANDS: &[Words] = &[alias::COMMANDS];
const PROCESSES: &[Words] = &[alias::PROCESSES];
const DESKTOP_APP: &[Words] = &[alias::DESKTOP_APP];
const REPOSITORY: &[Words] = &[alias::REPOSITORY];
const USAGE: &[Words] = &[alias::USAGE];
/// Key rows answer a search for help, which is where their keys were once listed.
const KEYS: &[Words] = &[alias::HELP];
const COPY_KEYS: &[Words] = &[alias::COPY, alias::HELP];
const SIDEBAR_KEYS: &[Words] = &[alias::SIDEBAR, alias::HELP];

const fn built_in(
    id: &'static str,
    category: ActionCategory,
    search_aliases: &'static [Words],
) -> ActionMetadata<'static> {
    ActionMetadata {
        identity: ActionIdentity::BuiltIn(id),
        category,
        search_aliases,
    }
}

/// What one menu action declares about itself.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Declaration {
    title: Words,
    pub(crate) action: ActionMetadata<'static>,
    pub(crate) tone: ActionTone,
}

const fn declared(title: Words, action: ActionMetadata<'static>) -> Declaration {
    Declaration {
        title,
        action,
        tone: ActionTone::Ordinary,
    }
}

impl Declaration {
    /// The action ends something the user may want back.
    const fn destructive(mut self) -> Self {
        self.tone = ActionTone::Destructive;
        self
    }
}

/// Operations several rows reach. Those rows differ in title or target and share the identity,
/// the category and the search words.
mod operation {
    use super::super::{ActionCategory as C, ActionMetadata};
    use super::{
        AGENT, BRANCH, CLOSE_TAB, MOVE_TAB as MOVE_TAB_WORDS, NEW_WORKSPACE, PROJECT, TAB, built_in,
    };

    pub(super) const CREATE_TAB: ActionMetadata<'static> =
        built_in("workbench.terminal.create", C::Tab, TAB);
    pub(super) const MOVE_TAB: ActionMetadata<'static> =
        built_in("tabs.tab.move", C::Tab, MOVE_TAB_WORDS);
    pub(super) const PIN_TAB: ActionMetadata<'static> =
        built_in("tabs.tab.pinned.set", C::Tab, TAB);
    pub(super) const UPDATE_GROUP: ActionMetadata<'static> =
        built_in("tabs.group.update", C::Tab, TAB);
    pub(super) const MOVE_TO_GROUP: ActionMetadata<'static> =
        built_in("tabs.tab.move-to-group", C::Tab, MOVE_TAB_WORDS);
    pub(super) const CLOSE_TABS: ActionMetadata<'static> =
        built_in("tabs.tab.close", C::Tab, CLOSE_TAB);
    pub(super) const QUICK_WORKSPACE: ActionMetadata<'static> = built_in(
        "orchbee.native.workspace.quick-create",
        C::Workspace,
        NEW_WORKSPACE,
    );
    pub(super) const SET_PROJECT: ActionMetadata<'static> =
        built_in("workbench.workspace.set-project", C::Workspace, PROJECT);
    pub(super) const OPEN_WORKTREE: ActionMetadata<'static> =
        built_in("orchbee.native.worktree.open", C::Workspace, BRANCH);
    pub(super) const CLOSE_WORKSPACE: ActionMetadata<'static> = built_in(
        "workbench.workspace.delete",
        C::Workspace,
        &[super::alias::WORKSPACE, super::alias::CLOSE],
    );
    pub(super) const START_AGENT: ActionMetadata<'static> =
        built_in("orchbee.native.agent.start", C::Agent, AGENT);
    pub(super) const CONFIRMATIONS: ActionMetadata<'static> =
        built_in("orchbee.native.agent.confirmations.choose", C::Agent, AGENT);
    pub(super) const SELECT_WORKSPACE: ActionMetadata<'static> = built_in(
        "orchbee.native.workspace.select",
        C::Navigation,
        &[super::alias::WORKSPACE, super::alias::SELECT],
    );
    pub(super) const SELECT_AGENT: ActionMetadata<'static> = built_in(
        "orchbee.native.agent.select",
        C::Agent,
        &[super::alias::AGENT, super::alias::SELECT],
    );
}

const fn panel_focus(direction: PanelDirection) -> Declaration {
    let (title, id) = match direction {
        PanelDirection::Left => (
            words("Focus panel left", "向左聚焦面板"),
            "workbench.panel.active.focus-left",
        ),
        PanelDirection::Down => (
            words("Focus panel down", "向下聚焦面板"),
            "workbench.panel.active.focus-down",
        ),
        PanelDirection::Up => (
            words("Focus panel up", "向上聚焦面板"),
            "workbench.panel.active.focus-up",
        ),
        PanelDirection::Right => (
            words("Focus panel right", "向右聚焦面板"),
            "workbench.panel.active.focus-right",
        ),
    };
    declared(
        title,
        built_in(
            id,
            ActionCategory::Navigation,
            &[alias::PANE, alias::SELECT],
        ),
    )
}

const fn split_panel(direction: PanelDirection) -> Declaration {
    let (title, id) = match direction {
        PanelDirection::Left => (
            words("Split left", "向左拆分"),
            "orchbee.native.panel.split-left",
        ),
        PanelDirection::Down => (
            words("Split down", "向下拆分"),
            "workbench.panel.active.split-below",
        ),
        PanelDirection::Up => (
            words("Split up", "向上拆分"),
            "orchbee.native.panel.split-above",
        ),
        PanelDirection::Right => (
            words("Split right", "向右拆分"),
            "workbench.panel.active.split-right",
        ),
    };
    declared(title, built_in(id, ActionCategory::Pane, SPLIT))
}

const fn resize_panel(direction: PanelDirection) -> Declaration {
    let (title, id) = match direction {
        PanelDirection::Left => (
            words("Resize panel left", "向左调整面板大小"),
            "workbench.panel.active.resize-left",
        ),
        PanelDirection::Down => (
            words("Resize panel down", "向下调整面板大小"),
            "workbench.panel.active.resize-down",
        ),
        PanelDirection::Up => (
            words("Resize panel up", "向上调整面板大小"),
            "workbench.panel.active.resize-up",
        ),
        PanelDirection::Right => (
            words("Resize panel right", "向右调整面板大小"),
            "workbench.panel.active.resize-right",
        ),
    };
    declared(title, built_in(id, ActionCategory::Pane, RESIZE))
}

const fn move_panel(direction: PanelDirection) -> Declaration {
    let (title, id) = match direction {
        PanelDirection::Left => (
            words("Move panel left", "向左移动面板"),
            "workbench.panel.active.move-left",
        ),
        PanelDirection::Down => (
            words("Move panel down", "向下移动面板"),
            "workbench.panel.active.move-down",
        ),
        PanelDirection::Up => (
            words("Move panel up", "向上移动面板"),
            "workbench.panel.active.move-up",
        ),
        PanelDirection::Right => (
            words("Move panel right", "向右移动面板"),
            "workbench.panel.active.move-right",
        ),
    };
    declared(title, built_in(id, ActionCategory::Pane, PANE))
}

const fn group_color(color: TabGroupColor) -> Words {
    match color {
        TabGroupColor::Blue => words("Blue", "蓝色"),
        TabGroupColor::Cyan => words("Cyan", "青色"),
        TabGroupColor::Green => words("Green", "绿色"),
        TabGroupColor::Grey => words("Grey", "灰色"),
        TabGroupColor::Orange => words("Orange", "橙色"),
        TabGroupColor::Pink => words("Pink", "粉色"),
        TabGroupColor::Purple => words("Purple", "紫色"),
        TabGroupColor::Red => words("Red", "红色"),
        TabGroupColor::Yellow => words("Yellow", "黄色"),
    }
}

const fn confirmation_answer(answer: ConfirmationAnswer) -> Words {
    match answer {
        ConfirmationAnswer::Off => words("Off", "关闭"),
        ConfirmationAnswer::Run => words("This Agent only", "仅此 Agent"),
        // `{agent}` is the product name; the row fills it.
        ConfirmationAnswer::AgentType => words("Always for {agent}", "{agent} 始终允许"),
        ConfirmationAnswer::No => words("No", "不用"),
    }
}

/// Tab 1..9 is the GUI's select-by-position operation; other key rows only teach a key.
const fn key_row(row: KeyRow) -> ActionMetadata<'static> {
    if matches!(row, KeyRow::Prefix(PrefixDesc::SelectTabDigit)) {
        return built_in(
            "workbench.tab.select-by-position",
            ActionCategory::Navigation,
            KEYS,
        );
    }
    built_in(
        "orchbee.native.key-reference",
        ActionCategory::Input,
        match row {
            KeyRow::Prefix(_) => KEYS,
            KeyRow::Copy(_) => COPY_KEYS,
            KeyRow::Sidebar(_) => SIDEBAR_KEYS,
        },
    )
}

/// What a row of a Ports & Processes page offers, which the GUI's rows offer under the same
/// identities. The GUI has none for the way to a terminal.
const fn processes_act(act: Act) -> Declaration {
    let identity = match act {
        Act::Open => "workbench.service.open",
        Act::OpenInSystemBrowser => "workbench.service.open-in-system-browser",
        Act::CopyAddress => "workbench.service.copy-address",
        Act::GoToTerminal => "orchbee.native.processes-page.go-to-terminal",
        Act::Forward => "workbench.port.forward",
        Act::StopForwarding => "workbench.port.stop-forwarding",
        Act::CopyCommand => "workbench.process.copy-command",
        Act::Stop => "workbench.service.stop",
        Act::EndProcess => "workbench.process.end",
    };
    let declaration = declared(
        crate::localization::processes_act(act),
        built_in(identity, ActionCategory::Workspace, NONE),
    );
    if act.ends() {
        declaration.destructive()
    } else {
        declaration
    }
}

/// What a usage page's menu offers. The GUI's page has controls of its own for both.
const fn usage_act(act: UsageAct) -> Declaration {
    let identity = match act {
        UsageAct::Divide(_) => "orchbee.native.usage-page.divide",
        UsageAct::ShowInDesktop => "orchbee.native.usage-page.show-in-desktop",
    };
    declared(
        crate::localization::usage_act(act),
        built_in(identity, ActionCategory::Workspace, NONE),
    )
}

impl MenuAction {
    /// Dynamic color and group indices remain typed `MenuAction` input and therefore do not mint
    /// per-row action identities.
    pub(crate) fn declaration(&self) -> Declaration {
        use ActionCategory as C;
        match self {
            Self::SplitPanel(direction) => split_panel(*direction),
            Self::Zoom => declared(
                words("Maximize / Restore", "最大化 / 还原"),
                built_in("workbench.panel.active.maximization.toggle", C::Pane, PANE),
            ),
            Self::Copy => declared(
                words("Keyboard copy mode", "键盘复制模式"),
                built_in("orchbee.native.copy-mode.enter", C::Input, COPY),
            ),
            // Shares the GUI terminal catalog identity: the same copy operation, not a new one.
            Self::CopySelection => declared(
                words("Copy", "复制"),
                built_in("terminal.selection.copy", C::Pane, COPY),
            ),
            Self::Takeover => declared(
                words("Type here", "在这里输入"),
                built_in("orchbee.native.panel.control.takeover", C::Pane, PANE),
            ),
            // Shares the GUI's Panel close, which closes the Panel with every terminal it holds
            // whichever one it shows; the GUI's active-terminal close closes a shown child alone.
            Self::ClosePane => declared(
                words("Close panel…", "关闭面板…"),
                built_in(
                    "workbench.panel.target.close",
                    C::Pane,
                    &[alias::PANE, alias::CLOSE],
                ),
            )
            .destructive(),
            Self::MovePanel(direction) => move_panel(*direction),
            Self::NewTab => declared(words("New Tab", "新建标签页"), operation::CREATE_TAB),
            Self::NewTabWithProfile(_) => {
                declared(words("New Tab", "新建标签页"), operation::CREATE_TAB)
            }
            // The row starts a Tab with the default profile; its `▸` lists the others.
            Self::TabCreation => declared(
                words("New Tab", "新建标签页"),
                built_in("orchbee.native.tab-create.open", C::Tab, ACTIONS),
            ),
            Self::NewTabToRight => declared(
                words("New Tab to right", "在此标签页右侧新建"),
                operation::CREATE_TAB,
            ),
            Self::NewTabInGroup => declared(
                words("New Tab in group", "在分组中新建标签页"),
                operation::CREATE_TAB,
            ),
            Self::DuplicateTab => declared(
                words("Duplicate Tab", "复制标签页"),
                built_in("tabs.tab.duplicate", C::Tab, TAB),
            ),
            Self::MoveTabPrevious => declared(
                words("Move this Tab left", "向左移动此标签页"),
                operation::MOVE_TAB,
            ),
            Self::MoveTabNext => declared(
                words("Move this Tab right", "向右移动此标签页"),
                operation::MOVE_TAB,
            ),
            Self::MoveTabFirst => declared(
                words("Move this Tab to start", "将此标签页移至开头"),
                operation::MOVE_TAB,
            ),
            Self::MoveTabLast => declared(
                words("Move this Tab to end", "将此标签页移至末尾"),
                operation::MOVE_TAB,
            ),
            Self::SelectTab => declared(
                words("Add this Tab to selection", "将此标签页加入选择"),
                built_in("tabs.tab.select", C::Tab, SELECT_TAB),
            ),
            Self::SelectAllTabs => declared(
                words("Select all Tabs", "选择所有标签页"),
                built_in("orchbee.native.tab-selection.all", C::Tab, SELECT_TAB),
            ),
            Self::ClearTabSelection => declared(
                words("Keep only current Tab selected", "仅保留当前标签页的选择"),
                built_in("orchbee.native.tab-selection.clear", C::Tab, SELECT_TAB),
            ),
            Self::PinTab => declared(words("Pin Tab", "固定标签页"), operation::PIN_TAB),
            Self::UnpinTab => declared(words("Unpin Tab", "取消固定标签页"), operation::PIN_TAB),
            Self::ManageGroups => declared(
                words("Add Tab to group", "将标签页加入分组"),
                built_in("orchbee.native.tab-groups.open", C::Tab, ACTIONS),
            ),
            Self::CreateGroup => declared(
                words("New group…", "新建分组…"),
                built_in("tabs.group.create", C::Tab, TAB),
            ),
            Self::RenameGroup => {
                declared(words("Rename group", "重命名分组"), operation::UPDATE_GROUP)
            }
            Self::ChooseGroupColor => declared(
                words("Group color", "分组颜色"),
                built_in(
                    "orchbee.native.tab-group.color-choices.open",
                    C::Tab,
                    ACTIONS,
                ),
            ),
            Self::GroupColor(color) => declared(group_color(*color), operation::UPDATE_GROUP),
            Self::JoinGroup(_) => declared(
                words("Move Tab to group", "将标签页移入分组"),
                operation::MOVE_TO_GROUP,
            ),
            Self::RemoveFromGroup => declared(
                words("Remove Tab from group", "将标签页移出分组"),
                operation::MOVE_TO_GROUP,
            ),
            Self::Ungroup => declared(
                words("Ungroup, keep Tabs", "取消分组，保留标签页"),
                built_in("tabs.group.ungroup", C::Tab, TAB),
            ),
            Self::RenameTab => declared(
                words("Rename Tab", "重命名标签页"),
                built_in("workbench.tab.title.set", C::Tab, RENAME_TAB),
            ),
            Self::RenamePanel => declared(
                words("Rename Panel", "重命名面板"),
                built_in(
                    "workbench.panel.rename",
                    C::Pane,
                    &[alias::PANE, alias::RENAME],
                ),
            ),
            Self::FindInTerminal => declared(
                words("Find in terminal", "在终端中查找"),
                built_in("terminal.search.open", C::Pane, FIND),
            ),
            Self::ClearTerminal => declared(
                words("Clear terminal", "清除终端"),
                built_in("terminal.clear", C::Pane, PANE),
            ),
            // Shares the GUI Workbench identity: the same Session-wide focus history step.
            Self::LastPanel => declared(
                words("Back to last focused panel", "回到上次聚焦的面板"),
                built_in(
                    "workbench.panel.focus-last",
                    C::Navigation,
                    &[alias::PANE, alias::SELECT],
                ),
            ),
            Self::CloseSelectedTabs => {
                declared(words("Close Tab…", "关闭标签页…"), operation::CLOSE_TABS).destructive()
            }
            Self::CloseOtherTabs => declared(
                words("Close other Tabs…", "关闭其他标签页…"),
                operation::CLOSE_TABS,
            )
            .destructive(),
            Self::CloseTrailingTabs => declared(
                words("Close Tabs to the right…", "关闭右侧标签页…"),
                operation::CLOSE_TABS,
            )
            .destructive(),
            Self::CloseGroup => {
                declared(words("Close group…", "关闭分组…"), operation::CLOSE_TABS).destructive()
            }
            Self::CloseTab => {
                declared(words("Close Tab…", "关闭标签页…"), operation::CLOSE_TABS).destructive()
            }
            Self::QuickWorkspace | Self::WorkspaceFolders => {
                declared(WORKSPACE_TITLE, operation::QUICK_WORKSPACE)
            }
            Self::WorkspaceAtDirectory => declared(
                words("Open Folder…", "打开文件夹…"),
                built_in(
                    "orchbee.native.workspace.create-in-directory",
                    C::Workspace,
                    OPEN_FOLDER,
                ),
            ),
            // Shares the GUI's identity: the same empty Project by the name the person gives it.
            Self::NewProject => declared(
                PROJECT_TITLE,
                built_in("workbench.project.new", C::Project, PROJECT),
            ),
            Self::RenameWorkspace => declared(
                words("Rename Workspace", "重命名工作区"),
                built_in(
                    "orchbee.native.workspace.rename",
                    C::Workspace,
                    &[alias::WORKSPACE, alias::RENAME],
                ),
            ),
            Self::RenameProject => declared(
                words("Rename Project", "重命名项目"),
                built_in("workbench.project.rename", C::Project, PROJECT),
            ),
            Self::WorkspaceProjects => declared(
                words("Move to Project", "移动到项目"),
                built_in(
                    "orchbee.native.workspace.project-menu.open",
                    C::Workspace,
                    PROJECT,
                ),
            ),
            // Shares the GUI's Copy URL of a web page; the TUI offers it on a page's Tab.
            Self::CopyPageUrl => declared(
                words("Copy URL", "复制网址"),
                built_in("workbench.web-page.copy-url", C::Tab, COPY),
            ),
            // Shares the GUI's opening of the page, which shows the one the Workspace has.
            Self::OpenProcesses => declared(
                words("Open Ports & Processes", "打开端口与进程"),
                built_in("workbench.processes-page.open", C::Workspace, PROCESSES),
            ),
            Self::ProcessesAct(act) => processes_act(*act),
            Self::OpenUsage => declared(
                words("Open Usage", "打开用量"),
                built_in("workbench.usage-page.open", C::Workspace, USAGE),
            ),
            Self::UsageAct(act) => usage_act(*act),
            Self::ChangeMachine => declared(
                words("Change machine", "更换机器"),
                built_in(
                    "orchbee.native.workspace.machine-menu.open",
                    C::Workspace,
                    &[alias::WORKSPACE, alias::MOVE],
                ),
            ),
            Self::MoveToMachine(_) => declared(
                words("Move to machine", "移到机器"),
                built_in("orchbee.native.workspace.set-machine", C::Workspace, NONE),
            ),
            Self::ManageMachines => declared(
                words("Manage machines…", "管理机器…"),
                built_in("orchbee.native.machines.settings.open", C::Navigation, NONE),
            ),
            Self::CreateWorkspaceProject => declared(
                PROJECT_TITLE,
                built_in("workbench.workspace.create-project", C::Workspace, PROJECT),
            ),
            Self::LeaveWorkspaceProject => declared(
                words("Remove from Project", "移出项目"),
                operation::SET_PROJECT,
            ),
            Self::JoinWorkspaceProject(_) => {
                declared(words("Move to Project", "移入项目"), operation::SET_PROJECT)
            }
            Self::WorkspaceInFolder(_) => declared(
                words("New Workspace in folder", "在文件夹中新建工作区"),
                operation::QUICK_WORKSPACE,
            ),
            Self::AddRepository => declared(
                words("Add a Repository…", "加一个仓库…"),
                built_in(
                    "orchbee.native.worktree.add-repository",
                    C::Workspace,
                    WORKTREE,
                ),
            ),
            Self::RemoveWorktree => declared(
                words("Close and Remove Worktree…", "关闭并移除 worktree…"),
                built_in("orchbee.native.worktree.remove", C::Workspace, WORKTREE),
            )
            .destructive(),
            Self::ReopenLeftWorktrees => declared(
                words("Reopen Closed Workspace", "重新打开刚关闭的工作区"),
                operation::QUICK_WORKSPACE,
            ),
            Self::DeleteLeftWorktrees => declared(
                words(
                    "Delete the Closed Workspace's Files…",
                    "删除刚关闭的工作区的文件…",
                ),
                built_in("workbench.worktree.delete-left", C::Workspace, WORKTREE),
            )
            .destructive(),
            Self::DeleteWorkspace => declared(
                words("Close Workspace…", "关闭工作区…"),
                operation::CLOSE_WORKSPACE,
            )
            .destructive(),
            Self::DeleteProject => declared(
                words("Ungroup", "取消分组"),
                built_in("workbench.project.dissolve", C::Project, PROJECT),
            ),
            Self::CloseProjectWorkspaces => declared(
                words("Close all Workspaces…", "关闭项目内全部工作区…"),
                built_in("workbench.project.close-all", C::Project, PROJECT),
            ),
            Self::CloseWorkspace => declared(
                words("Close Workspace…", "关闭工作区…"),
                operation::CLOSE_WORKSPACE,
            ),
            Self::NewWorkspace => declared(
                WORKSPACE_TITLE,
                built_in("workbench.workspace.create", C::Workspace, NEW_WORKSPACE),
            ),
            Self::NewWorktree => declared(
                words("New Branch (Worktree)…", "新建分支（worktree）…"),
                built_in("orchbee.native.worktree.create", C::Workspace, BRANCH),
            ),
            Self::OpenWorktree | Self::OpenBranch(_) | Self::BranchesNote(_) => declared(
                words("Open Existing Branch", "打开已有分支"),
                operation::OPEN_WORKTREE,
            ),
            Self::Settings => declared(
                words("Settings…", "设置…"),
                built_in("workbench.settings.open", C::Application, PREFERENCES),
            ),
            // Shares the window's identity: the same switch to the active version.
            Self::Update => declared(
                words("Update", "更新"),
                built_in("workbench.client.update", C::Client, NONE),
            ),
            Self::ShowLeftTerminals => declared(
                words("Terminals on the old version…", "仍在旧版本上的终端…"),
                built_in("orchbee.native.update.left-terminals.open", C::Client, NONE),
            ),
            Self::OpenHintPage(OneTimeHint::DesktopApp) => declared(
                words("Get the desktop app", "下载桌面端"),
                built_in(
                    "orchbee.native.desktop-app.get",
                    C::Application,
                    DESKTOP_APP,
                ),
            ),
            Self::OpenHintPage(OneTimeHint::Star) => declared(
                words("Star on GitHub", "在 GitHub 上点个 Star"),
                built_in("workbench.repository.star", C::Application, REPOSITORY),
            ),
            Self::OpenSearch => declared(
                words("Search", "搜索"),
                built_in("workbench.search.open", C::Navigation, NONE),
            ),
            Self::Machines => declared(
                words("Machines…", "机器…"),
                built_in("orchbee.native.machines.open", C::Navigation, NONE),
            ),
            Self::BrowseMachines => declared(
                words("Browse machines", "浏览机器"),
                built_in("orchbee.native.machines.browse", C::Navigation, NONE),
            ),
            Self::Sidebar => declared(
                words("Toggle sidebar", "切换边栏"),
                built_in("workbench.sidebar.toggle", C::Navigation, SIDEBAR),
            ),
            Self::SidebarRowEnd {
                part: RowEndPart::Time,
                shown,
            } => declared(
                if *shown {
                    words("Hide the time in the list", "在列表里隐藏时长")
                } else {
                    words("Show the time in the list", "在列表里显示时长")
                },
                built_in("orchbee.native.sidebar.time.toggle", C::Navigation, ROW_END),
            ),
            Self::SidebarRowEnd {
                part: RowEndPart::Agent,
                shown,
            } => declared(
                if *shown {
                    words("Hide the Agent type in the list", "在列表里隐藏 Agent 类型")
                } else {
                    words("Show the Agent type in the list", "在列表里显示 Agent 类型")
                },
                built_in(
                    "orchbee.native.sidebar.agent.toggle",
                    C::Navigation,
                    ROW_END,
                ),
            ),
            Self::Navigator => declared(
                words("Workspace navigator", "工作区导航器"),
                built_in(
                    "orchbee.native.workspace-navigator.toggle",
                    C::Navigation,
                    NAVIGATOR,
                ),
            ),
            Self::StartAgent => {
                declared(words("Start Agent…", "启动 Agent…"), operation::START_AGENT)
            }
            // A row shows its provider's product name; this names the action itself.
            Self::ChildTerminalCreation | Self::NewChildTerminal(_) => declared(
                words("New child terminal", "新建子终端"),
                built_in("workbench.panel.child-terminal.create", C::Pane, PANE),
            ),
            Self::ChildTerminalChoices => declared(
                words("Start in new child terminal", "在新子终端中启动"),
                built_in("orchbee.native.child-terminal-create.open", C::Pane, PANE),
            ),
            Self::PanelTerminals | Self::ShowPanelTerminal { .. } => declared(
                words("Child terminals", "子终端"),
                built_in("orchbee.native.panel.terminals", C::Pane, PANE),
            ),
            Self::CloseChildTerminal => declared(
                words("Close child terminal…", "关闭子终端…"),
                built_in("workbench.panel.child-terminal.target.close", C::Pane, PANE),
            )
            .destructive(),
            // A GUI window reopens it from its page alone, so the identity is the TUI's own.
            Self::ReopenTerminal => declared(
                words("Reopen terminal", "重新打开终端"),
                built_in("orchbee.native.panel.terminal.reopen", C::Pane, PANE),
            ),
            // Share the GUI Workbench identities: the same walk through the focused Panel's
            // terminals.
            Self::NextChildTerminal => declared(
                words("Select next child terminal", "选择下一个子终端"),
                built_in(
                    "workbench.panel.child-terminal.select-next",
                    C::Navigation,
                    &[alias::PANE, alias::SELECT],
                ),
            ),
            Self::PreviousChildTerminal => declared(
                words("Select previous child terminal", "选择上一个子终端"),
                built_in(
                    "workbench.panel.child-terminal.select-previous",
                    C::Navigation,
                    &[alias::PANE, alias::SELECT],
                ),
            ),
            // Shares the GUI's close of one content named by its location; its row names the
            // content.
            Self::CloseContent => declared(
                words("Close…", "关闭…"),
                built_in(
                    "workbench.panel.content.target.close",
                    C::Pane,
                    &[alias::PANE, alias::CLOSE],
                ),
            )
            .destructive(),
            // Shares the GUI's Move to… of the shown content; each row carries the place it names.
            Self::ContentMoves | Self::MoveContent(_) => declared(
                words("Move to…", "移到…"),
                built_in(
                    "workbench.panel.content.move",
                    C::Pane,
                    &[alias::PANE, alias::MOVE],
                ),
            ),
            // Shares the GUI's float of a Panel into a new floating window.
            Self::FloatPanel => declared(
                words("Float Panel", "浮出面板"),
                built_in(
                    "workbench.panel.float",
                    C::Pane,
                    &[alias::PANE, alias::FLOATING],
                ),
            ),
            // Shares the GUI's walk of the regions, which the floating windows join.
            Self::NextArea => declared(
                words("Focus next Area", "聚焦下一个区域"),
                built_in(
                    "workbench.focus.next-region",
                    C::Navigation,
                    &[alias::AREA, alias::FLOATING],
                ),
            ),
            // Shares the GUI's maximize of the focused Area over the layout's others.
            Self::ToggleAreaZoom => declared(
                words("Maximize / Restore Area", "最大化 / 还原区域"),
                built_in(
                    "workbench.area.maximize.toggle",
                    C::Navigation,
                    &[alias::AREA],
                ),
            ),
            // The GUI's floating window shrinks by itself, so it has no Action to share.
            Self::ShrinkFloatingArea => declared(
                words("Shrink to Picture in Picture", "缩成画中画"),
                built_in(
                    "orchbee.native.floating.shrink",
                    C::Navigation,
                    &[alias::FLOATING],
                ),
            ),
            // Shares the GUI's merge of a floating window; its row names the Area it joins.
            Self::MergeFloatingArea => declared(
                words("Merge into Area", "并入区域"),
                built_in(
                    "workbench.floating.merge",
                    C::Tab,
                    &[alias::FLOATING, alias::AREA],
                ),
            ),
            // Docks a floating window's one Panel into the current Tab, which the GUI does by a drag.
            Self::DockFloatingArea => declared(
                words("Dock to current Tab", "停靠到当前标签页"),
                built_in(
                    "orchbee.native.floating.dock",
                    C::Tab,
                    &[alias::FLOATING, alias::AREA],
                ),
            ),
            // Shares the GUI's move of a Tab to another Area, a new one or a floating window.
            Self::TabMoves | Self::MoveTab(_) => declared(
                words("Move Tab To…", "把标签页移到…"),
                built_in(
                    "workbench.tab.relocate",
                    C::Tab,
                    &[alias::MOVE, alias::AREA],
                ),
            ),
            // Shares the GUI's move of a whole Tab Group, which keeps its name and color.
            Self::GroupMoves => declared(
                words("Move group to…", "把分组移到…"),
                built_in(
                    "workbench.tab.relocate",
                    C::Tab,
                    &[alias::MOVE, alias::AREA],
                ),
            ),
            // Shares the GUI's move of an Area: out of the layout into a floating window.
            Self::FloatArea => declared(
                words("Float Area", "放成浮窗"),
                built_in(
                    "workbench.area.relocate",
                    C::Navigation,
                    &[alias::AREA, alias::FLOATING],
                ),
            ),
            // Shares the GUI's move of an Area: a floating window back into the layout.
            Self::PutBackArea => declared(
                words("Put back in layout", "放回布局"),
                built_in(
                    "workbench.area.relocate",
                    C::Navigation,
                    &[alias::AREA, alias::FLOATING],
                ),
            ),
            // Shares the GUI's merge of an Area; each row names the Area it joins.
            Self::AreaMerges | Self::MergeArea(_) => declared(
                words("Merge into Area…", "并入区域…"),
                built_in("workbench.area.merge", C::Tab, &[alias::AREA, alias::MOVE]),
            ),
            // Shares the GUI's close of an Area, which closes all its Tabs.
            Self::CloseArea => declared(
                words("Close Area", "关闭区域"),
                built_in("workbench.area.close", C::Tab, &[alias::AREA, alias::CLOSE]),
            )
            .destructive(),
            // Shares the GUI's close of a floating window, which closes all its Tabs.
            Self::CloseFloatingArea => declared(
                words("Close Floating Window", "关闭浮窗"),
                built_in(
                    "workbench.floating.close",
                    C::Tab,
                    &[alias::FLOATING, alias::CLOSE],
                ),
            )
            .destructive(),
            Self::StartAgentInChild(_) => declared(
                words("Start Agent in child terminal", "在子终端中启动 Agent"),
                operation::START_AGENT,
            ),
            Self::StartAgentInTab(_) => declared(
                words("Start Agent in new Tab", "在新标签页中启动 Agent"),
                operation::START_AGENT,
            ),
            Self::WorkspaceAgents => {
                declared(words("Start Agent", "启动 Agent"), operation::START_AGENT)
            }
            Self::MoreAgents => {
                declared(words("More Agents", "更多 Agent"), operation::START_AGENT)
            }
            Self::OpenNotificationTarget => declared(
                words("Go to the Agent that notified", "跳到发通知的 Agent"),
                built_in("orchbee.native.notification.target.open", C::Agent, AGENT),
            ),
            Self::AgentConfirmations => declared(
                words("Allow confirmations", "自动允许确认"),
                operation::CONFIRMATIONS,
            ),
            Self::AgentConfirmation(answer) => {
                declared(confirmation_answer(*answer), operation::CONFIRMATIONS)
            }
            // They share the window's identities: the same two requests.
            Self::QuotaResume { resume: true } => declared(
                words("Resume after quota reset", "额度恢复后继续"),
                built_in("terminal.quota-resume.request", C::Agent, AGENT),
            ),
            Self::QuotaResume { resume: false } => declared(
                words("Don't resume after quota reset", "额度恢复后不继续"),
                built_in("terminal.quota-resume.decline", C::Agent, AGENT),
            ),
            Self::ReleasePointer => declared(
                words("Release mouse", "释放鼠标"),
                built_in("orchbee.native.pointer-capture.toggle", C::Input, MOUSE),
            ),
            Self::Detach => declared(
                words(
                    "Leave view; terminals keep running",
                    "离开界面；终端继续运行",
                ),
                built_in("orchbee.native.window.detach", C::Client, DETACH),
            ),
            Self::NextTab => declared(
                words("Select next Tab", "选择下一个标签页"),
                built_in("workbench.tab.select-next", C::Navigation, SELECT_TAB),
            ),
            Self::PreviousTab => declared(
                words("Select previous Tab", "选择上一个标签页"),
                built_in("workbench.tab.select-previous", C::Navigation, SELECT_TAB),
            ),
            Self::NextWorkspace => declared(
                words("Select next Workspace", "选择下一个工作区"),
                operation::SELECT_WORKSPACE,
            ),
            Self::PreviousWorkspace => declared(
                words("Select previous Workspace", "选择上一个工作区"),
                operation::SELECT_WORKSPACE,
            ),
            Self::FocusPanel(direction) => panel_focus(*direction),
            Self::ResizePanel(direction) => resize_panel(*direction),
            Self::NextAgent => declared(
                words("Select next Agent", "选择下一个 Agent"),
                operation::SELECT_AGENT,
            ),
            Self::PreviousAgent => declared(
                words("Select previous Agent", "选择上一个 Agent"),
                operation::SELECT_AGENT,
            ),
            Self::FocusSidebar => declared(
                words("Focus sidebar", "聚焦边栏"),
                built_in("workbench.focus.sidebar", C::Navigation, SIDEBAR),
            ),
            // The configured identity stays opaque; every configured row shares one menu identity.
            Self::ConfiguredCommand(_) => declared(
                words("Run configured command", "运行已配置的命令"),
                built_in(
                    "orchbee.native.configured-command.run",
                    C::Application,
                    COMMANDS,
                ),
            ),
            Self::Key(row) => declared(words("Shortcut", "快捷键"), key_row(*row)),
            // A place or a setting Search goes to shares the GUI's Action that goes there, and its
            // title is what Enter does there.
            Self::Search(SearchRow::Agent(_)) => declared(
                words("Go to agent", "跳转到 Agent"),
                built_in("workbench.agent.navigate", C::Agent, &[]),
            ),
            Self::Search(SearchRow::Workspace(_)) => declared(
                words("Switch to workspace", "切换到工作区"),
                built_in("workbench.workspace.activate", C::Workspace, &[]),
            ),
            Self::Search(SearchRow::Setting(_)) => declared(
                words("Open in Settings", "打开设置"),
                built_in("workbench.settings.open-setting", C::Application, &[]),
            ),
            Self::Search(SearchRow::ShowAll(_)) => declared(
                words("Show all", "显示全部"),
                built_in("orchbee.native.search.show-all", C::Navigation, &[]),
            ),
            Self::Search(SearchRow::SearchEverything) => declared(
                words("Search everything", "在全部中搜索"),
                built_in("orchbee.native.search.everything", C::Navigation, &[]),
            ),
            Self::Search(SearchRow::FindInTerminal) => declared(
                words("Find", "查找"),
                built_in("orchbee.native.search.find-in-terminal", C::Pane, &[]),
            ),
        }
    }

    /// The action's full title; a row that carries a name of its own shows that instead.
    pub fn title(&self, locale: Locale) -> &'static str {
        locale.words(self.declaration().title)
    }
}
