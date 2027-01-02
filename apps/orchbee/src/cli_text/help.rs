//! Localized purposes for the build-admitted help topics. Command words remain
//! the invocation grammar's responsibility; this file owns only user-facing copy.

use super::Locale;
use crate::invocation::{CommandPath, Family, GuideTopic, HelpTopic};

/// Authored command syntax and localized constraints, independent of layout.
/// The syntax is retained as a single field so mutually exclusive operand forms
/// can be shown without reconstructing them from a list of flags.
#[derive(Clone, Copy)]
pub(crate) struct HelpDetails {
    pub(crate) usage: &'static str,
    pub(crate) notes: &'static str,
}

impl HelpDetails {
    pub(crate) const fn new(usage: &'static str, notes: &'static str) -> Self {
        Self { usage, notes }
    }
}

impl super::CliText {
    /// Where a command runs, when that is not everywhere.
    pub(crate) const fn cli_grammar_availability(
        self,
        availability: crate::invocation::grammar::Availability,
    ) -> Option<&'static str> {
        match (self.locale, availability) {
            (_, crate::invocation::grammar::Availability::Portable) => None,
            (Locale::EnUs, crate::invocation::grammar::Availability::Windows) => Some(
                "Execution currently requires Windows. Syntax, help and completion are available on every platform; other hosts return unsupported-platform (exit 4).",
            ),
            (Locale::ZhCn, crate::invocation::grammar::Availability::Windows) => Some(
                "执行目前需要 Windows。所有平台均公开相同语法、帮助与补全；其他宿主返回 unsupported-platform（退出码 4）。",
            ),
        }
    }

    pub(crate) fn cli_label_target_hint(self, label: &str) -> Option<&'static str> {
        crate::invocation::label_requires_id(label).then_some(match self.locale {
            Locale::EnUs => "This display name uses target syntax. Address this resource with its actual ID shown above.\n",
            Locale::ZhCn => "此显示名称与目标语法相同，请使用上方返回的资源实际 ID 作为目标。\n",
        })
    }

    /// Explain the purpose of one help topic without exposing its implementation.
    pub(crate) fn cli_help_summary(self, topic: HelpTopic) -> &'static str {
        let (english, chinese) = match topic {
            HelpTopic::Command(CommandPath::OperationStatus) => (
                "Show the state of an earlier operation by its request ID.",
                "按请求 ID 查看一项先前操作的状态。",
            ),
            HelpTopic::Command(CommandPath::OperationResume) => (
                "Continue an earlier operation if it is unchanged since its status was read.",
                "继续一项先前操作；仅当它自读取状态后未变化时执行。",
            ),

            HelpTopic::Family(Family::PanelGraphics) => (
                "Display and inspect graphics in a panel.",
                "在面板中显示和查看图像。",
            ),
            HelpTopic::Command(CommandPath::PanelGraphicsSet) => {
                ("Display graphics in a panel.", "在面板中显示图像。")
            }
            HelpTopic::Command(CommandPath::PanelGraphicsClear) => {
                ("Clear a panel's graphics.", "清除面板中的图像。")
            }
            HelpTopic::Command(CommandPath::PanelGraphicsInfo) => {
                ("Show a panel's graphics state.", "查看面板图像状态。")
            }
            HelpTopic::Command(CommandPath::PanelGraphicsStream) => (
                "Stream graphics updates to a panel.",
                "向面板持续发送图像更新。",
            ),
            HelpTopic::Family(Family::Client) => (
                "Inspect connected terminal clients.",
                "查看已连接的终端客户端。",
            ),
            HelpTopic::Command(CommandPath::ClientList) => {
                ("List connected clients.", "列出已连接的客户端。")
            }
            HelpTopic::Command(CommandPath::ClientGet) => {
                ("Show one connected client.", "查看一个已连接的客户端。")
            }
            HelpTopic::Command(CommandPath::WorkspaceFocus) => (
                "Switch a client to a workspace.",
                "让客户端切换到指定工作区。",
            ),
            HelpTopic::Command(CommandPath::TabFocus) => {
                ("Switch a client to a tab.", "让客户端切换到指定标签页。")
            }
            HelpTopic::Command(CommandPath::PanelFocus) => {
                ("Focus a terminal panel.", "聚焦指定终端面板。")
            }
            HelpTopic::Command(CommandPath::PanelResize) => {
                ("Adjust a panel's size.", "调整面板大小。")
            }
            HelpTopic::Family(Family::Layout) => (
                "Save, restore and adjust layouts.",
                "保存、恢复和调整布局。",
            ),
            HelpTopic::Command(CommandPath::LayoutSetSplitRatio) => {
                ("Set the size ratio of a split.", "设置分屏比例。")
            }
            HelpTopic::Command(CommandPath::LayoutExport) => (
                "Export a reusable layout of a Tab or a Workspace.",
                "导出标签页或工作区的可复用布局。",
            ),
            HelpTopic::Command(CommandPath::LayoutApply) => (
                "Apply a saved layout to a Tab or a Workspace.",
                "将已保存的布局应用到标签页或工作区。",
            ),
            HelpTopic::Command(CommandPath::PanelMaximize) => (
                "Toggle or set a panel's maximized state.",
                "切换或设置面板的最大化状态。",
            ),
            HelpTopic::Command(CommandPath::PanelLayout) => {
                ("Show the panel layout tree.", "显示面板布局树。")
            }
            HelpTopic::Command(CommandPath::PanelNeighbor) => (
                "Find the neighboring panel in a direction.",
                "查找指定方向的相邻面板。",
            ),
            HelpTopic::Command(CommandPath::PanelEdges) => {
                ("Show a panel's split boundaries.", "显示面板的分屏边界。")
            }
            HelpTopic::Command(CommandPath::Tui) => {
                ("Open the terminal interface.", "打开终端界面。")
            }
            HelpTopic::Command(CommandPath::Status) => (
                "Show the current terminal session status.",
                "显示当前终端会话状态。",
            ),
            HelpTopic::Command(CommandPath::StatusServer) => {
                ("Show session service status.", "显示会话服务状态。")
            }
            HelpTopic::Command(CommandPath::StatusClient) => {
                ("Show terminal client status.", "显示终端客户端状态。")
            }
            HelpTopic::Command(CommandPath::Doctor) => (
                "Check whether Orchbee works here.",
                "检查 Orchbee 能否正常工作。",
            ),
            HelpTopic::Family(Family::Agent) => (
                "Find, run and interact with AI Agents.",
                "查找、启动并操作 AI Agent。",
            ),
            HelpTopic::Command(CommandPath::AgentList) => {
                ("List observed Agents.", "列出已发现的 Agent。")
            }
            HelpTopic::Command(CommandPath::AgentGet) => {
                ("Show one Agent and its state.", "查看一个 Agent 及其状态。")
            }
            HelpTopic::Command(CommandPath::AgentFocus) => (
                "Focus the terminal containing an Agent.",
                "聚焦 Agent 所在的终端。",
            ),
            HelpTopic::Command(CommandPath::AgentRead) => (
                "Read an Agent's terminal output.",
                "读取 Agent 的终端输出。",
            ),
            HelpTopic::Command(CommandPath::AgentStart) => (
                "Start an Agent, with a name and its first task.",
                "启动 Agent，并给它名字和第一个任务。",
            ),
            HelpTopic::Command(CommandPath::AgentSend) => (
                "Send a message to an Agent, which can answer it.",
                "给 Agent 发送消息，对方可以回复。",
            ),
            HelpTopic::Command(CommandPath::AgentPrompt) => (
                "Type a text into an Agent exactly as written.",
                "把文字原样输入 Agent。",
            ),
            HelpTopic::Command(CommandPath::AgentSendKeys) => {
                ("Send key presses to an Agent.", "向 Agent 发送按键。")
            }
            HelpTopic::Command(CommandPath::AgentWait) => (
                "Wait until Agents have finished, then show what they said.",
                "等待 Agent 完成，然后显示它们说了什么。",
            ),
            HelpTopic::Family(Family::Project) => (
                "Group related workspaces into projects.",
                "用项目组织相关工作区。",
            ),
            HelpTopic::Family(Family::Workspace) => {
                ("Create and organize workspaces.", "创建和整理工作区。")
            }
            HelpTopic::Family(Family::Tab) => (
                "Create, arrange and close tabs.",
                "创建、排列和关闭标签页。",
            ),
            HelpTopic::Family(Family::Panel) => (
                "Split, arrange and control terminal panels.",
                "拆分、排列和操作终端面板。",
            ),
            HelpTopic::Family(Family::Content) => (
                "Move, show and close one Panel content: a terminal, a file or a page.",
                "移动、显示和关闭一项面板内容：终端、文件或网页。",
            ),
            HelpTopic::Family(Family::Terminal) => (
                "Read terminal output and send input.",
                "读取终端输出并发送输入。",
            ),
            HelpTopic::Command(CommandPath::TerminalAttach) => {
                ("Interact with a running terminal.", "进入正在运行的终端。")
            }
            HelpTopic::Command(CommandPath::AgentAttach) => (
                "Interact with an Agent's terminal.",
                "进入 Agent 所在的终端。",
            ),
            HelpTopic::Family(Family::WorkbenchClient) => (
                "Stream terminal frames and control messages.",
                "读写终端画面与控制消息流。",
            ),
            HelpTopic::Command(CommandPath::TerminalObserve) => (
                "Read terminal frames as a JSON stream.",
                "以 JSON 流读取终端画面。",
            ),
            HelpTopic::Command(CommandPath::TerminalControl) => (
                "Control a terminal through JSON messages.",
                "通过 JSON 消息控制终端。",
            ),
            HelpTopic::Family(Family::Api) => (
                "Read snapshots and offline API schemas.",
                "读取快照和离线 API 定义。",
            ),
            HelpTopic::Family(Family::Server) => (
                "Manage the session's background service.",
                "管理会话的后台服务。",
            ),
            HelpTopic::Family(Family::Operation) => (
                "Inspect or continue an earlier operation by its request ID.",
                "按请求 ID 查看或继续一项先前操作。",
            ),
            HelpTopic::Family(Family::Config) => (
                "Check, print and reload settings.",
                "检查、输出和重新加载设置。",
            ),
            HelpTopic::Family(Family::Channel) => ("Choose the release channel.", "选择更新频道。"),
            HelpTopic::Family(Family::Machine) => {
                ("Manage saved remote machines.", "管理已保存的远程机器。")
            }
            HelpTopic::Command(CommandPath::MachineList) => (
                "List this computer and the saved remote machines, with what each has free.",
                "列出这台电脑和已保存的远程机器，以及各自的空闲资源。",
            ),
            HelpTopic::Command(CommandPath::MachineAdd) => (
                "Save an SSH machine for remote commands.",
                "保存用于远程命令的 SSH 机器。",
            ),
            HelpTopic::Command(CommandPath::MachineRename) => {
                ("Rename a saved remote machine.", "重命名已保存的远程机器。")
            }
            HelpTopic::Command(CommandPath::MachineSetColor) => (
                "Change the color of a saved remote machine.",
                "修改已保存远程机器的颜色。",
            ),
            HelpTopic::Command(CommandPath::MachineSetUpdates) => (
                "Choose whether a saved remote machine follows this computer's version.",
                "选择已保存的远程机器是否跟随这台电脑的版本。",
            ),
            HelpTopic::Command(CommandPath::MachineRemove) => {
                ("Remove a saved remote machine.", "移除已保存的远程机器。")
            }
            HelpTopic::Command(CommandPath::MachineEnable) => {
                ("Enable a saved remote machine.", "启用已保存的远程机器。")
            }
            HelpTopic::Command(CommandPath::MachineDisable) => {
                ("Disable a saved remote machine.", "停用已保存的远程机器。")
            }
            HelpTopic::Command(CommandPath::MachineConnect) => (
                "Connect to a saved remote machine.",
                "连接已保存的远程机器。",
            ),
            HelpTopic::Command(CommandPath::MachineDisconnect) => (
                "Disconnect from a saved remote machine.",
                "断开与已保存远程机器的连接。",
            ),
            HelpTopic::Family(Family::Lent) => (
                "See the terminals other computers run on this computer.",
                "查看其他电脑在这台电脑上运行的终端。",
            ),
            HelpTopic::Command(CommandPath::LentList) => (
                "List the terminals other computers run on this computer, with what they use.",
                "列出其他电脑在这台电脑上运行的终端，以及它们用掉的资源。",
            ),
            HelpTopic::Command(CommandPath::LentClose) => (
                "Reclaim the terminals one Session of another computer runs on this computer.",
                "收回其他电脑的一个会话在这台电脑上运行的终端。",
            ),
            HelpTopic::Family(Family::Browser) => (
                "Open, read, operate and move the web pages Agents use.",
                "打开、读取、操作和调整 Agent 使用的网页。",
            ),
            HelpTopic::Family(Family::Port) => (
                "See which services run, who holds a port, and stop or forward a service.",
                "查看正在运行的服务和端口被谁占用，停止或转发服务。",
            ),
            HelpTopic::Command(CommandPath::PortList) => (
                "List the services that listen on a port, with who started them.",
                "列出监听端口的服务，以及由谁启动。",
            ),
            HelpTopic::Command(CommandPath::PortGet) => {
                ("Show who holds a port.", "查看一个端口被谁占用。")
            }
            HelpTopic::Command(CommandPath::PortOpen) => (
                "Show the Ports & Processes page on its ports.",
                "打开“端口与进程”页面的端口部分。",
            ),
            HelpTopic::Command(CommandPath::ProcessOpen) => (
                "Show the Ports & Processes page on its processes.",
                "打开“端口与进程”页面的进程部分。",
            ),
            HelpTopic::Command(CommandPath::PortStop) => {
                ("Stop the service on a port.", "停止一个端口上的服务。")
            }
            HelpTopic::Command(CommandPath::PortForward) => (
                "Make a port of another machine reachable on this computer.",
                "把另一台机器的端口转发到本机。",
            ),
            HelpTopic::Command(CommandPath::PortUnforward) => (
                "Stop forwarding a port of another machine.",
                "停止转发另一台机器的端口。",
            ),
            HelpTopic::Command(CommandPath::ProcessEnd) => {
                ("End one process in a terminal.", "结束终端里的一个进程。")
            }
            HelpTopic::Family(Family::Process) => (
                "See what runs in the Session's terminals and what it uses, and end it.",
                "查看会话的终端里运行着什么、占用多少资源，并可结束进程。",
            ),
            HelpTopic::Command(CommandPath::ProcessList) => (
                "List terminals and their processes with their CPU and memory.",
                "列出终端和其中的进程，以及它们占用的 CPU 和内存。",
            ),
            HelpTopic::Family(Family::BrowserProfile) => (
                "See the browser profiles whose logins pages use.",
                "查看网页使用其登录的浏览器身份。",
            ),
            HelpTopic::Family(Family::BrowserCdp) => (
                "Open and close a web page's debug connection for tools such as Playwright.",
                "为 Playwright 这样的工具打开和关闭网页的调试连接。",
            ),
            HelpTopic::Command(CommandPath::BrowserRead) => (
                "Read a web page's elements, text or console.",
                "读取网页的元素、文字或控制台。",
            ),
            HelpTopic::Command(CommandPath::BrowserScreenshot) => (
                "Save the visible part of a web page as an image.",
                "把网页的可见区域保存为图片。",
            ),
            HelpTopic::Command(CommandPath::BrowserSend) => (
                "Click, fill, type, press a key, hover, select or scroll in a web page.",
                "在网页里点击、填写、输入、按键、悬停、选择或滚动。",
            ),
            HelpTopic::Command(CommandPath::BrowserNavigate) => (
                "Go to an address in a web page, or back, forward or reload.",
                "让网页转到一个地址，或后退、前进、重新加载。",
            ),
            HelpTopic::Command(CommandPath::BrowserWait) => (
                "Wait until a web page loads, shows text or reaches an address.",
                "等到网页加载完成、出现文字或到达某个地址。",
            ),
            HelpTopic::Command(CommandPath::BrowserCdpStart) => (
                "Open a debug connection to one web page.",
                "为一个网页打开调试连接。",
            ),
            HelpTopic::Command(CommandPath::BrowserCdpClose) => (
                "Close a web page's debug connection.",
                "关闭网页的调试连接。",
            ),
            HelpTopic::Command(CommandPath::BrowserOpen) => (
                "Open a web page beside the terminal, in a Tab or the floating window.",
                "在终端旁边、标签页或浮窗里打开网页。",
            ),
            HelpTopic::Command(CommandPath::BrowserList) => {
                ("List the Session's web pages.", "列出会话的网页。")
            }
            HelpTopic::Command(CommandPath::BrowserGet) => (
                "Show one web page with its whole address.",
                "显示一个网页及其完整地址。",
            ),
            HelpTopic::Command(CommandPath::BrowserSetMachine) => (
                "Run a web page on another machine.",
                "让网页换到另一台机器上运行。",
            ),
            HelpTopic::Command(CommandPath::BrowserSetProfile) => {
                ("Give a web page another profile.", "给网页换一个身份。")
            }
            HelpTopic::Command(CommandPath::BrowserProfileList) => (
                "List the browser profiles a page can use.",
                "列出网页可用的身份。",
            ),
            HelpTopic::Command(CommandPath::ChannelShow) => {
                ("Show the configured release channel.", "显示当前更新频道。")
            }
            HelpTopic::Command(CommandPath::ChannelSet) => (
                "Save the release channel and update.",
                "保存更新频道并执行更新。",
            ),
            HelpTopic::Command(CommandPath::Update) => (
                "Install the newest version of the channel.",
                "安装所在频道的最新版本。",
            ),
            HelpTopic::Command(CommandPath::Install) => (
                "Install this release and make it active.",
                "安装此版本并设为当前版本。",
            ),
            HelpTopic::Command(CommandPath::Uninstall) => (
                "Remove the installed Orchbee; data stays unless --delete-data.",
                "移除已安装的 Orchbee；除非加 --delete-data，否则保留数据。",
            ),
            HelpTopic::Family(Family::Completion) => (
                "Generate shell completion scripts.",
                "生成 Shell 命令补全脚本。",
            ),
            HelpTopic::Command(CommandPath::ProjectList) => {
                ("List project groups.", "列出项目分组。")
            }
            HelpTopic::Command(CommandPath::ProjectGet) => {
                ("Show a project and its workspaces.", "查看项目及其工作区。")
            }
            HelpTopic::Command(CommandPath::ProjectDissolve) => (
                "Remove a project group while keeping its workspaces.",
                "解散项目分组并保留工作区。",
            ),
            HelpTopic::Command(CommandPath::ProjectCloseAll) => (
                "Close every workspace in a project.",
                "关闭项目中的全部工作区。",
            ),
            HelpTopic::Command(CommandPath::WorkspaceSetProject) => (
                "Move a workspace into a project group.",
                "将工作区归入指定项目。",
            ),
            HelpTopic::Command(CommandPath::ProjectCreate) => {
                ("Create a project group.", "创建项目分组。")
            }
            HelpTopic::Command(CommandPath::ProjectRename) => {
                ("Rename a project group.", "重命名项目分组。")
            }
            HelpTopic::Command(CommandPath::WorkspaceList) => (
                "List workspaces, optionally within a project.",
                "列出工作区，可按项目筛选。",
            ),
            HelpTopic::Command(CommandPath::WorkspaceGet) => {
                ("Show one workspace.", "查看一个工作区。")
            }
            HelpTopic::Command(CommandPath::WorkspaceLayout) => (
                "Show a Workspace's whole layout, and how one window shows it.",
                "查看工作区的完整布局，以及某个窗口怎样显示它。",
            ),
            HelpTopic::Command(CommandPath::WorkspaceCreate) => (
                "Create a workspace and its first shell.",
                "创建工作区及其首个 Shell。",
            ),
            HelpTopic::Command(CommandPath::WorkspaceRename) => {
                ("Rename a workspace.", "重命名工作区。")
            }
            HelpTopic::Command(CommandPath::PanelReportMetadata) => {
                ("Update a panel's display details.", "更新面板显示信息。")
            }
            HelpTopic::Command(CommandPath::PanelReportAgent) => (
                "Report an Agent associated with a panel.",
                "报告面板关联的 Agent。",
            ),
            HelpTopic::Command(CommandPath::PanelClearAgentAuthority) => (
                "Clear an Agent reporting assignment.",
                "清除 Agent 状态报告关联。",
            ),
            HelpTopic::Command(CommandPath::PanelReleaseAgent) => (
                "Release a panel's Agent association.",
                "解除面板的 Agent 关联。",
            ),
            HelpTopic::Command(CommandPath::WorkspaceReportMetadata) => (
                "Update temporary workspace display details.",
                "更新临时工作区显示信息。",
            ),
            HelpTopic::Command(CommandPath::WorkspaceMove) => (
                "Change a workspace's navigation order.",
                "调整工作区的导航顺序。",
            ),
            HelpTopic::Command(CommandPath::WorkspaceSetDirectory) => (
                "Set the working directory of a workspace that has none.",
                "为没有工作目录的工作区设置工作目录。",
            ),
            HelpTopic::Command(CommandPath::WorkspaceClose) => (
                "Close a workspace and its terminals.",
                "关闭工作区及其终端。",
            ),
            HelpTopic::Command(CommandPath::WorkspaceSetMachine) => (
                "Choose the machine a workspace opens new terminals on.",
                "选择工作区的新终端开在哪台机器上。",
            ),
            HelpTopic::Command(CommandPath::TabSetMachine) => (
                "Choose the machine a tab opens new terminals on.",
                "选择标签页的新终端开在哪台机器上。",
            ),
            HelpTopic::Command(CommandPath::PanelSetMachine) => (
                "Start a panel's main terminal again on another machine.",
                "在另一台机器上重开面板的主终端。",
            ),
            HelpTopic::Command(CommandPath::TerminalSetMachine) => (
                "Start a terminal again on another machine.",
                "在另一台机器上重开一个终端。",
            ),
            HelpTopic::Command(CommandPath::TabList) => ("List terminal tabs.", "列出终端标签页。"),
            HelpTopic::Command(CommandPath::TabGet) => {
                ("Show one terminal tab.", "查看一个终端标签页。")
            }
            HelpTopic::Command(CommandPath::TabCreate) => {
                ("Open a terminal in a new tab.", "在新标签页中打开终端。")
            }
            HelpTopic::Command(CommandPath::TabRename) => ("Rename a tab.", "重命名标签页。"),
            HelpTopic::Command(CommandPath::PanelRename) => ("Rename a panel.", "重命名面板。"),
            HelpTopic::Command(CommandPath::PanelSwap) => {
                ("Exchange two panels' positions.", "交换两个面板的位置。")
            }
            HelpTopic::Command(CommandPath::TabMove) => (
                "Move a tab within the navigation order.",
                "调整标签页的导航顺序。",
            ),
            HelpTopic::Command(CommandPath::TabClose) => {
                ("Close a tab and its terminals.", "关闭标签页及其终端。")
            }
            HelpTopic::Command(CommandPath::PanelList) => {
                ("List terminal panels.", "列出终端面板。")
            }
            HelpTopic::Command(CommandPath::PanelCurrent) => (
                "Identify the caller's current panel.",
                "查找调用者所在的当前面板。",
            ),
            HelpTopic::Command(CommandPath::PanelGet) => {
                ("Show one terminal panel.", "查看一个终端面板。")
            }
            HelpTopic::Command(CommandPath::PanelProcessInfo) => {
                ("Show the process running in a panel.", "查看面板中的进程。")
            }
            HelpTopic::Command(CommandPath::PanelCreateTerminal) => (
                "Open another terminal in a panel.",
                "在面板中打开另一个终端。",
            ),
            HelpTopic::Command(CommandPath::PanelSplit) => {
                ("Split a panel and open a terminal.", "拆分面板并打开终端。")
            }
            HelpTopic::Command(CommandPath::PanelClose) => {
                ("Close a panel and its terminals.", "关闭面板及其终端。")
            }
            HelpTopic::Command(CommandPath::PanelMove) => (
                "Move a panel to another location.",
                "将面板移动到其他位置。",
            ),
            HelpTopic::Command(CommandPath::ContentMove) => (
                "Move a Panel content into a Panel of its own elsewhere.",
                "将面板内容移到别处它自己的面板中。",
            ),
            HelpTopic::Command(CommandPath::ContentFocus) => (
                "Show one Panel content in a client and focus it.",
                "在客户端中显示一项面板内容并聚焦它。",
            ),
            HelpTopic::Command(CommandPath::ContentClose) => (
                "Close a Panel content and its Panel.",
                "关闭一项面板内容及其面板。",
            ),
            HelpTopic::Command(CommandPath::TerminalList) => {
                ("List available terminals.", "列出可用终端。")
            }
            HelpTopic::Command(CommandPath::TerminalGet) => {
                ("Show one terminal.", "查看一个终端。")
            }
            HelpTopic::Command(CommandPath::TerminalRead) => (
                "Read visible output or retained history.",
                "读取可见输出或保留的历史。",
            ),
            HelpTopic::Command(CommandPath::TerminalClear) => (
                "Clear output, keeping the cursor's row on Windows and its whole line elsewhere.",
                "清除输出；在 Windows 上保留光标所在的屏幕行，在其他平台上保留光标所在的整行。",
            ),
            HelpTopic::Command(CommandPath::TerminalClose) => {
                ("Close one child terminal alone.", "单独关闭一个子终端。")
            }
            HelpTopic::Command(CommandPath::TerminalFocus) => (
                "Show one terminal of a panel in a client and focus it.",
                "在客户端中显示面板里的一个终端并聚焦它。",
            ),
            HelpTopic::Command(CommandPath::TerminalWaitOutput) => (
                "Wait for output matching text or a pattern.",
                "等待终端输出匹配文字或模式。",
            ),
            HelpTopic::Command(CommandPath::TerminalSend) => (
                "Send text or a key to a terminal.",
                "向终端发送文本或按键。",
            ),
            HelpTopic::Command(CommandPath::TerminalRun) => (
                "Run one command; optionally wait for it or capture its output.",
                "运行一条命令；可等待它完成或取回它的输出。",
            ),
            HelpTopic::Family(Family::Worktree) => (
                "Create and manage Git worktrees, in one repository or several.",
                "在一个或多个仓库中创建和管理 Git worktree。",
            ),
            HelpTopic::Command(CommandPath::WorktreeList) => (
                "List Git worktrees and their workspaces.",
                "列出 Git worktree 及其工作区。",
            ),
            HelpTopic::Command(CommandPath::WorktreeCreate) => (
                "Open a new or existing branch in a worktree, in one repository or several.",
                "在 worktree 中打开新分支或已有分支，可同时用于多个仓库。",
            ),
            HelpTopic::Command(CommandPath::WorktreeOpen) => (
                "Open a workspace for an existing Git worktree.",
                "为已有的 Git worktree 打开工作区。",
            ),
            HelpTopic::Command(CommandPath::WorktreeRemove) => (
                "Remove a workspace's Git worktrees, or those a closed one left, after confirmation.",
                "确认后移除工作区的 Git worktree，或已关闭的工作区留下的 worktree。",
            ),
            HelpTopic::Family(Family::Repository) => (
                "See the Git repositories in reach.",
                "查看当前能用到的 Git 仓库。",
            ),
            HelpTopic::Command(CommandPath::RepositoryList) => (
                "List the repositories in reach with their checkouts and newest branches.",
                "列出能用到的仓库及其检出和最新分支。",
            ),
            HelpTopic::Family(Family::LaunchProfile) => (
                "Manage reusable terminal launch settings.",
                "管理可复用的终端启动配置。",
            ),
            HelpTopic::Command(CommandPath::LaunchProfileList) => (
                "List saved terminal launch profiles.",
                "列出已保存的终端启动配置。",
            ),
            HelpTopic::Command(CommandPath::LaunchProfileGet) => (
                "Show one terminal launch profile.",
                "查看一个终端启动配置。",
            ),
            HelpTopic::Command(CommandPath::LaunchProfileCreate) => (
                "Save a reusable terminal launch profile.",
                "保存可复用的终端启动配置。",
            ),
            HelpTopic::Command(CommandPath::LaunchProfileDelete) => (
                "Delete a saved terminal launch profile.",
                "删除已保存的终端启动配置。",
            ),
            HelpTopic::Command(CommandPath::ApiSnapshot) => (
                "Print a machine-readable workspace snapshot.",
                "输出可供程序读取的工作区快照。",
            ),
            HelpTopic::Command(CommandPath::ApiSchema) => (
                "Print an embedded API schema or its catalog.",
                "输出内嵌 API 定义或定义目录。",
            ),
            HelpTopic::Command(CommandPath::ConfigCheck) => (
                "Validate settings without starting a session.",
                "校验设置，不启动会话。",
            ),
            HelpTopic::Command(CommandPath::ConfigDefault) => {
                ("Print the default configuration.", "输出默认配置。")
            }
            HelpTopic::Family(Family::Diagnostics) => (
                "Collect diagnostics to send when you ask for help.",
                "收集诊断信息，以便在求助时发送。",
            ),
            HelpTopic::Command(CommandPath::DiagnosticsCreate) => (
                "Write a diagnostic bundle to a file you choose.",
                "将诊断包写入你选择的文件。",
            ),
            HelpTopic::Command(CommandPath::ServerStart) => (
                "Ensure a local terminal session is running.",
                "确保本地终端会话已启动。",
            ),
            HelpTopic::Command(CommandPath::ServerRestart) => (
                "Restart this Session's Server and Worker; terminals keep running.",
                "重启此会话的 Server 和 Worker；终端保持运行。",
            ),
            HelpTopic::Command(CommandPath::ServerConnect) => (
                "Relay a Client connection over standard input and output.",
                "通过标准输入和输出转发一条 Client 连接。",
            ),
            HelpTopic::Family(Family::Session) => (
                "Create, find and reconnect to named local sessions.",
                "创建、查找和重新连接命名的本地会话。",
            ),
            HelpTopic::Command(CommandPath::SessionList) => (
                "List named local terminal sessions.",
                "列出命名的本地终端会话。",
            ),
            HelpTopic::Command(CommandPath::SessionCreate) => (
                "Create a local session, empty or as a copy.",
                "创建本地会话，空白或作为副本。",
            ),
            HelpTopic::Command(CommandPath::SessionRename) => (
                "Set a local session's display name.",
                "设置本地会话的显示名称。",
            ),
            HelpTopic::Command(CommandPath::SessionAttach) => (
                "Open a named local terminal session.",
                "打开命名的本地终端会话。",
            ),
            HelpTopic::Command(CommandPath::SessionStop) => (
                "Stop a named local terminal session.",
                "停止命名的本地终端会话。",
            ),
            HelpTopic::Command(CommandPath::SessionDelete) => {
                ("Delete a stopped local session.", "删除已停止的本地会话。")
            }
            HelpTopic::Command(CommandPath::ServerUpdateAgentManifests) => (
                "Download and apply Agent detection rules.",
                "下载并应用 Agent 识别规则。",
            ),
            HelpTopic::Command(CommandPath::ConfigReload) => (
                "Reload the running session's configuration.",
                "重新加载会话配置。",
            ),
            HelpTopic::Family(Family::TerminalTitle) => (
                "Set or clear the foreground Client's window title.",
                "设置或清除前台客户端的窗口标题。",
            ),
            HelpTopic::Command(CommandPath::TerminalTitleSet) => (
                "Set the foreground Client's window title: the TUI's terminal window or the Desktop window.",
                "设置前台客户端的窗口标题：TUI 所在的终端窗口或桌面端窗口。",
            ),
            HelpTopic::Command(CommandPath::TerminalTitleClear) => (
                "Return the Client window title to the configured template.",
                "将客户端窗口标题恢复为配置的模板。",
            ),
            HelpTopic::Family(Family::Plugin) => (
                "Install, configure and use plugins.",
                "安装、配置和使用插件。",
            ),
            HelpTopic::Family(Family::Command) => (
                "Find and run your configured commands.",
                "查找并运行已配置的命令。",
            ),
            HelpTopic::Family(Family::Events) => (
                "Observe events from a running session.",
                "观察运行中会话的事件。",
            ),
            HelpTopic::Command(CommandPath::EventsSubscribe) => (
                "Stream events from a running session.",
                "持续读取运行中会话的事件。",
            ),
            HelpTopic::Command(CommandPath::EventsWait) => {
                ("Wait for a matching session event.", "等待匹配的会话事件。")
            }
            HelpTopic::Command(CommandPath::CommandList) => {
                ("List configured commands.", "列出已配置的命令。")
            }
            HelpTopic::Command(CommandPath::CommandInvoke) => {
                ("Run a configured command.", "运行已配置的命令。")
            }
            HelpTopic::Family(Family::PluginAction) => {
                ("Find and invoke plugin actions.", "查找并执行插件操作。")
            }
            HelpTopic::Family(Family::PluginLog) => ("Read plugin logs.", "读取插件日志。"),
            HelpTopic::Family(Family::PluginPane) => {
                ("Open and manage plugin panels.", "打开并管理插件面板。")
            }
            HelpTopic::Command(CommandPath::PluginPaneOpen) => {
                ("Open a plugin panel.", "打开插件面板。")
            }
            HelpTopic::Family(Family::Popup) => ("Manage open popups.", "管理已打开的弹出窗口。"),
            HelpTopic::Command(CommandPath::PopupClose) => {
                ("Close an open popup.", "关闭已打开的弹出窗口。")
            }
            HelpTopic::Command(CommandPath::PluginPaneFocus) => {
                ("Focus a plugin panel.", "聚焦插件面板。")
            }
            HelpTopic::Command(CommandPath::PluginPaneClose) => {
                ("Close a plugin panel.", "关闭插件面板。")
            }
            HelpTopic::Command(CommandPath::PluginActionInvoke) => {
                ("Run a plugin action.", "运行插件操作。")
            }
            HelpTopic::Command(CommandPath::PluginLogList) => {
                ("Read a plugin's logs.", "读取插件日志。")
            }
            HelpTopic::Command(CommandPath::PluginInstall) => ("Install a plugin.", "安装插件。"),
            HelpTopic::Command(CommandPath::PluginUninstall) => {
                ("Uninstall a plugin.", "卸载插件。")
            }
            HelpTopic::Command(CommandPath::PluginUpdate) => {
                ("Update an installed plugin.", "更新已安装的插件。")
            }
            HelpTopic::Command(CommandPath::PluginLink) => {
                ("Use a local plugin directory.", "使用本地插件目录。")
            }
            HelpTopic::Command(CommandPath::PluginUnlink) => {
                ("Unlink a local plugin directory.", "解除本地插件目录关联。")
            }
            HelpTopic::Command(CommandPath::PluginEnable) => {
                ("Enable an installed plugin.", "启用已安装的插件。")
            }
            HelpTopic::Command(CommandPath::PluginDisable) => {
                ("Disable an installed plugin.", "停用已安装的插件。")
            }
            HelpTopic::Command(CommandPath::PluginList) => {
                ("List installed plugins.", "列出已安装的插件。")
            }
            HelpTopic::Command(CommandPath::PluginConfigDir) => (
                "Show a plugin's configuration directory.",
                "显示插件的配置目录。",
            ),
            HelpTopic::Command(CommandPath::PluginActionList) => {
                ("List available plugin actions.", "列出可用的插件操作。")
            }
            HelpTopic::Family(Family::Notification) => (
                "Show notifications in the terminal interface.",
                "在终端界面显示通知。",
            ),
            HelpTopic::Command(CommandPath::NotificationShow) => (
                "Show a notification in the terminal interface.",
                "在终端界面显示通知。",
            ),
            HelpTopic::Command(CommandPath::ServerAgentManifests) => (
                "Show the active Agent detection rules.",
                "显示当前 Agent 识别规则。",
            ),
            HelpTopic::Command(CommandPath::ServerReloadAgentManifests) => (
                "Reload local Agent detection rules.",
                "重新加载本地 Agent 识别规则。",
            ),
            HelpTopic::Command(CommandPath::ServerStop) => (
                "Stop the selected local session and its terminals; requires confirmation (--confirm outside release).",
                "停止所选本地会话及其终端；需要确认（正式版以外使用 --confirm）。",
            ),
        };
        match self.locale {
            Locale::EnUs => english,
            Locale::ZhCn => chinese,
        }
    }
}

/// Shared help headings and navigation copy.
#[derive(Clone, Copy)]
pub(crate) enum HelpText {
    Usage,
    QuickStart,
    Commands,
    Options,
    Arguments,
    Notes,
    Examples,
    GlobalOptions,
    Terminals,
    Agents,
    Sessions,
    Setup,
    Introduction,
    OpenTerminal,
    NewWorkspace,
    ListAgents,
    ReadGuide,
    ShowHelp,
    ShowVersion,
    ShowSkill,
    Session,
    Machine,
    Descend,
    FormatScope,
    Synopsis,
    ConfigLocation,
    Completion,
    CompletionExample,
    AgentStartExample,
    AgentElsewhereExample,
    AgentWaitExample,
    AgentSendExample,
    AgentRules,
    RepositoryListExample,
    WorktreeSetExample,
    WorktreeJoinExample,
    WorktreeSetRemoveExample,
    SessionRules,
    MachinePlacementRules,
}

impl super::CliText {
    pub(crate) const fn cli_help_text(self, text: HelpText) -> &'static str {
        let (english, chinese) = match text {
            HelpText::SessionRules => (
                "--session <name> selects a local session (default: default). Names use 1..64 ASCII letters, digits, dot, underscore or hyphen, neither start nor end with a dot, and are no Windows device name such as con or nul. Letter case does not tell sessions apart. Explicit --session overrides inherited routing and ORCHBEE_SESSION.",
                "--session <name> 选择本地会话，默认 default。名称为 1..64 个 ASCII 字母、数字、点、下划线或连字符，不以点开头或结尾，也不能是 con、nul 等 Windows 设备名。只差大小写的名称指同一会话。显式 --session 覆盖继承的路由和 ORCHBEE_SESSION。",
            ),
            HelpText::MachinePlacementRules => (
                "Use orchbee --machine <name-or-id> <command> to run what workspace create, tab create, panel split, panel create-terminal --child or agent start makes on a saved remote machine, in this computer's session; --machine local runs it on this computer. With workspace list, tab list, panel list or terminal list it lists only what runs on that machine, connected or not. With browser open the page runs there and loads that machine's localhost. Other commands take only --machine local. --cwd names a path on that machine: an absolute path there, or home, and ~ for workspace create, for its home folder; current and relative paths name this computer's folders and are refused. Duplicate names, and for a creation disabled machines and connection kinds this version does not support, are refused.",
                "使用 orchbee --machine <name-or-id> <command>，让 workspace create、tab create、panel split、panel create-terminal --child 或 agent start 新建的终端在已保存的远程机器上运行，仍属于这台电脑的会话；--machine local 表示在这台电脑上运行。用于 workspace list、tab list、panel list 或 terminal list 时，只列出运行在那台机器上的内容，无论它是否已连接。用于 browser open 时，网页在那台机器上运行，加载那台机器的 localhost。其他命令只接受 --machine local。--cwd 指那台机器上的路径：那台机器上的绝对路径，或表示它主目录的 home（workspace create 也可用 ~）；current 和相对路径指这台电脑上的文件夹，会被拒绝。拒绝重名；新建时还拒绝已停用的机器和此版本不支持的连接方式。",
            ),
            HelpText::Usage => ("Usage", "用法"),
            HelpText::QuickStart => ("Quick start", "快速开始"),
            HelpText::Commands => ("Commands", "命令"),
            HelpText::Options => ("Options", "选项"),
            HelpText::Arguments => ("Arguments", "参数"),
            HelpText::Notes => ("Details and constraints", "说明与限制"),
            HelpText::Examples if cfg!(windows) => ("Examples (PowerShell)", "示例（PowerShell）"),
            HelpText::Examples => ("Examples (zsh, bash)", "示例（zsh、bash）"),

            HelpText::GlobalOptions => ("Global options", "全局选项"),
            HelpText::Terminals => ("Terminals and layout", "终端与布局"),
            HelpText::Agents => ("Agents and workflows", "Agent 与工作流程"),
            HelpText::Sessions => ("Sessions and connections", "会话与连接"),
            HelpText::Setup => ("Setup", "设置"),
            HelpText::Introduction => (
                "Orchestrate all your AI Agents in one space.",
                "所有 AI Agent，一处编排。",
            ),
            HelpText::OpenTerminal => ("Open the terminal interface.", "打开终端界面。"),
            HelpText::NewWorkspace => (
                "Create a workspace and its first terminal.",
                "创建工作区及其首个终端。",
            ),
            HelpText::ListAgents => ("See your active Agents.", "查看正在运行的 Agent。"),
            HelpText::ReadGuide => (
                "For an AI Agent: the one page to read first.",
                "给 AI Agent：先读这一页。",
            ),
            HelpText::ShowHelp => ("Show this help and exit.", "显示本帮助后退出。"),
            HelpText::ShowVersion => ("Print the installed version.", "显示已安装的版本。"),
            HelpText::ShowSkill => (
                "Print the guide for AI Agents: its first page, or one topic.",
                "显示给 AI Agent 的指南：第一页，或一个主题。",
            ),
            HelpText::Session => (
                "Select a local Orchbee session; default: default.",
                "选择本地 Orchbee 会话；默认 default。",
            ),
            HelpText::Machine => ("Select a saved SSH machine.", "选择已保存的 SSH 机器。"),
            HelpText::Descend => (
                "Use orchbee <command> -h or orchbee help <command> for details.",
                "使用 orchbee <command> -h 或 orchbee help <command> 查看详情。",
            ),
            HelpText::Synopsis => ("Synopsis", "语法概要"),
            HelpText::FormatScope => (
                "Use --format text|json where supported; see each command for its output form.",
                "支持时可使用 --format text|json；输出形式见具体命令帮助。",
            ),
            HelpText::ConfigLocation => (
                "Configuration: {config-file}. ORCHBEE_HOME moves the whole data folder; ORCHBEE_CONFIG_FILE moves only the configuration file. Use orchbee config check to inspect it and orchbee doctor to check the whole installation.",
                "配置：{config-file}。ORCHBEE_HOME 移动整个数据文件夹；ORCHBEE_CONFIG_FILE 只移动配置文件。使用 orchbee config check 检查配置，使用 orchbee doctor 检查整个安装。",
            ),
            HelpText::Completion => (
                "Print a shell completion script to stdout. Nothing is installed and no user files are changed.",
                "向标准输出打印 Shell 补全脚本；不安装内容，不更改用户文件。",
            ),
            HelpText::CompletionExample if cfg!(windows) => (
                "Print the PowerShell completion script.",
                "输出 PowerShell 补全脚本。",
            ),
            HelpText::CompletionExample => {
                ("Print the zsh completion script.", "输出 zsh 补全脚本。")
            }
            HelpText::AgentStartExample => (
                "Start an Agent, name it and give it its first task.",
                "启动一个 Agent，给它名字和第一个任务。",
            ),
            HelpText::AgentElsewhereExample => (
                "The same on another computer; orchbee machine list shows them.",
                "同上，但在另一台电脑上；orchbee machine list 会列出它们。",
            ),
            HelpText::AgentWaitExample => (
                "Wait until both have finished or one asks something, then show what each said.",
                "等到两个都完成或其中一个提问，然后显示各自说了什么。",
            ),
            HelpText::AgentSendExample => (
                "Write to an Agent, also while it works. Its answer comes to your own terminal.",
                "给一个 Agent 写消息，它正在工作时也可以。回答会送到你自己的终端。",
            ),
            HelpText::RepositoryListExample => (
                "See the repositories in reach, by the names --repository takes.",
                "查看能用到的仓库，--repository 用的就是这些名字。",
            ),
            HelpText::WorktreeSetExample => (
                "Start one branch in two repositories, in one folder and one workspace.",
                "在两个仓库中开始同一个分支，放在同一个文件夹和工作区里。",
            ),
            HelpText::WorktreeJoinExample => (
                "Add a third repository to that workspace, on the same branch.",
                "给这个工作区加上第三个仓库，使用同一个分支。",
            ),
            HelpText::WorktreeSetRemoveExample => (
                "Once the work is merged, remove the worktrees and their branches.",
                "改动合入后，移除这些 worktree 及其分支。",
            ),
            HelpText::AgentRules => (
                "A new Agent opens in a Tab beside yours. It knows nothing of your conversation, so its task has to say what to do, where, and what to answer. 'agent wait' replaces polling and can be run again when something cut it off. Agents can write to each other too: tell each one the other's name. 'orchbee --skill' has all of this on one page.",
                "新的 Agent 在你旁边的标签页中打开。它不了解你们的对话，所以任务里要写明做什么、在哪里做、回答什么。'agent wait' 代替轮询，被打断后可以再次运行。Agent 之间也能互相写消息：把对方的名字告诉它们。'orchbee --skill' 用一页讲清这些。",
            ),
        };
        match self.locale {
            Locale::EnUs => english,
            Locale::ZhCn => chinese,
        }
    }

    /// Where more about the command family `family` stands: its topic of the Agent guide, if it has
    /// one, and the help of each command.
    pub(crate) fn cli_help_reference(self, family: &str) -> String {
        let topic = GuideTopic::about(family)
            .map(|topic| format!(" {}", topic.as_str()))
            .unwrap_or_default();
        match self.locale {
            Locale::EnUs => {
                format!("Guide: orchbee --skill{topic}. Command help: orchbee help <command>.")
            }
            Locale::ZhCn => {
                format!("指南：orchbee --skill{topic}。命令帮助：orchbee help <command>。")
            }
        }
    }

    pub(crate) fn cli_help_next(self, path: &str) -> String {
        match self.locale {
            Locale::EnUs => format!("Use orchbee {path} <command> -h for arguments and examples."),
            Locale::ZhCn => format!("使用 orchbee {path} <command> -h 查看参数和示例。"),
        }
    }

    pub(crate) fn cli_help_alias(self, path: &str) -> String {
        match self.locale {
            Locale::EnUs => format!("Alias for {path}."),
            Locale::ZhCn => format!("等同于 {path}。"),
        }
    }
}
