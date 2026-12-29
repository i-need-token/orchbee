//! Localized labels shared by CLI text projections; machine field names remain unchanged.

use super::Locale;
use orchbee_workbench_protocol::TerminalRuntimeMachineState;

// ---- text presentation labels --------------------------------------------

/// Column headers and field names for the human text surface.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct CliLabels {
    pub(crate) bound_terminals_word: &'static str,
    pub(crate) bound_to: &'static str,
    pub(crate) catalog_revision: &'static str,
    pub(crate) counts: &'static str,
    pub(crate) directories: &'static str,
    pub(crate) directory_id: &'static str,
    pub(crate) group: &'static str,
    pub(crate) id: &'static str,
    pub(crate) launch: &'static str,
    pub(crate) launch_profile: &'static str,
    pub(crate) launch_program: &'static str,
    pub(crate) launch_arguments: &'static str,
    pub(crate) name: &'static str,
    pub(crate) number: &'static str,
    pub(crate) panels_word: &'static str,
    pub(crate) path: &'static str,
    pub(crate) pinned: &'static str,
    pub(crate) primary_directory: &'static str,
    pub(crate) project: &'static str,
    pub(crate) project_id: &'static str,
    pub(crate) projects_word: &'static str,
    pub(crate) root: &'static str,
    pub(crate) status_running: &'static str,
    pub(crate) status_session: &'static str,
    pub(crate) status_session_name: &'static str,
    pub(crate) status_client_version: &'static str,
    /// The `status` line naming the terminal-runtime state, and its three values.
    pub(crate) status_terminals: &'static str,
    pub(crate) status_terminals_serving: &'static str,
    pub(crate) status_terminals_reconnecting: &'static str,
    pub(crate) status_terminals_given_up: &'static str,
    /// The label of each machine whose remote node serves none of the Session's terminals.
    pub(crate) status_machine: &'static str,
    /// A person disconnected that machine.
    pub(crate) status_machine_disconnected: &'static str,
    /// Orchbee is being installed on that machine.
    pub(crate) status_machine_updating: &'static str,
    /// That machine's Orchbee is older, and nothing installs it there by itself.
    pub(crate) status_machine_needs_update: &'static str,
    /// That machine's Orchbee is newer than this computer's.
    pub(crate) status_machine_local_needs_update: &'static str,
    /// An older Session keeps the machine connections until it updates.
    pub(crate) status_machine_held: &'static str,
    /// An Orchbee running as administrator keeps the machine connections until it closes.
    pub(crate) status_machine_hub_elevated: &'static str,
    pub(crate) tab: &'static str,
    pub(crate) tab_id: &'static str,
    pub(crate) tabs: &'static str,
    pub(crate) tabs_word: &'static str,
    pub(crate) terminal: &'static str,
    pub(crate) workspace: &'static str,
    pub(crate) workspaces: &'static str,
    pub(crate) workspaces_word: &'static str,
    pub(crate) project_headers: [&'static str; 4],
    pub(crate) directory_headers: [&'static str; 2],
    pub(crate) launch_profile_headers: [&'static str; 3],
    pub(crate) worktree_headers: [&'static str; 4],
    pub(crate) workspace_ref_headers: [&'static str; 2],
    pub(crate) workspace_headers: [&'static str; 3],
    pub(crate) tab_ref_headers: [&'static str; 2],
    pub(crate) tab_headers: [&'static str; 4],
    pub(crate) panel_headers: [&'static str; 5],
    /// The terminal cell of a Panel a restore holds for an unavailable directory.
    pub(crate) directory_unavailable: &'static str,
    /// The `panel get` line of a child terminal a restore held.
    pub(crate) child_terminal: &'static str,
    /// The `panel get` line of a file a Panel holds.
    pub(crate) file: &'static str,
    /// The `panel get` line of a web page a Panel holds, and what it says of a blank page.
    pub(crate) page: &'static str,
    pub(crate) blank_page: &'static str,
    pub(crate) terminal_list_headers: [&'static str; 9],
    // Agent read field labels and column headers.
    pub(crate) agent_session: &'static str,
    pub(crate) agent_provider: &'static str,
    pub(crate) agent_lifecycle: &'static str,
    pub(crate) agent_status: &'static str,
    pub(crate) agent_last_outcome: &'static str,
    pub(crate) agent_pending_requests: &'static str,
    pub(crate) agent_none: &'static str,
    pub(crate) agent_headers: [&'static str; 3],
}

impl CliLabels {
    /// How a machine stands whose remote node serves none of the Session's terminals.
    pub(crate) const fn machine_state(&self, state: TerminalRuntimeMachineState) -> &'static str {
        match state {
            TerminalRuntimeMachineState::Reconnecting => self.status_terminals_reconnecting,
            TerminalRuntimeMachineState::Disconnected => self.status_machine_disconnected,
            TerminalRuntimeMachineState::GivenUp => self.status_terminals_given_up,
            TerminalRuntimeMachineState::Updating => self.status_machine_updating,
            TerminalRuntimeMachineState::NeedsUpdate => self.status_machine_needs_update,
            TerminalRuntimeMachineState::LocalNeedsUpdate => self.status_machine_local_needs_update,
            TerminalRuntimeMachineState::HeldBySession => self.status_machine_held,
            TerminalRuntimeMachineState::HubElevated => self.status_machine_hub_elevated,
        }
    }
}

const EN_US_LABELS: CliLabels = CliLabels {
    bound_terminals_word: "bound terminals",
    bound_to: "Bound to",
    catalog_revision: "Catalog revision",
    counts: "Counts",
    directories: "Directories",
    directory_id: "Directory ID",
    group: "Group",
    id: "ID",
    launch: "Launch",
    launch_profile: "Launch profile",
    launch_program: "Launch program",
    launch_arguments: "Launch arguments",
    name: "Name",
    panels_word: "panels",
    path: "Path",
    pinned: "Pinned",
    primary_directory: "Primary dir",
    project: "Project",
    project_id: "Project ID",
    projects_word: "projects",
    root: "Root",
    status_running: "running",
    status_session: "Session",
    status_session_name: "Session name",
    status_client_version: "Client version",
    status_terminals: "Terminals",
    status_terminals_serving: "Ready",
    status_terminals_reconnecting: "Reconnecting…",
    status_terminals_given_up: "Can't reconnect",
    status_machine: "Machine",
    status_machine_disconnected: "Disconnected",
    status_machine_updating: "Updating machine…",
    status_machine_needs_update: "Machine needs update",
    status_machine_local_needs_update: "This computer needs update",
    status_machine_held: "Waiting for another Session",
    status_machine_hub_elevated: "Blocked by admin Orchbee",
    tab: "Tab",
    tab_id: "Tab ID",
    tabs: "Tabs",
    tabs_word: "tabs",
    terminal: "Terminal",
    workspace: "Workspace",
    workspaces: "Workspaces",
    workspaces_word: "workspaces",
    project_headers: ["ID", "LABEL", "DIRECTORIES", "WORKSPACES"],
    directory_headers: ["ID", "PATH"],
    launch_profile_headers: ["PROFILE ID", "NAME", "LAUNCH"],
    worktree_headers: ["PATH", "HEAD", "BRANCH", "STATE"],
    workspace_ref_headers: ["ID", "LABEL"],
    number: "Number",
    workspace_headers: ["HANDLE", "NAME", "PROJECT"],
    tab_ref_headers: ["ID", "LABEL"],
    tab_headers: ["HANDLE", "NAME", "PANELS", "WORKSPACE"],
    panel_headers: ["ID", "NAME", "WORKSPACE", "TAB", "TERMINAL"],
    directory_unavailable: "Directory unavailable",
    child_terminal: "Child terminal",
    file: "File",
    page: "Page",
    blank_page: "blank page",
    terminal_list_headers: [
        "HANDLE",
        "TITLE",
        "AGENT",
        "STATE",
        "WORKSPACE",
        "TAB",
        "POSITION",
        "PANEL",
        "CWD",
    ],
    agent_session: "Session",
    agent_provider: "Provider",
    agent_lifecycle: "Lifecycle",
    agent_status: "Status",
    agent_last_outcome: "Last outcome",
    agent_pending_requests: "Pending requests",
    agent_none: "none",
    agent_headers: ["SESSION", "AGENT", "STATE"],
};

const ZH_CN_LABELS: CliLabels = CliLabels {
    bound_terminals_word: "已绑定终端",
    bound_to: "绑定到",
    catalog_revision: "配置目录修订",
    counts: "计数",
    directories: "目录",
    directory_id: "目录 ID",
    group: "分组",
    id: "ID",
    launch: "启动",
    launch_profile: "启动配置",
    launch_program: "启动程序",
    launch_arguments: "启动参数",
    name: "名称",
    panels_word: "面板",
    path: "路径",
    pinned: "置顶",
    primary_directory: "主目录",
    project: "Project",
    project_id: "Project ID",
    projects_word: "项目",
    root: "根节点",
    status_running: "运行中",
    status_session: "会话",
    status_session_name: "会话名称",
    status_client_version: "客户端版本",
    status_terminals: "终端",
    status_terminals_serving: "就绪",
    status_terminals_reconnecting: "正在重新连接…",
    status_terminals_given_up: "无法重新连接",
    status_machine: "机器",
    status_machine_disconnected: "已断开",
    status_machine_updating: "正在更新机器…",
    status_machine_needs_update: "机器需要更新",
    status_machine_local_needs_update: "本机需要更新",
    status_machine_held: "正在等待另一个会话",
    status_machine_hub_elevated: "被管理员身份的 Orchbee 阻止",
    tab: "Tab",
    tab_id: "Tab ID",
    tabs: "Tab",
    tabs_word: "标签页",
    terminal: "终端",
    workspace: "工作区",
    workspaces: "工作区",
    workspaces_word: "工作区",
    project_headers: ["ID", "名称", "目录数", "工作区数"],
    directory_headers: ["ID", "路径"],
    launch_profile_headers: ["ID", "名称", "启动"],
    worktree_headers: ["路径", "HEAD", "分支", "状态"],
    workspace_ref_headers: ["ID", "名称"],
    number: "编号",
    workspace_headers: ["句柄", "名称", "项目"],
    tab_ref_headers: ["ID", "名称"],
    tab_headers: ["句柄", "名称", "面板", "工作区"],
    panel_headers: ["ID", "名称", "工作区", "标签页", "终端"],
    directory_unavailable: "目录不可用",
    child_terminal: "子终端",
    file: "文件",
    page: "网页",
    blank_page: "空白页",
    terminal_list_headers: [
        "句柄",
        "标题",
        "Agent",
        "状态",
        "工作区",
        "标签页",
        "位置",
        "面板",
        "目录",
    ],
    agent_session: "会话",
    agent_provider: "提供方",
    agent_lifecycle: "生命周期",
    agent_status: "状态",
    agent_last_outcome: "最近结果",
    agent_pending_requests: "待处理请求",
    agent_none: "无",
    agent_headers: ["会话", "Agent", "状态"],
};

impl super::CliText {
    pub(crate) const fn cli_report_presentation_label(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "Presentation",
            Locale::ZhCn => "终端成员",
        }
    }

    pub(crate) const fn cli_labels(self) -> &'static CliLabels {
        match self.locale {
            Locale::EnUs => &EN_US_LABELS,
            Locale::ZhCn => &ZH_CN_LABELS,
        }
    }

    pub(crate) const fn cli_current_presentation_label(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "Current presentation",
            Locale::ZhCn => "当前终端成员",
        }
    }

    /// The terminal cell of a member a restore kept unbound because its terminal had ended before
    /// the restart, in the words of the clients' placeholder.
    pub(crate) fn cli_ended_before_restart(
        self,
        end: orchbee_workbench_protocol::PresentationTerminalEnd,
    ) -> String {
        use orchbee_terminal_protocol::format_exit_code;
        use orchbee_workbench_protocol::PresentationTerminalEnd as End;
        match (self.locale, end) {
            (Locale::EnUs, End::Exited { code }) => {
                let code = format_exit_code(code);
                format!("Exited before the restart · code {code}")
            }
            (Locale::ZhCn, End::Exited { code }) => {
                let code = format_exit_code(code);
                format!("在重启前已退出 · 退出码 {code}")
            }
            (Locale::EnUs, End::Signaled { signal }) => {
                format!("Ended before the restart · signal {signal}")
            }
            (Locale::ZhCn, End::Signaled { signal }) => format!("在重启前已结束 · 信号 {signal}"),
            (Locale::EnUs, End::Unknown) => {
                "Ended before the restart · exit code unavailable".into()
            }
            (Locale::ZhCn, End::Unknown) => "在重启前已结束 · 退出码未知".into(),
            (Locale::EnUs, End::Failed) => {
                "Stopped before the restart after a runtime failure".into()
            }
            (Locale::ZhCn, End::Failed) => "在重启前因运行故障停止".into(),
        }
    }

    /// A held child terminal's `panel get` value: its name, then its terminal cell.
    pub(crate) fn cli_child_terminal(self, label: &str, cell: &str) -> String {
        match self.locale {
            Locale::EnUs => format!("{label}: {cell}"),
            Locale::ZhCn => format!("{label}：{cell}"),
        }
    }

    pub(crate) const fn cli_current_panel_label(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "Current panel",
            Locale::ZhCn => "当前面板",
        }
    }

    /// The file a Client shows in the Panel it selected, which then has no current terminal.
    pub(crate) const fn cli_current_file_label(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "Current file",
            Locale::ZhCn => "当前文件",
        }
    }

    /// The web page a Client shows in the Panel it selected, which then has no current terminal.
    pub(crate) const fn cli_current_page_label(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "Current page",
            Locale::ZhCn => "当前网页",
        }
    }

    /// The name of the page of ports and processes.
    pub(crate) const fn cli_processes_page_name(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "Ports & Processes",
            Locale::ZhCn => "端口与进程",
        }
    }

    /// The name of the usage page.
    pub(crate) const fn cli_usage_page_name(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "Usage",
            Locale::ZhCn => "用量",
        }
    }
}
