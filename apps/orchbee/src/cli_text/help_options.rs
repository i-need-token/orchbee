//! Option value labels and purposes. Membership comes from the invocation grammar;
//! defaults and interactions that differ by command belong to its detailed copy.
use super::Locale;
use crate::invocation::CommandPath;

impl super::CliText {
    pub(crate) const fn cli_grammar_option(
        self,
        copy: (&'static str, &'static str),
    ) -> &'static str {
        match self.locale {
            Locale::EnUs => copy.0,
            Locale::ZhCn => copy.1,
        }
    }

    pub(crate) fn cli_help_option(
        self,
        path: CommandPath,
        flag: &str,
    ) -> (&'static str, &'static str) {
        let (value, english, chinese) = match (path, flag) {
            (CommandPath::WorktreeCreate, "--branch") => (
                "<name>",
                "New or existing branch; one that only a remote has is taken from there. Default: worktree/<operation-id>.",
                "新分支或已有分支；只有远端才有的分支会从远端取来。默认 worktree/<操作标识>。",
            ),
            (CommandPath::WorktreeOpen, "--branch") => (
                "<name>",
                "Branch that a checkout already has; worktree create opens any other.",
                "已在某个检出目录中检出的分支；其他分支用 worktree create 打开。",
            ),
            (CommandPath::WorktreeCreate, "--path") => (
                "<path>",
                "Folder of the new worktree; with --repository, the folder that holds them all.",
                "新 worktree 的文件夹；配合 --repository 时，是容纳所有 worktree 的文件夹。",
            ),
            (CommandPath::WorktreeRemove, "--path") => (
                "<path>",
                "Folder of a worktree that no workspace has, or the folder that holds several.",
                "没有工作区的 worktree 的文件夹，或容纳多个这样的 worktree 的文件夹。",
            ),
            (CommandPath::RepositoryList, "--match") => (
                "<text>",
                "Only branches whose name holds this text, also older ones.",
                "只列出名字包含此文本的分支，包括较旧的。",
            ),
            (CommandPath::AgentStart, "--new-tab") => (
                "",
                "Start in a new Tab of the reference Panel's Workspace; the default place.",
                "在参照面板所在工作区的新标签页中启动；默认位置。",
            ),
            (CommandPath::AgentStart, "--here") => (
                "",
                "Type the command at the reference Panel's own prompt; refused for the caller's own Panel.",
                "在参照面板自身的提示符处输入命令；不能用于调用者自己的面板。",
            ),
            (CommandPath::AgentStart, "--name") => (
                "<name>",
                "What the other Agent commands call it, and the title of its terminal: 1 to 32 letters, digits, '-', '_' or '.'.",
                "其他 Agent 命令对它的称呼，也是它终端的标题：1 到 32 个字母、数字、'-'、'_' 或 '.'。",
            ),
            (CommandPath::AgentStart, "--task") => (
                "<text>",
                "Its first message, sent once it is ready.",
                "它的第一条消息，就绪后发送。",
            ),
            (CommandPath::AgentStart, "--task-file") => (
                "<path|->",
                "Read the task from a UTF-8 file, or from standard input with -.",
                "从 UTF-8 文件读取任务；用 - 则从标准输入读取。",
            ),
            (CommandPath::AgentStart, "--wait-ready") => (
                "",
                "Return once the Agent takes a prompt; a task implies it.",
                "等到 Agent 能接收提示时才返回；带任务时自动如此。",
            ),
            (CommandPath::AgentStart, "--timeout") => (
                "<ms>",
                "Deadline of the whole start: 3001 to 300000 ms; default: 30000, or 90000 with a task.",
                "整个启动过程的时限：3001 到 300000 毫秒；默认 30000，带任务时为 90000。",
            ),
            (CommandPath::AgentSend, "--file") => (
                "<path>",
                "Read the message from a UTF-8 file instead of <text>.",
                "从 UTF-8 文件读取消息，代替 <text>。",
            ),
            (CommandPath::AgentSend, "--stdin") => (
                "",
                "Read the message from standard input instead of <text>.",
                "从标准输入读取消息，代替 <text>。",
            ),
            (CommandPath::AgentStart, "--split") => (
                "<right|down>",
                "Start in a new Panel split to the right of or below the reference Panel.",
                "在参照面板右侧或下方拆分出的新面板中启动。",
            ),
            (CommandPath::AgentStart, "--child") => (
                "",
                "Start in a new child terminal of the reference Panel.",
                "在参照面板的新子终端中启动。",
            ),
            (CommandPath::PluginPaneOpen, "--target-panel") => (
                "<id>",
                "Existing Panel used as the plugin placement target.",
                "作为插件布局目标的已有面板。",
            ),
            (CommandPath::AgentStart, "--panel") => (
                "<target>",
                "Reference Panel by its accepted ID or selector; default: the caller's own Panel.",
                "通过支持的 ID 或选择器指定参照面板；默认是调用者自己的面板。",
            ),
            (CommandPath::MachineAdd, "--label") => (
                "<text>",
                "Machine name; default: the target's host name.",
                "机器名称；默认使用目标的主机名。",
            ),
            (CommandPath::SessionCreate | CommandPath::SessionRename, "--label") => (
                "<text>",
                "Display name: 1 to 64 characters in any language.",
                "显示名称：1 到 64 个字符，可用任何语言。",
            ),
            (CommandPath::SessionCreate, "--copy") => (
                "<name>",
                "Session whose Agent settings and saved machines the new session starts with.",
                "新会话从中复制 Agent 设置和已保存机器的会话。",
            ),
            (CommandPath::WorkspaceSetMachine, "--to") => (
                "<machine>",
                "Where the workspace opens new terminals: a saved machine's ID or exact name, or local for this computer.",
                "工作区新终端要开在的机器：已保存机器的 ID 或完整名称，或用 local 表示这台电脑。",
            ),
            (CommandPath::TabSetMachine, "--to") => (
                "<machine>",
                "Where the tab opens new terminals: a saved machine's ID or exact name, or local for this computer.",
                "标签页新终端要开在的机器：已保存机器的 ID 或完整名称，或用 local 表示这台电脑。",
            ),
            (CommandPath::PanelSetMachine | CommandPath::TerminalSetMachine, "--to") => (
                "<machine>",
                "Where the terminal starts again: a saved machine's ID or exact name, or local for this computer.",
                "终端要重开在的机器：已保存机器的 ID 或完整名称，或用 local 表示这台电脑。",
            ),
            (CommandPath::MachineSetUpdates, "--to") => (
                "<updates>",
                "managed keeps the machine on this computer's version; manual asks before installing there.",
                "managed 让这台机器与这台电脑保持同一版本；manual 在那里安装前先询问。",
            ),
            (CommandPath::PanelSetMachine | CommandPath::TerminalSetMachine, "--confirm") => (
                "",
                "Start the terminal again, ending the processes and Agents running in it.",
                "重开终端，结束其中运行的进程和 Agent。",
            ),
            (CommandPath::WorkspaceSetMachine, "--confirm") => (
                "",
                "Move the workspace, closing it where it ran and ending its terminals.",
                "移动工作区：在原来的机器上关闭它，并结束其中的终端。",
            ),
            (CommandPath::WorkspaceSetMachine, "--dry-run") => (
                "",
                "List the terminals the move would end and which of them may be running a program, and change nothing.",
                "列出这次移动将结束的终端及其中哪些可能正在运行程序，不做任何更改。",
            ),
            (CommandPath::MachineRemove, "--confirm") => (
                "",
                "Remove the machine, ending this Session's terminals on it.",
                "移除这台机器，并结束这个会话在那里的终端。",
            ),
            (CommandPath::MachineAdd | CommandPath::MachineConnect, "--install") => (
                "",
                "When the machine has no Orchbee of this version, or an older one, install this computer's there first.",
                "那台机器上没有这个版本的 Orchbee 或版本较旧时，先把这台电脑上的装过去。",
            ),
            (CommandPath::MachineConnect, "--remember") => (
                "",
                "After a sign-in that succeeds, remember a password or key passphrase typed here in the system credential store.",
                "登录成功后，把在这里输入的密码或密钥口令记在系统的凭据存储里。",
            ),
            (CommandPath::TerminalRun, "--wait") => (
                "",
                "Wait for this command's correlated managed-shell completion.",
                "等待受管 Shell 回传本次命令的关联完成结果。",
            ),
            (CommandPath::TerminalRun, "--capture") => (
                "",
                "Run the command between text markers in any shell and return its output and status; requires --shell.",
                "在任意 Shell 中用文字标记包住命令运行，并取回它的输出和状态；需要 --shell。",
            ),
            (CommandPath::TerminalRun, "--shell") => (
                "<posix|fish|powershell|cmd>",
                "Syntax of the shell at the prompt; requires --capture.",
                "提示符处 Shell 的语法；需要 --capture。",
            ),
            (CommandPath::TerminalRun, "--file") => (
                "<path>",
                "Read the command from a UTF-8 file instead of <command>; requires --wait or --capture.",
                "从 UTF-8 文件读取命令，代替 <command>；需要 --wait 或 --capture。",
            ),
            (CommandPath::TerminalRun, "--stdin") => (
                "",
                "Read the command from standard input instead of <command>; requires --wait or --capture.",
                "从标准输入读取命令，代替 <command>；需要 --wait 或 --capture。",
            ),
            (CommandPath::TerminalRun, "--timeout") => (
                "<ms>",
                "Total deadline: 1..3600000 ms; default: 30000; requires --wait or --capture.",
                "总时限：1..3600000 毫秒；默认 30000；需要 --wait 或 --capture。",
            ),
            (CommandPath::TerminalWaitOutput, "--after") => (
                "<cursor|now>",
                "Match new complete rows after this cursor; now captures the first observation.",
                "仅匹配游标之后的新完整行；now 以第一次观测为起点。",
            ),
            (
                CommandPath::PanelLayout | CommandPath::PanelNeighbor | CommandPath::PanelEdges,
                "--timeout",
            ) => (
                "<ms>",
                "Deadline: 1..3600000 ms; default: 30000.",
                "时限：1..3600000 毫秒；默认 30000。",
            ),
            (CommandPath::OperationResume, "--timeout") => (
                "<ms>",
                "Deadline: 1..3600000 ms; default: 120000 for a Project, 1800000 for a Worktree.",
                "时限：1..3600000 毫秒；项目默认 120000，worktree 默认 1800000。",
            ),
            (
                CommandPath::CommandInvoke
                | CommandPath::PluginPaneFocus
                | CommandPath::PluginPaneClose
                | CommandPath::PopupClose,
                "--timeout",
            ) => (
                "<ms>",
                "Deadline: 1..3600000 ms; default: 30000.",
                "时限：1..3600000 毫秒；默认 30000。",
            ),
            (CommandPath::EventsSubscribe, "--timeout") => (
                "<ms>",
                "Overall deadline: 0..3600000 ms; omitted by default.",
                "总时限：0..3600000 毫秒；默认不设置。",
            ),
            (CommandPath::PanelGraphicsSet, "--spec") => (
                "<json|@file|->",
                "Graphics input: JSON, a file, or noninteractive stdin (-).",
                "图像输入：JSON、文件或非交互标准输入（-）。",
            ),
            (CommandPath::EventsWait | CommandPath::EventsSubscribe, "--source") => (
                "<source>",
                "Output scope: recent, recent-unwrapped, visible or detection.",
                "输出范围：recent、recent-unwrapped、visible 或 detection。",
            ),
            (CommandPath::TerminalAttach | CommandPath::AgentAttach, "--format") => (
                "<text|json>",
                "Accepted with either value; successful output remains interactive.",
                "两种取值均接受；成功输出始终为交互屏幕。",
            ),
            (CommandPath::TerminalObserve | CommandPath::TerminalControl, "--format") => (
                "<text|json>",
                "Accepted with either value; successful output remains NDJSON.",
                "两种取值均接受；成功输出始终为 NDJSON。",
            ),
            (CommandPath::DiagnosticsCreate, "--output") => (
                "<path>",
                "Write the diagnostic bundle, a ZIP file, to this file.",
                "将诊断包（ZIP 文件）写入此文件。",
            ),
            (CommandPath::ApiSchema | CommandPath::ApiSnapshot, "--format") => (
                "<text|json>",
                "Success always emits JSON; select json for JSON errors too.",
                "成功时始终输出 JSON；选择 json 也以 JSON 输出错误。",
            ),
            (CommandPath::PanelSplit, "--direction") => (
                "<direction>",
                "Side of the selected panel where the new panel opens.",
                "新面板在所选面板哪一侧打开。",
            ),
            (CommandPath::PanelMove, "--direction") => (
                "<direction>",
                "Side of the destination panel to place the panel on.",
                "将面板放到目标面板的哪一侧。",
            ),
            (CommandPath::ContentMove, "--into-tab") => (
                "<target>",
                "Tab, in any Workspace, that takes the content in a new Panel.",
                "以新面板接收该内容的标签页，可属于任何工作区。",
            ),
            (CommandPath::ContentMove, "--target-panel") => (
                "<panel>",
                "Panel of that Tab the new Panel opens beside; needs --direction.",
                "新面板在该标签页中紧邻的面板；需要 --direction。",
            ),
            (CommandPath::ContentMove, "--direction") => (
                "<direction>",
                "Side of the target Panel, or of the whole Tab, where the new Panel opens; default: right.",
                "新面板位于目标面板或整个标签页的哪一侧；默认 right。",
            ),
            (CommandPath::PortList, "--workspace") => (
                "<target>",
                "List only the services in this Workspace's terminals.",
                "只列出这个工作区的终端里的服务。",
            ),
            (CommandPath::PortStop, "--workspace") => (
                "<target>",
                "Stop the service of this Workspace, which may be another than your own.",
                "停止这个工作区的服务，可以不是你所在的工作区。",
            ),
            (CommandPath::PortStop, "--confirm") => (
                "",
                "Confirm that the service may be stopped.",
                "确认停止该服务。",
            ),
            (CommandPath::ProcessEnd, "--confirm") => (
                "",
                "Confirm that the process may be ended.",
                "确认结束该进程。",
            ),
            (CommandPath::ProcessList, "--workspace") => (
                "<target>",
                "List only this Workspace's terminals.",
                "只列出这个工作区的终端。",
            ),
            (CommandPath::ProcessList, "--terminal") => (
                "<terminal>",
                "List only this terminal, by its terminal: or panel: handle.",
                "只列出这个终端，用 terminal: 或 panel: 句柄指定。",
            ),
            (CommandPath::BrowserOpen, "--placement") => (
                "<beside|tab|float>",
                "Where the page opens; default: beside the caller's Panel or --panel, else a new Tab.",
                "网页打开的位置；默认放在调用方面板或 --panel 的旁边，否则新建标签页。",
            ),
            (CommandPath::BrowserOpen, "--panel") => (
                "<panel>",
                "Panel the page opens beside, or whose Tab it follows; default: the caller's own Panel.",
                "网页放在其旁边、或新标签页跟在其标签页后面的面板；默认是调用方自己的面板。",
            ),
            (CommandPath::BrowserOpen, "--area") => (
                "<area>",
                "Area of Tabs whose end takes the page's new Tab: Area ID or area:0x<hex>; only with tab.",
                "在其末尾放网页新标签页的标签页区域：区域 ID 或 area:0x<hex>；只能与 tab 一起用。",
            ),
            (CommandPath::BrowserOpen, "--workspace") => (
                "<target>",
                "Workspace whose first Area, or whose floating window, takes the page's new Tab.",
                "由其第一个区域或浮窗接收网页新标签页的工作区。",
            ),
            (CommandPath::BrowserOpen | CommandPath::BrowserSetProfile, "--profile") => (
                "<name>",
                "Browser profile whose logins the page uses, by name; Default is the default.",
                "网页使用其登录的浏览器身份名称；默认为「默认」。",
            ),
            (CommandPath::BrowserOpen, "--focus") => (
                "",
                "Move the keyboard to the page in the window --client names; by default it stays.",
                "把键盘移到 --client 所指窗口里的这个网页；默认不动。",
            ),
            (CommandPath::BrowserOpen, "--client") => (
                "<id>",
                "Desktop window for --focus, as orchbee client list prints it.",
                "--focus 所用的桌面端窗口，取 orchbee client list 输出的 ID。",
            ),
            (CommandPath::BrowserRead, "--source") => (
                "<snapshot|text|console>",
                "What to read: the elements with their references, the visible text, or the console's errors and warnings; default: snapshot.",
                "读取的内容：带引用的元素、可见文字，或控制台的错误和警告；默认 snapshot。",
            ),
            (CommandPath::BrowserNavigate | CommandPath::BrowserWait, "--timeout") => (
                "<ms>",
                "How long the page may take, 1 to 600000 ms; default: 30000.",
                "网页最多可用的时间，1–600000 毫秒；默认 30000。",
            ),
            (
                CommandPath::BrowserRead
                | CommandPath::BrowserScreenshot
                | CommandPath::BrowserSend
                | CommandPath::BrowserCdpStart
                | CommandPath::BrowserCdpClose,
                "--timeout",
            ) => (
                "<ms>",
                "How long the page may take, 1 to 600000 ms; default: 10000.",
                "网页最多可用的时间，1–600000 毫秒；默认 10000。",
            ),
            (CommandPath::BrowserScreenshot, "--output") => (
                "<file>",
                "File the PNG image is written to, on the machine this command runs on.",
                "写入 PNG 图片的文件，位于运行这条命令的机器上。",
            ),
            (CommandPath::BrowserSend, "--click") => (
                "<ref>",
                "Click the element, a reference such as e3.",
                "点击这个元素，即 e3 这样的引用。",
            ),
            (CommandPath::BrowserSend, "--fill") => (
                "<ref>",
                "Replace the text of the input with --text.",
                "把这个输入框的文字换成 --text。",
            ),
            (CommandPath::BrowserSend, "--text") => (
                "<text>",
                "Text --fill puts in the input.",
                "--fill 填进输入框的文字。",
            ),
            (CommandPath::BrowserSend, "--type") => (
                "<text>",
                "Type the text where the keyboard is, or into --element.",
                "在键盘所在的位置或 --element 里输入这段文字。",
            ),
            (CommandPath::BrowserSend, "--key") => (
                "<key>",
                "Press a key or combination, such as Enter or ControlOrMeta+a, where the keyboard is or on --element.",
                "在键盘所在的位置或 --element 上按下一个键或组合键，例如 Enter 或 ControlOrMeta+a。",
            ),
            (CommandPath::BrowserSend, "--hover") => (
                "<ref>",
                "Move the pointer over the element.",
                "把指针移到这个元素上。",
            ),
            (CommandPath::BrowserSend, "--select") => (
                "<ref>",
                "Pick the options --value names in the select.",
                "在这个下拉框里选中 --value 指定的选项。",
            ),
            (CommandPath::BrowserSend, "--value") => (
                "<value>",
                "Value or label of one option --select picks; repeat it for several.",
                "--select 选中的一个选项的值或标签；多个选项就重复给出。",
            ),
            (CommandPath::BrowserSend, "--scroll") => (
                "<up|down|left|right>",
                "Scroll the page, or --element, by most of what it shows.",
                "把网页或 --element 滚动大约一屏。",
            ),
            (CommandPath::BrowserSend, "--element") => (
                "<ref>",
                "Element --type, --key or --scroll acts on; default: where the keyboard is, or the page.",
                "--type、--key 或 --scroll 作用的元素；默认是键盘所在的位置或整个网页。",
            ),
            (CommandPath::BrowserNavigate, "--url") => (
                "<url>",
                "Address to go to, read as orchbee browser open reads it.",
                "要转到的地址，读法同 orchbee browser open。",
            ),
            (CommandPath::BrowserNavigate, "--back") => {
                ("", "Go back one page in its history.", "在历史里后退一页。")
            }
            (CommandPath::BrowserNavigate, "--forward") => (
                "",
                "Go forward one page in its history.",
                "在历史里前进一页。",
            ),
            (CommandPath::BrowserNavigate, "--reload") => {
                ("", "Load the current address again.", "重新加载当前地址。")
            }
            (CommandPath::BrowserWait, "--until") => (
                "<load|text:<text>|url:<pattern>>",
                "What to wait for: the load, text on the page, or an address the pattern matches.",
                "等待的条件：加载完成、网页上出现文字，或地址与模式匹配。",
            ),
            (CommandPath::BrowserSetMachine, "--to") => (
                "<machine>",
                "Where the page runs and loads its address again: a saved machine's ID or exact name, or local for this computer.",
                "网页要换到的运行机器，在那里重新加载地址：已保存机器的 ID 或完整名称，或用 local 表示这台电脑。",
            ),
            (CommandPath::ContentMove, "--new-tab") => (
                "",
                "Open the content as a new Tab; default: at the end of its own Area.",
                "将内容作为新标签页打开；默认放在它所在区域的末尾。",
            ),
            (CommandPath::ContentMove, "--area") => (
                "<area>",
                "Area of Tabs that takes the new Tab: Area ID or area:0x<hex>.",
                "接收新标签页的标签页区域：区域 ID 或 area:0x<hex>。",
            ),
            (CommandPath::ContentMove, "--workspace") => (
                "<target>",
                "Workspace whose first Area takes the new Tab.",
                "由其第一个区域接收新标签页的工作区。",
            ),
            (CommandPath::LayoutExport, "--workspace") => (
                "<target>",
                "Export this whole Workspace: its Areas of Tabs, floating window and File Bar.",
                "导出整个工作区：其标签页区域、浮窗和文件栏。",
            ),
            (CommandPath::ContentMove, "--float") => (
                "",
                "Open the content in its Workspace's floating window.",
                "将内容放进所在工作区的浮窗。",
            ),
            (CommandPath::ContentClose, "--confirm") => (
                "",
                "Confirm closing the content and its Panel.",
                "确认关闭该内容及其面板。",
            ),
            (CommandPath::TabMove, "--order") => (
                "<direction>",
                "Where to move the tab among its neighbors.",
                "将标签页移动到相邻标签页中的哪个位置。",
            ),
            (CommandPath::PanelFocus | CommandPath::PanelNeighbor, "--direction") => (
                "<direction>",
                "Direction of the neighboring panel.",
                "相邻面板所在的方向。",
            ),
            (CommandPath::PanelResize, "--direction") => {
                ("<direction>", "Divider edge to move.", "要移动的分隔边。")
            }
            (CommandPath::PanelSwap, "--direction") => (
                "<direction>",
                "Direction of the neighboring panel to swap with.",
                "要交换的相邻面板所在方向。",
            ),
            (CommandPath::AgentList, "--cursor") => (
                "<cursor>",
                "Continue from the cursor a previous page returned.",
                "从上一页返回的游标继续。",
            ),
            (
                CommandPath::TabList
                | CommandPath::TabCreate
                | CommandPath::PanelList
                | CommandPath::TerminalList
                | CommandPath::PanelMove,
                "--workspace",
            ) => ("<target>", "Select a workspace.", "选择工作区。"),
            (CommandPath::LaunchProfileCreate, "--name") => (
                "<name>",
                "Name of the saved launch profile.",
                "保存的启动配置名称。",
            ),
            (
                CommandPath::TerminalRead
                | CommandPath::AgentRead
                | CommandPath::TerminalWaitOutput,
                "--source",
            ) => (
                "<source>",
                "Output scope: recent, recent-unwrapped, visible or detection.",
                "输出范围：recent、recent-unwrapped、visible 或 detection。",
            ),
            (CommandPath::LayoutSetSplitRatio, "--path") => (
                "<root|0.1>",
                "Split-tree path; root selects the top-level split.",
                "分屏树路径；root 选择最上层分屏。",
            ),
            (CommandPath::CommandInvoke, "--cursor") => (
                "<ROW:COL>",
                "Terminal row and column position.",
                "终端行列位置。",
            ),
            _ => match flag {
                "--after-cursor" => (
                    "<json>",
                    "Continue after a previously returned event cursor.",
                    "从此前返回的事件游标之后继续。",
                ),
                "--after-revision" => (
                    "<revision>",
                    "Wait for a revision newer than this value.",
                    "等待比此值更新的修订。",
                ),
                "--agent" => (
                    "<name>",
                    "Agent associated with this terminal.",
                    "此终端关联的 Agent。",
                ),
                "--allow-downgrade" => (
                    "",
                    "Install even when a newer version is active.",
                    "即使当前启用的是更新的版本也安装。",
                ),
                "--amount" => (
                    "<step>",
                    "Split ratio step; default: 0.05, absolute value capped at 0.5.",
                    "分隔比例的调整步长；默认 0.05，绝对值最大为 0.5。",
                ),
                "--anchor" => (
                    "<ROW:COL>",
                    "Start of the terminal selection.",
                    "终端选区起点。",
                ),
                "--ansi" => (
                    "",
                    "Preserve terminal colors and styles in the output.",
                    "在输出中保留终端颜色与样式。",
                ),
                "--applies-to-source" => (
                    "<source>",
                    "Apply metadata only to this source.",
                    "仅将元数据应用于此来源。",
                ),
                "--arg" => (
                    "<value>",
                    "Program argument; repeat for additional arguments.",
                    "程序参数；可重复传入多个参数。",
                ),
                "--base" => (
                    "<ref>",
                    "What a new branch starts at, in each --repository that names none; default: the configured base, else HEAD.",
                    "新分支的起点，用于每个没有另写起点的 --repository；默认使用配置的起点，未配置时为 HEAD。",
                ),
                "--body" => ("<text>", "Notification body text.", "通知正文。"),
                "--branch" => ("<name>", "Git branch name.", "Git 分支名称。"),
                "--child" => (
                    "",
                    "Create a child terminal in the panel.",
                    "在面板中创建子终端。",
                ),
                "--clear" => (
                    "",
                    "Clear the saved name instead of assigning one.",
                    "清除已保存的名称。",
                ),
                "--clear-display-agent" => (
                    "",
                    "Clear the displayed Agent override.",
                    "清除显示的 Agent 覆盖值。",
                ),
                "--clear-state-labels" => {
                    ("", "Clear the custom state labels.", "清除自定义状态标签。")
                }
                "--clear-title" => ("", "Clear the title override.", "清除标题覆盖值。"),
                "--clear-token" => (
                    "<name>",
                    "Clear the named metadata token.",
                    "清除指定名称的元数据标记。",
                ),
                "--client" => (
                    "<id>",
                    "Select a connected terminal client explicitly.",
                    "显式选择已连接的终端客户端。",
                ),
                "--color" => (
                    "<color|#rrggbb>",
                    "The machine's color, a preset by name or #rrggbb; its name is shown in it.",
                    "机器的颜色，预设颜色名或 #rrggbb；机器名称以该颜色显示。",
                ),
                "--cols" => ("<n>", "Terminal width in columns.", "终端列数。"),
                "--confirm" => (
                    "",
                    "Confirm closing or removing the selected resources. Release builds refuse it on server stop, session stop, session delete and uninstall, which ask a person to type the Session name, or orchbee, instead.",
                    "确认关闭或移除所选资源。正式版的 server stop、session stop、session delete 和 uninstall 不接受此选项，改为由人输入会话名称或 orchbee。",
                ),
                "--delete-branch" => (
                    "",
                    "Also delete each checkout's local branch; one with unmerged commits needs --force.",
                    "同时删除各检出目录的本地分支；分支有未合入的提交时需要 --force。",
                ),
                "--delete-data" => (
                    "",
                    "Also delete the whole data folder: settings, Sessions and everything else.",
                    "同时删除整个数据文件夹：设置、会话及其他所有内容。",
                ),
                "--content-revision" => (
                    "<revision>",
                    "Require the expected terminal content revision.",
                    "要求终端内容修订与预期一致。",
                ),
                "--context" => (
                    "<json>",
                    "Supply action context as JSON.",
                    "以 JSON 提供操作上下文。",
                ),
                "--current" => (
                    "",
                    "Use the caller's current panel.",
                    "使用调用者的当前面板。",
                ),
                "--cursor" => (
                    "<cursor>",
                    "Continue a page or select a terminal position.",
                    "继续分页或指定终端位置。",
                ),
                "--cwd" => (
                    "<path>",
                    "Working directory or supported directory policy.",
                    "工作目录或受支持的目录策略。",
                ),
                "--detach" => (
                    "",
                    "Return the request ID without waiting for completion.",
                    "返回请求 ID，不等待操作完成。",
                ),
                "--order" => (
                    "<previous|next|first|last>",
                    "Order within the Tab list.",
                    "标签页列表内的顺序。",
                ),
                "--terminal" => (
                    "<terminal>",
                    "Select an exact primary or child terminal.",
                    "选择精确的主终端或子终端。",
                ),
                "--direction" => (
                    "<direction>",
                    "Direction for navigation, movement or splitting.",
                    "导航、移动或分屏的方向。",
                ),
                "--directory" => (
                    "<id>",
                    "Select a recorded directory by its ID.",
                    "按 ID 选择已记录的目录。",
                ),
                "--disabled" => (
                    "",
                    "Register the plugin as disabled.",
                    "注册插件并将其设为禁用。",
                ),
                "--display-agent" => ("<text>", "Agent name to display.", "要显示的 Agent 名称。"),
                "--dry-run" => (
                    "",
                    "Preview the change without writing it.",
                    "预览变更，不写入结果。",
                ),
                "--enabled" => (
                    "",
                    "Register the plugin as enabled.",
                    "注册插件并将其设为启用。",
                ),
                "--enter" => (
                    "",
                    "Send Enter after the supplied text.",
                    "在所提供文本之后发送回车。",
                ),
                "--entrypoint" => ("<id>", "Plugin entrypoint to open.", "要打开的插件入口。"),
                "--env" => (
                    "<NAME=VALUE>",
                    "Environment entry; repeat for additional entries.",
                    "环境变量；可重复设置多个条目。",
                ),
                "--event" => ("<name>", "Event kind to observe.", "要观察的事件类型。"),
                "--exec" => (
                    "<absolute-path>",
                    "Executable to launch instead of the default shell.",
                    "要启动的程序绝对路径；替代默认 Shell。",
                ),
                "--close-on-exit" => (
                    "",
                    "Close the Panel when the --exec program exits with code 0.",
                    "--exec 程序以退出码 0 结束时关闭面板。",
                ),
                "--file" => (
                    "<path>",
                    "Read input from a local file.",
                    "从本地文件读取输入。",
                ),
                "--filter" => (
                    "<json>",
                    "Typed event filter; do not mix with shorthand filters.",
                    "结构化事件筛选；不可与简写筛选混用。",
                ),
                "--focus" => (
                    "",
                    "Switch an existing client to the created resource.",
                    "让已有客户端切换到新创建的资源。",
                ),
                "--force" => (
                    "",
                    "Remove even if the checkout's uncommitted changes, or with --delete-branch its branch's unmerged commits, will be lost.",
                    "即使检出目录中未提交的改动，或配合 --delete-branch 时分支上未合入的提交会丢失，也照样移除。",
                ),
                "--forever" => (
                    "",
                    "Wait without an overall deadline.",
                    "不设置整体等待期限。",
                ),
                "--generation" => (
                    "<n>",
                    "The number status printed for the operation; resume refuses if the operation changed since.",
                    "status 为该操作显示的编号；若操作此后已变化，恢复会被拒绝。",
                ),
                "--height" => (
                    "<cells|percent%>",
                    "Popup height; applies only to popup placement.",
                    "弹出窗口高度；仅适用于 popup 布局。",
                ),
                "--id" => (
                    "<id>",
                    "The ID another Session's Project has, so both name the same Project; when this Session has it already, nothing changes.",
                    "另一个会话中该项目的 ID，使两边指同一个项目；本会话已有此 ID 时不做任何更改。",
                ),
                "--include-ended" => (
                    "",
                    "Include ended Agent sessions.",
                    "包含已结束的 Agent 会话。",
                ),
                "--end-terminal" => (
                    "",
                    "Go on when the terminal ends with it.",
                    "即使终端会随之结束也继续。",
                ),
                "--others" => (
                    "",
                    "Also list the programs that hold a port and are no service.",
                    "同时列出占用端口但不是服务的程序。",
                ),
                "--sort" => (
                    "<order>",
                    "Order by name, or by cpu, memory or time with the most first.",
                    "按名称排序，或按 CPU、内存、运行时间从多到少排序。",
                ),
                "--insert-index" => (
                    "<n>",
                    "Zero-based insertion position.",
                    "从零开始的插入位置。",
                ),
                "--into-workspace" => (
                    "<target>",
                    "Workspace with a worktree that takes the repositories beside it, on its branch.",
                    "已有 worktree 的工作区；这些仓库的 worktree 会放在它旁边，使用同一分支。",
                ),
                "--into-tab" => (
                    "<target>",
                    "Destination tab for the moved panel.",
                    "面板移入的目标标签页。",
                ),
                "--key" => (
                    "<key>",
                    "Semantic key to send; repeatable.",
                    "要发送的语义按键；可重复。",
                ),
                "--label" => (
                    "<text>",
                    "Display name. If it resembles an ID or @kind:selector, address the resource by its real ID.",
                    "显示名称。如果名称形似 ID 或 @kind:选择器，请用资源的实际 ID 作为目标。",
                ),
                "--limit" => (
                    "<n>",
                    "Maximum number of entries in this result.",
                    "本次结果的最大条目数。",
                ),
                "--lines" => (
                    "<n>",
                    "Maximum number of output lines to inspect.",
                    "要读取的最大输出行数。",
                ),
                "--match" => ("<text>", "Literal text to match.", "要匹配的文本。"),
                "--message" => (
                    "<text>",
                    "Human-readable status message.",
                    "可读的状态说明。",
                ),
                "--mouse" => (
                    "<on|off>",
                    "Mouse capture in the terminal interface; default: on.",
                    "终端界面鼠标捕获；默认 on。",
                ),
                "--new-tab" => ("", "Move into a newly created tab.", "移入新建的标签页。"),
                "--new-workspace" => (
                    "",
                    "Move into a newly created workspace.",
                    "移入新建的工作区。",
                ),
                "--no-focus" => (
                    "",
                    "Keep the client's current selection.",
                    "保持客户端当前选中项。",
                ),
                "--no-path" => (
                    "",
                    "Skip the PATH step: no launcher in bin/ and no user Path change.",
                    "跳过 PATH 步骤：不在 bin/ 放置启动器，也不修改用户 Path。",
                ),
                "--off" => ("", "Turn panel maximization off.", "关闭面板最大化。"),
                "--on" => ("", "Turn panel maximization on.", "开启面板最大化。"),
                "--output" => (
                    "<path>",
                    "Also write the prepared document to this file.",
                    "同时将生成的文档写入此文件。",
                ),
                "--panel" => (
                    "<target>",
                    "Select a panel by its accepted ID or selector.",
                    "通过支持的 ID 或选择器指定面板。",
                ),
                "--paste" => (
                    "",
                    "Send text as a bracketed paste.",
                    "以括号粘贴方式发送文本。",
                ),
                "--path" => (
                    "<path>",
                    "Filesystem path used by this command.",
                    "此命令使用的文件系统路径。",
                ),
                "--placement" => (
                    "<placement>",
                    "Plugin panel placement: tab, split, zoomed, overlay or popup.",
                    "插件面板布局：tab、split、zoomed、overlay 或 popup。",
                ),
                "--plain" => (
                    "",
                    "Export plain UTF-8 text without terminal styling.",
                    "导出不含终端样式的 UTF-8 纯文本。",
                ),
                "--plugin" => (
                    "<id>",
                    "Select the plugin that owns the action or Panel.",
                    "选择拥有该操作或面板的插件。",
                ),
                "--position" => ("<position>", "Notification placement.", "通知显示位置。"),
                "--presentation" => (
                    "<id>",
                    "Select a specific displayed terminal surface.",
                    "选择指定的终端显示画面。",
                ),
                "--profile" => (
                    "<selector>",
                    "Use a saved launch profile.",
                    "使用已保存的启动配置。",
                ),
                "--project" => (
                    "<target>",
                    "Select an existing project grouping.",
                    "选择已有的项目分组。",
                ),
                "--ratio" => ("<n>", "Desired split ratio.", "目标分屏比例。"),
                "--ref" => (
                    "<ref>",
                    "Git reference to download for plugin installation.",
                    "安装插件时要下载的 Git 引用。",
                ),
                "--regex" => (
                    "<pattern>",
                    "Regular expression to match instead of literal text.",
                    "用正则表达式代替文本匹配。",
                ),
                "--request-id" => (
                    "<id>",
                    "Explicit identity for this new request.",
                    "此次新请求的显式标识。",
                ),
                "--retry" => (
                    "",
                    "Explicitly retry an eligible retained attempt.",
                    "显式重试符合条件的保留尝试。",
                ),
                "--repository" => (
                    "<name|path>[:<base>]",
                    "Repository to make the branch in: its name in repository list or a folder in it, and what its branch starts at; repeatable.",
                    "要创建该分支的仓库：repository list 中的名字或其中的文件夹，后面可写分支的起点；可重复。",
                ),
                "--rows" => (
                    "<n>",
                    "Terminal height or requested history row count.",
                    "终端行数或请求的历史行数。",
                ),
                "--seq" => (
                    "<n>",
                    "Monotonic sequence number for this source.",
                    "此来源单调递增的序号。",
                ),
                "--machine" => (
                    "<machine>",
                    "A saved machine's name or ID, or local for the session's computer; orchbee machine list shows them.",
                    "已保存机器的名称或 ID，或用 local 表示会话所在的电脑；orchbee machine list 会列出它们。",
                ),
                "--session" => (
                    "<name>",
                    "Select the local Orchbee session; default: default.",
                    "选择本地 Orchbee 会话；默认 default。",
                ),
                "--sound" => ("<sound>", "Notification sound.", "通知声音。"),
                "--source" => (
                    "<source>",
                    "Select the input or ownership source.",
                    "选择输入来源或所属来源。",
                ),
                "--spec" => (
                    "<json>",
                    "Command specification; see the command's accepted input form.",
                    "命令定义；输入形式见本命令说明。",
                ),
                "--state" => ("<state>", "Agent state to report.", "要报告的 Agent 状态。"),
                "--state-label" => (
                    "<state=text>",
                    "Custom label for one Agent state; repeatable.",
                    "某个 Agent 状态的自定义标签；可重复。",
                ),
                "--stdin" => (
                    "",
                    "Read input from standard input.",
                    "从标准输入读取内容。",
                ),
                "--tab" => ("<target>", "Select a tab.", "选择标签页。"),
                "--tab-label" => (
                    "<text>",
                    "Name for a newly created destination tab.",
                    "新建目标标签页的名称。",
                ),
                "--takeover" => (
                    "",
                    "Explicitly take terminal control from its current owner.",
                    "显式接管当前拥有者的终端控制权。",
                ),
                "--target-panel" => (
                    "<target>",
                    "Existing panel at the destination.",
                    "目标位置的已有面板。",
                ),
                "--temporary" => (
                    "",
                    "Use a new blank Temporary browser profile, erased once its pages close.",
                    "使用新的空白临时浏览器身份，它的网页都关闭后清除。",
                ),
                "--text" => ("<text>", "Text to submit.", "要提交的文本。"),
                "--timeout" => (
                    "<ms>",
                    "Deadline in milliseconds; command defaults and bounds appear below.",
                    "毫秒时限；默认值和范围见下方说明。",
                ),
                "--title" => ("<text>", "Title to display.", "要显示的标题。"),
                "--toggle" => ("", "Toggle panel maximization.", "切换面板最大化状态。"),
                "--token" => (
                    "<name=value>",
                    "Report a named metadata token.",
                    "上报命名元数据标记。",
                ),
                "--trust-repository" => (
                    "",
                    "Trust this repository for this operation only.",
                    "仅为本次操作信任此仓库。",
                ),
                "--ttl-ms" => (
                    "<ms>",
                    "Lifetime of the reported metadata in milliseconds.",
                    "上报元数据的有效期，单位为毫秒。",
                ),
                "--until" => (
                    "<condition>",
                    "Condition that ends the wait.",
                    "结束等待的条件。",
                ),
                "--wait" => (
                    "",
                    "Wait for activity and the requested final state.",
                    "等待活动及请求的最终状态。",
                ),
                "--width" => (
                    "<cells|percent%>",
                    "Popup width; applies only to popup placement.",
                    "弹出窗口宽度；仅适用于 popup 布局。",
                ),
                "--with" => (
                    "<target>",
                    "Other panel to swap with.",
                    "要交换的另一面板。",
                ),
                "--workspace" => (
                    "<target>",
                    "Select a workspace or directory source.",
                    "选择工作区或目录来源。",
                ),
                "--worktrees" => (
                    "",
                    "Add each workspace's live Git worktree observation.",
                    "附加每个工作区的实时 Git worktree 观察结果。",
                ),
                "--yes" => (
                    "",
                    "Allow downloaded plugin code to run its build steps.",
                    "允许下载的插件代码执行构建步骤。",
                ),
                "--format" => (
                    "<text|json>",
                    "Output format; default: text.",
                    "输出格式；默认 text。",
                ),
                "--help" => ("", "Show this help and exit.", "显示本帮助后退出。"),
                _ => unreachable!("admitted help option lacks localized copy: {flag}"),
            },
        };
        (
            value,
            match self.locale {
                Locale::EnUs => english,
                Locale::ZhCn => chinese,
            },
        )
    }
}
