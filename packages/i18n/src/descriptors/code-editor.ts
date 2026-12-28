import { defineMessages } from 'react-intl';

import { enUSCodeEditorMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSCodeEditorMessages);

/** A VS Code editor command bound to a key, as Settings → Keyboard names it. */
const command = (id: Parameters<typeof message>[0]): ReturnType<typeof message> =>
	message(id, 'Name of VS Code’s editor command of the same name in Settings → Keyboard.');

/** The File Bar's editors: text files in Monaco and images in the image preview. */
export const codeEditorMessages = defineMessages({
	actionCategory: message(
		'codeEditor.actions.category',
		'Group in Action search that lists the text editor’s own commands and its font size.',
	),
	addLineComment: command('codeEditor.commands.addLineComment'),
	binary: message(
		'codeEditor.placeholder.binary',
		'Shown in place of a file the text editor does not show because it looks binary, above an Open Anyway button.',
	),
	binaryFileChanged: message(
		'codeEditor.multiDiff.binaryFileChanged',
		'Shown in a multi-diff tab in place of the diff of a file that is not text, above an Open Diff button where both sides exist.',
	),
	changeAll: message(
		'codeEditor.menu.changeAll',
		'Item of the text editor’s context menu that selects every occurrence of the word to change them together.',
	),
	command: message(
		'codeEditor.actions.command',
		'An editor command in Action search; {label} is the name the editor gives it, already in the editor’s language.',
	),
	copy: message(
		'codeEditor.menu.copy',
		'Item of the text editor’s context menu that copies the selection.',
	),
	createFile: message(
		'codeEditor.placeholder.createFile',
		'Button under the message that a file was not found; creates it, empty.',
	),
	createFoldingRangeFromSelection: command('codeEditor.commands.createFoldingRangeFromSelection'),
	cut: message(
		'codeEditor.menu.cut',
		'Item of the text editor’s context menu that cuts the selection.',
	),
	directory: message(
		'codeEditor.placeholder.directory',
		'Shown in place of the text editor when the path opened is a folder.',
	),
	failed: message(
		'codeEditor.placeholder.failed',
		'Shown in place of the editor when reading the file failed for any other reason, above a Try Again button.',
	),
	fileSize: message(
		'codeEditor.fileSize',
		'A file’s size, as VS Code writes it; {size} is the number in the unit {unit} names.',
	),
	fileSizeShort: message(
		'codeEditor.fileSizeShort',
		'A file’s size for a glance, as 187.9 KB; {size} is the number, with at most one decimal, in the unit {unit} names. The spaces do not break.',
	),
	find: message(
		'codeEditor.actions.find',
		'Action that opens the box that finds text in the file or diff the editor shows.',
	),
	foldAll: command('codeEditor.commands.foldAll'),
	foldAllBlockComments: command('codeEditor.commands.foldAllBlockComments'),
	foldAllExcept: command('codeEditor.commands.foldAllExcept'),
	foldAllRegions: command('codeEditor.commands.foldAllRegions'),
	foldLevel: message(
		'codeEditor.commands.foldLevel',
		'Name of VS Code’s Fold Level commands in Settings → Keyboard; {level} is the level, from 1 to 7.',
	),
	foldRecursively: command('codeEditor.commands.foldRecursively'),
	fontZoomIn: message(
		'codeEditor.actions.fontZoomIn',
		'Action that makes the text in every editor larger, without changing the window’s zoom.',
	),
	fontZoomOut: message(
		'codeEditor.actions.fontZoomOut',
		'Action that makes the text in every editor smaller, without changing the window’s zoom.',
	),
	fontZoomReset: message(
		'codeEditor.actions.fontZoomReset',
		'Action that returns the text in every editor to its normal size.',
	),
	formatDocument: message(
		'codeEditor.actions.formatDocument',
		'Action, title button and menu item that lay out the whole text of a JSON file.',
	),
	imageActualSize: message(
		'codeEditor.imagePreview.actualSize',
		'Action that shows an image at its own size, one pixel for each of its own.',
	),
	imageCategory: message(
		'codeEditor.imagePreview.category',
		'Group in Action search that lists the image preview’s commands.',
	),
	imageCopy: message(
		'codeEditor.imagePreview.copy',
		'Item of an image’s context menu that copies the image.',
	),
	imageFit: message(
		'codeEditor.imagePreview.fit',
		'Action that shows a whole image, scaled down to fit where it is larger than its place.',
	),
	imageFitChoice: message(
		'codeEditor.imagePreview.fitChoice',
		'One of two choices beside each other under an image, the other being 1:1: the whole image, scaled down to fit. As short as it can be.',
	),
	imageLoadFailed: message(
		'codeEditor.imagePreview.loadFailed',
		'Shown in place of an image whose content could not be decoded as an image, above an Open in Text Editor button.',
	),
	imageNext: message(
		'codeEditor.imagePreview.next',
		'Action and button that show the next image of the folder that the shown one is in.',
	),
	imagePosition: message(
		'codeEditor.imagePreview.position',
		'Which of a folder’s images shows, between the buttons that show the previous and the next: the third of twelve is “3 / 12”.',
	),
	imagePreview: message(
		'codeEditor.imagePreview.label',
		'Accessible name of an image preview; {name} is the file name.',
	),
	imagePrevious: message(
		'codeEditor.imagePreview.previous',
		'Action and button that show the previous image of the folder that the shown one is in.',
	),
	imageReopenAsPreview: message(
		'codeEditor.imagePreview.reopenAsPreview',
		'Action and button that show an SVG file as its image in place of its text.',
	),
	imageReopenAsText: message(
		'codeEditor.imagePreview.reopenAsText',
		'Action and button that show an SVG file as its text in place of its image.',
	),
	imageSelectZoomLevel: message(
		'codeEditor.imagePreview.selectZoomLevel',
		'Action that asks for the scale an image shows at, and the tooltip of the info row’s scale.',
	),
	imageSelectZoomLevelPlaceholder: message(
		'codeEditor.imagePreview.selectZoomLevelPlaceholder',
		'Placeholder of the pick that asks for the scale an image shows at.',
	),
	imageSize: message('codeEditor.imagePreview.size', 'An image’s own width and height in pixels.'),
	imageToolbar: message(
		'codeEditor.imagePreview.toolbar',
		'Accessible name of the row of buttons under an image, which step between images and zoom.',
	),
	imageZoom: message(
		'codeEditor.imagePreview.zoom',
		'The scale an image shows at: whole, scaled down to fit, or a percentage of its own size.',
	),
	imageZoomChoice: message(
		'codeEditor.imagePreview.zoomChoice',
		'Accessible name of the choice between a whole image, scaled down to fit, and its own size.',
	),
	imageZoomIn: message('codeEditor.imagePreview.zoomIn', 'Action that shows an image larger.'),
	imageZoomInShortcut: message(
		'codeEditor.imagePreview.zoomInShortcut',
		'Name in Settings → Keyboard of the key that shows an image larger.',
	),
	imageZoomOut: message('codeEditor.imagePreview.zoomOut', 'Action that shows an image smaller.'),
	imageZoomOutShortcut: message(
		'codeEditor.imagePreview.zoomOutShortcut',
		'Name in Settings → Keyboard of the key that shows an image smaller.',
	),
	mediaTooLarge: message(
		'codeEditor.placeholder.mediaTooLarge',
		'Shown in place of a video or a PDF file larger than the Client opens unasked, whose size it cannot tell, above an Open Anyway button.',
	),
	mediaTooLargeSize: message(
		'codeEditor.placeholder.mediaTooLargeSize',
		'Shown in place of a video or a PDF file larger than the Client opens unasked, above an Open Anyway button; size is the size of the file, such as 62.50MB.',
	),
	moveSelectionToNextFindMatch: command('codeEditor.commands.moveSelectionToNextFindMatch'),
	mergeConflictAcceptAllBoth: message(
		'codeEditor.mergeConflicts.acceptAllBoth',
		'Action that keeps both sides of every merge conflict in the text editor’s file.',
	),
	mergeConflictAcceptAllCurrent: message(
		'codeEditor.mergeConflicts.acceptAllCurrent',
		'Action that keeps the current side of every merge conflict in a file.',
	),
	mergeConflictAcceptAllIncoming: message(
		'codeEditor.mergeConflicts.acceptAllIncoming',
		'Action that keeps the incoming side of every merge conflict in a file.',
	),
	mergeConflictAcceptBoth: message(
		'codeEditor.mergeConflicts.acceptBoth',
		'Action that keeps both sides of the merge conflict at the cursor.',
	),
	mergeConflictAcceptCurrent: message(
		'codeEditor.mergeConflicts.acceptCurrent',
		'Action that keeps the current side of the merge conflict at the cursor.',
	),
	mergeConflictAcceptIncoming: message(
		'codeEditor.mergeConflicts.acceptIncoming',
		'Action that keeps the incoming side of the merge conflict at the cursor.',
	),
	mergeConflictAcceptSelection: message(
		'codeEditor.mergeConflicts.acceptSelection',
		'Action that keeps the side of the merge conflict that the cursor is in.',
	),
	mergeConflictCategory: message(
		'codeEditor.mergeConflicts.category',
		'Category of the text editor’s merge conflict Actions in Action search.',
	),
	mergeConflictCompare: message(
		'codeEditor.mergeConflicts.compare',
		'Action that shows both sides of the merge conflict at the cursor in a diff.',
	),
	mergeConflictCompareTitle: message(
		'codeEditor.mergeConflicts.compareTitle',
		'Title of the tab that compares both sides of a file’s merge conflicts; name is the file’s name.',
	),
	mergeConflictCurrentNote: message(
		'codeEditor.mergeConflicts.currentNote',
		'Note after the first marker of a merge conflict in the text editor: the lines below are the current side.',
	),
	mergeConflictInAncestors: message(
		'codeEditor.mergeConflicts.inAncestors',
		'Says why Accept Selection did nothing: the cursor is in the part that shows the text both sides started from.',
	),
	mergeConflictIncomingNote: message(
		'codeEditor.mergeConflicts.incomingNote',
		'Note after the last marker of a merge conflict in the text editor: the lines above are the incoming side.',
	),
	mergeConflictInSplitter: message(
		'codeEditor.mergeConflicts.inSplitter',
		'Says why Accept Selection did nothing: the cursor is on the line between the two sides.',
	),
	mergeConflictLensAcceptBoth: message(
		'codeEditor.mergeConflicts.lensAcceptBoth',
		'Link above a merge conflict in the text editor that keeps both sides.',
	),
	mergeConflictLensAcceptCurrent: message(
		'codeEditor.mergeConflicts.lensAcceptCurrent',
		'Link above a merge conflict in the text editor that keeps the current side.',
	),
	mergeConflictLensAcceptIncoming: message(
		'codeEditor.mergeConflicts.lensAcceptIncoming',
		'Link above a merge conflict in the text editor that keeps the incoming side.',
	),
	mergeConflictLensCompare: message(
		'codeEditor.mergeConflicts.lensCompare',
		'Link above a merge conflict in the text editor that shows both sides in a diff.',
	),
	mergeConflictNext: message(
		'codeEditor.mergeConflicts.next',
		'Action and title button that move the cursor to the next merge conflict in the file.',
	),
	mergeConflictNoOther: message(
		'codeEditor.mergeConflicts.noOther',
		'Says why Next Conflict and Previous Conflict did nothing: the cursor is in the only one.',
	),
	mergeConflictOutside: message(
		'codeEditor.mergeConflicts.outside',
		'Says why a merge conflict Action did nothing: the cursor is in no conflict.',
	),
	mergeConflictPrevious: message(
		'codeEditor.mergeConflicts.previous',
		'Action and title button that move the cursor to the previous merge conflict in the file.',
	),
	multiDiffUnsaved: message(
		'codeEditor.multiDiff.unsaved',
		'Accessible name of the dot in a file’s header in a multi-diff tab while the file has unsaved edits.',
	),
	notFound: message(
		'codeEditor.placeholder.notFound',
		'Shown in place of the editor when the file no longer exists.',
	),
	openAnyway: message(
		'codeEditor.placeholder.openAnyway',
		'Button that opens a binary or very large file in the text editor despite the message above it.',
	),
	openAsText: message(
		'codeEditor.imagePreview.openAsText',
		'Button under an image that failed to load; reopens the file in the text editor.',
	),
	openDiff: message(
		'codeEditor.multiDiff.openDiff',
		'Button in a multi-diff tab, under a file that is not text, that opens the file’s diff in a tab of its own.',
	),
	paste: message(
		'codeEditor.menu.paste',
		'Item of the text editor’s context menu that pastes at the cursor.',
	),
	quickDiffAdded: message(
		'codeEditor.quickDiff.added',
		'Hover text of the mark in the text editor’s gutter beside lines that were added.',
	),
	quickDiffDeleted: message(
		'codeEditor.quickDiff.deleted',
		'Hover text of the mark in the text editor’s gutter where lines were removed.',
	),
	quickDiffModified: message(
		'codeEditor.quickDiff.modified',
		'Hover text of the mark in the text editor’s gutter beside lines that were changed.',
	),
	redo: message(
		'codeEditor.actions.redo',
		'Action that makes the change last undone in the file or diff the editor shows again.',
	),
	removeLineComment: command('codeEditor.commands.removeLineComment'),
	removeManualFoldingRanges: command('codeEditor.commands.removeManualFoldingRanges'),
	replace: message(
		'codeEditor.actions.replace',
		'Action that opens the box that finds and replaces text in the file or diff the editor shows.',
	),
	repositoryClosed: message(
		'codeEditor.placeholder.repositoryClosed',
		'Shown in place of a comparison, or of one version of a file, that a Git repository holds which no terminal of the Workspace is in any more; {path} is the repository’s folder. The version shows by itself as soon as a terminal there is in front. No button follows.',
	),
	retry: message(
		'codeEditor.placeholder.retry',
		'Button that reads the file again after a failure.',
	),
	revealFolder: message(
		'codeEditor.placeholder.revealFolder',
		'Button under the message that the path is a directory; selects it in the Explorer.',
	),
	searchActions: message(
		'codeEditor.menu.searchActions',
		'Last item of the text editor’s context menu, where VS Code shows Command Palette; opens Action search on Actions.',
	),
	selectFromAnchorToCursor: command('codeEditor.commands.selectFromAnchorToCursor'),
	setRenderWhitespace: message(
		'codeEditor.actions.setRenderWhitespace',
		'Action that chooses which whitespace every editor marks; {value} names which.',
	),
	setSelectionAnchor: command('codeEditor.commands.setSelectionAnchor'),
	showHover: command('codeEditor.commands.showHover'),
	showWhitespaceDifferences: message(
		'codeEditor.diff.showWhitespaceDifferences',
		'Button over a diff that shows no change because only the spaces and tabs that lines start and end with changed. It makes every diff show such changes.',
	),
	sideNotFound: message(
		'codeEditor.placeholder.sideNotFound',
		'Shown in place of a comparison, or of one version of a file, when a file is missing on a side of it; {name} is the file’s name on that side. {place} is where it is missing: in the commit whose short hash is {commit}, on the disk, in the HEAD commit, in the index, or elsewhere in Git, such as on a side of a merge conflict.',
	),
	stickyScroll: message(
		'codeEditor.menu.stickyScroll',
		'Checked item of the menu of the lines a text editor keeps at its top, which shows or hides them in every editor.',
	),
	terminalClosed: message(
		'codeEditor.placeholder.terminalClosed',
		'Shown in place of the editor when the file was opened through a terminal on another machine that has since closed, so this window can no longer read it. No button follows.',
	),
	toggleColumnSelection: message(
		'codeEditor.actions.columnSelection',
		'Action that makes the mouse and Shift with an arrow select columns in every editor, or text again.',
	),
	toggleControlCharacters: message(
		'codeEditor.actions.controlCharacters',
		'Action that shows or hides control characters in every editor.',
	),
	toggleFold: command('codeEditor.commands.toggleFold'),
	toggleFoldRecursively: command('codeEditor.commands.toggleFoldRecursively'),
	toggleMinimap: message(
		'codeEditor.actions.minimap',
		'Action that shows or hides the outline of the whole file at the side of every editor.',
	),
	toggleMultiCursorModifier: message(
		'codeEditor.actions.multiCursorModifier',
		'Action that swaps which key adds a cursor with a click in every editor, Alt or Ctrl (Cmd on a Mac).',
	),
	toggleRenderWhitespace: message(
		'codeEditor.actions.renderWhitespace',
		'Action that marks all whitespace in every editor, or none.',
	),
	toggleStickyScroll: message(
		'codeEditor.actions.stickyScroll',
		'Action that shows or hides the lines every editor keeps at its top, which name what the lines below are in.',
	),
	toggleWordWrap: message(
		'codeEditor.actions.wordWrap',
		'Action that wraps the long lines of the file in the editor, or stops wrapping them.',
	),
	tooLarge: message(
		'codeEditor.placeholder.tooLarge',
		'Shown in place of a file the text editor does not show because it is very large, above an Open Anyway button.',
	),
	tooLargeSize: message(
		'codeEditor.placeholder.tooLargeSize',
		'Shown in place of the editor for a file larger than the Client opens unasked, above an Open Anyway button; size is the size of the file, such as 62.50MB.',
	),
	trimTrailingWhitespace: command('codeEditor.commands.trimTrailingWhitespace'),
	undo: message(
		'codeEditor.actions.undo',
		'Action that takes back the last change of the file or diff the editor shows.',
	),
	unfoldAll: command('codeEditor.commands.unfoldAll'),
	unfoldAllExcept: command('codeEditor.commands.unfoldAllExcept'),
	unfoldAllRegions: command('codeEditor.commands.unfoldAllRegions'),
	unfoldRecursively: command('codeEditor.commands.unfoldRecursively'),
	unreadable: message(
		'codeEditor.placeholder.unreadable',
		'Shown when a very large file still could not be read after Open Anyway; {name} is the file name.',
	),
	unplayable: message(
		'codeEditor.placeholder.unplayable',
		'Shown in place of a video that this computer cannot play, because the file is damaged or of a kind it has no player for.',
	),
	unwrapLongLines: message(
		'codeEditor.wordWrap.disable',
		'Title button of a file whose lines are mostly very long, while they wrap.',
	),
	wrapLongLines: message(
		'codeEditor.wordWrap.enable',
		'Title button of a file whose lines are mostly very long, while they do not wrap.',
	),
});
