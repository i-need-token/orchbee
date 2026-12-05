import type { WebsiteDemoMessageId } from '../en-US';

export const zhCNWebsiteDemoMessages = {
	'website.demo.failure.title': '演示已停止',
	'website.demo.failure.description': '页面出了点问题。重新加载即可重新开始演示。',
	'website.demo.failure.reload': '重新加载',
	'website.demo.shell.hint': '这是一个演示用的 Shell。输入 help 查看它能运行的命令。',
	'website.demo.shell.help.title': '这个演示 Shell 能运行这些命令：',
	'website.demo.shell.help.agents': '在这个终端里启动对应的 Agent',
	'website.demo.shell.help.list': '列出这个会话里的 Agent',
	'website.demo.shell.help.start': '在右侧新面板中启动 Agent',
	'website.demo.shell.help.child': '在这个面板的子终端中启动 Agent',
	'website.demo.shell.help.files': '查看项目里的文件',
	'website.demo.cli.usage': '用法：orchbee [命令]',
	'website.demo.cli.commands': '这个演示能运行的命令：',
	'website.demo.cli.command.agentList': '列出这个会话里的智能体',
	'website.demo.cli.command.agentStart':
		'在新标签页中启动智能体；加 --split right 或 --split down 则在当前面板旁边启动，加 --child 则在子终端中启动',
	'website.demo.cli.command.agentPrompt': '向某个面板里的智能体发送提示词',
	'website.demo.cli.command.agentRead': '输出某个面板里的智能体当前显示的最后几行',
	'website.demo.cli.command.agentWait': '等待某个面板里的智能体空闲',
	'website.demo.cli.tui': '你看到的就是 Orchbee。在你自己的终端里，orchbee 会打开终端界面。',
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
	'website.demo.cli.started.newTab': '已在新标签页（面板 {panel}）中启动 {product}。',
	'website.demo.cli.started.splitRight': '已在右侧新面板（面板 {panel}）中启动 {product}。',
	'website.demo.cli.started.splitDown': '已在下方新面板（面板 {panel}）中启动 {product}。',
	'website.demo.cli.started.here': '已在面板 {panel} 中启动 {product}。',
	'website.demo.cli.started.child':
		'已在面板 {panel} 的新子终端（终端 {terminal}）中启动 {product}。',
	'website.demo.cli.next': '下一步：orchbee agent wait {target} --until idle',
	'website.demo.cli.noPanel': '未启动任何内容：这个终端不在任何面板中。请用 --panel 指定一个面板。',
	'website.demo.cli.ownPanel': '未启动任何内容：--here 不能在运行这条命令的面板里启动智能体。',
	'website.demo.cli.busy': '未启动任何内容：面板 {panel} 正在运行其他程序。',
	'website.demo.cli.waitMatched':
		'{handle} 命中 {conditions}（状态序号 {sequence}，用时 {elapsed}ms）',
	'website.demo.cli.sent': '已把提示词发送给面板 {panel} 里的智能体。',
	'website.demo.cli.noRoom': '智能体没有启动：这个标签页已经有四个面板了。',
	'website.demo.cli.noAgentThere':
		'{target} 里没有运行中的智能体。运行 orchbee agent list 查看句柄。',
	'website.demo.cli.unknownAgent':
		'未知的智能体“{agent}”。可选 claude、codex、gemini 或 opencode。',
	'website.demo.cli.unknownCommand':
		'这个演示不能运行“{command}”。运行 orchbee --help 查看它能运行的命令。',
	'website.demo.tui.newWorkspace': '新建工作区',
	'website.demo.tui.search': '搜索',
	'website.demo.tui.workspaces': '工作区',
	'website.demo.tui.settings': '设置',
	'website.demo.agent.reply':
		'这是演示，这里没有运行任何模型。在 Orchbee 里，这个面板就是你自己电脑上一个真实的 {product} 会话，它现在就会开始处理这个请求。',
	'website.demo.story.validate.task': '校验订单数量',
	'website.demo.story.validate.prompt': '在写入数据库之前校验订单数量',
	'website.demo.story.validate.plan':
		'这个路由收到什么数量就写入什么。我会先检查数量，不是正整数时返回 400。',
	'website.demo.story.validate.done':
		'完成了。现在订单数量必须是正整数，否则返回 400 和明确的错误信息。我还加了两个测试，都通过了。',
	'website.demo.story.docs.task': '为订单路由编写 API 文档',
	'website.demo.story.docs.prompt': '为订单路由编写 API 文档',
	'website.demo.story.docs.plan':
		'共有三个路由：列出订单、创建订单和查询单个订单。我会为每个路由写上请求和响应示例。',
	'website.demo.story.docs.done':
		'我写好了 docs/api/orders.md，包含这三个路由、它们的状态码和示例。',
	'website.demo.story.cart.task': '更新购物车布局',
	'website.demo.story.cart.prompt': '宽屏时把购物车改成两列网格',
	'website.demo.story.cart.plan':
		'购物车在任何宽度下都是单列。我会在 960 像素以上改成两列网格，手机上保持单列。',
	'website.demo.story.cart.done':
		'购物车现在在宽屏上显示两列，窄屏上显示一列。滚动商品时，汇总信息始终可见。',
	'website.demo.story.guide.task': '校对安装指南',
	'website.demo.story.guide.prompt': '校对 guide/install.md，改掉不清楚的地方',
	'website.demo.story.guide.plan':
		'有两个步骤默认你已经装好了 Node。我会写明需要的版本，并说明去哪里下载。',
	'website.demo.story.guide.done':
		'改了三处错别字，在环境要求里加上了 Node 版本，并把过长的第一步拆成了两步。',
	'website.demo.cli.worktreeOpened':
		'已关联工作区\n操作: {operation}\nWorkspace: {workspace}\n路径: {path}\n分支: {branch}\n终端: started',
	'website.demo.cli.sharedLayout': '共享布局（会话范围）',
	'website.demo.story.coordinator.prompt': '给没有测试的 48 个模块补上测试，全部通过后开一个 PR。',
	'website.demo.story.coordinator.task': '为 48 个模块补测试',
	'website.demo.story.coordinator.plan':
		'有 48 个模块没有测试，行覆盖率是 41%。我会在单独的工作树里把它们分成三组，每组交给一个 Agent。',
	'website.demo.story.coordinator.waiting':
		'三个 Agent 正在工作树里各写一组测试。我会等它们全部完成。',
	'website.demo.story.coordinator.suite': '每一组都通过了。我再在工作树里把整套测试跑一遍。',
	'website.demo.story.coordinator.commit':
		'48 个模块现在都有测试了，行覆盖率从 41% 提高到 87%。我来提交这些测试并开一个 PR。',
	'website.demo.story.coordinator.done':
		'已开 PR #214：为 48 个模块补上了测试，整套测试全部通过，行覆盖率为 87%。',
	'website.demo.story.lead.prompt':
		'为 {file} 中的 {count} 个模块编写测试：每个模块在子终端里启动一个子 Agent，所有测试通过后告诉我。',
	'website.demo.story.lead.task': '{part} 组测试',
	'website.demo.story.lead.plan': '共 {count} 个模块。我会为每个模块在子终端里启动一个子 Agent。',
	'website.demo.story.lead.waiting': '子 Agent 正在工作。我会逐个等它们完成。',
	'website.demo.story.lead.done':
		'{part} 组完成：新增 {count} 个测试文件，{tests} 个测试全部通过。',
	'website.demo.story.sub.prompt': '为 {module} 编写测试',
	'website.demo.story.sub.task': '{module} 的测试',
	'website.demo.story.sub.helper':
		'这些测试需要数据库里有数据。我会在所有测试共用的 test/helpers/db.ts 里加一个辅助函数。',
	'website.demo.story.sub.done': '为 {module} 添加了 {tests} 个测试，全部通过。',
	'website.demo.note.sideBySide': 'Claude Code 和 Gemini CLI 并排工作，各占一个面板。',
	'website.demo.note.sidebar': '边栏列出每个工作区，以及其中的 Agent 在做什么。',
	'website.demo.note.needsYou': 'shop-web 里的 opencode 需要你。边栏中它的那一行显示它在等待。',
	'website.demo.note.title': '这个网页的标签页标题也会提示，即使你正在看别的标签页。',
	'website.demo.note.approve': '打开它，直接在这里批准修改。',
	'website.demo.note.ask': '现在来个大任务：让 Claude Code 为没有测试的 48 个模块补上测试。',
	'website.demo.note.worktree':
		'Claude 新建了一个 Git 工作树，它作为新工作区打开，并和 shop-api 归入同一个项目。',
	'website.demo.note.leads':
		'它在另一个 Claude Code 旁边启动了 Codex 和 Gemini CLI：三个 Agent 各负责一组。',
	'website.demo.note.children': '每个 Agent 打开 16 个子终端，每个模块一个子 Agent。',
	'website.demo.note.subAgents':
		'边栏把全部 48 个子 Agent 列在各自的 Agent 下，从工作中一直跟到完成。',
	'website.demo.note.helper': '一个子 Agent 在修改所有测试共用的辅助函数之前，先征求你的同意。',
	'website.demo.note.leadsReport': '每个 Agent 在自己那组测试通过后汇报。',
	'website.demo.note.coverage': 'Claude 跑完整套测试：行覆盖率从 41% 提高到 87%。',
	'website.demo.note.review': '提交之前，先审查改动。',
	'website.demo.note.sourceControl': '源代码管理列出了每个新测试文件。',
	'website.demo.note.diff': '打开任意文件即可查看差异，比如所有测试共用的辅助函数。',
	'website.demo.note.approveCommit': '然后批准提交：Claude 推送分支并开一个 PR。',
	'website.demo.note.pr': '一个 PR，包含全部 48 个测试文件。',
	'website.demo.note.tui': '终端界面里也是同一个会话：在任何终端里运行 orchbee 即可。',
	'website.demo.note.cli': '每个 Agent 也都能用 orchbee 命令操作，脚本和其他 Agent 都能用。',
	'website.demo.chapter.sideBySide': '并排工作',
	'website.demo.chapter.needsYou': '需要你',
	'website.demo.chapter.fanOut': '测试分发',
	'website.demo.chapter.review': '审查',
	'website.demo.chapter.interfaces': 'TUI 与 CLI',
	'website.demo.rail.label': '演示导览',
	'website.demo.rail.play': '播放',
	'website.demo.rail.pause': '暂停',
	'website.demo.rail.chapters': '章节',
	'website.demo.rail.window': '窗口',
	'website.demo.rail.desktop': '桌面版',
	'website.demo.rail.terminal': '终端界面',
	'website.demo.rail.cli': 'CLI',
	'website.demo.rail.dark': '深色窗口',
	'website.demo.resume': '继续导览',
	'website.demo.title.waiting': '● {product} 需要你 · Orchbee',
} as const satisfies Readonly<Record<WebsiteDemoMessageId, string>>;
