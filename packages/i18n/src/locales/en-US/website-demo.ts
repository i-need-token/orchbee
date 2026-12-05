export const enUSWebsiteDemoMessages = {
	'website.demo.failure.title': 'The demo stopped',
	'website.demo.failure.description':
		'Something on this page failed. Reload it to start the demo again.',
	'website.demo.failure.reload': 'Reload',
	'website.demo.shell.hint': 'This is a demo shell. Type help to see what it runs.',
	'website.demo.shell.help.title': 'This demo shell runs a few commands:',
	'website.demo.shell.help.agents': 'Start that Agent in this terminal',
	'website.demo.shell.help.list': 'List the Agents in this Session',
	'website.demo.shell.help.start': 'Start an Agent in a new Panel on the right',
	'website.demo.shell.help.child': 'Start an Agent in a child terminal of this Panel',
	'website.demo.shell.help.files': 'Look around the project',
	'website.demo.cli.usage': 'Usage: orchbee [command]',
	'website.demo.cli.commands': 'Commands this demo runs:',
	'website.demo.cli.command.agentList': 'List the Agents in this Session',
	'website.demo.cli.command.agentStart':
		'Start an Agent in a new Tab, beside this Panel with --split right or --split down, or in a child terminal with --child',
	'website.demo.cli.command.agentPrompt': 'Send a prompt to the Agent in a Panel',
	'website.demo.cli.command.agentRead': 'Print the last lines the Agent in a Panel shows',
	'website.demo.cli.command.agentWait': 'Wait until the Agent in a Panel is idle',
	'website.demo.cli.tui':
		'You are looking at Orchbee already. In your own terminal, orchbee opens the terminal interface.',
	'website.demo.cli.header.handle': 'HANDLE',
	'website.demo.cli.header.agent': 'AGENT',
	'website.demo.cli.header.name': 'NAME',
	'website.demo.cli.header.state': 'STATE',
	'website.demo.cli.header.directory': 'CWD',
	'website.demo.cli.state.idle': 'Idle',
	'website.demo.cli.state.working': 'Working',
	'website.demo.cli.state.blocked': 'Blocked',
	'website.demo.cli.state.done': 'Done',
	'website.demo.cli.noAgents': 'No Agent runs in this Session.',
	'website.demo.cli.moreAgents': 'More sessions exist; continue with --cursor {cursor}',
	'website.demo.cli.started.newTab': 'Started {product} in a new Tab (Panel {panel}).',
	'website.demo.cli.started.splitRight':
		'Started {product} in a new Panel on the right (Panel {panel}).',
	'website.demo.cli.started.splitDown': 'Started {product} in a new Panel below (Panel {panel}).',
	'website.demo.cli.started.here': 'Started {product} in Panel {panel}.',
	'website.demo.cli.started.child':
		'Started {product} in a new child terminal of Panel {panel} (terminal {terminal}).',
	'website.demo.cli.next': 'Next: orchbee agent wait {target} --until idle',
	'website.demo.cli.noPanel':
		'Nothing was started: this terminal is not in a Panel. Name one with --panel.',
	'website.demo.cli.ownPanel':
		'Nothing was started: --here cannot start an Agent in the Panel this command runs in.',
	'website.demo.cli.busy': 'Nothing was started: Panel {panel} is running another program.',
	'website.demo.cli.waitMatched':
		'{handle} matched {conditions} at state sequence {sequence} after {elapsed}ms',
	'website.demo.cli.sent': 'Sent the prompt to the Agent in Panel {panel}.',
	'website.demo.cli.noRoom': 'The Agent did not start: this Tab already has four Panels.',
	'website.demo.cli.noAgentThere':
		'No Agent runs in {target}. Run orchbee agent list to see the handles.',
	'website.demo.cli.unknownAgent':
		'Unknown Agent "{agent}". Choose claude, codex, gemini, or opencode.',
	'website.demo.cli.unknownCommand':
		'This demo does not run "{command}". Run orchbee --help to see what it runs.',
	'website.demo.tui.newWorkspace': 'New workspace',
	'website.demo.tui.search': 'Search',
	'website.demo.tui.workspaces': 'Workspaces',
	'website.demo.tui.settings': 'Settings',
	'website.demo.agent.reply':
		'This is a demo, so no model runs here. In Orchbee, this Panel is a real {product} session on your own machine, and it would start on that now.',
	'website.demo.story.validate.task': 'Validate order quantity',
	'website.demo.story.validate.prompt': 'Validate order quantity before the insert',
	'website.demo.story.validate.plan':
		'The route inserts whatever quantity it receives. I will check it first and answer 400 when it is not a positive whole number.',
	'website.demo.story.validate.done':
		'Done. An order now needs a positive whole-number quantity; anything else gets a 400 with a clear message. I added two tests for it, and they pass.',
	'website.demo.story.docs.task': 'Write API docs for the orders routes',
	'website.demo.story.docs.prompt': 'Write API docs for the orders routes',
	'website.demo.story.docs.plan':
		'There are three routes: list, create and fetch one order. I will document each one with an example request and response.',
	'website.demo.story.docs.done':
		'I wrote docs/api/orders.md with all three routes, their status codes and examples.',
	'website.demo.story.cart.task': 'Update cart layout',
	'website.demo.story.cart.prompt': 'Update the cart to a two-column grid on wide screens',
	'website.demo.story.cart.plan':
		'The cart is one column at every width. I will switch it to a grid with two columns from 960 pixels up and keep one column on phones.',
	'website.demo.story.cart.done':
		'The cart now shows two columns on wide screens and one on narrow ones. The summary stays visible while the items scroll.',
	'website.demo.story.guide.task': 'Proofread the install guide',
	'website.demo.story.guide.prompt': 'Proofread guide/install.md and fix anything unclear',
	'website.demo.story.guide.plan':
		'Two steps assume you already have Node. I will add the version it needs and say where to get it.',
	'website.demo.story.guide.done':
		'Fixed three typos, added the Node version to the requirements, and split the long first step in two.',
	'website.demo.cli.worktreeOpened':
		'Workspace associated\nOperation: {operation}\nWorkspace: {workspace}\nPath: {path}\nBranch: {branch}\nTerminal: started',
	'website.demo.cli.sharedLayout': 'Shared layout (session scope)',
	'website.demo.story.coordinator.prompt':
		'Add tests for the 48 modules that have none, and open one PR once they all pass.',
	'website.demo.story.coordinator.task': 'Add tests for 48 modules',
	'website.demo.story.coordinator.plan':
		"48 modules have no tests, and line coverage is 41%. I'll split them three ways in a separate worktree and give each part to a lead Agent.",
	'website.demo.story.coordinator.waiting':
		"Three leads are writing tests in the worktree. I'll wait until all of them are done.",
	'website.demo.story.coordinator.suite':
		"Every part passes. I'll run the whole suite in the worktree once more.",
	'website.demo.story.coordinator.commit':
		"All 48 modules have tests now, and line coverage went from 41% to 87%. I'll commit the tests and open one PR.",
	'website.demo.story.coordinator.done':
		'Opened PR #214. It adds tests for the 48 modules; the whole suite passes, and line coverage is 87%.',
	'website.demo.story.lead.prompt':
		'Write tests for the {count} modules in {file}: start one sub-Agent per module in a child terminal, and tell me when every test passes.',
	'website.demo.story.lead.task': 'Tests, part {part}',
	'website.demo.story.lead.plan':
		"{count} modules. I'll start one sub-Agent for each, in a child terminal.",
	'website.demo.story.lead.waiting': "The sub-Agents are working. I'll wait for each of them.",
	'website.demo.story.lead.done':
		'Part {part} is done: {count} new test files, and all {tests} tests pass.',
	'website.demo.story.sub.prompt': 'Write tests for {module}',
	'website.demo.story.sub.task': 'Tests for {module}',
	'website.demo.story.sub.helper':
		"These tests need rows in the database. I'll add a helper to test/helpers/db.ts, which every test shares.",
	'website.demo.story.sub.done': 'Added {tests} tests for {module}. They pass.',
	'website.demo.note.sideBySide':
		'Claude Code and Gemini CLI work side by side, each in its own Panel.',
	'website.demo.note.sidebar': 'The Sidebar keeps every Workspace and what its Agents are doing.',
	'website.demo.note.needsYou':
		'opencode needs you in shop-web. Its row in the Sidebar shows it waiting.',
	'website.demo.note.title': "This page's tab title says so too, even while you read another tab.",
	'website.demo.note.approve': 'Open it and approve the change right there.',
	'website.demo.note.ask':
		'Now a bigger job: ask Claude Code to add tests for the 48 modules that have none.',
	'website.demo.note.worktree':
		'Claude makes a Git worktree, which opens as a new Workspace grouped with shop-api.',
	'website.demo.note.leads':
		'It starts Codex and Gemini CLI beside a second Claude Code: three leads, one part each.',
	'website.demo.note.children':
		'Each lead opens 16 child terminals, one sub-Agent for each module.',
	'website.demo.note.subAgents':
		'The Sidebar follows all 48 sub-Agents under their leads, from working to done.',
	'website.demo.note.helper': 'A sub-Agent asks before it changes a helper every test shares.',
	'website.demo.note.leadsReport': 'Each lead reports once its part passes.',
	'website.demo.note.coverage': 'Claude runs the whole suite: line coverage goes from 41% to 87%.',
	'website.demo.note.review': 'Before the commit, review what changed.',
	'website.demo.note.sourceControl': 'Source Control lists every new test file.',
	'website.demo.note.diff': 'Open any file to read its diff, like the helper every test shares.',
	'website.demo.note.approveCommit':
		'Then approve the commit: Claude pushes the branch and opens one PR.',
	'website.demo.note.pr': 'One PR with all 48 test files.',
	'website.demo.note.tui':
		'The same Session in the terminal interface: run orchbee in any terminal.',
	'website.demo.note.cli':
		'Every Agent answers to the orchbee command too, for scripts and for other Agents.',
	'website.demo.chapter.sideBySide': 'Side by side',
	'website.demo.chapter.needsYou': 'Needs you',
	'website.demo.chapter.fanOut': 'Test fan-out',
	'website.demo.chapter.review': 'Review',
	'website.demo.chapter.interfaces': 'TUI & CLI',
	'website.demo.rail.label': 'Demo tour',
	'website.demo.rail.play': 'Play',
	'website.demo.rail.pause': 'Pause',
	'website.demo.rail.chapters': 'Chapters',
	'website.demo.rail.window': 'Window',
	'website.demo.rail.desktop': 'Desktop',
	'website.demo.rail.terminal': 'Terminal UI',
	'website.demo.rail.cli': 'CLI',
	'website.demo.rail.dark': 'Dark window',
	'website.demo.resume': 'Resume the tour',
	'website.demo.title.waiting': '● {product} needs you · Orchbee',
} as const;

export type WebsiteDemoMessageId = keyof typeof enUSWebsiteDemoMessages;
