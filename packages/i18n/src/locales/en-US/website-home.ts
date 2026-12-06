export const enUSWebsiteHomeMessages = {
	'website.home.metaTitle':
		'Orchbee — A modern, multiplexed terminal for running and orchestrating AI agents',
	'website.home.metaDescription':
		'Run Claude Code, Codex, Antigravity CLI and more than 30 other agents side by side. See which one needs you, and close the window without stopping them. Free and open source.',
	'website.home.title': '<lead>Orchestrate all your agents.</lead> <rest>One space.</rest>',
	'website.home.lead':
		'Run Claude Code, Codex, Antigravity CLI and more than 30 other agents side by side. See which one needs you, close the window without stopping them, and let agents hand work to each other.',
	'website.home.facts': 'Free and <repo>open source</repo> · Windows · No\u00A0telemetry',
	'website.home.factsMacos':
		'Free and <repo>open source</repo> · Windows and macOS · No\u00A0telemetry',
	'website.home.factsLinux':
		'Free and <repo>open source</repo> · Windows and Linux · No\u00A0telemetry',
	'website.home.factsAll':
		'Free and <repo>open source</repo> · Windows, macOS, and Linux · No\u00A0telemetry',
	'website.home.story.label': 'Orchbee demo',
	'website.home.story.steps': 'Steps',
	'website.home.story.step': 'Step {number}',
	'website.home.story.dark': 'Dark window',
	'website.home.story.onePrompt':
		'<b>One prompt to Claude Code.</b> Three lead Agents start 48 sub-Agents.',
	'website.home.story.work':
		'<b>A terminal for every sub-Agent.</b> Each ports one module from Zig to Rust.',
	'website.home.story.sidebar':
		'<b>Both Sidebars follow all 48.</b> In the app and in the terminal, under their leads.',
	'website.home.story.build':
		'<b>A Build & test Tab</b> reruns the build, tests and benchmarks on every change.',
	'website.home.story.needsYou':
		'<b>A sub-Agent needs you.</b> Its Tab says so, and you approve it in place.',
	'website.home.story.verified':
		'<b>Close the window; the Agents keep going.</b> Hours later, all 10,864 tests pass.',
	'website.home.story.review':
		'<b>Open it again to review.</b> Source Control lists every module; one click shows its diff.',
	'website.home.story.pullRequest':
		'<b>Approve from either window.</b> Claude Code commits, pushes and opens one pull request.',
	'website.home.story.terminalInterface':
		'<b>The same Session in the terminal.</b> Run orchbee in any terminal you like.',
	'website.home.story.commandLine':
		'<b>And on the command line,</b> where scripts and other Agents reach every Agent.',
	'website.home.features.label': 'What Orchbee does',
	'website.home.features.orchestration':
		'<b>Agents hand work to each other.</b> One Agent starts others, gives each a part of the job and waits for them to finish.',
	'website.home.features.orchestration.window':
		'Claude Code and the three Agents it started, in the desktop app',
	'website.home.features.states':
		'<b>See which Agent needs you.</b> Each Agent’s state shows in the Sidebar the moment it changes: working, waiting for you, or done.',
	'website.home.features.states.window': 'The Sidebar of the desktop app',
	'website.home.features.background':
		'<b>Close the window, and they keep working.</b> Open Orchbee again and every Agent and terminal is where you left it.',
	'website.home.features.background.window':
		'The notice and the icon’s menu after the window closes',
	'website.home.features.review':
		'<b>See what changed.</b> In the desktop app, the File Bar shows the Workspace’s files, and Source Control shows every change and its diff.',
	'website.home.features.review.window': 'Source Control in the File Bar of the desktop app',
	'website.home.features.session':
		'<b>One Session, three ways in.</b> The desktop app, the terminal interface and the command line all reach the same Session, so you can switch at any time.',
	'website.home.features.session.window': 'The same Session in the terminal interface',
	'website.home.features.machines':
		'<b>Terminals on your other computers.</b> Add a computer you reach over SSH, and its terminals open in the same Session, marked with its name.',
	'website.home.features.machines.window': 'Terminals on two other computers, in the desktop app',
	'website.home.features.commandLine':
		'<b>Every Agent, from the command line.</b> Scripts and other Agents start, read and wait on Agents with one command.',
	'website.home.features.commandLine.window': '`orchbee agent list` in a terminal',
	'website.home.features.agents':
		'<b>Bring the Agents you use.</b> Claude Code, Codex, Antigravity CLI and more than 30 other Agent CLIs run as they are.',
	'website.home.features.agents.list': 'Agent CLIs Orchbee recognizes',
	'website.home.install.kicker': 'beta',
	'website.home.install.title': 'Install',
	'website.home.install.lead':
		'Orchbee is in beta. It runs on Windows (x86_64) today; macOS and Linux builds are in progress.',
	'website.home.install.releaseNotes': '{version} · Release notes',
	'website.home.install.leadMacos':
		'Orchbee is in beta. It runs on Windows (x86_64) and macOS 13 or later today; Linux builds are in progress.',
	'website.home.install.leadLinux':
		'Orchbee is in beta. It runs on Windows (x86_64) and Linux (x86_64 and ARM64) today; macOS builds are in progress.',
	'website.home.install.leadAll':
		'Orchbee is in beta. It runs on Windows (x86_64), macOS 13 or later, and Linux (x86_64 and ARM64).',
	'website.home.install.source': 'Get the source and install its dependencies',
	'website.home.install.sourceRequirements':
		'Windows (x86_64). Needs Git, Node.js 22+, Corepack, Rust 1.97.0 and Zig 0.16.0.',
	'website.home.install.sourceStart': 'Start the desktop app',
	'website.home.install.sourceNote':
		'Pre-built apps aren’t available yet; this builds from the source.',
} as const;

export type WebsiteHomeMessageId = keyof typeof enUSWebsiteHomeMessages;
