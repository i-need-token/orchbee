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
