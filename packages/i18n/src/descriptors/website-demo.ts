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
	shellHint: message(
		'website.demo.shell.hint',
		'First line of a demo shell on the website, telling the visitor it is a demo and how to see its commands.',
	),
	shellHelpTitle: message(
		'website.demo.shell.help.title',
		'Heading of the list the demo shell prints for help.',
	),
	shellHelpAgents: message(
		'website.demo.shell.help.agents',
		'Help row for typing an Agent name in the demo shell.',
	),
	shellHelpList: message(
		'website.demo.shell.help.list',
		'Help row for the command that lists the Agents.',
	),
	shellHelpStart: message(
		'website.demo.shell.help.start',
		'Help row for the command that starts an Agent in a new Panel on the right.',
	),
	shellHelpChild: message(
		'website.demo.shell.help.child',
		'Help row for the command that starts an Agent in a child terminal.',
	),
	shellHelpFiles: message(
		'website.demo.shell.help.files',
		'Help row for the file and Git commands.',
	),
	cliUsage: message('website.demo.cli.usage', 'First line of the demo orchbee command help.'),
	cliCommands: message(
		'website.demo.cli.commands',
		'Heading over the commands the demo orchbee command runs.',
	),
	cliCommandAgentList: message(
		'website.demo.cli.command.agentList',
		'Demo orchbee help row for agent list.',
	),
	cliCommandAgentStart: message(
		'website.demo.cli.command.agentStart',
		'Demo orchbee help row for agent start.',
	),
	cliCommandAgentRead: message(
		'website.demo.cli.command.agentRead',
		'Help row for the demo orchbee agent read command.',
	),
	cliCommandAgentWait: message(
		'website.demo.cli.command.agentWait',
		'Help row for the demo orchbee agent wait command.',
	),
	cliCommandAgentPrompt: message(
		'website.demo.cli.command.agentPrompt',
		'Demo orchbee help row for agent prompt.',
	),
	cliTui: message(
		'website.demo.cli.tui',
		'What the demo prints for orchbee without arguments, which opens the terminal interface in the product.',
	),
	cliHeaderHandle: message(
		'website.demo.cli.header.handle',
		'Column header in the demo agent list: the handle a command names the Panel by.',
	),
	cliHeaderAgent: message(
		'website.demo.cli.header.agent',
		'Column header in the demo agent list: the Agent program.',
	),
	cliHeaderName: message(
		'website.demo.cli.header.name',
		'Column header in the demo agent list: the Agent title.',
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
	cliNoAgents: message('website.demo.cli.noAgents', 'Demo agent list output when no Agent runs.'),
	cliMoreAgents: message(
		'website.demo.cli.moreAgents',
		'Last line of a demo agent list page that has more after it; {cursor} is the next cursor.',
	),
	cliStartedNewTab: message(
		'website.demo.cli.started.newTab',
		'Demo agent start output; {product} is the Agent program name and {panel} a Panel handle.',
	),
	cliStartedSplitRight: message(
		'website.demo.cli.started.splitRight',
		'Demo agent start output; {product} is the Agent program name and {panel} a Panel handle.',
	),
	cliStartedSplitDown: message(
		'website.demo.cli.started.splitDown',
		'Demo agent start output; {product} is the Agent program name and {panel} a Panel handle.',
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
	cliNoPanel: message(
		'website.demo.cli.noPanel',
		'Demo agent start failure when the command runs outside every Panel and names none.',
	),
	cliOwnPanel: message(
		'website.demo.cli.ownPanel',
		'Demo agent start failure when --here names the Panel the command runs in.',
	),
	cliBusy: message(
		'website.demo.cli.busy',
		'Demo agent start failure when the named Panel is running another program; {panel} is its handle.',
	),
	cliWaitMatched: message(
		'website.demo.cli.waitMatched',
		'Demo agent wait output; {handle} names the Agent, {conditions} the states it waited for, {sequence} a count and {elapsed} milliseconds.',
	),
	cliSent: message('website.demo.cli.sent', 'Demo agent prompt output; {panel} is a Panel handle.'),
	cliNoRoom: message(
		'website.demo.cli.noRoom',
		'Demo agent start failure when the Tab already shows four Panels.',
	),
	cliNoAgentThere: message(
		'website.demo.cli.noAgentThere',
		'Demo agent prompt failure; {target} is the handle the visitor typed.',
	),
	cliUnknownAgent: message(
		'website.demo.cli.unknownAgent',
		'Demo agent start failure; {agent} is what the visitor typed.',
	),
	cliUnknownCommand: message(
		'website.demo.cli.unknownCommand',
		'Demo orchbee failure for a command it does not run; {command} is what the visitor typed.',
	),
	tuiNewWorkspace: message(
		'website.demo.tui.newWorkspace',
		'Top row of the terminal interface Sidebar in the demo, which makes a new Workspace.',
	),
	tuiSearch: message(
		'website.demo.tui.search',
		'Second row of the terminal interface Sidebar in the demo, which searches.',
	),
	tuiWorkspaces: message(
		'website.demo.tui.workspaces',
		'Heading over the Workspaces in the terminal interface Sidebar in the demo.',
	),
	tuiSettings: message(
		'website.demo.tui.settings',
		'Bottom row of the terminal interface Sidebar in the demo, which opens Settings.',
	),
	agentReply: message(
		'website.demo.agent.reply',
		'What a demo Agent answers a prompt the visitor typed; {product} is the Agent program name.',
	),
	storyValidateTask: message(
		'website.demo.story.validate.task',
		'Task title of a scripted demo Agent, shown as its terminal title.',
	),
	storyValidatePrompt: message(
		'website.demo.story.validate.prompt',
		'The prompt a scripted demo Agent works on.',
	),
	storyValidatePlan: message(
		'website.demo.story.validate.plan',
		'What a scripted demo Agent says before it changes the code.',
	),
	storyValidateDone: message(
		'website.demo.story.validate.done',
		'What a scripted demo Agent says when it finishes.',
	),
	storyDocsTask: message(
		'website.demo.story.docs.task',
		'Task title of a scripted demo Agent, shown as its terminal title.',
	),
	storyDocsPrompt: message(
		'website.demo.story.docs.prompt',
		'The prompt a scripted demo Agent works on.',
	),
	storyDocsPlan: message(
		'website.demo.story.docs.plan',
		'What a scripted demo Agent says before it changes the code.',
	),
	storyDocsDone: message(
		'website.demo.story.docs.done',
		'What a scripted demo Agent says when it finishes.',
	),
	storyCartTask: message(
		'website.demo.story.cart.task',
		'Task title of a scripted demo Agent, shown as its terminal title.',
	),
	storyCartPrompt: message(
		'website.demo.story.cart.prompt',
		'The prompt a scripted demo Agent works on.',
	),
	storyCartPlan: message(
		'website.demo.story.cart.plan',
		'What a scripted demo Agent says before it changes the code.',
	),
	storyCartDone: message(
		'website.demo.story.cart.done',
		'What a scripted demo Agent says when it finishes.',
	),
	storyGuideTask: message(
		'website.demo.story.guide.task',
		'Task title of a scripted demo Agent, shown as its terminal title.',
	),
	storyGuidePrompt: message(
		'website.demo.story.guide.prompt',
		'The prompt a scripted demo Agent works on.',
	),
	storyGuidePlan: message(
		'website.demo.story.guide.plan',
		'What a scripted demo Agent says before it changes the code.',
	),
	storyGuideDone: message(
		'website.demo.story.guide.done',
		'What a scripted demo Agent says when it finishes.',
	),
	cliWorktreeOpened: message(
		'website.demo.cli.worktreeOpened',
		'Demo output of orchbee worktree create, as the real command prints it in this language, field names in its own words; {operation} is an operation ID, {workspace} a handle, {path} a folder and {branch} a Git branch. The command prints "started" untranslated. Keep the line breaks.',
	),
	cliSharedLayout: message(
		'website.demo.cli.sharedLayout',
		'Heading the real orchbee layout set-split-ratio prints above its JSON result, as the product words it.',
	),
	storyCoordinatorPrompt: message(
		'website.demo.story.coordinator.prompt',
		'The prompt the demo tour types to Claude Code; the demo recognizes it in either language.',
	),
	storyCoordinatorTask: message(
		'website.demo.story.coordinator.task',
		'Task title of the demo Agent that splits the test work, shown as its terminal title.',
	),
	storyCoordinatorPlan: message(
		'website.demo.story.coordinator.plan',
		'What the demo Agent says after it counted the modules without tests.',
	),
	storyCoordinatorWaiting: message(
		'website.demo.story.coordinator.waiting',
		'What the demo Agent says once the three lead Agents are working.',
	),
	storyCoordinatorSuite: message(
		'website.demo.story.coordinator.suite',
		'What the demo Agent says before it runs the whole test suite.',
	),
	storyCoordinatorCommit: message(
		'website.demo.story.coordinator.commit',
		'What the demo Agent says before it asks to commit the tests.',
	),
	storyCoordinatorDone: message(
		'website.demo.story.coordinator.done',
		'What the demo Agent says once the pull request is open.',
	),
	storyLeadPrompt: message(
		'website.demo.story.lead.prompt',
		'The prompt a demo lead Agent is started with; {count} is a number and {file} a file path.',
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
	storyLeadDone: message(
		'website.demo.story.lead.done',
		'What a demo lead Agent reports; {part} is a letter, {count} and {tests} numbers.',
	),
	storySubPrompt: message(
		'website.demo.story.sub.prompt',
		'The prompt a demo sub-Agent is started with; {module} is a file path.',
	),
	storySubTask: message(
		'website.demo.story.sub.task',
		'Task title of a demo sub-Agent; {module} is a file name.',
	),
	storySubHelper: message(
		'website.demo.story.sub.helper',
		'What a demo sub-Agent says before it asks to change the shared test helper.',
	),
	storySubDone: message(
		'website.demo.story.sub.done',
		'What a demo sub-Agent says when it finishes; {tests} is a number and {module} a file name.',
	),
	noteSideBySide: message(
		'website.demo.note.sideBySide',
		'Tour note beside the Panels of the demo.',
	),
	noteSidebar: message('website.demo.note.sidebar', 'Tour note beside the Sidebar of the demo.'),
	noteNeedsYou: message(
		'website.demo.note.needsYou',
		'Tour note beside the Sidebar row of a waiting Agent.',
	),
	noteTitle: message(
		'website.demo.note.title',
		'Tour note about the browser tab title showing the waiting Agent.',
	),
	noteApprove: message(
		'website.demo.note.approve',
		'Tour note beside an Agent that asks to make a change.',
	),
	noteAsk: message(
		'website.demo.note.ask',
		'Tour note before the tour types a prompt to Claude Code.',
	),
	noteWorktree: message(
		'website.demo.note.worktree',
		'Tour note beside a new Workspace in the Sidebar.',
	),
	noteLeads: message('website.demo.note.leads', 'Tour note beside three Panels of lead Agents.'),
	noteChildren: message(
		'website.demo.note.children',
		'Tour note beside the child terminal strip of a Panel.',
	),
	noteSubAgents: message(
		'website.demo.note.subAgents',
		'Tour note beside the Sidebar rows of the lead Agents.',
	),
	noteHelper: message(
		'website.demo.note.helper',
		'Tour note beside a sub-Agent that waits for approval.',
	),
	noteLeadsReport: message(
		'website.demo.note.leadsReport',
		'Tour note beside the lead Agents once they report.',
	),
	noteCoverage: message(
		'website.demo.note.coverage',
		'Tour note beside Claude Code after the whole test suite ran.',
	),
	noteReview: message('website.demo.note.review', 'Tour note before the review of the changes.'),
	noteSourceControl: message(
		'website.demo.note.sourceControl',
		'Tour note beside the Source Control view of the File Bar.',
	),
	noteDiff: message('website.demo.note.diff', 'Tour note beside the diff of a file.'),
	noteApproveCommit: message(
		'website.demo.note.approveCommit',
		'Tour note before the tour approves the commit.',
	),
	notePr: message('website.demo.note.pr', 'Tour note once the pull request is open.'),
	noteTui: message('website.demo.note.tui', 'Tour note beside the terminal interface window.'),
	noteCli: message('website.demo.note.cli', 'Tour note beside the command line window.'),
	chapterSideBySide: message(
		'website.demo.chapter.sideBySide',
		'Name of the first chapter of the demo tour.',
	),
	chapterNeedsYou: message(
		'website.demo.chapter.needsYou',
		'Name of the second chapter of the demo tour.',
	),
	chapterFanOut: message(
		'website.demo.chapter.fanOut',
		'Name of the third chapter of the demo tour.',
	),
	chapterReview: message(
		'website.demo.chapter.review',
		'Name of the fourth chapter of the demo tour.',
	),
	chapterInterfaces: message(
		'website.demo.chapter.interfaces',
		'Name of the fifth chapter of the demo tour.',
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
	railWindow: message(
		'website.demo.rail.window',
		'Accessible name of the buttons that choose what the demo window shows.',
	),
	railDesktop: message(
		'website.demo.rail.desktop',
		'Button that shows the Desktop app in the demo window.',
	),
	railTerminal: message(
		'website.demo.rail.terminal',
		'Button that shows the terminal interface in the demo window.',
	),
	railCli: message('website.demo.rail.cli', 'Button that shows a command line in the demo window.'),
	railDark: message('website.demo.rail.dark', 'Toggle that makes the demo window dark.'),
	resume: message(
		'website.demo.resume',
		'Button that resumes the demo tour after the visitor took over.',
	),
	titleWaiting: message(
		'website.demo.title.waiting',
		'Browser tab title while a demo Agent waits for the visitor; {product} is the Agent program name.',
	),
});
