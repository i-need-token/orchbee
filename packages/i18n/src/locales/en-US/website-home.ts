export const enUSWebsiteHomeMessages = {
	'website.home.metaTitle': 'Orchbee — Orchestrate all your agents. One space.',
	'website.home.metaDescription':
		'Run Claude Code, Codex, Antigravity CLI and 30 more at once, and let them orchestrate each other. Free and open source.',
	'website.home.title': '<lead>Orchestrate all your agents.</lead> <rest>One space.</rest>',
	'website.home.lead':
		'Run <claude>Claude Code</claude>, <codex>Codex</codex>, <agy>Antigravity CLI</agy> and <more>30 more</more> at once, and let them orchestrate each other.',
	'website.home.starOnGitHub': 'Star on GitHub',
	'website.home.star': 'Star',
	'website.home.facts': 'Free and <repo>open source</repo> · Windows',
	'website.home.factsMacos': 'Free and <repo>open source</repo> · Windows and macOS',
	'website.home.factsLinux': 'Free and <repo>open source</repo> · Windows and Linux',
	'website.home.factsAll': 'Free and <repo>open source</repo> · Windows, macOS, and Linux',
	'website.home.demo.label': 'Orchbee demo',
	'website.home.demo.lead': 'One agent puts the others to work',
	'website.home.demo.needsYou': 'You see which one needs you',
	'website.home.demo.point': 'Click any part of your app to change it',
	'website.home.demo.leadPicture':
		'The Orchbee app: Claude Code starts Antigravity CLI and Codex, and each works in a terminal beside it',
	'website.home.demo.needsYouPicture':
		'The Orchbee app: five agents in a list, the one that waits for an answer marked in yellow',
	'website.home.demo.pointPicture':
		'The Orchbee app: Claude Code beside the page it builds, with one part of the page picked to send to it',
	'website.home.motion.pause': 'Pause all motion',
	'website.home.motion.play': 'Play all motion',
	'website.home.agents.title': 'Runs the agents you already use',
	'website.home.agents.lead':
		'Same installs, same logins, same settings. More than 30 agents in all.',
	'website.home.compare.label': 'Many terminals, or Orchbee',
	'website.home.compare.terminals': 'In ten terminals, you go looking.',
	'website.home.compare.terminals.lead': 'One of them is waiting for your answer.',
	'website.home.compare.terminals.picture':
		'Terminal windows piled on each other, one of them asking something from under the others',
	'website.home.compare.orchbee': 'In Orchbee, you just see it.',
	'website.home.compare.orchbee.lead': 'The yellow one needs you.',
	'website.home.compare.orchbee.picture':
		'The same ten agents in Orchbee’s sidebar, the one that needs an answer marked in yellow',
	'website.home.crew.title': 'One prompt, 48 agents at work',
	'website.home.crew.lead':
		'Your agent splits a big job and starts the helpers itself. Each has a terminal of its own, so you can look in or step in at any time.',
	'website.home.crew.picture':
		'Three lead agents in the Orchbee app, and the 48 agents they started listed under them with their states',
	'website.home.back.title': 'Close the window. Pick up anywhere.',
	'website.home.back.lead':
		'The agents run in the background on your computer, not in the window. Open them again in the app or in any terminal.',
	'website.home.back.app': 'In the app',
	'website.home.back.closed': 'Window closed. Your agents keep working.',
	'website.home.back.terminal': 'In a terminal, over SSH too',
	'website.home.back.picture': 'The same agents in the Orchbee app and in a terminal',
	'website.home.more.label': 'More that Orchbee does',
	'website.home.review.title': 'Read every change before it ships',
	'website.home.review.lead':
		'Give each job its own Git worktree so agents stay out of each other’s files, then go through what changed and commit it right there.',
	'website.home.review.picture': 'A changed file and the list of all changes in the Orchbee app',
	'website.home.ports.title': 'Know what runs where',
	'website.home.ports.lead':
		'Every agent starts servers of its own. Find each by workspace, open it, or stop the one you forgot.',
	'website.home.ports.picture':
		'The servers that run in each workspace in the Orchbee app, with their ports',
	'website.home.graph.title': 'See every branch',
	'website.home.graph.lead':
		'Each agent commits to a branch of its own. Compare, merge and rebase them right in the graph.',
	'website.home.graph.picture': 'The commits of all branches as one graph in the Orchbee app',
	'website.home.machines.title': 'Use your other computers too',
	'website.home.machines.lead':
		'Add any machine you reach over SSH. Its agents stand in the same list.',
	'website.home.machines.picture':
		'Workspaces and terminals on this computer and two others in the Orchbee app',
	'website.home.install.title': 'Free and open source. No\u00A0account, no\u00A0telemetry.',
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
