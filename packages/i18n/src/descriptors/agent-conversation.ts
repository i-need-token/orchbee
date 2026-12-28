import { defineMessages } from 'react-intl';

import { enUSAgentConversationMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSAgentConversationMessages);

/** The view of an Agent’s conversation: its turns, steps, answers and the lines between them. */
export const agentConversationMessages = defineMessages({
	activityCompacting: message(
		'agentConversation.activity.compacting',
		'Activity line: the Agent is compacting the earlier part of the conversation.',
	),
	activityRetryIn: message(
		'agentConversation.activity.retryIn',
		'Activity line: the model failed, or could not be reached where reached is no, and the Agent retries in {seconds} seconds; attempt {attempt} of {attempts}.',
	),
	activityRetryInOpen: message(
		'agentConversation.activity.retryInOpen',
		'Activity line: the model failed, or could not be reached where reached is no, and the Agent retries in {seconds} seconds; attempt {attempt}, with no limit given.',
	),
	activityRetryNow: message(
		'agentConversation.activity.retryNow',
		'Activity line: the model failed, or could not be reached where reached is no, and the Agent is retrying now; attempt {attempt} of {attempts}.',
	),
	activityRetryNowOpen: message(
		'agentConversation.activity.retryNowOpen',
		'Activity line: the model failed, or could not be reached where reached is no, and the Agent is retrying now; attempt {attempt}, with no limit given.',
	),
	activityStopping: message(
		'agentConversation.activity.stopping',
		'Activity line: the person asked the Agent to stop and it has not stopped yet.',
	),
	activitySubagents: message(
		'agentConversation.activity.subagents',
		'Activity line: the Agent is waiting for the subagents it started, {count} of them under way.',
	),
	activityThinking: message(
		'agentConversation.activity.thinking',
		'Activity line: the Agent is thinking.',
	),
	activityThinkingHeading: message(
		'agentConversation.activity.thinkingHeading',
		'Activity line: the Agent is thinking, under the heading it gave its thinking, in its own words.',
	),
	activityUnknown: message(
		'agentConversation.activity.unknown',
		'Activity line: what the Agent is doing cannot be known, as when the connection to it is lost.',
	),
	activityWriting: message(
		'agentConversation.activity.writing',
		'Activity line: the Agent is writing text.',
	),
	backgroundFailed: message(
		'agentConversation.trigger.backgroundFailed',
		"Line that starts a turn after a background command failed; {task} names it by what the step that started it said it does, in the Agent's words, or else by its command, and {code} is its exit code.",
	),
	backgroundFailedUnnamed: message(
		'agentConversation.trigger.backgroundFailedUnnamed',
		'Line that starts a turn after a background task whose command the record does not give failed; {code} is its exit code.',
	),
	backgroundFinished: message(
		'agentConversation.trigger.backgroundFinished',
		"Line that starts a turn the Agent took up when a background command finished; {task} names it by what the step that started it said it does, in the Agent's words, or else by its command.",
	),
	backgroundFinishedUnnamed: message(
		'agentConversation.trigger.backgroundFinishedUnnamed',
		'Line that starts a turn after a background task whose command the record does not give finished.',
	),
	backgroundStopped: message(
		'agentConversation.trigger.backgroundStopped',
		"Line that starts a turn after a background command was stopped; {task} names it by what the step that started it said it does, in the Agent's words, or else by its command.",
	),
	backgroundStoppedUnnamed: message(
		'agentConversation.trigger.backgroundStoppedUnnamed',
		'Line that starts a turn after a background task whose command the record does not give was stopped.',
	),
	changesAll: message(
		'agentConversation.changes.all',
		'Icon button in the card that shows what a turn, or one of its steps, changed in a file: shows all the files the turn changed together, in a large window over the page.',
	),
	changesClose: message(
		'agentConversation.changes.close',
		'Icon button that closes the card or the large window that shows what a turn changed.',
	),
	changesFiles: message(
		'agentConversation.changes.files',
		'Accessible name of the menu of files a turn changed, which goes to the one chosen in the large window of the changes.',
	),
	changesMore: message(
		'agentConversation.changes.more',
		'Row across the bottom of the list of files a turn changed that shows the rest of them.',
	),
	changesOpenFile: message(
		'agentConversation.changes.openFile',
		'Icon button beside a changed file: opens the file itself.',
	),
	changesTitle: message(
		'agentConversation.changes.title',
		'Heading of the list of files a turn changed, under its answer, and of the card and the large window that show their changes.',
	),
	collapse: message(
		'agentConversation.fold.collapse',
		'Button on an opened fold line, kept at the top while its steps scroll, that folds them again.',
	),
	commandLines: message(
		'agentConversation.step.commandLines',
		'After a command’s first line on a step row, how many lines the whole command has.',
	),
	commandRunning: message(
		'agentConversation.message.commandRunning',
		'Under a command the person ran, where its output will show, while it still runs.',
	),
	compact: message(
		'agentConversation.compact',
		'Button that has the Agent compact the earlier messages of the conversation, which makes room in its context.',
	),
	compaction: message(
		'agentConversation.divider.compaction',
		"Line across the conversation where the Agent compacted it; opens the summary; agent is the Agent's name.",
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
	detailsCopyRaw: message(
		'agentConversation.details.copyRaw',
		'Button that copies what a tool was given and gave back, as recorded.',
	),
	detailsExitNote: message(
		'agentConversation.details.exitNote',
		"Under a command's output: its exit code, which is not 0, and what the Agent said of it, as that a search found nothing; agent is the Agent's name.",
	),
	detailsFetched: message(
		'agentConversation.details.fetched',
		'Button that shows what a web step fetched from the page.',
	),
	detailsHideFetched: message(
		'agentConversation.details.hideFetched',
		'Button that hides what a web step fetched from the page.',
	),
	detailsItems: message(
		'agentConversation.details.items',
		'In place of a value that holds other values, folded: how many it holds.',
	),
	detailsMoreFiles: message(
		'agentConversation.details.moreFiles',
		'Under the first files a search for files by name found: how many more it found.',
	),
	detailsMoreItems: message(
		'agentConversation.details.moreItems',
		'Under the first values a folded value holds, once opened: how many more it holds.',
	),
	detailsMoreMatches: message(
		'agentConversation.details.moreMatches',
		'Under the first matches of a search: how many more it found.',
	),
	detailsOutputCut: message(
		'agentConversation.details.outputCut',
		"Under a command's output that the Agent kept only part of; agent is the Agent's name.",
	),
	detailsOutputEarlierUnshown: message(
		'agentConversation.details.outputEarlierUnshown',
		'Above the output of a command, of which only the last lines are known: how many lines came before those.',
	),
	detailsOutputFile: message(
		'agentConversation.details.outputFile',
		"Under a command's output whose whole the Agent saved to a file; {path} is the file.",
	),
	detailsShowValue: message(
		'agentConversation.details.showValue',
		'Button that shows all of a long value; {count} is how many characters it has.',
	),
	detailsStdin: message(
		'agentConversation.details.stdin',
		'Heading of what the Agent typed into a running command.',
	),
	detailsTotalMatches: message(
		'agentConversation.details.totalMatches',
		"In place of a search's matches, where the Agent kept only how many it found.",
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
	diffUnshown: message(
		'agentConversation.diff.unshown',
		'Says under the lines of a change to a file how many more lines it has, which only the Agent’s own screen would show.',
	),
	dividerFork: message(
		'agentConversation.divider.fork',
		'In a line across a conversation the person had the Agent copy, as its /fork command does: what is above it came from the original conversation, what is below it is only in this copy. A button that goes back to the original follows it.',
	),
	dividerForkBack: message(
		'agentConversation.divider.forkBack',
		'Button in the line that says where a copy of a conversation starts: goes back to the conversation it was copied from.',
	),
	dividerHandoff: message(
		'agentConversation.divider.handoff',
		"Line in a subagent's conversation before what it sent back to the Agent that started it.",
	),
	durationHours: message(
		'agentConversation.duration.hours',
		'How long something took, an hour or more, in a sentence.',
	),
	durationInstant: message(
		'agentConversation.duration.instant',
		'How long something took, when it took less than a second.',
	),
	durationMinutes: message(
		'agentConversation.duration.minutes',
		'How long something took, a minute or more and under an hour, in a sentence.',
	),
	durationSeconds: message(
		'agentConversation.duration.seconds',
		'How long something took, under a minute; {seconds} is the seconds.',
	),
	encrypted: message(
		'agentConversation.details.encrypted',
		'In place of what a Codex Agent told another Agent, such as a subagent’s task, which Codex stores encrypted.',
	),
	errorAccount: message(
		'agentConversation.error.account',
		'Title of an error card: the account cannot be used, as for billing.',
	),
	errorCarryOn: message(
		'agentConversation.error.carryOn',
		'Button on the card of an error that stopped the Agent partway through its work, and beside a turn that broke off there: sends it errorCarryOnMessage.',
	),
	errorCarryOnMessage: message(
		'agentConversation.error.carryOnMessage',
		"The message errorCarryOn sends the Agent, which shows as the person's own.",
	),
	errorContinue: message(
		'agentConversation.error.continue',
		'On a card for an answer that was cut off: what the person can do.',
	),
	errorCutOff: message(
		'agentConversation.error.cutOff',
		'Title of an error card: the answer reached the most the model writes at once.',
	),
	errorNetwork: message(
		'agentConversation.error.network',
		"Title of an error card: the Agent's request never got through to its model's service.",
	),
	errorNetworkNext: message(
		'agentConversation.error.networkNext',
		'On an errorNetwork card: what the person can do.',
	),
	errorOwnWords: message(
		'agentConversation.error.ownWords',
		"Button on an error card that shows what the Agent itself said of the error; agent is the Agent's name.",
	),
	errorRefused: message(
		'agentConversation.error.refused',
		'Title of an error card: the model declined the request.',
	),
	errorResend: message(
		'agentConversation.error.resend',
		'Button on the card of an error that kept the Agent from answering, and beside a turn that broke off before the Agent did anything: sends the same message again.',
	),
	errorResetsAt: message(
		'agentConversation.error.resetsAt',
		'On a usage-limit card: when use opens again; {time} is the date and time.',
	),
	errorResetSince: message(
		'agentConversation.error.resetSince',
		'On a usage-limit card, once the time the limit was to reset at has passed. A button to send again may follow.',
	),
	errorSendAgain: message(
		'agentConversation.error.sendAgain',
		"On an error card for a failure of the model's service, after the Agent stopped trying.",
	),
	errorServer: message(
		'agentConversation.error.server',
		"Title of an error card: the model's service failed.",
	),
	errorSignIn: message(
		'agentConversation.error.signIn',
		'Title of an error card: the Agent must be signed in again.',
	),
	errorSignInNext: message(
		'agentConversation.error.signInNext',
		'On a sign-in error card: what the person can do.',
	),
	errorSwitchModel: message(
		'agentConversation.error.switchModel',
		'On a usage-limit card of an Agent whose models each have a limit of their own: what the person can do. It may follow errorResetsAt.',
	),
	errorTitle: message(
		'agentConversation.error.title',
		'Title of a card for an error that stopped the Agent.',
	),
	errorTooLong: message(
		'agentConversation.error.tooLong',
		'Title of an error card: the conversation no longer fits what the model reads.',
	),
	errorTries: message(
		'agentConversation.error.tries',
		'On an error card, first: how many times the Agent tried by itself; {count} is 2 or more.',
	),
	errorUsageLimit: message(
		'agentConversation.error.usageLimit',
		'Title of an error card: the account used up what it may use for now.',
	),
	failedCount: message(
		'agentConversation.fold.failedCount',
		'Part of a line that sums up steps, `text`, followed by how many of those steps failed, as "ran 3 commands, 1 failed"; not shown in red.',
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
	foldTruncated: message(
		'agentConversation.fold.truncated',
		"Beside the line a turn's steps fold into, where the Agent's record stops before the turn ended, as when the Agent exited in the middle of it: whether it got done is not known.",
	),
	foldWorked: message(
		'agentConversation.fold.worked',
		'Line a turn’s steps fold into once the turn ended, which opens to them: how long the turn took; {duration} is a duration, as "9s".',
	),
	foldWorkedUntimed: message(
		'agentConversation.fold.workedUntimed',
		'Line a part of a turn’s steps fold into, which opens to them, where neither the time nor any counted step can be said.',
	),
	imageClose: message(
		'agentConversation.image.close',
		'Accessible name of the button that closes the window showing an image at full size.',
	),
	imageGone: message(
		'agentConversation.message.imageGone',
		'In place of an image the record no longer holds.',
	),
	imageOpen: message(
		'agentConversation.image.open',
		'Accessible name of a thumbnail that opens the image at full size.',
	),
	imageOpenNamed: message(
		'agentConversation.image.openNamed',
		"Accessible name of the button that shows an image file of a message, or of a step's result, at full size. {name} is the name of the file.",
	),
	imageTitle: message(
		'agentConversation.image.title',
		'Accessible title of the window that shows an image at full size.',
	),
	input: message('agentConversation.details.input', 'Heading of what a tool was called with.'),
	label: message(
		'agentConversation.view.label',
		'Accessible name of a conversation view; {title} is the conversation’s title.',
	),
	latestJump: message(
		'agentConversation.latest.jump',
		'Button at the bottom of a conversation scrolled away from its end: scrolls to the latest and follows it again.',
	),
	latestJumpNew: message(
		'agentConversation.latest.jumpNew',
		'Accessible name of the jump-to-latest button while new content has arrived below.',
	),
	lineCut: message('agentConversation.details.lineCut', 'At the end of a cut long line of output.'),
	linesAdded: message('agentConversation.lines.added', 'Lines added to files, in green.'),
	linesRemoved: message('agentConversation.lines.removed', 'Lines removed from files.'),
	listSeparator: message(
		'agentConversation.list.separator',
		'What goes between the parts of a short list in a line, as the counts in the title of subagents started together.',
	),
	longerExplanation: message(
		'agentConversation.fold.longerExplanation',
		'Link at the end of a fold line that opens the steps at a text the Agent wrote there, much longer than its answer.',
	),
	messageImage: message(
		'agentConversation.message.image',
		'Accessible name of an image a message holds.',
	),
	messagePasted: message(
		'agentConversation.message.pasted',
		"Line in a person's message for content they pasted, which opens it; {count} is how many lines it has.",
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
	noticeCommandNamed: message(
		'agentConversation.notice.commandNamed',
		'Line that opens what a command the person gave printed; {command} is the command, as /cost.',
	),
	noticeGoal: message(
		'agentConversation.notice.goal',
		'Line for the goal the person set the Agent, in a state the record does not give; {goal} is the goal.',
	),
	noticeGoalActive: message(
		'agentConversation.notice.goalActive',
		'Line for the goal the person set the Agent, which it works on; {goal} is the goal.',
	),
	noticeGoalComplete: message(
		'agentConversation.notice.goalComplete',
		'Line for the goal the person set the Agent, which it reached; {goal} is the goal.',
	),
	noticeGoalPaused: message(
		'agentConversation.notice.goalPaused',
		'Line for the goal the person set the Agent, which is paused; {goal} is the goal.',
	),
	noticeGoalUnfinished: message(
		'agentConversation.notice.goalUnfinished',
		'Line where the Agent went on by itself, as the goal the person set it is not reached yet; {agent} is its name.',
	),
	noticeHook: message(
		'agentConversation.notice.hook',
		'Line that opens a message a hook the person set up wrote.',
	),
	noticeRecap: message(
		'agentConversation.notice.recap',
		'Line that opens the recap the Agent wrote of what happened while the person was away.',
	),
	noticeRestarted: message(
		'agentConversation.notice.restarted',
		"Line: the Agent started again, which ended every subagent and task it had running in the background; agent is the Agent's name.",
	),
	noticeSubagentsStopped: message(
		'agentConversation.notice.subagentsStopped',
		'Line: every subagent was stopped.',
	),
	output: message('agentConversation.details.output', 'Heading of what a tool returned.'),
	outputEarlier: message(
		'agentConversation.details.outputEarlier',
		'Button above the last lines of a long output that shows the lines before them in place.',
	),
	outputMore: message(
		'agentConversation.details.outputMore',
		'Button between the first and last lines of a long output that shows the lines between them in place.',
	),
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
	reasonChangedSinceRead: message(
		'agentConversation.reason.changedSinceRead',
		'Why an edit failed: the file changed after the Agent read it.',
	),
	reasonFileNotFound: message(
		'agentConversation.reason.fileNotFound',
		'Why a step failed: the file does not exist.',
	),
	reasonFileTooLarge: message(
		'agentConversation.reason.fileTooLarge',
		'Why a read failed: the file is too large to read at once.',
	),
	reasonNoChange: message(
		'agentConversation.reason.noChange',
		'Why an edit failed: the new text is the same as the old.',
	),
	reasonNotRead: message(
		'agentConversation.reason.notRead',
		'Why an edit failed: the Agent had not read the file first.',
	),
	reasonTextAmbiguous: message(
		'agentConversation.reason.textAmbiguous',
		'Why an edit failed: the text to replace appears more than once in the file.',
	),
	reasonTextNotFound: message(
		'agentConversation.reason.textNotFound',
		'Why an edit failed: the text to replace is not in the file.',
	),
	retriesRecovered: message(
		'agentConversation.retries.recovered',
		"A line of the Agent's process where its requests failed {count} times in a row and then went through.",
	),
	rewind: message(
		'agentConversation.divider.rewind',
		'Line across the conversation where the person rewound it.',
	),
	selectionAdd: message(
		'agentConversation.selection.add',
		'Button in the small bar over text selected in a conversation: puts that text into the message being written, as a quote above it.',
	),
	selectionCopy: message(
		'agentConversation.selection.copy',
		'Button in the small bar over text selected in a conversation: copies that text.',
	),
	selectionLabel: message(
		'agentConversation.selection.label',
		'Accessible name of the small bar over text selected in a conversation, with what to do with that text.',
	),
	showAll: message(
		'agentConversation.details.showAll',
		'Link under folded content that shows all of it; {count} is how many lines it has.',
	),
	showLess: message(
		'agentConversation.details.showLess',
		'Button under content shown in full that folds it again.',
	),
	sideAnswering: message(
		'agentConversation.side.answering',
		"Line under a question the person asked the Agent on the side while the Agent's answer to it is still to come.",
	),
	sideAnswerUnshown: message(
		'agentConversation.side.answerUnshown',
		"Line under a question the person asked the Agent on the side that the Agent answered, where the answer shows only on the Agent's own screen; a button to see that screen may follow it.",
	),
	sideCancel: message(
		'agentConversation.side.cancel',
		'Button beside the line that says a question asked on the side waits for the turn to end or is being answered; it cancels the question.',
	),
	sideCancelFailed: message(
		'agentConversation.side.cancelFailed',
		"Line under a question asked on the side when the Agent did not take the person's cancel; a reason may follow it.",
	),
	sideNotSaved: message(
		'agentConversation.side.notSaved',
		"Quiet line under the newest question the person asked the Agent on the side, said once for all of them: the conversation keeps none of these questions or their answers and the Agent does not remember them, so they go once the conversation's view closes. {agent} is the Agent's name.",
	),
	sideQuestion: message(
		'agentConversation.side.question',
		'Small label above a question the person asked the Agent on the side with /btw, which the Agent answers apart from the conversation.',
	),
	sideUnanswered: message(
		'agentConversation.side.unanswered',
		'Line under a question the person asked the Agent on the side that went without an answer, as when it was cancelled or the Agent stopped.',
	),
	statusBackground: message(
		'agentConversation.status.background',
		'After a step that kept running in the background.',
	),
	statusBlocked: message(
		'agentConversation.status.blocked',
		'After a step that something the Agent runs, as a hook, stopped.',
	),
	statusBlockedReason: message(
		'agentConversation.status.blockedReason',
		'After a step that something the Agent runs stopped, with the reason it gave.',
	),
	statusDeclined: message(
		'agentConversation.status.declined',
		'After a step the person declined to allow.',
	),
	statusExitCode: message(
		'agentConversation.status.exitCode',
		'Under a command’s output, quietly: the code the command exited with, where it was not 0.',
	),
	statusFailed: message(
		'agentConversation.status.failed',
		'After a step whose tool failed, beside a red dot.',
	),
	statusFailedReason: message(
		'agentConversation.status.failedReason',
		'After a step whose tool did not do it, with the reason; {reason} is one of the reason messages.',
	),
	statusInterrupted: message(
		'agentConversation.status.interrupted',
		'After a step that was interrupted.',
	),
	statusPageFailed: message(
		'agentConversation.status.pageFailed',
		'After a web step whose page did not open; {status} is the HTTP status code, as 404.',
	),
	statusTimedOut: message(
		'agentConversation.status.timedOut',
		'After a step that ran out of time.',
	),
	statusUnknown: message(
		'agentConversation.status.unknown',
		'After a step whose record ends before its result.',
	),
	stepAskFailed: message(
		'agentConversation.step.askFailed',
		'Step row: the Agent was to put questions to the person, and its call failed.',
	),
	stepAsking: message(
		'agentConversation.step.asking',
		'Step row under way: the Agent put questions to the person and waits for the answers, which a card below the conversation takes.',
	),
	stepBackground: message(
		'agentConversation.step.background',
		'Step row: the Agent started a command that kept running in the background.',
	),
	stepBackgroundDescribed: message(
		'agentConversation.step.backgroundDescribed',
		'Step that started a command running in the background, named by what the Agent said it does; {description} is a few words of the Agent’s, as "the dev server".',
	),
	stepCalling: message(
		'agentConversation.step.calling',
		'Step row under way: the Agent is calling a tool {tool} of the tool server {server}.',
	),
	stepCallingTool: message(
		'agentConversation.step.callingTool',
		'Step row under way: the Agent is calling a tool named {tool}.',
	),
	stepChangeFiles: message(
		'agentConversation.step.changeFiles',
		'Step row: one step of the Agent changed several files.',
	),
	stepChangeFilesFailed: message(
		'agentConversation.step.changeFilesFailed',
		'Step row: one step of the Agent was to change several files and did not, and why may follow.',
	),
	stepCreate: message('agentConversation.step.create', 'Step row: the Agent created a file.'),
	stepCreateFailed: message(
		'agentConversation.step.createFailed',
		'Step row: the Agent was to create a file and did not; {name} is the file, and why may follow.',
	),
	stepDelete: message('agentConversation.step.delete', 'Step row: the Agent deleted a file.'),
	stepDeleteFailed: message(
		'agentConversation.step.deleteFailed',
		'Step row: the Agent was to delete a file and did not; {name} is the file, and why may follow.',
	),
	stepEdit: message('agentConversation.step.edit', 'Step row: the Agent edited a file.'),
	stepEditFailed: message(
		'agentConversation.step.editFailed',
		'Step row: the Agent was to change a file and did not; {name} is the file, and why may follow.',
	),
	stepEditing: message(
		'agentConversation.step.editing',
		'Step row under way: the Agent is changing a file; {name} is the file.',
	),
	stepEditingFiles: message(
		'agentConversation.step.editingFiles',
		'Step row under way: the Agent is changing {count} files in one step.',
	),
	stepFind: message(
		'agentConversation.step.find',
		'Step row: the Agent looked for files by a name pattern.',
	),
	stepFindScoped: message(
		'agentConversation.step.findScoped',
		'Step row: the Agent looked for files by name in one folder; {pattern} is the name pattern, {scope} the folder.',
	),
	stepFinding: message(
		'agentConversation.step.finding',
		'Step row under way: the Agent is looking for files by name; {pattern} is the name pattern.',
	),
	stepFindingScoped: message(
		'agentConversation.step.findingScoped',
		'Step row under way: the Agent is looking for files by name in a folder; {pattern} is the name pattern, {scope} the folder.',
	),
	stepFollowUp: message(
		'agentConversation.step.followUp',
		"Step row: the Agent gave a subagent more work; {name} is the subagent's name.",
	),
	stepFollowUpUnnamed: message(
		'agentConversation.step.followUpUnnamed',
		'Step row: the Agent gave a subagent whose name the record does not give more work.',
	),
	stepFound: message(
		'agentConversation.step.found',
		'Step row: the Agent looked for files by a name pattern and found {count}.',
	),
	stepFoundScoped: message(
		'agentConversation.step.foundScoped',
		'Step row: the Agent looked for files by name in one folder and found {count}; {scope} is the folder.',
	),
	stepGenerate: message(
		'agentConversation.step.generate',
		'Step row: the Agent generated an image.',
	),
	stepGenerating: message(
		'agentConversation.step.generating',
		'Step row under way: the Agent is generating an image.',
	),
	stepImage: message(
		'agentConversation.step.image',
		'Step row: the Agent looked at an image file.',
	),
	stepList: message('agentConversation.step.list', 'Step row: the Agent listed a folder.'),
	stepListFailed: message(
		'agentConversation.step.listFailed',
		'Step row: the Agent was to list a folder and did not; {name} is the folder, and why may follow.',
	),
	stepListing: message(
		'agentConversation.step.listing',
		'Step row under way: the Agent is listing a folder; {name} is the folder.',
	),
	stepMcp: message(
		'agentConversation.step.mcp',
		'Step row: the Agent called a tool of a connected tool server.',
	),
	stepMessage: message(
		'agentConversation.step.message',
		"Step row: the Agent sent a message to another Agent; {name} is that Agent's name.",
	),
	stepMessageMain: message(
		'agentConversation.step.messageMain',
		"Step row in a subagent's conversation: the subagent sent a message to the main Agent, which started it.",
	),
	stepMessageUnnamed: message(
		'agentConversation.step.messageUnnamed',
		'Step row: the Agent sent a message to another Agent whose name the record does not give.',
	),
	stepMonitor: message(
		'agentConversation.step.monitor',
		'Step row: the Agent started watching something, as a log, and is told as it changes; {subject} is what it watches.',
	),
	stepMonitorUnnamed: message(
		'agentConversation.step.monitorUnnamed',
		'Step row: the Agent started watching something the record does not name.',
	),
	stepMove: message('agentConversation.step.move', 'Step row: the Agent renamed or moved a file.'),
	stepMoveFailed: message(
		'agentConversation.step.moveFailed',
		'Step row: the Agent was to rename or move a file and did not; {name} is the file and {target} its new name, and why may follow.',
	),
	stepOpening: message(
		'agentConversation.step.opening',
		'Step row under way: the Agent is opening a web page; {url} is the page.',
	),
	stepPlan: message(
		'agentConversation.step.plan',
		'Step row: the Agent updated its plan; {done} of {total} entries are finished.',
	),
	stepRead: message(
		'agentConversation.step.read',
		'Step row: the Agent read a file; {name} is the file.',
	),
	stepReadCut: message(
		'agentConversation.step.readCut',
		'Step row: the Agent read only part of a file, as the file was too long; {name} is the file.',
	),
	stepReadFailed: message(
		'agentConversation.step.readFailed',
		'Step row: the Agent was to read a file or look at an image and did not; {name} is the file, and why may follow.',
	),
	stepReadRange: message(
		'agentConversation.step.readRange',
		'Step row: the Agent read lines {start} to {end} of a file; {name} is the file.',
	),
	stepReading: message(
		'agentConversation.step.reading',
		'Step row under way: the Agent is reading a file; {name} is the file.',
	),
	stepRun: message('agentConversation.step.run', 'Step row: the Agent ran a command.'),
	stepRunning: message(
		'agentConversation.step.running',
		'Step row under way: the Agent is running a command.',
	),
	stepSchedule: message(
		'agentConversation.step.schedule',
		"Step row: the Agent set a task to run later; {schedule} is when, in the Agent's words.",
	),
	stepScheduleAfter: message(
		'agentConversation.step.scheduleAfter',
		'Step row: the Agent set a task to run once after {duration}, as "12 min 00 s".',
	),
	stepScheduleCancelled: message(
		'agentConversation.step.scheduleCancelled',
		'Step row: the Agent cancelled a task it had set to run later.',
	),
	stepScheduleUnnamed: message(
		'agentConversation.step.scheduleUnnamed',
		'Step row: the Agent set a task to run later, at a time the record does not give.',
	),
	stepSearch: message(
		'agentConversation.step.search',
		'Step row: the Agent searched file contents; {query} is the quoted search term.',
	),
	stepSearchFound: message(
		'agentConversation.step.searchFound',
		'Step row: the Agent searched file contents and found {count} matches.',
	),
	stepSearchScoped: message(
		'agentConversation.step.searchScoped',
		'Step row: the Agent searched file contents in one folder; {query} is what it searched for, {scope} the folder.',
	),
	stepSearchScopedFound: message(
		'agentConversation.step.searchScopedFound',
		'Step row: the Agent searched file contents in one folder and found {count} matches; {scope} is the folder.',
	),
	stepSearching: message(
		'agentConversation.step.searching',
		'Step row under way: the Agent is searching file contents; {query} is the quoted search term.',
	),
	stepSearchingScoped: message(
		'agentConversation.step.searchingScoped',
		'Step row under way: the Agent is searching file contents in a folder; {query} is the quoted search term, {scope} the folder.',
	),
	stepSearchingWeb: message(
		'agentConversation.step.searchingWeb',
		'Step row under way: the Agent is searching the web; {query} is the quoted search term.',
	),
	stepSkill: message(
		'agentConversation.step.skill',
		"Step row: the Agent used a skill; {name} is the skill's name.",
	),
	stepStopSubagent: message(
		'agentConversation.step.stopSubagent',
		"Step row: the Agent stopped a subagent; {name} is the subagent's name.",
	),
	stepStopSubagentUnnamed: message(
		'agentConversation.step.stopSubagentUnnamed',
		'Step row: the Agent stopped a subagent whose name the record does not give.',
	),
	stepStopSubagents: message(
		'agentConversation.step.stopSubagents',
		'Step row: the Agent stopped every subagent it had started.',
	),
	stepStopTask: message(
		'agentConversation.step.stopTask',
		"Step row: the Agent stopped a background task; {command} is the task's command.",
	),
	stepStopTaskUnnamed: message(
		'agentConversation.step.stopTaskUnnamed',
		'Step row: the Agent stopped a background task whose command the record does not give.',
	),
	stepSubagent: message(
		'agentConversation.step.subagent',
		"Step row for a subagent whose card the record cannot make: the Agent started it; {description} is its task's short description.",
	),
	stepSubagentUntitled: message(
		'agentConversation.step.subagentUntitled',
		'Step row for a subagent whose card the record cannot make, without a description of its task.',
	),
	stepTool: message('agentConversation.step.tool', 'Step row: the Agent called another tool.'),
	stepViewing: message(
		'agentConversation.step.viewing',
		'Step row under way: the Agent is looking at an image; {name} is the file.',
	),
	stepWaited: message(
		'agentConversation.step.waited',
		'Step row: the Agent waited for another Agent or a task; {duration} is how long, as "4 min 05 s".',
	),
	stepWaitedUnknown: message(
		'agentConversation.step.waitedUnknown',
		'Step row: the Agent waited for another Agent or a task, for a time the record does not give.',
	),
	stepWaiting: message(
		'agentConversation.step.waiting',
		'Step row under way: the Agent is waiting, for something the record does not name.',
	),
	stepWaitingFor: message(
		'agentConversation.step.waitingFor',
		'Step row under way: the Agent is waiting for {name}, a subagent or task it started, to finish.',
	),
	stepWebOpen: message('agentConversation.step.webOpen', 'Step row: the Agent fetched a web page.'),
	stepWebSearch: message(
		'agentConversation.step.webSearch',
		'Step row: the Agent searched the web; {query} is the quoted search.',
	),
	stepWriting: message(
		'agentConversation.step.writing',
		'Step row under way: the Agent is writing a new file; {name} is the file.',
	),
	subagentBackground: message(
		'agentConversation.subagent.background',
		'Tag on a subagent that runs in the background.',
	),
	subagentCountFailed: message(
		'agentConversation.subagent.countFailed',
		'In the title of subagents started together: how many failed.',
	),
	subagentCountFinished: message(
		'agentConversation.subagent.countFinished',
		'In the title of subagents started together: how many finished.',
	),
	subagentCountRunning: message(
		'agentConversation.subagent.countRunning',
		'In the title of subagents started together: how many are working.',
	),
	subagentCountStarting: message(
		'agentConversation.subagent.countStarting',
		'In the title of subagents started together: how many are starting.',
	),
	subagentCountStopped: message(
		'agentConversation.subagent.countStopped',
		'In the title of subagents started together: how many were stopped.',
	),
	subagentCountUnknown: message(
		'agentConversation.subagent.countUnknown',
		'In the title of subagents started together: how many are in a state nothing tells.',
	),
	subagentCountWaiting: message(
		'agentConversation.subagent.countWaiting',
		'In the title of subagents started together: how many wait for the person.',
	),
	subagentDone: message(
		'agentConversation.subagent.finished',
		"A subagent's state: it reported that it finished its task.",
	),
	subagentEffort: message(
		'agentConversation.subagent.effort',
		'Tag on a subagent the Agent gave an effort of its own; {effort} is the effort, as high.',
	),
	subagentFailed: message(
		'agentConversation.trigger.subagentFailed',
		'Line that starts a turn after a subagent failed.',
	),
	subagentFailedState: message(
		'agentConversation.subagent.failed',
		"A subagent's state: it failed.",
	),
	subagentFailedUnnamed: message(
		'agentConversation.trigger.subagentFailedUnnamed',
		'Line that starts a turn after a subagent whose name the record does not give failed.',
	),
	subagentFinished: message(
		'agentConversation.trigger.subagentFinished',
		'Line that starts a turn after a subagent finished; {name} is the subagent’s name.',
	),
	subagentFinishedUnnamed: message(
		'agentConversation.trigger.subagentFinishedUnnamed',
		'Line that starts a turn after a subagent whose name the record does not give finished.',
	),
	subagentGroup: message(
		'agentConversation.subagent.group',
		'Title of subagents started together, before how many are in each state where they are in more than one, as "2 running, 1 finished".',
	),
	subagentLatest: message(
		'agentConversation.subagent.latest',
		"Heading of a subagent's last steps on its opened card.",
	),
	subagentModel: message(
		'agentConversation.subagent.model',
		'Tag on a subagent the Agent gave a model of its own; {model} is the model.',
	),
	subagentNested: message(
		'agentConversation.subagent.nested',
		'On an opened subagent card: it started subagents of its own, which its conversation shows.',
	),
	subagentOpen: message(
		'agentConversation.subagent.open',
		'Button on an opened subagent card that shows its whole conversation.',
	),
	subagentReading: message(
		'agentConversation.subagent.reading',
		'On an opened subagent card while its conversation is read for its last steps.',
	),
	subagentResult: message(
		'agentConversation.subagent.result',
		'Heading of what a subagent sent back, on its opened card.',
	),
	subagentRunning: message(
		'agentConversation.subagent.running',
		"A subagent's state: it is working.",
	),
	subagentStarting: message(
		'agentConversation.subagent.starting',
		"A subagent's state: it is starting.",
	),
	subagentStepsUnreadable: message(
		'agentConversation.subagent.stepsUnreadable',
		'On an opened subagent card whose conversation could not be read for its last steps.',
	),
	subagentStepsUnreadableCodex: message(
		'agentConversation.subagent.stepsUnreadableCodex',
		'On an opened subagent card of Codex whose conversation could not be read: Codex keeps old records in compressed files, which Orchbee does not read.',
	),
	subagentStopped: message(
		'agentConversation.trigger.subagentStopped',
		'Line that starts a turn after a subagent was stopped.',
	),
	subagentStoppedState: message(
		'agentConversation.subagent.stopped',
		"A subagent's state: it was stopped.",
	),
	subagentStoppedUnnamed: message(
		'agentConversation.trigger.subagentStoppedUnnamed',
		'Line that starts a turn after a subagent whose name the record does not give was stopped.',
	),
	subagentTask: message(
		'agentConversation.subagent.task',
		'Button on an opened subagent card that shows the task the Agent gave it.',
	),
	subagentUnknown: message(
		'agentConversation.subagent.unknown',
		"A subagent's state: nothing the Agent reported tells it.",
	),
	subagentUntitled: message(
		'agentConversation.subagent.untitled',
		"A subagent's name where the Agent gave it none.",
	),
	subagentWaiting: message(
		'agentConversation.subagent.waiting',
		"A subagent's state: it waits for the person to act.",
	),
	summaryChange: message(
		'agentConversation.summary.change',
		'Part of a line that sums up steps the Agent took one after another: how many files the Agent changed. {first} is "yes" for the first part of the line, whose verb is capitalized and stands out in the <verb> tag, and "no" for the parts that follow it, as in "Explored 2 files, ran 1 command".',
	),
	summaryChangeFailed: message(
		'agentConversation.summary.changeFailed',
		'Part of a line that sums up steps the Agent took one after another: how many files it was to change and did not, where none of its changes went through. {first} is "yes" for the first part of the line, whose verb is capitalized and stands out in the <verb> tag, and "no" for the parts that follow it.',
	),
	summaryMessage: message(
		'agentConversation.summary.message',
		'Part of a line that sums up steps the Agent took one after another: how many messages it sent to other Agents. {first} is "yes" for the first part of the line, whose verb is capitalized and stands out in the <verb> tag, and "no" for the parts that follow it, as in "Explored 2 files, ran 1 command".',
	),
	summaryOther: message(
		'agentConversation.summary.other',
		'Part of a line that sums up steps the Agent took one after another: how many steps the other parts do not count, or all of them where no other part does. {first} is "yes" for the first part of the line, whose verb is capitalized and stands out in the <verb> tag, and "no" for the parts that follow it, as in "Explored 2 files, ran 1 command".',
	),
	summaryRead: message(
		'agentConversation.summary.read',
		'Part of a line that sums up steps the Agent took one after another: how many files the Agent read or looked through. {first} is "yes" for the first part of the line, whose verb is capitalized and stands out in the <verb> tag, and "no" for the parts that follow it, as in "Explored 2 files, ran 1 command".',
	),
	summaryReadFailed: message(
		'agentConversation.summary.readFailed',
		'Part of a line that sums up steps the Agent took one after another: how many files it was to read and did not, where it read none. {first} is "yes" for the first part of the line, whose verb is capitalized and stands out in the <verb> tag, and "no" for the parts that follow it.',
	),
	summaryRun: message(
		'agentConversation.summary.run',
		'Part of a line that sums up steps the Agent took one after another: how many commands the Agent ran. {first} is "yes" for the first part of the line, whose verb is capitalized and stands out in the <verb> tag, and "no" for the parts that follow it, as in "Explored 2 files, ran 1 command".',
	),
	summarySearch: message(
		'agentConversation.summary.search',
		'Part of a line that sums up steps the Agent took one after another: how many searches the Agent made. {first} is "yes" for the first part of the line, whose verb is capitalized and stands out in the <verb> tag, and "no" for the parts that follow it, as in "Explored 2 files, ran 1 command".',
	),
	summarySubagent: message(
		'agentConversation.summary.subagent',
		'Part of a line that sums up steps the Agent took one after another: how many subagents the Agent started. {first} is "yes" for the first part of the line, whose verb is capitalized and stands out in the <verb> tag, and "no" for the parts that follow it, as in "Explored 2 files, ran 1 command".',
	),
	summaryTool: message(
		'agentConversation.summary.tool',
		'Part of a line that sums up steps the Agent took one after another: how many times the Agent called another tool. {first} is "yes" for the first part of the line, whose verb is capitalized and stands out in the <verb> tag, and "no" for the parts that follow it, as in "Explored 2 files, ran 1 command".',
	),
	summaryWait: message(
		'agentConversation.summary.wait',
		'Part of a line that sums up steps the Agent took one after another: how many times it waited. {first} is "yes" for the first part of the line, whose verb is capitalized and stands out in the <verb> tag, and "no" for the parts that follow it, as in "Explored 2 files, ran 1 command".',
	),
	summaryWeb: message(
		'agentConversation.summary.web',
		'Part of a line that sums up steps the Agent took one after another: how many times the Agent searched or opened the web. {first} is "yes" for the first part of the line, whose verb is capitalized and stands out in the <verb> tag, and "no" for the parts that follow it, as in "Explored 2 files, ran 1 command".',
	),
	taskFromAgent: message(
		'agentConversation.message.taskFromAgent',
		"Title of the first message of a subagent's conversation: the task the main Agent gave it.",
	),
	textNote: message(
		'agentConversation.text.note',
		'Label above a note the Agent left the person while it went on working.',
	),
	thought: message(
		'agentConversation.thinking.thought',
		'Line of a part of the Agent’s thinking, or of a turn that only thought, which opens to the thinking; {duration} is how long, as "2s".',
	),
	thoughtUntimed: message(
		'agentConversation.thinking.thoughtUntimed',
		'Line of a part of the Agent’s thinking, or of a turn that only thought, which opens to the thinking, where the record does not say how long it took.',
	),
	took: message(
		'agentConversation.details.took',
		'Under a command’s output, quietly: how long the command ran.',
	),
	trailLabel: message(
		'agentConversation.trail.label',
		"Accessible name of the path from the main conversation to a subagent's.",
	),
	trailMain: message(
		'agentConversation.trail.main',
		"First part of the path to a subagent's conversation, which goes back to the main conversation.",
	),
	trailSiblings: message(
		'agentConversation.trail.siblings',
		'Accessible name of the menu of the subagents started together with the one whose conversation shows.',
	),
	triggerMessage: message(
		'agentConversation.trigger.message',
		'Line that starts a turn a message from another Agent started.',
	),
	triggerMessageMain: message(
		'agentConversation.trigger.messageMain',
		"Line in a subagent's conversation for a message the main Agent, which started it, sent it later.",
	),
	triggerMessageNamed: message(
		'agentConversation.trigger.messageNamed',
		"Line for a message a subagent sent to the Agent that started it; {name} is the subagent's name.",
	),
	triggerSchedule: message(
		'agentConversation.trigger.schedule',
		"Line that starts a turn a scheduled task started; {task} is the task, in the Agent's words.",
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
