import type { WebsiteHomeMessageId } from '../en-US';

export const zhCNWebsiteHomeMessages = {
	'website.home.metaTitle': 'Orchbee — 所有 Agent，一处编排。',
	'website.home.metaDescription':
		'Claude Code、Codex、Antigravity CLI 等 30 多种 Agent 同时开工，还能互相调度。免费开源。',
	'website.home.title': '<lead>所有 Agent，</lead><rest>一处编排。</rest>',
	'website.home.lead':
		'Claude Code、Codex、Antigravity CLI 等 30 多种 Agent 同时开工，还能互相调度。',
	'website.home.starOnGitHub': '在 GitHub 点 Star',
	'website.home.star': 'Star',
	'website.home.facts': '免费<repo>开源</repo> · Windows · 不做遥测',
	'website.home.factsMacos': '免费<repo>开源</repo> · Windows 与 macOS · 不做遥测',
	'website.home.factsLinux': '免费<repo>开源</repo> · Windows 与 Linux · 不做遥测',
	'website.home.factsAll': '免费<repo>开源</repo> · Windows、macOS 与 Linux · 不做遥测',
	'website.home.story.label': 'Orchbee 演示',
	'website.home.story.steps': '步骤',
	'website.home.story.step': '第 {number} 步',
	'website.home.story.dark': '深色窗口',
	'website.home.story.starLead': '喜欢吗？',
	'website.home.story.onePrompt':
		'<b>给 Claude Code 一个提示。</b>三个带队的 Agent 各用一个标签页，共启动 48 个子 Agent。',
	'website.home.story.work': '<b>每个子 Agent 一个终端。</b>各自把一个模块从 Zig 移植到 Rust。',
	'website.home.story.sidebar':
		'<b>两个边栏都跟着这 48 个。</b>应用里和终端里，都列在各自的 Agent 下面。',
	'website.home.story.build': '<b>“构建与测试”标签页</b>在每次改动后重新运行构建和整套测试。',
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
	'website.home.features.label': 'Orchbee 能做什么',
	'website.home.features.orchestration':
		'<b>Agent 之间互相调度。</b>一个 Agent 启动其他 Agent，给每个分一部分工作，再等它们完成。',
	'website.home.features.orchestration.window': '桌面应用里的 Claude Code 和它启动的三个 Agent',
	'website.home.features.subAgents':
		'<b>每个子 Agent 都有自己的终端。</b>Agent 在自己面板的子终端里启动子 Agent，边栏把它们连同状态列在它下面。',
	'website.home.features.subAgents.window': '桌面应用里的 Codex 和它在子终端里启动的子 Agent',
	'website.home.features.session':
		'<b>一个会话，三种入口。</b>桌面应用、终端界面和命令行连到的是同一批 Agent。',
	'website.home.features.session.window': '桌面应用、终端界面和命令行里的同一个会话',
	'website.home.features.machines':
		'<b>你的其他电脑，同在一个会话里。</b>添加一台能通过 SSH 连上的电脑，工作区、标签页或单个终端就能在那里运行。',
	'website.home.features.machines.window': '桌面应用里这台电脑和另外两台电脑上的工作区和终端',
	'website.home.features.review':
		'<b>在桌面应用里审阅每处改动。</b>文件栏列出工作区的文件，源代码管理列出每处改动及其差异。',
	'website.home.features.review.window': '桌面应用里的差异和文件栏中的源代码管理',
	'website.home.features.search':
		'<b>Agent、工作区、操作和设置，一搜就到。</b>桌面应用和终端界面的搜索都把等你处理的 Agent 排在最前，桌面应用还能搜到文件。',
	'website.home.features.search.window': '桌面应用里的搜索，最佳匹配是等你处理的 Agent',
	'website.home.features.states': '一眼看出哪个 Agent 需要你。',
	'website.home.features.background': '关掉窗口，Agent 照常工作。',
	'website.home.features.agents': 'Claude Code、Codex 等 30 多种 Agent CLI 照原样运行。',
	'website.home.install.kicker': '测试版',
	'website.home.install.title': '安装',
	'website.home.install.lead':
		'Orchbee 处于测试阶段，目前支持 Windows（x86_64）；macOS 和 Linux 版本正在开发中。',
	'website.home.install.releaseNotes': '{version} · 发布说明',
	'website.home.install.leadMacos':
		'Orchbee 处于测试阶段，目前支持 Windows（x86_64）和 macOS 13 或更高版本；Linux 版本正在开发中。',
	'website.home.install.leadLinux':
		'Orchbee 处于测试阶段，目前支持 Windows（x86_64）和 Linux（x86_64 与 ARM64）；macOS 版本正在开发中。',
	'website.home.install.leadAll':
		'Orchbee 处于测试阶段，支持 Windows（x86_64）、macOS 13 或更高版本，以及 Linux（x86_64 与 ARM64）。',
	'website.home.install.source': '获取源码并安装依赖',
	'website.home.install.sourceRequirements':
		'Windows（x86_64）。需要 Git、Node.js 22+、Corepack、Rust 1.97.0 和 Zig 0.16.0。',
	'website.home.install.sourceStart': '启动桌面应用',
	'website.home.install.sourceNote': '预构建版本还没发布，这里是从源码构建。',
} as const satisfies Readonly<Record<WebsiteHomeMessageId, string>>;
