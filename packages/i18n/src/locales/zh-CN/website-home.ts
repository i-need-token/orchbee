import type { WebsiteHomeMessageId } from '../en-US';

export const zhCNWebsiteHomeMessages = {
	'website.home.metaTitle': 'Orchbee — 所有 Agent，一处编排。',
	'website.home.metaDescription':
		'Claude Code、Codex、Antigravity CLI 等 30 多种 Agent 同时开工，还能互相调度。免费开源。',
	'website.home.title': '<lead>所有 Agent，</lead><rest>一处编排。</rest>',
	'website.home.lead':
		'<claude>Claude Code</claude>、<codex>Codex</codex>、<agy>Antigravity CLI</agy> 等 <more>30 多种</more> Agent 同时开工，还能互相调度。',
	'website.home.starOnGitHub': '在 GitHub 点 Star',
	'website.home.star': 'Star',
	'website.home.facts': '免费<repo>开源</repo> · Windows',
	'website.home.factsMacos': '免费<repo>开源</repo> · Windows 与 macOS',
	'website.home.factsLinux': '免费<repo>开源</repo> · Windows 与 Linux',
	'website.home.factsAll': '免费<repo>开源</repo> · Windows、macOS 与 Linux',
	'website.home.demo.label': 'Orchbee 演示',
	'website.home.demo.lead': '一个 Agent 给其他 Agent 派活',
	'website.home.demo.needsYou': '哪个在等你，一眼就知道',
	'website.home.demo.point': '网页上点哪里，Agent 就改哪里',
	'website.home.demo.leadPicture':
		'Orchbee 应用：Claude Code 启动了 Antigravity CLI 和 Codex，它们在旁边同时干活',
	'website.home.demo.needsYouPicture': 'Orchbee 应用：列表里有五个 Agent，等你回答的那个标成黄色',
	'website.home.demo.pointPicture':
		'Orchbee 应用：Claude Code 旁边是它正在做的网页，选中网页的一部分就能发给它',
	'website.home.demo.pause': '暂停演示',
	'website.home.demo.play': '播放演示',
	'website.home.agents.title': '你在用的 Agent，直接就能跑',
	'website.home.agents.lead': '安装、登录和设置都照旧，一共支持 30 多种 Agent。',
	'website.home.agents.more': '更多',
	'website.home.agents.fewer': '收起',
	'website.home.compare.label': '开很多终端，还是用 Orchbee',
	'website.home.compare.terminals': '开十个终端，你得一个个找。',
	'website.home.compare.terminals.lead': '其中一个正等着你回答。',
	'website.home.compare.terminals.picture': '叠在一起的终端窗口，其中一个被压在下面，正在提问',
	'website.home.compare.orchbee': '在 Orchbee 里，一眼就看到。',
	'website.home.compare.orchbee.lead': '黄色的那个在等你。',
	'website.home.compare.orchbee.picture':
		'同样的十个 Agent 列在 Orchbee 的边栏里，等你回答的那个标成黄色',
	'website.home.conversation.title': '把终端变成对话',
	'website.home.conversation.lead':
		'Agent 怎么回答、改了哪些文件、想运行什么命令，都清清楚楚。想看终端，随时一键切回。',
	'website.home.conversation.agents':
		'目前只支持 Antigravity CLI。想让别的 Agent 也能这样用？<issue>到 GitHub 留言告诉我们</issue>。',
	'website.home.conversation.picture':
		'Orchbee 应用：Antigravity CLI 以对话的形式显示，有它的回答、改过的文件、逐行的改动，还有一条等你批准的命令',
	'website.home.plan.title': '动手之前，先看计划',
	'website.home.plan.lead': '它先写下打算怎么做。你批准了再开始，也可以让它改。',
	'website.home.plan.picture': 'Orchbee 应用里一份计划的步骤，下面是批准和让它修改的按钮',
	'website.home.question.title': '它来问，你来选',
	'website.home.question.lead': '要你拿主意的时候，点一个选项就行，也可以自己写。',
	'website.home.question.picture':
		'Orchbee 应用里 Agent 提的一个问题，有三个可选的回答，也能自己写',
	'website.home.model.title': '模型随时换',
	'website.home.model.lead': '思考强度也能调。小圆环告诉你上下文用了多少。',
	'website.home.model.picture': 'Orchbee 应用里的模型列表，下面的滑块用来调思考强度',
	'website.home.crew.title': '一句话，48\u00A0个子\u00A0Agent 开工',
	'website.home.crew.lead':
		'大活儿由你的 Agent 自己拆分，再启动子 Agent 去做。每个子 Agent 都有自己的终端，你随时可以进去看，也可以插手。',
	'website.home.crew.picture':
		'Orchbee 应用里，一个 Agent 把 48 个模块分了出去，列表中它的下面是每个子 Agent 的状态',
	'website.home.back.title': '关掉窗口也不停，在哪儿都能接上',
	'website.home.back.lead': 'Agent 在你电脑的后台运行，不依赖窗口。从应用或任意终端都能重新打开。',
	'website.home.back.app': '在应用里',
	'website.home.back.terminal': '在终端里，SSH 也行',
	'website.home.back.picture': '同一批 Agent 在 Orchbee 应用和终端里',
	'website.home.more.title': '其他的事，也都在这个窗口里',
	'website.home.more.lead': '看分支、审改动、管服务、用别的电脑，都不用切换应用。',
	'website.home.worktrees.title': '一件活，一个分支',
	'website.home.worktrees.lead':
		'在边栏里新建一个 Git 工作树，几个 Agent 就不会改到同一份文件。合并以后，工作树和分支一起移除。',
	'website.home.worktrees.picture':
		'Orchbee 应用里新建工作树的表单，后面是工作区列表，每个工作区各在自己的分支上',
	'website.home.commands.title': 'Agent 也能指挥 Agent',
	'website.home.commands.lead': 'Agent 用一条命令就能启动另一个 Agent，把活交给它，再读它的回答。',
	'website.home.commands.picture':
		'Orchbee 应用的两个终端：Codex 用两条命令分别启动了 Claude Code 和 Antigravity CLI，Claude Code 正在做分到的那部分',
	'website.home.search.title': '想找什么，搜一下就到',
	'website.home.search.lead': 'Agent、工作区、文件和设置都能搜，等你处理的 Agent 排在最前面。',
	'website.home.search.picture': 'Orchbee 应用里的搜索：输入一个词，列出匹配的 Agent、工作区和文件',
	'website.home.tabs.title': '什么都能并排放',
	'website.home.tabs.lead':
		'Agent、文件、网页和终端都是标签页。拖到边上就能分屏，也可以让它浮在最上面。',
	'website.home.tabs.picture':
		'在 Orchbee 应用里拖动一个文件的标签页：Agent 旁边网页的下半部分亮起，松手就放在那里',
	'website.home.review.title': '提交之前，先看清每处改动',
	'website.home.review.lead': 'Agent 改了什么，一个文件一个文件看，看完当场提交。',
	'website.home.review.picture': 'Orchbee 应用里一个文件的逐行改动，旁边是所有改过的文件',
	'website.home.ports.title': '什么在跑，一看就知道',
	'website.home.ports.lead': 'Agent 启动的服务，按工作区全部列出。忘了关的，在这里停掉。',
	'website.home.ports.picture':
		'Orchbee 应用里各个工作区正在运行的服务、它们的端口，以及停止服务的按钮',
	'website.home.graph.title': '所有分支，一眼看全',
	'website.home.graph.lead': 'Agent 的分支，直接在图上比较、合并、变基。',
	'website.home.graph.picture': 'Orchbee 应用里所有分支的提交连成的一张图，和其中一个分支的菜单',
	'website.home.machines.title': '其他电脑也能一起用',
	'website.home.machines.lead': 'SSH 能连上的机器都可以加进来，上面的 Agent 也出现在同一个列表里。',
	'website.home.machines.picture':
		'Orchbee 应用里一个工作区的菜单：可以在三台电脑里选一台，并看到各自空闲的 CPU、内存和磁盘',
	'website.home.themes.title': '换成你喜欢的样子',
	'website.home.themes.lead': '十款浅色、十款深色主题，主题色随你定。白天和晚上可以各用一款。',
	'website.home.themes.picture': 'Orchbee 应用的几种浅色主题',
	'website.home.install.title': '免费开源，不用注册，没有遥测',
	'website.home.install.lead':
		'Orchbee 目前支持 Windows（x86_64）；macOS 和 Linux 版本正在开发中。',
	'website.home.install.releaseNotes': '{version} · 发布说明',
	'website.home.install.leadMacos':
		'Orchbee 目前支持 Windows（x86_64）和 macOS 13 或更高版本；Linux 版本正在开发中。',
	'website.home.install.leadLinux':
		'Orchbee 目前支持 Windows（x86_64）和 Linux（x86_64 与 ARM64）；macOS 版本正在开发中。',
	'website.home.install.leadAll':
		'Orchbee 支持 Windows（x86_64）、macOS 13 或更高版本，以及 Linux（x86_64 与 ARM64）。',
	'website.home.install.source': '获取源码并安装依赖',
	'website.home.install.sourceRequirements':
		'Windows（x86_64）。需要 Git、Node.js 22+、Corepack、Rust 1.97.0 和 Zig 0.16.0。',
	'website.home.install.sourceStart': '启动桌面应用',
	'website.home.install.sourceNote': '预构建版本还没发布，这里是从源码构建。',
} as const satisfies Readonly<Record<WebsiteHomeMessageId, string>>;
