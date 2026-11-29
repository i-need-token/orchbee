import { defineMessages } from 'react-intl';

import { enUSFileSearchMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSFileSearchMessages);

/** Searching the active Workspace's files: Quick Open and the File Bar's Search view. */
export const fileSearchMessages = defineMessages({
	fileResults: message(
		'fileSearch.quickOpen.fileResults',
		'Separator label in Quick Open above the files the search of the Workspace found, lowercase as VS Code writes it.',
	),
	fileResultsTruncated: message(
		'fileSearch.quickOpen.fileResultsTruncated',
		'Separator label in Quick Open above the files found, when the Workspace holds more files than its file list keeps, so some were left out of the search. Lowercase like the plain file results label.',
	),
	findInFiles: message(
		'fileSearch.actions.findInFiles',
		'Action that shows the Search view with its search box focused, filled from the selected text, to search the text of the Workspace’s files, as VS Code names it.',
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
	viewCancel: message(
		'fileSearch.view.cancel',
		'Title Action of the Search view, shown while a search has run for two seconds, that stops it, as VS Code names it.',
	),
	viewCancelled: message(
		'fileSearch.view.cancelled',
		'Shown in the Search view when a search was cancelled before it found anything. The tagged words are a link that searches again; keep the tags around their translation.',
	),
	viewClear: message(
		'fileSearch.view.clear',
		'Title Action of the Search view that clears the results and the search text, as VS Code names it.',
	),
	viewCollapseAll: message(
		'fileSearch.view.collapseAll',
		'Title Action of the Search view that collapses every file of the results, as VS Code names it.',
	),
	viewEmptySearch: message(
		'fileSearch.view.emptySearch',
		"Accessible name of the Search view's results while they are empty, as VS Code words it.",
	),
	viewExcludes: message(
		'fileSearch.view.excludes',
		"Label of the Search view's box for the files a search leaves out, lowercase as VS Code writes it.",
	),
	viewExcludesPlaceholder: message(
		'fileSearch.view.excludesPlaceholder',
		"Placeholder of the Search view's box for the files a search leaves out. The globs are examples and stay as they are.",
	),
	viewExpandAll: message(
		'fileSearch.view.expandAll',
		'Title Action of the Search view that expands every file of the results, as VS Code names it.',
	),
	viewFileMatches: message(
		'fileSearch.view.fileMatches',
		"Tooltip of the count beside a file in the Search view's results: how many matches it holds.",
	),
	viewFileRow: message(
		'fileSearch.view.fileRow',
		"Accessible name of a file in the Search view's results: how many matches it holds, its name and the folder it is in, as VS Code words it.",
	),
	viewFolderRow: message(
		'fileSearch.view.folderRow',
		"Accessible name of a searched folder in the Search view's results, shown when matches also lie outside it, as VS Code words it.",
	),
	viewIncludes: message(
		'fileSearch.view.includes',
		"Label of the Search view's box for the files a search keeps to, lowercase as VS Code writes it.",
	),
	viewIncludesPlaceholder: message(
		'fileSearch.view.includesPlaceholder',
		"Placeholder of the Search view's box for the files a search keeps to. The globs are examples and stay as they are.",
	),
	viewLimitHit: message(
		'fileSearch.view.limitHit',
		'Warning in the Search view when a search stopped at the most results it takes, as VS Code words it.',
	),
	viewMatchCase: message(
		'fileSearch.view.matchCase',
		"Toggle in the Search view's search box that makes the search tell capital letters apart, as VS Code names it.",
	),
	viewMatchRow: message(
		'fileSearch.view.matchRow',
		"Accessible name of a match in the Search view's results: the line text, the column it starts at and the text it matched, as VS Code words it.",
	),
	viewMatchWholeWord: message(
		'fileSearch.view.matchWholeWord',
		"Toggle in the Search view's search box that finds the text only as a whole word, as VS Code names it.",
	),
	viewMoreLines: message(
		'fileSearch.view.moreLines',
		"Tooltip of the mark after a match in the Search view's results that spans lines: how many lines it reaches past its first, as VS Code words it.",
	),
	viewNoResults: message(
		'fileSearch.view.noResults',
		'Shown in the Search view when a search with no files to include or exclude found nothing; ignore files such as .gitignore and the default exclusions may have left files out.',
	),
	viewNoResultsExcludes: message(
		'fileSearch.view.noResultsExcludes',
		'Shown in the Search view when a search that left files out found nothing. The tagged words are a link that searches every file; keep the tags around their translation.',
	),
	viewNoResultsIncludes: message(
		'fileSearch.view.noResultsIncludes',
		'Shown in the Search view when a search kept to some files and found nothing. The tagged words are a link that searches every file; keep the tags around their translation.',
	),
	viewNoResultsIncludesExcludes: message(
		'fileSearch.view.noResultsIncludesExcludes',
		'Shown in the Search view when a search kept to some files, left others out and found nothing. The tagged words are a link that searches every file; keep the tags around their translation.',
	),
	viewOmittedLongLines: message(
		'fileSearch.view.omittedLongLines',
		'Warning in the Search view when matched lines were too long for the search to carry, so their matches do not show.',
	),
	viewOtherFiles: message(
		'fileSearch.view.otherFiles',
		"Label in the Search view's results above the open files that lie outside the folders searched, as VS Code names it.",
	),
	viewOtherFilesRow: message(
		'fileSearch.view.otherFilesRow',
		"Accessible name of the Other files row in the Search view's results: how many matches lie in open files outside the folders searched.",
	),
	viewProgress: message(
		'fileSearch.view.progress',
		'Accessible name of the progress bar the Search view shows while a search runs.',
	),
	viewRefresh: message(
		'fileSearch.view.refresh',
		'Title Action of the Search view that searches again with what its boxes hold, as VS Code names it.',
	),
	viewRegexParseError: message(
		'fileSearch.view.regexParseError',
		"Shown under the Search view's search box when the search could not read its regular expression, as VS Code words it.",
	),
	viewRegexParseErrorDetail: message(
		'fileSearch.view.regexParseErrorDetail',
		"Shown under the Search view's search box when the search could not read its regular expression, followed by the search tool's own explanation, which is not translated.",
	),
	viewResultCount: message(
		'fileSearch.view.resultCount',
		"The Search view's count of what a search found: matches, then the files they are in.",
	),
	viewResultCountExcludesDisabled: message(
		'fileSearch.view.resultCountExcludesDisabled',
		"The Search view's count of what a search found, while it uses no exclude settings or ignore files such as .gitignore. The tagged word is a link that turns them back on; keep the tags around its translation.",
	),
	viewSearchFailed: message(
		'fileSearch.view.searchFailed',
		'Shown in the Search view when a search failed, as when the machine holding the files cannot be reached.',
	),
	viewSearchInput: message(
		'fileSearch.view.searchInput',
		"Placeholder and accessible name of the Search view's box for the text to find, as VS Code words it.",
	),
	viewSearchReturned: message(
		'fileSearch.view.searchReturned',
		'Announced to screen readers when a search ends with results: how many matches in how many files, as VS Code words it.',
	),
	viewSearchUnavailable: message(
		'fileSearch.view.searchUnavailable',
		'Shown in the Search view when the search tool that ships with Orchbee on the machine holding the files is missing or damaged, so nothing can be searched.',
	),
	viewSymlinkLoops: message(
		'fileSearch.view.symlinkLoops',
		'Warning in the Search view when symbolic links in a folder formed too many loops, so the search went on without following them.',
	),
	viewTitle: message(
		'fileSearch.view.title',
		'Title of the Search view in the File Bar, as VS Code names it.',
	),
	viewToggleDetails: message(
		'fileSearch.view.toggleDetails',
		'Button of the Search view that shows or hides its boxes for the files to include and exclude, as VS Code names it.',
	),
	viewTreeLabel: message(
		'fileSearch.view.treeLabel',
		"Accessible name of the Search view's results: the count of what the search found, then the text it searched for.",
	),
	viewUseExcludeSettings: message(
		'fileSearch.view.useExcludeSettings',
		"Toggle in the Search view's box for excluded files that applies the default exclusions and ignore files such as .gitignore, as VS Code names it.",
	),
	viewUseRegex: message(
		'fileSearch.view.useRegex',
		"Toggle in the Search view's search box that reads the text as a regular expression, as VS Code names it.",
	),
});
