export const enUSWebsiteHomeMessages = {
	'website.home.metaTitle': 'Orchbee — Orchestrate all your agents. One space.',
	'website.home.metaDescription':
		'Run Claude Code, Codex, Antigravity CLI and 30 more at once, and let them orchestrate each other. Free and open source.',
	'website.home.title': '<lead>Orchestrate all your agents.</lead> <rest>One space.</rest>',
	'website.home.lead':
		'Run Claude Code, Codex, Antigravity CLI and 30 more at once, and let them orchestrate each other.',
	'website.home.starOnGitHub': 'Star on GitHub',
	'website.home.star': 'Star',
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
	'website.home.story.starLead': 'Like it?',
	'website.home.story.onePrompt':
		'<b>One prompt to Claude Code.</b> Three lead Agents, a Tab each, start 48 sub-Agents.',
	'website.home.story.work':
		'<b>A terminal for every sub-Agent.</b> Each ports one module from Zig to Rust.',
	'website.home.story.sidebar':
		'<b>Both Sidebars follow all 48.</b> In the app and in the terminal, under their leads.',
	'website.home.story.build':
		'<b>A Build & test Tab</b> reruns the build and the whole suite on every change.',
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
		'<b>Agents orchestrate each other.</b> One Agent starts others, gives each a part of the work and waits for them to finish.',
	'website.home.features.orchestration.window':
		'Claude Code and the three Agents it started, in the desktop app',
	'website.home.features.subAgents':
		'<b>Every sub-Agent in its own terminal.</b> An Agent starts each one in a child terminal of its Panel, and the Sidebar lists them under it with their states.',
	'website.home.features.subAgents.window':
		'Codex and the sub-Agents it started in child terminals, in the desktop app',
	'website.home.features.session':
		'<b>One Session, three ways in.</b> The desktop app, the terminal interface and the command line all reach the same Agents.',
	'website.home.features.session.window':
		'The same Session in the desktop app, the terminal interface and the command line',
	'website.home.features.machines':
		'<b>Your other computers, in the same Session.</b> Add one you reach over SSH, and a Workspace, a Tab or a single terminal can run there.',
	'website.home.features.machines.window':
		'Workspaces and terminals on this computer and two others, in the desktop app',
	'website.home.features.review':
		'<b>Review every change in the desktop app.</b> The File Bar lists the Workspace’s files, and Source Control each change with its diff.',
	'website.home.features.review.window':
		'A diff and Source Control in the File Bar of the desktop app',
	'website.home.features.search':
		'<b>Find any Agent, Workspace, action or setting.</b> Search in the desktop app and the terminal interface puts the Agents waiting for you first, and the desktop app finds files too.',
	'website.home.features.search.window':
		'Search in the desktop app, with the Agent waiting for you as the top hit',
	'website.home.features.states': 'See at a glance which Agent needs you.',
	'website.home.features.background': 'Close the window, and the Agents keep working.',
	'website.home.features.agents': 'Claude Code, Codex and 30+ other Agent CLIs run as they are.',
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
