import { defineMessages } from 'react-intl';

import { enUSFileExplorerMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSFileExplorerMessages);

/** The File Bar's Explorer: the tree of the active Workspace's current directory. */
export const fileExplorerMessages = defineMessages({
	addToConversation: message(
		'fileExplorer.actions.addToConversation',
		'Context menu command of the Explorer, of the Search view’s results and of Source Control’s files, in the place of “Insert Path into Terminal” while the current Panel shows its Agent’s conversation: adds the selected files and folders to the next message the person writes there.',
	),
	collapse: message(
		'fileExplorer.actions.collapse',
		'Action and Explorer header button that collapses every expanded folder in the Explorer tree, as VS Code names it.',
	),
	compareSelected: message(
		'fileExplorer.actions.compareSelected',
		'Explorer context menu command that opens a diff of the two selected files, the first selected on the left, as VS Code names it.',
	),
	compareWithSelected: message(
		'fileExplorer.actions.compareWithSelected',
		'Explorer and editor tab context menu command that opens a diff of the file chosen with Select for Compare, on the left, and this one, as VS Code names it.',
	),
	containsEmphasizedItems: message(
		'fileExplorer.decorations.containsEmphasizedItems',
		'Accessible name and tooltip of the dot at the end of an Explorer folder row when decorations below it, such as changed files, color the folder, as VS Code words it.',
	),
	copy: message(
		'fileExplorer.actions.copy',
		'Explorer context menu command that copies the selected files and folders for a later Paste, as VS Code names it.',
	),
	copyPath: message(
		'fileExplorer.actions.copyPath',
		'Explorer context menu command that copies the absolute paths of the selected files and folders to the clipboard, one per line, and the file tab menu’s command that copies its file’s, as VS Code names it.',
	),
	copyRelativePath: message(
		'fileExplorer.actions.copyRelativePath',
		'Explorer context menu command that copies the paths of the selected files and folders below the folder the Explorer shows to the clipboard, one per line, and the file tab menu’s command that copies its file’s, as VS Code names it.',
	),
	copyFailed: message(
		'fileExplorer.copy.failed',
		'Error notification when the Explorer could not copy an item dropped in its tree; {name} is the item’s name and {reason} one of the failure reasons, in lowercase.',
	),
	createFailed: message(
		'fileExplorer.create.failed',
		'Error notification when the Explorer could not create a file or folder, which offers to try again; {name} is the name as typed and {reason} one of the failure reasons, in lowercase.',
	),
	createRetry: message(
		'fileExplorer.create.retry',
		'Button of the notification for a failed creation that tries it again, as VS Code words it.',
	),
	cut: message(
		'fileExplorer.actions.cut',
		'Explorer context menu command that marks the selected files and folders to move with a later Paste, as VS Code names it.',
	),
	delete: message(
		'fileExplorer.actions.delete',
		'Explorer context menu command that moves the selected files and folders to the trash of the machine that holds them, as VS Code names it.',
	),
	deleteConfirm: message(
		'fileExplorer.delete.confirm',
		'Button in the Explorer’s question that deletes the items without the trash, as VS Code words it.',
	),
	deleteContinue: message(
		'fileExplorer.delete.continue',
		'Button in the Explorer’s question about read-only items that deletes them anyway, as VS Code words it.',
	),
	deleteFailed: message(
		'fileExplorer.delete.failed',
		'Title in the Explorer’s question when deleting an item without the trash failed; {name} is the item’s name and {reason} one of the failure reasons, in lowercase.',
	),
	deleteMoveToTrash: message(
		'fileExplorer.delete.moveToTrash',
		'Button in the Explorer’s question that moves the items to the trash, as VS Code words it; {os} is the system of the machine whose trash takes them.',
	),
	deletePermanently: message(
		'fileExplorer.actions.deletePermanently',
		'Explorer context menu command, shown while Alt is held in place of Delete, that deletes the selected files and folders without the trash, as VS Code names it.',
	),
	deletePermanentlyQuestion: message(
		'fileExplorer.delete.permanentlyQuestion',
		'Title in the Explorer’s question before it deletes files and folders without the trash, as VS Code words it; {shape} is mixed for files and folders, folders or files for several of one kind, folder for one folder, and file otherwise; {count} is how many and {name} the one item’s name.',
	),
	deleteQuestion: message(
		'fileExplorer.delete.question',
		'Title in the Explorer’s question before it moves files and folders to the trash, as VS Code words it; {shape} is mixed for files and folders, folders or files for several of one kind, folder for one folder, and file otherwise; {count} is how many and {name} the one item’s name.',
	),
	deleteReadOnly: message(
		'fileExplorer.delete.readOnly',
		'Title in the Explorer’s question when items it deletes are read-only, as VS Code words it; {shape} is several for several read-only items, folder for one folder and file otherwise, and {name} its name.',
	),
	deleteReadOnlyDetail: message(
		'fileExplorer.delete.readOnlyDetail',
		'Detail in the Explorer’s question when items it deletes are read-only, as VS Code words it.',
	),
	deleteRestoreFromTrash: message(
		'fileExplorer.delete.restoreFromTrash',
		'Detail in the Explorer’s question before it moves files and folders to the trash, as VS Code words it; {os} is the system of the machine whose trash takes them and {count} how many items go.',
	),
	deleteRestoreWithUndo: message(
		'fileExplorer.delete.restoreWithUndo',
		'Detail in the Explorer’s question before it deletes only files without the trash, which Undo brings back, as VS Code words it; {count} is how many files go.',
	),
	deleteRetry: message(
		'fileExplorer.delete.retry',
		'Button in the Explorer’s question after a deletion failed that tries it again, as VS Code words it.',
	),
	deleteTrashFailed: message(
		'fileExplorer.delete.trashFailed',
		'Title in the Explorer’s question when the trash of the machine that holds the items did not take them, as VS Code words it; {os} is that machine’s system.',
	),
	deleteTrashFailedConfirm: message(
		'fileExplorer.delete.trashFailedConfirm',
		'Button in the Explorer’s question after the trash failed that deletes the items without it, as VS Code words it.',
	),
	deleteUnsaved: message(
		'fileExplorer.delete.unsaved',
		'Title in the Explorer’s question when items it deletes have tabs with unsaved changes, as VS Code words it; {shape} is several for several items, folder for one folder and file otherwise; {name} is the one item’s name and {count} how many of its files have unsaved changes.',
	),
	deleteUnsavedDetail: message(
		'fileExplorer.delete.unsavedDetail',
		'Detail in the Explorer’s question when items it deletes have tabs with unsaved changes, as VS Code words it.',
	),
	download: message(
		'fileExplorer.actions.download',
		'Explorer context menu command, in a Desktop window of another machine, that copies the selected files and folders to this computer, as VS Code names it.',
	),
	downloadConfirm: message(
		'fileExplorer.download.confirm',
		'Button of the system’s save dialog that asks where to download an item of the Explorer, as VS Code words it.',
	),
	downloadFailed: message(
		'fileExplorer.download.failed',
		'Error notification when the Explorer could not download an item; {name} is the item’s name and {reason} one of the failure reasons, in lowercase.',
	),
	downloadLeftOut: message(
		'fileExplorer.download.leftOut',
		'Error notification after the Explorer downloaded a folder without some of the items in it; {folder} is the folder’s name, {count} how many items and {name} the first one’s name.',
	),
	downloadTitle: message(
		'fileExplorer.download.title',
		'Title of the system’s save dialog that asks where to download an item of the Explorer, as VS Code words it.',
	),
	findFolderMatches: message(
		'fileExplorer.find.folderMatches',
		'Accessible name and tooltip of the count after a collapsed Explorer folder while the Explorer’s find highlights, as VS Code words it; {count} is how many of the items it found lie below the folder.',
	),
	findInFolder: message(
		'fileExplorer.actions.findInFolder',
		'Explorer context menu command on a folder or the root that shows the Search view with the selected folders as files to include, as VS Code names it.',
	),
	findSubset: message(
		'fileExplorer.find.subset',
		'Warning under the Explorer’s find when its search stopped at a limit, so the items it shows are only some of those that match, as VS Code words it.',
	),
	folderUnreadable: message(
		'fileExplorer.folder.unreadable',
		'Error notification when a folder in the Explorer tree could not be listed, so it shows empty, as VS Code reports it; {name} is the folder name and {reason} one of the read failure reasons, in lowercase.',
	),
	folders: message(
		'fileExplorer.section.folders',
		'Title of the Explorer’s section while no folder shows in it, VS Code’s name for the view.',
	),
	importFoldersConfirm: message(
		'fileExplorer.import.foldersConfirm',
		'Button in the Explorer’s question before it copies in folders dropped on the root from outside Orchbee, as VS Code words it; {count} is how many folders.',
	),
	importFoldersQuestion: message(
		'fileExplorer.import.foldersQuestion',
		'Title in the Explorer’s question before it copies in folders dropped on the root from outside Orchbee, as VS Code words it; {count} is how many folders and {name} the one folder’s name.',
	),
	importUnreadable: message(
		'fileExplorer.import.unreadable',
		'Error notification when the Explorer could not read files dropped on it from outside Orchbee, as VS Code words it; {count} is how many.',
	),
	insertPaths: message(
		'fileExplorer.actions.insertPaths',
		'Context menu command of the Explorer and of the Search view’s results, an Orchbee addition, that types the paths of the selected files and folders into the current terminal as dropping them there does.',
	),
	leaveConfirm: message(
		'fileExplorer.leave.confirm',
		'Button in the question asked before the window leaves what a file operation still runs in, which lets it go.',
	),
	leaveInProgress: message(
		'fileExplorer.leave.inProgress',
		'Detail in the question asked before the window leaves what a file operation still runs in, as VS Code words it; {label} names the operation as its undo does, such as Move 3 files.',
	),
	leaveQuestion: message(
		'fileExplorer.leave.question',
		'Title of the question asked before a quit, a close of the window, a change of Session or machine, or a close of a Workspace ends a file operation that still runs.',
	),
	mergeConfirm: message(
		'fileExplorer.merge.confirm',
		'Button in the Explorer’s question about folders that already exist that merges them, as VS Code words it.',
	),
	mergeDetail: message(
		'fileExplorer.merge.detail',
		'Detail in the Explorer’s question whether to merge or replace folders that already exist, as VS Code words it.',
	),
	mergeQuestion: message(
		'fileExplorer.merge.question',
		'Title in the Explorer’s question when a folder goes where a folder of its name already exists, as VS Code words it; {count} is how many items already exist there and {name} the one item’s name.',
	),
	moveConfirm: message(
		'fileExplorer.move.confirm',
		'Button in the Explorer’s question before it moves items dropped in its tree, as VS Code words it.',
	),
	moveFailed: message(
		'fileExplorer.move.failed',
		'Error notification when the Explorer could not move an item dropped in its tree; {name} is the item’s name and {reason} one of the failure reasons, in lowercase.',
	),
	moveQuestion: message(
		'fileExplorer.move.question',
		'Title in the Explorer’s question before it moves items dropped in its tree, as VS Code words it; {count} is how many items move, {name} the one item’s name and {folder} the name of the folder they go to.',
	),
	mutationFailureBusy: message(
		'fileExplorer.mutationFailure.busy',
		'Why a change to a file or folder failed, quoted in lowercase by the Explorer’s failure messages: another program holds it open.',
	),
	mutationFailureDiskFull: message(
		'fileExplorer.mutationFailure.diskFull',
		'Why a change to a file or folder failed, quoted in lowercase by the Explorer’s failure messages: the disk has no room left.',
	),
	mutationFailureExists: message(
		'fileExplorer.mutationFailure.exists',
		'Why a change to a file or folder failed, quoted in lowercase by the Explorer’s failure messages: another item already has the name it would take.',
	),
	mutationFailureExpired: message(
		'fileExplorer.mutationFailure.expired',
		'Why an undo or redo in the Explorer failed, quoted in lowercase by its failure message: the machine let go of the deleted content it would bring back.',
	),
	mutationFailureIntoItself: message(
		'fileExplorer.mutationFailure.intoItself',
		'Why the Explorer copied no item dropped on it from outside Orchbee, quoted in lowercase by its failure message: it would be copied to where it is, or into itself.',
	),
	mutationFailureInvalidName: message(
		'fileExplorer.mutationFailure.invalidName',
		'Why a change to a file or folder failed, quoted in lowercase by the Explorer’s failure messages: the machine takes no such name.',
	),
	mutationFailureOutsideScope: message(
		'fileExplorer.mutationFailure.outsideScope',
		'Why a change to a file or folder failed, quoted in lowercase by the Explorer’s failure messages: the item lies outside the Workspace’s folders and was not copied or cut in this window.',
	),
	mutationFailureReadOnly: message(
		'fileExplorer.mutationFailure.readOnly',
		'Why a change to a file or folder failed, quoted in lowercase by the Explorer’s failure messages: the item or its folder cannot be written.',
	),
	mutationFailureReplacesItsFolder: message(
		'fileExplorer.mutationFailure.replacesItsFolder',
		'Why the Explorer copied no item dropped on it from outside Orchbee, quoted in lowercase by its failure message: what it would replace is a folder it lies in.',
	),
	mutationFailureTimeout: message(
		'fileExplorer.mutationFailure.timeout',
		'Why a change to a file or folder failed, quoted in lowercase by the Explorer’s failure messages: the machine that holds it did not finish in time.',
	),
	mutationFailureTooManyFiles: message(
		'fileExplorer.mutationFailure.tooManyFiles',
		'Why the Explorer could not copy in what was dropped on it from outside Orchbee, quoted in lowercase by its failure message: it holds more files and folders than one import takes.',
	),
	mutationFailureTrash: message(
		'fileExplorer.mutationFailure.trash',
		'Why a change to a file or folder failed, quoted in lowercase by the Explorer’s failure messages: moving it to the trash failed.',
	),
	nameEmpty: message(
		'fileExplorer.name.empty',
		'Error under the Explorer’s name field while it holds no name, as VS Code words it.',
	),
	nameExists: message(
		'fileExplorer.name.exists',
		'Error under the Explorer’s name field when another item of the folder has the name, as VS Code words it; {name} is the name typed, in bold.',
	),
	nameInput: message(
		'fileExplorer.nameInput.label',
		'Accessible name of the field in an Explorer row where a new file or folder is named or an item renamed, as VS Code words it.',
	),
	nameInvalid: message(
		'fileExplorer.name.invalid',
		'Error under the Explorer’s name field when the machine that holds the folder takes no such name, as VS Code words it; {name} is the name typed, in bold.',
	),
	nameSlash: message(
		'fileExplorer.name.slash',
		'Error under the Explorer’s name field when the name typed starts with a slash, as VS Code words it.',
	),
	nameWhitespace: message(
		'fileExplorer.name.whitespace',
		'Warning under the Explorer’s name field when a name typed starts or ends with whitespace, which still lets it through, as VS Code words it.',
	),
	newFile: message(
		'fileExplorer.actions.newFile',
		'Action and Explorer header button that adds a row where a name typed creates a file, as VS Code names it.',
	),
	newFolder: message(
		'fileExplorer.actions.newFolder',
		'Action and Explorer header button that adds a row where a name typed creates a folder, as VS Code names it.',
	),
	noDirectory: message(
		'fileExplorer.empty.noDirectory',
		'Shown in place of the Explorer tree when the active Workspace has no directory to browse; worded as the Workbench says it in place of terminals.',
	),
	openContainingFolder: message(
		'fileExplorer.actions.openContainingFolder',
		'Name in keyboard shortcut settings of the commands that show a file or folder selected in this computer’s file manager, VS Code’s name for them on Linux, which says what they do on every system.',
	),
	openInTerminal: message(
		'fileExplorer.actions.openInTerminal',
		'Explorer context menu command that opens a new terminal tab in the selected folder, or in the folder of the selected file, as VS Code names it.',
	),
	openTimeline: message(
		'fileExplorer.actions.openTimeline',
		'Explorer context menu command that shows and pins the timeline of the file or folder, as VS Code names it.',
	),
	openToSide: message(
		'fileExplorer.actions.openToSide',
		'Explorer context menu command that opens the selected files in the file overlay as tabs that stay open and moves the keyboard there, as VS Code names the command that opens them beside the current editor.',
	),
	openWith: message(
		'fileExplorer.actions.openWith',
		'Explorer context menu command that lists the editors the file can open in and opens it in the one picked, as VS Code names it. The ellipsis says it asks for the editor first.',
	),
	paste: message(
		'fileExplorer.actions.paste',
		'Explorer context menu command that copies or moves the files and folders last copied or cut into the folder, as VS Code names it.',
	),
	pasteAncestor: message(
		'fileExplorer.paste.ancestor',
		'Error notification when a paste would put a folder inside itself, as VS Code words it.',
	),
	pasteConfirm: message(
		'fileExplorer.paste.confirm',
		'Button in the Explorer’s question that pastes the files copied outside Orchbee, as VS Code words it.',
	),
	pasteFailed: message(
		'fileExplorer.paste.failed',
		'Error notification when the Explorer could not copy or move an item a paste took; {name} is the item’s name and {reason} one of the failure reasons, in lowercase.',
	),
	pasteQuestion: message(
		'fileExplorer.paste.question',
		'Title in the Explorer’s question before it pastes files copied outside Orchbee, as VS Code words it; {count} is how many items and {name} the one item’s name.',
	),
	progress: message(
		'fileExplorer.progress.label',
		'Accessible name of the thin progress bar at the top of the Explorer while folders are slow to list.',
	),
	progressCopying: message(
		'fileExplorer.progress.copying',
		'Notification with a Cancel button while the Explorer copies several items that take a while, as VS Code words it; {shape} is folders, files or mixed, and {count} how many.',
	),
	progressDownloading: message(
		'fileExplorer.progress.downloading',
		'Notification with a Cancel button while the Explorer downloads an item and it takes a while, as VS Code words it; {name} is the item’s name.',
	),
	progressImporting: message(
		'fileExplorer.progress.importing',
		'Notification with a Cancel button while the Explorer copies in what was dropped on it from outside Orchbee and it takes a while, as VS Code words it; {count} is how many items were dropped and {name} the one item’s name.',
	),
	progressMoving: message(
		'fileExplorer.progress.moving',
		'Notification with a Cancel button while the Explorer moves several items that take a while, as VS Code words it; {shape} is folders, files or mixed, and {count} how many.',
	),
	progressPasting: message(
		'fileExplorer.progress.pasting',
		'Notification with a Cancel button while the Explorer copies in files pasted from outside Orchbee and it takes a while, as VS Code words it; {count} is how many items were pasted and {name} the one item’s name.',
	),
	questionCancel: message(
		'fileExplorer.question.cancel',
		'Button in the Explorer’s question that answers it with no and changes nothing, and in its notification of a running operation that calls it off.',
	),
	questionDoNotAskAgain: message(
		'fileExplorer.question.doNotAskAgain',
		'Checkbox in the Explorer’s question before it moves or deletes items, which stops that question from then on, as VS Code words it.',
	),
	questionIrreversible: message(
		'fileExplorer.question.irreversible',
		'Detail in the Explorer’s question before it deletes a folder without the trash, which Undo brings back empty, and before it replaces items, as VS Code words it.',
	),
	questionMoreFiles: message(
		'fileExplorer.question.moreFiles',
		'Last line of the names listed in the Explorer’s question about several items, when it lists only the first 10, as VS Code words it; {count} is how many more there are.',
	),
	readFailureDisconnected: message(
		'fileExplorer.readFailure.disconnected',
		'Why a folder could not be listed, quoted in lowercase by the unresolved root’s tooltip and by the notification for a folder that could not be read: the link to the machine that holds the folder dropped.',
	),
	readFailureFailed: message(
		'fileExplorer.readFailure.failed',
		'Why a folder could not be listed, quoted in lowercase by the unresolved root’s tooltip and by the notification for a folder that could not be read: listing the folder failed for any other reason.',
	),
	readFailureNotDirectory: message(
		'fileExplorer.readFailure.notDirectory',
		'Why a folder could not be listed, quoted in lowercase by the unresolved root’s tooltip and by the notification for a folder that could not be read: the path names a file rather than a folder.',
	),
	readFailureNotFound: message(
		'fileExplorer.readFailure.notFound',
		'Why a folder could not be listed, quoted in lowercase by the unresolved root’s tooltip and by the notification for a folder that could not be read: the folder was deleted or moved away.',
	),
	readFailurePermissionDenied: message(
		'fileExplorer.readFailure.permissionDenied',
		'Why a folder could not be listed, quoted in lowercase by the unresolved root’s tooltip and by the notification for a folder that could not be read: the operating system refused to list the folder.',
	),
	readFailureTimeout: message(
		'fileExplorer.readFailure.timeout',
		'Why a folder could not be listed, quoted in lowercase by the unresolved root’s tooltip and by the notification for a folder that could not be read: listing the folder did not finish in time, such as on a network drive that stopped answering.',
	),
	readFailureUnavailable: message(
		'fileExplorer.readFailure.unavailable',
		'Why a folder could not be listed, quoted in lowercase by the unresolved root’s tooltip and by the notification for a folder that could not be read: the file service on the machine that holds the folder is not running.',
	),
	readFailureUnsupportedLocation: message(
		'fileExplorer.readFailure.unsupportedLocation',
		'Why a folder could not be listed, quoted in lowercase by the unresolved root’s tooltip and by the notification for a folder that could not be read: the folder is a kind of location the Explorer cannot browse, such as a Windows network share path.',
	),
	redo: message(
		'fileExplorer.actions.redo',
		'Action, run by its keys while the Explorer has focus, that makes again the last file change the Explorer undid.',
	),
	redoFailed: message(
		'fileExplorer.redo.failed',
		'Error notification when Redo in the Explorer could not make a change again; {label} names the change and {reason} is one of the failure reasons, in lowercase.',
	),
	refresh: message(
		'fileExplorer.actions.refresh',
		'Action and Explorer header button that lists every loaded folder in the Explorer tree again, as VS Code names it.',
	),
	rename: message(
		'fileExplorer.actions.rename',
		'Explorer context menu command that turns the row’s name into a field to type a new one, as VS Code names it.',
	),
	renameFailed: message(
		'fileExplorer.rename.failed',
		'Error notification when the Explorer could not rename an item; {name} is its old name and {reason} one of the failure reasons, in lowercase.',
	),
	replaceConfirm: message(
		'fileExplorer.replace.confirm',
		'Button in the Explorer’s question about items that already exist that replaces them, as VS Code words it.',
	),
	replaceQuestion: message(
		'fileExplorer.replace.question',
		'Title in the Explorer’s question when items go where others of their names already exist, as VS Code words it; {count} is how many already exist there and {name} the one item’s name.',
	),
	revealInOS: message(
		'fileExplorer.actions.revealInOS',
		'Explorer context menu command, editor tab menu command and Action that show the file or folder selected in this computer’s file manager, named as VS Code names it for each system; {system} is windows, macos or linux.',
	),
	runningDownload: message(
		'fileExplorer.running.download',
		'How the question asked before the window leaves names a download to this computer that still runs; {name} is the file or folder.',
	),
	section: message(
		'fileExplorer.section.label',
		'Accessible name of the Explorer header, which shows the name of the folder the tree browses; {name} is that name.',
	),
	selectForCompare: message(
		'fileExplorer.actions.selectForCompare',
		'Explorer and editor tab context menu command that chooses the file as the left side of a later Compare with Selected, as VS Code names it.',
	),
	symbolicLink: message(
		'fileExplorer.decorations.symbolicLink',
		'Accessible name and tooltip of the mark beside an Explorer row whose entry is a symbolic link.',
	),
	tree: message(
		'fileExplorer.tree.label',
		'Accessible name of the Explorer tree of files and folders, as VS Code names it.',
	),
	undo: message(
		'fileExplorer.actions.undo',
		'Action, run by its keys while the Explorer has focus, that takes back the Explorer’s last file change.',
	),
	undoCopy: message(
		'fileExplorer.undo.copy',
		'What the undo question and an undo failure call items copied by a drop in the Explorer, as VS Code words it; {shape} is one for one item, named {name}, else folders, files or mixed, and {count} how many.',
	),
	undoCreate: message(
		'fileExplorer.undo.create',
		'What the undo question and an undo failure call the creation of an item in the Explorer, as VS Code words it; {name} is the name as typed.',
	),
	undoDelete: message(
		'fileExplorer.undo.delete',
		'What an undo failure calls a deletion in the Explorer, as VS Code words it; {count} is how many items went and {name} the one item’s name.',
	),
	undoFailed: message(
		'fileExplorer.undo.failed',
		'Error notification when Undo in the Explorer could not take a change back; {label} names the change and {reason} is one of the failure reasons, in lowercase.',
	),
	undoImport: message(
		'fileExplorer.undo.import',
		'What the undo question and an undo failure call items copied in by a drop from outside Orchbee, as VS Code words it; {count} is how many items and {name} the one item’s name.',
	),
	undoMove: message(
		'fileExplorer.undo.move',
		'What an undo failure calls a paste of cut items in the Explorer, as VS Code words it; {count} is how many items moved and {name} the one item’s new name.',
	),
	undoMoveItems: message(
		'fileExplorer.undo.moveItems',
		'What the undo question and an undo failure call items moved by a drop in the Explorer, as VS Code words it; {shape} is one for one item, named {name}, else folders, files or mixed, and {count} how many.',
	),
	undoNo: message(
		'fileExplorer.undo.no',
		'Button of the undo question that keeps the change, as VS Code words it.',
	),
	undoPaste: message(
		'fileExplorer.undo.paste',
		'What the undo question and an undo failure call a paste of copied items in the Explorer, as VS Code words it; {count} is how many copies it made and {name} the one copy’s name.',
	),
	undoQuestion: message(
		'fileExplorer.undo.question',
		'Title of the question before Undo takes back a creation or a paste in the Explorer, as VS Code words it; {label} names the change, such as Create a.txt.',
	),
	undoRename: message(
		'fileExplorer.undo.rename',
		'What an undo failure calls a rename in the Explorer, as VS Code words it; {from} is the old name and {to} the new one as typed.',
	),
	undoYes: message(
		'fileExplorer.undo.yes',
		'Button of the undo question that takes the change back, as VS Code words it.',
	),
	unknownType: message(
		'fileExplorer.decorations.unknownType',
		'Accessible name and tooltip of the mark beside an Explorer row whose entry is neither a file nor a folder, such as a link to nothing.',
	),
	unresolved: message(
		'fileExplorer.root.unresolved',
		'Accessible name and tooltip of the error mark on the Explorer’s only row when the folder it browses cannot be listed, as VS Code words it; {reason} is one of the read failure reasons, in lowercase.',
	),
});
