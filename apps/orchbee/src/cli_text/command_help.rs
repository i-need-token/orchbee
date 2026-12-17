//! Selects localized command details and owns top-level help copy; invocation owns grammar.

use super::Locale;

const HELP_TUI_EN: crate::cli_text::HelpDetails = crate::cli_text::HelpDetails::new(
    "orchbee tui [--mouse on|off]",
    "Open the terminal interface on Windows, Linux or macOS. Running orchbee without a command does the same. Mouse capture defaults to on; --mouse is accepted on this explicit tui route.",
);

const HELP_TUI_ZH: crate::cli_text::HelpDetails = crate::cli_text::HelpDetails::new(
    "orchbee tui [--mouse on|off]",
    "在 Windows、Linux 或 macOS 上打开终端界面。不带命令运行 orchbee 也会打开该界面。鼠标捕获默认开启；显式 tui 路由支持 --mouse 选项。",
);

const HELP_STATUS_EN: crate::cli_text::HelpDetails = crate::cli_text::HelpDetails::new(
    "orchbee status [--format text|json]",
    "Read the running session's reachability, resource counts and processes: the Server, its Worker and each Terminal Host with version, PID, state and terminal count, and whether Restart Session keeps terminals. This command does not create or start a session. Use orchbee doctor to check this installation without a running session.",
);

const HELP_STATUS_ZH: crate::cli_text::HelpDetails = crate::cli_text::HelpDetails::new(
    "orchbee status [--format text|json]",
    "读取正在运行的会话的可达性、资源数量和进程：Server、其 Worker 及每个 Terminal Host 的版本、PID、状态和终端数，以及重启会话是否保留终端。本命令不创建或启动会话。使用 orchbee doctor 在没有运行会话时检查本机安装。",
);

const HELP_DOCTOR_EN: crate::cli_text::HelpDetails = crate::cli_text::HelpDetails::new(
    "orchbee doctor [--format text|json]",
    "Check whether Orchbee works here with five fixed checks, one line each: Installation (this executable and its installation files), Settings (config.toml), Saved data (records this version cannot use), Runtime folder (the Session's folder, locks and endpoints) and Session (whether one runs and answers this version). Each line starts with ok, warn, fail or - (does not apply); a warn or fail line gives the reason and may add the command to run. Never connects as a Client, starts nothing and writes nothing; each check keeps its own five-second budget. A Session that is not running is not a failure. Exits 1 when a check failed, still writing the whole report; otherwise 0.\nJSON schema: orchbee.doctor (v1).",
);

const HELP_DOCTOR_ZH: crate::cli_text::HelpDetails = crate::cli_text::HelpDetails::new(
    "orchbee doctor [--format text|json]",
    "用五项固定检查确认 Orchbee 能否在本机正常工作，每项一行：安装（当前程序及其安装文件）、设置（config.toml）、已保存数据（本版本无法使用的记录）、运行时目录（会话的文件夹、锁和端点）和会话（是否运行、能否应答本版本）。每行以通过、警告、失败或 -（不适用）开头；警告或失败行给出原因，并可附上要运行的命令。不以客户端身份连接，不启动、不写入任何内容；每项检查各有五秒时限。会话未运行不算失败。有检查失败时退出 1，仍输出完整报告；否则退出 0。\nJSON schema：orchbee.doctor（v1）。",
);

const HELP_API_SNAPSHOT_EN: crate::cli_text::HelpDetails = crate::cli_text::HelpDetails::new(
    "orchbee api snapshot [--format text|json]",
    "Emit the complete validated workbench.snapshot document inside the\norchbee.api.snapshot envelope. Successful output is JSON even under\n'--format text'; a failure envelope still requires '--format json'.",
);

const HELP_API_SNAPSHOT_ZH: crate::cli_text::HelpDetails = crate::cli_text::HelpDetails::new(
    "orchbee api snapshot [--format text|json]",
    "在 orchbee.api.snapshot 封套内输出完整已验证 workbench.snapshot 文档。成功输出即使 '--format text' 也为 JSON；失败封套仍需显式 '--format json'。",
);

const HELP_API_SCHEMA_EN: crate::cli_text::HelpDetails = crate::cli_text::HelpDetails::new(
    "orchbee api schema [<schema-id>] [--output <path>] [--format text|json]",
    "Without <schema-id>, list every embedded schema ID with its versions and title.\nWith <schema-id>, emit that JSON Schema; --format json or --output emits the\ncomplete dictionary. Schema documents are always JSON; unknown IDs are\nnot-found, and failure envelopes require '--format json'.\n--output writes identical JSON to a literal file path,\nreplacing an existing regular file only after complete preparation. Parent\ndirectories must exist. The command stays offline and also emits the JSON on stdout.",
);

const HELP_API_SCHEMA_ZH: crate::cli_text::HelpDetails = crate::cli_text::HelpDetails::new(
    "orchbee api schema [<schema-id>] [--output <path>] [--format text|json]",
    "不带 <schema-id> 时列出每个内嵌 schema 的 ID、版本和标题；带 <schema-id> 时输出该 JSON Schema；--format json 或 --output 输出完整字典。schema 文档始终为 JSON；未知 ID 为 not-found，失败封套需显式 '--format json'。\n--output 将相同 JSON 写入字面文件路径，完整准备后才替换已有普通文件。父目录必须存在；全程离线，stdout 同时输出该 JSON。",
);

impl super::CliText {
    // ---- help topics ---------------------------------------------------------
    pub(crate) fn cli_command_help(
        self,
        path: crate::invocation::CommandPath,
    ) -> crate::cli_text::HelpDetails {
        use crate::invocation::CommandPath;
        match (self.locale, path) {
            (_, CommandPath::OperationStatus) => self.operation_help(
                "orchbee operation status <request-id> [--format text|json]",
                false,
            ),
            (_, CommandPath::OperationResume) => self.operation_help(
                "orchbee operation resume <request-id> --generation <n> --confirm [--detach] [--timeout <ms>] [--format text|json]",
                true,
            ),

            (_, CommandPath::EventsSubscribe | CommandPath::EventsWait) => self.events_help(path),
            (
                _,
                CommandPath::PanelGraphicsSet
                | CommandPath::PanelGraphicsClear
                | CommandPath::PanelGraphicsInfo
                | CommandPath::PanelGraphicsStream,
            ) => self.pane_graphics_help(path),
            (_, CommandPath::CommandList | CommandPath::CommandInvoke) => {
                self.configured_command_help(path)
            }
            (_, CommandPath::TerminalTitleSet | CommandPath::TerminalTitleClear) => {
                self.window_title_help(path)
            }
            (
                _,
                CommandPath::PluginLink
                | CommandPath::PluginUnlink
                | CommandPath::PluginEnable
                | CommandPath::PluginDisable
                | CommandPath::PluginList
                | CommandPath::PluginConfigDir
                | CommandPath::PluginActionList
                | CommandPath::PluginActionInvoke
                | CommandPath::PluginPaneFocus
                | CommandPath::PluginPaneClose
                | CommandPath::PopupClose
                | CommandPath::PluginPaneOpen
                | CommandPath::PluginLogList
                | CommandPath::PluginInstall
                | CommandPath::PluginUninstall
                | CommandPath::PluginUpdate,
            ) => self.plugin_help(path),
            (_, CommandPath::NotificationShow) => self.notification_help(),
            (_, CommandPath::ConfigReload) => {
                self.runtime_configuration_help(path)
            }
            (Locale::EnUs, CommandPath::ClientList) => super::client_control::HELP_CLIENT_LIST_EN,
            (Locale::ZhCn, CommandPath::ClientList) => super::client_control::HELP_CLIENT_LIST_ZH,
            (Locale::EnUs, CommandPath::ClientGet) => super::client_control::HELP_CLIENT_GET_EN,
            (Locale::ZhCn, CommandPath::ClientGet) => super::client_control::HELP_CLIENT_GET_ZH,
            (Locale::EnUs, CommandPath::WorkspaceFocus) => super::client_control::HELP_WORKSPACE_FOCUS_EN,
            (Locale::ZhCn, CommandPath::WorkspaceFocus) => super::client_control::HELP_WORKSPACE_FOCUS_ZH,
            (Locale::EnUs, CommandPath::TabFocus) => super::client_control::HELP_TAB_FOCUS_EN,
            (Locale::ZhCn, CommandPath::TabFocus) => super::client_control::HELP_TAB_FOCUS_ZH,
            (Locale::EnUs, CommandPath::PanelResize) => super::client_control::HELP_PANEL_RESIZE_EN,
            (Locale::ZhCn, CommandPath::PanelResize) => super::client_control::HELP_PANEL_RESIZE_ZH,
            (Locale::EnUs, CommandPath::LayoutSetSplitRatio) => super::client_control::HELP_LAYOUT_RATIO_EN,
            (Locale::EnUs, CommandPath::LayoutExport) => super::layouts::EXPORT_EN,
            (Locale::EnUs, CommandPath::LayoutApply) => super::layouts::APPLY_EN,
            (Locale::ZhCn, CommandPath::LayoutApply) => super::layouts::APPLY_ZH,
            (Locale::ZhCn, CommandPath::LayoutExport) => super::layouts::EXPORT_ZH,
            (Locale::ZhCn, CommandPath::LayoutSetSplitRatio) => super::client_control::HELP_LAYOUT_RATIO_ZH,
            (Locale::EnUs, CommandPath::PanelFocus) => super::client_control::HELP_PANEL_FOCUS_EN,
            (Locale::ZhCn, CommandPath::PanelFocus) => super::client_control::HELP_PANEL_FOCUS_ZH,
            (Locale::EnUs, CommandPath::PanelLayout) => super::client_layout::HELP_LAYOUT_EN,
            (Locale::ZhCn, CommandPath::PanelLayout) => super::client_layout::HELP_LAYOUT_ZH,
            (Locale::EnUs, CommandPath::PanelNeighbor) => super::client_layout::HELP_NEIGHBOR_EN,
            (Locale::ZhCn, CommandPath::PanelNeighbor) => super::client_layout::HELP_NEIGHBOR_ZH,
            (Locale::EnUs, CommandPath::PanelEdges) => super::client_layout::HELP_EDGES_EN,
            (Locale::ZhCn, CommandPath::PanelEdges) => super::client_layout::HELP_EDGES_ZH,
            (Locale::EnUs, CommandPath::PanelMaximize) => super::client_control::HELP_PANEL_MAXIMIZE_EN,
            (Locale::ZhCn, CommandPath::PanelMaximize) => super::client_control::HELP_PANEL_MAXIMIZE_ZH,

            (Locale::EnUs, CommandPath::Tui) => HELP_TUI_EN,
            (Locale::ZhCn, CommandPath::Tui) => HELP_TUI_ZH,
            (_, CommandPath::StatusClient) => super::runtime_status::help(self.locale, false),
            (_, CommandPath::StatusServer) => super::runtime_status::help(self.locale, true),
            (Locale::EnUs, CommandPath::Status) => HELP_STATUS_EN,
            (Locale::ZhCn, CommandPath::Status) => HELP_STATUS_ZH,
            (Locale::EnUs, CommandPath::Doctor) => HELP_DOCTOR_EN,
            (Locale::ZhCn, CommandPath::Doctor) => HELP_DOCTOR_ZH,
            (Locale::EnUs, CommandPath::ProjectList) => super::project::HELP_PROJECT_LIST_EN,
            (Locale::ZhCn, CommandPath::ProjectList) => super::project::HELP_PROJECT_LIST_ZH,
            (Locale::EnUs, CommandPath::ProjectGet) => super::project::HELP_PROJECT_GET_EN,
            (Locale::ZhCn, CommandPath::ProjectGet) => super::project::HELP_PROJECT_GET_ZH,
            (_, CommandPath::ProjectDissolve) => super::organization::Help::ProjectDissolve.text(self.locale),
            (_, CommandPath::ProjectCloseAll) => super::organization::Help::ProjectCloseAll.text(self.locale),
            (_, CommandPath::WorkspaceSetProject) => {
                super::organization::Help::WorkspaceSetProject.text(self.locale)
            }
            (Locale::EnUs, CommandPath::ProjectCreate) => super::project::HELP_PROJECT_CREATE_EN,
            (Locale::ZhCn, CommandPath::ProjectCreate) => super::project::HELP_PROJECT_CREATE_ZH,
            (Locale::EnUs, CommandPath::ProjectRename) => super::project::HELP_PROJECT_RENAME_EN,
            (Locale::ZhCn, CommandPath::ProjectRename) => super::project::HELP_PROJECT_RENAME_ZH,
            (Locale::EnUs, CommandPath::WorkspaceList) => super::workspace::HELP_WORKSPACE_LIST_EN,
            (Locale::ZhCn, CommandPath::WorkspaceList) => super::workspace::HELP_WORKSPACE_LIST_ZH,
            (Locale::EnUs, CommandPath::WorkspaceGet) => super::workspace::HELP_WORKSPACE_GET_EN,
            (Locale::ZhCn, CommandPath::WorkspaceGet) => super::workspace::HELP_WORKSPACE_GET_ZH,
            (Locale::EnUs, CommandPath::WorkspaceLayout) => {
                super::workspace::HELP_WORKSPACE_LAYOUT_EN
            }
            (Locale::ZhCn, CommandPath::WorkspaceLayout) => {
                super::workspace::HELP_WORKSPACE_LAYOUT_ZH
            }
            (Locale::EnUs, CommandPath::WorkspaceCreate) => super::workspace::HELP_WORKSPACE_CREATE_EN,
            (Locale::ZhCn, CommandPath::WorkspaceCreate) => super::workspace::HELP_WORKSPACE_CREATE_ZH,
            (Locale::EnUs, CommandPath::WorkspaceMove) => super::workspace::HELP_WORKSPACE_MOVE_EN,
            (Locale::ZhCn, CommandPath::WorkspaceMove) => super::workspace::HELP_WORKSPACE_MOVE_ZH,
            (Locale::EnUs, CommandPath::PanelReportAgent) => super::panel_agent::PANELREPORTAGENT_EN,
            (Locale::ZhCn, CommandPath::PanelReportAgent) => super::panel_agent::PANELREPORTAGENT_ZH,
            (Locale::EnUs, CommandPath::PanelClearAgentAuthority) => {
                super::panel_agent::PANELCLEARAGENTAUTHORITY_EN
            }
            (Locale::ZhCn, CommandPath::PanelClearAgentAuthority) => {
                super::panel_agent::PANELCLEARAGENTAUTHORITY_ZH
            }
            (Locale::EnUs, CommandPath::PanelReleaseAgent) => super::panel_agent::PANELRELEASEAGENT_EN,
            (Locale::ZhCn, CommandPath::PanelReleaseAgent) => super::panel_agent::PANELRELEASEAGENT_ZH,
            (Locale::EnUs, CommandPath::PanelReportMetadata) => super::panel_metadata::HELP_EN,
            (Locale::ZhCn, CommandPath::PanelReportMetadata) => super::panel_metadata::HELP_ZH,
            (Locale::EnUs, CommandPath::WorkspaceReportMetadata) => super::workspace_metadata::HELP_EN,
            (Locale::ZhCn, CommandPath::WorkspaceReportMetadata) => super::workspace_metadata::HELP_ZH,
            (Locale::EnUs, CommandPath::WorkspaceRename) => super::workspace::HELP_WORKSPACE_RENAME_EN,
            (Locale::ZhCn, CommandPath::WorkspaceRename) => super::workspace::HELP_WORKSPACE_RENAME_ZH,
            (Locale::EnUs, CommandPath::WorkspaceSetDirectory) => {
                super::workspace::HELP_WORKSPACE_SET_DIRECTORY_EN
            }
            (Locale::ZhCn, CommandPath::WorkspaceSetDirectory) => {
                super::workspace::HELP_WORKSPACE_SET_DIRECTORY_ZH
            }
            (Locale::EnUs, CommandPath::WorkspaceClose) => super::workspace::HELP_WORKSPACE_CLOSE_EN,
            (Locale::ZhCn, CommandPath::WorkspaceClose) => super::workspace::HELP_WORKSPACE_CLOSE_ZH,
            (Locale::EnUs, CommandPath::TabList) => super::tab::HELP_TAB_LIST_EN,
            (Locale::ZhCn, CommandPath::TabList) => super::tab::HELP_TAB_LIST_ZH,
            (Locale::EnUs, CommandPath::TabGet) => super::tab::HELP_TAB_GET_EN,
            (Locale::ZhCn, CommandPath::TabGet) => super::tab::HELP_TAB_GET_ZH,
            (Locale::EnUs, CommandPath::TabCreate) => super::tab::HELP_TAB_CREATE_EN,
            (Locale::ZhCn, CommandPath::TabCreate) => super::tab::HELP_TAB_CREATE_ZH,
            (Locale::EnUs, CommandPath::PanelSwap) => super::panel::HELP_PANEL_SWAP_EN,
            (Locale::ZhCn, CommandPath::PanelSwap) => super::panel::HELP_PANEL_SWAP_ZH,
            (Locale::EnUs, CommandPath::PanelCreateTerminal) => super::panel_terminal_creation::HELP_EN,
            (Locale::ZhCn, CommandPath::PanelCreateTerminal) => super::panel_terminal_creation::HELP_ZH,
            (Locale::EnUs, CommandPath::PanelRename) => super::panel::HELP_PANEL_RENAME_EN,
            (Locale::ZhCn, CommandPath::PanelRename) => super::panel::HELP_PANEL_RENAME_ZH,
            (Locale::EnUs, CommandPath::TabRename) => super::tab::HELP_TAB_RENAME_EN,
            (Locale::ZhCn, CommandPath::TabRename) => super::tab::HELP_TAB_RENAME_ZH,
            (Locale::EnUs, CommandPath::TabMove) => super::tab::HELP_TAB_MOVE_EN,
            (Locale::ZhCn, CommandPath::TabMove) => super::tab::HELP_TAB_MOVE_ZH,
            (Locale::EnUs, CommandPath::TabClose) => super::tab::HELP_TAB_CLOSE_EN,
            (Locale::ZhCn, CommandPath::TabClose) => super::tab::HELP_TAB_CLOSE_ZH,
            (Locale::EnUs, CommandPath::PanelList) => super::panel::HELP_PANEL_LIST_EN,
            (Locale::ZhCn, CommandPath::PanelList) => super::panel::HELP_PANEL_LIST_ZH,
            (Locale::EnUs, CommandPath::PanelCurrent) => super::panel::HELP_PANEL_CURRENT_EN,
            (Locale::ZhCn, CommandPath::PanelCurrent) => super::panel::HELP_PANEL_CURRENT_ZH,
            (Locale::EnUs, CommandPath::PanelGet) => super::panel::HELP_PANEL_GET_EN,
            (Locale::ZhCn, CommandPath::PanelGet) => super::panel::HELP_PANEL_GET_ZH,
            (Locale::EnUs, CommandPath::PanelProcessInfo) => super::panel::HELP_PANEL_PROCESS_INFO_EN,
            (Locale::ZhCn, CommandPath::PanelProcessInfo) => super::panel::HELP_PANEL_PROCESS_INFO_ZH,
            (Locale::EnUs, CommandPath::PanelSplit) => super::panel::HELP_PANEL_SPLIT_EN,
            (Locale::ZhCn, CommandPath::PanelSplit) => super::panel::HELP_PANEL_SPLIT_ZH,
            (Locale::EnUs, CommandPath::PanelClose) => super::panel::HELP_PANEL_CLOSE_EN,
            (Locale::ZhCn, CommandPath::PanelClose) => super::panel::HELP_PANEL_CLOSE_ZH,
            (Locale::EnUs, CommandPath::ContentMove) => super::content::HELP_CONTENT_MOVE_EN,
            (Locale::ZhCn, CommandPath::ContentMove) => super::content::HELP_CONTENT_MOVE_ZH,
            (Locale::EnUs, CommandPath::ContentFocus) => super::content::HELP_CONTENT_FOCUS_EN,
            (Locale::ZhCn, CommandPath::ContentFocus) => super::content::HELP_CONTENT_FOCUS_ZH,
            (Locale::EnUs, CommandPath::ContentClose) => super::content::HELP_CONTENT_CLOSE_EN,
            (Locale::ZhCn, CommandPath::ContentClose) => super::content::HELP_CONTENT_CLOSE_ZH,
            (Locale::EnUs, CommandPath::PanelMove) => super::panel::HELP_PANEL_MOVE_EN,
            (Locale::ZhCn, CommandPath::PanelMove) => super::panel::HELP_PANEL_MOVE_ZH,
            (Locale::EnUs, CommandPath::TerminalList) => super::terminal::HELP_TERMINAL_LIST_EN,
            (Locale::ZhCn, CommandPath::TerminalList) => super::terminal::HELP_TERMINAL_LIST_ZH,
            (Locale::EnUs, CommandPath::TerminalGet) => super::terminal::HELP_TERMINAL_GET_EN,
            (Locale::ZhCn, CommandPath::TerminalGet) => super::terminal::HELP_TERMINAL_GET_ZH,
            (Locale::EnUs, CommandPath::TerminalAttach) => super::terminal::HELP_TERMINAL_ATTACH_EN,
            (Locale::ZhCn, CommandPath::TerminalAttach) => super::terminal::HELP_TERMINAL_ATTACH_ZH,
            (Locale::EnUs, CommandPath::AgentAttach) => super::agent::HELP_AGENT_ATTACH_EN,
            (Locale::ZhCn, CommandPath::AgentAttach) => super::agent::HELP_AGENT_ATTACH_ZH,
            (Locale::EnUs, CommandPath::TerminalControl) => super::terminal::HELP_TERMINAL_CONTROL_EN,
            (Locale::ZhCn, CommandPath::TerminalControl) => super::terminal::HELP_TERMINAL_CONTROL_ZH,
            (Locale::EnUs, CommandPath::TerminalObserve) => super::terminal::HELP_TERMINAL_OBSERVE_EN,
            (Locale::ZhCn, CommandPath::TerminalObserve) => super::terminal::HELP_TERMINAL_OBSERVE_ZH,
            (Locale::EnUs, CommandPath::TerminalRead) => super::terminal::HELP_TERMINAL_READ_EN,
            (Locale::ZhCn, CommandPath::TerminalRead) => super::terminal::HELP_TERMINAL_READ_ZH,
            (Locale::EnUs, CommandPath::TerminalClear) => super::terminal_clear::HELP_EN,
            (Locale::ZhCn, CommandPath::TerminalClear) => super::terminal_clear::HELP_ZH,
            (Locale::EnUs, CommandPath::TerminalClose) => super::terminal::HELP_TERMINAL_CLOSE_EN,
            (Locale::ZhCn, CommandPath::TerminalClose) => super::terminal::HELP_TERMINAL_CLOSE_ZH,
            (Locale::EnUs, CommandPath::TerminalFocus) => {
                super::client_control::HELP_TERMINAL_FOCUS_EN
            }
            (Locale::ZhCn, CommandPath::TerminalFocus) => {
                super::client_control::HELP_TERMINAL_FOCUS_ZH
            }

            (Locale::EnUs, CommandPath::TerminalWaitOutput) => super::terminal::HELP_TERMINAL_WAIT_OUTPUT_EN,
            (Locale::ZhCn, CommandPath::TerminalWaitOutput) => super::terminal::HELP_TERMINAL_WAIT_OUTPUT_ZH,
            (Locale::EnUs, CommandPath::TerminalRun) => super::terminal::HELP_TERMINAL_RUN_EN,
            (Locale::ZhCn, CommandPath::TerminalRun) => super::terminal::HELP_TERMINAL_RUN_ZH,
            (Locale::EnUs, CommandPath::TerminalSend) => super::terminal::HELP_TERMINAL_SEND_EN,
            (Locale::ZhCn, CommandPath::TerminalSend) => super::terminal::HELP_TERMINAL_SEND_ZH,
            (Locale::EnUs, CommandPath::WorktreeList) => super::worktree::HELP_WORKTREE_LIST_EN,
            (Locale::ZhCn, CommandPath::WorktreeList) => super::worktree::HELP_WORKTREE_LIST_ZH,
            (
                _,
                path @ (CommandPath::WorktreeCreate
                | CommandPath::WorktreeOpen
                | CommandPath::WorktreeRemove),
            ) => self.cli_worktree_help(path),
            (Locale::EnUs, CommandPath::LaunchProfileList) => super::launch_profile::HELP_LAUNCH_PROFILE_LIST_EN,
            (Locale::ZhCn, CommandPath::LaunchProfileList) => super::launch_profile::HELP_LAUNCH_PROFILE_LIST_ZH,
            (Locale::EnUs, CommandPath::LaunchProfileGet) => super::launch_profile::HELP_LAUNCH_PROFILE_GET_EN,
            (Locale::ZhCn, CommandPath::LaunchProfileGet) => super::launch_profile::HELP_LAUNCH_PROFILE_GET_ZH,
            (Locale::EnUs, CommandPath::LaunchProfileCreate) => super::launch_profile::HELP_LAUNCH_PROFILE_CREATE_EN,
            (Locale::ZhCn, CommandPath::LaunchProfileCreate) => super::launch_profile::HELP_LAUNCH_PROFILE_CREATE_ZH,
            (Locale::EnUs, CommandPath::LaunchProfileDelete) => super::launch_profile::HELP_LAUNCH_PROFILE_DELETE_EN,
            (Locale::ZhCn, CommandPath::LaunchProfileDelete) => super::launch_profile::HELP_LAUNCH_PROFILE_DELETE_ZH,
            (Locale::EnUs, CommandPath::AgentList) => super::agent::HELP_AGENT_LIST_EN,
            (Locale::ZhCn, CommandPath::AgentList) => super::agent::HELP_AGENT_LIST_ZH,
            (Locale::EnUs, CommandPath::AgentStart) => crate::cli_text::HelpDetails::new(
                "orchbee agent start <provider> [--new-tab|--here|--split right|down|--child] [--panel <id|@panel:0x<hex>>|--current] [--cwd <abs|follow|home|current|workspace>] [--focus|--no-focus] [--client <id>] [--wait-ready] [--timeout <ms>] [--format text|json] [--arg <value>]... [-- <args>...]",
                "Start an interactive Agent in a new Tab (the default), in a new Panel split\nright or down (--split), in a new child terminal (--child), or at the prompt of an existing idle\nterminal (--here). The reference Panel is --panel, --current or the caller's own Panel: a new Tab\njoins its Workspace, a split divides it, a child terminal opens in it, and --here types into it;\n--here is refused for the caller's own Panel and rejects --cwd, --focus, --client and --no-focus.\nAgents cannot start on another machine yet, so a place that runs there is refused as\nother-machine: a new Tab by its Workspace's machine, a split by its Tab's, and --here and --child by\nthe Panel's main terminal.\nFor --new-tab, --split and --child, --cwd sets the initial directory or directory policy (follow,\nhome, current, workspace) instead of the Workspace default, and --focus switches an existing ready\nClient to the new Panel, or to the reference Panel with the new child terminal shown; --client\n<id> names that Client and needs --focus. A focus that does not switch is reported as `focus` and\ndoes not fail the start (--no-focus keeps its selection, which is also the default).\nWith no arguments, a new Tab, split or child terminal runs the Agent as its shell's first command\nand the start returns once that terminal exists. Otherwise the command is typed once at the\nconfirmed prompt. The start returns after a 3-second check: a shell back at its prompt reports the\ncommand not found or the Agent exited. A new Tab, Panel or child terminal stays when a later step\nfails.\nTimeout: 3001–300000 ms, default 30000. Use --arg=<value> repeatedly as an alternative to\ntrailing arguments. Cancellation or timeout never kills the Agent.\n<provider> is a canonical provider id, for example antigravity.",
            ),
            (Locale::ZhCn, CommandPath::AgentStart) => crate::cli_text::HelpDetails::new(
                "orchbee agent start <provider> [--new-tab|--here|--split right|down|--child] [--panel <id|@panel:0x<hex>>|--current] [--cwd <abs|follow|home|current|workspace>] [--focus|--no-focus] [--client <id>] [--wait-ready] [--timeout <ms>] [--format text|json] [--arg <value>]... [-- <args>...]",
                "在新标签页（默认）、向右或向下拆分出的新面板（--split）或新子终端（--child）中启动交互式 Agent，或在现有空闲终端的提示符处启动（--here）。参照面板为 --panel、--current 或调用者自己的面板：新标签页加入其工作区，拆分会分割它，子终端在其中打开，--here 在其中输入；--here 不能用于调用者自己的面板，也不能与 --cwd、--focus、--client 或 --no-focus 同时使用。Agent 暂时不能在别的机器上启动，所以运行在别的机器上的位置会以 other-machine 拒绝：新标签页看其工作区的机器，拆分看其标签页的机器，--here 与 --child 看面板主终端的机器。\n对于 --new-tab、--split 与 --child，--cwd 设置初始工作目录或目录策略（follow、home、current、workspace）而非工作区默认值；--focus 让已有就绪客户端切换到新面板，或切换到参照面板并显示新子终端（--no-focus 保持原选中项，这也是默认行为）；--client <id> 指定要切换的客户端，且需与 --focus 同用。聚焦未切换时在 focus 中报告，不会使启动失败。\n不带参数时，新标签页、拆分面板或子终端的 shell 把 Agent 作为第一条命令运行，该终端出现后即返回。否则在已确认的提示符处输入一次启动命令。命令在 3 秒检查后返回：shell 回到提示符则报告找不到命令或 Agent 已退出。之后的步骤失败时，新标签页、面板或子终端会保留。超时范围 3001–300000 毫秒，默认 30000。可重复使用 --arg=<value> 代替尾随参数。取消或超时不会终止 Agent。\n<provider> 为规范的提供方 ID，例如 antigravity。",
            ),
            (Locale::EnUs, CommandPath::AgentPrompt) => super::agent::HELP_AGENT_PROMPT_WINDOWS_EN,
            (Locale::ZhCn, CommandPath::AgentPrompt) => super::agent::HELP_AGENT_PROMPT_WINDOWS_ZH,
            (Locale::EnUs, CommandPath::AgentRead) => super::agent::HELP_AGENT_OUTPUT_EN,
            (Locale::ZhCn, CommandPath::AgentRead) => super::agent::HELP_AGENT_OUTPUT_ZH,
            (Locale::EnUs, CommandPath::AgentSendKeys) => {
                super::agent::HELP_AGENT_SEND_KEYS_WINDOWS_EN
            }
            (Locale::ZhCn, CommandPath::AgentSendKeys) => {
                super::agent::HELP_AGENT_SEND_KEYS_WINDOWS_ZH
            }
            (Locale::EnUs, CommandPath::AgentFocus) => super::client_control::HELP_AGENT_FOCUS_EN,
            (Locale::ZhCn, CommandPath::AgentFocus) => super::client_control::HELP_AGENT_FOCUS_ZH,
            (Locale::EnUs, CommandPath::AgentGet) => super::agent::HELP_AGENT_GET_EN,
            (Locale::ZhCn, CommandPath::AgentGet) => super::agent::HELP_AGENT_GET_ZH,
            (Locale::EnUs, CommandPath::AgentWait) => super::agent::HELP_AGENT_WAIT_EN,
            (Locale::ZhCn, CommandPath::AgentWait) => super::agent::HELP_AGENT_WAIT_ZH,
            (Locale::EnUs, CommandPath::ApiSnapshot) => HELP_API_SNAPSHOT_EN,
            (Locale::ZhCn, CommandPath::ApiSnapshot) => HELP_API_SNAPSHOT_ZH,
            (Locale::EnUs, CommandPath::ApiSchema) => HELP_API_SCHEMA_EN,
            (Locale::ZhCn, CommandPath::ApiSchema) => HELP_API_SCHEMA_ZH,
            (Locale::EnUs, CommandPath::ConfigDefault) => super::configuration::HELP_CONFIG_DEFAULT_EN,
            (Locale::ZhCn, CommandPath::ConfigDefault) => super::configuration::HELP_CONFIG_DEFAULT_ZH,
            (Locale::EnUs, CommandPath::DiagnosticsCreate) => super::diagnostics::HELP_DIAGNOSTICS_CREATE_EN,
            (Locale::ZhCn, CommandPath::DiagnosticsCreate) => super::diagnostics::HELP_DIAGNOSTICS_CREATE_ZH,
            (_, CommandPath::MachineList) => self.cli_machine_help(path),
            (_, CommandPath::MachineAdd) => self.cli_machine_help(path),
            (_, CommandPath::MachineRename) => self.cli_machine_help(path),
            (_, CommandPath::MachineSetColor) => self.cli_machine_help(path),
            (_, CommandPath::MachineSetUpdates) => self.cli_machine_help(path),
            (_, CommandPath::MachineRemove) => self.cli_machine_help(path),
            (_, CommandPath::MachineEnable) => self.cli_machine_help(path),
            (_, CommandPath::MachineDisable) => self.cli_machine_help(path),
            (_, CommandPath::MachineConnect) => self.cli_machine_help(path),
            (_, CommandPath::MachineDisconnect) => self.cli_machine_help(path),
            (_, CommandPath::LentList | CommandPath::LentClose) => self.cli_lent_help(path),
            (
                _,
                CommandPath::BrowserOpen
                | CommandPath::BrowserList
                | CommandPath::BrowserGet
                | CommandPath::BrowserSetMachine
                | CommandPath::BrowserSetProfile
                | CommandPath::BrowserProfileList
                | CommandPath::BrowserRead
                | CommandPath::BrowserScreenshot
                | CommandPath::BrowserSend
                | CommandPath::BrowserNavigate
                | CommandPath::BrowserWait
                | CommandPath::BrowserCdpStart
                | CommandPath::BrowserCdpClose,
            ) => self.cli_browser_help(path),
            (
                _,
                CommandPath::WorkspaceSetMachine
                | CommandPath::TabSetMachine
                | CommandPath::PanelSetMachine
                | CommandPath::TerminalSetMachine,
            ) => self.cli_set_machine_help(path),
            (Locale::EnUs, CommandPath::ChannelShow) => crate::cli_text::HelpDetails::new(
                "orchbee channel show [--format text|json]",
                "Read the Windows update.channel preference (stable or preview). Defaults to stable.\nValidates the complete config; a missing explicit ORCHBEE_CONFIG_FILE fails.\nDoes not write files, connect to a session, download, or change the installation.",
            ),
            (Locale::ZhCn, CommandPath::ChannelShow) => crate::cli_text::HelpDetails::new(
                "orchbee channel show [--format text|json]",
                "读取 Windows update.channel 偏好（stable 或 preview），默认 stable。校验完整配置；显式 ORCHBEE_CONFIG_FILE 不存在时失败。不写文件、不连接会话、不下载，也不改变安装。",
            ),
            (Locale::EnUs, CommandPath::ChannelSet) => crate::cli_text::HelpDetails::new(
                "orchbee channel set <stable|preview> [--format text|json]",
                "Save the channel and immediately run update. Update failure retains the saved channel.\nUses ORCHBEE_UPDATE_FEED; see orchbee update --help.",
            ),
            (Locale::ZhCn, CommandPath::ChannelSet) => crate::cli_text::HelpDetails::new(
                "orchbee channel set <stable|preview> [--format text|json]",
                "保存频道后立即更新；更新失败仍保留已保存的频道。使用 ORCHBEE_UPDATE_FEED；参见 orchbee update --help。",
            ),
            (Locale::EnUs, CommandPath::Update) => crate::cli_text::HelpDetails::new(
                "orchbee update [--format text|json]",
                "Install the newest Orchbee of the configured channel beside the running one and make it the version that starts next.\nRunning terminals and Agents keep running; open Orchbee again to use the new one. Says it is up to date when the channel offers nothing newer.\nReads the signed Orchbee update feed first and downloads one archive only when the channel offers another version. ORCHBEE_UPDATE_FEED names another HTTPS URL or an absolute local feed path; {channel} expands to stable or preview.\nHTTPS_PROXY, ALL_PROXY and NO_PROXY reach the download. On Windows, without HTTPS_PROXY and ALL_PROXY, the manual proxy in the Windows settings is used; automatic proxy scripts are not read.\nORCHBEE_INSTALL_DIR defaults to %LOCALAPPDATA%/Programs/Orchbee on Windows and ~/.local/share/orchbee on macOS and Linux. The archive is checked against the feed's signed size and SHA-256 before it is unpacked, and every file against the signed manifest before versions/<version> is published; then the PATH step runs as for orchbee install. A platform or channel without a release yet answers no-release and installs nothing.\nDeadline: 600 seconds, not counting the archive download, which stops when it stays below 4 KiB/s for a minute and after at most 6 hours. Ctrl+C cancels; receipts retain published paths and cleanup obligations.",
            ),
            (Locale::ZhCn, CommandPath::Update) => crate::cli_text::HelpDetails::new(
                "orchbee update [--format text|json]",
                "把所配置频道的最新 Orchbee 安装在当前版本旁边，并设为下次启动的版本。\n运行中的终端和 Agent 会继续运行；重新打开 Orchbee 即可使用新版本。频道没有更新的版本时提示已是最新。\n先读取已签名的 Orchbee 更新源，只有频道提供其他版本时才下载一个压缩包。ORCHBEE_UPDATE_FEED 可指定其他 HTTPS URL 或本地更新源文件绝对路径；{channel} 替换为 stable 或 preview。\nHTTPS_PROXY、ALL_PROXY 和 NO_PROXY 会用于下载。在 Windows 上，未设置 HTTPS_PROXY 和 ALL_PROXY 时，使用 Windows 设置中的手动代理；不读取自动代理脚本。\nORCHBEE_INSTALL_DIR 在 Windows 上默认为 %LOCALAPPDATA%/Programs/Orchbee，在 macOS 和 Linux 上默认为 ~/.local/share/orchbee。解包前按更新源签名的大小和 SHA-256 校验压缩包，发布到 versions/<版本> 之前逐文件按已签名清单校验；随后按 orchbee install 的方式执行 PATH 步骤。尚无适用于当前平台或频道的发布版本时，返回 no-release，不安装任何内容。\n时限 600 秒，不含压缩包下载；下载连续一分钟低于 4 KiB/s 即停止，最长 6 小时。Ctrl+C 取消；回执保留已发布路径和待清理项。",
            ),
            (Locale::EnUs, CommandPath::Install) if cfg!(windows) => crate::cli_text::HelpDetails::new(
                "orchbee install [<version>] [--no-path] [--allow-downgrade] [--format text|json]",
                "Install the signed release directory this orchbee runs from and make it the active version.\nWith <version>, make that version, which an automatic update downloaded into the installation, the active one, with its window part, without the network; a version the installation does not hold answers not-staged.\nCopies every file to versions/<version> under ORCHBEE_INSTALL_DIR (default %LOCALAPPDATA%/Programs/Orchbee; a test build uses its own folder), verifies it, then moves active.json.\nAn installed version is verified and reused, never overwritten. A version lower than the active one is refused unless --allow-downgrade.\nUnless --no-path, the PATH step copies the version's launcher into bin/ there and adds that folder to the user Path when it is missing, removing entries for other folders inside the installation.\nTotal deadline: 600 seconds. Ctrl+C cancels.",
            ),
            (Locale::ZhCn, CommandPath::Install) if cfg!(windows) => crate::cli_text::HelpDetails::new(
                "orchbee install [<version>] [--no-path] [--allow-downgrade] [--format text|json]",
                "安装当前 orchbee 所在的已签名发布目录，并设为当前版本。\n指定 <版本> 时，不联网把自动更新已下载到安装目录中的该版本及其窗口程序设为当前版本；安装目录中没有该版本时返回 not-staged。\n把每个文件复制到 ORCHBEE_INSTALL_DIR（默认 %LOCALAPPDATA%/Programs/Orchbee；测试构建使用自己的目录）下的 versions/<版本>，校验后更新 active.json。\n已安装的版本校验后复用，绝不覆盖。低于当前版本时拒绝，除非加 --allow-downgrade。\n除非加 --no-path，PATH 步骤会把该版本的启动器复制到其中的 bin/，在用户 Path 缺少该文件夹时添加它，并移除指向安装目录内其他文件夹的条目。\n总时限 600 秒。Ctrl+C 取消。",
            ),
            (Locale::EnUs, CommandPath::Uninstall) if cfg!(windows) => crate::cli_text::HelpDetails::new(
                "orchbee uninstall [--delete-data] [--confirm] [--format text|json]",
                "Remove the installed Orchbee of this environment completely, in this order: list what goes and confirm; stop every Session; disable every Agent integration; remove the user Path entry, the Start menu shortcut and the uninstall registration; remove logs, internal/integrations, internal/cache, internal/runtime and internal/tmp from the data folder; remove the program folder (ORCHBEE_INSTALL_DIR, default %LOCALAPPDATA%/Programs/Orchbee) a few seconds after the command ends.
Settings, Sessions and the rest of the data folder stay unless --delete-data, which removes the whole data folder.
Release builds ask a person in a console to type orchbee; development and test builds require --confirm.
A failure says what was done and what remains; running the command again continues.",
            ),
            (Locale::ZhCn, CommandPath::Uninstall) if cfg!(windows) => crate::cli_text::HelpDetails::new(
                "orchbee uninstall [--delete-data] [--confirm] [--format text|json]",
                "完整移除本环境已安装的 Orchbee，顺序为：列出将移除的内容并确认；停止所有会话；停用所有 Agent 集成；移除用户 Path 条目、开始菜单快捷方式和卸载登记；从数据文件夹移除 logs、internal/integrations、internal/cache、internal/runtime 和 internal/tmp；命令结束几秒后移除程序文件夹（ORCHBEE_INSTALL_DIR，默认 %LOCALAPPDATA%/Programs/Orchbee）。
除非加 --delete-data（删除整个数据文件夹），否则设置、会话和数据文件夹中的其余内容都会保留。
正式版要求在控制台中输入 orchbee；开发和测试构建需要 --confirm。
失败时会说明已完成和尚余的内容；再次运行命令即可继续。",
            ),
            // macOS and Linux install into the release store and link the command in ~/.local/bin.
            (Locale::EnUs, CommandPath::Install) => crate::cli_text::HelpDetails::new(
                "orchbee install [<version>] [--no-path] [--allow-downgrade] [--format text|json]",
                "Install the signed release directory this orchbee runs from and make it the active version.\nWith <version>, make that version, which an automatic update downloaded into the installation, the active one, with its window part, without the network; a version the installation does not hold answers not-staged.\nCopies every file to versions/<version> under ORCHBEE_INSTALL_DIR (default ~/.local/share/orchbee; a development or test build uses its own folder), verifies it, then moves active.json.\nAn installed version is verified and reused, never overwritten. A version lower than the active one is refused unless --allow-downgrade.\nUnless --no-path, the PATH step links ~/.local/bin/orchbee (a development or test build uses its own name) to the version's orchbee; when PATH lacks ~/.local/bin, it adds two lines that put it there to your shell's startup file (~/.zshenv for zsh; for bash ~/.bash_profile, ~/.bash_login or ~/.profile on macOS and ~/.bashrc on Linux), which uninstall removes; otherwise install prints the line that adds it.\nTotal deadline: 600 seconds. Ctrl+C cancels.",
            ),
            (Locale::ZhCn, CommandPath::Install) => crate::cli_text::HelpDetails::new(
                "orchbee install [<version>] [--no-path] [--allow-downgrade] [--format text|json]",
                "安装当前 orchbee 所在的已签名发布目录，并设为当前版本。\n指定 <版本> 时，不联网把自动更新已下载到安装目录中的该版本及其窗口程序设为当前版本；安装目录中没有该版本时返回 not-staged。\n把每个文件复制到 ORCHBEE_INSTALL_DIR（默认 ~/.local/share/orchbee；开发和测试构建使用自己的目录）下的 versions/<版本>，校验后更新 active.json。\n已安装的版本校验后复用，绝不覆盖。低于当前版本时拒绝，除非加 --allow-downgrade。\n除非加 --no-path，PATH 步骤会让 ~/.local/bin/orchbee（开发和测试构建使用自己的名称）链接到该版本的 orchbee；PATH 缺少 ~/.local/bin 时，会在你的 shell 启动文件（zsh 为 ~/.zshenv；bash 在 macOS 上为 ~/.bash_profile、~/.bash_login 或 ~/.profile，在 Linux 上为 ~/.bashrc）中加入两行把它加入 PATH，uninstall 会移除这两行；其他情况下 install 会打印添加它的命令行。\n总时限 600 秒。Ctrl+C 取消。",
            ),
            (Locale::EnUs, CommandPath::Uninstall) => crate::cli_text::HelpDetails::new(
                "orchbee uninstall [--delete-data] [--confirm] [--format text|json]",
                "Remove the installed Orchbee of this environment completely, in this order: list what goes and confirm; stop every Session; disable every Agent integration; remove the command link ~/.local/bin/orchbee while it names a version of this installation, and the two PATH lines install added to your shell's startup file; remove logs, internal/integrations, internal/cache, internal/runtime and internal/tmp from the data folder; remove the program folder (ORCHBEE_INSTALL_DIR, default ~/.local/share/orchbee) last.
Settings, Sessions and the rest of the data folder stay unless --delete-data, which removes the whole data folder.
Release builds ask a person in a console to type orchbee; development and test builds require --confirm.
A failure says what was done and what remains; running the command again continues.",
            ),
            (Locale::ZhCn, CommandPath::Uninstall) => crate::cli_text::HelpDetails::new(
                "orchbee uninstall [--delete-data] [--confirm] [--format text|json]",
                "完整移除本环境已安装的 Orchbee，顺序为：列出将移除的内容并确认；停止所有会话；停用所有 Agent 集成；命令链接 ~/.local/bin/orchbee 指向本安装的版本时移除它，还会移除 install 加入 shell 启动文件的两行 PATH 设置；从数据文件夹移除 logs、internal/integrations、internal/cache、internal/runtime 和 internal/tmp；最后移除程序文件夹（ORCHBEE_INSTALL_DIR，默认 ~/.local/share/orchbee）。
除非加 --delete-data（删除整个数据文件夹），否则设置、会话和数据文件夹中的其余内容都会保留。
正式版要求在控制台中输入 orchbee；开发和测试构建需要 --confirm。
失败时会说明已完成和尚余的内容；再次运行命令即可继续。",
            ),
            (Locale::EnUs, CommandPath::ConfigCheck) => super::configuration::HELP_CONFIG_CHECK_EN,
            (Locale::ZhCn, CommandPath::ConfigCheck) => super::configuration::HELP_CONFIG_CHECK_ZH,
            (
                _,
                path @ (CommandPath::SessionList
                | CommandPath::SessionCreate
                | CommandPath::SessionRename
                | CommandPath::SessionAttach
                | CommandPath::SessionStop
                | CommandPath::SessionDelete),
            ) => self.cli_session_command_help(path),
            (Locale::EnUs, CommandPath::ServerStart) => super::server::HELP_SERVER_START_EN,
            (Locale::ZhCn, CommandPath::ServerStart) => super::server::HELP_SERVER_START_ZH,
            (Locale::EnUs, CommandPath::ServerRestart) => super::server::HELP_SERVER_RESTART_EN,
            (Locale::ZhCn, CommandPath::ServerRestart) => super::server::HELP_SERVER_RESTART_ZH,
            (Locale::EnUs, CommandPath::ServerConnect) => super::server::HELP_SERVER_CONNECT_EN,
            (Locale::ZhCn, CommandPath::ServerConnect) => super::server::HELP_SERVER_CONNECT_ZH,
            (
                _,
                CommandPath::ServerAgentManifests
                | CommandPath::ServerUpdateAgentManifests
                | CommandPath::ServerReloadAgentManifests,
            ) => self.cli_agent_manifests_help(path),
            (Locale::EnUs, CommandPath::ServerStop) => super::server::HELP_SERVER_STOP_EN,
            (Locale::ZhCn, CommandPath::ServerStop) => super::server::HELP_SERVER_STOP_ZH,
        }
    }
}
