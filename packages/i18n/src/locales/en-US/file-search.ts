export const enUSFileSearchMessages = {
	'fileSearch.actions.goToFile': 'Go to File…',
	'fileSearch.quickOpen.fileResults': 'file results',
	'fileSearch.quickOpen.fileResultsTruncated': 'file results (some files were not searched)',
	'fileSearch.quickOpen.goToLineWithoutEditor': 'Open a text editor first to go to a line.',
	'fileSearch.quickOpen.noResults': 'No matching results',
	'fileSearch.quickOpen.noResultsTruncated': 'No matching results (some files were not searched)',
	'fileSearch.quickOpen.placeholder': 'Search files by name (append : to go to line)',
	'fileSearch.quickOpen.recentlyOpened': 'recently opened',
	'fileSearch.quickOpen.removeFromHistory': 'Remove from Recently Opened',
	'fileSearch.quickOpen.searchFailed': 'The files could not be searched',
} as const;

export type FileSearchMessageId = keyof typeof enUSFileSearchMessages;
