import { defineMessages } from 'react-intl';

import { enUSAgentConversationPreviewMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSAgentConversationPreviewMessages);

/** The development page that shows local Agent records as conversations, with its performance readings. */
export const agentConversationPreviewMessages = defineMessages({
	backToWorkbench: message(
		'agentConversationPreview.backToWorkbench',
		'Link that leaves the page for Orchbee’s workbench.',
	),
	capabilities: message(
		'agentConversationPreview.capabilities',
		"Heading of the switch that takes capabilities away from a scenario's Agent.",
	),
	capabilitiesNoModelList: message(
		'agentConversationPreview.capabilities.noModelList',
		'Capability choice: the Agent gives no list of models.',
	),
	capabilitiesNoQueue: message(
		'agentConversationPreview.capabilities.noQueue',
		'Capability choice: the busy Agent queues no messages.',
	),
	capabilitiesNoStop: message(
		'agentConversationPreview.capabilities.noStop',
		'Capability choice: the Agent cannot be stopped from the view.',
	),
	capabilitiesScenario: message(
		'agentConversationPreview.capabilities.scenario',
		'Capability choice: as the scenario has them.',
	),
	choose: message(
		'agentConversationPreview.choose',
		'In place of a conversation before one is chosen.',
	),
	chooseFiles: message(
		'agentConversationPreview.chooseFiles',
		'Button that picks Agent record files.',
	),
	chooseFolder: message(
		'agentConversationPreview.chooseFolder',
		'Button that picks a folder of Agent records.',
	),
	copied: message(
		'agentConversationPreview.readings.copied',
		'What the copy button says for a moment once the readings are copied.',
	),
	copyFailed: message(
		'agentConversationPreview.readings.copyFailed',
		'What the copy button says when the clipboard refused.',
	),
	copyReadings: message(
		'agentConversationPreview.readings.copy',
		'Button that copies the readings as text.',
	),
	count: message('agentConversationPreview.count', 'How many conversations the list holds.'),
	coverageAll: message(
		'agentConversationPreview.coverage.all',
		'Option of the coverage panel that counts every picked record.',
	),
	coverageConversation: message(
		'agentConversationPreview.coverage.conversation',
		'Option of the coverage panel that counts the open conversation’s record.',
	),
	coverageExample: message(
		'agentConversationPreview.coverage.example',
		'Button beside a form in the coverage panel that brings an example of it into sight in the conversation.',
	),
	coverageFormMost: message(
		'agentConversationPreview.coverage.formMost',
		'Button under a form, after scanning every record, that opens the record showing it the most and brings an example into sight; file is the end of its path.',
	),
	coverageFormSeparator: message(
		'agentConversationPreview.coverage.formSeparator',
		'Between the names of forms in a list.',
	),
	coverageForms: message(
		'agentConversationPreview.coverage.forms',
		'Heading of the coverage panel section that counts the forms the conversation view shows, by component.',
	),
	coverageFormsReading: message(
		'agentConversationPreview.coverage.formsReading',
		'In the coverage panel, while the forms of the open conversation are still being counted.',
	),
	coverageMost: message(
		'agentConversationPreview.coverage.most',
		'Button under a record type that opens the record holding the most of that type; file is the end of its path.',
	),
	coverageNeverSeen: message(
		'agentConversationPreview.coverage.neverSeen',
		'After scanning every record, the forms no record shows, in a list; forms is the list.',
	),
	coverageNextExample: message(
		'agentConversationPreview.coverage.nextExample',
		"The same button once an example shows: it brings the next one into sight; at is that next one's place among them, count how many examples there are.",
	),
	coverageNoConversation: message(
		'agentConversationPreview.coverage.noConversation',
		'In the coverage panel before a conversation is open.',
	),
	coverageNoRecords: message(
		'agentConversationPreview.coverage.noRecords',
		'In the coverage panel before any record is picked.',
	),
	coverageReading: message(
		'agentConversationPreview.coverage.reading',
		'In the coverage panel while the open conversation’s record is still being read.',
	),
	coverageScan: message(
		'agentConversationPreview.coverage.scan',
		'Button that reads every picked record to count its types.',
	),
	coverageScanned: message(
		'agentConversationPreview.coverage.scanned',
		'How many of the picked records the scan has read.',
	),
	coverageScope: message(
		'agentConversationPreview.coverage.scope',
		'Label of the switch between the open conversation and every picked record.',
	),
	coverageStop: message(
		'agentConversationPreview.coverage.stop',
		'Button that stops the scan where it is.',
	),
	coverageSummary: message(
		'agentConversationPreview.coverage.summary',
		'How many record types the count found, and how many records no reader recognizes.',
	),
	coverageTitle: message(
		'agentConversationPreview.coverage.title',
		'Title of the panel that tells whether every type of record shows.',
	),
	coverageUnreadable: message(
		'agentConversationPreview.coverage.unreadable',
		'How many picked records the scan could not read.',
	),
	elements: message(
		'agentConversationPreview.readings.elements',
		'How many elements the page has now.',
	),
	empty: message(
		'agentConversationPreview.empty',
		'In place of the list before any records are picked.',
	),
	file: message(
		'agentConversationPreview.readings.file',
		'The record’s size and how many turns and entries it holds.',
	),
	fileLinkUnopenable: message(
		'agentConversationPreview.fileLink.unopenable',
		'Notice shown for a few seconds after a person chooses a link to a file in a message; the preview page cannot open files.',
	),
	filter: message(
		'agentConversationPreview.filter',
		'Placeholder of the field that filters the list of conversations.',
	),
	firstScreen: message(
		'agentConversationPreview.readings.firstScreen',
		'How long the chosen conversation took from the click to its first screen.',
	),
	formApprovalAllowed: message(
		'agentConversationPreview.form.approvalAllowed',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: an approval the person gave once.',
	),
	formApprovalChose: message(
		'agentConversationPreview.form.approvalChose',
		"In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: an option of the Agent's own that the person chose.",
	),
	formApprovalDeclined: message(
		'agentConversationPreview.form.approvalDeclined',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: an approval the person declined.',
	),
	formApprovalElsewhere: message(
		'agentConversationPreview.form.approvalElsewhere',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: an approval handled outside the conversation or allowed by Orchbee.',
	),
	formApprovalEnded: message(
		'agentConversationPreview.form.approvalEnded',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: an approval that timed out or went void as the turn ended.',
	),
	formApprovalFeedback: message(
		'agentConversationPreview.form.approvalFeedback',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: an approval the person declined, saying what to do instead.',
	),
	formApprovalLonger: message(
		'agentConversationPreview.form.approvalLonger',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: an approval the person gave for longer than once, as for the conversation.',
	),
	formChangesMany: message(
		'agentConversationPreview.form.changesMany',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a turn that changed more files than show at once.',
	),
	formDetailsImages: message(
		'agentConversationPreview.form.detailsImages',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step result with images.',
	),
	formDetailsNoOutput: message(
		'agentConversationPreview.form.detailsNoOutput',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a command that printed nothing.',
	),
	formDetailsOutputCut: message(
		'agentConversationPreview.form.detailsOutputCut',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: output the Agent cut short.',
	),
	formDetailsOutputFile: message(
		'agentConversationPreview.form.detailsOutputFile',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: output the Agent saved to a file.',
	),
	formDetailsSources: message(
		'agentConversationPreview.form.detailsSources',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step result with web sources.',
	),
	formDetailsStdin: message(
		'agentConversationPreview.form.detailsStdin',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: text the Agent typed into a running command.',
	),
	formDividerCompaction: message(
		'agentConversationPreview.form.dividerCompaction',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: the line where the Agent compacted the conversation.',
	),
	formDividerFork: message(
		'agentConversationPreview.form.dividerFork',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: the line where a copy of another conversation starts.',
	),
	formDividerRewind: message(
		'agentConversationPreview.form.dividerRewind',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: the line where the conversation was rewound.',
	),
	formDividerSettings: message(
		'agentConversationPreview.form.dividerSettings',
		"In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: the line where the Agent's model, effort or a mode changed.",
	),
	formErrorAccount: message(
		'agentConversationPreview.form.errorAccount',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: an error about the account.',
	),
	formErrorCutOff: message(
		'agentConversationPreview.form.errorCutOff',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: an error when an answer was cut off.',
	),
	formErrorNetwork: message(
		'agentConversationPreview.form.errorNetwork',
		'Form: an error of a request that never got through to the service.',
	),
	formErrorOther: message(
		'agentConversationPreview.form.errorOther',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: any other error.',
	),
	formErrorRecovered: message(
		'agentConversationPreview.form.errorRecovered',
		'Form: errors the Agent recovered from by trying again.',
	),
	formErrorRefused: message(
		'agentConversationPreview.form.errorRefused',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: an error when the model refused.',
	),
	formErrorServer: message(
		'agentConversationPreview.form.errorServer',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: an error from the model’s service.',
	),
	formErrorSignIn: message(
		'agentConversationPreview.form.errorSignIn',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: an error that asks to sign in again.',
	),
	formErrorTooLong: message(
		'agentConversationPreview.form.errorTooLong',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: an error when the conversation grew too long.',
	),
	formErrorUsageLimit: message(
		'agentConversationPreview.form.errorUsageLimit',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: an error when the usage limit was reached.',
	),
	formFoldFailed: message(
		'agentConversationPreview.form.foldFailed',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a turn that failed.',
	),
	formFoldInterrupted: message(
		'agentConversationPreview.form.foldInterrupted',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a turn that was interrupted.',
	),
	formFoldLonger: message(
		'agentConversationPreview.form.foldLonger',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a turn ending the Agent explained at length.',
	),
	formFoldNoAnswer: message(
		'agentConversationPreview.form.foldNoAnswer',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a turn that ended without an answer.',
	),
	formFoldTruncated: message(
		'agentConversationPreview.form.foldTruncated',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a turn whose record ends before it did.',
	),
	formMessageCommand: message(
		'agentConversationPreview.form.messageCommand',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a slash command the person gave.',
	),
	formMessageFiles: message(
		'agentConversationPreview.form.messageFiles',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a message from the person with attached files.',
	),
	formMessageImages: message(
		'agentConversationPreview.form.messageImages',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a message from the person with images.',
	),
	formMessageLong: message(
		'agentConversationPreview.form.messageLong',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a message from the person long enough to fold.',
	),
	formMessageMidTurn: message(
		'agentConversationPreview.form.messageMidTurn',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a message the Agent read partway through a turn.',
	),
	formMessagePasted: message(
		'agentConversationPreview.form.messagePasted',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a message from the person with pasted blocks.',
	),
	formMessageShell: message(
		'agentConversationPreview.form.messageShell',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a shell command the person ran through the Agent.',
	),
	formMessageTask: message(
		'agentConversationPreview.form.messageTask',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: the task the main Agent gave a subagent, at the top of its conversation.',
	),
	formNoticeAutoAllowStopped: message(
		'agentConversationPreview.form.noticeAutoAllowStopped',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: the notice that Orchbee stopped allowing routine confirmations.',
	),
	formNoticeCommand: message(
		'agentConversationPreview.form.noticeCommand',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: the output of a command the person ran.',
	),
	formNoticeGoal: message(
		'agentConversationPreview.form.noticeGoal',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a notice about the conversation’s goal.',
	),
	formNoticeHook: message(
		'agentConversationPreview.form.noticeHook',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: output of a hook.',
	),
	formNoticeMessage: message(
		'agentConversationPreview.form.noticeMessage',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a message from another Agent.',
	),
	formNoticeRecap: message(
		'agentConversationPreview.form.noticeRecap',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a recap the Agent was shown.',
	),
	formNoticeRestarted: message(
		'agentConversationPreview.form.noticeRestarted',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a notice that the Agent started again.',
	),
	formNoticeSchedule: message(
		'agentConversationPreview.form.noticeSchedule',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a notice from a schedule.',
	),
	formNoticeSubagentsStopped: message(
		'agentConversationPreview.form.noticeSubagentsStopped',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a notice that subagents were stopped.',
	),
	formNoticeSystem: message(
		'agentConversationPreview.form.noticeSystem',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a notice from the Agent itself.',
	),
	formNoticeTask: message(
		'agentConversationPreview.form.noticeTask',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a notice that a background task or subagent ended.',
	),
	formPlanAwaiting: message(
		'agentConversationPreview.form.planAwaiting',
		"In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a plan waiting for the person's review.",
	),
	formPlanFile: message(
		'agentConversationPreview.form.planFile',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a plan kept in a file, which a button opens.',
	),
	formPlanRecord: message(
		'agentConversationPreview.form.planRecord',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: the record of what the person decided on a plan.',
	),
	formPlanReviewed: message(
		'agentConversationPreview.form.planReviewed',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a plan approved, rejected or replaced by a newer one.',
	),
	formPlanUnreviewed: message(
		'agentConversationPreview.form.planUnreviewed',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a plan whose record says nothing of a review.',
	),
	formQuestionAnswered: message(
		'agentConversationPreview.form.questionAnswered',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: questions the person answered.',
	),
	formQuestionAsked: message(
		'agentConversationPreview.form.questionAsked',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: questions the Agent asked without stopping to wait.',
	),
	formQuestionElsewhere: message(
		'agentConversationPreview.form.questionElsewhere',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: questions answered outside the conversation, where the record does not say how.',
	),
	formQuestionEnded: message(
		'agentConversationPreview.form.questionEnded',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: questions that timed out or went void as the turn ended.',
	),
	formQuestionNote: message(
		'agentConversationPreview.form.questionNote',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: an answer with a note the person added.',
	),
	formQuestionOwnWords: message(
		'agentConversationPreview.form.questionOwnWords',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: an answer the person wrote in their own words rather than chose.',
	),
	formQuestionSaid: message(
		'agentConversationPreview.form.questionSaid',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: questions the person did not answer, saying something else instead.',
	),
	formQuestionUnanswered: message(
		'agentConversationPreview.form.questionUnanswered',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a question the person left without an answer.',
	),
	formStatusBackground: message(
		'agentConversationPreview.form.statusBackground',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that went on in the background.',
	),
	formStatusBlocked: message(
		'agentConversationPreview.form.statusBlocked',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step something blocked.',
	),
	formStatusDeclined: message(
		'agentConversationPreview.form.statusDeclined',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step the person declined.',
	),
	formStatusExitCode: message(
		'agentConversationPreview.form.statusExitCode',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a command that ended with a nonzero exit code.',
	),
	formStatusExitExplained: message(
		'agentConversationPreview.form.statusExitExplained',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a command with a nonzero exit code the Agent explained.',
	),
	formStatusFailed: message(
		'agentConversationPreview.form.statusFailed',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that failed.',
	),
	formStatusFailedReason: message(
		'agentConversationPreview.form.statusFailedReason',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a failed step whose reason the view knows.',
	),
	formStatusInterrupted: message(
		'agentConversationPreview.form.statusInterrupted',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that was interrupted.',
	),
	formStatusPageFailed: message(
		'agentConversationPreview.form.statusPageFailed',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a web page that failed to load.',
	),
	formStatusTimedOut: message(
		'agentConversationPreview.form.statusTimedOut',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that timed out.',
	),
	formStatusUnknown: message(
		'agentConversationPreview.form.statusUnknown',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step whose result the record does not tell.',
	),
	formStepBackground: message(
		'agentConversationPreview.form.stepBackground',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that started a background task.',
	),
	formStepChange: message(
		'agentConversationPreview.form.stepChange',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that changed a file.',
	),
	formStepCreated: message(
		'agentConversationPreview.form.stepCreated',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a change that created a file.',
	),
	formStepDeleted: message(
		'agentConversationPreview.form.stepDeleted',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a change that deleted a file.',
	),
	formStepFind: message(
		'agentConversationPreview.form.stepFind',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that found files by name.',
	),
	formStepFollowUp: message(
		'agentConversationPreview.form.stepFollowUp',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a message sent to a subagent already running.',
	),
	formStepGenerate: message(
		'agentConversationPreview.form.stepGenerate',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that generated an image.',
	),
	formStepGroup: message(
		'agentConversationPreview.form.stepGroup',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: steps of one kind shown together in one line.',
	),
	formStepImage: message(
		'agentConversationPreview.form.stepImage',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that looked at an image.',
	),
	formStepList: message(
		'agentConversationPreview.form.stepList',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that listed a folder.',
	),
	formStepManyFiles: message(
		'agentConversationPreview.form.stepManyFiles',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a change of more files than show at once.',
	),
	formStepMcp: message(
		'agentConversationPreview.form.stepMcp',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step of a tool from an MCP server.',
	),
	formStepMessage: message(
		'agentConversationPreview.form.stepMessage',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that sent a message to another Agent.',
	),
	formStepMonitor: message(
		'agentConversationPreview.form.stepMonitor',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that watched something.',
	),
	formStepMoved: message(
		'agentConversationPreview.form.stepMoved',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a change that moved a file.',
	),
	formStepMultilineCommand: message(
		'agentConversationPreview.form.stepMultilineCommand',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a command of more than one line.',
	),
	formStepPlan: message(
		'agentConversationPreview.form.stepPlan',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that wrote a plan.',
	),
	formStepRead: message(
		'agentConversationPreview.form.stepRead',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that read a file.',
	),
	formStepReadCut: message(
		'agentConversationPreview.form.stepReadCut',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a read the Agent cut short.',
	),
	formStepReadPart: message(
		'agentConversationPreview.form.stepReadPart',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a read of some lines of a file.',
	),
	formStepRun: message(
		'agentConversationPreview.form.stepRun',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that ran a command.',
	),
	formStepSchedule: message(
		'agentConversationPreview.form.stepSchedule',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that scheduled a task.',
	),
	formStepSearch: message(
		'agentConversationPreview.form.stepSearch',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that searched file contents.',
	),
	formStepSearchScope: message(
		'agentConversationPreview.form.stepSearchScope',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a search limited to some folder or files.',
	),
	formStepSkill: message(
		'agentConversationPreview.form.stepSkill',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that used a skill.',
	),
	formStepStop: message(
		'agentConversationPreview.form.stepStop',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that stopped a subagent or a task.',
	),
	formStepTool: message(
		'agentConversationPreview.form.stepTool',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step of a tool the view has no wording of its own for.',
	),
	formStepWait: message(
		'agentConversationPreview.form.stepWait',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that waited.',
	),
	formStepWebOpen: message(
		'agentConversationPreview.form.stepWebOpen',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that opened a web page.',
	),
	formStepWebSearch: message(
		'agentConversationPreview.form.stepWebSearch',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a step that searched the web.',
	),
	formSubagentBackground: message(
		'agentConversationPreview.form.subagentBackground',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a subagent running in the background.',
	),
	formSubagentConversation: message(
		'agentConversationPreview.form.subagentConversation',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a subagent whose own conversation can open.',
	),
	formSubagentFailed: message(
		'agentConversationPreview.form.subagentFailed',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a subagent that failed.',
	),
	formSubagentFinished: message(
		'agentConversationPreview.form.subagentFinished',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a subagent that finished.',
	),
	formSubagentGroup: message(
		'agentConversationPreview.form.subagentGroup',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: subagents started together, shown in one line.',
	),
	formSubagentIdle: message(
		'agentConversationPreview.form.subagentIdle',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a subagent that finished and can take more work.',
	),
	formSubagentModel: message(
		'agentConversationPreview.form.subagentModel',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a subagent with its own model or reasoning effort.',
	),
	formSubagentRunning: message(
		'agentConversationPreview.form.subagentRunning',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a subagent running.',
	),
	formSubagentStarting: message(
		'agentConversationPreview.form.subagentStarting',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a subagent starting.',
	),
	formSubagentStopped: message(
		'agentConversationPreview.form.subagentStopped',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a subagent that was stopped.',
	),
	formSubagentType: message(
		'agentConversationPreview.form.subagentType',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a subagent of a named type.',
	),
	formSubagentUnknown: message(
		'agentConversationPreview.form.subagentUnknown',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a subagent whose state the record does not tell.',
	),
	formSubagentWaiting: message(
		'agentConversationPreview.form.subagentWaiting',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a subagent waiting for the person.',
	),
	formTextLongAnswer: message(
		'agentConversationPreview.form.textLongAnswer',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a long answer shown as several rows.',
	),
	formTextNote: message(
		'agentConversationPreview.form.textNote',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a note the Agent left the person while it went on.',
	),
	formThinkingHeading: message(
		'agentConversationPreview.form.thinkingHeading',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: thinking the Agent kept only a heading of.',
	),
	formThinkingOnly: message(
		'agentConversationPreview.form.thinkingOnly',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: the line above an answer of a turn that only thought.',
	),
	formThinkingWords: message(
		'agentConversationPreview.form.thinkingWords',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a part of the Agent’s thinking shown where it happened.',
	),
	formTriggerBackground: message(
		'agentConversationPreview.form.triggerBackground',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a turn the end of a background task started.',
	),
	formTriggerMessage: message(
		'agentConversationPreview.form.triggerMessage',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a turn a message from another Agent started.',
	),
	formTriggerOther: message(
		'agentConversationPreview.form.triggerOther',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a turn something else started.',
	),
	formTriggerSchedule: message(
		'agentConversationPreview.form.triggerSchedule',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a turn a schedule started.',
	),
	formTriggerSubagent: message(
		'agentConversationPreview.form.triggerSubagent',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a turn a subagent ending started.',
	),
	formUnrecognized: message(
		'agentConversationPreview.form.unrecognized',
		'In the coverage panel, under the component it belongs to, the name of one form the conversation view shows: a record the reader does not recognize.',
	),
	fullRead: message(
		'agentConversationPreview.readings.fullRead',
		'How long reading the whole record took, in the background.',
	),
	fullReading: message(
		'agentConversationPreview.readings.fullReading',
		'While the whole record is read.',
	),
	hidden: message(
		'agentConversationPreview.hidden',
		'Switch on the conversation preview page that hides the conversation, as a Tab that is not in front is hidden, to check that a hidden conversation does no work.',
	),
	internalSteps: message(
		'agentConversationPreview.internalSteps',
		'Switch that shows the steps an Agent takes to find its own tools, for debugging.',
	),
	landingApproval: message(
		'agentConversationPreview.landing.approval',
		'Where a record type shows: the record of what the person answered to an approval (T15).',
	),
	landingBackground: message(
		'agentConversationPreview.landing.background',
		'Where a record type shows: the list of background tasks (D6).',
	),
	landingControls: message(
		'agentConversationPreview.landing.controls',
		'Where a record type shows: the values of the model, effort, mode and usage controls (C3–C6).',
	),
	landingDetails: message(
		'agentConversationPreview.landing.details',
		'Where a record type shows: a step’s details (T6).',
	),
	landingDivider: message(
		'agentConversationPreview.landing.divider',
		'Where a record type shows: a divider across the conversation (T10).',
	),
	landingDuplicate: message(
		'agentConversationPreview.landing.duplicate',
		'A record type that shows nothing because another record says the same.',
	),
	landingError: message(
		'agentConversationPreview.landing.error',
		'Where a record type shows: an error card (T12).',
	),
	landingFold: message(
		'agentConversationPreview.landing.fold',
		'Where a record type shows: a turn’s fold line, which says how it ended and how long it took (T9).',
	),
	landingHeader: message(
		'agentConversationPreview.landing.header',
		'Where a record type shows: what names the conversation and links from it, which its Panel’s header and menu show (H1).',
	),
	landingInternal: message(
		'agentConversationPreview.landing.internal',
		'A record type that shows nothing because it is the Agent’s own bookkeeping.',
	),
	landingLater: message(
		'agentConversationPreview.landing.later',
		'A record type that shows nothing yet, kept for a feature to come.',
	),
	landingMessage: message(
		'agentConversationPreview.landing.message',
		'Where a record type shows: a person’s message (T1).',
	),
	landingModelContext: message(
		'agentConversationPreview.landing.modelContext',
		'A record type that shows nothing because it is what the Agent tells its model.',
	),
	landingNotice: message(
		'agentConversationPreview.landing.notice',
		'Where a record type shows: a notice line (T11).',
	),
	landingPlan: message(
		'agentConversationPreview.landing.plan',
		'Where a record type shows: a plan card (T13).',
	),
	landingQuestion: message(
		'agentConversationPreview.landing.question',
		'Where a record type shows: the record of a question and its answer (T14).',
	),
	landingStep: message(
		'agentConversationPreview.landing.step',
		'Where a record type shows: a step line (T5).',
	),
	landingSubagent: message(
		'agentConversationPreview.landing.subagent',
		'Where a record type shows: a subagent card (T7).',
	),
	landingText: message(
		'agentConversationPreview.landing.text',
		'Where a record type shows: what the Agent said along the way or as its answer (T3, T8).',
	),
	landingThinking: message(
		'agentConversationPreview.landing.thinking',
		'Where a record type shows: thinking (T4).',
	),
	landingTrigger: message(
		'agentConversationPreview.landing.trigger',
		'Where a record type shows: the line that says what started a turn the person did not start (T2).',
	),
	landingUnrecognized: message(
		'agentConversationPreview.landing.unrecognized',
		'Where a record type shows: as an unrecognized record, which no reader knows (T18).',
	),
	language: message(
		'agentConversationPreview.language',
		'Label of the switch between the page’s languages.',
	),
	lastClick: message(
		'agentConversationPreview.readings.lastClick',
		'How long the page took from the last click to showing what it changed.',
	),
	listFailed: message(
		'agentConversationPreview.listFailed',
		'When reading the picked records for the list stopped partway.',
	),
	listing: message(
		'agentConversationPreview.listing',
		'While the picked records are read for the list.',
	),
	longTasks: message(
		'agentConversationPreview.readings.longTasks',
		'How many tasks blocked the page for more than 50 ms since the last reset, and the longest.',
	),
	memory: message(
		'agentConversationPreview.readings.memory',
		'How much memory the page uses now and at most since the conversation opened.',
	),
	newTabUnopenable: message(
		'agentConversationPreview.newTab.unopenable',
		'Notice shown for a few seconds after a person opens an earlier conversation in a new tab; the preview page has no tabs.',
	),
	noFolder: message(
		'agentConversationPreview.noFolder',
		'Heading in the list of conversations whose folder the record does not name.',
	),
	open: message(
		'agentConversationPreview.open',
		'Tooltip line of a development build’s marker in the sidebar, which opens this page.',
	),
	openFailed: message(
		'agentConversationPreview.openFailed',
		'When a chosen conversation’s record could not be read.',
	),
	opening: message('agentConversationPreview.opening', 'While a chosen conversation is read.'),
	pathCopyFailed: message(
		'agentConversationPreview.pathCopy.failed',
		'Notice shown for a few seconds after a person chooses Copy Path in a file’s menu in the conversation and the path could not be written to the clipboard.',
	),
	readingsTitle: message(
		'agentConversationPreview.readings.title',
		'Heading of the panel of performance readings.',
	),
	readingsTyping: message(
		'agentConversationPreview.readings.typing',
		'Performance reading: how long a key pressed in the input box takes to show, as the median and the slowest of the presses counted.',
	),
	replayEnded: message(
		'agentConversationPreview.replay.ended',
		"Shown under the replay's buttons once the replay has reached the end of the turn.",
	),
	replayPause: message('agentConversationPreview.replay.pause', 'Button that pauses the replay.'),
	replayResume: message(
		'agentConversationPreview.replay.resume',
		'Button that resumes a paused replay.',
	),
	replaySpeed: message(
		'agentConversationPreview.replay.speed',
		'Label of the choice of how fast the replay goes.',
	),
	replaySpeedTimes: message(
		'agentConversationPreview.replay.speedTimes',
		'One speed of the replay, as a multiple of how fast the Agent worked; speed is 1, 10 or 100.',
	),
	replayStart: message(
		'agentConversationPreview.replay.start',
		'Button that starts replaying the turn of the shown conversation with the most items.',
	),
	replayStep: message(
		'agentConversationPreview.replay.step',
		'Button that pauses the replay and moves it on to the next moment at which something changes.',
	),
	replayStop: message(
		'agentConversationPreview.replay.stop',
		'Button that ends the replay and shows the conversation as read from its record again.',
	),
	replayTitle: message(
		'agentConversationPreview.replay.title',
		"Heading of the preview page's panel that plays one turn of a record again as if it happened now.",
	),
	reset: message(
		'agentConversationPreview.readings.reset',
		'Button that counts long tasks from zero again.',
	),
	retry: message(
		'agentConversationPreview.retry',
		'Button that reads a conversation’s record again.',
	),
	rows: message(
		'agentConversationPreview.readings.rows',
		'How many rows of the conversation are drawn now.',
	),
	scenarioAreaApproval: message(
		'agentConversationPreview.scenario.area.approval',
		'Heading of the scenarios that try out approvals.',
	),
	scenarioAreaAsyncQuestion: message(
		'agentConversationPreview.scenario.area.asyncQuestion',
		'Heading of the scenarios that try out questions the Agent asks while it goes on working.',
	),
	scenarioAreaComposer: message(
		'agentConversationPreview.scenario.area.composer',
		'Heading of the scenarios that try out the input box, sending, the queue and the Agent’s settings.',
	),
	scenarioAreaConversation: message(
		'agentConversationPreview.scenario.area.conversation',
		'Heading of the scenarios of the conversation as a whole: what names it and links from it, and what it shows with nothing in it.',
	),
	scenarioAreaPage: message(
		'agentConversationPreview.scenario.area.page',
		"Heading of the scenarios of the pages an Agent opens in its input box's place, such as its settings.",
	),
	scenarioAreaPlan: message(
		'agentConversationPreview.scenario.area.plan',
		'Heading of the scenarios that try out plans to review and plan progress.',
	),
	scenarioAreaQuestion: message(
		'agentConversationPreview.scenario.area.question',
		'Heading of the scenarios that try out questions the Agent stops to wait on.',
	),
	scenarioAreaRunning: message(
		'agentConversationPreview.scenario.area.running',
		'Heading of the scenarios of an Agent at work.',
	),
	scenarioComposerAttachments: message(
		'agentConversationPreview.scenario.composer.attachments',
		'Scenario: a file too large to add, and one that fails while it is read.',
	),
	scenarioComposerAutoAllow: message(
		'agentConversationPreview.scenario.composer.autoAllow',
		"Scenario: Orchbee allows the Agent's routine confirmations, then stops.",
	),
	scenarioComposerBackground: message(
		'agentConversationPreview.scenario.composer.background',
		'Scenario: the Agent runs three tasks in the background after its turn.',
	),
	scenarioComposerContextFull: message(
		'agentConversationPreview.scenario.composer.contextFull',
		"Scenario: the Agent's context is 93% full.",
	),
	scenarioComposerContextHigh: message(
		'agentConversationPreview.scenario.composer.contextHigh',
		"Scenario: the Agent's context is 82% full.",
	),
	scenarioComposerCustomMode: message(
		'agentConversationPreview.scenario.composer.customMode',
		'Scenario: the Agent reports a mode outside its list.',
	),
	scenarioComposerDanger: message(
		'agentConversationPreview.scenario.composer.danger',
		'Scenario: the Agent in a mode that asks nothing.',
	),
	scenarioComposerEnded: message(
		'agentConversationPreview.scenario.composer.ended',
		"Scenario: the Agent's program has exited.",
	),
	scenarioComposerExitArmed: message(
		'agentConversationPreview.scenario.composer.exitArmed',
		'Scenario: the Agent says that the next Ctrl+C ends it.',
	),
	scenarioComposerIdle: message(
		'agentConversationPreview.scenario.composer.idle',
		'Scenario: an idle Agent with a draft, which takes a message.',
	),
	scenarioComposerLocked: message(
		'agentConversationPreview.scenario.composer.locked',
		'Scenario: a busy Agent whose settings cannot change until its turn ends.',
	),
	scenarioComposerMentions: message(
		'agentConversationPreview.scenario.composer.mentions',
		'Scenario: the files to mention after @ arrive in two batches.',
	),
	scenarioComposerManyModels: message(
		'agentConversationPreview.scenario.composer.manyModels',
		"Scenario: the Agent's own list has many models, some of providers the person added.",
	),
	scenarioComposerModelChanged: message(
		'agentConversationPreview.scenario.composer.modelChanged',
		"Scenario: the person changes the Agent's model, and the Agent takes it.",
	),
	scenarioComposerModelFailed: message(
		'agentConversationPreview.scenario.composer.modelFailed',
		"Scenario: the person changes the Agent's model, and the Agent says why it did not.",
	),
	scenarioComposerModelListOpen: message(
		'agentConversationPreview.scenario.composer.modelListOpen',
		"Scenario: the Agent's own list of models is open though this conversation did not open it, and it shows only some of them.",
	),
	scenarioComposerNamedFiles: message(
		'agentConversationPreview.scenario.composer.namedFiles',
		'Scenario: messages that name files on the computer of the Agent by their paths, and an input box that holds some for the next one.',
	),
	scenarioComposerUntold: message(
		'agentConversationPreview.scenario.composer.untold',
		'Scenario: the Agent does not tell its model or its mode, as where a status line of the person stands in the place of the line that names them.',
	),
	scenarioConversationSteps: message(
		'agentConversationPreview.scenario.conversation.steps',
		'Scenario: a turn plays step by step, reading files, running a command, editing a file, thinking, writing between steps, and a command that fails.',
	),
	scenarioPageFirstRun: message(
		'agentConversationPreview.scenario.page.firstRun',
		'Scenario title: the first page an Agent shows where it starts for the first time.',
	),
	scenarioPageSignInCode: message(
		'agentConversationPreview.scenario.page.signInCode',
		"Scenario title: an Agent's page that waits until the person signed in on the web and pasted the code from there.",
	),
	scenarioPageSignInFailed: message(
		'agentConversationPreview.scenario.page.signInFailed',
		"Scenario title: an Agent's page that says the sign-in on the web failed, with a way to try again.",
	),
	scenarioPageTerms: message(
		'agentConversationPreview.scenario.page.terms',
		'Scenario title: the page with the terms an Agent shows where it starts for the first time.',
	),
	scenarioPageUnreadRequest: message(
		'agentConversationPreview.scenario.page.unreadRequest',
		'Preview scenario: a request of a subagent that the conversation cannot read, as it is too long.',
	),
	scenarioRequestPlanFiles: message(
		'agentConversationPreview.scenario.request.planFiles',
		'Scenario: the person approved a file the Agent wrote for them, and the Agent then wrote two more to review.',
	),
	scenarioStartDraft: message(
		'agentConversationPreview.scenario.start.draft',
		'Scenario: a new conversation before its Agent starts, with the folder, the Agent, the model and the mode to choose, then the first message as the Agent starts and takes it.',
	),
	scenarioStartExited: message(
		'agentConversationPreview.scenario.start.exited',
		'Scenario: the Agent of a new conversation stopped before it took the first message, which is back in the input box, with what it showed last.',
	),
	scenarioStartNotFound: message(
		'agentConversationPreview.scenario.start.notFound',
		'Scenario: the Agent of a new conversation never ran, as where it is not installed, so the first message is back in the input box, with what the terminal showed in its place.',
	),
	scenarioStartTrust: message(
		'agentConversationPreview.scenario.start.trust',
		'Scenario: the Agent of a new conversation asks whether to trust the folder before it takes the first message.',
	),
	scenarioPageSettings: message(
		'agentConversationPreview.scenario.page.settings',
		"Scenario: the Agent's settings, each of which opens to the values it can be set to.",
	),
	scenarioPagePlugins: message(
		'agentConversationPreview.scenario.page.plugins',
		"Scenario: the Agent's plugins in two views, which can be searched, with more of them than the Agent shows at once.",
	),
	scenarioPageFolder: message(
		'agentConversationPreview.scenario.page.folder',
		'Name of a preview scenario: the page that installs a plugin from a folder, where that holds none.',
	),
	scenarioPageHooks: message(
		'agentConversationPreview.scenario.page.hooks',
		'Name of a preview scenario: the page that shows the hooks of a plugin.',
	),
	scenarioPageSetup: message(
		'agentConversationPreview.scenario.page.setup',
		'Name of a preview scenario: the page that asks for the settings of a plugin.',
	),
	scenarioPageBusy: message(
		'agentConversationPreview.scenario.page.busy',
		"Name of a preview scenario: a page of the Agent's that is not done yet.",
	),
	scenarioPageReviews: message(
		'agentConversationPreview.scenario.page.reviews',
		'Scenario: files the Agent wrote that wait for the person to approve or reject each.',
	),
	scenarioPageForm: message(
		'agentConversationPreview.scenario.page.form',
		'Scenario: a form of the Agent’s, which shows one of its boxes at a time.',
	),
	scenarioPageTask: message(
		'agentConversationPreview.scenario.page.task',
		'Scenario: one background task of the Agent’s with what it printed.',
	),
	scenarioPageChanges: message(
		'agentConversationPreview.scenario.page.changes',
		'Scenario: the changes the Agent made to one file.',
	),
	scenarioPageAsk: message(
		'agentConversationPreview.scenario.page.ask',
		"Scenario: the Agent's list of earlier conversations, which asks before it deletes one.",
	),
	scenarioPageSignIn: message(
		'agentConversationPreview.scenario.page.signIn',
		'Scenario: the Agent asks the person to sign in and how.',
	),
	scenarioPageRewind: message(
		'agentConversationPreview.scenario.page.rewind',
		"Scenario: the Agent's list of the person's messages, which the conversation can go back to.",
	),
	scenarioPageUnread: message(
		'agentConversationPreview.scenario.page.unread',
		"Scenario: the Agent shows a screen in its input box's place that the conversation cannot read.",
	),
	scenarioPageUnreadWorking: message(
		'agentConversationPreview.scenario.page.unreadWorking',
		'Scenario: as scenario.page.unread, while the Agent is at work on a turn, which that screen holds up.',
	),
	scenarioComposerEarlierList: message(
		'agentConversationPreview.scenario.composer.earlierList',
		"Scenario: the person opens the list of the Agent's earlier conversations in this folder, searches it, and goes to one.",
	),
	scenarioComposerNewConversation: message(
		'agentConversationPreview.scenario.composer.newConversation',
		'Scenario: the Agent is in a new conversation, with the way back to the one it was in before.',
	),
	scenarioComposerAgentDraft: message(
		'agentConversationPreview.scenario.composer.agentDraft',
		"Scenario: the Agent's own input box holds text that was typed on another device, which the conversation's box shows.",
	),
	scenarioComposerAgentDraftCut: message(
		'agentConversationPreview.scenario.composer.agentDraftCut',
		"Scenario: a message does not go for text the Agent's own input box holds and shows only a part of, which the person discards to send it.",
	),
	scenarioComposerModeInTurn: message(
		'agentConversationPreview.scenario.composer.modeInTurn',
		"Scenario: the person changes the Agent's mode while a turn runs, where one holds only from the next message.",
	),
	scenarioComposerModeStopped: message(
		'agentConversationPreview.scenario.composer.modeStopped',
		"Scenario: the person changes the Agent's mode, and the change stops partway, where the Agent asks less than before.",
	),
	scenarioComposerNoModelList: message(
		'agentConversationPreview.scenario.composer.noModelList',
		'Scenario: the Agent gives no list of models.',
	),
	scenarioComposerPlanMode: message(
		'agentConversationPreview.scenario.composer.planMode',
		'Scenario: the Agent in its plan mode.',
	),
	scenarioComposerQueued: message(
		'agentConversationPreview.scenario.composer.queued',
		'Scenario: the Agent is busy and three sent messages wait in its queue.',
	),
	scenarioComposerQuota: message(
		'agentConversationPreview.scenario.composer.quota',
		"Scenario: the person's usage limit is 91% used.",
	),
	scenarioComposerSendFailed: message(
		'agentConversationPreview.scenario.composer.sendFailed',
		'Scenario: a message the Agent says did not arrive goes back into the input box, which already holds new text.',
	),
	scenarioComposerSendModes: message(
		'agentConversationPreview.scenario.composer.sendModes',
		'Scenario: a busy Agent that takes a message in three ways.',
	),
	scenarioComposerSendUnsure: message(
		'agentConversationPreview.scenario.composer.sendUnsure',
		'Scenario: the Agent does not confirm a message within 10 seconds.',
	),
	scenarioComposerStatusLine: message(
		'agentConversationPreview.scenario.composer.statusLine',
		"Scenario: the Agent draws the person's own status line, of one line with colors.",
	),
	scenarioComposerStatusLineFourteen: message(
		'agentConversationPreview.scenario.composer.statusLineFourteen',
		"Scenario: the Agent draws the person's own status line, of fourteen lines, more than show at once.",
	),
	scenarioComposerStatusLineThree: message(
		'agentConversationPreview.scenario.composer.statusLineThree',
		"Scenario: the Agent draws the person's own status line, of three lines, one of them longer than the view is wide.",
	),
	scenarioComposerStoppedQueue: message(
		'agentConversationPreview.scenario.composer.stoppedQueue',
		'Scenario: the person stops the Agent while messages wait in its queue, which stay unsent.',
	),
	scenarioComposerTwoModeGroups: message(
		'agentConversationPreview.scenario.composer.twoModeGroups',
		"Scenario: an Agent with two groups of modes, as Codex's permissions and collaboration.",
	),
	scenarioConversationDiagrams: message(
		'agentConversationPreview.scenario.conversation.diagrams',
		'Scenario: the Agent answers with Mermaid diagrams of several kinds, one whose code is wrong, and one it is still writing.',
	),
	scenarioConversationDisconnected: message(
		'agentConversationPreview.scenario.conversation.disconnected',
		'Scenario: Orchbee lost touch with the Agent in the middle of a turn.',
	),
	scenarioConversationErrors: message(
		'agentConversationPreview.scenario.conversation.errors',
		"Scenario: turns the errors of a model's service ran into, one of which the Agent recovered from.",
	),
	scenarioConversationNew: message(
		'agentConversationPreview.scenario.conversation.new',
		'Scenario: a new conversation that holds nothing yet.',
	),
	scenarioConversationPullRequest: message(
		'agentConversationPreview.scenario.conversation.pullRequest',
		"Scenario: the Agent opened a pull request, which the menu of the conversation's Panel opens.",
	),
	scenarioConversationRetrying: message(
		'agentConversationPreview.scenario.conversation.retrying',
		'Scenario: a turn whose Agent waits to ask its model again, as its service failed.',
	),
	scenarioConversationSideQuestions: message(
		'agentConversationPreview.scenario.conversation.sideQuestions',
		"Scenario: questions the person asked the Agent on the side with /btw: one answered, one whose answer only the Agent's screen shows, one without an answer, and one still being answered.",
	),
	scenarioConversationUnknown: message(
		'agentConversationPreview.scenario.conversation.unknown',
		"Scenario: Orchbee cannot tell the Agent's state in the middle of a turn.",
	),
	scenarioList: message(
		'agentConversationPreview.scenario.list',
		'Heading of the list of hand-written conversations, each in a state records seldom hold; choosing one shows it in place of the record.',
	),
	scenarioRequestAgentChoice: message(
		'agentConversationPreview.scenario.request.agentChoice',
		'Scenario: the Agent asks choices of its own, such as a model to fall back to when its usage runs out and whether to go on.',
	),
	scenarioRequestAsyncAfterTurn: message(
		'agentConversationPreview.scenario.request.asyncAfterTurn',
		'Scenario: a question the Agent asked without waiting stays open after its turn ends.',
	),
	scenarioRequestAsyncDismiss: message(
		'agentConversationPreview.scenario.request.asyncDismiss',
		'Scenario: the person leaves a question the Agent asked without waiting unanswered.',
	),
	scenarioRequestAsyncInput: message(
		'agentConversationPreview.scenario.request.asyncInput',
		'Scenario: the Agent asks a question answered only in words, without stopping to wait.',
	),
	scenarioRequestAsyncOptions: message(
		'agentConversationPreview.scenario.request.asyncOptions',
		'Scenario: the Agent asks a question with options without stopping to wait.',
	),
	scenarioRequestAsyncTwo: message(
		'agentConversationPreview.scenario.request.asyncTwo',
		'Scenario: two questions the Agent asked without waiting are open at once.',
	),
	scenarioRequestCommand: message(
		'agentConversationPreview.scenario.request.command',
		'Scenario: the Agent asks to run a command and offers four answers.',
	),
	scenarioRequestCreateOutside: message(
		'agentConversationPreview.scenario.request.createOutside',
		'Scenario: the Agent asks to create a file outside the workspace.',
	),
	scenarioRequestLongCommand: message(
		'agentConversationPreview.scenario.request.longCommand',
		'Scenario: the Agent asks to run a long command over several lines that holds characters no one could see.',
	),
	scenarioRequestLongEdit: message(
		'agentConversationPreview.scenario.request.longEdit',
		'Scenario: the Agent asks to edit a file with a long change.',
	),
	scenarioRequestMany: message(
		'agentConversationPreview.scenario.request.many',
		'Scenario: three requests wait at once, one of them from a subagent.',
	),
	scenarioRequestOutcomes: message(
		'agentConversationPreview.scenario.request.outcomes',
		'Scenario: requests that ended without the person: handled outside the conversation first, timed out, void at the turn’s end, and allowed by Orchbee.',
	),
	scenarioRequestPlanProgress: message(
		'agentConversationPreview.scenario.request.planProgress',
		'Scenario: the Agent is two steps through a plan of five, with a failed and a skipped step.',
	),
	scenarioRequestPlanRejected: message(
		'agentConversationPreview.scenario.request.planRejected',
		'Scenario: after the person rejected a plan, the Agent wrote a new one.',
	),
	scenarioRequestPlanReview: message(
		'agentConversationPreview.scenario.request.planReview',
		'Scenario: the Agent waits for the person to approve a long plan, with three answers.',
	),
	scenarioRequestQuestionCountdown: message(
		'agentConversationPreview.scenario.request.questionCountdown',
		'Scenario: a question the Agent decides by itself after a minute.',
	),
	scenarioRequestQuestionFour: message(
		'agentConversationPreview.scenario.request.questionFour',
		'Scenario: the Agent asks four questions with short labels: single choice, several choices, options with previews, and a long question.',
	),
	scenarioRequestQuestionInterrupted: message(
		'agentConversationPreview.scenario.request.questionInterrupted',
		'Scenario: the person writes an answer of their own and the turn is interrupted before they submit it.',
	),
	scenarioRequestQuestionLongOptions: message(
		'agentConversationPreview.scenario.request.questionLongOptions',
		'Scenario: a question with many long options that take scrolling to read.',
	),
	scenarioRequestQuestionNoHeaders: message(
		'agentConversationPreview.scenario.request.questionNoHeaders',
		'Scenario: the Agent asks three questions without short labels, each with options in words only.',
	),
	scenarioRequestQuestionSingle: message(
		'agentConversationPreview.scenario.request.questionSingle',
		'Scenario: the Agent stops to ask one question with a single answer.',
	),
	scenarioRequestSwap: message(
		'agentConversationPreview.scenario.request.swap',
		'Scenario: the request on the card changes to another one just as the person is about to answer.',
	),
	scenarioRequestTool: message(
		'agentConversationPreview.scenario.request.tool',
		'Scenario: the Agent asks to call a tool with many arguments.',
	),
	scenarioRequestTrust: message(
		'agentConversationPreview.scenario.request.trust',
		'Scenario: the Agent asks the person to trust a folder.',
	),
	scenarioRunningStopNoResponse: message(
		'agentConversationPreview.scenario.running.stopNoResponse',
		'Scenario: the person presses Stop and the Agent does not respond.',
	),
	subagent: message(
		'agentConversationPreview.subagent',
		'Tag in the list on a conversation a subagent wrote.',
	),
	terminalUnopenable: message(
		'agentConversationPreview.terminal.unopenable',
		'Said for a few seconds when a press on this page asked for the terminal of the Agent, which it has none of.',
	),
	theme: message('agentConversationPreview.theme', 'Label of the switch between light and dark.'),
	themeDark: message('agentConversationPreview.themeDark', 'Dark theme.'),
	themeLight: message('agentConversationPreview.themeLight', 'Light theme.'),
	title: message(
		'agentConversationPreview.title',
		'Title of the development page that shows local Agent records as conversations.',
	),
	touch: message(
		'agentConversationPreview.touch',
		'Switch that shows the conversation as a device without hover shows it, such as a phone or a tablet.',
	),
	untitled: message(
		'agentConversationPreview.untitled',
		'In the list, a conversation without a title.',
	),
	width: message(
		'agentConversationPreview.width',
		'Label of the switch of the conversation’s width.',
	),
	widthFull: message(
		'agentConversationPreview.widthFull',
		'The conversation as wide as the page allows.',
	),
	widthPixels: message(
		'agentConversationPreview.widthPixels',
		'The conversation this many CSS pixels wide.',
	),
});
