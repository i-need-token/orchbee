import { defineMessages } from 'react-intl';

import { enUSAgentConversationComposerMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSAgentConversationComposerMessages);

/**
 * An Agent conversation's input box and what goes with it: sending and stopping, the queue, the
 * Agent's model, effort and modes, its context and usage, its background tasks, and the messages and
 * lines of the conversation those leave.
 */
export const agentConversationComposerMessages = defineMessages({
	add: message(
		'agentConversationComposer.add',
		"Accessible name and tooltip of the button at the start of the input box's controls, which adds files, or a mention of a file, to the message.",
	),
	addFiles: message(
		'agentConversationComposer.add.files',
		"Item of the input box's add menu: picks files to send with the message, for an Agent that takes files but not images.",
	),
	addImages: message(
		'agentConversationComposer.add.images',
		"Item of the input box's add menu: picks images to send with the message, for an Agent that takes images but no other files.",
	),
	addImagesOrFiles: message(
		'agentConversationComposer.add.imagesOrFiles',
		"Item of the input box's add menu: picks images or other files to send with the message.",
	),
	agentCommandAddDir: message(
		'agentConversationComposer.agentCommand.addDir',
		"What Antigravity CLI's /add-dir command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandAgents: message(
		'agentConversationComposer.agentCommand.agents',
		"What Antigravity CLI's /agents command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandArgumentFolder: message(
		'agentConversationComposer.agentCommand.argument.folder',
		"What follows one of Antigravity CLI's commands, the folder /add-dir adds, shown faint after the command in the input box and in its row of the command menu; <> marks one the command needs and [] one it can do without.",
	),
	agentCommandArgumentAsked: message(
		'agentConversationComposer.agentCommand.argument.asked',
		"What may follow one of the Agent's commands that answers questions, shown faint after the command in the input box; brackets mark what can be left out.",
	),
	agentCommandArgumentInstruction: message(
		'agentConversationComposer.agentCommand.argument.instruction',
		"What follows one of Antigravity CLI's commands, what /schedule has the Agent do, shown faint after the command in the input box and in its row of the command menu; <> marks one the command needs and [] one it can do without.",
	),
	agentCommandArgumentLevel: message(
		'agentConversationComposer.agentCommand.argument.level',
		"What follows one of Antigravity CLI's commands, how much the Agent thinks, for /effort, shown faint after the command in the input box and in its row of the command menu; <> marks one the command needs and [] one it can do without.",
	),
	agentCommandArgumentName: message(
		'agentConversationComposer.agentCommand.argument.name',
		"What follows one of Antigravity CLI's commands, the new name /rename gives the conversation, shown faint after the command in the input box and in its row of the command menu; <> marks one the command needs and [] one it can do without.",
	),
	agentCommandArgumentQuestion: message(
		'agentConversationComposer.agentCommand.argument.question',
		"What follows one of Antigravity CLI's commands, the side question /btw asks, shown faint after the command in the input box and in its row of the command menu; <> marks one the command needs and [] one it can do without.",
	),
	agentCommandArtifact: message(
		'agentConversationComposer.agentCommand.artifact',
		"What Antigravity CLI's /artifact command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandBrowser: message(
		'agentConversationComposer.agentCommand.browser',
		"What Antigravity CLI's /browser command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandBtw: message(
		'agentConversationComposer.agentCommand.btw',
		"What Antigravity CLI's /btw command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandChangelog: message(
		'agentConversationComposer.agentCommand.changelog',
		"What Antigravity CLI's /changelog command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandCustomizations: message(
		'agentConversationComposer.agentCommand.customizations',
		"What Antigravity CLI's /agy-customizations command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandConfig: message(
		'agentConversationComposer.agentCommand.config',
		"What Antigravity CLI's /config command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	attachmentNoSpace: message(
		'agentConversationComposer.attachment.noSpace',
		'Why a file could not be added to the next message: the disk of the computer the Agent runs on is full. {agent} is the name of the Agent.',
	),
	attachmentUnreached: message(
		'agentConversationComposer.attachment.unreached',
		'Why a file could not be added to the next message: it could not be sent to the computer the Agent runs on. {agent} is the name of the Agent.',
	),
	attachmentUnreadable: message(
		'agentConversationComposer.attachment.unreadable',
		'Why a file could not be added to the next message: this window could not read what the person pasted or dropped, as a folder.',
	),
	commandAfterCommand: message(
		'agentConversationComposer.command.afterCommand',
		'Why a command of the Agent’s in the input box cannot go yet: the Agent waits for a command the person ran in their own shell. The command shows as typed, as /clear.',
	),
	commandCopy: message(
		'agentConversationComposer.command.copy',
		"What the /copy command does here, in its row of the command menu: it copies the Agent's last answer; agent is the Agent's name.",
	),
	commandCopied: message(
		'agentConversationComposer.command.copied',
		"Line above the input box once the /copy command copied the Agent's last answer.",
	),
	commandNoFiles: message(
		'agentConversationComposer.command.noFiles',
		'Why what the input box holds cannot go: it is a command for the person’s own shell, and files are attached to it.',
	),
	commandNoQuotes: message(
		'agentConversationComposer.command.noQuotes',
		'Why what the input box holds cannot go: it is a command for the person’s own shell, and the message quotes texts of the conversation.',
	),
	commandNothingToCopy: message(
		'agentConversationComposer.command.copyNothing',
		"Line above the input box: the /copy command found no answer of the Agent's to copy.",
	),
	commandNothingToCompact: message(
		'agentConversationComposer.command.compactNothing',
		"Line above the input box of a new conversation: the person used the Agent's command to compact it, and nothing was said in it yet.",
	),
	commandCopyFailed: message(
		'agentConversationComposer.command.copyFailed',
		'Line above the input box: the /copy command could not write to the clipboard.',
	),
	agentCommandCredits: message(
		'agentConversationComposer.agentCommand.credits',
		"What Antigravity CLI's /credits command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandDiff: message(
		'agentConversationComposer.agentCommand.diff',
		"What Antigravity CLI's /diff command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandEffort: message(
		'agentConversationComposer.agentCommand.effort',
		"What Antigravity CLI's /effort command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandGoal: message(
		'agentConversationComposer.agentCommand.goal',
		"What Antigravity CLI's /goal command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandGrillMe: message(
		'agentConversationComposer.agentCommand.grillMe',
		"What Antigravity CLI's /grill-me command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandGuide: message(
		'agentConversationComposer.agentCommand.guide',
		"What Antigravity CLI's /antigravity-guide command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandHooks: message(
		'agentConversationComposer.agentCommand.hooks',
		"What Antigravity CLI's /hooks command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandLearn: message(
		'agentConversationComposer.agentCommand.learn',
		"What Antigravity CLI's /learn command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandMcp: message(
		'agentConversationComposer.agentCommand.mcp',
		"What Antigravity CLI's /mcp command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandPermissions: message(
		'agentConversationComposer.agentCommand.permissions',
		"What Antigravity CLI's /permissions command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandPlan: message(
		'agentConversationComposer.agentCommand.plan',
		"What Antigravity CLI's /plan command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandPlugin: message(
		'agentConversationComposer.agentCommand.plugin',
		"What Antigravity CLI's /plugin command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandProjects: message(
		'agentConversationComposer.agentCommand.projects',
		"What Antigravity CLI's /projects command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandRename: message(
		'agentConversationComposer.agentCommand.rename',
		"What Antigravity CLI's /rename command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandRewind: message(
		'agentConversationComposer.agentCommand.rewind',
		"What Antigravity CLI's /rewind command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandRunWorkflow: message(
		'agentConversationComposer.agentCommand.runWorkflow',
		"What Antigravity CLI's /run-workflow command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandSchedule: message(
		'agentConversationComposer.agentCommand.schedule',
		"What Antigravity CLI's /schedule command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandSkills: message(
		'agentConversationComposer.agentCommand.skills',
		"What Antigravity CLI's /skills command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandSwarm: message(
		'agentConversationComposer.agentCommand.swarm',
		"What Antigravity CLI's /swarm command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	agentCommandTasks: message(
		'agentConversationComposer.agentCommand.tasks',
		"What Antigravity CLI's /tasks command does, in its row of the command menu; agent is the Agent's name where the words name it.",
	),
	commandRuns: message(
		'agentConversationComposer.command.runs',
		'Stands above the input box while its text starts with an exclamation mark, which runs it as a command in the person’s own shell; the Agent’s model is told neither the command nor what it prints.',
	),
	deliveryAfterCommand: message(
		'agentConversationComposer.queue.afterCommand',
		'Beside a queued message: it reaches the Agent once the command the person ran in their own shell ends.',
	),
	placeholderAfterCommand: message(
		'agentConversationComposer.placeholder.afterCommand',
		'What the empty input box says while the Agent waits for a command the person ran in their own shell: a message sent now goes once that command ends.',
	),
	reopenNoEffect: message(
		'agentConversationComposer.reopen.noEffect',
		"Why an Agent that exited did not open again in its conversation, after a colon: its command ran and no Agent came up; agent is the Agent's name.",
	),
	reopenNotReady: message(
		'agentConversationComposer.reopen.notReady',
		'Why an Agent that exited did not open again in its conversation, after a colon: the shell it ran in does not wait for a command yet, or Orchbee is still doing something there.',
	),
	reopenOccupied: message(
		'agentConversationComposer.reopen.occupied',
		'Why an Agent that exited did not open again in its conversation, after a colon: the person started another program in the shell it ran in.',
	),
	reopenTextWaits: message(
		'agentConversationComposer.reopen.textWaits',
		"Why an Agent that exited did not open again in its conversation, after a colon: the person typed something in the shell it ran in and did not run it. The quoted name is that of the Panel's view that shows the terminal.",
	),
	reopenUnsupported: message(
		'agentConversationComposer.reopen.unsupported',
		'Why an Agent that exited did not open again in its conversation, after a colon, and the way that works: Orchbee cannot tell when the shell it ran in waits for a command. The quoted name is that of agentConversationNavigation.conversation.earlier.',
	),
	sendAfterCommand: message(
		'agentConversationComposer.send.afterCommand',
		'The button that sends while the Agent waits for a command the person ran in their own shell: the message goes once that command ends.',
	),
	startAgent: message(
		'agentConversationComposer.start.agent',
		'The name of the menu that chooses which Agent a new conversation starts, beside the input box before it starts.',
	),
	startFolder: message(
		'agentConversationComposer.start.folder',
		'The name of the menu that chooses the folder a new conversation starts its Agent in, beside the input box before it starts.',
	),
	startLastShown: message(
		'agentConversationComposer.start.lastShown',
		'Heading of the last text an Agent showed, which stands above the input box of a new conversation whose Agent stopped before it took the first message; agent is its name.',
	),
	startNotChanged: message(
		'agentConversationComposer.start.notChanged',
		'A note in the input box where the folder or the Agent a new conversation starts with did not change as the person chose; the reason follows where there is one.',
	),
	startNewWorktree: message(
		'agentConversationComposer.start.newWorktree',
		'A folder a new conversation can start its Agent in: a new worktree of the workspace, set up as new worktrees are.',
	),
	startStarting: message(
		'agentConversationComposer.start.starting',
		'The line under the first message of a new conversation while its Agent starts; agent is its name.',
	),
	startTaking: message(
		'agentConversationComposer.start.taking',
		'The line under the first message of a new conversation while its Agent, now started, takes the message; agent is its name.',
	),
	startTerminalShown: message(
		'agentConversationComposer.start.terminalShown',
		'Heading of the last text a terminal showed, which stands above the input box of a new conversation whose Agent never ran there.',
	),
	startTerminalWaits: message(
		'agentConversationComposer.start.terminalWaits',
		'Heading of the text the terminal shows now, which stands above the input box of a new conversation while the command that starts its Agent still runs there without the Agent, as one that asks something first; agent is its name. A button to the terminal stands beside it.',
	),
	startToTerminal: message(
		'agentConversationComposer.start.toTerminal',
		'The button beside agentConversationComposer.start.terminalWaits: it shows the terminal in place of the new conversation, for the person to answer there.',
	),
	startWorkspaceFolder: message(
		'agentConversationComposer.start.workspaceFolder',
		"A folder a new conversation can start its Agent in: the workspace's own folder, whose path shows beside it.",
	),
	answerFirst: message(
		'agentConversationComposer.answerFirst',
		'Why the message cannot be sent: the Agent waits for an answer to the question above the input box.',
	),
	attachmentBlocks: message(
		'agentConversationComposer.attachment.blocks',
		'Why the message cannot be sent: a file could not be read and is still in it.',
	),
	attachmentFailed: message(
		'agentConversationComposer.attachment.failed',
		'On a file for the next message that could not be read.',
	),
	attachmentNoFiles: message(
		'agentConversationComposer.attachment.noFiles',
		"Why a file the person pasted or dropped was not added: the Agent takes no files; agent is the Agent's name.",
	),
	attachmentNoImages: message(
		'agentConversationComposer.attachment.noImages',
		"Why an image the person pasted or dropped was not added: the Agent takes no images; agent is the Agent's name.",
	),
	attachmentReading: message(
		'agentConversationComposer.attachment.reading',
		'Accessible text of a file being read for the next message; share is how much of it is read.',
	),
	attachmentRefused: message(
		'agentConversationComposer.attachment.refused',
		"Why a file the person pasted or dropped was not added: the Agent did not take it, without saying why; agent is the Agent's name.",
	),
	attachmentRefusedReason: message(
		'agentConversationComposer.attachment.refusedReason',
		"Why a file the person pasted or dropped was not added, in the Agent's own words.",
	),
	attachmentRemove: message(
		'agentConversationComposer.attachment.remove',
		'Accessible name of the button that takes a file out of the next message.',
	),
	attachmentRemoveShort: message(
		'agentConversationComposer.attachment.removeShort',
		'Tooltip of the button that takes a file out of the next message.',
	),
	attachmentTooLarge: message(
		'agentConversationComposer.attachment.tooLarge',
		"Why a file the person pasted or dropped was not added: it is larger than the Agent takes; agent is the Agent's name.",
	),
	attachmentWaiting: message(
		'agentConversationComposer.attachment.waiting',
		'Shown when the person sent while files are still being read: the message goes once they are.',
	),
	attachmentsLabel: message(
		'agentConversationComposer.attachment.list',
		'Accessible name of the files added to the next message.',
	),
	autoAllowFailed: message(
		'agentConversationComposer.autoAllow.failed',
		"Shown when Orchbee could not change whether it allows the Agent's routine confirmations.",
	),
	autoAllowOn: message(
		'agentConversationComposer.autoAllow.on',
		"Button beside the mode that shows Orchbee allows the Agent's routine confirmations, and opens the choice.",
	),
	backToMain: message(
		'agentConversationComposer.backToMain',
		"Button in the input box's place under a subagent's conversation, beside why nothing can be sent there: goes back to the main conversation.",
	),
	backgroundCommand: message(
		'agentConversationComposer.background.command',
		'Accessible name of the icon of a background task that is a command.',
	),
	backgroundCommands: message(
		'agentConversationComposer.background.commands',
		'Button that shows or hides the commands the Agent runs in the background, where all of its background tasks are commands.',
	),
	backgroundLabel: message(
		'agentConversationComposer.background.label',
		"Accessible name of the list of the Agent's background tasks.",
	),
	backgroundMonitor: message(
		'agentConversationComposer.background.monitor',
		'Accessible name of the icon of a background task that watches something.',
	),
	backgroundNextFire: message(
		'agentConversationComposer.background.nextFire',
		'When a scheduled background task fires next.',
	),
	backgroundOpen: message(
		'agentConversationComposer.background.open',
		"Button that opens a background subagent's own conversation.",
	),
	backgroundOutput: message(
		'agentConversationComposer.background.output',
		'Button on a command that runs in the background: shows what it printed so far.',
	),
	backgroundOutputFailed: message(
		'agentConversationComposer.background.outputFailed',
		'Line above the input box: what a background command printed could not be shown; title is the command.',
	),
	backgroundStarted: message(
		'agentConversationComposer.background.started',
		"Tooltip of a background task's name, which scrolls the conversation to the step that started the task.",
	),
	backgroundSchedule: message(
		'agentConversationComposer.background.schedule',
		'Accessible name of the icon of a background task that fires on a schedule.',
	),
	backgroundStopFailed: message(
		'agentConversationComposer.background.stopFailed',
		"Shown when the Agent did not stop a background task; title is the task's name.",
	),
	backgroundSubagent: message(
		'agentConversationComposer.background.subagent',
		'Accessible name of the icon of a background task that is a subagent.',
	),
	backgroundSubagents: message(
		'agentConversationComposer.background.subagents',
		'Button that shows or hides the subagents that work in the background, where all of the background tasks are subagents.',
	),
	backgroundSummary: message(
		'agentConversationComposer.background.summary',
		'Button that shows or hides the tasks the Agent runs in the background.',
	),
	backgroundUnknown: message(
		'agentConversationComposer.background.unknown',
		'State of a background task the Agent no longer reports on.',
	),
	backgroundWaiting: message(
		'agentConversationComposer.background.waiting',
		'State of a background task that waits for something.',
	),
	discardAndSend: message(
		'agentConversationComposer.discardAndSend',
		'Button on the line above the input box that says a long text left unsent keeps a message from going: discards that text, then sends the message.',
	),
	discardUnsure: message(
		'agentConversationComposer.discardUnsure',
		'Line above the input box: nothing showed whether the long text left unsent was discarded, so the message the person asked to send after it stayed in the box.',
	),
	collaborationDefaultDescription: message(
		'agentConversationComposer.collaboration.defaultDescription',
		'What Codex does in its default collaboration mode.',
	),
	collaborationPlanDescription: message(
		'agentConversationComposer.collaboration.planDescription',
		'What Codex does in its plan collaboration mode.',
	),
	commandCompact: message(
		'agentConversationComposer.command.compact',
		"What the Agent's command to compact does, in its row of the command menu; agent is the Agent's name.",
	),
	commandAfterTurn: message(
		'agentConversationComposer.command.afterTurn',
		"Why a message cannot be sent now: it is one of the Agent's commands that goes to another conversation, which waits for the turn under way; command is the command, such as /rewind.",
	),
	commandContext: message(
		'agentConversationComposer.command.context',
		"What the Agent's command to show its context does, in its row of the command menu: it opens the usage details.",
	),
	commandEarlier: message(
		'agentConversationComposer.command.earlier',
		"What the Agent's command to resume an earlier conversation does, in its row of the command menu.",
	),
	commandFork: message(
		'agentConversationComposer.command.fork',
		"What the Agent's command to go on in a copy of the conversation does, in its row of the command menu.",
	),
	commandFresh: message(
		'agentConversationComposer.command.fresh',
		"What the Agent's command to start a new conversation does, in its row of the command menu.",
	),
	commandGroupAgent: message(
		'agentConversationComposer.command.group.agent',
		"Heading in the input box's command menu: the Agent's commands that fit no other group; agent is the Agent's name.",
	),
	commandGroupConversation: message(
		'agentConversationComposer.command.group.conversation',
		"Heading in the input box's command menu: commands that start, compact or go to another conversation.",
	),
	commandGroupModel: message(
		'agentConversationComposer.command.group.model',
		"Heading in the input box's command menu: commands that change the Agent's model or modes.",
	),
	commandGroupRecent: message(
		'agentConversationComposer.command.group.recent',
		"Heading in the input box's command menu: the commands the person used last, up to five.",
	),
	commandGroupSkill: message(
		'agentConversationComposer.command.group.skill',
		"Heading in the input box's command menu: the Agent's skills, from its own folders.",
	),
	commandGroupView: message(
		'agentConversationComposer.command.group.view',
		"Heading in the input box's command menu: commands that show something, such as usage.",
	),
	commandGroupYours: message(
		'agentConversationComposer.command.group.yours',
		"Heading in the input box's command menu: commands the person wrote for the Agent themselves.",
	),
	commandHelp: message(
		'agentConversationComposer.command.help',
		"What the Agent's /help command does here, in its row of the command menu: it opens that menu with all commands.",
	),
	commandModel: message(
		'agentConversationComposer.command.model',
		"What the Agent's command to change its model does, in its row of the command menu: it opens the model menu below.",
	),
	commandNeeds: message(
		'agentConversationComposer.command.needs',
		"Why a message was not sent: it is one of the Agent's commands alone, and the command needs something after it; command is the command, such as /add-dir, and argument what it needs, as the input box shows it after the command, such as <folder>.",
	),
	commandNotHere: message(
		'agentConversationComposer.command.notHere',
		"Why a message cannot be sent: it is one of the Agent's commands that works only on a screen or in a program of its own; command is the command, such as /voice.",
	),
	commandOpen: message(
		'agentConversationComposer.command.open',
		'What the /open command does here, in its row of the command menu: it opens the file named after it in Orchbee.',
	),
	commandOpenArgument: message(
		'agentConversationComposer.command.openArgument',
		'What must follow the /open command, shown faint after it in the input box.',
	),
	commandUsage: message(
		'agentConversationComposer.command.usage',
		"What the Agent's command to show its usage does, in its row of the command menu: it opens the usage details.",
	),
	compactFailed: message(
		'agentConversationComposer.compact.failed',
		'Shown when the Agent did not compact the earlier messages after the person asked it to; a reason may follow.',
	),
	compactNothing: message(
		'agentConversationComposer.compact.nothing',
		'Why the Agent did not compact, as the reason after a colon: it took the command and did nothing, as it does when there is little to compact.',
	),
	controlAgentDefaultModeName: message(
		'agentConversationComposer.control.agentDefaultModeName',
		"The value of an Agent's mode before it starts, where the person chose none: the Agent starts in the mode it is set to itself. Also the name of Antigravity's own default mode while it runs.",
	),
	controlAgentDefaultModelName: message(
		'agentConversationComposer.control.agentDefaultModelName',
		"The value of an Agent's model before it starts, where the person chose none: the Agent starts with the model it is set to itself.",
	),
	controlAgentDefaultMode: message(
		'agentConversationComposer.control.agentDefaultMode',
		"What the default mode means, under it in the mode menu before an Agent starts; agent is the Agent's name.",
	),
	controlAgentDefaultModel: message(
		'agentConversationComposer.control.agentDefaultModel',
		"What the default model means, under it in the model menu before an Agent starts; agent is the Agent's name.",
	),
	controlCustom: message(
		'agentConversationComposer.control.custom',
		"A setting's value when the Agent reports one outside its list without a name Orchbee knows, such as permissions set up by hand.",
	),
	controlFailed: message(
		'agentConversationComposer.control.failed',
		'Shown when the Agent did not change a setting; value is the value the person chose.',
	),
	controlLabel: message(
		'agentConversationComposer.control.label',
		"Accessible name of the button that shows one of the Agent's settings and opens its choices.",
	),
	controlLocked: message(
		'agentConversationComposer.control.locked',
		"In a setting's menu while the Agent works and the setting cannot change.",
	),
	controlModelEffort: message(
		'agentConversationComposer.control.modelEffort',
		"The button for the model under the input box, with the effort it thinks with after it, as 'Opus 5.5 · High'. model and effort are their names.",
	),
	controlMore: message(
		'agentConversationComposer.control.more',
		'Button that holds the settings there is no room to show beside the input box.',
	),
	controlNoValues: message(
		'agentConversationComposer.control.noValues',
		"In a setting's menu where the Agent gives no values to choose from and its own list cannot show; agent is the Agent's name.",
	),
	controlStopped: message(
		'agentConversationComposer.control.stopped',
		'Shown when changing a setting stopped partway: value is the value the person chose, stopped the one the Agent is at now.',
	),
	controlStoppedFreer: message(
		'agentConversationComposer.control.stoppedFreer',
		'As control.stopped, where the Agent asks the person less in the mode it stopped at than before.',
	),
	controlSwitching: message(
		'agentConversationComposer.control.switching',
		"On a setting's button once the person chose a value, until the Agent reports it.",
	),
	dealWithAbove: message(
		'agentConversationComposer.dealWithAbove',
		'Why the message cannot be sent, or a setting cannot change: the Agent waits on a step that shows above the input box.',
	),
	deliveryAfterTurn: message(
		'agentConversationComposer.queue.afterTurn',
		'How a queued message reaches the Agent: once its turn ends.',
	),
	deliveryIntoTurn: message(
		'agentConversationComposer.queue.intoTurn',
		'How a queued message reaches the Agent: during its turn, at its next step.',
	),
	disabledDisconnected: message(
		'agentConversationComposer.disabled.disconnected',
		"Why nothing can be sent: Orchbee lost its connection to the Agent; agent is the Agent's name.",
	),
	disabledEnded: message(
		'agentConversationComposer.disabled.ended',
		"Why nothing can be sent: the Agent's program has exited; agent is the Agent's name.",
	),
	disabledReplay: message(
		'agentConversationComposer.disabled.replay',
		'Why nothing can be sent: the conversation shows a record or a replay of one, not a running Agent.',
	),
	disabledSubagent: message(
		'agentConversationComposer.disabled.subagent',
		"Why nothing can be sent in a subagent's conversation: the subagent takes messages only from the main Agent that started it.",
	),
	dismiss: message(
		'agentConversationComposer.dismiss',
		'Accessible name of the button that closes a note above the input box.',
	),
	dividerEffort: message(
		'agentConversationComposer.divider.effort',
		"Line between turns where the Agent's reasoning effort changed; value is the new effort.",
	),
	dividerJoin: message(
		'agentConversationComposer.divider.join',
		'Joins two settings that changed at once on one line between turns.',
	),
	dividerMode: message(
		'agentConversationComposer.divider.mode',
		"Line between turns where one of the Agent's modes changed; value is the new mode.",
	),
	dividerModel: message(
		'agentConversationComposer.divider.model',
		"Line between turns where the Agent's model changed; value is the new model's name.",
	),
	draftKept: message(
		'agentConversationComposer.draftKept',
		'Above the input box while what the Agent asks stands in its place: that the message the person had begun is still there; text is its first line.',
	),
	draftKeptPieces: message(
		'agentConversationComposer.draftKept.pieces',
		'Above the input box while what the Agent asks stands in its place: that the files, pasted texts or quotes the person had added to a message without words are still there.',
	),
	effortDefault: message(
		'agentConversationComposer.effort.default',
		'Reasoning effort value of a model listed without one, beside the same model at low, medium or high: the effort the model has by itself.',
	),
	effortDefaultDescription: message(
		'agentConversationComposer.effort.defaultDescription',
		'Under the scale of reasoning efforts: what the effort a model has by itself means.',
	),
	effortHigh: message('agentConversationComposer.effort.high', 'Reasoning effort value high.'),
	effortHighDescription: message(
		'agentConversationComposer.effort.highDescription',
		'Under the scale of reasoning efforts: what high is good for.',
	),
	effortLow: message('agentConversationComposer.effort.low', 'Reasoning effort value low.'),
	effortLowDescription: message(
		'agentConversationComposer.effort.lowDescription',
		'Under the scale of reasoning efforts: what low is good for.',
	),
	effortMax: message(
		'agentConversationComposer.effort.max',
		'Reasoning effort value max, the highest.',
	),
	effortMaxDescription: message(
		'agentConversationComposer.effort.maxDescription',
		'Under the scale of reasoning efforts: what max means.',
	),
	effortMedium: message(
		'agentConversationComposer.effort.medium',
		'Reasoning effort value medium.',
	),
	effortMediumDescription: message(
		'agentConversationComposer.effort.mediumDescription',
		'Under the scale of reasoning efforts: what medium is good for.',
	),
	effortMinimal: message(
		'agentConversationComposer.effort.minimal',
		'Reasoning effort value minimal, below low.',
	),
	effortMinimalDescription: message(
		'agentConversationComposer.effort.minimalDescription',
		'Under the scale of reasoning efforts: what minimal means.',
	),
	effortNone: message(
		'agentConversationComposer.effort.none',
		'Reasoning effort value none: the model answers without thinking first.',
	),
	effortNoneDescription: message(
		'agentConversationComposer.effort.noneDescription',
		'Under the scale of reasoning efforts: what none means.',
	),
	effortXhigh: message(
		'agentConversationComposer.effort.xhigh',
		'Reasoning effort value xhigh, above high.',
	),
	effortXhighDescription: message(
		'agentConversationComposer.effort.xhighDescription',
		'Under the scale of reasoning efforts: what xhigh is good for.',
	),
	groupCollaboration: message(
		'agentConversationComposer.control.collaboration',
		"Name of the Agent's group of modes that decide whether it plans first.",
	),
	groupEffort: message(
		'agentConversationComposer.control.effort',
		"Name of the Agent's reasoning effort setting.",
	),
	groupMode: message(
		'agentConversationComposer.control.mode',
		"Name of one of the Agent's modes where it gives the group no name.",
	),
	groupModel: message(
		'agentConversationComposer.control.model',
		"Name of the Agent's model setting.",
	),
	groupPermissions: message(
		'agentConversationComposer.control.permissions',
		"Name of the Agent's group of modes that decide what it asks before doing.",
	),
	exitArmed: message(
		'agentConversationComposer.exit.armed',
		"Line above the input box after the person pressed Ctrl+C, once the Agent says in its terminal that the next one ends it; keys is the keyboard shortcut, as Ctrl+C, and agent is the Agent's name.",
	),
	exitKeyNotTyped: message(
		'agentConversationComposer.exit.notTyped',
		"Shown when the person's Ctrl+C could not be typed into the Agent's terminal; keys is the keyboard shortcut, as Ctrl+C, and agent is the Agent's name.",
	),
	inputLabel: message(
		'agentConversationComposer.input.label',
		"Accessible name of the conversation's input box; agent is the Agent's name, such as Claude Code.",
	),
	mentionFile: message(
		'agentConversationComposer.add.mention',
		"Item of the input box's add menu, or the add button's name where it does nothing else: starts a mention, which lists the files and folders in the Agent's folder to pick from, as typing @ does.",
	),
	modeAcceptEdits: message(
		'agentConversationComposer.mode.acceptEdits',
		"The Agent's mode that edits files without asking.",
	),
	modeAcceptEditsDescription: message(
		'agentConversationComposer.mode.acceptEditsDescription',
		'What the Agent does in the mode that edits files without asking.',
	),
	modeAcceptEditsRestDescription: message(
		'agentConversationComposer.mode.acceptEditsRestDescription',
		"What Antigravity does in the mode that edits files without asking; agent is the Agent's name.",
	),
	modeAsksNothing: message(
		'agentConversationComposer.mode.asksNothing',
		'What the Agent does in a mode that asks nothing before acting.',
	),
	modeAuto: message(
		'agentConversationComposer.mode.auto',
		"The Agent's mode that decides for itself what to ask.",
	),
	modeAutoDescription: message(
		'agentConversationComposer.mode.autoDescription',
		'What Claude Code does in its auto mode.',
	),
	modeBypassPermissions: message(
		'agentConversationComposer.mode.bypassPermissions',
		"Claude Code's mode that asks nothing.",
	),
	modeAsksFirst: message(
		'agentConversationComposer.mode.asksFirst',
		'The permission mode in which the Agent asks before it changes files or runs commands.',
	),
	modeDefault: message(
		'agentConversationComposer.mode.default',
		"Codex's default collaboration mode.",
	),
	modeDefaultDescription: message(
		'agentConversationComposer.mode.defaultDescription',
		'What the Agent does in the mode in which it asks first.',
	),
	modeDefaultOwnDescription: message(
		'agentConversationComposer.mode.defaultOwnDescription',
		"What Antigravity does in its default mode, where its own permission setting decides what it asks; agent is the Agent's name.",
	),
	modeFullAccess: message(
		'agentConversationComposer.mode.fullAccess',
		"Codex's permission mode that asks nothing and has no sandbox.",
	),
	modeFullAccessDescription: message(
		'agentConversationComposer.mode.fullAccessDescription',
		'What Codex does in its full-access permission mode.',
	),
	modeNotOffered: message(
		'agentConversationComposer.mode.notOffered',
		"Why a mode cannot be chosen: the Agent leaves it out on this computer; agent is the Agent's name. Follows the note that a mode did not change, or stands under the mode in the menu.",
	),
	modePlan: message(
		'agentConversationComposer.mode.plan',
		"The Agent's mode that investigates and plans first.",
	),
	modePlanDescription: message(
		'agentConversationComposer.mode.planDescription',
		'What the Agent does in its plan mode. It is only told to plan first, and what it does all the same may ask nobody, so this promises no more than the order.',
	),
	modeReadOnly: message(
		'agentConversationComposer.mode.readOnly',
		"Codex's permission mode that can only look.",
	),
	modeReadOnlyDescription: message(
		'agentConversationComposer.mode.readOnlyDescription',
		'What Codex does in its read-only permission mode.',
	),
	modeSandboxAutoDescription: message(
		'agentConversationComposer.mode.sandboxAutoDescription',
		'What Antigravity does in its auto mode.',
	),
	modeWorkspaceAutoDescription: message(
		'agentConversationComposer.mode.workspaceAutoDescription',
		'What Codex does in its Auto permission mode.',
	),
	modelListCloseFailed: message(
		'agentConversationComposer.modelList.closeFailed',
		"Shown when the Agent's list of models stayed open; a reason may follow.",
	),
	modelListOpenFailed: message(
		'agentConversationComposer.modelList.openFailed',
		"In the model menu when the Agent's list of models did not open; a reason may follow.",
	),
	modelListOpening: message(
		'agentConversationComposer.modelList.opening',
		"In the model menu while the Agent's list of models opens.",
	),
	modelSearch: message(
		'agentConversationComposer.modelList.search',
		"Placeholder and accessible name of the field that finds a model in the model menu's long list.",
	),
	modelNoMatch: message(
		'agentConversationComposer.modelList.noMatch',
		'In the model menu while no model holds the words typed in its search field.',
	),
	modelListCut: message(
		'agentConversationComposer.modelList.cut',
		"Under the models in the model menu, when the Agent's window, sized by another device that shows it, is too small for all of them. {agent} is a product name.",
	),
	notDiscarded: message(
		'agentConversationComposer.notDiscarded',
		'Line above the input box: the long text left unsent, which kept a message from going, was not discarded; the reason follows where there is one.',
	),
	notSent: message(
		'agentConversationComposer.notSent',
		'Shown when the Agent said a message did not arrive, whose text and files are back in the input box.',
	),
	handedBack: message(
		'agentConversationComposer.handedBack',
		'Line above the input box: a text that had not reached the Agent, as messages still waiting when the person stopped it, was put into the box.',
	),
	optionAfterTurn: message(
		'agentConversationComposer.option.afterTurn',
		"Under a value in a setting's menu that can be chosen only once the Agent's turn ends.",
	),
	optionFromNextMessage: message(
		'agentConversationComposer.option.fromNextMessage',
		"Under a value in a setting's menu while the Agent works: chosen now, it counts only from the person's next message.",
	),
	otherWays: message(
		'agentConversationComposer.send.otherWays',
		'Accessible name of the arrow beside the send button that lists the other ways to send while the Agent works.',
	),
	pastedCharacters: message(
		'agentConversationComposer.pasted.characters',
		'A long text of few lines the person pasted, shown as one block in the input box and sent as it is; count is how many characters it has.',
	),
	pastedLines: message(
		'agentConversationComposer.pasted.lines',
		'A long text the person pasted, shown as one block in the input box and sent as it is; lines is how many lines it has.',
	),
	pastedList: message(
		'agentConversationComposer.pasted.list',
		'Accessible name of the long texts the person pasted into the input box, each shown as one block.',
	),
	pastedRemove: message(
		'agentConversationComposer.pasted.remove',
		'Button on a block of pasted text in the input box that takes it out of the message.',
	),
	placeholderAfterTurn: message(
		'agentConversationComposer.placeholder.afterTurn',
		'What the empty input box shows while the Agent works, when Enter queues the message until the turn ends.',
	),
	placeholderIdle: message(
		'agentConversationComposer.placeholder.idle',
		"What the empty input box shows while the Agent is idle, which says what Enter does; agent is the Agent's name.",
	),
	placeholderIntoTurn: message(
		'agentConversationComposer.placeholder.intoTurn',
		'What the empty input box shows while the Agent works, when Enter shows the message to it during the turn.',
	),
	placeholderStopAndSend: message(
		'agentConversationComposer.placeholder.stopAndSend',
		'What the empty input box shows while the Agent works, when Enter stops it and then sends the message.',
	),
	putBack: message(
		'agentConversationComposer.putBack',
		'Button under a message not confirmed as sent that takes it out of the conversation and back into the input box.',
	),
	queueEdit: message(
		'agentConversationComposer.queue.edit',
		'Button that takes a queued message back into the input box to edit it.',
	),
	queueEditBlocked: message(
		'agentConversationComposer.queue.editBlocked',
		'Why a queued message cannot be edited: the input box holds text already.',
	),
	queueEditFailed: message(
		'agentConversationComposer.queue.editFailed',
		'Shown when the Agent did not give a queued message back to edit.',
	),
	queueLabel: message(
		'agentConversationComposer.queue.label',
		'Accessible name of the list of messages waiting for the Agent to take them.',
	),
	queueRemove: message(
		'agentConversationComposer.queue.remove',
		'Button that removes a queued message.',
	),
	queueRemoveFailed: message(
		'agentConversationComposer.queue.removeFailed',
		'Shown when the Agent did not remove a queued message.',
	),
	queueRemoving: message(
		'agentConversationComposer.queue.removing',
		'On a queued message once the person pressed Remove, until the Agent confirms.',
	),
	queueSendNow: message(
		'agentConversationComposer.queue.sendNow',
		'Button that sends a queued message without waiting.',
	),
	queueSendNowFailed: message(
		'agentConversationComposer.queue.sendNowFailed',
		'Shown when the Agent did not send a queued message at once.',
	),
	queueSummary: message(
		'agentConversationComposer.queue.summary',
		'Button that shows or hides the messages waiting for the Agent to take them.',
	),
	queueTaking: message(
		'agentConversationComposer.queue.taking',
		'On a queued message once the person pressed Edit, until the Agent gives it back.',
	),
	queuedInstead: message(
		'agentConversationComposer.queuedInstead',
		'Shown when a message the person sent into the turn under way could not go now, and waits in the queue until the turn ends.',
	),
	quotaChip: message(
		'agentConversationComposer.usage.quotaChip',
		"Button shown when the Agent reports the person's usage limit nearly reached; time is when it resets.",
	),
	quotaChipNoReset: message(
		'agentConversationComposer.usage.quotaChipNoReset',
		"Button shown when the Agent reports the person's usage limit nearly reached, without saying when it resets.",
	),
	quoteRemove: message(
		'agentConversationComposer.quote.remove',
		'Button on a text of the conversation the message quotes, above the input box, that takes the quote out of the message.',
	),
	quotesLabel: message(
		'agentConversationComposer.quote.list',
		'Accessible name of the texts of the conversation that the message quotes, listed above the input box.',
	),
	refusedAgentGone: message(
		'agentConversationComposer.refused.agentGone',
		"Why Orchbee did not do what the person asked of the Agent: the Agent's program exited; agent is the Agent's name.",
	),
	refusedBusy: message(
		'agentConversationComposer.refused.busy',
		'Why Orchbee did not do what the person asked of the Agent: it was still doing an earlier request.',
	),
	refusedDraftPresent: message(
		'agentConversationComposer.refused.draftPresent',
		'Why Orchbee did not send the message: the Agent still holds a long text nobody sent, of which its screen shows only a part.',
	),
	refusedNoEffect: message(
		'agentConversationComposer.refused.noEffect',
		"Why Orchbee did not finish what the person asked of the Agent: what it did showed no effect; agent is the Agent's name.",
	),
	refusedNotDelivered: message(
		'agentConversationComposer.refused.notDelivered',
		"Why Orchbee did not do what the person asked of the Agent: the request did not reach the Agent; agent is the Agent's name.",
	),
	refusedPersonTyped: message(
		'agentConversationComposer.refused.personTyped',
		"Why Orchbee did not finish what the person asked of the Agent: other typing reached the Agent meanwhile; agent is the Agent's name.",
	),
	refusedStateChanged: message(
		'agentConversationComposer.refused.stateChanged',
		"Why Orchbee did not do what the person asked of the Agent: the Agent no longer showed what the person decided on; agent is the Agent's name.",
	),
	refusedTerminalChanged: message(
		'agentConversationComposer.refused.terminalChanged',
		"Why Orchbee did not do what the person asked of the Agent: the Panel now holds another Agent, or none; agent is the Agent's name.",
	),
	refusedTerminalTooOld: message(
		'agentConversationComposer.refused.terminalTooOld',
		"Why Orchbee did not do what the person asked of the Agent: its terminal could not move to the new version at an update and is listed under 'Terminals on the old version', where Restart moves it; agent is the Agent's name.",
	),
	refusedTooLong: message(
		'agentConversationComposer.refused.tooLong',
		'Why a message was not sent: it is longer than the Agent takes at once.',
	),
	refusedTurnRunning: message(
		'agentConversationComposer.refused.turnRunning',
		"Why Orchbee did not do what the person asked of the Agent: the Agent, or a subagent it started, is still working; agent is the Agent's name.",
	),
	refusedUnknownCommand: message(
		'agentConversationComposer.refused.unknownCommand',
		"Why Orchbee did not do something, after a colon: the message named a command the Agent does not know; agent is the Agent's name.",
	),
	refusedUnknownScreen: message(
		'agentConversationComposer.refused.unknownScreen',
		"Why Orchbee did not do what the person asked of the Agent: it cannot read what the Agent shows, which then shows in the conversation as the Agent draws it; agent is the Agent's name.",
	),
	refusedUnreachable: message(
		'agentConversationComposer.refused.unreachable',
		"Why Orchbee did not do what the person asked of the Agent: the request did not reach the Session; agent is the Agent's name.",
	),
	refusedUnsendable: message(
		'agentConversationComposer.refused.unsendable',
		"Why a message was not sent: it holds control characters the Agent does not take; agent is the Agent's name.",
	),
	refusedUnsupported: message(
		'agentConversationComposer.refused.unsupported',
		'Why Orchbee did not do what the person asked of the Agent: the conversation cannot ask it of the Agent yet.',
	),
	send: message(
		'agentConversationComposer.send',
		'Button that sends the message to an idle Agent.',
	),
	sendAfterTurn: message(
		'agentConversationComposer.send.afterTurn',
		"Button or menu item that queues the message until the Agent's turn ends.",
	),
	sendIntoTurn: message(
		'agentConversationComposer.send.intoTurn',
		'Button or menu item that shows the message to the Agent during its turn.',
	),
	sendStopAndSend: message(
		'agentConversationComposer.send.stopAndSend',
		"Button or menu item that stops the Agent's turn and then sends the message.",
	),
	sending: message(
		'agentConversationComposer.sending',
		'Under a message the person sent, until the Agent confirms taking it.',
	),
	shortcutFocusRequest: message(
		'agentConversationComposer.shortcut.focusRequest',
		'Name of the keyboard shortcut that moves focus to what the Agent asks of the person.',
	),
	shortcutInterrupt: message(
		'agentConversationComposer.shortcut.interrupt',
		"Name of the keyboard shortcut, Ctrl+C, that the Agent takes as in its terminal: it stops what is under way, and pressed twice in a row ends the Agent's program.",
	),
	shortcutSendOtherWay: message(
		'agentConversationComposer.shortcut.sendOtherWay',
		"Name of the shortcut that sends the message to a busy Agent the other common way: into this turn now where the Agent's default is after it, and after it otherwise.",
	),
	shortcutStop: message(
		'agentConversationComposer.shortcut.stop',
		"Name of the keyboard shortcut that stops the Agent's turn.",
	),
	stop: message('agentConversationComposer.stop', "Button that stops the Agent's turn."),
	stopFailed: message(
		'agentConversationComposer.stop.failed',
		"Shown when the Agent said it could not stop; agent is the Agent's name.",
	),
	stopNoResponse: message(
		'agentConversationComposer.stop.noResponse',
		"Shown when the Agent did not confirm stopping within 10 seconds of the person pressing Stop; agent is the Agent's name.",
	),
	stopWaiting: message(
		'agentConversationComposer.stop.waiting',
		'Names the stop button while the Agent waits for a command the person ran in their own shell: the Agent stops waiting and takes messages again, but the command itself goes on, as nothing here can stop it.',
	),
	stoppedQueue: message(
		'agentConversationComposer.stop.queueKept',
		"Shown once the Agent stopped at the person's word while messages still wait in its queue, which are not sent by themselves.",
	),
	stopping: message(
		'agentConversationComposer.stopping',
		'What a stop button shows once pressed, until the Agent confirms it stopped.',
	),
	suggestionCommands: message(
		'agentConversationComposer.suggestion.commands',
		"Accessible name of the list of the Agent's commands after the person typed /.",
	),
	suggestionFiles: message(
		'agentConversationComposer.suggestion.files',
		'Accessible name of the list of files to mention after the person typed @.',
	),
	suggestionLooking: message(
		'agentConversationComposer.suggestion.looking',
		'In the list of files or commands while none has arrived yet.',
	),
	suggestionMore: message(
		'agentConversationComposer.suggestion.more',
		'At the end of the list of files or commands while more may still arrive.',
	),
	suggestionNoCommands: message(
		'agentConversationComposer.suggestion.noCommands',
		'In the list of commands when none matches what was typed after /.',
	),
	suggestionNoFiles: message(
		'agentConversationComposer.suggestion.noFiles',
		'In the list of files to mention when none matches what was typed after @.',
	),
	tryAgain: message(
		'agentConversationComposer.tryAgain',
		'Button that does again what did not work, such as stopping the Agent or reading a file.',
	),
	unsure: message(
		'agentConversationComposer.unsure',
		'Under a message the person sent when the Agent has not confirmed taking it within 10 seconds, so it may or may not have arrived.',
	),
	usageCompactNow: message(
		'agentConversationComposer.usage.compactNow',
		"Button in the details of the Agent's context: has the Agent compact the earlier messages now rather than once the context fills up.",
	),
	usageCompacted: message(
		'agentConversationComposer.usage.compacted',
		"In the details of the Agent's context right after it was compacted: how much is used is not known until the Agent answers again.",
	),
	usageCompactsAt: message(
		'agentConversationComposer.usage.compactsAt',
		"In the details of the Agent's context: when the Agent compacts the earlier messages by itself; at is a number of tokens as '190K', agent the Agent's name.",
	),
	usageCompactsNext: message(
		'agentConversationComposer.usage.compactsNext',
		"In the details of the Agent's context once it is full: the Agent compacts the earlier messages before it asks its model again; agent is the Agent's name.",
	),
	usageCompactsWhenFull: message(
		'agentConversationComposer.usage.compactsWhenFull',
		"In the details of the Agent's context where the Agent does not say at how many tokens it compacts the earlier messages by itself; agent is the Agent's name.",
	),
	usageContext: message(
		'agentConversationComposer.usage.context',
		"Heading of the details of the Agent's context: how much of it is used, how much is left, and when the Agent compacts it.",
	),
	usageContextChip: message(
		'agentConversationComposer.usage.contextChip',
		"Button under the input box where the Agent does not say how much context it has: how much is used, as '104K' tokens.",
	),
	usageContextCompacted: message(
		'agentConversationComposer.usage.contextCompacted',
		'Accessible name of the context button right after the Agent compacted the conversation.',
	),
	usageContextDetails: message(
		'agentConversationComposer.usage.contextDetails',
		"Button in the details of the Agent's context: has the Agent show what fills it, part by part.",
	),
	usageContextFill: message(
		'agentConversationComposer.usage.contextFill',
		"Accessible name of the context button, which draws the share as a ring; left is how much is left until the Agent compacts, as '86K' tokens.",
	),
	usageContextTaken: message(
		'agentConversationComposer.usage.contextTaken',
		"Accessible name of the context button where the Agent does not say how much context it has; used is a number of tokens as '104K'.",
	),
	usageCost: message(
		'agentConversationComposer.usage.cost',
		'In the usage details: what the conversation cost.',
	),
	usageDuration: message(
		'agentConversationComposer.usage.duration',
		'In the usage details: how long the conversation has run.',
	),
	usageLabel: message(
		'agentConversationComposer.usage.label',
		"Accessible name of the details of the Agent's context and usage.",
	),
	usageLeft: message(
		'agentConversationComposer.usage.left',
		"In the details of the Agent's context, at the end of the bar: how much is left until the Agent compacts the earlier messages, as '86K' tokens.",
	),
	usageUsed: message(
		'agentConversationComposer.usage.used',
		"In the details of the Agent's context, at the start of the bar: how much is used, as '104K' tokens.",
	),
	waitForTurn: message(
		'agentConversationComposer.waitForTurn',
		'Why the message cannot be sent: the Agent takes no message until its turn ends.',
	),
	waitForStep: message(
		'agentConversationComposer.waitForStep',
		'Why the input box takes no message while a subagent waits for an answer that cannot be given here, as the card above it says.',
	),
	withReason: message(
		'agentConversationComposer.withReason',
		'A note followed by the reason the Agent gave, in its own words.',
	),
});
