import { defineMessages } from 'react-intl';

import { enUSFileOverlayMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSFileOverlayMessages);

/** The file overlay: the frame over the terminal area where files open in tabs. */
export const fileOverlayMessages = defineMessages({
	acceptLocalChanges: message(
		'fileOverlay.actions.acceptLocalChanges',
		'Action, and the title button of the diff that resolves a save conflict, that saves the file’s text in Orchbee over the newer content on disk and closes the diff.',
	),
	breadcrumbs: message(
		'fileOverlay.breadcrumbs.label',
		'Accessible name of the row of folders and a file under the file overlay’s tabs, and of the list of a folder’s files that a press there opens; also the checked item of a menu that shows or hides that row.',
	),
	breadcrumbsListFailed: message(
		'fileOverlay.breadcrumbs.listFailed',
		'Shown in place of a folder’s files, opened from the row of folders under the file overlay’s tabs, when the folder cannot be read; name is the folder’s name.',
	),
	categoryFile: message(
		'fileOverlay.actions.categoryFile',
		'Action category of the file overlay’s file commands, such as Save and Revert File, as VS Code’s File category.',
	),
	changeEncoding: message(
		'fileOverlay.actions.changeEncoding',
		'Action, and the tooltip of the info row’s encoding, that reopens the file in another encoding.',
	),
	changeEndOfLine: message(
		'fileOverlay.actions.changeEndOfLine',
		'Action, and the tooltip of the info row’s line ending (LF or CRLF).',
	),
	changeLanguageMode: message(
		'fileOverlay.actions.changeLanguageMode',
		'Action, and the tooltip of the info row’s language, that picks the file’s language.',
	),
	close: message(
		'fileOverlay.actions.close',
		'Accessible name of the button at the end of a file tab in the file overlay that closes that tab.',
	),
	closeAllEditors: message(
		'fileOverlay.actions.closeAllEditors',
		'Action that closes every file tab in the file overlay except the pinned ones. VS Code calls a file open in a tab an editor.',
	),
	closeEditor: message(
		'fileOverlay.actions.closeEditor',
		'Action that closes a file tab in the file overlay, the active one unless a tab is named. VS Code calls a file open in a tab an editor.',
	),
	closeEditorsToTheRight: message(
		'fileOverlay.actions.closeEditorsToTheRight',
		'Action that closes the file tabs after a file tab in the file overlay’s tab row, except the pinned ones; the tab is the active one unless a tab is named. VS Code calls a file open in a tab an editor.',
	),
	closeOverlay: message(
		'fileOverlay.actions.closeOverlay',
		'Action that closes the file overlay with every file tab in it, pinned ones too; also the accessible name of the close button at the top-end corner of the file overlay, and of the one on it shrunk to picture-in-picture.',
	),
	closeOtherEditors: message(
		'fileOverlay.actions.closeOtherEditors',
		'Action that closes every file tab in the file overlay but one, except the pinned ones; the one kept is the active tab unless a tab is named. VS Code calls a file open in a tab an editor.',
	),
	closeSavedEditors: message(
		'fileOverlay.actions.closeSavedEditors',
		'Action that closes every file tab in the file overlay without unsaved edits, except the pinned ones. VS Code calls a file open in a tab an editor.',
	),
	collapseAllDiffs: message(
		'fileOverlay.actions.collapseAllDiffs',
		'Action and title button that collapses every file of a multi-diff tab.',
	),
	collapseAllUnchangedRegions: message(
		'fileOverlay.actions.collapseAllUnchangedRegions',
		'Action that folds the unchanged lines between the changes of the active file tab’s diff again.',
	),
	compareTitle: message(
		'fileOverlay.tabs.compareTitle',
		'Title of the diff tab that compares two files, with their names, and its tooltip, with their full paths, as VS Code writes both.',
	),
	compareWithSaved: message(
		'fileOverlay.actions.compareWithSaved',
		'Action that opens a diff of the active file’s content on disk, on the left, with its text in Orchbee, on the right, as VS Code’s Compare Active File with Saved.',
	),
	compareWithSavedTitle: message(
		'fileOverlay.tabs.compareWithSavedTitle',
		'Title of the diff tab that Compare Active File with Saved opens, comparing a file’s content on disk, on the left, with its text in Orchbee, on the right. {name} is the file name.',
	),
	comparisonTitle: message(
		'fileOverlay.tabs.comparisonTitle',
		'Title of a diff tab that compares two files or versions by their names, the left side’s first.',
	),
	copyActivePath: message(
		'fileOverlay.actions.copyActivePath',
		'Action that copies the absolute path of the active file tab’s file to the clipboard, as VS Code’s Copy Path of Active File.',
	),
	copyActiveRelativePath: message(
		'fileOverlay.actions.copyActiveRelativePath',
		'Action that copies the path of the active file tab’s file below the Workspace’s root to the clipboard, as VS Code’s Copy Relative Path of Active File.',
	),
	deletedTab: message(
		'fileOverlay.tabs.deleted',
		'Follows a bullet in the tooltip of a file tab whose file is gone from disk while the tab keeps its text.',
	),
	diffCategoryAccessible: message(
		'fileOverlay.diff.accessibleCategory',
		'Action category of the commands of a diff’s accessible viewer, which lists its changes line by line for a screen reader.',
	),
	diffCategoryCompare: message(
		'fileOverlay.diff.compareCategory',
		'Action category of the commands that choose how a diff compares its sides.',
	),
	diffCategoryEditor: message(
		'fileOverlay.diff.editorCategory',
		'Action category of the commands that act on the shown diff.',
	),
	diffView: message(
		'fileOverlay.diffView.label',
		'Submenu of a diff’s More Actions that chooses how the diff shows its two sides.',
	),
	diffViewAutomatic: message(
		'fileOverlay.diffView.automatic',
		'Item of the Diff View submenu: a wide diff shows its sides beside each other and a narrow one shows them inline; {layout} is how the diff shows them now.',
	),
	diffViewInline: message(
		'fileOverlay.diffView.inline',
		'Item of the Diff View submenu: the diff shows removed and added lines one below the other.',
	),
	diffViewInlineTemporary: message(
		'fileOverlay.diffView.inlineTemporary',
		'Item of the Diff View submenu, checked and greyed, while a diff that was resized keeps showing its sides inline although it is wide enough to show them beside each other.',
	),
	diffViewSideBySide: message(
		'fileOverlay.diffView.sideBySide',
		'Item of the Diff View submenu: the diff shows its two sides beside each other.',
	),
	emptyHint: message(
		'fileOverlay.emptyHint',
		'Hint in a new file that is empty plain text. Keep the tags: language starts Change Language Mode, whose keys follow it, and dismiss never shows the hint again',
	),
	enablePreviewEditors: message(
		'fileOverlay.actions.enablePreviewEditors',
		'Action, and its checked item in the file overlay’s More Actions, that lets a file open in preview, in a tab that the next file opened in preview replaces; while it is off every file keeps its tab. VS Code calls a file open in a tab an editor.',
	),
	expandAllDiffs: message(
		'fileOverlay.actions.expandAllDiffs',
		'Action and title button that expands every file of a multi-diff tab.',
	),
	fileList: message(
		'fileOverlay.fileList.label',
		'Accessible name of the list of a multi-diff tab’s files.',
	),
	fileListLeft: message(
		'fileOverlay.fileList.left',
		'Menu item that shows the list of a multi-diff tab’s files to the left of the diffs.',
	),
	fileListMenu: message(
		'fileOverlay.fileList.menu',
		'Dropdown beside the Toggle Files button that chooses how and where a multi-diff tab’s list of files shows.',
	),
	fileListRenamed: message(
		'fileOverlay.fileList.renamed',
		'Tooltip of a renamed file in the list of a multi-diff tab’s files: where it is, and where it was.',
	),
	fileListRight: message(
		'fileOverlay.fileList.right',
		'Menu item that shows the list of a multi-diff tab’s files to the right of the diffs.',
	),
	fileListStatus: message(
		'fileOverlay.fileList.status',
		'Accessible name of the letter that says what happened to a file in the list of a multi-diff tab’s files.',
	),
	focusAndSelectBreadcrumbs: message(
		'fileOverlay.actions.focusAndSelectBreadcrumbs',
		'Action that gives the keys to the file in the row of folders and a file under the file overlay’s tabs and lists the files of its folder.',
	),
	focusBreadcrumbs: message(
		'fileOverlay.actions.focusBreadcrumbs',
		'Action that gives the keys to the file in the row of folders and a file under the file overlay’s tabs.',
	),
	focusFileList: message(
		'fileOverlay.actions.focusFileList',
		'Action that gives the keys to the list of a multi-diff tab’s files, showing it first.',
	),
	gitOutput: message(
		'fileOverlay.tabs.gitOutput',
		'Name of the file overlay’s tab that shows the Git commands that ran in the Workspace and what they wrote, as VS Code’s Output panel shows them under Git.',
	),
	goBack: message(
		'fileOverlay.actions.goBack',
		'Action that shows the place the person was at before the current one, VS Code Go Back',
	),
	goForward: message(
		'fileOverlay.actions.goForward',
		'Action that shows the place the person went back from, VS Code Go Forward',
	),
	goToLastEdit: message(
		'fileOverlay.actions.goToLastEdit',
		'Action that shows the place of the last edit, VS Code Go to Last Edit Location',
	),
	goToLine: message(
		'fileOverlay.actions.goToLine',
		'Action, and the tooltip of the info row’s cursor position, that moves the cursor to a typed line.',
	),
	goToNextDifference: message(
		'fileOverlay.actions.goToNextDifference',
		'Action that opens the accessible diff viewer, or moves to its next change.',
	),
	goToPreviousDifference: message(
		'fileOverlay.actions.goToPreviousDifference',
		'Action that opens the accessible diff viewer, or moves to its previous change.',
	),
	htmlCategory: message(
		'fileOverlay.actions.htmlCategory',
		'Group in Action search that lists the commands of an HTML file and its preview.',
	),
	infoRowAutoDetect: message(
		'fileOverlay.infoRow.autoDetect',
		'Language pick item that takes the language from the file name.',
	),
	infoRowColumnSelection: message(
		'fileOverlay.infoRow.columnSelection',
		'Info row item shown while the mouse selects columns; a press turns that off.',
	),
	infoRowDisableColumnSelection: message(
		'fileOverlay.infoRow.disableColumnSelection',
		'Tooltip of the info row item shown while the mouse selects columns.',
	),
	infoRowDisableTabFocus: message(
		'fileOverlay.infoRow.disableTabFocus',
		'Tooltip of the info row item shown while the Tab key moves focus instead of indenting.',
	),
	infoRowDiscardAndReopen: message(
		'fileOverlay.infoRow.discardAndReopen',
		'Item of the quick input asked before reopening a file with unsaved edits in another encoding, which drops the edits and reopens the file.',
	),
	infoRowDiscardAndReopenDetail: message(
		'fileOverlay.infoRow.discardAndReopenDetail',
		'Description of the item that drops a file’s unsaved edits and reopens it in another encoding.',
	),
	infoRowDiscardAndReopenQuestion: message(
		'fileOverlay.infoRow.discardAndReopenQuestion',
		'Placeholder of the quick input asked before reopening a file with unsaved edits in another encoding.',
	),
	infoRowEncodingPlaceholder: message(
		'fileOverlay.infoRow.encodingPlaceholder',
		'Placeholder of the pick of the encoding to reopen a file in, or to save one in.',
	),
	infoRowEndOfLinePlaceholder: message(
		'fileOverlay.infoRow.endOfLinePlaceholder',
		'Placeholder of the pick of a file’s line ending, LF or CRLF.',
	),
	infoRowGoToLinePrompt: message(
		'fileOverlay.infoRow.goToLinePrompt',
		'Go to Line prompt for the value typed: a colon after the line starts a column, a leading colon a character position.',
	),
	infoRowGuessedEncoding: message(
		'fileOverlay.infoRow.guessedEncoding',
		'Description of the encoding the pick lists first because the file’s content suggests it.',
	),
	infoRowIndentation: message(
		'fileOverlay.infoRow.indentation',
		'Info row indentation: spaces per indent, and the tab width.',
	),
	infoRowIndentationGroup: message(
		'fileOverlay.infoRow.indentationGroup',
		'Separator label in the indentation pick, lowercase as in VS Code: above the items that change how the file indents, and above those that change its text.',
	),
	infoRowLanguageDescription: message(
		'fileOverlay.infoRow.languageDescription',
		'Language identifier in the language pick, marked for the file’s language.',
	),
	infoRowLanguagePlaceholder: message(
		'fileOverlay.infoRow.languagePlaceholder',
		'Placeholder of the language pick.',
	),
	infoRowLanguages: message(
		'fileOverlay.infoRow.languages',
		'Separator label in the language pick, lowercase as in VS Code.',
	),
	infoRowPlainText: message(
		'fileOverlay.infoRow.plainText',
		"Name of the plain text language in the status bar and the language pick, VS Code's Plain Text.",
	),
	infoRowPosition: message(
		'fileOverlay.infoRow.position',
		'Info row cursor position, or the number of selections.',
	),
	infoRowReadOnly: message(
		'fileOverlay.infoRow.readOnly',
		'Pick item shown while the file is read-only.',
	),
	infoRowReopenWithEncoding: message(
		'fileOverlay.infoRow.reopenWithEncoding',
		'Item of the pick that asks what to do with another encoding: reads the file again in it.',
	),
	infoRowSaveWithEncoding: message(
		'fileOverlay.infoRow.saveWithEncoding',
		'Item of the pick that asks what to do with another encoding: saves the file in it.',
	),
	infoRowSelectAction: message(
		'fileOverlay.infoRow.selectAction',
		'Placeholder of the picks that ask what to do with a file’s encoding or indentation.',
	),
	infoRowTabFocus: message(
		'fileOverlay.infoRow.tabFocus',
		'Info row item shown while the Tab key moves focus instead of indenting; a press turns that off.',
	),
	infoRowTabSizeDescription: message(
		'fileOverlay.infoRow.tabSizeDescription',
		'Description of a tab size in the tab size pick: the default, the file’s current one, or both, which VS Code calls configured.',
	),
	infoRowTabSizePlaceholder: message(
		'fileOverlay.infoRow.tabSizePlaceholder',
		'Placeholder of the pick of the tab size for the file.',
	),
	infoRowUtf8Bom: message(
		'fileOverlay.infoRow.utf8Bom',
		'Info row encoding: UTF-8 with a byte order mark.',
	),
	keepEditor: message(
		'fileOverlay.actions.keepEditor',
		'Action that keeps the file overlay’s tab in preview open, so the next file opened in preview does not replace it. VS Code calls a file open in a tab an editor.',
	),
	label: message(
		'fileOverlay.label',
		'Accessible name of the file overlay, the frame over the terminal area where files open in tabs.',
	),
	lastEditor: message(
		'fileOverlay.actions.lastEditor',
		'Action that shows the file of the last tab in the file overlay’s tab row. VS Code calls a file open in a tab an editor.',
	),
	loadFailed: message(
		'fileOverlay.loadFailed',
		'Error card shown when the file overlay could not be loaded, so the file opened does not show.',
	),
	lookArchive: message(
		'fileOverlay.look.archive',
		'What a file is, on the small card that looks into a file while the pointer rests on a link to it, above its size: a zip, tar or other archive.',
	),
	lookAudio: message(
		'fileOverlay.look.audio',
		'What a file is, on the small card that looks into a file while the pointer rests on a link to it, above its size: a sound or music file.',
	),
	lookBinary: message(
		'fileOverlay.look.binary',
		'What a file is, on the small card that looks into a file while the pointer rests on a link to it, above its size: one that holds no text and is no kind of file the card names.',
	),
	lookEmpty: message(
		'fileOverlay.look.empty',
		'Shown on the small card that looks into a file while the pointer rests on a link to it, for a file with nothing in it.',
	),
	lookPdf: message(
		'fileOverlay.look.pdf',
		'What a file is, on the small card that looks into a file while the pointer rests on a link to it, above its size.',
	),
	lookPicture: message(
		'fileOverlay.look.picture',
		'Below the picture on the small card that looks into a file while the pointer rests on a link to it: how many pixels it is wide and high, and the size of its file, as 1400 × 610 · 187.9 KB.',
	),
	lookProgram: message(
		'fileOverlay.look.program',
		'What a file is, on the small card that looks into a file while the pointer rests on a link to it, above its size: one that installs or runs as a program.',
	),
	lookTooLarge: message(
		'fileOverlay.look.tooLarge',
		'Shown on the small card that looks into a file while the pointer rests on a link to it, above its size, for a picture that is too large to show there.',
	),
	lookUnreadableImage: message(
		'fileOverlay.look.unreadableImage',
		'Shown on the small card that looks into a file while the pointer rests on a link to it, above its size, for a picture that is damaged or in a form the window does not know.',
	),
	lookVideo: message(
		'fileOverlay.look.video',
		'What a file is, on the small card that looks into a file while the pointer rests on a link to it, above its size.',
	),
	moreActions: message(
		'fileOverlay.actions.moreActions',
		'Label of the button near the end of the file overlay’s tab row that opens a menu of more actions for its file tabs.',
	),
	moveEditor: message(
		'fileOverlay.actions.moveEditor',
		'Action that moves a file tab to another place in the file overlay’s tab row, as dragging the tab along the row does. VS Code calls a file open in a tab an editor.',
	),
	moveEditorLeft: message(
		'fileOverlay.actions.moveEditorLeft',
		'Action that moves the active file tab one place to the left in the file overlay’s tab row. VS Code calls a file open in a tab an editor.',
	),
	moveEditorRight: message(
		'fileOverlay.actions.moveEditorRight',
		'Action that moves the active file tab one place to the right in the file overlay’s tab row. VS Code calls a file open in a tab an editor.',
	),
	moveEditorToEnd: message(
		'fileOverlay.actions.moveEditorToEnd',
		'Action that moves the active file tab to the end of the file overlay’s tab row. VS Code calls a file open in a tab an editor.',
	),
	moveEditorToStart: message(
		'fileOverlay.actions.moveEditorToStart',
		'Action that moves the active file tab to the start of the file overlay’s tab row. VS Code calls a file open in a tab an editor.',
	),
	multiDiffLoading: message(
		'fileOverlay.multiDiff.loading',
		'Shown in a multi-diff tab until the group’s changes are read.',
	),
	navigateNextInQuickOpen: message(
		'fileOverlay.actions.navigateNextInQuickOpen',
		'Action that, while the list of the file overlay’s tabs shows, highlights the next tab in the list, the first after the last; letting go of the keys that ran it shows that tab. VS Code calls such a list Quick Open.',
	),
	navigatePreviousInQuickOpen: message(
		'fileOverlay.actions.navigatePreviousInQuickOpen',
		'Action that, while the list of the file overlay’s tabs shows, highlights the tab before in the list, the last before the first; letting go of the keys that ran it shows that tab. VS Code calls such a list Quick Open.',
	),
	newUntitledFile: message(
		'fileOverlay.actions.newUntitledFile',
		'Action that opens a new, empty file in a tab of the file overlay, which has no file on disk until Save As writes one. VS Code calls such a file untitled.',
	),
	nextChange: message(
		'fileOverlay.diff.nextChange',
		'Title button of a file tab that shows a diff. It moves to the next change.',
	),
	nextEditor: message(
		'fileOverlay.actions.nextEditor',
		'Action that shows the file of the tab after the active one in the file overlay’s tab row, the first after the last. VS Code calls a file open in a tab an editor.',
	),
	multiDiffRepositoryGone: message(
		'fileOverlay.multiDiff.repositoryGone',
		'Shown in a multi-diff tab in place of its changes once no Source Control in the Workspace shows the tab’s repository, as after the terminal in it closed; {path} is the repository’s folder. The changes come back by themselves as soon as a terminal there is in front.',
	),
	noChangedFiles: message(
		'fileOverlay.multiDiff.noChangedFiles',
		'Shown in a multi-diff tab whose group has no changes.',
	),
	openAccessibleDiffViewer: message(
		'fileOverlay.diff.openAccessibleViewer',
		'Title menu item of a file tab that shows a diff. It opens the viewer that lists the diff’s changes line by line for a screen reader.',
	),
	openActiveDiffSide: message(
		'fileOverlay.actions.openActiveDiffSide',
		'Action that opens the side of the shown diff that has the keys in a file tab of its own.',
	),
	openFile: message(
		'fileOverlay.actions.openFile',
		'Action that opens a file in a tab of the file overlay, as a click on it in the File Bar does.',
	),
	openWithActive: message(
		'fileOverlay.openWith.active',
		'Description of the editor in the Open With pick that the file is open in now, as VS Code words it.',
	),
	openWithActiveDefault: message(
		'fileOverlay.openWith.activeDefault',
		'Description of the editor in the Open With pick that the file is open in now and opens in by default, as VS Code words it.',
	),
	openWithDefault: message(
		'fileOverlay.openWith.default',
		'Description of the editor in the Open With pick that the file opens in by default, as VS Code words it.',
	),
	openWithHtmlPreview: message(
		'fileOverlay.openWith.htmlPreview',
		'Item of the Open With pick that shows an HTML file as the page it makes.',
	),
	openWithImagePreview: message(
		'fileOverlay.openWith.imagePreview',
		'Item of the Open With pick that shows an image file as its picture, as VS Code names that editor.',
	),
	openWithMarkdownPreview: message(
		'fileOverlay.openWith.markdownPreview',
		'Item of the Open With pick that shows a Markdown file as its preview, as VS Code names that editor.',
	),
	openWithPdfPreview: message(
		'fileOverlay.openWith.pdfPreview',
		'Item of the Open With pick that shows a PDF file as its pages.',
	),
	openWithPlaceholder: message(
		'fileOverlay.openWith.placeholder',
		'Placeholder of the Open With pick, which lists the editors a file can open in, as VS Code words it. {name} is the file name.',
	),
	openWithSearchEditor: message(
		'fileOverlay.openWith.searchEditor',
		'Item of the Open With pick that shows a saved search in a search editor, as VS Code names that editor.',
	),
	openWithTextEditor: message(
		'fileOverlay.openWith.textEditor',
		'Item of the Open With pick that shows a file as its text, as VS Code names that editor.',
	),
	openWithVideoPreview: message(
		'fileOverlay.openWith.videoPreview',
		'Item of the Open With pick that plays a video file, as VS Code names that editor.',
	),
	panelOpenFailed: message(
		'fileOverlay.panel.openFailed',
		'Notification when a file the person opened from the File Bar could not be opened in a panel; name is the file’s or view’s title.',
	),
	panelOpenRefused: message(
		'fileOverlay.panel.openRefused',
		'Notification when the person opens a view that cannot be shown in a panel, such as a new unsaved file, Git’s output or a commit message; name is its title.',
	),
	panelUpdateFailed: message(
		'fileOverlay.panel.updateFailed',
		'Notification when a file shown in a panel was renamed, moved or saved under another name, but the panel could not be switched to the file under its new name; name is the new title.',
	),
	panelViewHeldElsewhere: message(
		'fileOverlay.panel.heldElsewhere',
		'Line above a file shown in a panel while another window holds unsaved changes to it; the editor here is read-only until they are saved or discarded there.',
	),
	panelViewUnreadable: message(
		'fileOverlay.panel.unreadable',
		'Shown in a panel in place of a file or another view a newer version of Orchbee opened there, which this version cannot show; name is the title it was opened with.',
	),
	pinEditor: message(
		'fileOverlay.actions.pinEditor',
		'Action that pins a file tab to the start of the file overlay’s tab row, the active one unless a tab is named. VS Code calls a file open in a tab an editor.',
	),
	pinnedTabName: message(
		'fileOverlay.tabs.pinnedName',
		'Accessible name of a file tab pinned to the start of the file overlay’s tab row. {name} is the file name the tab shows, with its folder when another tab shows the same name.',
	),
	positionEditor: message(
		'fileOverlay.actions.positionEditor',
		'Action that shows the file of the tab at a given place in the file overlay’s tab row, counted from the start. VS Code calls a file open in a tab an editor.',
	),
	positionEditorNumbered: message(
		'fileOverlay.actions.positionEditorNumbered',
		'Name of the keyboard shortcut that shows the file of one tab in the file overlay’s tab row. {position} is that tab’s place in the row, 1 to 9, counted from the start. VS Code calls a file open in a tab an editor.',
	),
	previewTabName: message(
		'fileOverlay.tabs.previewName',
		'Accessible name of the file tab in preview, which the next file opened in preview replaces. {name} is the file name the tab shows, with its folder when another tab shows the same name.',
	),
	previewTabPath: message(
		'fileOverlay.tabs.previewPath',
		'Tooltip of the file tab in preview, which the next file opened in preview replaces. {path} is the file’s full path.',
	),
	previousChange: message(
		'fileOverlay.diff.previousChange',
		'Title button of a file tab that shows a diff. It moves to the previous change.',
	),
	previousEditor: message(
		'fileOverlay.actions.previousEditor',
		'Action that shows the file of the tab before the active one in the file overlay’s tab row, the last before the first. VS Code calls a file open in a tab an editor.',
	),
	quickOpenLeastRecentlyUsedEditor: message(
		'fileOverlay.actions.quickOpenLeastRecentlyUsedEditor',
		'Action that lists the file overlay’s file tabs, the most recently shown first, with the least recently shown one highlighted; letting go of the keys that ran it shows the highlighted tab. VS Code calls a file open in a tab an editor.',
	),
	quickOpenPreviousRecentlyUsedEditor: message(
		'fileOverlay.actions.quickOpenPreviousRecentlyUsedEditor',
		'Action that lists the file overlay’s file tabs, the most recently shown first, with the one shown before the active tab highlighted; letting go of the keys that ran it shows the highlighted tab. VS Code calls a file open in a tab an editor.',
	),
	readonlyTab: message(
		'fileOverlay.tabs.readonly',
		'Follows a bullet in the tooltip of a tab that shows a version of a file that cannot be edited, such as a Git commit’s, beside a lock on the tab.',
	),
	reopenClosedEditor: message(
		'fileOverlay.actions.reopenClosedEditor',
		'Action that opens again the file overlay tabs closed last, together if they closed together. VS Code calls a file open in a tab an editor.',
	),
	reopenWith: message(
		'fileOverlay.actions.reopenWith',
		'Action and tab menu item that asks which editor shows the tab’s file from then on, as VS Code names it.',
	),
	resizeAllDiffs: message(
		'fileOverlay.actions.resizeAllDiffs',
		'Checked item of a multi-diff tab’s More Actions: dragging the divider between one file’s sides moves every file’s.',
	),
	restorePip: message(
		'fileOverlay.pip.restore',
		'Accessible name of the file overlay shrunk to picture-in-picture, a small frame over the terminal area; activating it shows the overlay again at its size before.',
	),
	retry: message(
		'fileOverlay.actions.retry',
		'Button on the error card that tries loading the file overlay again.',
	),
	revertDiff: message(
		'fileOverlay.actions.revertDiff',
		'Action that takes back the changes of the shown diff that the selection touches, in the text on its right.',
	),
	revertErrorFailed: message(
		'fileOverlay.revertError.failed',
		'Error card shown when a file’s unsaved edits could not be dropped because its content on disk could not be read. {name} is the file name.',
	),
	revealActiveInExplorer: message(
		'fileOverlay.actions.revealActiveInExplorer',
		'Action that shows the File Bar’s Explorer with the active file tab’s file selected, as VS Code’s Reveal Active File in Explorer View.',
	),
	revertFile: message(
		'fileOverlay.actions.revertFile',
		'Action that drops the unsaved edits of a file tab in the file overlay and shows the file’s content on disk again, the active tab unless a tab is named.',
	),
	revertLocalChanges: message(
		'fileOverlay.actions.revertLocalChanges',
		'Action, and the title button of the diff that resolves a save conflict, that drops the file’s unsaved edits in Orchbee, takes its content on disk and closes the diff.',
	),
	save: message(
		'fileOverlay.actions.save',
		'Action that saves the file of a file tab in the file overlay, the active tab unless a tab is named, even without unsaved edits.',
	),
	saveAll: message(
		'fileOverlay.actions.saveAll',
		'Action that saves every file with unsaved edits among the file overlay’s tabs.',
	),
	saveAs: message(
		'fileOverlay.actions.saveAs',
		'Action that saves the text of a file tab in the file overlay, the active tab unless a tab is named, as a file the person chooses, then shows that file in the tab, VS Code’s Save As. The ellipsis says it asks for the file first.',
	),
	saveAsCreateFolder: message(
		'fileOverlay.saveAs.createFolder',
		'Question under the path field of Save As’s picker before the file is saved in a folder that does not exist, VS Code’s; Enter creates the folder and Escape goes back. `name` is the folder’s name.',
	),
	saveAsFolderExists: message(
		'fileOverlay.saveAs.folderExists',
		'Message under the path field of Save As’s picker after Enter on a path that names an existing folder, VS Code’s simple file dialog message.',
	),
	saveAsHideDotFiles: message(
		'fileOverlay.saveAs.hideDotFiles',
		'Button in Save As’s picker that leaves out the files and folders whose names start with a dot, VS Code’s.',
	),
	saveAsInvalidName: message(
		'fileOverlay.saveAs.invalidName',
		'Message under the path field of Save As’s picker after Enter on a path whose file name the machine does not allow.',
	),
	saveAsInvalidPath: message(
		'fileOverlay.saveAs.invalidPath',
		'Message under the path field of Save As’s picker after Enter on text that is not an absolute path.',
	),
	saveAsOverwrite: message(
		'fileOverlay.saveAs.overwrite',
		'Question under the path field of Save As’s picker before the file it names is replaced; Enter replaces it and Escape goes back. `name` is the file’s name.',
	),
	saveAsPathMissing: message(
		'fileOverlay.saveAs.pathMissing',
		'Message under the path field of Save As’s picker after Enter on a path below something that is not a folder.',
	),
	saveAsPathNotFound: message(
		'fileOverlay.saveAs.pathNotFound',
		'Message under the path field of Save As’s picker while the folder typed before a trailing separator does not exist; `~` at the start of the field stands for the home directory.',
	),
	saveAsPlaceholder: message(
		'fileOverlay.saveAs.placeholder',
		'Placeholder of the path field of Save As’s picker while it is empty, VS Code’s.',
	),
	saveAsShowDotFiles: message(
		'fileOverlay.saveAs.showDotFiles',
		'Button in Save As’s picker that lists the files and folders whose names start with a dot again, VS Code’s.',
	),
	saveAsTitle: message(
		'fileOverlay.saveAs.title',
		'Accessible name of Save As’s picker, which chooses where on the Workspace’s machine to save a file.',
	),
	saveConflictHelp: message(
		'fileOverlay.saveError.conflictHelp',
		'Card shown once the diff that resolves a save conflict opens, naming the diff’s title buttons that keep the text in Orchbee or the content on disk.',
	),
	saveConflictHelpDontShowAgain: message(
		'fileOverlay.saveError.conflictHelpDontShowAgain',
		'Button on the card that explains the save conflict diff, after which the card never shows again on this device.',
	),
	saveConflictTitle: message(
		'fileOverlay.saveError.conflictTitle',
		'Title of the diff tab that compares a file’s content on disk, on the left, with its text in Orchbee, on the right, after a save failed because the file on disk is newer. {name} is the file name.',
	),
	saveErrorBusy: message(
		'fileOverlay.saveError.busy',
		'Error card shown when a file could not be saved because another program holds it open. {name} is the file name.',
	),
	saveErrorCompare: message(
		'fileOverlay.saveError.compare',
		'Button on the error card of a save conflict that opens a diff of the file’s content on disk and its text in Orchbee.',
	),
	saveErrorDisconnected: message(
		'fileOverlay.saveError.disconnected',
		'Error card shown when a file could not be saved because the connection to the machine that holds it dropped. {name} is the file name.',
	),
	saveErrorDiskFull: message(
		'fileOverlay.saveError.diskFull',
		'Error card shown when a file could not be saved because its disk is full. {name} is the file name.',
	),
	saveErrorFailed: message(
		'fileOverlay.saveError.failed',
		'Error card shown when a file could not be saved for a reason no other message names. {name} is the file name.',
	),
	saveErrorNewer: message(
		'fileOverlay.saveError.newer',
		'Error card shown when a file could not be saved because its content on disk changed after Orchbee read it, as when an Agent wrote it. {name} is the file name.',
	),
	saveErrorOverwrite: message(
		'fileOverlay.saveError.overwrite',
		'Button on the error card of a failed save that saves again over the file: over its newer content after a save conflict, or after clearing its read-only attribute.',
	),
	saveErrorPermission: message(
		'fileOverlay.saveError.permission',
		'Error card shown when a file could not be saved because the operating system denied access. {name} is the file name.',
	),
	saveErrorReadOnly: message(
		'fileOverlay.saveError.readOnly',
		'Error card shown when a file could not be saved because it is read-only. {name} is the file name; Overwrite names the card’s button.',
	),
	saveErrorRetry: message(
		'fileOverlay.saveError.retry',
		'Button on the error card of a failed save that saves the file again.',
	),
	saveErrorRevert: message(
		'fileOverlay.saveError.revert',
		'Button on the error card of a failed save that drops the file’s unsaved edits and shows its content on disk again.',
	),
	saveErrorSaveAs: message(
		'fileOverlay.saveError.saveAs',
		'Button on the error card of a failed save that saves the file’s text as another file the person chooses, VS Code’s Save As. The ellipsis says it asks for the file first.',
	),
	saveErrorTerminalClosed: message(
		'fileOverlay.saveError.terminalClosed',
		'Error card shown when a file could not be saved because the terminal on another machine it was opened through has closed, so this window can no longer reach the file. {name} is the file name.',
	),
	saveQuestion: message(
		'fileOverlay.saveQuestion.title',
		'Title of the question asked before closing file overlay tabs whose files have unsaved edits, VS Code’s save question. {count} is how many such tabs the close takes; {name} is the file name of the one such tab, shown when there is only one.',
	),
	saveQuestionCancel: message(
		'fileOverlay.saveQuestion.cancel',
		'Button of the save question asked before closing file overlay tabs with unsaved edits that keeps every tab open.',
	),
	saveQuestionDetail: message(
		'fileOverlay.saveQuestion.detail',
		'Text under the save question asked before closing file overlay tabs with unsaved edits, saying what closing without saving loses.',
	),
	saveQuestionDontSave: message(
		'fileOverlay.saveQuestion.dontSave',
		'Button of the save question asked before closing file overlay tabs with unsaved edits that closes the tabs and drops the edits.',
	),
	saveQuestionMoreFiles: message(
		'fileOverlay.saveQuestion.moreFiles',
		'Last line of the list of files in the save question asked before closing several file overlay tabs with unsaved edits, when the list shows only the first ten. {count} is how many files it leaves out.',
	),
	saveQuestionSave: message(
		'fileOverlay.saveQuestion.save',
		'Button of the save question about one file overlay tab with unsaved edits that saves its file, then closes the tab.',
	),
	saveQuestionSaveAll: message(
		'fileOverlay.saveQuestion.saveAll',
		'Button of the save question about several file overlay tabs with unsaved edits that saves their files, then closes the tabs.',
	),
	saveQuestionUnreachable: message(
		'fileOverlay.saveQuestion.unreachable',
		'Text under the save question asked again after Save or Save All failed because the connection to the machine that holds the files was lost.',
	),
	saveWithoutFormatting: message(
		'fileOverlay.actions.saveWithoutFormatting',
		'Action that saves the file of a file tab in the file overlay as Save does, VS Code’s Save without Formatting; the overlay formats nothing on save.',
	),
	selectIndentation: message(
		'fileOverlay.actions.selectIndentation',
		'Tooltip of the info row’s indentation.',
	),
	showAllEditorsByAppearance: message(
		'fileOverlay.actions.showAllEditorsByAppearance',
		'Action that lists the tabs in the order of the row, VS Code Show All Editors By Appearance',
	),
	showAllUnchangedRegions: message(
		'fileOverlay.actions.showAllUnchangedRegions',
		'Action that unfolds the unchanged lines between the changes of the active file tab’s diff.',
	),
	showEditor: message(
		'fileOverlay.actions.showEditor',
		'Action that shows the file of one tab in the file overlay. VS Code calls a file open in a tab an editor.',
	),
	showEditorsByMostRecentlyUsed: message(
		'fileOverlay.actions.showEditorsByMostRecentlyUsed',
		'Action that lists the file overlay’s file tabs, the most recently shown first, to pick one to show. VS Code calls a file open in a tab an editor.',
	),
	showMovedCodeBlocks: message(
		'fileOverlay.diff.showMovedCodeBlocks',
		'Checked title menu item of a file tab that shows a diff. While on, diffs connect the code that moved from one place to another.',
	),
	showWhitespaceDifferences: message(
		'fileOverlay.diff.showWhitespaceDifferences',
		'Title button of a file tab that shows a diff. While pressed, diffs show changes of the spaces and tabs that lines start and end with.',
	),
	swapDiffEditorSides: message(
		'fileOverlay.actions.swapDiffSides',
		'Action that puts the file on the left of the shown comparison on its right, and the other on its left.',
	),
	swapDiffSides: message(
		'fileOverlay.diff.swapSides',
		'Title button of a file tab that compares two files. It puts the file on the left on the right, and the other on the left.',
	),
	switchDiffSide: message(
		'fileOverlay.actions.switchDiffSide',
		'Action that moves the keys to the other side of the shown diff, to the same place in it.',
	),
	tabMenuClose: message(
		'fileOverlay.tabs.menu.close',
		'Item in a file tab’s context menu in the file overlay that closes that tab.',
	),
	tabMenuCloseAll: message(
		'fileOverlay.tabs.menu.closeAll',
		'Item in a file tab’s context menu in the file overlay, and in its More Actions menu, that closes every tab except the pinned ones.',
	),
	tabMenuCloseOthers: message(
		'fileOverlay.tabs.menu.closeOthers',
		'Item in a file tab’s context menu in the file overlay that closes every tab but that one, except the pinned ones.',
	),
	tabMenuCloseRight: message(
		'fileOverlay.tabs.menu.closeRight',
		'Item in a file tab’s context menu in the file overlay that closes the tabs after that one in the row, except the pinned ones.',
	),
	tabMenuCloseSaved: message(
		'fileOverlay.tabs.menu.closeSaved',
		'Item in a file tab’s context menu in the file overlay, and in its More Actions menu, that closes every tab without unsaved edits, except the pinned ones.',
	),
	tabMenuCompareWithSaved: message(
		'fileOverlay.tabs.menu.compareWithSaved',
		'Item in the context menu of a file tab in the Open Editors list that shows the tab’s unsaved edits beside the file on disk. It is greyed for a tab without unsaved edits.',
	),
	tabMenuKeepOpen: message(
		'fileOverlay.tabs.menu.keepOpen',
		'Item in a file tab’s context menu in the file overlay that keeps that tab in preview open, so the next file opened in preview does not replace it. It is greyed for a tab not in preview.',
	),
	tabMenuNewTextFile: message(
		'fileOverlay.tabs.menu.newTextFile',
		'Item in the context menu of the free end of the file overlay’s tab row that opens a new, empty file in a tab, which has no file on disk until Save As writes one.',
	),
	tabMenuOpenFile: message(
		'fileOverlay.tabs.menu.openFile',
		'Item in the context menu of the free end of the file overlay’s tab row that opens Go to File to pick a file of the Workspace to open.',
	),
	tabMenuPin: message(
		'fileOverlay.tabs.menu.pin',
		'Item in a file tab’s context menu in the file overlay that pins that tab to the start of the row.',
	),
	tabMenuShowOpenedEditors: message(
		'fileOverlay.tabs.menu.showOpenedEditors',
		'Item in the More Actions menu at the end of the file overlay’s tab row that lists its file tabs, the most recently shown first, to pick one to show. VS Code calls a file open in a tab an editor.',
	),
	tabMenuUnpin: message(
		'fileOverlay.tabs.menu.unpin',
		'Item in a pinned file tab’s context menu in the file overlay that unpins that tab.',
	),
	tabPickEmpty: message(
		'fileOverlay.tabs.pickEmpty',
		'What the quick input that lists the file tabs says while none matches the text typed. VS Code calls a file open in a tab an editor.',
	),
	tabPickPlaceholder: message(
		'fileOverlay.tabs.pickPlaceholder',
		'Placeholder of the quick input that lists the file overlay’s file tabs to pick one to show. VS Code calls a file open in a tab an editor.',
	),
	tabsLabel: message(
		'fileOverlay.tabs.label',
		'Accessible name of the row of file tabs at the top of the file overlay. VS Code calls a file open in a tab an editor.',
	),
	toggleBreadcrumbs: message(
		'fileOverlay.actions.toggleBreadcrumbs',
		'Action that shows or hides the row of folders and a file under the file overlay’s tabs.',
	),
	toggleFiles: message(
		'fileOverlay.actions.toggleFiles',
		'Action and title button that shows or hides the list of a multi-diff tab’s files.',
	),
	toggleFull: message(
		'fileOverlay.actions.toggleFull',
		'Action that widens the file overlay to the whole window, or returns it to its size before.',
	),
	toggleInlineView: message(
		'fileOverlay.actions.toggleInlineView',
		'Action that shows diffs inline, or their sides beside each other again.',
	),
	toggleUnchangedRegions: message(
		'fileOverlay.diff.toggleUnchangedRegions',
		'Title button of a file tab that shows a diff. While pressed, diffs fold the unchanged lines between their changes.',
	),
	unpin: message(
		'fileOverlay.actions.unpin',
		'Accessible name of the pin button at the end of a pinned file tab in the file overlay, which unpins that tab.',
	),
	unpinEditor: message(
		'fileOverlay.actions.unpinEditor',
		'Action that unpins a file tab pinned to the start of the file overlay’s tab row, the active one unless a tab is named. VS Code calls a file open in a tab an editor.',
	),
	untitledName: message(
		'fileOverlay.tabs.untitledName',
		'Name of a new file in the file overlay until Save As writes it, the lowest number its open tabs leave free; Save As suggests it as the file’s name. VS Code calls such a file untitled and names it Untitled-1 in every language.',
	),
	unsavedDiscard: message(
		'fileOverlay.unsaved.discard',
		'Button on the card about unsaved edits whose Workspace is gone, and on the error card of such a file’s failed save, that drops the edits.',
	),
	unsavedGoneWorkspace: message(
		'fileOverlay.unsaved.goneWorkspace',
		'Warning card shown when a Workspace closes outside this window, as another Client closes it, while files of it have unsaved edits; its buttons save or drop them. {workspace} is the Workspace’s name; {names} lists the files.',
	),
	unsavedMoreFiles: message(
		'fileOverlay.unsaved.moreFiles',
		'Last entry of the list of files a card about unsaved edits names, when it names only the first few. {count} is how many files it leaves out.',
	),
	viewCode: message(
		'fileOverlay.views.code',
		'Choice beside Preview in the file overlay that shows a Markdown, HTML or SVG file as its text, which can be edited there.',
	),
	viewPreview: message(
		'fileOverlay.views.preview',
		'Choice beside Code in the file overlay that shows a Markdown, HTML or SVG file as the document, page or image it makes.',
	),
	viewPreviewOf: message(
		'fileOverlay.views.previewOf',
		'Accessible name of an HTML file’s page, a PDF file’s pages or a video in the file overlay; {name} is the file’s name.',
	),
	viewSwitch: message(
		'fileOverlay.views.label',
		'Accessible name of the choice between Preview and Code in the file overlay.',
	),
});
