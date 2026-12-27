import { defineMessages } from 'react-intl';

import { enUSAgentConversationRequestsMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSAgentConversationRequestsMessages);

/**
 * What the Agent asks of the person in a conversation: approvals, questions and plans to review in
 * the dock, the plan's progress, and the records that stay in the conversation once they are settled.
 */
export const agentConversationRequestsMessages = defineMessages({
	addNote: message(
		'agentConversationRequests.question.addNote',
		'Button that opens a box for a note to go with the answer.',
	),
	announce: message(
		'agentConversationRequests.dock.announce',
		'Announced to a screen reader when a request arrives; {title} is the request’s title.',
	),
	announceAsked: message(
		'agentConversationRequests.dock.announceAsked',
		"Announced to a screen reader when the Agent asks a question without waiting; {title} is the question; agent is the Agent's name.",
	),
	answerFirst: message(
		'agentConversationRequests.question.answerFirst',
		"Beside the submit button of a card with one question of the Agent's, once the person pressed it with nothing chosen or written.",
	),
	answerPlaceholder: message(
		'agentConversationRequests.question.answerPlaceholder',
		'Placeholder of the box of a question the person answers only in words.',
	),
	answered: message(
		'agentConversationRequests.question.answered',
		'Accessible name of the check on the tab of a question the person answered.',
	),
	arguments: message(
		'agentConversationRequests.approval.arguments',
		'Heading of a tool’s arguments on a request to call it.',
	),
	askedOptions: message(
		'agentConversationRequests.asked.options',
		'Under a question the Agent asked without waiting: the names of its options; {options} lists them.',
	),
	askedTitle: message(
		'agentConversationRequests.asked.title',
		"Title of questions the Agent asked in the conversation without stopping to wait for the answer; agent is the Agent's name.",
	),
	asyncLine: message(
		'agentConversationRequests.async.line',
		'Line in the dock for questions the Agent asked without waiting, which opens to answer them.',
	),
	cancelEdit: message(
		'agentConversationRequests.approval.cancelEdit',
		'Button that puts a command the person was changing back as the Agent wrote it.',
	),
	commandLabel: message(
		'agentConversationRequests.approval.commandLabel',
		'Accessible name of the box where the person changes a command before it runs.',
	),
	countdown: message(
		'agentConversationRequests.question.countdown',
		"Under a question the Agent decides by itself after a while; {time} is how long is left; agent is the Agent's name.",
	),
	danger: message(
		'agentConversationRequests.option.danger',
		"Under an option the Agent itself marks as dangerous; agent is the Agent's name.",
	),
	dismissAsked: message(
		'agentConversationRequests.question.dismissAsked',
		'Button that leaves unanswered a question the Agent asked without waiting.',
	),
	dismissReply: message(
		'agentConversationRequests.question.dismissReply',
		'Button that leaves the questions unanswered to talk to the Agent instead, as Claude Code offers.',
	),
	dismissSkip: message(
		'agentConversationRequests.question.dismissSkip',
		'Button that skips the questions, as Antigravity CLI offers.',
	),
	dockLabel: message(
		'agentConversationRequests.dock.label',
		'Accessible name of the part of the dock that holds what waits for the person.',
	),
	editCommand: message(
		'agentConversationRequests.approval.editCommand',
		'Button that lets the person change a command before allowing it.',
	),
	feedbackCancel: message(
		'agentConversationRequests.approval.feedbackCancel',
		'Button that leaves off telling the Agent what to do instead, or what to change in a plan, and shows the answers again.',
	),
	feedbackPlaceholder: message(
		'agentConversationRequests.approval.feedbackPlaceholder',
		'Placeholder of the box where the person tells the Agent what to do instead of what it asked.',
	),
	feedbackSend: message(
		'agentConversationRequests.approval.feedbackSend',
		'Button that declines the request and sends what the person wrote.',
	),
	invisibleCount: message(
		'agentConversationRequests.approval.invisibleCount',
		'Under a command that holds characters no one could see, each marked by its code in the command.',
	),
	next: message(
		'agentConversationRequests.dock.next',
		'Button that shows the request after the one shown.',
	),
	moreOptions: message(
		'agentConversationRequests.option.more',
		'Tooltip of the arrow beside the button that allows, which opens a menu of answers that hold for longer.',
	),
	nextQuestion: message(
		'agentConversationRequests.question.next',
		'Button that goes on to the next of the Agent’s questions.',
	),
	notePlaceholder: message(
		'agentConversationRequests.question.notePlaceholder',
		"Placeholder of the box for a note that goes with the answer; agent is the Agent's name.",
	),
	optionAllowAlways: message(
		'agentConversationRequests.option.allowAlways',
		'Option that allows what the Agent asks from now on.',
	),
	optionAllowAlwaysCommands: message(
		'agentConversationRequests.option.allowAlwaysCommands',
		'Option that allows from now on, in every conversation, the commands that start as {start} does, such as "git log".',
	),
	optionAllowAlwaysOutside: message(
		'agentConversationRequests.option.allowAlwaysOutside',
		'Option that lets the Agent get at every file outside the folder it works in, from now on and in every conversation.',
	),
	optionAllowOnce: message(
		'agentConversationRequests.option.allowOnce',
		'Option that allows what the Agent asks this once.',
	),
	optionAllowSession: message(
		'agentConversationRequests.option.allowSession',
		'Option that allows what the Agent asks for the rest of this conversation.',
	),
	optionAllowSessionCommands: message(
		'agentConversationRequests.option.allowSessionCommands',
		'Option that allows in this conversation the commands that start as {start} does, such as "git log".',
	),
	optionDecline: message(
		'agentConversationRequests.option.decline',
		'Option that declines what the Agent asks.',
	),
	optionDeclineAlways: message(
		'agentConversationRequests.option.declineAlways',
		'An option of a request: declines this and what is like it from then on.',
	),
	optionDeclineAlwaysCommands: message(
		'agentConversationRequests.option.declineAlwaysCommands',
		'Option that declines from now on, in every conversation, the commands that start as {start} does, such as "git log".',
	),
	optionDeclineSession: message(
		'agentConversationRequests.option.declineSession',
		'An option of a request: declines this and what is like it for the rest of the conversation.',
	),
	optionDeclineSessionCommands: message(
		'agentConversationRequests.option.declineSessionCommands',
		'Option that declines in this conversation the commands that start as {start} does, such as "git log".',
	),
	optionInspect: message(
		'agentConversationRequests.option.inspect',
		"An option of a subagent's request whose details do not show yet: shows them, before the person allows or declines.",
	),
	optionDeclineFeedback: message(
		'agentConversationRequests.option.declineFeedback',
		'Option that declines what the Agent asks and opens a box to say what it should do instead.',
	),
	optionTrust: message(
		'agentConversationRequests.option.trust',
		'Option that trusts the folder the Agent is to work in, so that it starts there.',
	),
	optionTrustNot: message(
		'agentConversationRequests.option.trustNot',
		'Option that does not trust the folder the Agent is to work in, so that the Agent does not start.',
	),
	originSubagent: message(
		'agentConversationRequests.origin.subagent',
		'On a request or its record from a subagent; {name} is what the main Agent calls it.',
	),
	originSubagentUnnamed: message(
		'agentConversationRequests.origin.subagentUnnamed',
		'On a request or its record from a subagent the Agent gave no name.',
	),
	otherPlaceholder: message(
		'agentConversationRequests.question.other',
		'Placeholder of the last choice of a question, a box where the person writes an answer of their own.',
	),
	outcomeElsewhere: message(
		'agentConversationRequests.outcome.elsewhere',
		'After a record of questions: someone answered them outside this conversation, where the record does not say how.',
	),
	outcomeReplied: message(
		'agentConversationRequests.outcome.replied',
		'After a record of questions: the person sent a message instead of answering.',
	),
	outcomeTimedOut: message(
		'agentConversationRequests.outcome.timedOut',
		"After a record of questions: the Agent decided by itself when its time ran out; agent is the Agent's name.",
	),
	outcomeUnanswered: message(
		'agentConversationRequests.outcome.unanswered',
		'After a record of questions: the person chose not to answer.',
	),
	outcomeVoid: message(
		'agentConversationRequests.outcome.void',
		'After a record of questions: the turn ended, so the questions no longer apply.',
	),
	outsideWorkspace: message(
		'agentConversationRequests.approval.outsideWorkspace',
		'On a request to change a file outside the conversation’s workspace; {path} is the file.',
	),
	pager: message(
		'agentConversationRequests.dock.pager',
		'Above a request when several wait: how many, and which one shows; {index} is its place.',
	),
	planApprove: message(
		'agentConversationRequests.plan.approve',
		'Option that approves the file the Agent wrote for the person to review.',
	),
	planApproveAsk: message(
		'agentConversationRequests.plan.approveAsk',
		'Option that approves the plan while the Agent still asks before changing each file.',
	),
	planApproveAuto: message(
		'agentConversationRequests.plan.approveAuto',
		'Option that approves the plan and lets the Agent change files without asking.',
	),
	planApproved: message(
		'agentConversationRequests.planCard.approved',
		'State of a plan the person approved.',
	),
	planAwaiting: message(
		'agentConversationRequests.planCard.awaiting',
		'State of a plan the Agent waits for the person to approve.',
	),
	planChange: message(
		'agentConversationRequests.plan.change',
		'Option that turns down the file the Agent wrote for the person to review and opens a box for what to change.',
	),
	planChangeSend: message(
		'agentConversationRequests.plan.changeSend',
		'Button under the box for what to change in a file to review; the box may stay empty.',
	),
	planCopy: message(
		'agentConversationRequests.planCard.copy',
		'Button that copies the text of a plan, or of another file the Agent wrote for the person.',
	),
	planFeedbackPlaceholder: message(
		'agentConversationRequests.plan.feedbackPlaceholder',
		'Placeholder of the box where the person may say how the plan should change.',
	),
	planFeedbackSend: message(
		'agentConversationRequests.plan.feedbackSend',
		'Button that sends the person’s words with a plan they did not approve.',
	),
	planGo: message(
		'agentConversationRequests.plan.go',
		'Option that has the Agent carry out the plan as written.',
	),
	planKeepPlanning: message(
		'agentConversationRequests.plan.keepPlanning',
		'Option that does not approve the plan, so the Agent goes on planning.',
	),
	planOpenFailed: message(
		'agentConversationRequests.planCard.openFailed',
		"Beside the plan card's open button, after the plan's file did not open; {reason} is why.",
	),
	planOpenFailedPlain: message(
		'agentConversationRequests.planCard.openFailedPlain',
		"Beside the plan card's open button, after the plan's file did not open, with no reason given.",
	),
	planOpenFile: message(
		'agentConversationRequests.planCard.openFile',
		"The tooltip and accessible name of the plan card's button that opens the file the plan is kept in.",
	),
	planReady: message(
		'agentConversationRequests.plan.ready',
		"Title of the request to review a plan the Agent wrote; agent is the Agent's name.",
	),
	planReadyNamed: message(
		'agentConversationRequests.plan.readyNamed',
		'Title of the card that asks the person to review a file the Agent wrote for them; {agent} is a product name and {name} the name of the file.',
	),
	planRejected: message(
		'agentConversationRequests.planCard.rejected',
		'State of a plan the person did not approve.',
	),
	planStay: message(
		'agentConversationRequests.plan.stay',
		'Option that keeps the Agent planning instead of carrying out the plan.',
	),
	planSuperseded: message(
		'agentConversationRequests.planCard.superseded',
		'State of a plan or another file the Agent wrote for the person, once a newer version took its place.',
	),
	planTitle: message(
		'agentConversationRequests.planCard.title',
		'Title of the card of a plan the Agent wrote.',
	),
	previewOf: message(
		'agentConversationRequests.question.previewOf',
		'Accessible name of what choosing an option would look like; {option} is the option.',
	),
	previous: message(
		'agentConversationRequests.dock.previous',
		'Button that shows the request before the one shown.',
	),
	progressDoing: message(
		'agentConversationRequests.progress.doing',
		'State of the step of the plan under way.',
	),
	progressDone: message(
		'agentConversationRequests.progress.done',
		'State of a step of the plan that is done.',
	),
	progressFailed: message(
		'agentConversationRequests.progress.failed',
		'State of a step of the plan that failed.',
	),
	progressLine: message(
		'agentConversationRequests.progress.line',
		'Line in the dock with how far the Agent is through its plan; {done} of {total} steps are done.',
	),
	progressNow: message(
		'agentConversationRequests.progress.now',
		'After the plan’s progress: the step under way; {step} is the step.',
	),
	progressSkipped: message(
		'agentConversationRequests.progress.skipped',
		'State of a step of the plan the Agent skipped.',
	),
	progressTodo: message(
		'agentConversationRequests.progress.todo',
		'State of a step of the plan not started yet.',
	),
	questionPlace: message(
		'agentConversationRequests.question.place',
		'At the top of a card with one of several questions that the Agent asks one at a time: which one this is.',
	),
	questionPosition: message(
		'agentConversationRequests.question.position',
		'Tab of a question that has no short label: its place among the questions.',
	),
	questionTabs: message(
		'agentConversationRequests.question.tabs',
		'Names the row of tabs on a card of several questions, one tab for each question, for assistive technology.',
	),
	recommended: message(
		'agentConversationRequests.option.recommended',
		'Beside an option the Agent marks as recommended.',
	),
	recordAllowed: message(
		'agentConversationRequests.record.allowed',
		'Record of an approval the person allowed; {subject} says what.',
	),
	recordAnswer: message(
		'agentConversationRequests.record.answer',
		'Under a question in an opened record: what the person answered; {answer} is the answer.',
	),
	recordAuto: message(
		'agentConversationRequests.record.auto',
		'Record of an approval Orchbee’s automatic approval allowed; {subject} says what.',
	),
	recordChose: message(
		'agentConversationRequests.record.chose',
		'Record of a request where the person chose an option in the Agent’s own words; {subject} says what was asked and {option} is the option.',
	),
	recordDeclined: message(
		'agentConversationRequests.record.declined',
		'Record of an approval the person declined; {subject} says what.',
	),
	recordElsewhere: message(
		'agentConversationRequests.record.elsewhere',
		'Record of an approval someone handled outside this conversation first; {subject} says what.',
	),
	recordNoAnswer: message(
		'agentConversationRequests.record.noAnswer',
		'Under a question in an opened record that the person left unanswered.',
	),
	recordNote: message(
		'agentConversationRequests.record.note',
		'Under a question in an opened record: the note the person added; {note} is the note.',
	),
	recordPlanApproved: message(
		'agentConversationRequests.record.planApproved',
		'Record of a plan the person approved.',
	),
	recordPlanApprovedNamed: message(
		'agentConversationRequests.record.planApprovedNamed',
		'A line in the conversation once the person approved a file the Agent wrote; {name} is the name of the file.',
	),
	recordPlanAuto: message(
		'agentConversationRequests.record.planAuto',
		'Record of a plan Orchbee’s automatic approval approved.',
	),
	recordPlanElsewhere: message(
		'agentConversationRequests.record.planElsewhere',
		'Record of a plan someone handled outside this conversation first.',
	),
	recordPlanRejected: message(
		'agentConversationRequests.record.planRejected',
		'Record of a plan the person did not approve.',
	),
	recordPlanRejectedNamed: message(
		'agentConversationRequests.record.planRejectedNamed',
		'A line in the conversation once the person turned down a file the Agent wrote; {name} is the name of the file.',
	),
	recordPlanTimedOut: message(
		'agentConversationRequests.record.planTimedOut',
		"Record of a plan the Agent decided on by itself when its time ran out; agent is the Agent's name.",
	),
	recordPlanVoid: message(
		'agentConversationRequests.record.planVoid',
		'Record of a plan that went unhandled because the turn ended or was interrupted.',
	),
	recordQuestions: message(
		'agentConversationRequests.record.questions',
		'Record of questions the Agent asked the person, which opens to each question and the answer.',
	),
	recordSaid: message(
		'agentConversationRequests.record.said',
		'In an opened record of an approval or a plan: what the person wrote back; {note} is their words.',
	),
	recordTimedOut: message(
		'agentConversationRequests.record.timedOut',
		"Record of an approval the Agent decided by itself when its time ran out; {subject} says what; agent is the Agent's name.",
	),
	recordVoid: message(
		'agentConversationRequests.record.void',
		'Record of an approval that went unhandled because the turn ended or was interrupted; {subject} says what.',
	),
	replacesWhole: message(
		'agentConversationRequests.approval.replacesWhole',
		'Stands above the whole content an Agent asks to write to a file. The Agent doesn’t say whether the file exists; if it does, nothing of what it holds is kept.',
	),
	runEdited: message(
		'agentConversationRequests.approval.runEdited',
		'Button that allows the command as the person changed it.',
	),
	scrollToEnd: message(
		'agentConversationRequests.submit.scrollToEnd',
		'In place of the submit button until the person has scrolled through the whole request.',
	),
	stepAwaiting: message(
		'agentConversationRequests.step.awaiting',
		'Step row of a step the Agent waits for the person to allow; {subject} says what it would do.',
	),
	stepTried: message(
		'agentConversationRequests.step.tried',
		'Step row of a step whose result the record does not hold, so that nobody can say whether it was done; {subject} says what it was to do, such as "create notes.md".',
	),
	subagentPlanReview: message(
		'agentConversationRequests.subagent.planReview',
		"On a subagent's card, what it waits for: the person to review the plan it wrote.",
	),
	subagentQuestion: message(
		'agentConversationRequests.subagent.question',
		"On a subagent's card, what it waits for: the person's answer to its question; {question} is the question's first line.",
	),
	subjectAccess: message(
		'agentConversationRequests.subject.access',
		'What a request was about, inside a sentence: opening a file or folder the Agent has no leave for; {name} is its name.',
	),
	subjectCreate: message(
		'agentConversationRequests.subject.create',
		'What a request asks to allow: creating a file; {name} is the file.',
	),
	subjectDelete: message(
		'agentConversationRequests.subject.delete',
		'What a request asks to allow: deleting a file; {name} is the file.',
	),
	subjectEdit: message(
		'agentConversationRequests.subject.edit',
		'What a request asks to allow: editing a file; {name} is the file.',
	),
	subjectMcp: message(
		'agentConversationRequests.subject.mcp',
		'What a request asks to allow: calling a tool of a connected tool server; {tool} is the tool and {server} the server.',
	),
	subjectMove: message(
		'agentConversationRequests.subject.move',
		'What a request asks to allow: moving or renaming a file; {name} is the file and {target} where it goes.',
	),
	subjectQuestion: message(
		'agentConversationRequests.subject.question',
		'What a request asks, where it is a choice of the Agent’s own; {question} is the Agent’s question.',
	),
	subjectRead: message(
		'agentConversationRequests.subject.read',
		'What a request was about, inside a sentence: reading a file the Agent has no leave for; {name} is its name.',
	),
	subjectRun: message(
		'agentConversationRequests.subject.run',
		'What a request asks to allow, as a step row and a record name it: running a command; {command} is the command.',
	),
	subjectTool: message(
		'agentConversationRequests.subject.tool',
		'What a request asks to allow: calling a tool; {tool} is the tool.',
	),
	subjectTrust: message(
		'agentConversationRequests.subject.trust',
		'What a request asks to allow: trusting the folder the Agent works in.',
	),
	subjectTrustPath: message(
		'agentConversationRequests.subject.trustPath',
		'What a request asks to allow: trusting a folder; {path} is the folder.',
	),
	submit: message(
		'agentConversationRequests.question.submit',
		'Button that sends the answers to the Agent’s questions.',
	),
	submitAnyway: message(
		'agentConversationRequests.question.submitAnyway',
		'Button that sends the answers although some questions have none.',
	),
	submitCount: message(
		'agentConversationRequests.question.submitCount',
		'Button that sends the answer to a question with several choices; {count} is how many are chosen.',
	),
	submitFailed: message(
		'agentConversationRequests.submit.failed',
		'Under a request whose answer did not reach the Agent; {reason} is why.',
	),
	submitFailedPlain: message(
		'agentConversationRequests.submit.failedPlain',
		'Under a request whose answer did not reach the Agent, which gave no reason.',
	),
	submitting: message(
		'agentConversationRequests.submit.submitting',
		'Where the buttons were while an answer is on its way to the Agent.',
	),
	submitUnconfirmed: message(
		'agentConversationRequests.submit.unconfirmed',
		'Under a request whose answer went to the Agent without its effect showing, so it may or may not have taken effect.',
	),
	titleAccess: message(
		'agentConversationRequests.title.access',
		'Title of a request to open a file or folder the Agent has no leave for; {name} is its name.',
	),
	titleCreate: message(
		'agentConversationRequests.title.create',
		'Title of a request to create a file; {name} is the file.',
	),
	titleDelete: message(
		'agentConversationRequests.title.delete',
		'Title of a request to delete a file; {name} is the file.',
	),
	titleEdit: message(
		'agentConversationRequests.title.edit',
		'Title of a request to edit a file; {name} is the file.',
	),
	titleMcp: message(
		'agentConversationRequests.title.mcp',
		'Title of a request to call a tool of a connected tool server; {tool} is the tool and {server} the server.',
	),
	titleMove: message(
		'agentConversationRequests.title.move',
		'Title of a request to move or rename a file; {name} is the file and {target} where it goes.',
	),
	titleRead: message(
		'agentConversationRequests.title.read',
		'Title of a request to read a file the Agent has no leave for, as one outside the workspace; {name} is its name.',
	),
	titleRun: message('agentConversationRequests.title.run', 'Title of a request to run a command.'),
	titleTool: message(
		'agentConversationRequests.title.tool',
		'Title of a request to call a tool; {tool} is the tool.',
	),
	titleTrust: message(
		'agentConversationRequests.title.trust',
		'Title of a request to trust a folder.',
	),
	unanswered: message(
		'agentConversationRequests.question.unanswered',
		'Beside the submit button while some questions have no answer; {count} is how many.',
	),
	unansweredConfirm: message(
		'agentConversationRequests.question.unansweredConfirm',
		'Asked once the person submits with questions unanswered, where the Agent takes that; {count} is how many.',
	),
	viewPlan: message(
		'agentConversationRequests.plan.view',
		'Button that scrolls the conversation to the plan the Agent asks the person to review.',
	),
	viewPlanNamed: message(
		'agentConversationRequests.plan.viewNamed',
		'Link on the card that asks to review a file the Agent wrote; it brings the file into sight in the conversation.',
	),
	workingDirectory: message(
		'agentConversationRequests.approval.workingDirectory',
		'Under a command to approve that runs outside the conversation’s folder; {path} is where it runs.',
	),
	writesSettings: message(
		'agentConversationRequests.option.writesSettings',
		'Under an option that writes to the Agent’s own settings; {agent} is the Agent.',
	),
});
