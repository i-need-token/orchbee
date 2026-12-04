import type { WebsiteCliMessageId } from '../en-US';

export const zhCNWebsiteCliMessages = {
	'website.cli.metaTitle': '命令行 — Orchbee',
	'website.cli.metaDescription': '人可以执行的每一项操作，Agent 都可以通过 orchbee 命令行完成。',
	'website.cli.lead': '人可以执行的每一项操作，Agent 都可以通过 <code>orchbee</code> 命令行完成。',
	'website.cli.stage.caption':
		'<b>演示</b>Orchbee 之外的一个终端，向正在运行的会话查询其中的 Agent。',
	'website.cli.collaboration.kicker': '协作',
	'website.cli.collaboration.title': 'Agent 间协作',
	'website.cli.collaboration.lead':
		'不再逐个盯着彼此孤立的终端。Agent 可以 prompt 和拉起其他 Agent、读取彼此的输出、跨终端发送命令、分派任务并协同推进；你只需在一个地方掌握全局。',
	'website.cli.collaboration.window': 'Claude Code 用 orchbee 命令启动 Codex 并向它提交 prompt',
	'website.cli.collaboration.caption':
		'<b>每一步都是一条 <code>orchbee</code> 命令。</b>左侧的 Claude Code 通过自己的 Shell 工具执行这些命令，Codex 在右侧的面板中启动。',
	'website.cli.collaboration.captionStacked':
		'<b>每一步都是一条 <code>orchbee</code> 命令。</b>上方的 Claude Code 通过自己的 Shell 工具执行这些命令，Codex 在下方的面板中启动。',
	'website.cli.collaboration.step1': '在新面板中启动 Codex。',
	'website.cli.collaboration.step2': '列出每个 Agent 的句柄，例如 <code>@panel:0x36</code>。',
	'website.cli.collaboration.step3': '把 prompt 提交给这个 Agent。',
	'website.cli.collaboration.step4': '等到这个 Agent 回到空闲状态，最多等两分钟。',
	'website.cli.collaboration.step5': '读取它的终端最近 40 行输出。',
	'website.cli.grammar.kicker': '语法',
	'website.cli.grammar.title': '所有命令一个样',
	'website.cli.grammar.lead':
		'命令族、动作、目标，然后是选项。同一个句柄在每条命令里指的都是同一个面板。',
	'website.cli.grammar.family.title': '命令族',
	'website.cli.grammar.family.body':
		'<code>agent</code>、<code>terminal</code>、<code>panel</code>、<code>tab</code>、<code>workspace</code>，以及下表中的其余各项。',
	'website.cli.grammar.action.title': '动作',
	'website.cli.grammar.action.body':
		'要做什么：<code>list</code>、<code>start</code>、<code>prompt</code>、<code>wait</code>、<code>read</code>。',
	'website.cli.grammar.target.title': '目标',
	'website.cli.grammar.target.body':
		'<code>orchbee agent list</code> 输出的句柄，或你给 Agent 起的名字。',
	'website.cli.grammar.argument.title': '参数',
	'website.cli.grammar.argument.body': '这里是要提交的 prompt。',
	'website.cli.grammar.option.title': '选项',
	'website.cli.grammar.option.body': '<code>--wait</code> 会等到 Agent 空闲、完成或需要处理。',
	'website.cli.output.kicker': '输出',
	'website.cli.output.title': '命令的输出',
	'website.cli.output.lead': '默认输出给人看的文本。点选一条命令。',
	'website.cli.output.list': '命令',
	'website.cli.output.note': '此处的 JSON 文档为节选。',
	'website.cli.highlights.title': '为脚本和 Agent 而设计',
	'website.cli.highlight.handles.title': '句柄',
	'website.cli.highlight.handles.body':
		'每个面板、标签页、工作区和项目都有一个句柄，例如 <code>@panel:0x36</code>。命令会输出句柄，也接受句柄，上一条命令的输出就是下一条命令的输入。',
	'website.cli.highlight.formats.title': '文本或 JSON',
	'website.cli.highlight.formats.body':
		'默认输出给人看的文本。在支持的命令上加 <code>--format json</code>，得到带有模式名和版本号的文档，供脚本使用。',
	'website.cli.highlight.waiting.title': '等待也是一条命令',
	'website.cli.highlight.waiting.body':
		'<code>orchbee agent wait</code> 一直等到 Agent 空闲、完成或需要处理；<code>orchbee terminal wait-output</code> 一直等到某段文本出现。不必写轮询。',
	'website.cli.highlight.machines.title': '换台机器，命令照旧',
	'website.cli.highlight.machines.body':
		'<code>orchbee machine add</code> 保存一台能通过 SSH 连上的电脑。<code>--machine</code> 在那里打开工作区、标签页或终端，<code>set-machine</code> 更换各层运行的机器，<code>machine list</code> 显示每台电脑的空闲资源。',
	'website.cli.highlight.childTerminals.title': '用句柄操作子终端',
	'website.cli.highlight.childTerminals.body':
		'<code>orchbee panel create-terminal --child</code> 在面板中打开一个子终端，<code>orchbee agent start codex --child</code> 在新的子终端中启动一个 Agent。每个子终端都有自己的句柄，例如 <code>@terminal:0x2</code>，Agent 可以向它发送提示词、读取它的输出、用 <code>orchbee terminal focus</code> 把它显示到眼前，或用 <code>orchbee terminal close</code> 单独关闭它。',
	'website.cli.highlight.sessions.title': '互不相干的会话',
	'website.cli.highlight.sessions.body':
		'<code>orchbee session create</code> 新建一个会话，有自己的设置和机器；<code>--session</code> 让任意命令作用于它。',
	'website.cli.highlight.guide.title': '内置的 Agent 指南',
	'website.cli.highlight.guide.body':
		'<code>orchbee --skill</code> 输出一份写给 Agent 的离线指南：有哪些命令、怎么用。Agent 读过它，就知道如何操作 Orchbee。',
	'website.cli.highlight.completion.title': '五种 Shell 的命令补全',
	'website.cli.highlight.completion.body':
		'<code>orchbee completion</code> 为 bash、elvish、fish、PowerShell 和 zsh 生成补全脚本。',
	'website.cli.highlight.exitCodes.title': '有含义的退出码',
	'website.cli.highlight.exitCodes.body':
		'<code>0</code> 表示成功，<code>2</code> 表示用法错误，<code>3</code> 表示目标不存在，<code>7</code> 表示超时，<code>130</code> 表示已取消。脚本可以据此分支。',
	'website.cli.families.title': '命令族',
	'website.cli.families.lead': "<code>orchbee '<'command'>' -h</code> 可查看其中任意一项的帮助。",
	'website.cli.families.terminals': '终端与布局',
	'website.cli.families.agents': '智能体与工作流程',
	'website.cli.families.sessions': '会话与连接',
	'website.cli.families.setup': '设置与集成',
	'website.cli.family.tui': '打开终端界面。',
	'website.cli.family.workspace': '创建和整理工作区。',
	'website.cli.family.tab': '创建、排列和关闭标签页。',
	'website.cli.family.panel': '拆分、排列和操作终端面板。',
	'website.cli.family.terminal': '读取终端输出并发送输入。',
	'website.cli.family.layout': '保存、恢复和调整终端布局。',
	'website.cli.family.client': '查看已连接的终端客户端。',
	'website.cli.family.agent': '查找、启动并操作 AI 智能体。',
	'website.cli.family.project': '用项目组织相关工作区。',
	'website.cli.family.worktree': '创建和管理 Git 工作树。',
	'website.cli.family.launchProfile': '管理可复用的终端启动配置。',
	'website.cli.family.command': '查找并运行已配置的命令。',
	'website.cli.family.events': '观察运行中会话的事件。',
	'website.cli.family.notification': '在终端界面显示通知。',
	'website.cli.family.status': '显示当前终端会话状态。',
	'website.cli.family.doctor': '检查 Orchbee 能否正常工作。',
	'website.cli.family.operation': '按请求 ID 查看或继续一项先前操作。',
	'website.cli.family.server': '管理会话的后台服务。',
	'website.cli.family.session': '创建、查找和重新连接命名的本地会话。',
	'website.cli.family.machine': '管理已保存的远程机器。',
	'website.cli.family.lent': '查看其他电脑在这台电脑上运行的终端。',
	'website.cli.family.config': '检查、输出和重新加载设置。',
	'website.cli.family.diagnostics': '收集诊断信息，以便在求助时发送。',
	'website.cli.family.update': '安装所在频道的最新版本。',
	'website.cli.family.uninstall': '移除已安装的 Orchbee；除非加 --delete-data，否则保留数据。',
	'website.cli.family.api': '读取快照和离线 API 定义。',
	'website.cli.family.completion': '生成 Shell 命令补全脚本。',
} as const satisfies Readonly<Record<WebsiteCliMessageId, string>>;
