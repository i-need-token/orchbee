//! Localized details of the commands over one Panel content: its move, focus and close.

pub(super) const HELP_CONTENT_MOVE_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee content move <content> --into-tab <tab> [--target-panel <panel>] [--direction left|right|up|down] [--format text|json]\norchbee content move <content> --new-tab [--area <area> | --workspace <workspace>] [--format text|json]\norchbee content move <content> --float [--format text|json]",
        "Move one Panel content, a terminal, a file or a page, into a Panel of its own elsewhere; its terminals keep running. Select the content by complete typed ID or @content:0x<hex>; list contents with orchbee workspace layout.\n\n--into-tab places it in a new Panel of that Tab, in any Workspace: beside --target-panel on the --direction side, which a target Panel needs; with --direction alone, beside the whole Tab on that side; with neither, at the Tab's right edge. --new-tab opens it as a new Tab at the end of its own Area of Tabs, of the Area --area names, or of the first Area of the Workspace --workspace names. --float opens it as a Tab of its Workspace's floating window.\n\nThe Panel it leaves closes, then the Tab, floating window or Workspace that leaves empty. A move that would leave it where it stands answers unchanged. No focus change; an uncertain submission is never replayed.",
    );

pub(super) const HELP_CONTENT_MOVE_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee content move <content> --into-tab <tab> [--target-panel <panel>] [--direction left|right|up|down] [--format text|json]\norchbee content move <content> --new-tab [--area <area> | --workspace <workspace>] [--format text|json]\norchbee content move <content> --float [--format text|json]",
        "将一项面板内容（终端、文件或网页）移到别处它自己的面板中；它的终端继续运行。按完整类型化 ID 或 @content:0x<hex> 选择内容；使用 orchbee workspace layout 列出内容。\n\n--into-tab 将它放进该标签页的新面板，标签页可属于任何工作区：位于 --target-panel 的 --direction 一侧，指定目标面板时必须给出方向；只给 --direction 时位于整个标签页的那一侧；两者都省略时位于标签页最右侧。--new-tab 将它作为新标签页打开，放在它所在的标签页区域、--area 指定的区域，或 --workspace 指定工作区的第一个区域的末尾。--float 将它作为标签页放进所在工作区的浮窗。\n\n它离开的面板随之关闭，因此变空的标签页、浮窗或工作区也随之关闭。移动后位置不变时回答 unchanged。不改变焦点；结果不确定的提交不会重放。",
    );

pub(super) const HELP_CONTENT_FOCUS_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee content focus <content> [--client <client-id>] [--timeout <ms>] [--format text|json]",
        "Show one Panel content in one Client and give it the keyboard where the Client can, selecting its Workspace, Tab and Panel first. Select the content by complete typed ID or @content:0x<hex>; list contents with orchbee workspace layout.\n\nWithout --client, validated metadata of the calling terminal selects the unique Client focused on it, else the unique one showing its Tab in an Area; outside a caller, exactly one current Client is required. Explicit --client ignores caller metadata. Default timeout: 30000ms (1..3600000). Success requires the observed selection and a successful draw. Interruption ends waiting only; query operation status with the reported operation ID.",
    );

pub(super) const HELP_CONTENT_FOCUS_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee content focus <content> [--client <client-id>] [--timeout <ms>] [--format text|json]",
        "在一个客户端中显示一项面板内容，并在客户端允许时把键盘交给它，先选中它所在的工作区、标签页和面板。按完整类型化 ID 或 @content:0x<hex> 选择内容；使用 orchbee workspace layout 列出内容。\n\n省略 --client 时，经校验的调用者终端信息选择聚焦于它的唯一客户端，否则选择在某个区域显示其标签页的唯一客户端；外部调用要求恰好一个当前有效客户端。显式 --client 忽略调用者信息。默认超时 30000ms（1..3600000）。成功要求观测到目标选择且成功绘制。中断仅结束等待；使用输出中的操作标识查询 operation status。",
    );

pub(super) const HELP_CONTENT_CLOSE_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee content close <content> --confirm [--format text|json]",
        "Close one Panel content, and so its Panel, selected by complete typed ID or @content:0x<hex>. '--confirm' is required.\nA file or page closes at once, answered committed. A terminal content's close is accepted, answered with the accepted revision and close request id, and its terminals end as a closed Panel's do. A file some window holds unsaved changes to is refused content-unsaved and stays open: save or discard them there first. A page that asks before it is left is refused page-unsaved: only a person can close it, in Desktop.",
    );

pub(super) const HELP_CONTENT_CLOSE_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee content close <content> --confirm [--format text|json]",
        "关闭一个由完整类型化 ID 或 @content:0x<hex> 选择的面板内容，其面板随之关闭。'--confirm' 为必填。\n文件或网页立即关闭，结果为 committed。终端内容的关闭被接受后，结果携带已接受修订与关闭请求 ID，其终端像关闭面板时一样结束。某个窗口中有未保存修改的文件会被拒绝（content-unsaved）并保持打开：请先在那里保存或放弃修改。要求离开前确认的网页会被拒绝（page-unsaved）：只有人能在桌面端关闭它。",
    );
