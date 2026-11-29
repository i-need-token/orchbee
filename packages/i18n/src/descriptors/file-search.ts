import { defineMessages } from 'react-intl';

import { enUSFileSearchMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSFileSearchMessages);

/** Searching the active Workspace's files: Quick Open. */
export const fileSearchMessages = defineMessages({
	fileResults: message(
		'fileSearch.quickOpen.fileResults',
		'Separator label in Quick Open above the files the search of the Workspace found, lowercase as VS Code writes it.',
	),
	fileResultsTruncated: message(
		'fileSearch.quickOpen.fileResultsTruncated',
		'Separator label in Quick Open above the files found, when the Workspace holds more files than its file list keeps, so some were left out of the search. Lowercase like the plain file results label.',
	),
	goToFile: message(
		'fileSearch.actions.goToFile',
		'Action that opens Quick Open to find a file of the Workspace by name and open it, as VS Code names it.',
	),
	goToLineWithoutEditor: message(
		'fileSearch.quickOpen.goToLineWithoutEditor',
		'Shown in Quick Open after a typed colon, which goes to a line, while no text editor shows a file, as VS Code words it.',
	),
	noResults: message(
		'fileSearch.quickOpen.noResults',
		'Shown in Quick Open when neither the recently opened files nor the Workspace’s files match what was typed, as VS Code words it.',
	),
	noResultsTruncated: message(
		'fileSearch.quickOpen.noResultsTruncated',
		'Shown in Quick Open when nothing matches what was typed and the Workspace holds more files than its file list keeps, so some were left out of the search.',
	),
	placeholder: message(
		'fileSearch.quickOpen.placeholder',
		'Placeholder of the Quick Open field. The colon is typed after a file name to go to a line and must stay a colon.',
	),
	recentlyOpened: message(
		'fileSearch.quickOpen.recentlyOpened',
		'Separator label in Quick Open above the files opened recently in the Workspace, lowercase as VS Code writes it.',
	),
	removeFromHistory: message(
		'fileSearch.quickOpen.removeFromHistory',
		'Accessible name and tooltip of the button on a recently opened file in Quick Open that removes it from the list, as VS Code words it.',
	),
	searchFailed: message(
		'fileSearch.quickOpen.searchFailed',
		'Shown in Quick Open when the search of the Workspace’s files failed, as when its machine cannot be reached, and nothing else matches what was typed.',
	),
});
