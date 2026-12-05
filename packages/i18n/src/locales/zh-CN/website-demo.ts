import type { WebsiteDemoMessageId } from '../en-US';

export const zhCNWebsiteDemoMessages = {
	'website.demo.failure.title': '演示已停止',
	'website.demo.failure.description': '页面出了点问题。重新加载即可重新开始演示。',
	'website.demo.failure.reload': '重新加载',
	'website.demo.shell.hint': '这是一个演示用的 Shell。输入 help 查看它能运行的命令。',
	'website.demo.shell.help.title': '这个演示 Shell 能运行这些命令：',
	'website.demo.shell.help.agents': '在这个终端里启动对应的智能体',
	'website.demo.shell.help.list': '列出这个会话里的智能体',
	'website.demo.shell.help.start': '在右侧新面板中启动智能体',
	'website.demo.shell.help.child': '在这个面板的子终端中启动智能体',
	'website.demo.shell.help.files': '查看项目里的文件',
	'website.demo.cli.usage': '用法：orchbee [命令]',
	'website.demo.cli.commands': '这个演示能运行的命令：',
	'website.demo.cli.command.agentList': '列出这个会话里的智能体',
	'website.demo.cli.command.agentStart':
		'在新标签页中启动智能体；加 --split right 或 --split down 则在当前面板旁边启动，加 --child 则在子终端中启动',
	'website.demo.cli.command.agentPrompt': '向某个面板里的智能体发送提示词',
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
	'website.demo.cli.started.newTab': '智能体已在新标签页（面板 {panel}）中就绪，会话 {session}。',
	'website.demo.cli.started.splitRight':
		'智能体已在右侧新面板（面板 {panel}）中就绪，会话 {session}。',
	'website.demo.cli.started.splitDown':
		'智能体已在下方新面板（面板 {panel}）中就绪，会话 {session}。',
	'website.demo.cli.started.child':
		'智能体已在面板 {panel} 的新子终端（终端 {terminal}）中就绪，会话 {session}。',
	'website.demo.cli.next': '下一步：orchbee agent prompt {target} <text>',
	'website.demo.cli.sent': '已把提示词发送给面板 {panel} 里的智能体。',
	'website.demo.cli.noRoom': '智能体没有启动：这个标签页已经有四个面板了。',
	'website.demo.cli.noAgentThere':
		'{target} 里没有运行中的智能体。运行 orchbee agent list 查看句柄。',
	'website.demo.cli.unknownAgent':
		'未知的智能体“{agent}”。可选 claude、codex、gemini 或 opencode。',
	'website.demo.cli.unknownCommand':
		'这个演示不能运行“{command}”。运行 orchbee --help 查看它能运行的命令。',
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
	'website.demo.swarm.task.flakyTest': '修复不稳定的结账测试',
	'website.demo.swarm.task.pagination': '为订单 API 加分页',
	'website.demo.swarm.task.sdk': '升级支付 SDK',
	'website.demo.swarm.task.releaseNotes': '撰写发布说明',
	'website.demo.swarm.task.auth': '重构鉴权中间件',
	'website.demo.swarm.task.darkMode': '为设置页加深色模式',
	'website.demo.swarm.task.slowQuery': '分析缓慢的搜索查询',
	'website.demo.swarm.task.retry': '为 Webhook 发送加重试',
	'website.demo.swarm.task.deploy': '记录部署步骤',
	'website.demo.swarm.task.cache': '缓存商品图片',
	'website.demo.swarm.task.a11y': '修复结账页的对比度问题',
	'website.demo.swarm.task.ci': '加快 CI 流水线',
	'website.demo.swarm.task.migration': '为退款编写数据库迁移',
	'website.demo.swarm.task.rateLimit': '为登录接口加限流',
	'website.demo.swarm.task.docsSearch': '为文档站加搜索',
	'website.demo.swarm.task.onboarding': '缩短新用户引导流程',
	'website.demo.swarm.task.errors': '让结账错误提示更清楚',
	'website.demo.swarm.subtask.search': '找出旧 API 的所有调用方',
	'website.demo.swarm.subtask.tests': '运行测试并报告失败项',
	'website.demo.swarm.subtask.review': '检查改动中的错误',
	'website.demo.swarm.subtask.benchmark': '对比改动前后的性能',
	'website.demo.swarm.result.search': '找到 4 处调用，每处只需改一行。',
	'website.demo.swarm.result.tests': '跑完了全部测试，全部通过。',
	'website.demo.swarm.result.review': '改动没有问题。一个建议：给那个魔法数字起个名字。',
	'website.demo.swarm.result.benchmark': '同样的数据，新版本快了 38%。',
	'website.demo.swarm.step.reading': '先读一下相关的代码。',
	'website.demo.swarm.step.change': '找到问题了，现在开始修改。',
	'website.demo.swarm.step.subagents': '我把一部分工作交给 {count} 个子 Agent。',
	'website.demo.swarm.step.done': '完成了。测试全部通过，改动可以审查了。',
} as const satisfies Readonly<Record<WebsiteDemoMessageId, string>>;
