import { defineMessages } from 'react-intl';

import { enUSWebsiteDemoMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSWebsiteDemoMessages);

export const websiteDemoMessages = defineMessages({
	failureTitle: message(
		'website.demo.failure.title',
		'Heading shown in place of the website demo when it fails to render.',
	),
	failureDescription: message(
		'website.demo.failure.description',
		'Text under the heading shown in place of the website demo when it fails to render.',
	),
	failureReload: message(
		'website.demo.failure.reload',
		'Button that reloads the website demo after it failed to render.',
	),
	cliHeaderHandle: message(
		'website.demo.cli.header.handle',
		'Column header in the demo agent and Tab lists: the handle a command names the Panel or Tab by.',
	),
	cliHeaderAgent: message(
		'website.demo.cli.header.agent',
		'Column header in the demo agent list: the Agent program.',
	),
	cliHeaderName: message(
		'website.demo.cli.header.name',
		'Column header in the demo agent and Tab lists: the name orchbee agent name gives an Agent, or the Tab label.',
	),
	cliHeaderState: message(
		'website.demo.cli.header.state',
		'Column header in the demo agent list: the Agent state.',
	),
	cliHeaderDirectory: message(
		'website.demo.cli.header.directory',
		'Column header in the demo agent list: the working directory.',
	),
	cliStateIdle: message('website.demo.cli.state.idle', 'Agent state in the demo agent list.'),
	cliStateWorking: message('website.demo.cli.state.working', 'Agent state in the demo agent list.'),
	cliStateBlocked: message(
		'website.demo.cli.state.blocked',
		'Agent state in the demo agent list: it waits for the person.',
	),
	cliStateDone: message('website.demo.cli.state.done', 'Agent state in the demo agent list.'),
	cliMoreAgents: message(
		'website.demo.cli.moreAgents',
		'Last line of a demo agent list page that has more after it; {cursor} is the next cursor.',
	),
	cliStartedHere: message(
		'website.demo.cli.started.here',
		'Demo agent start output for an Agent typed into an existing Panel; {product} is the Agent program name and {panel} a Panel handle.',
	),
	cliStartedChild: message(
		'website.demo.cli.started.child',
		'Demo agent start output; {product} is the Agent program name, {panel} and {terminal} are handles.',
	),
	cliNext: message(
		'website.demo.cli.next',
		'Second line of the demo agent start output; {target} is the option naming the new Agent.',
	),
	cliWaitMatched: message(
		'website.demo.cli.waitMatched',
		'Demo agent wait output; {handle} names the Agent, {conditions} the states it waited for, {sequence} a count and {elapsed} milliseconds.',
	),
	cliNoAgentThere: message(
		'website.demo.cli.noAgentThere',
		'Demo agent read failure when its target runs no Agent, as the real command words it.',
	),
	cliAgentsAmbiguous: message(
		'website.demo.cli.agentsAmbiguous',
		'Demo agent read failure when its target names several Agents, as the real command words it; the candidates follow it.',
	),
	cliNoTarget: message(
		'website.demo.cli.noTarget',
		'Demo agent read failure when its target names nothing, as the real command words it; {resource} is the untranslated resource word panel or terminal, {target} the quoted target.',
	),
	cliReadNoTarget: message(
		'website.demo.cli.readNoTarget',
		'Demo usage error of orchbee agent read run without a target, as the real command words it; {requirement} is the untranslated grammar it requires.',
	),
	cliInvalidLimit: message(
		'website.demo.cli.invalidLimit',
		'Demo usage error of orchbee agent list given a bad --limit, as the real command words it; {value} is the quoted value.',
	),
	cliInvalidCursor: message(
		'website.demo.cli.invalidCursor',
		'Demo usage error of orchbee agent list given a bad --cursor, as the real command words it; {value} is the quoted value.',
	),
	cliCursorRestart: message(
		'website.demo.cli.cursorRestart',
		'Demo agent list failure when its cursor no longer fits the list, as the real command words it.',
	),
	cliUnknownCommand: message(
		'website.demo.cli.unknownCommand',
		'Demo orchbee failure for a command it does not run; {command} is what the visitor typed.',
	),
	cliWorktreeOpened: message(
		'website.demo.cli.worktreeOpened',
		'Demo output of orchbee worktree create, as the real command prints it in this language, field names in its own words; {operation} is an operation ID, {workspace} a handle, {path} a folder and {branch} a Git branch. The command prints "started" untranslated. Keep the line breaks.',
	),
	cliTabCreated: message(
		'website.demo.cli.tabCreated',
		'Demo output of orchbee tab create, as the real command prints it in this language; {label} is the Tab label.',
	),
	cliTabRenamed: message(
		'website.demo.cli.tabRenamed',
		'Demo output of orchbee tab rename, as the real command prints it in this language; {label} is the Tab label.',
	),
	cliPanelSplit: message(
		'website.demo.cli.panelSplit',
		'Demo output of orchbee panel split, as the real command prints it in this language.',
	),
	cliReceiptTab: message(
		'website.demo.cli.receipt.tab',
		'Field name in the demo receipt of an orchbee command, as the real command words it: the Tab.',
	),
	cliReceiptPanel: message(
		'website.demo.cli.receipt.panel',
		'Field name in the demo receipt of an orchbee command, as the real command words it: the Panel.',
	),
	cliReceiptNewPanel: message(
		'website.demo.cli.receipt.newPanel',
		'Field name in the demo receipt of an orchbee command, as the real command words it: the Panel it made.',
	),
	cliReceiptLabel: message(
		'website.demo.cli.receipt.label',
		'Field name in the demo receipt of an orchbee command, as the real command words it: the label.',
	),
	cliReceiptDirection: message(
		'website.demo.cli.receipt.direction',
		'Field name in the demo receipt of an orchbee command, as the real command words it: the direction of a split.',
	),
	cliReceiptTerminal: message(
		'website.demo.cli.receipt.terminal',
		'Field name in the demo receipt of an orchbee command, as the real command words it: the terminal.',
	),
	cliReceiptStarted: message(
		'website.demo.cli.receipt.started',
		'How the demo receipt of an orchbee command reports a terminal that started, as the real command words it; {columns} and {rows} are its size.',
	),
	cliReceiptNext: message(
		'website.demo.cli.receipt.next',
		'Last line of the demo receipt of an orchbee command that started a terminal, as the real command prints it; {panel} is a Panel handle.',
	),
	cliTerminalSent: message(
		'website.demo.cli.terminalSent',
		'Demo output of orchbee terminal run without a wait, as the real command prints it in this language; {terminal} is a terminal ID.',
	),
	cliPromptSubmitted: message(
		'website.demo.cli.promptSubmitted',
		"Demo output of orchbee agent prompt, as the real command prints it in this language; {handle} is the handle of the Agent's terminal.",
	),
	cliCommandCompleted: message(
		'website.demo.cli.commandCompleted',
		'Demo output of orchbee terminal run --wait once the command succeeded, as the real command prints it in this language; {terminal} is a terminal ID.',
	),
	storyCoordinatorPrompt: message(
		'website.demo.story.coordinator.prompt',
		'The prompt the demo tour sends Claude Code, which names the three lead Agents; the demo recognizes it in either language.',
	),
	storyCoordinatorTask: message(
		'website.demo.story.coordinator.task',
		'Task title of the demo Agent that leads the port, shown as its terminal title.',
	),
	storyCoordinatorPlan: message(
		'website.demo.story.coordinator.plan',
		'What the demo Agent says once it counted the lines of the Zig sources; {modules} and {lines} are numbers.',
	),
	storyCoordinatorTabs: message(
		'website.demo.story.coordinator.tabs',
		"What the demo Agent says before it opens the Tab that builds and tests the port; {build} is that Tab's label.",
	),
	storyCoordinatorWaiting: message(
		'website.demo.story.coordinator.waiting',
		'What the demo Agent says as it ends its turn, once the three lead Agents are at work.',
	),
	storyCoordinatorAck: message(
		'website.demo.story.coordinator.ack',
		'What the demo Agent answers when a lead Agent reports its part done and others are still at work; {part} is a letter and {left} a number.',
	),
	storyCoordinatorSuite: message(
		'website.demo.story.coordinator.suite',
		'What the demo Agent says once the last lead Agent reported, before it waits for the test suite and runs the benchmarks.',
	),
	storyCoordinatorCommit: message(
		'website.demo.story.coordinator.commit',
		'What the demo Agent says before it asks to commit, push and open the pull request; {tests} is a number.',
	),
	storyCoordinatorCommitDescription: message(
		'website.demo.story.coordinator.commitDescription',
		'The description the demo Agent gives its one command that commits, pushes and opens the pull request, which its approval shows; an imperative, as the Agent words a command.',
	),
	storyCoordinatorDone: message(
		'website.demo.story.coordinator.done',
		'What the demo Agent says once the pull request is open; {pr} and {tests} are numbers.',
	),
	storyTabPart: message(
		'website.demo.story.tab.part',
		'Label the demo Agent gives the Tab of one lead Agent; {part} is the part letter A, B or C.',
	),
	storyTabBuild: message(
		'website.demo.story.tab.build',
		'Label the demo Agent gives the Tab that builds and tests the port.',
	),
	storyLeadPrompt: message(
		'website.demo.story.lead.prompt',
		'The prompt a demo lead Agent is started with; {count} is a number, {file} a file path, and {start} and {report} are the commands it starts its sub-Agents and reports back with.',
	),
	storyLeadTask: message(
		'website.demo.story.lead.task',
		'Task title of a demo lead Agent; {part} is a letter.',
	),
	storyLeadPlan: message(
		'website.demo.story.lead.plan',
		'What a demo lead Agent says before it starts its sub-Agents; {count} is a number.',
	),
	storyLeadWaiting: message(
		'website.demo.story.lead.waiting',
		'What a demo lead Agent says while its sub-Agents work.',
	),
	storyLeadBackground: message(
		'website.demo.story.lead.background',
		'What a demo lead Agent says when its long wait for its sub-Agents goes on in the background and it ends its turn.',
	),
	storyLeadReport: message(
		'website.demo.story.lead.report',
		'What a demo lead Agent reports to the Agent that started it; {part} is a letter, {count} and {tests} numbers.',
	),
	storyLeadReportShape: message(
		'website.demo.story.lead.reportShape',
		'How the prompt that starts a demo lead Agent shows the report it sends back, which the lead completes; {part} is a letter.',
	),
	storyLeadDone: message(
		'website.demo.story.lead.done',
		'What a demo lead Agent says once it reported; {part} is a letter.',
	),
	storySubPrompt: message(
		'website.demo.story.sub.prompt',
		'The prompt a demo sub-Agent is started with; {module} is a folder name.',
	),
	storySubTask: message(
		'website.demo.story.sub.task',
		'Task title of a demo sub-Agent; {module} is a folder name.',
	),
	storySubShared: message(
		'website.demo.story.sub.shared',
		'What a demo sub-Agent says before it changes the allocator every module shares, which a permission rule makes it ask for.',
	),
	storySubDone: message(
		'website.demo.story.sub.done',
		'What a demo sub-Agent says when it finishes; {module} is a folder name and {tests} a number.',
	),
	noteOnePrompt: message(
		'website.demo.note.onePrompt',
		'Tour note beside Claude Code before the tour sends it the prompt.',
	),
	noteLeads: message(
		'website.demo.note.leads',
		'Tour note beside the Tab of the first lead Agent, before the tour opens the other two Tabs.',
	),
	noteChildren: message(
		'website.demo.note.children',
		'Tour note beside the child terminal strip of a Panel.',
	),
	noteSubAgents: message(
		'website.demo.note.subAgents',
		'Tour note beside the Sidebar rows of the lead Agents.',
	),
	noteWork: message('website.demo.note.work', 'Tour note beside a sub-Agent at work.'),
	noteBuild: message(
		'website.demo.note.build',
		'Tour note beside the Panels of the Tab that builds and tests the port; names that Tab as the Tab label message does.',
	),
	noteNeedsYou: message(
		'website.demo.note.needsYou',
		'Tour note beside the Tab that holds a waiting sub-Agent.',
	),
	noteApprove: message(
		'website.demo.note.approve',
		'Tour note beside an Agent that asks to make a change.',
	),
	noteVerified: message(
		'website.demo.note.verified',
		'Tour note once every part of the port is done, the whole test suite passes and the benchmarks ran.',
	),
	noteSourceControl: message(
		'website.demo.note.sourceControl',
		'Tour note beside the Source Control view of the File Bar.',
	),
	noteDiff: message('website.demo.note.diff', 'Tour note beside the diff of a file.'),
	noteApproveCommit: message(
		'website.demo.note.approveCommit',
		'Tour note before the tour approves the one command that commits, pushes and opens the pull request.',
	),
	notePr: message('website.demo.note.pr', 'Tour note once the pull request is open.'),
	noteTui: message('website.demo.note.tui', 'Tour note beside the terminal interface window.'),
	noteCli: message('website.demo.note.cli', 'Tour note beside the command line window.'),
	chapterOnePrompt: message(
		'website.demo.chapter.onePrompt',
		'Name of the first chapter of the demo tour.',
	),
	chapterNeedsYou: message(
		'website.demo.chapter.needsYou',
		'Name of the second chapter of the demo tour.',
	),
	chapterReview: message(
		'website.demo.chapter.review',
		'Name of the third chapter of the demo tour.',
	),
	chapterInterfaces: message(
		'website.demo.chapter.interfaces',
		'Name of the fourth chapter of the demo tour.',
	),
	railLabel: message(
		'website.demo.rail.label',
		'Accessible name of the control bar under the demo window.',
	),
	railPlay: message('website.demo.rail.play', 'Button that plays the demo tour.'),
	railPause: message('website.demo.rail.pause', 'Button that pauses the demo tour.'),
	railChapters: message(
		'website.demo.rail.chapters',
		'Accessible name of the chapter buttons of the demo tour.',
	),
	railDark: message('website.demo.rail.dark', 'Toggle that makes the demo window dark.'),
	titleWaiting: message(
		'website.demo.title.waiting',
		'Browser tab title while a demo Agent waits for the visitor; {product} is the Agent program name.',
	),
});
