//! Positional operand roles. Flags are described separately by the option catalog.
use super::Locale;
use crate::invocation::CommandPath;

#[derive(Clone, Copy)]
enum Argument {
    Project,
    Workspace,
    Tab,
    Panel,
    Content,
    Terminal,
    TerminalOrPanel,
    Agent,
    Agents,
    Command,
    Text,
    Keys,
    Provider,
    Args,
    Client,
    Request,
    Ssh,
    Machine,
    Channel,
    Profile,
    Schema,
    Session,
    Title,
    ConfiguredCommand,
    Pane,
    Action,
    Repository,
    InstalledRepository,
    Path,
    Plugin,
    LentNode,
    Url,
    Page,
    Port,
    Process,
}

impl Argument {
    /// The options people and Agents type for this operand, which is none.
    const fn typed_as(self) -> &'static [&'static str] {
        match self {
            Self::Project => &["--project"],
            Self::Workspace => &["--workspace"],
            Self::Tab => &["--tab"],
            Self::Panel => &["--panel", "--pane"],
            Self::Content => &["--content"],
            Self::Terminal | Self::TerminalOrPanel => &["--terminal"],
            Self::Agent | Self::Agents => &["--agent", "--to", "--name"],
            Self::Command => &["--command", "--cmd", "-c"],
            Self::Text => &["--text", "--message", "--prompt", "--task", "-m"],
            Self::Keys => &["--key", "--keys"],
            Self::Provider => &["--program", "--provider", "--agent"],
            Self::Session => &["--name"],
            Self::Url => &["--url"],
            Self::Page => &["--page", "--content"],
            Self::Port => &["--port", "-p"],
            Self::Process => &["--id", "--pid", "--process"],
            Self::Title => &["--title"],
            Self::Args
            | Self::Client
            | Self::Request
            | Self::Ssh
            | Self::Machine
            | Self::Channel
            | Self::Profile
            | Self::Schema
            | Self::ConfiguredCommand
            | Self::Pane
            | Self::Action
            | Self::Repository
            | Self::InstalledRepository
            | Self::Path
            | Self::Plugin
            | Self::LentNode => &[],
        }
    }

    /// The operands of `path`, in the order they are typed.
    const fn of(path: CommandPath) -> &'static [Self] {
        match path {
            CommandPath::OperationStatus | CommandPath::OperationResume => &[Argument::Request],

            CommandPath::PanelGraphicsSet => &[Argument::Panel],
            CommandPath::PanelGraphicsClear => &[Argument::Panel],
            CommandPath::PanelGraphicsInfo => &[Argument::Panel],
            CommandPath::PanelGraphicsStream => &[Argument::Panel],
            CommandPath::ClientList => &[],
            CommandPath::ClientGet => &[Argument::Client],
            CommandPath::WorkspaceFocus => &[Argument::Workspace],
            CommandPath::TabFocus => &[Argument::Tab],
            CommandPath::PanelFocus => &[Argument::Panel],
            CommandPath::PanelResize => &[Argument::Panel],
            CommandPath::LayoutSetSplitRatio => &[],
            CommandPath::LayoutExport => &[],
            CommandPath::LayoutApply => &[],
            CommandPath::PanelMaximize => &[Argument::Panel],
            CommandPath::PanelLayout => &[Argument::Panel],
            CommandPath::PanelNeighbor => &[Argument::Panel],
            CommandPath::PanelEdges => &[Argument::Panel],
            CommandPath::Tui => &[],
            CommandPath::Status => &[],
            CommandPath::StatusServer => &[],
            CommandPath::StatusClient => &[],
            CommandPath::Doctor => &[],
            CommandPath::AgentList => &[],
            CommandPath::AgentGet => &[Argument::Agent],
            CommandPath::AgentFocus => &[Argument::Agent],
            CommandPath::AgentRead => &[Argument::Agent],
            CommandPath::AgentStart => &[Argument::Provider, Argument::Args],
            CommandPath::AgentSend | CommandPath::AgentPrompt => &[Argument::Agent, Argument::Text],
            CommandPath::AgentSendKeys => &[Argument::Agent, Argument::Keys],
            CommandPath::AgentWait => &[Argument::Agents],
            CommandPath::TerminalAttach => &[Argument::Terminal],
            CommandPath::AgentAttach => &[Argument::Agent],
            CommandPath::TerminalObserve => &[Argument::Terminal],
            CommandPath::TerminalControl => &[Argument::Terminal],
            CommandPath::MachineList => &[],
            CommandPath::MachineAdd => &[Argument::Ssh],
            CommandPath::MachineRename => &[Argument::Machine],
            CommandPath::MachineSetColor => &[Argument::Machine],
            CommandPath::MachineSetUpdates => &[Argument::Machine],
            CommandPath::MachineRemove => &[Argument::Machine],
            CommandPath::MachineEnable => &[Argument::Machine],
            CommandPath::MachineDisable => &[Argument::Machine],
            CommandPath::MachineConnect => &[Argument::Machine],
            CommandPath::MachineDisconnect => &[Argument::Machine],
            CommandPath::LentList => &[],
            CommandPath::LentClose => &[Argument::LentNode],
            CommandPath::BrowserOpen => &[Argument::Url],
            CommandPath::BrowserList | CommandPath::BrowserProfileList => &[],
            CommandPath::PortList
            | CommandPath::PortOpen
            | CommandPath::ProcessList
            | CommandPath::ProcessOpen => &[],
            CommandPath::PortGet
            | CommandPath::PortStop
            | CommandPath::PortForward
            | CommandPath::PortUnforward => &[Argument::Port],
            CommandPath::ProcessEnd => &[Argument::Process],
            CommandPath::BrowserGet
            | CommandPath::BrowserSetMachine
            | CommandPath::BrowserSetProfile
            | CommandPath::BrowserRead
            | CommandPath::BrowserScreenshot
            | CommandPath::BrowserSend
            | CommandPath::BrowserNavigate
            | CommandPath::BrowserWait
            | CommandPath::BrowserCdpStart
            | CommandPath::BrowserCdpClose => &[Argument::Page],
            CommandPath::ChannelShow => &[],
            CommandPath::ChannelSet => &[Argument::Channel],
            CommandPath::Update => &[],
            CommandPath::Install => &[],
            CommandPath::Uninstall => &[],
            CommandPath::ProjectList => &[],
            CommandPath::ProjectGet => &[Argument::Project],
            CommandPath::ProjectDissolve => &[Argument::Project],
            CommandPath::ProjectCloseAll => &[Argument::Project],
            CommandPath::WorkspaceSetProject => &[Argument::Workspace],
            CommandPath::ProjectCreate => &[],
            CommandPath::ProjectRename => &[Argument::Project],
            CommandPath::WorkspaceList => &[],
            CommandPath::WorkspaceGet => &[Argument::Workspace],
            CommandPath::WorkspaceLayout => &[Argument::Workspace],
            CommandPath::WorkspaceCreate => &[],
            CommandPath::WorkspaceRename => &[Argument::Workspace],
            CommandPath::PanelReportMetadata => &[Argument::Panel],
            CommandPath::PanelReportAgent => &[Argument::Panel],
            CommandPath::PanelClearAgentAuthority => &[Argument::Panel],
            CommandPath::PanelReleaseAgent => &[Argument::Panel],
            CommandPath::WorkspaceReportMetadata => &[Argument::Workspace],
            CommandPath::WorkspaceMove => &[Argument::Workspace],
            CommandPath::WorkspaceSetDirectory => &[Argument::Workspace],
            CommandPath::WorkspaceClose => &[Argument::Workspace],
            CommandPath::WorkspaceSetMachine => &[Argument::Workspace],
            CommandPath::TabSetMachine => &[Argument::Tab],
            CommandPath::PanelSetMachine => &[Argument::Panel],
            CommandPath::TabList => &[],
            CommandPath::TabGet => &[Argument::Tab],
            CommandPath::TabCreate => &[],
            CommandPath::TabRename => &[Argument::Tab],
            CommandPath::PanelRename => &[Argument::Panel],
            CommandPath::PanelSwap => &[Argument::Panel],
            CommandPath::TabMove => &[Argument::Tab],
            CommandPath::TabClose => &[Argument::Tab],
            CommandPath::PanelList => &[],
            CommandPath::PanelCurrent => &[Argument::Panel],
            CommandPath::PanelGet => &[Argument::Panel],
            CommandPath::PanelProcessInfo => &[Argument::Panel],
            CommandPath::PanelCreateTerminal => &[Argument::Panel],
            CommandPath::PanelSplit => &[Argument::Panel],
            CommandPath::PanelClose => &[Argument::Panel],
            CommandPath::PanelMove => &[Argument::Panel],
            CommandPath::ContentMove | CommandPath::ContentFocus | CommandPath::ContentClose => {
                &[Argument::Content]
            }
            CommandPath::TerminalList => &[],
            CommandPath::TerminalGet => &[Argument::Terminal],
            CommandPath::TerminalRead => &[Argument::TerminalOrPanel],
            CommandPath::TerminalClear => &[Argument::Terminal],
            CommandPath::TerminalClose | CommandPath::TerminalFocus => &[Argument::Terminal],
            CommandPath::TerminalSetMachine => &[Argument::Terminal],
            CommandPath::TerminalWaitOutput => &[Argument::TerminalOrPanel],
            CommandPath::TerminalSend => &[Argument::TerminalOrPanel],
            CommandPath::TerminalRun => &[Argument::TerminalOrPanel, Argument::Command],
            CommandPath::RepositoryList => &[],
            CommandPath::WorktreeList => &[],
            CommandPath::WorktreeCreate => &[],
            CommandPath::WorktreeOpen => &[],
            CommandPath::WorktreeRemove => &[],
            CommandPath::LaunchProfileList => &[],
            CommandPath::LaunchProfileGet => &[Argument::Profile],
            CommandPath::LaunchProfileCreate => &[],
            CommandPath::LaunchProfileDelete => &[Argument::Profile],
            CommandPath::ApiSnapshot => &[],
            CommandPath::ApiSchema => &[Argument::Schema],
            CommandPath::ConfigCheck => &[],
            CommandPath::ConfigDefault => &[],
            CommandPath::DiagnosticsCreate => &[],
            CommandPath::ServerStart => &[],
            CommandPath::ServerRestart => &[],
            CommandPath::ServerConnect => &[],
            CommandPath::SessionList => &[],
            CommandPath::SessionCreate => &[Argument::Session],
            CommandPath::SessionRename => &[Argument::Session],
            CommandPath::SessionAttach => &[Argument::Session],
            CommandPath::SessionStop => &[Argument::Session],
            CommandPath::SessionDelete => &[Argument::Session],
            CommandPath::ServerUpdateAgentManifests => &[],
            CommandPath::ConfigReload => &[],
            CommandPath::TerminalTitleSet => &[Argument::Title],
            CommandPath::TerminalTitleClear => &[],
            CommandPath::EventsSubscribe => &[],
            CommandPath::EventsWait => &[],
            CommandPath::CommandList => &[],
            CommandPath::CommandInvoke => &[Argument::ConfiguredCommand],
            CommandPath::PluginPaneOpen => &[],
            CommandPath::PopupClose => &[],
            CommandPath::PluginPaneFocus => &[Argument::Pane],
            CommandPath::PluginPaneClose => &[Argument::Pane],
            CommandPath::PluginActionInvoke => &[Argument::Action],
            CommandPath::PluginLogList => &[Argument::Plugin],
            CommandPath::PluginInstall => &[Argument::Repository],
            CommandPath::PluginUninstall => &[Argument::InstalledRepository],
            CommandPath::PluginUpdate => &[Argument::Plugin],
            CommandPath::PluginLink => &[Argument::Path],
            CommandPath::PluginUnlink => &[Argument::Plugin],
            CommandPath::PluginEnable => &[Argument::Plugin],
            CommandPath::PluginDisable => &[Argument::Plugin],
            CommandPath::PluginList => &[Argument::Plugin],
            CommandPath::PluginConfigDir => &[Argument::Plugin],
            CommandPath::PluginActionList => &[Argument::Plugin],
            CommandPath::NotificationShow => &[Argument::Title],
            CommandPath::ServerAgentManifests => &[],
            CommandPath::ServerReloadAgentManifests => &[],
            CommandPath::ServerStop => &[],
        }
    }
}

impl super::CliText {
    /// The command at `path` with its operands, where `option` was typed for one of them, whose value
    /// goes without an option; none where the command has no such operand.
    pub(super) fn cli_operand_example(self, path: CommandPath, option: &str) -> Option<String> {
        let typed = |role: &Argument| role.typed_as().contains(&option);
        if !Argument::of(path).iter().any(typed) {
            return None;
        }
        let operands = self
            .cli_help_arguments(path)
            .into_iter()
            .map(|(label, _)| label)
            .collect::<Vec<_>>();
        Some(format!("orchbee {} {}", path.as_str(), operands.join(" ")))
    }

    pub(crate) fn cli_help_arguments(self, path: CommandPath) -> Vec<(&'static str, &'static str)> {
        Argument::of(path).iter().map(|role| {
            let (label, english, chinese) = match *role {
                Argument::Project => ("<target>", "Project ID, project:0x<hex>, or exact label; ID/selector syntax takes priority. Use the real ID for labels with that syntax.", "项目 ID、project:0x<hex> 或精确名称；优先解析 ID 和选择器。名称形似 ID 或选择器时，请使用实际 ID。"),
                Argument::Workspace => ("<target>", "Workspace ID, workspace:0x<hex>, or exact label; ID/selector syntax takes priority. Use the real ID for labels with that syntax.", "工作区 ID、workspace:0x<hex> 或精确名称；优先解析 ID 和选择器。名称形似 ID 或选择器时，请使用实际 ID。"),
                Argument::Tab => ("<target>", "Tab ID, tab:0x<hex>, or exact label; ID/selector syntax takes priority. Use the real ID for labels with that syntax.", "标签页 ID、tab:0x<hex> 或精确名称；优先解析 ID 和选择器。名称形似 ID 或选择器时，请使用实际 ID。"),
                Argument::Panel => ("<panel>", "Panel ID or panel:0x<hex>; list panels with orchbee panel list.", "面板 ID 或 panel:0x<hex>；使用 orchbee panel list 列出面板。"),
                Argument::Content => ("<content>", "Content ID or content:0x<hex>; list contents with orchbee workspace layout.", "内容 ID 或 content:0x<hex>；使用 orchbee workspace layout 列出内容。"),
                Argument::TerminalOrPanel => ("<target>", "Terminal or Panel ID; typed terminal:0x<hex> and panel:0x<hex> remove ambiguity. A Panel selects its primary Terminal.", "终端或面板 ID；使用 terminal:0x<hex> 与 panel:0x<hex> 消除歧义。面板选择其主终端。"),
                Argument::Terminal => ("<terminal>", "Terminal ID or terminal:0x<hex>; list terminals with orchbee terminal list.", "终端 ID 或 terminal:0x<hex>；使用 orchbee terminal list 列出终端。"),
                Argument::Agents => ("<agent>...", "One or more Agents, each by its name, which is the title of its terminal; its panel: or terminal: handle; or its program, such as codex, where only one Agent runs it. orchbee agent list shows all three.", "一个或多个 Agent，分别用名称（即其终端的标题）、panel: 或 terminal: 句柄指定；只有一个 Agent 运行某个程序时，也可用程序名，如 codex。orchbee agent list 会列出这三项。"),
                Argument::Agent => ("<agent>", "The Agent's name, which is the title of its terminal; its panel: or terminal: handle; or its program, such as codex, where only one Agent runs it. orchbee agent list shows all three.", "Agent 的名称（即其终端的标题）、panel: 或 terminal: 句柄；只有一个 Agent 运行某个程序时，也可用程序名，如 codex。orchbee agent list 会列出这三项。"),
                Argument::Command => ("<command>", "One shell command string; quote it if it contains spaces.", "一条 Shell 命令字符串；包含空格时必须加引号。"),
                Argument::Text => ("<text>", "The whole text as one argument, in quotes.", "整段文字作为一个参数，放在引号里。"),
                Argument::Keys => ("<key> ...", "One or more semantic keys, such as enter or ctrl+c.", "一个或多个语义按键，例如 enter 或 ctrl+c。"),
                // The set is long and derived from the catalog; it is filled in below.
                Argument::Provider => ("<program>", "", ""),
                Argument::Args => ("-- <args> ...", "Arguments passed to the Agent after --; --arg can be repeated instead.", "在 -- 之后传给 Agent 的参数；也可重复使用 --arg。"),
                Argument::Client => ("<client-id>", "Full client ID returned by orchbee client list.", "orchbee client list 返回的完整客户端 ID。"),
                Argument::Request => ("<request-id>", "Exact retained request ID returned by the operation.", "操作返回的精确保留请求 ID。"),
                Argument::Ssh => ("<address>", "user@host, host:port, a Host alias from the SSH configuration, or a whole ssh command as one quoted argument, such as 'ssh -p 2222 user@host'.", "user@host、host:端口、SSH 配置中的 Host 别名，或作为一个带引号参数的整条 ssh 命令，例如 'ssh -p 2222 user@host'。"),
                Argument::Machine => ("<id|label>", "Saved machine ID, or its exact name when no other machine shares it.", "已保存机器的 ID，或没有其他机器重名时的完整名称。"),
                Argument::LentNode => ("<id>", "The ID orchbee lent list prints for the Session whose terminals to reclaim.", "orchbee lent list 为要收回其终端的会话输出的 ID。"),
                Argument::Url => ("<url>", "Address to open: an http or https address, a host such as localhost:5173 or example.com, a port alone, or the whole path of a file on this computer.", "要打开的地址：http 或 https 地址、localhost:5173 或 example.com 这样的主机、单独一个端口，或本机文件的完整路径。"),
                Argument::Page => ("<page>", "Page ID or content:0x<hex>; list pages with orchbee browser list.", "网页 ID 或 content:0x<hex>；使用 orchbee browser list 列出网页。"),
                Argument::Port => ("<port>", "Port number.", "端口号。"),
                Argument::Process => ("<id>", "Process ID as orchbee process list prints it, such as 4321-j7k2m9x4pq.", "orchbee process list 输出的进程 ID，例如 4321-j7k2m9x4pq。"),
                Argument::Channel => ("<stable|preview>","Release channel to save and install.", "要保存并安装的发布频道。"),
                Argument::Profile => ("<selector>", "Launch profile ID or an unambiguous saved name.", "启动配置 ID 或无歧义的保存名称。"),
                Argument::Schema => ("[<schema-id>]", "Optional schema ID; omit to print the schema dictionary.", "可选 Schema ID；省略时输出结构字典。"),
                Argument::Session => ("<name>", "Local session name; letter case does not tell sessions apart. An explicit --session must match.", "本地会话名称，只差大小写的名称指同一会话；显式 --session 必须与其一致。"),
                Argument::Title => ("<title>", "Display title as one argument.", "作为一个参数传入的显示标题。"),
                Argument::ConfiguredCommand => ("<command-id>", "Exact ID returned by orchbee command list; starts with cmd_.", "orchbee command list 返回的精确 ID，以 cmd_ 开头。"),
                Argument::Pane => ("<panel-id>", "Exact Panel ID belonging to a plugin.", "属于插件的精确面板 ID。"),
                Argument::Action => ("<action-id>", "Local action ID or qualified plugin.action ID.", "本地操作 ID，或 plugin.action 完整 ID。"),
                Argument::Repository => ("<owner/repo[/subdir]>", "GitHub repository, optionally with a plugin subdirectory.", "GitHub 仓库，可带插件子目录。"),
                Argument::InstalledRepository => ("<plugin-id|owner/repo[/subdir]>", "Installed plugin ID or its managed repository reference.", "已安装的插件 ID，或其托管仓库引用。"),
                Argument::Path => ("<path>", "Local plugin manifest file or plugin directory.", "本地插件清单文件或插件目录。"),
                Argument::Plugin => ("<plugin-id>", "Registered plugin ID; optional only where usage shows brackets.", "已注册的插件 ID；仅当用法中带方括号时可省略。"),
            };
            if matches!(role, Argument::Provider) {
                return (label, self.cli_agent_start_programs());
            }
            (label, match self.locale { Locale::EnUs => english, Locale::ZhCn => chinese })
        }).collect()
    }
}
