export const enUSWebsiteDemoMessages = {
	'website.demo.failure.title': 'The demo stopped',
	'website.demo.failure.description':
		'Something on this page failed. Reload it to start the demo again.',
	'website.demo.failure.reload': 'Reload',
	'website.demo.cli.header.handle': 'HANDLE',
	'website.demo.cli.header.agent': 'AGENT',
	'website.demo.cli.header.name': 'NAME',
	'website.demo.cli.header.state': 'STATE',
	'website.demo.cli.header.directory': 'CWD',
	'website.demo.cli.state.idle': 'Idle',
	'website.demo.cli.state.working': 'Working',
	'website.demo.cli.state.blocked': 'Blocked',
	'website.demo.cli.state.done': 'Done',
	'website.demo.cli.moreAgents': 'More sessions exist; continue with --cursor {cursor}',
	'website.demo.cli.started.here': 'Started {product} in Panel {panel}.',
	'website.demo.cli.started.child':
		'Started {product} in a new child terminal of Panel {panel} (terminal {terminal}).',
	'website.demo.cli.next': 'Next: orchbee agent wait {target} --until idle',
	'website.demo.cli.waitMatched':
		'{handle} matched {conditions} at state sequence {sequence} after {elapsed}ms',
	'website.demo.cli.noAgentThere':
		'No Agent matches the target. Run orchbee agent list to inspect current targets.',
	'website.demo.cli.agentsAmbiguous':
		'More than one Agent matches. Choose a current candidate below:',
	'website.demo.cli.noTarget':
		"No {resource} matches {target}. Run 'orchbee {resource} list' to see valid targets.",
	'website.demo.cli.readNoTarget':
		"'orchbee agent read' requires {requirement}. Run 'orchbee agent read --help'.",
	'website.demo.cli.invalidLimit':
		"Invalid value {value} for '--limit' (expected a decimal integer from 1 to 100). Run 'orchbee agent list --help'.",
	'website.demo.cli.invalidCursor':
		"Invalid value {value} for '--cursor' (expected the unchanged cursor returned by the same command and backend). Run 'orchbee agent list --help'.",
	'website.demo.cli.cursorRestart':
		'The Agent list changed or its cursor is obsolete. Restart with orchbee agent list without --cursor.',
	'website.demo.cli.unknownCommand':
		'This demo does not run "{command}". Run orchbee --help to see what it runs.',
	'website.demo.cli.worktreeOpened':
		'Workspace associated\nOperation: {operation}\nWorkspace: {workspace}\nPath: {path}\nBranch: {branch}\nTerminal: started',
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
	'website.demo.cli.promptSubmitted': 'Prompt submitted to {handle}.',
	'website.demo.cli.commandCompleted': 'Command completed successfully in terminal {terminal}.',
	'website.demo.story.coordinator.prompt':
		'Port the runtime from Zig to Rust: split the modules into three parts, led by OpenCode, Antigravity CLI and Codex in a Tab each, one sub-Agent per module, and open a PR once the existing tests pass',
	'website.demo.story.coordinator.task': 'Port the runtime to Rust',
	'website.demo.story.coordinator.plan':
		"{modules} modules, {lines, number} lines of Zig. I'll split them into three parts of about the same size and start each part's lead in a Tab of its own.",
	'website.demo.story.coordinator.tabs':
		"I'll add a {build} Tab: a release build on every change, the full suite on each new build, and the Zig baseline beside them.",
	'website.demo.story.coordinator.waiting':
		'The three leads are porting in their Tabs. Each will report back here when its part is done.',
	'website.demo.story.coordinator.ack':
		'Part {part} is in; {left, plural, one {one part is} other {# parts are}} still porting.',
	'website.demo.story.coordinator.suite':
		"All three parts are in. I'll wait for the full suite on the last build, then run the benchmarks once.",
	'website.demo.story.coordinator.commit':
		"All {tests, number} existing tests pass on the Rust build, and it keeps pace with Zig. I'll commit the port, push the branch and open one PR.",
	'website.demo.story.coordinator.commitDescription':
		'Commit the port, push the branch and open the PR',
	'website.demo.story.tab.part': 'Part {part}',
	'website.demo.story.tab.build': 'Build & test',
	'website.demo.story.coordinator.done':
		'Opened PR #{pr}: the runtime in Rust, and all {tests, number} existing tests pass.',
	'website.demo.story.lead.prompt':
		'Port the {count} modules in {file} to Rust, one sub-Agent per module: start each with {start}, then wait for them as its Next line says. Once every module passes its existing tests, report back with {report}.',
	'website.demo.story.lead.task': 'Port, part {part}',
	'website.demo.story.lead.plan':
		"{count} modules. I'll start one sub-Agent for each, in a child terminal.",
	'website.demo.story.lead.waiting': "The sub-Agents are porting. I'll wait for each of them.",
	'website.demo.story.lead.background':
		"The wait keeps running in the background; I'll pick it up when it ends.",
	'website.demo.story.lead.report':
		'Part {part} is done: {count} modules in Rust, and all {tests, number} of their existing tests pass.',
	'website.demo.story.lead.reportShape': 'Part {part} is done: …',
	'website.demo.story.lead.done': 'Reported to Claude Code: part {part} is done.',
	'website.demo.story.sub.prompt': 'Port src/{module} to Rust; done when its existing tests pass',
	'website.demo.story.sub.task': 'Port {module}',
	'website.demo.story.sub.shared': "I'll add zeroed_aligned to crates/bridge/src/alloc.rs.",
	'website.demo.story.sub.done':
		'Ported src/{module}: all {tests, number} of its existing tests pass.',
	'website.demo.note.onePrompt':
		'One prompt to Claude Code: port a JavaScript runtime of about 68,000 lines from Zig to Rust.',
	'website.demo.note.leads':
		'Claude makes a worktree and starts three lead Agents, OpenCode, Antigravity CLI and Codex: three Tabs, one part each.',
	'website.demo.note.children':
		'Each lead opens 16 child terminals: 48 sub-Agents, one per module.',
	'website.demo.note.subAgents':
		'The Sidebar follows all 48 under their leads, from working to done.',
	'website.demo.note.work':
		"Each sub-Agent reads the Zig, writes the Rust, and fixes it until cargo build and the module's tests pass.",
	'website.demo.note.build':
		'A Build & test Tab rebuilds the runtime on every change and runs the full suite on each build.',
	'website.demo.note.needsYou':
		'A sub-Agent needs you: it wants to change the allocator every module shares.',
	'website.demo.note.approve': 'Open it and approve the change right there.',
	'website.demo.note.verified':
		'Hours later, every part is done: all 10,864 tests pass on the Rust build, and it keeps pace with Zig.',
	'website.demo.note.sourceControl': 'Source Control lists every ported module.',
	'website.demo.note.diff': 'Open any file to read its diff, like Buffer, now in Rust.',
	'website.demo.note.approveCommit':
		'One approval: Claude commits, pushes the branch and opens the PR.',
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
