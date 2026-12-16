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
	coverageMost: message(
		'agentConversationPreview.coverage.most',
		'Button under a record type that opens the record holding the most of that type; file is the end of its path.',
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
	filter: message(
		'agentConversationPreview.filter',
		'Placeholder of the field that filters the list of conversations.',
	),
	firstScreen: message(
		'agentConversationPreview.readings.firstScreen',
		'How long the chosen conversation took from the click to its first screen.',
	),
	fullRead: message(
		'agentConversationPreview.readings.fullRead',
		'How long reading the whole record took, in the background.',
	),
	fullReading: message(
		'agentConversationPreview.readings.fullReading',
		'While the whole record is read.',
	),
	internalSteps: message(
		'agentConversationPreview.internalSteps',
		'Switch that shows the steps an Agent takes to find its own tools, for debugging.',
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
		'Where a record type shows: the conversation’s header (H1).',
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
	readingsTitle: message(
		'agentConversationPreview.readings.title',
		'Heading of the panel of performance readings.',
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
	subagent: message(
		'agentConversationPreview.subagent',
		'Tag in the list on a conversation a subagent wrote.',
	),
	theme: message('agentConversationPreview.theme', 'Label of the switch between light and dark.'),
	themeDark: message('agentConversationPreview.themeDark', 'Dark theme.'),
	themeLight: message('agentConversationPreview.themeLight', 'Light theme.'),
	title: message(
		'agentConversationPreview.title',
		'Title of the development page that shows local Agent records as conversations.',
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
