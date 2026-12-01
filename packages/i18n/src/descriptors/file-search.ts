import { defineMessages } from 'react-intl';

import { enUSFileSearchMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSFileSearchMessages);

/** Searching the active Workspace's files: Quick Open and the File Bar's Search view. */
export const fileSearchMessages = defineMessages({
	addCursors: message(
		'fileSearch.actions.addCursors',
		'Action that opens the file of the focused row of the Search view’s results with a cursor at each of the file’s matches, as VS Code names it.',
	),
	copy: message(
		'fileSearch.actions.copy',
		'Action on a row of the Search view’s results that copies it as text: a match with its line and column, a file with its path and matches, or a folder with its files, as VS Code names it.',
	),
	copyAll: message(
		'fileSearch.actions.copyAll',
		'Action in the context menu of the Search view’s results that copies all of them as text, as VS Code names it.',
	),
	copyPath: message(
		'fileSearch.actions.copyPath',
		'Action in the context menu of a file or a folder in the Search view’s results that copies its full path, as VS Code names it.',
	),
	dismiss: message(
		'fileSearch.actions.dismiss',
		'Action on a row of the Search view’s results that takes it out of them and changes no file, as VS Code names it.',
	),
	editorCategory: message(
		'fileSearch.editor.category',
		'Action category of the search editor’s commands, and the title of their keys in the keyboard shortcut settings, as VS Code names it.',
	),
	editorContextLines: message(
		'fileSearch.editor.contextLines',
		'Accessible name of the search editor’s number box for how many lines to show around each match.',
	),
	editorCopyToEditor: message(
		'fileSearch.editor.copyToEditor',
		'Tooltip of the link after the count of the Search view’s results that opens them in a search editor, as VS Code words it.',
	),
	editorDecreaseContextLines: message(
		'fileSearch.editor.decreaseContextLines',
		'Action that shows one line fewer around each match in the search editor, as VS Code names it.',
	),
	editorDeleteFileResults: message(
		'fileSearch.editor.deleteFileResults',
		'Action that deletes the results of the file the cursor is in from a search editor’s results, as VS Code names it.',
	),
	editorFocusExcludes: message(
		'fileSearch.editor.focusExcludes',
		'Action that moves the keys to the search editor’s box for the files a search leaves out, as VS Code names it.',
	),
	editorFocusIncludes: message(
		'fileSearch.editor.focusIncludes',
		'Action that moves the keys to the search editor’s box for the files a search reads, as VS Code names it.',
	),
	editorFocusInput: message(
		'fileSearch.editor.focusInput',
		'Action that moves the keys to the search editor’s search box, as VS Code names it.',
	),
	editorIncreaseContextLines: message(
		'fileSearch.editor.increaseContextLines',
		'Action that shows one line more around each match in the search editor, as VS Code names it.',
	),
	editorMatch: message(
		'fileSearch.editor.match',
		'What a screen reader hears as the keys move to a match in a search editor’s results, as VS Code words it. match is the matched text, line the line of the results it is on, and file the path of its file.',
	),
	editorNew: message(
		'fileSearch.editor.new',
		'Action that opens a new search editor, as VS Code names it.',
	),
	editorNoResults: message(
		'fileSearch.editor.noResults',
		'First line of a search editor’s results when the search found nothing, as VS Code words it.',
	),
	editorOpen: message(
		'fileSearch.editor.open',
		'Action that shows the search editor used last, or opens one, as VS Code names it.',
	),
	editorOpenInEditor: message(
		'fileSearch.editor.openInEditor',
		'Link after the count of the Search view’s results that opens them in a search editor, as VS Code words it.',
	),
	editorOpenNew: message(
		'fileSearch.editor.openNew',
		'Title Action of the Search view that opens a new search editor with the view’s options, as VS Code names it.',
	),
	editorOpenResults: message(
		'fileSearch.editor.openResults',
		'Action that opens the Search view’s results in a search editor, as VS Code names it.',
	),
	editorOpenToSide: message(
		'fileSearch.editor.openToSide',
		'Action that opens a new search editor in a pinned tab, as VS Code names it.',
	),
	editorRun: message(
		'fileSearch.editor.run',
		'Link in a search editor that holds a search whose results it does not show yet, which runs the search, as VS Code words it.',
	),
	editorSearchAgain: message(
		'fileSearch.editor.searchAgain',
		'Action that runs a search editor’s search again, as VS Code names it.',
	),
	editorSelectAllMatches: message(
		'fileSearch.editor.selectAllMatches',
		'Action that selects every match in a search editor’s results, as VS Code names it.',
	),
	editorSummary: message(
		'fileSearch.editor.summary',
		'First line of a search editor’s results: how many matches the search found, in how many files, as VS Code words it.',
	),
	editorTitle: message(
		'fileSearch.editor.title',
		'Title of a search editor’s tab. name is what it searches for, or the name of its file without its extension.',
	),
	editorToggleCaseSensitive: message(
		'fileSearch.editor.toggleCaseSensitive',
		'Action that turns Match Case on or off in a search editor, as VS Code names it.',
	),
	editorToggleContextLines: message(
		'fileSearch.editor.toggleContextLines',
		'Action and button that show or hide the lines around each match in a search editor, as VS Code names it.',
	),
	editorToggleRegex: message(
		'fileSearch.editor.toggleRegex',
		'Action that turns Use Regular Expression on or off in a search editor, as VS Code names it.',
	),
	editorToggleWholeWord: message(
		'fileSearch.editor.toggleWholeWord',
		'Action that turns Match Whole Word on or off in a search editor, as VS Code names it.',
	),
	editorUntitled: message(
		'fileSearch.editor.untitled',
		'Title of the tab of a search editor that has searched for nothing yet.',
	),
	excludeFileType: message(
		'fileSearch.actions.excludeFileType',
		'Action in the context menu of a file in the Search view’s results that adds files of its type to the files to exclude, as VS Code names it.',
	),
	excludeFolder: message(
		'fileSearch.actions.excludeFolder',
		'Action in the context menu of a folder in the Search view’s results that searches everywhere but in that folder, as VS Code names it.',
	),
	expandRecursively: message(
		'fileSearch.actions.expandRecursively',
		'Action in the context menu of a folder in the Search view’s results that expands it and everything in it, as VS Code names it.',
	),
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
	focusNextResult: message(
		'fileSearch.actions.focusNextResult',
		'Action that opens the Search view’s match after the selected one with the keys in the editor, as VS Code names it.',
	),
	focusPreviousResult: message(
		'fileSearch.actions.focusPreviousResult',
		'Action that opens the Search view’s match before the selected one with the keys in the editor, as VS Code names it.',
	),
	goToFile: message(
		'fileSearch.actions.goToFile',
		'Action that opens Quick Open to find a file of the Workspace by name and open it, as VS Code names it.',
	),
	goToLineWithoutEditor: message(
		'fileSearch.quickOpen.goToLineWithoutEditor',
		'Shown in Quick Open after a typed colon, which goes to a line, while no text editor shows a file, as VS Code words it.',
	),
	includeFileType: message(
		'fileSearch.actions.includeFileType',
		'Action in the context menu of a file in the Search view’s results that adds files of its type to the files to include, worded exactly as VS Code names it.',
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
	quickOpenGoToFile: message(
		'fileSearch.quickOpen.goToFile',
		'What text without a prefix does in Quick Open, as its help lists it, as VS Code words it.',
	),
	quickOpenGoToLine: message(
		'fileSearch.quickOpen.goToLine',
		'What a colon does in Quick Open, as its help lists it, as VS Code words it.',
	),
	quickOpenGoToOffset: message(
		'fileSearch.quickOpen.goToOffset',
		'What two colons do in Quick Open, as its help lists it: going to a character of the file by its count from the start, as VS Code words it.',
	),
	quickOpenHelpPlaceholder: message(
		'fileSearch.quickOpen.helpPlaceholder',
		'Placeholder of the Quick Open field while it lists what each prefix does. The question mark is what is typed and must stay a question mark.',
	),
	quickOpenHelpRow: message(
		'fileSearch.quickOpen.helpRow',
		'Accessible name of a prefix in Quick Open’s help. prefix is the text typed, as a colon; description says what it does.',
	),
	quickOpenInvalidLink: message(
		'fileSearch.quickOpen.invalidLink',
		'Quick Open’s row for typed text that is written as a link and opens nothing, as VS Code words it.',
	),
	quickOpenInvalidLinkDescription: message(
		'fileSearch.quickOpen.invalidLinkDescription',
		'What Quick Open’s row for an invalid link says beside its name, as VS Code words it.',
	),
	quickOpenLinkNotOpened: message(
		'fileSearch.quickOpen.linkNotOpened',
		'Warning after the link typed in Quick Open was chosen and did not open, as VS Code words it.',
	),
	quickOpenOpenLink: message(
		'fileSearch.quickOpen.openLink',
		'Quick Open’s row for a typed link, which opens it; the link itself stands beside it. As VS Code words it.',
	),
	quickOpenSearchActions: message(
		'fileSearch.quickOpen.searchActions',
		'What a greater-than sign does in Quick Open, as its help lists it: going on to the search of the Workbench’s Actions.',
	),
	quickOpenSearchText: message(
		'fileSearch.quickOpen.searchText',
		'What a percent sign does in Quick Open, as its help lists it: searching the text of the Workspace’s files, as VS Code words it.',
	),
	quickSearchEnterTerm: message(
		'fileSearch.quickSearch.enterTerm',
		'Shown in Quick Open’s search of the files’ text before any text to find is typed, as VS Code words it.',
	),
	quickSearchMatch: message(
		'fileSearch.quickSearch.match',
		'Accessible name of a match in Quick Open’s search of the files’ text. line and column say where in its file it lies; text is the line’s text around it.',
	),
	quickSearchMore: message(
		'fileSearch.quickSearch.more',
		'Row below the first matches of a file in Quick Open’s search of the files’ text, which shows the rest in the Search view, as VS Code words it.',
	),
	quickSearchMoreFiles: message(
		'fileSearch.quickSearch.moreFiles',
		'Last row of Quick Open’s search of the files’ text when more files match than it lists, which shows the rest in the Search view, as VS Code words it.',
	),
	quickSearchOpenFile: message(
		'fileSearch.quickSearch.openFile',
		'Accessible name and tooltip of the button on a file in Quick Open’s search of the files’ text that opens the file, as VS Code words it.',
	),
	quickSearchOpenInSearchView: message(
		'fileSearch.quickSearch.openInSearchView',
		'Accessible name and tooltip of the buttons on a match and in the field of Quick Open’s search of the files’ text that go on with the search in the Search view, as VS Code words it.',
	),
	quickSearchPlaceholder: message(
		'fileSearch.quickSearch.placeholder',
		'Placeholder of the Quick Open field while it searches the text of the Workspace’s files, as VS Code words it.',
	),
	recentlyOpened: message(
		'fileSearch.quickOpen.recentlyOpened',
		'Separator label in Quick Open above the files opened recently in the Workspace, lowercase as VS Code writes it.',
	),
	removeFromHistory: message(
		'fileSearch.quickOpen.removeFromHistory',
		'Accessible name and tooltip of the button on a recently opened file in Quick Open that removes it from the list, as VS Code words it.',
	),
	replaceInFiles: message(
		'fileSearch.actions.replaceInFiles',
		'Action that shows the Search view with its replace box open and its search box focused, filled from the selected text, to replace text in the Workspace’s files, as VS Code names it.',
	),
	restrictToFolder: message(
		'fileSearch.actions.restrictToFolder',
		'Action in the context menu of a folder in the Search view’s results that searches in that folder alone, as VS Code names it.',
	),
	revealInExplorer: message(
		'fileSearch.actions.revealInExplorer',
		'Action in the context menu of a file in the Search view’s results, a changed file in Source Control and a file tab that shows the Explorer with that file selected, as VS Code names it.',
	),
	searchFailed: message(
		'fileSearch.quickOpen.searchFailed',
		'Shown in Quick Open when the search of the Workspace’s files failed, as when its machine cannot be reached, and nothing else matches what was typed.',
	),
	undoAllFiles: message(
		'fileSearch.undo.allFiles',
		'Button of the question before an editor’s Undo takes back a replace made in several files: undo it in every one of them. count is how many, always more than one.',
	),
	undoChanged: message(
		'fileSearch.undo.changed',
		'Warning when a replace made in several files can be undone only in the current file, because others changed since. label is the replace’s name; names lists the full paths of the files that changed, joined by commas, as VS Code words it.',
	),
	undoFailed: message(
		'fileSearch.undo.failed',
		'Error when undoing a replace made from the Search view failed. label is the replace’s name.',
	),
	undoLabel: message(
		'fileSearch.undo.label',
		'Name of a replace made from the Search view on the undo stack, which the undo question quotes, as VS Code names a bulk edit.',
	),
	undoQuestion: message(
		'fileSearch.undo.question',
		'Question before an editor’s Undo takes back a replace made in several files, as VS Code words it. label is the replace’s name.',
	),
	undoShortcut: message(
		'fileSearch.undo.shortcut',
		'Name in the keyboard shortcut settings of the editor’s Undo, which asks first before it takes back a replace made in several files.',
	),
	undoThisFile: message(
		'fileSearch.undo.thisFile',
		'Button of the question before an editor’s Undo takes back a replace made in several files: undo it in the current file alone, as VS Code words it.',
	),
	unsavedEntry: message(
		'fileSearch.unsavedEntry',
		'Accessible name of a file Quick Open lists whose tab has unsaved edits, as VS Code words it. {name} is the file and its folder.',
	),
	viewAsList: message(
		'fileSearch.view.asList',
		'Title Action of the Search view that lists the files of the results with their folders beside them, as VS Code names it.',
	),
	viewAsTree: message(
		'fileSearch.view.asTree',
		'Title Action of the Search view that nests the files of the results under their folders, as VS Code names it.',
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
	viewClearedInput: message(
		'fileSearch.view.clearedInput',
		'What a screen reader hears as a key empties one of the search boxes.',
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
	viewFolderNotFound: message(
		'fileSearch.view.folderNotFound',
		'Shown under the Search view search box when none of the folders that files to include asks for exists; names the first one, as VS Code does.',
	),
	viewFolderRow: message(
		'fileSearch.view.folderRow',
		"Accessible name of a searched folder in the Search view's results, shown when matches also lie outside it, as VS Code words it.",
	),
	viewHistoryHint: message(
		'fileSearch.view.historyHint',
		'The placeholder of a search box that has focus, saying that the Up and Down keys go through what the box held before. {placeholder} is the placeholder it has otherwise.',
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
	viewNoOpenEditorResults: message(
		'fileSearch.view.noOpenEditorResults',
		'Shown in the Search view when a search kept to the open editors found nothing; the default exclusions and ignore files such as .gitignore may have left files out. Editors are the tabs that show files.',
	),
	viewNoOpenEditorResultsExcludes: message(
		'fileSearch.view.noOpenEditorResultsExcludes',
		'Shown in the Search view when a search kept to the open editors left files out and found nothing. The tagged words are a link that searches every file; keep the tags around their translation.',
	),
	viewNoOpenEditorResultsIncludes: message(
		'fileSearch.view.noOpenEditorResultsIncludes',
		'Shown in the Search view when a search kept to some of the open editors and found nothing. The tagged words are a link that searches every file; keep the tags around their translation.',
	),
	viewNoOpenEditorResultsIncludesExcludes: message(
		'fileSearch.view.noOpenEditorResultsIncludesExcludes',
		'Shown in the Search view when a search kept to some of the open editors, left others out and found nothing. The tagged words are a link that searches every file; keep the tags around their translation.',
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
	viewOnlyChangedFiles: message(
		'fileSearch.view.onlyChangedFiles',
		'Toggle in the Search view box for included files that keeps the search to the files Source Control lists changes of, as VS Code names it.',
	),
	viewOnlyOpenEditors: message(
		'fileSearch.view.onlyOpenEditors',
		'Toggle in the Search view box for included files that keeps the search to the files open in tabs, as VS Code names it.',
	),
	viewOtherFiles: message(
		'fileSearch.view.otherFiles',
		"Label in the Search view's results above the open files that lie outside the folders searched, as VS Code names it.",
	),
	viewOtherFilesRow: message(
		'fileSearch.view.otherFilesRow',
		"Accessible name of the Other files row in the Search view's results: how many matches lie in open files outside the folders searched.",
	),
	viewPreserveCase: message(
		'fileSearch.view.preserveCase',
		'Toggle inside the Search view’s replace box that makes each replacement take the case of the text it replaces, as VS Code names it.',
	),
	viewProgress: message(
		'fileSearch.view.progress',
		'Accessible name of the progress bar the Search view shows while a search runs.',
	),
	viewQuestionCancel: message(
		'fileSearch.view.questionCancel',
		'Cancel button of the Search view’s questions, which answers none of them.',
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
	viewReplace: message(
		'fileSearch.view.replace',
		'Placeholder and accessible name of the Search view’s replace box, its button that replaces a match, and the confirmation of Replace All, as VS Code words them.',
	),
	viewReplaceAll: message(
		'fileSearch.view.replaceAll',
		'Button beside the Search view’s replace box, and on a file or folder of the results, that replaces every match there, as VS Code names it.',
	),
	viewReplaceAllDisabled: message(
		'fileSearch.view.replaceAllDisabled',
		'Name of the Replace All button while there are no results to replace, as VS Code words it.',
	),
	viewReplaceAllQuestion: message(
		'fileSearch.view.replaceAllQuestion',
		'Confirmation before Replace All with an empty replace box, which deletes each match, as VS Code words it. occurrences and files are counts.',
	),
	viewReplaceAllQuestionWith: message(
		'fileSearch.view.replaceAllQuestionWith',
		'Confirmation before Replace All, as VS Code words it. occurrences and files are counts; replacement is the replace box’s text.',
	),
	viewReplaceChanged: message(
		'fileSearch.view.replaceChanged',
		'Warning after a replace that left out files which changed after the search, so their matches no longer stood where it found them. names lists the files’ names, joined by commas.',
	),
	viewReplaceFailed: message(
		'fileSearch.view.replaceFailed',
		'Error after a replace that could not write some files. names lists the files’ names, joined by commas.',
	),
	viewReplacePreviewTitle: message(
		'fileSearch.view.replacePreviewTitle',
		'Title of the tab that compares a file with its text as the Search view’s replacements would leave it, as VS Code words it. name is the file’s name.',
	),
	viewReplaceRow: message(
		'fileSearch.view.replaceRow',
		'Accessible name of a match in the Search view’s results while the replace box is open: the line text, the column it starts at, the text it matched and what replaces it, as VS Code words it.',
	),
	viewReplaced: message(
		'fileSearch.view.replaced',
		'Message after Replace All with an empty replace box, as VS Code words it. occurrences and files are counts.',
	),
	viewReplacedWith: message(
		'fileSearch.view.replacedWith',
		'Message after Replace All, as VS Code words it. occurrences and files are counts; replacement is the replace box’s text.',
	),
	viewResultCount: message(
		'fileSearch.view.resultCount',
		"The Search view's count of what a search found: matches, then the files they are in.",
	),
	viewResultCountExcludesDisabled: message(
		'fileSearch.view.resultCountExcludesDisabled',
		"The Search view's count of what a search found, while it uses no exclude settings or ignore files such as .gitignore. The tagged word is a link that turns them back on; keep the tags around its translation.",
	),
	viewResultCountOnlyOpenEditors: message(
		'fileSearch.view.resultCountOnlyOpenEditors',
		'The count of what a search found, as the Search view shows it while the search is kept to the open editors. The tagged word is a link that searches every file again; keep the tags around its translation.',
	),
	viewSearchFailed: message(
		'fileSearch.view.searchFailed',
		'Shown in the Search view when a search failed, as when the machine holding the files cannot be reached.',
	),
	viewSearchInput: message(
		'fileSearch.view.searchInput',
		"Placeholder and accessible name of the Search view's box for the text to find, as VS Code words it.",
	),
	viewSearchInWorkspace: message(
		'fileSearch.view.searchInWorkspace',
		'Tooltip of the link in the Search view that stops keeping the search to the open editors, as VS Code words it.',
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
	viewToggleReplace: message(
		'fileSearch.view.toggleReplace',
		'Button before the Search view’s search box that opens or closes the replace box, as VS Code names it.',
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
