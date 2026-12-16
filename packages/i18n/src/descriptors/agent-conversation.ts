import { defineMessages } from 'react-intl';

import { enUSAgentConversationMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSAgentConversationMessages);

/** The view of an Agent’s conversation: its turns, steps, answers and the lines between them. */
export const agentConversationMessages = defineMessages({
	backgroundFailed: message(
		'agentConversation.trigger.backgroundFailed',
		'Line that starts a turn after a background command failed.',
	),
	backgroundFinished: message(
		'agentConversation.trigger.backgroundFinished',
		'Line that starts a turn the Agent took up when a background command finished.',
	),
	backgroundStopped: message(
		'agentConversation.trigger.backgroundStopped',
		'Line that starts a turn after a background command was stopped.',
	),
	changesMore: message(
		'agentConversation.changes.more',
		'Row across the bottom of the list of files a turn changed that shows the rest of them.',
	),
	changesTitle: message(
		'agentConversation.changes.title',
		'Heading of the list of files a turn changed, under its answer.',
	),
	collapse: message(
		'agentConversation.fold.collapse',
		'Button on an opened fold line, kept at the top while its steps scroll, that folds them again.',
	),
	commandLines: message(
		'agentConversation.step.commandLines',
		'After a command’s first line on a step row, how many lines the whole command has.',
	),
	compaction: message(
		'agentConversation.divider.compaction',
		'Line across the conversation where the Agent compacted it; opens the summary.',
	),
	copied: message(
		'agentConversation.details.copied',
		'What a copy icon button’s tooltip and screen reader say for a moment once the copy is on the clipboard.',
	),
	copyAnswer: message(
		'agentConversation.details.copyAnswer',
		'Tooltip and accessible name of the icon button under an Agent’s answer that copies all of it.',
	),
	copyCommand: message(
		'agentConversation.details.copyCommand',
		'Tooltip and accessible name of the icon button that copies a command a step ran.',
	),
	copyFailed: message(
		'agentConversation.details.copyFailed',
		'Beside a copy icon button for a moment when the clipboard refused the copy.',
	),
	copyMessage: message(
		'agentConversation.details.copyMessage',
		'Tooltip and accessible name of the icon button under a person’s message that copies it.',
	),
	copyOutput: message(
		'agentConversation.details.copyOutput',
		'Tooltip and accessible name of the icon button over a command’s output that copies all of it.',
	),
	diffCreated: message('agentConversation.diff.created', 'Mark beside a file the Agent created.'),
	diffDeleted: message('agentConversation.diff.deleted', 'Mark beside a file the Agent deleted.'),
	diffDeletedWhole: message(
		'agentConversation.diff.deletedWhole',
		'In place of the change to a file the Agent deleted.',
	),
	diffNoContent: message(
		'agentConversation.diff.noContent',
		'In place of a change whose record holds no diff.',
	),
	diffRenamedTo: message(
		'agentConversation.diff.renamedTo',
		'Mark beside a file the Agent renamed.',
	),
	durationHours: message(
		'agentConversation.duration.hours',
		'How long something took, an hour or more; {minutes} is always two digits.',
	),
	durationInstant: message(
		'agentConversation.duration.instant',
		'How long something took, when it took less than a second.',
	),
	durationMinutes: message(
		'agentConversation.duration.minutes',
		'How long something took, under an hour; {seconds} is always two digits.',
	),
	durationSeconds: message(
		'agentConversation.duration.seconds',
		'How long something took, under a minute; {seconds} is the seconds.',
	),
	errorTitle: message(
		'agentConversation.error.title',
		'Title of a card for an error that stopped the Agent.',
	),
	failedCount: message(
		'agentConversation.fold.failedCount',
		'A count of steps, `text`, followed by how many of them failed; not shown in red.',
	),
	foldChanged: message(
		'agentConversation.fold.changed',
		'Part of a turn’s fold line: how many files the Agent changed.',
	),
	foldDuration: message(
		'agentConversation.fold.duration',
		'Start of the line a turn’s steps fold into: how long the turn took; {duration} is a duration.',
	),
	foldFailed: message(
		'agentConversation.fold.failed',
		'Start of the line a turn’s steps fold into, in red, when an error ended the turn.',
	),
	foldInterrupted: message(
		'agentConversation.fold.interrupted',
		'Start of the line a turn’s steps fold into, when the person stopped the turn.',
	),
	foldNoAnswer: message(
		'agentConversation.fold.noAnswer',
		'End of the line a turn’s steps fold into, when the turn ended without the Agent writing an answer.',
	),
	foldOther: message(
		'agentConversation.fold.other',
		'Last part of a turn’s fold line: the steps none of the other parts counts.',
	),
	foldRan: message(
		'agentConversation.fold.ran',
		'Part of a turn’s fold line: how many commands the Agent ran.',
	),
	foldRead: message(
		'agentConversation.fold.read',
		'Part of a turn’s fold line: how many files the Agent read.',
	),
	foldSearched: message(
		'agentConversation.fold.searched',
		'Part of a turn’s fold line: how many searches the Agent made.',
	),
	foldSubagents: message(
		'agentConversation.fold.subagents',
		'Part of a turn’s fold line: how many subagents the Agent started.',
	),
	foldTruncated: message(
		'agentConversation.fold.truncated',
		'Line a turn’s steps fold into, when the Agent’s record stops before the turn ended.',
	),
	foldWeb: message(
		'agentConversation.fold.web',
		'Part of a turn’s fold line: how many times the Agent searched or opened the web.',
	),
	groupChange: message(
		'agentConversation.group.change',
		'Row that several changes to files one after another merge into.',
	),
	groupRead: message(
		'agentConversation.group.read',
		'Row that several reads one after another merge into.',
	),
	groupRun: message(
		'agentConversation.group.run',
		'Row that several commands one after another merge into.',
	),
	groupSearch: message(
		'agentConversation.group.search',
		'Row that several searches one after another merge into.',
	),
	groupTool: message(
		'agentConversation.group.tool',
		'Row that several calls of other tools one after another merge into.',
	),
	groupWeb: message(
		'agentConversation.group.web',
		'Row that several web searches and pages one after another merge into.',
	),
	imageGone: message(
		'agentConversation.message.imageGone',
		'In place of an image the record no longer holds.',
	),
	input: message('agentConversation.details.input', 'Heading of what a tool was called with.'),
	label: message(
		'agentConversation.view.label',
		'Accessible name of a conversation view; {title} is the conversation’s title.',
	),
	lineCut: message('agentConversation.details.lineCut', 'At the end of a cut long line of output.'),
	linesAdded: message('agentConversation.lines.added', 'Lines added to files, in green.'),
	linesRemoved: message('agentConversation.lines.removed', 'Lines removed from files.'),
	longerExplanation: message(
		'agentConversation.fold.longerExplanation',
		'Link at the end of a fold line that opens the steps at a text the Agent wrote there, much longer than its answer.',
	),
	messageImage: message(
		'agentConversation.message.image',
		'Accessible name of an image a message holds.',
	),
	midTurn: message(
		'agentConversation.message.midTurn',
		'Small label on a message the person sent while the Agent worked, which it read partway through its turn.',
	),
	noOutput: message(
		'agentConversation.details.noOutput',
		'In place of a command’s output when it printed nothing.',
	),
	noSummary: message(
		'agentConversation.divider.noSummary',
		'In place of a compaction’s summary that the record does not hold.',
	),
	noticeCommand: message(
		'agentConversation.notice.command',
		'Line that opens the output of one of the Agent’s own commands, such as /cost.',
	),
	noticeRecap: message(
		'agentConversation.notice.recap',
		'Line that opens the recap the Agent wrote of what happened while the person was away.',
	),
	outputEarlier: message(
		'agentConversation.details.outputEarlier',
		'Button above the last lines of a long output that shows the lines before them in place.',
	),
	outputMore: message(
		'agentConversation.details.outputMore',
		'Button between the first and last lines of a long output that shows the lines between them in place.',
	),
	output: message('agentConversation.details.output', 'Heading of what a tool returned.'),
	quoted: message('agentConversation.step.quoted', 'A search term on a step row, in quotes.'),
	ranCommand: message(
		'agentConversation.message.ranCommand',
		'In place of a message that was a command the person ran themselves.',
	),
	reading: message(
		'agentConversation.details.reading',
		'In place of content while it is read from the record.',
	),
	readingEarlier: message(
		'agentConversation.placeholder.reading',
		'In place of the earlier part of a conversation while it is read.',
	),
	rewind: message(
		'agentConversation.divider.rewind',
		'Line across the conversation where the person rewound it.',
	),
	showAll: message(
		'agentConversation.details.showAll',
		'Link under folded content that shows all of it; {count} is how many lines it has.',
	),
	showLess: message(
		'agentConversation.details.showLess',
		'Button under content shown in full that folds it again.',
	),
	statusBackground: message(
		'agentConversation.status.background',
		'After a step that kept running in the background.',
	),
	statusDeclined: message(
		'agentConversation.status.declined',
		'After a step the person declined to allow.',
	),
	statusExitCode: message(
		'agentConversation.status.exitCode',
		'After a step that ran a command, beside a red dot: the command exited with this code.',
	),
	statusFailed: message(
		'agentConversation.status.failed',
		'After a step whose tool failed, beside a red dot.',
	),
	statusInterrupted: message(
		'agentConversation.status.interrupted',
		'After a step that was interrupted.',
	),
	statusUnknown: message(
		'agentConversation.status.unknown',
		'After a step whose record ends before its result.',
	),
	stepBackground: message(
		'agentConversation.step.background',
		'Step row: the Agent started a command that kept running in the background.',
	),
	stepChangeFiles: message(
		'agentConversation.step.changeFiles',
		'Step row: one step of the Agent changed several files.',
	),
	stepCreate: message('agentConversation.step.create', 'Step row: the Agent created a file.'),
	stepDelete: message('agentConversation.step.delete', 'Step row: the Agent deleted a file.'),
	stepEdit: message('agentConversation.step.edit', 'Step row: the Agent edited a file.'),
	stepFind: message(
		'agentConversation.step.find',
		'Step row: the Agent looked for files by a name pattern.',
	),
	stepFound: message(
		'agentConversation.step.found',
		'Step row: the Agent looked for files by a name pattern and found {count}.',
	),
	stepImage: message(
		'agentConversation.step.image',
		'Step row: the Agent looked at an image file.',
	),
	stepList: message('agentConversation.step.list', 'Step row: the Agent listed a folder.'),
	stepMcp: message(
		'agentConversation.step.mcp',
		'Step row: the Agent called a tool of a connected tool server.',
	),
	stepMove: message('agentConversation.step.move', 'Step row: the Agent renamed or moved a file.'),
	stepPlan: message(
		'agentConversation.step.plan',
		'Step row: the Agent updated its plan; {done} of {total} entries are finished.',
	),
	stepRead: message(
		'agentConversation.step.read',
		'Step row: the Agent read a file; {name} is the file.',
	),
	stepRun: message('agentConversation.step.run', 'Step row: the Agent ran a command.'),
	stepSearch: message(
		'agentConversation.step.search',
		'Step row: the Agent searched file contents; {query} is the quoted search term.',
	),
	stepSearchFound: message(
		'agentConversation.step.searchFound',
		'Step row: the Agent searched file contents and found {count} matches.',
	),
	stepSubagent: message(
		'agentConversation.step.subagent',
		'Step row: the Agent started a subagent; {description} is its task in the Agent’s words.',
	),
	stepSubagentUntitled: message(
		'agentConversation.step.subagentUntitled',
		'Step row: the Agent started a subagent whose task it did not name.',
	),
	stepTool: message('agentConversation.step.tool', 'Step row: the Agent called another tool.'),
	stepWebOpen: message('agentConversation.step.webOpen', 'Step row: the Agent fetched a web page.'),
	stepWebSearch: message(
		'agentConversation.step.webSearch',
		'Step row: the Agent searched the web; {query} is the quoted search.',
	),
	subagentFailed: message(
		'agentConversation.trigger.subagentFailed',
		'Line that starts a turn after a subagent failed.',
	),
	subagentFinished: message(
		'agentConversation.trigger.subagentFinished',
		'Line that starts a turn after a subagent finished; {name} is the subagent’s name.',
	),
	subagentStopped: message(
		'agentConversation.trigger.subagentStopped',
		'Line that starts a turn after a subagent was stopped.',
	),
	took: message(
		'agentConversation.details.took',
		'At the end of a command’s box, how long it ran, where the step’s line does not say it.',
	),
	unreadable: message(
		'agentConversation.details.unreadable',
		'In place of content the record no longer holds readable.',
	),
	unrecognized: message(
		'agentConversation.unrecognized.label',
		'Line for a record the view does not recognize; {type} is the type name the record carries.',
	),
	untitledLabel: message(
		'agentConversation.view.untitledLabel',
		'Accessible name of a conversation view whose conversation has no title.',
	),
});
