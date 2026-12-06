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
		'Unknown Agent "{agent}". Choose claude-code, codex, antigravity, or opencode.',
	'website.demo.cli.unknownCommand':
		'This demo does not run "{command}". Run orchbee --help to see what it runs.',
	'website.demo.tui.newWorkspace': 'New workspace',
	'website.demo.tui.search': 'Search',
	'website.demo.tui.workspaces': 'Workspaces',
	'website.demo.tui.settings': 'Settings',
	'website.demo.agent.reply':
		'This is a demo, so no model runs here. In Orchbee, this Panel is a real {product} session on your own machine, and it would start on that now.',
	'website.demo.cli.worktreeOpened':
		'Workspace associated\nOperation: {operation}\nWorkspace: {workspace}\nPath: {path}\nBranch: {branch}\nTerminal: started',
	'website.demo.cli.sharedLayout': 'Shared layout (session scope)',
	'website.demo.cli.tabCreated': 'Created tab "{label}".',
	'website.demo.cli.tabRenamed': 'Renamed the tab to "{label}".',
	'website.demo.cli.panelSplit': 'Split the panel.',
	'website.demo.cli.receipt.tab': 'Tab',
	'website.demo.cli.receipt.panel': 'Panel',
	'website.demo.cli.receipt.newPanel': 'New panel',
	'website.demo.cli.receipt.label': 'Label',
	'website.demo.cli.receipt.direction': 'Direction',
	'website.demo.cli.receipt.terminal': 'Terminal',
	'website.demo.cli.receipt.started': 'started ({columns}x{rows})',
	'website.demo.cli.receipt.next': 'Next: orchbee terminal list --panel {panel}',
	'website.demo.cli.terminalSent': 'Sent to terminal {terminal}.',
	'website.demo.story.coordinator.prompt':
		'Port the runtime from Zig to Rust: split it by module, one sub-Agent per module, done only when the existing tests pass',
	'website.demo.story.coordinator.task': 'Port the runtime to Rust',
	'website.demo.story.coordinator.plan':
		"{modules} modules, {lines, number} lines of Zig. I'll split them three ways and give each part to a lead Agent, which starts one sub-Agent per module.",
	'website.demo.story.coordinator.tabs':
		"I'll name this Tab {port} and open a {build} Tab beside it: the release build, the full suite, the Zig baseline and the benchmarks, each running again on every change.",
	'website.demo.story.coordinator.waiting':
		"Three leads are porting in the worktree. I'll wait for them in the background.",
	'website.demo.story.coordinator.suite':
		"All three parts are done, and the {build} Tab has rebuilt the runtime and run the full suite again. I'll read the results.",
	'website.demo.story.coordinator.commit':
		"All {tests, number} existing tests pass on the Rust build, and it keeps pace with Zig in the benchmarks. I'll commit the port and open one PR.",
	'website.demo.story.tab.port': 'Port',
	'website.demo.story.tab.build': 'Build & test',
	'website.demo.story.coordinator.done':
		'Opened PR #{pr}: the runtime in Rust, and all {tests, number} existing tests pass.',
	'website.demo.story.lead.prompt':
		'Port the {count} modules in {file} to Rust: start one sub-Agent per module in a child terminal, and tell me when every module passes its existing tests.',
	'website.demo.story.lead.task': 'Port, part {part}',
	'website.demo.story.lead.plan':
		"{count} modules. I'll start one sub-Agent for each, in a child terminal.",
	'website.demo.story.lead.waiting': "The sub-Agents are porting. I'll wait for each of them.",
	'website.demo.story.lead.done':
		'Part {part} is done: {count} modules in Rust, and all {tests, number} of their existing tests pass.',
	'website.demo.story.sub.prompt': 'Port src/{module} to Rust; done when its existing tests pass',
	'website.demo.story.sub.task': 'Port {module}',
	'website.demo.story.sub.shared':
		"FFI calls need aligned memory, which the allocator every module shares can't give yet. I'll ask before I change crates/bridge/src/alloc.rs.",
	'website.demo.story.sub.done':
		'Ported src/{module}: all {tests, number} of its existing tests pass.',
	'website.demo.note.onePrompt':
		'One prompt to Claude Code: port a JavaScript runtime of about 68,000 lines from Zig to Rust.',
	'website.demo.note.leads':
		'Claude makes a worktree and starts three lead Agents, opencode, Codex and Antigravity CLI: three columns, one part each.',
	'website.demo.note.children':
		'Each lead opens 16 child terminals: 48 sub-Agents, one per module.',
	'website.demo.note.subAgents':
		'The Sidebar follows all 48 under their leads, from working to done.',
	'website.demo.note.work':
		"Each one reads the Zig, writes the Rust, and runs cargo build and the module's existing tests until they pass. Hours of work, sped up.",
	'website.demo.note.build':
		'Claude also opened a Build & test Tab: the release build, the full suite, the Zig baseline and the benchmarks, each rerun on every change.',
	'website.demo.note.needsYou':
		'A sub-Agent needs you: it wants to change the allocator every module shares.',
	'website.demo.note.approve': 'Open it and approve the change right there.',
	'website.demo.note.verified':
		'Hours of work later, every part is done: all 10,864 tests pass on the Rust build, and it keeps pace with Zig.',
	'website.demo.note.sourceControl': 'Source Control lists every ported module.',
	'website.demo.note.diff': 'Open any file to read its diff, like Buffer, now in Rust.',
	'website.demo.note.approveCommit':
		'The full suite passes. Approve the commit: Claude pushes the branch and opens one PR.',
	'website.demo.note.pr': 'One PR for the whole port.',
	'website.demo.note.tui':
		'The same Session in the terminal interface: run orchbee in any terminal.',
	'website.demo.note.cli':
		'Every Agent answers to the orchbee command too, for scripts and for other Agents.',
	'website.demo.chapter.onePrompt': 'One prompt, 48 sub-Agents',
	'website.demo.chapter.needsYou': 'Needs you',
	'website.demo.chapter.review': 'Review & PR',
	'website.demo.chapter.interfaces': 'TUI & CLI',
	'website.demo.rail.label': 'Demo tour',
	'website.demo.rail.play': 'Play',
	'website.demo.rail.pause': 'Pause',
	'website.demo.rail.chapters': 'Chapters',
	'website.demo.rail.dark': 'Dark window',
	'website.demo.title.waiting': '● {product} needs you · Orchbee',
} as const;

export type WebsiteDemoMessageId = keyof typeof enUSWebsiteDemoMessages;
