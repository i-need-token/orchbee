import type { WebsiteDemoMessageId } from '../en-US';

export const zhCNWebsiteDemoMessages = {
	'website.demo.failure.title': '演示已停止',
	'website.demo.failure.description': '页面出了点问题。重新加载即可重新开始演示。',
	'website.demo.failure.reload': '重新加载',
	'website.demo.cli.header.handle': '句柄',
	'website.demo.cli.header.agent': '智能体',
	'website.demo.cli.header.name': '名称',
	'website.demo.cli.header.state': '状态',
	'website.demo.cli.header.directory': '目录',
	'website.demo.cli.state.idle': '空闲',
	'website.demo.cli.state.working': '工作中',
	'website.demo.cli.state.blocked': '受阻',
	'website.demo.cli.state.done': '完成',
	'website.demo.cli.noAgents': '这个会话里没有运行中的智能体。',
	'website.demo.cli.moreAgents': '还有更多会话；使用 --cursor {cursor} 继续',
	'website.demo.cli.started.splitRight': '已在右侧新面板（面板 {panel}）中启动 {product}。',
	'website.demo.cli.started.here': '已在面板 {panel} 中启动 {product}。',
	'website.demo.cli.started.child':
		'已在面板 {panel} 的新子终端（终端 {terminal}）中启动 {product}。',
	'website.demo.cli.next': '下一步：orchbee agent wait {target} --until idle',
	'website.demo.cli.waitMatched':
		'{handle} 命中 {conditions}（状态序号 {sequence}，用时 {elapsed}ms）',
	'website.demo.cli.noAgentThere':
		'{target} 里没有运行中的智能体。运行 orchbee agent list 查看句柄。',
	'website.demo.cli.unknownCommand':
		'这个演示不能运行“{command}”。运行 orchbee --help 查看它能运行的命令。',
	'website.demo.agent.reply':
		'这是演示，这里没有运行任何模型。在 Orchbee 里，这个面板就是你自己电脑上一个真实的 {product} 会话，它现在就会开始处理这个请求。',
	'website.demo.cli.worktreeOpened':
		'已关联工作区\n操作: {operation}\nWorkspace: {workspace}\n路径: {path}\n分支: {branch}\n终端: started',
	'website.demo.cli.sharedLayout': '共享布局（会话范围）',
	'website.demo.cli.tabCreated': '已创建标签页 "{label}"。',
	'website.demo.cli.tabRenamed': '已将该标签页重命名为 "{label}"。',
	'website.demo.cli.panelSplit': '已分裂面板。',
	'website.demo.cli.receipt.tab': '标签页',
	'website.demo.cli.receipt.panel': '面板',
	'website.demo.cli.receipt.newPanel': '新面板',
	'website.demo.cli.receipt.label': '标签',
	'website.demo.cli.receipt.direction': '方向',
	'website.demo.cli.receipt.terminal': '终端',
	'website.demo.cli.receipt.started': '已启动 ({columns}x{rows})',
	'website.demo.cli.receipt.next': '下一步：orchbee terminal list --panel {panel}',
	'website.demo.cli.terminalSent': '已发送至终端 {terminal}。',
	'website.demo.story.coordinator.prompt':
		'把运行时从 Zig 移植到 Rust：按模块拆开，每个模块交给一个子 Agent，现有测试全部通过才算完',
	'website.demo.story.coordinator.task': '把运行时移植到 Rust',
	'website.demo.story.coordinator.plan':
		'共 {modules} 个模块、{lines, number} 行 Zig 代码。我会把它们分成三组，每组交给一个 Agent，再由它为每个模块启动一个子 Agent。',
	'website.demo.story.coordinator.tabs':
		'我把这个标签页命名为“{port}”，再在旁边开一个“{build}”标签页：release 构建、整套测试、Zig 基线和基准测试，每次改动后都会重新运行。',
	'website.demo.story.coordinator.waiting': '三个 Agent 正在工作树里移植。我在后台等它们全部完成。',
	'website.demo.story.coordinator.suite':
		'三组都完成了，“{build}”标签页也已重新构建运行时，再跑了一遍整套测试。我来看看结果。',
	'website.demo.story.coordinator.commit':
		'Rust 构建通过了全部 {tests, number} 个现有测试，基准测试也与 Zig 持平。我来提交这次移植并开一个 PR。',
	'website.demo.story.tab.port': '移植',
	'website.demo.story.tab.build': '构建与测试',
	'website.demo.story.coordinator.done':
		'已开 PR #{pr}：运行时已移植到 Rust，{tests, number} 个现有测试全部通过。',
	'website.demo.story.lead.prompt':
		'把 {file} 中的 {count} 个模块移植到 Rust：每个模块在子终端里启动一个子 Agent，所有模块的现有测试都通过后告诉我。',
	'website.demo.story.lead.task': '{part} 组移植',
	'website.demo.story.lead.plan': '共 {count} 个模块。我会为每个模块在子终端里启动一个子 Agent。',
	'website.demo.story.lead.waiting': '子 Agent 正在移植。我会逐个等它们完成。',
	'website.demo.story.lead.done':
		'{part} 组完成：{count} 个模块已移植到 Rust，{tests, number} 个现有测试全部通过。',
	'website.demo.story.sub.prompt': '把 src/{module} 移植到 Rust，现有测试全部通过才算完',
	'website.demo.story.sub.task': '移植 {module}',
	'website.demo.story.sub.shared':
		'FFI 调用需要对齐的内存，而所有模块共用的内存分配器还给不了。修改 crates/bridge/src/alloc.rs 之前，我先征求你的同意。',
	'website.demo.story.sub.done': 'src/{module} 已移植：{tests, number} 个现有测试全部通过。',
	'website.demo.note.onePrompt':
		'给 Claude Code 一个提示：把约 6.8 万行的 JavaScript 运行时从 Zig 移植到 Rust。',
	'website.demo.note.leads':
		'Claude 新建了一个工作树，启动 opencode、Codex 和 Antigravity CLI 三个 Agent：三列，各负责一组。',
	'website.demo.note.children': '每个 Agent 打开 16 个子终端：48 个子 Agent，每个模块一个。',
	'website.demo.note.subAgents':
		'边栏把这 48 个子 Agent 列在各自的 Agent 下，从工作中一直跟到完成。',
	'website.demo.note.work':
		'每个子 Agent 读 Zig、写 Rust，再运行 cargo build 和该模块的现有测试，直到全部通过。几个小时的工作，这里加速播放。',
	'website.demo.note.build':
		'Claude 还开了一个“构建与测试”标签页：release 构建、整套测试、Zig 基线和基准测试，每次改动后都会重新运行。',
	'website.demo.note.needsYou': '一个子 Agent 需要你：它要修改所有模块共用的内存分配器。',
	'website.demo.note.approve': '打开它，直接在这里批准修改。',
	'website.demo.note.verified':
		'几个小时的工作之后，每一组都完成了：Rust 构建通过全部 10,864 个测试，速度与 Zig 持平。',
	'website.demo.note.sourceControl': '源代码管理列出了每个移植好的模块。',
	'website.demo.note.diff': '打开任意文件即可查看差异，比如已经移植到 Rust 的 Buffer。',
	'website.demo.note.approveCommit': '整套测试全部通过。批准提交：Claude 推送分支并开一个 PR。',
	'website.demo.note.pr': '整个移植只开一个 PR。',
	'website.demo.note.tui': '终端界面里也是同一个会话：在任何终端里运行 orchbee 即可。',
	'website.demo.note.cli': '每个 Agent 也都能用 orchbee 命令操作，脚本和其他 Agent 都能用。',
	'website.demo.chapter.onePrompt': '一个提示，48 个子 Agent',
	'website.demo.chapter.needsYou': '需要你',
	'website.demo.chapter.review': '审查与 PR',
	'website.demo.chapter.interfaces': 'TUI 与 CLI',
	'website.demo.rail.label': '演示导览',
	'website.demo.rail.play': '播放',
	'website.demo.rail.pause': '暂停',
	'website.demo.rail.chapters': '章节',
	'website.demo.rail.dark': '深色窗口',
	'website.demo.title.waiting': '● {product} 需要你 · Orchbee',
} as const satisfies Readonly<Record<WebsiteDemoMessageId, string>>;
