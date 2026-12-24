export const enUSFileExplorerMessages = {
	'fileExplorer.actions.addToConversation': 'Add to Conversation',
	'fileExplorer.actions.collapse': 'Collapse Folders in Explorer',
	'fileExplorer.actions.compareSelected': 'Compare Selected',
	'fileExplorer.actions.compareWithSelected': 'Compare with Selected',
	'fileExplorer.actions.copy': 'Copy',
	'fileExplorer.actions.copyPath': 'Copy Path',
	'fileExplorer.actions.copyRelativePath': 'Copy Relative Path',
	'fileExplorer.actions.cut': 'Cut',
	'fileExplorer.actions.delete': 'Delete',
	'fileExplorer.actions.deletePermanently': 'Delete Permanently',
	'fileExplorer.actions.download': 'Download…',
	'fileExplorer.actions.findInFolder': 'Find in Folder…',
	'fileExplorer.actions.insertPaths': 'Insert Path into Terminal',
	'fileExplorer.actions.newFile': 'New File…',
	'fileExplorer.actions.newFolder': 'New Folder…',
	'fileExplorer.actions.openContainingFolder': 'Open Containing Folder',
	'fileExplorer.actions.openInTerminal': 'Open in Integrated Terminal',
	'fileExplorer.actions.openTimeline': 'Open Timeline',
	'fileExplorer.actions.openToSide': 'Open to the Side',
	'fileExplorer.actions.openWith': 'Open With…',
	'fileExplorer.actions.paste': 'Paste',
	'fileExplorer.actions.redo': 'Redo',
	'fileExplorer.actions.refresh': 'Refresh Explorer',
	'fileExplorer.actions.rename': 'Rename…',
	'fileExplorer.actions.revealInOS':
		'{system, select, windows {Reveal in File Explorer} macos {Reveal in Finder} other {Open Containing Folder}}',
	'fileExplorer.actions.selectForCompare': 'Select for Compare',
	'fileExplorer.actions.undo': 'Undo',
	'fileExplorer.copy.failed': 'Unable to copy “{name}” ({reason})',
	'fileExplorer.create.failed': 'Unable to create “{name}” ({reason})',
	'fileExplorer.create.retry': 'Retry',
	'fileExplorer.decorations.containsEmphasizedItems': 'Contains emphasized items',
	'fileExplorer.decorations.symbolicLink': 'Symbolic Link',
	'fileExplorer.decorations.unknownType': 'Unknown File Type',
	'fileExplorer.delete.confirm': 'Delete',
	'fileExplorer.delete.continue': 'Continue',
	'fileExplorer.delete.failed': 'Unable to delete “{name}” ({reason})',
	'fileExplorer.delete.moveToTrash':
		'{os, select, windows {Move to Recycle Bin} other {Move to Trash}}',
	'fileExplorer.delete.permanentlyQuestion':
		'{shape, select, mixed {Are you sure you want to permanently delete the following {count} files/directories and their contents?} folders {Are you sure you want to permanently delete the following {count} directories and their contents?} files {Are you sure you want to permanently delete the following {count} files?} folder {Are you sure you want to permanently delete “{name}” and its contents?} other {Are you sure you want to permanently delete “{name}”?}}',
	'fileExplorer.delete.question':
		'{shape, select, mixed {Are you sure you want to delete the following {count} files/directories and their contents?} folders {Are you sure you want to delete the following {count} directories and their contents?} files {Are you sure you want to delete the following {count} files?} folder {Are you sure you want to delete “{name}” and its contents?} other {Are you sure you want to delete “{name}”?}}',
	'fileExplorer.delete.readOnly':
		'{shape, select, several {You are deleting files that are configured to be read-only. Do you want to continue?} folder {You are deleting a folder {name} that is configured to be read-only. Do you want to continue?} other {You are deleting a file {name} that is configured to be read-only. Do you want to continue?}}',
	'fileExplorer.delete.readOnlyDetail':
		'The read-only protection will be overridden if you continue.',
	'fileExplorer.delete.restoreFromTrash':
		'{os, select, windows {{count, plural, =1 {You can restore this file from the Recycle Bin.} other {You can restore these files from the Recycle Bin.}}} other {{count, plural, =1 {You can restore this file from the Trash.} other {You can restore these files from the Trash.}}}}',
	'fileExplorer.delete.restoreWithUndo':
		'{count, plural, =1 {You can restore this file using the Undo command.} other {You can restore these files using the Undo command.}}',
	'fileExplorer.delete.retry': 'Retry',
	'fileExplorer.delete.trashFailed':
		'{os, select, windows {Failed to delete using the Recycle Bin. Do you want to permanently delete instead?} other {Failed to delete using the Trash. Do you want to permanently delete instead?}}',
	'fileExplorer.delete.trashFailedConfirm': 'Delete Permanently',
	'fileExplorer.delete.unsaved':
		'{shape, select, several {You are deleting files with unsaved changes. Do you want to continue?} folder {{count, plural, =1 {You are deleting a folder {name} with unsaved changes in 1 file. Do you want to continue?} other {You are deleting a folder {name} with unsaved changes in # files. Do you want to continue?}}} other {You are deleting {name} with unsaved changes. Do you want to continue?}}',
	'fileExplorer.delete.unsavedDetail': 'Your changes will be lost if you don’t save them.',
	'fileExplorer.empty.noDirectory': 'No directory configured.',
	'fileExplorer.download.confirm': 'Download',
	'fileExplorer.download.failed': 'Unable to download “{name}” ({reason})',
	'fileExplorer.download.leftOut':
		'{count, plural, =1 {“{name}” in “{folder}” was not downloaded.} other {# items in “{folder}” were not downloaded, among them “{name}”.}}',
	'fileExplorer.download.title': 'Choose Where to Download',
	'fileExplorer.find.folderMatches':
		'{count, plural, =1 {Directory contains 1 match} other {Directory contains # matches}}',
	'fileExplorer.find.subset':
		'The result set only contains a subset of all matches. Be more specific in your search to narrow down the results.',
	'fileExplorer.folder.unreadable': 'Unable to read the folder {name} ({reason})',
	'fileExplorer.import.foldersConfirm': '{count, plural, =1 {Copy Folder} other {Copy Folders}}',
	'fileExplorer.import.foldersQuestion':
		'{count, plural, =1 {Are you sure you want to copy “{name}”?} other {Are you sure you want to copy folders?}}',
	'fileExplorer.import.unreadable':
		'{count, plural, =1 {The dropped file could not be accessed for import.} other {Some or all of the dropped files could not be accessed for import.}}',
	'fileExplorer.leave.confirm': 'Leave',
	'fileExplorer.leave.inProgress': '“{label}” is in progress.',
	'fileExplorer.leave.question': 'Are you sure you want to leave?',
	'fileExplorer.merge.confirm': 'Merge',
	'fileExplorer.merge.detail':
		'Merging combines the contents of the folders and replaces files with the same name. This action is irreversible!',
	'fileExplorer.merge.question':
		'{count, plural, =1 {A folder with the name “{name}” already exists in the destination folder. Do you want to merge or replace it?} other {The following # files and/or folders already exist in the destination folder. Do you want to merge or replace them?}}',
	'fileExplorer.move.confirm': 'Move',
	'fileExplorer.move.failed': 'Unable to move “{name}” ({reason})',
	'fileExplorer.move.question':
		'{count, plural, =1 {Are you sure you want to move “{name}” into “{folder}”?} other {Are you sure you want to move the following # files into “{folder}”?}}',
	'fileExplorer.mutationFailure.busy': 'it is in use by another program',
	'fileExplorer.mutationFailure.diskFull': 'the disk is full',
	'fileExplorer.mutationFailure.exists': 'a file or folder with that name already exists',
	'fileExplorer.mutationFailure.expired': 'what it needs is no longer kept',
	'fileExplorer.mutationFailure.intoItself': 'it would be copied onto or into itself',
	'fileExplorer.mutationFailure.invalidName': 'the name is not valid',
	'fileExplorer.mutationFailure.outsideScope': 'it is outside the folders Orchbee may change here',
	'fileExplorer.mutationFailure.readOnly': 'it is read-only',
	'fileExplorer.mutationFailure.replacesItsFolder': 'it would replace the folder it is in',
	'fileExplorer.mutationFailure.timeout': 'the machine took too long to respond',
	'fileExplorer.mutationFailure.tooManyFiles': 'there are too many files',
	'fileExplorer.mutationFailure.trash': 'the trash did not take it',
	'fileExplorer.name.empty': 'A file or folder name must be provided.',
	'fileExplorer.name.exists':
		'A file or folder <b>{name}</b> already exists at this location. Please choose a different name.',
	'fileExplorer.name.invalid':
		'The name <b>{name}</b> is not valid as a file or folder name. Please choose a different name.',
	'fileExplorer.name.slash': 'A file or folder name cannot start with a slash.',
	'fileExplorer.name.whitespace': 'Leading or trailing whitespace detected in file or folder name.',
	'fileExplorer.nameInput.label': 'Type file name. Press Enter to confirm or Escape to cancel.',
	'fileExplorer.paste.ancestor': 'File to paste is an ancestor of the destination folder',
	'fileExplorer.paste.confirm': 'Paste',
	'fileExplorer.paste.failed': 'Unable to paste “{name}” ({reason})',
	'fileExplorer.paste.question':
		'{count, plural, =1 {Are you sure you want to paste “{name}”?} other {Are you sure you want to paste the following # items?}}',
	'fileExplorer.progress.copying':
		'{shape, select, folders {Copying {count} folders} files {Copying {count} files} other {Copying {count} files and folders}}',
	'fileExplorer.progress.downloading': 'Downloading {name}',
	'fileExplorer.progress.importing':
		'{count, plural, =1 {Copying {name}} other {Copying # resources}}',
	'fileExplorer.progress.label': 'Loading folders',
	'fileExplorer.progress.moving':
		'{shape, select, folders {Moving {count} folders} files {Moving {count} files} other {Moving {count} files and folders}}',
	'fileExplorer.progress.pasting': '{count, plural, =1 {Copying {name}} other {Copying # files}}',
	'fileExplorer.question.cancel': 'Cancel',
	'fileExplorer.question.doNotAskAgain': 'Do not ask me again',
	'fileExplorer.question.irreversible': 'This action is irreversible!',
	'fileExplorer.question.moreFiles':
		'{count, plural, =1 {…1 additional file not shown} other {…# additional files not shown}}',
	'fileExplorer.readFailure.disconnected': 'the machine is disconnected',
	'fileExplorer.readFailure.failed': 'an unexpected error occurred',
	'fileExplorer.readFailure.notDirectory': 'it is not a folder',
	'fileExplorer.readFailure.notFound': 'it does not exist',
	'fileExplorer.readFailure.permissionDenied': 'permission denied',
	'fileExplorer.readFailure.timeout': 'the folder took too long to respond',
	'fileExplorer.readFailure.unavailable': 'files on this machine are unavailable',
	'fileExplorer.readFailure.unsupportedLocation': 'this kind of location is not supported',
	'fileExplorer.redo.failed': 'Unable to redo “{label}” ({reason})',
	'fileExplorer.rename.failed': 'Unable to rename “{name}” ({reason})',
	'fileExplorer.replace.confirm': 'Replace',
	'fileExplorer.replace.question':
		'{count, plural, =1 {A file or folder with the name “{name}” already exists in the destination folder. Do you want to replace it?} other {The following # files and/or folders already exist in the destination folder. Do you want to replace them?}}',
	'fileExplorer.root.unresolved': 'Unable to resolve workspace folder ({reason})',
	'fileExplorer.running.download': 'Download {name}',
	'fileExplorer.section.folders': 'Folders',
	'fileExplorer.section.label': 'Explorer Section: {name}',
	'fileExplorer.tree.label': 'Files Explorer',
	'fileExplorer.undo.copy':
		'{shape, select, one {Copy {name}} folders {Copy {count} folders} files {Copy {count} files} other {Copy {count} files and folders}}',
	'fileExplorer.undo.create': 'Create {name}',
	'fileExplorer.undo.delete': '{count, plural, =1 {Delete {name}} other {Delete # files}}',
	'fileExplorer.undo.failed': 'Unable to undo “{label}” ({reason})',
	'fileExplorer.undo.import': '{count, plural, =1 {Import {name}} other {Import # resources}}',
	'fileExplorer.undo.move': '{count, plural, =1 {Move {name}} other {Move # files}}',
	'fileExplorer.undo.moveItems':
		'{shape, select, one {Move {name}} folders {Move {count} folders} files {Move {count} files} other {Move {count} files and folders}}',
	'fileExplorer.undo.no': 'No',
	'fileExplorer.undo.paste': '{count, plural, =1 {Paste {name}} other {Paste # files}}',
	'fileExplorer.undo.question': 'Would you like to undo “{label}”?',
	'fileExplorer.undo.rename': 'Rename {from} to {to}',
	'fileExplorer.undo.yes': 'Yes',
} as const;

export type FileExplorerMessageId = keyof typeof enUSFileExplorerMessages;
