//! Localized terminal query and input results, with command help; does not submit input.

use super::Locale;

pub(super) const HELP_TERMINAL_OBSERVE_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal session observe <terminal> [--cols <n>] [--rows <n>] [--timeout <ms>] [--format text|json]",
        "Observe one existing terminal as NDJSON (orchbee.terminal.stream v1).\nTarget: complete terminal ID or terminal:0x<hex>. Default viewport: 120x40;\ndimensions: 1..4096, at most 262144 cells. Crops/pads without resizing the source.\nFrames contain full safe ANSI screens encoded as base64, not raw PTY output.\nThe stream does not read stdin or acquire control. Both formats emit NDJSON.\nNo total timeout by default; --timeout: 1..86400000 ms. Ctrl+C exits 130; timeout\nexits 7. Each transport/output stall is bounded to five seconds; cleanup may\ntake two seconds. A disconnected source is a failure, not a successful exit.",
    );

pub(super) const HELP_TERMINAL_OBSERVE_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal session observe <terminal> [--cols <n>] [--rows <n>] [--timeout <ms>] [--format text|json]",
        "以 NDJSON 持续观察一个已有终端（orchbee.terminal.stream v1）。目标：完整终端 ID 或 terminal:0x<hex>。默认视口为 120x40；单边尺寸为\n1..4096，总计最多 262144 个单元格。仅裁剪或填充，不改变源终端大小。帧包含以 base64 编码的完整安全 ANSI 屏幕，不是原始 PTY 输出。不读取 stdin，也不获取控制权。两种格式均输出 NDJSON。默认没有总超时；--timeout 范围为 1..86400000 毫秒。Ctrl+C 退出码为 130，超时为 7。每次传输或输出停滞最多五秒；清理可能需要两秒。源连接断开视为失败，不会报告成功退出。",
    );

pub(super) const HELP_TERMINAL_LIST_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal list [--workspace <t> | --tab <t> | --panel <t>] [--format text|json]",
        "List every terminal bound by a Presentation, optionally only those inside\none Workspace, Tab or Panel (exact ID, selector, or label where the resource\nhas one). Unbound terminals are not visible; a binding is structural\nevidence, not proof a process is alive. Within a Tab, rows follow its\nlayout: left before right, top before bottom. Text shows each terminal's\nWorkspace handle, its Tab's handle and label, its POSITION, its Panel handle\nand its full working directory. POSITION names the Panel's side in each\nsplit, outermost first, such as right/top; - means the Panel fills its Tab.\nRun inside an Orchbee terminal, the command marks that terminal's row with *;\npartial or malformed caller metadata fails it. JSON rows carry these facts\nas caller, tabLabel and panelPosition. Text and JSON also carry the title,\nAgent and state of the first 64 when they can be observed and verified in\ntime; the listing never fails for them.",
    );

pub(super) const HELP_TERMINAL_LIST_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal list [--workspace <t> | --tab <t> | --panel <t>] [--format text|json]",
        "列出所有被 Presentation 绑定的终端，或仅列出某个工作区、标签页或面板内的终端（精确 ID、选择器，或资源支持时的 label）。未绑定终端不可见；绑定是结构证据，不是进程存活的证明。同一标签页内的行按布局排列：左在右前，上在下前。文本显示每个终端所在的工作区句柄、标签页句柄与名称、位置、面板句柄及完整工作目录。位置给出面板在每层分割中所在的一侧，由外向内，例如 右/上；- 表示面板占满整个标签页。在 Orchbee 终端内运行时，命令用 * 标出该终端所在的行；调用者元数据不完整或格式错误时命令失败。JSON 行以 caller、tabLabel 与 panelPosition 提供这些信息。文本与 JSON 还会在能及时观察并核实时包含前 64 个终端的标题、Agent 与状态；列表不会因这些信息失败。",
    );

pub(super) const HELP_TERMINAL_GET_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal get <terminal> [--format text|json]",
        "Show one bound terminal by complete typed ID or terminal:0x<hex>:\nworker id and its single boundTo location (presentation, panel, tab,\ncontext).",
    );

pub(super) const HELP_TERMINAL_GET_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal get <terminal> [--format text|json]",
        "按完整类型化 ID 或 terminal:0x<hex> 显示一个已绑定终端：worker id 及其唯一 boundTo 位置（presentation、panel、tab、context）。",
    );

pub(super) const HELP_TERMINAL_CLOSE_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal close <terminal> --confirm [--format text|json]",
        "Close one child terminal alone, selected by complete typed ID or\nterminal:0x<hex>, as its Close in Desktop or the TUI does; its Panel, the main\nterminal and the other child terminals stay. '--confirm' is required: the\nterminal closes even while its program runs. A Panel's main terminal closes\nonly with its Panel: use 'panel close'. An accepted result carries the\naccepted revision and the close request id; the session ends the terminal\nand removes it from its Panel asynchronously.",
    );

pub(super) const HELP_TERMINAL_CLOSE_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal close <terminal> --confirm [--format text|json]",
        "按完整类型化 ID 或 terminal:0x<hex> 单独关闭一个子终端，与在 Desktop 或 TUI 中关闭它相同；所在面板、主终端和其他子终端保留。'--confirm' 为必填：即使终端中的程序仍在运行也会关闭。面板的主终端只能随面板一起关闭：请使用 'panel close'。accepted 结果携带已接受修订与关闭请求 ID；会话异步结束该终端并将它从面板中移除。",
    );

pub(super) const HELP_TERMINAL_RUN_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal run (<target>|--panel <panel>) (<command>|--file <path>|--stdin) [--wait|--capture --shell posix|fish|powershell|cmd] [--timeout <ms>] [--format text|json]",
        "Targets: terminal ID / terminal:, or Panel ID / panel: / --panel. Panels select the primary terminal; children require a terminal identity. Bare IDs that name different resources refuse; use a typed handle.\nSubmit one quoted command as paste followed by Enter in one request. Target: exact ID or terminal:0x<hex>. Whitespace and newlines are preserved. Use -- before operands resembling options. Empty/extra command operands are rejected; total argv is at most 64 KiB. With --wait or --capture, --file <path> or --stdin reads the command instead: UTF-8 without its trailing line breaks, so no quoting or escaping is needed.\nWithout --wait or --capture, the five-second send budget and orchbee.terminal.send receipt report input only.\n--wait requires an idle managed shell and an empty input line: managed PowerShell on Windows, managed zsh, bash or fish on macOS and Linux. It checks readiness before submitting once and waits for this invocation's correlated completion. statusKind powershell-success is PowerShell's 0/1 status, not a native process exit code; shell-exit-status is the zsh, bash or fish exit status ($?, fish $status).\n--capture works in any shell at an empty prompt, including SSH sessions and shells without integration. --shell names the syntax at the prompt: posix (sh, bash, zsh, ksh, dash), fish, powershell (Windows PowerShell or PowerShell 7) or cmd. The run prints a begin marker, runs the command, then prints an end marker with its status, and returns the screen text between the markers. Write the command as you would type it: posix and fish receive it through eval, so a syntax error is its failure; powershell runs it as a script block in the current scope, where the first terminating error ends it with status 1; cmd takes one line; a line with if or for runs as a parenthesized block, where a ) outside quotes, also one from %VAR%, needs ^). Output is screen text: colors, trailing spaces and overwritten progress are not kept, output over 1 MiB or whose start left the terminal keeps its last part (truncated), and output is null when the command overwrote its begin marker. A command that exits the shell, waits for input or clears the screen loses its end marker or output.\nThe total timeout defaults to 30000 ms. JSON orchbee.terminal.run v1 keeps submission, completion, capture (shell, exitCode, output, truncated), failure and viewer cleanup separately. Exit 0 when the command succeeded, 1 when its status is nonzero. Text output prints the captured output on stdout and a nonzero status on stderr. On timeout or cancellation the command keeps running and JSON keeps the output so far: wait for \"[orchbee end <runId>]\" with terminal wait-output instead of running it again. Use JSON before submitting scripts that need recovery evidence. Never replay accepted, partial or unknown input. No controller, resize or focus is acquired.",
    );

pub(super) const HELP_TERMINAL_RUN_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal run (<target>|--panel <panel>) (<command>|--file <path>|--stdin) [--wait|--capture --shell posix|fish|powershell|cmd] [--timeout <ms>] [--format text|json]",
        "目标：终端 ID／terminal:，或面板 ID／panel:／--panel。面板选择主终端，子终端需终端身份。裸 ID 指向不同资源时拒绝，请使用带类型的句柄。\n一次请求发送带引号命令的 paste 和 Enter。目标为完整 ID 或 terminal:0x<hex>，保留空白和换行。操作数类似选项时使用 --。拒绝空命令和多余命令操作数，参数包最多 64 KiB。配合 --wait 或 --capture 时，可用 --file <path> 或 --stdin 读取命令：UTF-8 文本，去掉末尾换行，无需自行加引号或转义。\n未加 --wait 或 --capture 时，五秒发送预算和 orchbee.terminal.send 回执只说明输入进度。\n--wait 需要空闲的受管 Shell 及空输入行：Windows 上为受管 PowerShell，macOS 与 Linux 上为受管 zsh、bash 或 fish。发送前检查就绪，只提交一次并等待本次调用的关联完成。statusKind 为 powershell-success 时是 PowerShell 的 0/1 状态，不是原生进程退出码；为 shell-exit-status 时是 zsh、bash 或 fish 的退出状态（$?，fish 为 $status）。\n--capture 适用于停在空提示符处的任意 Shell，包括 SSH 会话和没有集成的 Shell。--shell 指明提示符处的语法：posix（sh、bash、zsh、ksh、dash）、fish、powershell（Windows PowerShell 或 PowerShell 7）或 cmd。运行时先打印开始标记，再运行命令，然后打印带状态的结束标记，并返回两个标记之间的屏幕文字。命令按平时输入的样子书写：posix 和 fish 通过 eval 接收，语法错误即为命令失败；powershell 在当前作用域作为脚本块运行，第一个终止错误会以状态 1 结束它；cmd 只接受一行；含 if 或 for 的行作为括号块运行，块中引号外的 )（包括 %VAR% 展开所得）需写成 ^)。输出是屏幕文字：不保留颜色、行尾空格和被覆盖的进度；超过 1 MiB 或开头已离开终端时只保留最后一部分（truncated）；命令覆盖了开始标记时 output 为 null。退出 Shell、等待输入或清屏的命令会丢失结束标记或输出。\n总期限默认 30000 毫秒。JSON orchbee.terminal.run v1 分别保留 submission、completion、capture（shell、exitCode、output、truncated）、failure 和 viewer 清理。命令成功时退出码为 0，状态非零时为 1。文本输出在 stdout 打印取回的输出，在 stderr 说明非零状态。超时或取消时命令仍在运行，JSON 保留已有输出：用 terminal wait-output 等待 \"[orchbee end <runId>]\"，不要再次运行。需要恢复证据的脚本应在提交前选择 JSON。不要重放已接受、部分或未知输入。不取得 controller、resize 或焦点。",
    );

pub(super) const HELP_TERMINAL_SEND_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal send (<target>|--panel <panel>) (--text <utf8> [--enter] | --key <name>... | --file <path> [--paste] [--enter] | --stdin [--paste] [--enter]) [--format text|json]",
        "Targets: terminal ID / terminal:, or Panel ID / panel: / --panel. Panels select the primary terminal; children require a terminal identity. Bare IDs that name different resources refuse; use a typed handle.\nSubmit one bounded input sequence to one bound terminal. Choose exactly one\nsource family. --text accepts up to 4096 UTF-8 bytes including an optional\ncarriage return. Repeat --key for up to 64 semantic keys; named keys include\nenter, escape, tab, backspace, delete, up, down, left, right, home, end,\npage-up, page-down, ctrl+c, ctrl+d, insert, space and f1..f25. A single\nprintable Unicode character or punctuation name (plus, semicolon, etc.)\nis also accepted. Combine ctrl/control, alt/option, shift and super/cmd/command\nwith +, for example ctrl+shift+a or super+c. Quote shell punctuation.\nThe Host encodes keys for the terminal's current keyboard mode.\n\n--file reads a regular file. --stdin accepts a redirected regular file or\npipe, including Windows pipes, and refuses interactive terminals/devices.\nFile/stdin preserves raw bytes, including non-UTF-8 data, up to 1 MiB\nincluding an optional --enter carriage return. Empty input is refused.\n--paste is valid only with --file or --stdin, limits content to 256 KiB,\nand sends bracketed paste under the terminal's mode. With --paste, --enter\nadds a separate trailing Enter record. Where an Agent reads the input and\nasks no question, --enter submits plain text of two characters or more: it\ngoes as a paste, and Enter as a key of its own. Nothing is sent until the complete\nsource is acquired and validated under the shared five-second deadline.\nWindows pipe cancellation terminates and reaps its owned reader process.\n\nThe temporary input-only attachment never takes the TUI's controller,\nviewer or resize ownership. Inspect inputStatus and cleanupStatus in the\norchbee.terminal.send JSON result independently. Partial acceptance is not\ncomplete success. When the outcome is unknown (exit 8), inspect the terminal\nbefore another action: blindly resending may type twice. No request is\nautomatically replayed.",
    );

pub(super) const HELP_TERMINAL_SEND_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal send (<target>|--panel <panel>) (--text <utf8> [--enter] | --key <name>... | --file <path> [--paste] [--enter] | --stdin [--paste] [--enter]) [--format text|json]",
        "目标：终端 ID／terminal:，或面板 ID／panel:／--panel。面板选择主终端，子终端需终端身份。裸 ID 指向不同资源时拒绝，请使用带类型的句柄。\n向一个已绑定终端提交一组有界输入。必须恰好选择一种来源。\n--text 接受不超过 4096 字节的 UTF-8 文字，含可选附加回车。重复 --key 可发送最多 64 个语义按键；具名按键包括 enter、escape、tab、\nbackspace、delete、up、down、left、right、home、end、page-up、\npage-down、ctrl+c、ctrl+d、insert、space 和 f1..f25。也接受单个可打印 Unicode 字符或 plus、semicolon 等标点名称。用 + 组合\nctrl/control、alt/option、shift、super/cmd/command，例如 ctrl+shift+a\n或 super+c；Shell 标点请加引号。由 Host 按终端当前键盘模式编码。\n\n--file 读取普通文件。--stdin 接受重定向普通文件或管道，包括 Windows\n管道，拒绝交互终端和设备。文件/stdin 原样保留字节，含非 UTF-8 数据，连同 --enter 的可选回车上限为 1 MiB。空输入被拒绝。\n--paste 仅用于 --file 或 --stdin，内容上限 256 KiB，按终端模式发送\nbracketed paste。此时 --enter 附加独立的尾随 Enter 记录。终端中的 Agent 读取输入且没有在提问时，--enter 会真正提交两个字符以上的纯文本：文字按粘贴发送，Enter 作为单独的按键。来源在共用五秒期限内完整读取并校验后才发送任何内容。\nWindows 管道取消时会终止并回收所属读取进程。\n\n临时仅输入附属通道不获取 TUI 的 controller、viewer 或 resize 所有权。分别检查 orchbee.terminal.send JSON 结果的 inputStatus 与 cleanupStatus。部分接受不等于全部成功。结果未知（退出码 8）时，采取下一步操作前先检查终端：盲目重发可能输入两次。请求不会自动重放。",
    );

pub(super) const HELP_TERMINAL_CONTROL_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal session control <terminal> [--takeover] [--cols N] [--rows N] [--timeout ms] [--format text|json]",
        "Acquire exclusive input/resize control of an existing terminal and\nstream validated ANSI/base64 NDJSON frames. Default geometry 120x40.\n--takeover explicitly revokes the old controller; failed takeover may still\nrevoke it. Read stdin as UTF-8 NDJSON: terminal.input (text XOR base64 bytes),\nterminal.resize (cols,rows), terminal.scroll (direction,lines), terminal.release.\nInput records are bounded to 2 MiB; decoded input to 256 KiB. Invalid commands\nproduce rejection records without effects; input is admitted in ordered 4 KiB\nchunks. Receipts do not mean shell execution. EOF/release detaches; it never\nstops the terminal. Cancellation 130, timeout 7; no reconnect or effect replay.\nOutput stalls/exchanges are bounded to 5s, cleanup 2s. Normal-screen scroll\nuses retained history; application mouse modes and alternate screens use\nthe corresponding input. See schema orchbee.terminal.control.input.",
    );

pub(super) const HELP_TERMINAL_CONTROL_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal session control <terminal> [--takeover] [--cols N] [--rows N] [--timeout ms] [--format text|json]",
        "获取既有终端的排他输入/尺寸控制权，持续输出经过验证的\nANSI/base64 NDJSON 帧。默认尺寸120x40。--takeover 显式撤销旧控制者；接管失败也可能撤销旧权限。stdin 为 UTF-8 NDJSON：terminal.input\n（text 或 base64 bytes 二选一）、terminal.resize（cols、rows）、\nterminal.scroll（direction、lines）、terminal.release。每条记录最多2MiB，解码输入最多256KiB。无效命令返回无副作用的拒绝记录；输入按顺序分成4KiB 提交，接收回执不代表 shell 已执行。EOF/release 仅解除附着，不停止终端。取消130、超时7；不重连或重放效果。传输/输出停滞最多5秒，清理2秒。普通屏幕滚动使用历史，应用鼠标模式和备用屏幕使用对应输入。详见 schema orchbee.terminal.control.input。",
    );

pub(super) const HELP_TERMINAL_ATTACH_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal attach <terminal> [--takeover] [--timeout ms] [--mouse on|off] [--format text|json]",
        "Interactive terminal attachment. Requires terminal stdin/stdout.\nUses an existing terminal ID or terminal:0x<hex>; never starts a session or focuses\na Workbench Panel. Uses the console size and exclusive input/resize control.\n--takeover revokes the old controller and may revoke it even on failure.\nCtrl+b q detaches; Ctrl+b twice sends a literal Ctrl+b. Ctrl+C reaches\nthe application. Paste is semantic; plain page keys and wheel use history\nor the application's mouse/cursor modes. Mouse is on by default.\n--timeout is 1..86400000 ms; default unlimited, exchanges bounded to 5s, cleanup\nto 2s. No reconnect or input replay. Modes restore before diagnostics.\nOutput is an interactive screen with either --format; use terminal session\nobserve/control for NDJSON.",
    );

pub(super) const HELP_TERMINAL_ATTACH_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal attach <terminal> [--takeover] [--timeout ms] [--mouse on|off] [--format text|json]",
        "交互终端附着，需要终端 stdin/stdout。使用既有终端 ID 或\nterminal:0x<hex>，不启动会话，也不聚焦 Workbench 面板。采用控制台尺寸，取得独占输入/尺寸控制权。--takeover 撤销旧控制者；失败也可能撤销旧权限。\nCtrl+b q 脱离；连续两次 Ctrl+b 发送字面 Ctrl+b。Ctrl+C 交付应用。粘贴使用语义操作；普通翻页键和滚轮使用历史或应用鼠标/光标模式。默认启用鼠标。--timeout 为 1..86400000 毫秒，默认不限总时长；单次交换最多 5 秒、清理最多 2 秒。不重连或重放输入。输出诊断前恢复终端模式。两种 --format 均显示交互画面；NDJSON 请使用 terminal session observe/control。",
    );

pub(super) const HELP_TERMINAL_READ_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal read (<target>|--panel <panel>) [--source visible|recent|recent-unwrapped|detection] [--lines <n>] [--plain|--ansi] [--format text|json]",
        "Targets: terminal ID / terminal:, or Panel ID / panel: / --panel. Panels select the primary terminal; children require a terminal identity. Bare IDs that name different resources refuse; use a typed handle.\nRead a bound terminal through one temporary read-only viewer. Default source: recent, 80 physical rows including history and the live screen. --source visible reads the screen; recent-unwrapped joins verified soft wraps; detection reads a cursor-centered screen-height window. --lines accepts 0..4294967295 and clamps to 1000. No input, focus or resize effect. --plain emits UTF-8 and conflicts with --format json. --ansi emits styled SGR text; JSON always uses orchbee.terminal.output v1 with explicit text/ansi encoding. A later --after wait can start from the output cursor, which may be null. The cursor is not a command completion marker. Sources never silently widen after a stale sample.",
    );

pub(super) const HELP_TERMINAL_READ_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal read (<target>|--panel <panel>) [--source visible|recent|recent-unwrapped|detection] [--lines <n>] [--plain|--ansi] [--format text|json]",
        "目标：终端 ID／terminal:，或面板 ID／panel:／--panel。面板选择主终端，子终端需终端身份。裸 ID 指向不同资源时拒绝，请使用带类型的句柄。\n通过一个临时只读 viewer 读取已绑定终端。默认来源 recent，包含历史及当前屏幕的 80 个物理行。--source visible 读取屏幕；recent-unwrapped 拼接已验证软换行；detection 读取光标附近一个屏幕高度的窗口。--lines 接受 0..4294967295 并钳制到 1000。不输入、不改焦点或尺寸。--plain 输出 UTF-8，与 --format json 互斥。--ansi 输出带 SGR 样式的文本，JSON 均使用 orchbee.terminal.output v1，并明确 text/ansi 编码。可空输出游标可用于后续 --after 等待，但不表示命令完成。样本陈旧时不会悄悄扩大来源范围。",
    );

pub(super) const HELP_TERMINAL_WAIT_OUTPUT_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal wait-output (<target>|--panel <panel>) (--match <text>|--regex <pattern>) [--source visible|recent|recent-unwrapped|detection] [--lines <n>] [--after <cursor|now>] [--timeout <ms>|--forever] [--format text|json]",
        "Targets: terminal ID / terminal:, or Panel ID / panel: / --panel. Panels select the primary terminal; children require a terminal identity. Bare IDs that name different resources refuse; use a typed handle.\nWait for selected output with a 30000 ms default deadline. --timeout accepts 1..3600000 ms; --forever explicitly removes the total deadline and conflicts with --timeout. Each I/O stays bounded and Ctrl+C releases the read-only viewer. Default source: recent, 80 physical rows. --lines clamps to 1000; zero never matches. --match is a case-sensitive literal of 1..4096 UTF-8 bytes; --regex is at most 1024 bytes and compiles before connection. Existing content can match unless --after supplies a read cursor or now. Fresh waits exclude the captured boundary and prompt/input rows; reset, eviction or a lost selected window fails explicitly. No input, resize or focus change. Exit 0 on match, 7 on timeout, 130 on cancellation. JSON uses orchbee.terminal.wait-output v1 with a nullable after member.",
    );

pub(super) const HELP_TERMINAL_WAIT_OUTPUT_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee terminal wait-output (<target>|--panel <panel>) (--match <text>|--regex <pattern>) [--source visible|recent|recent-unwrapped|detection] [--lines <n>] [--after <cursor|now>] [--timeout <ms>|--forever] [--format text|json]",
        "目标：终端 ID／terminal:，或面板 ID／panel:／--panel。面板选择主终端，子终端需终端身份。裸 ID 指向不同资源时拒绝，请使用带类型的句柄。\n等待所选输出，默认总期限 30000 ms。--timeout 接受 1..3600000 毫秒；--forever 显式取消总期限，与 --timeout 互斥。每次 I/O 仍有界，Ctrl+C 释放只读 viewer。默认来源 recent、80 个物理行。--lines 钳制到 1000，零行永不匹配。--match 是区分大小写的 1..4096 UTF-8 字节字面值；--regex 最多 1024 字节，连接前编译。除非 --after 指定读取游标或 now，否则既有内容也可匹配。新输出等待排除捕获边界及提示符／输入行；重置、逐出或选定窗口丢失会明确失败。不输入、不改尺寸或焦点。匹配退出 0，超时退出 7，取消退出 130。JSON 使用 orchbee.terminal.wait-output v1，after 成员始终存在且可空。",
    );

impl super::CliText {
    pub(crate) fn cli_terminal_run_result(self, terminal: &str, completed: bool) -> String {
        // The shell a wait needs is the one the terminal's machine manages, which need not be this
        // computer's: a terminal can run on another machine.
        match (self.locale, completed) {
            (Locale::EnUs, true) => {
                format!("Command completed successfully in {terminal}.\n")
            }
            (Locale::ZhCn, true) => format!("{terminal} 中的命令已成功完成。\n"),
            (Locale::EnUs, false) => format!(
                "Command did not complete successfully in {terminal}. Submission and completion evidence requires selecting --format json before the original invocation. Never replay accepted or unknown input. Waiting requires an idle managed shell: PowerShell on Windows, zsh, bash or fish on macOS and Linux.\n"
            ),
            (Locale::ZhCn, false) => format!(
                "{terminal} 中的命令未成功完成。提交和完成证据须在原调用前选择 --format json；不要重放已接受或结果未知的输入。等待功能需要处于空闲状态的受管 Shell：Windows 上为 PowerShell，macOS 与 Linux 上为 zsh、bash 或 fish。\n"
            ),
        }
    }

    /// A run that sent nothing to `terminal`: what runs there refused the command, or `failure`
    /// came before it was reached.
    pub(crate) fn cli_terminal_run_not_sent(
        self,
        terminal: &str,
        failure: &crate::cli_outcome::Failure,
    ) -> String {
        let reason = failure
            .details
            .as_ref()
            .and_then(|details| details.get("reason"))
            .and_then(serde_json::Value::as_str);
        match (self.locale, reason) {
            (Locale::EnUs, Some("full-screen-program")) => format!(
                "Nothing was sent: a full-screen program runs in {terminal}, and a command needs a shell at an empty prompt.\n"
            ),
            (Locale::ZhCn, Some("full-screen-program")) => format!(
                "未发送任何内容：{terminal} 中正在运行全屏程序，而命令需要停在空提示符处的 Shell。\n"
            ),
            (Locale::EnUs, Some("shell-not-ready-or-unsupported")) => format!(
                "Nothing was sent: the shell in {terminal} is not at an empty prompt, or does not report when a command ends. '--capture --shell <shell>' in place of '--wait' works in any shell.\n"
            ),
            (Locale::ZhCn, Some("shell-not-ready-or-unsupported")) => format!(
                "未发送任何内容：{terminal} 中的 Shell 不在空提示符处，或不报告命令何时结束。用 '--capture --shell <shell>' 代替 '--wait' 则适用于任何 Shell。\n"
            ),
            (Locale::EnUs, _) => {
                format!(
                    "{} Nothing was sent.\n",
                    self.cli_failure(failure).trim_end()
                )
            }
            (Locale::ZhCn, _) => {
                format!("{}未发送任何内容。\n", self.cli_failure(failure).trim_end())
            }
        }
    }

    /// A captured command ended with a nonzero status; its output is already on stdout.
    pub(crate) fn cli_terminal_run_exited(self, terminal: &str, status: i32) -> String {
        match self.locale {
            Locale::EnUs => {
                format!("Command exited with status {status} in {terminal}.\n")
            }
            Locale::ZhCn => format!("{terminal} 中的命令以状态 {status} 结束。\n"),
        }
    }

    /// A finished capture whose input is still on screen without its begin marker.
    pub(crate) fn cli_terminal_run_output_unmarked(self) -> String {
        match self.locale {
            Locale::EnUs => "The command finished, but the line marking the start of its output was overwritten, so no output is shown.\n".to_owned(),
            Locale::ZhCn => "命令已结束，但标记其输出开头的那一行已被覆盖，因此不显示输出。\n".to_owned(),
        }
    }

    pub(crate) fn cli_terminal_run_output_truncated(self) -> String {
        match self.locale {
            Locale::EnUs => "Only the last part of the output is shown: it exceeded 1 MiB or its start is no longer in the terminal.\n".to_owned(),
            Locale::ZhCn => "只显示输出的最后一部分：输出超过 1 MiB，或其开头已不在终端中。\n".to_owned(),
        }
    }

    /// A capture that ended without its result; `submitted` when the whole command was accepted.
    pub(crate) fn cli_terminal_run_not_captured(
        self,
        terminal: &str,
        run_id: &str,
        submitted: bool,
    ) -> String {
        match (self.locale, submitted) {
            (Locale::EnUs, true) => format!(
                "The command was submitted to {terminal}, but the run ended before its result was captured. It may still be running: do not run it again. To keep waiting, use orchbee terminal wait-output {terminal} --match \"[orchbee end {run_id}]\" --source recent-unwrapped. Output so far requires selecting --format json before the original invocation.\n"
            ),
            (Locale::ZhCn, true) => format!(
                "命令已提交到 {terminal}，但本次运行在取回结果前结束。命令可能仍在运行，不要再次运行。如需继续等待，请使用 orchbee terminal wait-output {terminal} --match \"[orchbee end {run_id}]\" --source recent-unwrapped。已有的输出须在原调用前选择 --format json。\n"
            ),
            (Locale::EnUs, false) => format!(
                "Command output was not captured in {terminal}. Submission evidence requires selecting --format json before the original invocation. Never replay accepted or unknown input. Capturing requires a shell waiting at an empty prompt, not a full-screen program.\n"
            ),
            (Locale::ZhCn, false) => format!(
                "未能取回 {terminal} 中命令的输出。提交证据须在原调用前选择 --format json；不要重放已接受或结果未知的输入。取回输出需要 Shell 停在空的提示符处，而不是全屏程序。\n"
            ),
        }
    }

    /// A successful input submission, without claiming command completion.
    pub(crate) fn cli_send_success(self, terminal: &str) -> String {
        match self.locale {
            Locale::EnUs => format!("Sent to {terminal}.\n"),
            Locale::ZhCn => format!("已发送至 {terminal}。\n"),
        }
    }

    /// The stderr line a typed `terminal send` answer carries on a nonzero
    /// exit: what the outcome axis settled, and — whenever resending could
    /// type the same input twice — an explicit do-not-resend warning. The
    /// send envelope on stdout still reports both axes verbatim.
    pub(crate) fn cli_send_stderr(
        self,
        verdict: crate::agent_runtime::SendVerdict,
        reason: Option<&'static str>,
        cleanup_unconfirmed: bool,
    ) -> String {
        use crate::agent_runtime::SendVerdict;
        let cleanup_note = match (self.locale, cleanup_unconfirmed) {
            (_, false) => "",
            (Locale::EnUs, true) => " Release of the temporary input channel is unconfirmed.",
            (Locale::ZhCn, true) => " 临时输入通道的释放状态未确认。",
        };
        match verdict {
            SendVerdict::Quiet => String::new(),
            SendVerdict::AcceptedCleanupUnconfirmed => match self.locale {
                Locale::EnUs => {
                    "The terminal accepted the input, but release of the temporary input channel could not be confirmed. Do not resend — the input may already have taken effect.\n".to_owned()
                }
                Locale::ZhCn => {
                    "终端已接受该输入，但临时输入通道的释放无法确认。请勿重发——输入可能已生效。\n".to_owned()
                }
            },
            SendVerdict::Rejected => match self.locale {
                Locale::EnUs => format!(
                    "The local session rejected the input ({}); nothing was sent.{cleanup_note}\n",
                    reason.unwrap_or("unknown")
                ),
                Locale::ZhCn => format!(
                    "本地会话拒绝了该输入（{}）；未发送任何内容。{cleanup_note}\n",
                    reason.unwrap_or("unknown")
                ),
            },
            SendVerdict::PartialAccepted => match self.locale {
                Locale::EnUs => format!(
                    "The send stopped partway ({}): the receipt's recordsAccepted prefix was typed; the stopped record and everything after it was not sent. Do not resend the whole sequence — the accepted prefix may already have taken effect.{cleanup_note}\n",
                    reason.unwrap_or("unknown")
                ),
                Locale::ZhCn => format!(
                    "发送中途停止（{}）：回执中 recordsAccepted 前缀的输入已键入；被停下的记录及其后的内容未发送。请勿重发整个序列——已接受的前缀可能已生效。{cleanup_note}\n",
                    reason.unwrap_or("unknown")
                ),
            },
            SendVerdict::Unavailable => match self.locale {
                Locale::EnUs => format!(
                    "The input could not be submitted ({}); nothing was sent.{cleanup_note}\n",
                    reason.unwrap_or("unknown")
                ),
                Locale::ZhCn => format!(
                    "该输入未能提交（{}）；未发送任何内容。{cleanup_note}\n",
                    reason.unwrap_or("unknown")
                ),
            },
            SendVerdict::OutcomeUnknown => match self.locale {
                Locale::EnUs => format!(
                    "The send outcome is unknown: the input may or may not have reached the terminal. It was not retried — inspect the terminal before deciding whether to resend.{cleanup_note}\n"
                ),
                Locale::ZhCn => format!(
                    "发送结果未知：输入可能已到达终端，也可能未到达。未自动重试——请先检查终端，再决定是否重发。{cleanup_note}\n"
                ),
            },
        }
    }

    /// The text-output marker appended when `--lines` tailed emitted entries
    /// — rows, or logical lines under `--unwrap`. Distinct from the read
    /// budget's own truncation marker.
    #[cfg(test)]
    pub(crate) fn cli_read_tail_omitted(self, omitted: usize, logical: bool) -> String {
        match (self.locale, logical) {
            (Locale::EnUs, false) => format!("… {omitted} earlier rows not shown\n"),
            (Locale::EnUs, true) => format!("… {omitted} earlier lines not shown\n"),
            (Locale::ZhCn, false) => format!("… 未显示前 {omitted} 行\n"),
            (Locale::ZhCn, true) => format!("… 未显示前 {omitted} 个逻辑行\n"),
        }
    }

    /// The text-output marker appended when the read budget omitted frame rows.
    pub(crate) fn cli_read_truncated(self, omitted: usize) -> String {
        match self.locale {
            Locale::EnUs => format!("… {omitted} more rows truncated at the read limit\n"),
            Locale::ZhCn => format!("… 因读取上限省略了 {omitted} 行\n"),
        }
    }

    /// The text-output marker after the screen of a program that fills it, where more rows were asked
    /// for: its terminal keeps no earlier ones, but an Agent can be asked.
    pub(crate) const fn cli_read_full_screen(self, agent: bool) -> &'static str {
        match (self.locale, agent) {
            (Locale::EnUs, true) => {
                "… This Agent fills the whole screen, so its terminal keeps nothing earlier. Ask it for more with 'orchbee agent send'.\n"
            }
            (Locale::ZhCn, true) => {
                "… 这个 Agent 占用整个屏幕，终端里没有更早的内容。想知道更多，请用 'orchbee agent send' 问它。\n"
            }
            (Locale::EnUs, false) => {
                "… This program fills the whole screen, so its terminal keeps nothing earlier.\n"
            }
            (Locale::ZhCn, false) => "… 这个程序占用整个屏幕，终端里没有更早的内容。\n",
        }
    }

    pub(crate) fn cli_terminal_agent_client_view(
        self,
        client: &str,
        status: Option<&str>,
        seen: Option<bool>,
    ) -> String {
        let status = self.cli_agent_client_status(status);
        let seen = self.cli_agent_seen(seen);
        match self.locale {
            Locale::EnUs => format!("Client {client}: status {status}; seen {seen}\n"),
            Locale::ZhCn => format!("客户端 {client}：状态 {status}；已看见 {seen}\n"),
        }
    }

    pub(crate) const fn cli_terminal_list_state(
        self,
        state: crate::cli_outcome::TerminalListState,
    ) -> &'static str {
        use crate::cli_outcome::TerminalListState;
        use orchbee_workbench_protocol::PanelAgentState;
        match (self.locale, state) {
            (_, TerminalListState::Observed) => match self.locale {
                Locale::EnUs => "observed",
                Locale::ZhCn => "已观察",
            },
            (Locale::EnUs, TerminalListState::Agent(PanelAgentState::Idle)) => "idle",
            (Locale::EnUs, TerminalListState::Agent(PanelAgentState::Working)) => "working",
            (Locale::EnUs, TerminalListState::Agent(PanelAgentState::Blocked)) => "blocked",
            (Locale::EnUs, TerminalListState::Agent(PanelAgentState::Done)) => "Done",
            (Locale::EnUs, TerminalListState::Agent(PanelAgentState::Error)) => "error",
            (Locale::EnUs, TerminalListState::Agent(PanelAgentState::Unknown)) => "unknown",
            (Locale::ZhCn, TerminalListState::Agent(PanelAgentState::Idle)) => "空闲",
            (Locale::ZhCn, TerminalListState::Agent(PanelAgentState::Working)) => "工作中",
            (Locale::ZhCn, TerminalListState::Agent(PanelAgentState::Blocked)) => "受阻",
            (Locale::ZhCn, TerminalListState::Agent(PanelAgentState::Done)) => "完成",
            (Locale::ZhCn, TerminalListState::Agent(PanelAgentState::Error)) => "错误",
            (Locale::ZhCn, TerminalListState::Agent(PanelAgentState::Unknown)) => "未知",
            (Locale::EnUs, TerminalListState::Agent(PanelAgentState::Opening)) => "starting",
            (Locale::ZhCn, TerminalListState::Agent(PanelAgentState::Opening)) => "启动中",
        }
    }

    /// One side in the `terminal list` POSITION column.
    pub(crate) const fn cli_panel_side(self, side: crate::cli_outcome::PanelSide) -> &'static str {
        use crate::cli_outcome::PanelSide;
        match (self.locale, side) {
            (Locale::EnUs, PanelSide::Left) => "left",
            (Locale::EnUs, PanelSide::Right) => "right",
            (Locale::EnUs, PanelSide::Top) => "top",
            (Locale::EnUs, PanelSide::Bottom) => "bottom",
            (Locale::ZhCn, PanelSide::Left) => "左",
            (Locale::ZhCn, PanelSide::Right) => "右",
            (Locale::ZhCn, PanelSide::Top) => "上",
            (Locale::ZhCn, PanelSide::Bottom) => "下",
        }
    }

    pub(crate) const fn cli_terminal_observations_heading(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "Terminal observations: Panel / title / directory",
            Locale::ZhCn => "终端观察：面板 / 标题 / 目录",
        }
    }

    pub(crate) const fn cli_scroll_heading(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "Client scroll: Panel / state / offset / maximum / rows",
            Locale::ZhCn => "客户端滚动：面板 / 状态 / 偏移 / 最大偏移 / 行数",
        }
    }

    pub(crate) const fn cli_scroll_states(self) -> [&'static str; 7] {
        match self.locale {
            Locale::EnUs => [
                "not attached",
                "frame unavailable",
                "entering history",
                "awaiting window",
                "recovering",
                "live",
                "history",
            ],
            Locale::ZhCn => [
                "未连接",
                "帧不可用",
                "进入历史中",
                "等待窗口",
                "恢复中",
                "实时",
                "历史",
            ],
        }
    }
}
