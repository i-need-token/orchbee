export const enUSWebsiteHomeMessages = {
	'website.home.metaTitle':
		'Orchbee — A modern, multiplexed terminal for running and orchestrating AI agents',
	'website.home.metaDescription':
		'Run Claude Code, Codex, Gemini CLI and more than 30 other agents side by side. See which one needs you, and close the window without stopping them. Free and open source.',
	'website.home.title': 'All your agents. One terminal.',
	'website.home.lead':
		'Run Claude Code, Codex, Gemini CLI and more than 30 other agents side by side. See which one needs you, close the window without stopping them, and let agents hand work to each other.',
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
		'One prompt to Claude Code: three lead Agents start 48 sub-Agents.',
	'website.home.story.work':
		'Each sub-Agent ports one module from Zig to Rust in its own terminal.',
	'website.home.story.sidebar': 'The Sidebar follows all 48 sub-Agents under their leads.',
	'website.home.story.build':
		'A Build & test Tab reruns the build, tests and benchmarks on every change.',
	'website.home.story.needsYou':
		'A sub-Agent needs you: its Tab says so, and you approve it in place.',
	'website.home.story.verified': 'Hours later, every module is in Rust and all 10,864 tests pass.',
	'website.home.story.review':
		'Source Control lists every ported module; open one to read its diff.',
	'website.home.story.pullRequest':
		'Approve the commit: Claude pushes the branch and opens one pull request.',
	'website.home.story.terminalInterface':
		'The same Session in the terminal interface: run orchbee in any terminal.',
	'website.home.story.commandLine':
		'And on the command line, where scripts and other Agents reach every Agent.',
	'website.home.install.kicker': 'beta',
	'website.home.install.title': 'Install',
	'website.home.install.lead':
		'Orchbee is in beta. It runs on Windows (x86_64) today; macOS and Linux builds are in progress.',
	'website.home.install.releaseNotes': '{version} · Release notes',
	'website.home.install.app': 'Desktop app, terminal and CLI',
	'website.home.install.npm': 'Terminal and CLI only',
	'website.home.install.npmNote':
		'Requires Node.js 22 or later. Installs the terminal interface and the CLI, without the desktop app.',
	'website.home.install.start': 'Start',
	'website.home.install.startNote':
		'Opens the terminal interface. Or open Orchbee from the Start menu.',
	'website.home.install.leadMacos':
		'Orchbee is in beta. It runs on Windows (x86_64) and macOS 13 or later today; Linux builds are in progress.',
	'website.home.install.leadLinux':
		'Orchbee is in beta. It runs on Windows (x86_64) and Linux (x86_64 and ARM64) today; macOS builds are in progress.',
	'website.home.install.leadAll':
		'Orchbee is in beta. It runs on Windows (x86_64), macOS 13 or later, and Linux (x86_64 and ARM64).',
	'website.home.install.platform': 'Platform',
	'website.home.install.tabNpm': 'npm (CLI only)',
	'website.home.install.startNoteMacos':
		'Opens the terminal interface. Or open Orchbee from the Start menu on Windows, or from Applications on a Mac.',
	'website.home.install.startNoteLinux':
		'Opens the terminal interface. Or open Orchbee from the Start menu on Windows, or from the applications menu on Linux.',
	'website.home.install.startNoteAll':
		'Opens the terminal interface. Or open Orchbee from the Start menu on Windows, from Applications on a Mac, or from the applications menu on Linux.',
	'website.home.install.source': 'Get the source and install its dependencies',
	'website.home.install.sourceRequirements':
		'Windows (x86_64). Needs Git, Node.js 22+, Corepack, Rust 1.97.0 and Zig 0.16.0.',
	'website.home.install.sourceStart': 'Start the desktop app',
	'website.home.install.sourceNote':
		'Pre-built apps aren’t available yet; this builds from the source.',
} as const;

export type WebsiteHomeMessageId = keyof typeof enUSWebsiteHomeMessages;
