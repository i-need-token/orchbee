import type { WebsiteHomeMessageId } from '../en-US';

export const zhCNWebsiteHomeMessages = {
	'website.home.metaTitle': 'Orchbee — 运行和编排 AI Agent 的现代多路复用终端',
	'website.home.metaDescription':
		'并排运行 Claude Code、Codex、Antigravity CLI 等 30 多种 Agent。哪个需要你一眼就能看到，关掉窗口它们也照常运行。免费开源。',
	'website.home.title': '<lead>所有 Agent，</lead><rest>一个终端。</rest>',
	'website.home.lead':
		'并排运行 Claude Code、Codex、Antigravity CLI 等 30 多种 Agent。哪个需要你一眼就能看到；关掉窗口，它们照常运行；Agent 之间还能互相派活。',
	'website.home.facts': '免费<repo>开源</repo> · Windows · 不做遥测',
	'website.home.factsMacos': '免费<repo>开源</repo> · Windows 与 macOS · 不做遥测',
	'website.home.factsLinux': '免费<repo>开源</repo> · Windows 与 Linux · 不做遥测',
	'website.home.factsAll': '免费<repo>开源</repo> · Windows、macOS 与 Linux · 不做遥测',
	'website.home.story.label': 'Orchbee 演示',
	'website.home.story.steps': '步骤',
	'website.home.story.step': '第 {number} 步',
	'website.home.story.dark': '深色窗口',
	'website.home.story.onePrompt':
		'<b>给 Claude Code 一个提示。</b>三个 Agent 接着启动 48 个子 Agent。',
	'website.home.story.work': '<b>每个子 Agent 一个终端。</b>各自把一个模块从 Zig 移植到 Rust。',
	'website.home.story.sidebar':
		'<b>两个边栏都跟着这 48 个。</b>应用里和终端里，都列在各自的 Agent 下面。',
	'website.home.story.build': '<b>“构建与测试”标签页</b>在每次改动后重新运行构建、测试和基准测试。',
	'website.home.story.needsYou': '<b>一个子 Agent 需要你。</b>它的标签页会提示，你直接在原处批准。',
	'website.home.story.verified':
		'<b>关掉窗口，Agent 照常运行。</b>几个小时后，10,864 个测试全部通过。',
	'website.home.story.review':
		'<b>再打开它来审阅。</b>源代码管理列出每个模块，点一下即可查看差异。',
	'website.home.story.pullRequest':
		'<b>在哪个窗口批准都行。</b>Claude Code 提交、推送，并开一个 PR。',
	'website.home.story.terminalInterface':
		'<b>终端里也是同一个会话。</b>在你喜欢的任何终端里运行 orchbee 即可。',
	'website.home.story.commandLine': '<b>命令行里也一样，</b>脚本和其他 Agent 都能操作每个 Agent。',
	'website.home.palette.label': '舞台底色（预览）',
	'website.home.palette.cobalt': '钴蓝',
	'website.home.palette.sky': '天蓝',
	'website.home.palette.violet': '紫罗兰',
	'website.home.palette.sand': '暖沙',
	'website.home.palette.neutral': '中性',
	'website.home.features.label': 'Orchbee 能做什么',
	'website.home.features.states':
		'<b>一眼看出哪个 Agent 需要你。</b>每个 Agent 的状态一变，边栏立刻显示：工作中、等你处理，或已完成。',
	'website.home.features.states.window': '桌面应用的边栏',
	'website.home.features.commandLine':
		'<b>在命令行里操作每个 Agent。</b>脚本和其他 Agent 用一个命令就能启动、读取和等待 Agent。',
	'website.home.features.commandLine.window': '终端里的 `orchbee agent list`',
	'website.home.features.agents':
		'<b>带上你在用的 Agent。</b>Claude Code、Codex、Antigravity CLI 等 30 多种 Agent CLI 照原样运行。',
	'website.home.features.agents.list': 'Orchbee 能识别的 Agent CLI',
	'website.home.install.kicker': '测试版',
	'website.home.install.title': '安装',
	'website.home.install.lead':
		'Orchbee 处于测试阶段，目前支持 Windows（x86_64）；macOS 和 Linux 版本正在开发中。',
	'website.home.install.releaseNotes': '{version} · 发布说明',
	'website.home.install.app': '桌面应用、终端和 CLI',
	'website.home.install.npm': '仅终端和 CLI',
	'website.home.install.npmNote': '需要 Node.js 22 或更高版本。安装终端界面和 CLI，不含桌面应用。',
	'website.home.install.start': '启动',
	'website.home.install.startNote': '打开终端界面。也可以从开始菜单打开 Orchbee。',
	'website.home.install.leadMacos':
		'Orchbee 处于测试阶段，目前支持 Windows（x86_64）和 macOS 13 或更高版本；Linux 版本正在开发中。',
	'website.home.install.leadLinux':
		'Orchbee 处于测试阶段，目前支持 Windows（x86_64）和 Linux（x86_64 与 ARM64）；macOS 版本正在开发中。',
	'website.home.install.leadAll':
		'Orchbee 处于测试阶段，支持 Windows（x86_64）、macOS 13 或更高版本，以及 Linux（x86_64 与 ARM64）。',
	'website.home.install.platform': '平台',
	'website.home.install.tabNpm': 'npm（仅 CLI）',
	'website.home.install.startNoteMacos':
		'打开终端界面。也可以从 Windows 的开始菜单或 Mac 的“应用程序”中打开 Orchbee。',
	'website.home.install.startNoteLinux':
		'打开终端界面。也可以从 Windows 的开始菜单或 Linux 的应用程序菜单中打开 Orchbee。',
	'website.home.install.startNoteAll':
		'打开终端界面。也可以从 Windows 的开始菜单、Mac 的“应用程序”或 Linux 的应用程序菜单中打开 Orchbee。',
	'website.home.install.source': '获取源码并安装依赖',
	'website.home.install.sourceRequirements':
		'Windows（x86_64）。需要 Git、Node.js 22+、Corepack、Rust 1.97.0 和 Zig 0.16.0。',
	'website.home.install.sourceStart': '启动桌面应用',
	'website.home.install.sourceNote': '预构建版本还没发布，这里是从源码构建。',
} as const satisfies Readonly<Record<WebsiteHomeMessageId, string>>;
