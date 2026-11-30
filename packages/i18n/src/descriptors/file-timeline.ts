import { defineMessages } from 'react-intl';

import { enUSFileTimelineMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSFileTimelineMessages);

/** The Explorer’s Timeline section and the local history it shows. */
export const fileTimelineMessages = defineMessages({
	allFiltered: message(
		'fileTimeline.message.allFiltered',
		'Shown in the Timeline section when every source is unchecked in its filter, as VS Code words it.',
	),
	compareEntriesTitle: message(
		'fileTimeline.compare.entries',
		'Title of a diff of two local history entries: each file’s name with, in parentheses, its entry’s name and date, as VS Code writes it.',
	),
	compareFileTitle: message(
		'fileTimeline.compare.file',
		'Title of a diff of a local history entry, with its name and date in parentheses, and its file as it is now, as VS Code writes it.',
	),
	compareSelected: message(
		'fileTimeline.actions.compareSelected',
		'Context menu command that compares the two selected timeline items’ versions of their files, the older one on the left, as VS Code names it.',
	),
	compareSelectedTitle: message(
		'fileTimeline.compare.selected',
		'Title of the diff Compare Selected opens: each file’s name with, in parentheses, its timeline item’s label, as VS Code writes it.',
	),
	compareWithFile: message(
		'fileTimeline.actions.compareWithFile',
		'Context menu command of a local history entry that opens a diff of the entry and the file as it is now, as VS Code names it.',
	),
	compareWithPrevious: message(
		'fileTimeline.actions.compareWithPrevious',
		'Context menu command of a local history entry that opens a diff of the entry before it and the entry, as VS Code names it.',
	),
	compareWithSelected: message(
		'fileTimeline.actions.compareWithSelected',
		'Context menu command of a local history entry that opens a diff of the entry chosen with Select for Compare and this one, as VS Code names it.',
	),
	deleteEntry: message(
		'fileTimeline.actions.deleteEntry',
		'Context menu command of local history entries that deletes them for good, as VS Code names it.',
	),
	entryContentsTitle: message(
		'fileTimeline.entry.contents',
		'Title of the tab that shows a local history entry’s contents: the file’s name with, in parentheses, the entry’s name and date, as VS Code writes it.',
	),
	entryMoved: message(
		'fileTimeline.entry.moved',
		'Name of the local history entry recorded when the file moved to another folder, as VS Code names it.',
	),
	entryRenamed: message(
		'fileTimeline.entry.renamed',
		'Name of the local history entry recorded when the file was renamed, as VS Code names it.',
	),
	entryRestored: message(
		'fileTimeline.entry.restored',
		'Name of the local history entry recorded when an entry’s contents were restored to the file, as VS Code names it.',
	),
	entrySaved: message(
		'fileTimeline.entry.saved',
		'Name of the local history entry recorded when the file was saved, as VS Code names it.',
	),
	filter: message(
		'fileTimeline.actions.filter',
		'Button in the Timeline section’s header whose menu checks which sources the timeline shows, as VS Code names it.',
	),
	findEntry: message(
		'fileTimeline.actions.findEntry',
		'Command in the Timeline section’s menu that picks a file with local history and then one of its entries to look at, as VS Code names it.',
	),
	findEntryCommand: message(
		'fileTimeline.actions.findEntryCommand',
		'Command in Action Search, in the category Local History, that picks a file with local history and then one of its entries to look at, as VS Code names it.',
	),
	findEntryEntry: message(
		'fileTimeline.findEntry.entry',
		'Placeholder of the picker of a file’s local history entries, as VS Code words it.',
	),
	findEntryFile: message(
		'fileTimeline.findEntry.file',
		'Placeholder of the picker of the files that have local history, as VS Code words it.',
	),
	loading: message(
		'fileTimeline.message.loading',
		'Shown in the Timeline section while the timeline of a file or folder loads.',
	),
	loadingMore: message(
		'fileTimeline.more.loading',
		'Last row of the timeline while the next page loads.',
	),
	loadingWorkspace: message(
		'fileTimeline.message.loadingWorkspace',
		'Shown in the Timeline section while the timeline of the whole Workspace loads.',
	),
	loadMore: message(
		'fileTimeline.more.load',
		'Last row of the timeline, which loads the next page, as VS Code words it.',
	),
	localHistory: message(
		'fileTimeline.sources.localHistory',
		'Name of the timeline’s source of local history entries, in its filter menu, as VS Code names it.',
	),
	moreActions: message(
		'fileTimeline.actions.more',
		'Button in the Timeline section’s header that opens the menu of its other commands, as VS Code names it.',
	),
	noFiltered: message(
		'fileTimeline.message.noFiltered',
		'Shown in the Timeline section when the sources left checked in its filter have nothing to show, as VS Code words it.',
	),
	noInformation: message(
		'fileTimeline.message.noInformation',
		'Shown in the Timeline section when no source has anything to show, as VS Code words it.',
	),
	noLocalHistory: message(
		'fileTimeline.message.noLocalHistory',
		'Shown in the Timeline section of a file about which no source has anything to show yet, as VS Code words it.',
	),
	noTarget: message(
		'fileTimeline.message.noTarget',
		'Shown in the Timeline section while no tab is open and no source has a timeline of the Workspace, as VS Code words it.',
	),
	pin: message(
		'fileTimeline.actions.pin',
		'Button in the Timeline section’s header that keeps the timeline shown now while the active tab changes, as VS Code names it.',
	),
	pinned: message(
		'fileTimeline.section.pinned',
		'What the Timeline section’s header says beside its title while the timeline is pinned: the name of the file or folder it is of, or Workspace.',
	),
	pinWorkspace: message(
		'fileTimeline.actions.pinWorkspace',
		'Command in the Timeline section’s menu that shows the timeline of the whole Workspace and keeps it while the active tab changes, as VS Code names it.',
	),
	questionCancel: message(
		'fileTimeline.question.cancel',
		'Button that closes a question of the timeline without doing anything.',
	),
	questionDelete: message(
		'fileTimeline.question.delete',
		'Button that deletes the local history entries the question asks about.',
	),
	questionDeleteDetail: message(
		'fileTimeline.question.deleteDetail',
		'Detail of the question whether to delete local history entries, as VS Code words it.',
	),
	questionDeleteEntries: message(
		'fileTimeline.question.deleteEntries',
		'Question before several local history entries are deleted, as VS Code words it; count is two or more.',
	),
	questionDeleteEntry: message(
		'fileTimeline.question.deleteEntry',
		'Question before one local history entry is deleted: the file’s name and the entry’s date, as VS Code words it.',
	),
	questionRestore: message(
		'fileTimeline.question.restore',
		'Question before a local history entry’s contents are written to its file, as VS Code words it.',
	),
	questionRestoreConfirm: message(
		'fileTimeline.question.restoreConfirm',
		'Button that restores the local history entry the question asks about.',
	),
	questionRestoreDetail: message(
		'fileTimeline.question.restoreDetail',
		'Detail of the question whether to restore a local history entry, as VS Code words it.',
	),
	refresh: message(
		'fileTimeline.actions.refresh',
		'Button in the Timeline section’s header that loads the timeline again, as VS Code names it.',
	),
	rename: message(
		'fileTimeline.actions.rename',
		'Context menu command of a local history entry that names it in its row, as VS Code names it.',
	),
	renameInput: message(
		'fileTimeline.item.renameInput',
		'Accessible name of the input that names a timeline item in its row, as VS Code words it.',
	),
	restore: message(
		'fileTimeline.actions.restore',
		'Context menu command of a local history entry, and the button in the title of a diff of one, that writes the entry’s contents to its file, as VS Code names it.',
	),
	restoreFailed: message(
		'fileTimeline.restore.failed',
		'Error when a local history entry’s contents could not be written to its file, with the machine’s reason.',
	),
	reveal: message(
		'fileTimeline.actions.reveal',
		'Context menu command of a local history entry that shows the file holding its contents in the computer’s file manager, as VS Code names it on Windows, macOS and Linux.',
	),
	section: message(
		'fileTimeline.section.label',
		'Accessible name of the Timeline section’s header, as VS Code words it: the section’s title.',
	),
	selectForCompare: message(
		'fileTimeline.actions.selectForCompare',
		'Context menu command of a local history entry that chooses it as the left side of a later Compare with Selected, as VS Code names it.',
	),
	showContents: message(
		'fileTimeline.actions.showContents',
		'Context menu command of a local history entry that opens its contents read-only, as VS Code names it.',
	),
	timeAgo: message(
		'fileTimeline.time.ago',
		'How long ago something happened, in short words: where Git’s details of a commit say when. The unit is now, second, minute, hour, day, week, month or year, and count how many of it.',
	),
	timeFull: message(
		'fileTimeline.time.full',
		'How long ago a timeline item happened, in full words, as a screen reader reads it. The unit is now, second, minute, hour, day, week, month or year, and count how many of it.',
	),
	timeFullAgo: message(
		'fileTimeline.time.fullAgo',
		'How long ago a timeline item happened, in full words, in its details. The unit is now, second, minute, hour, day, week, month or year, and count how many of it.',
	),
	timeFuture: message(
		'fileTimeline.time.future',
		'How far a timeline item’s time lies ahead, as when the machine’s clock is fast; time is as short words.',
	),
	timeShort: message(
		'fileTimeline.time.short',
		'How long ago a timeline item happened, in the shortest words, at its row’s end. The unit is now, second, minute, hour, day, week, month or year, and count how many of it.',
	),
	title: message(
		'fileTimeline.section.title',
		'Title of the Explorer’s Timeline section, and name of its list.',
	),
	unpin: message(
		'fileTimeline.actions.unpin',
		'Button in the Timeline section’s header that has the timeline follow the active tab again, as VS Code names it.',
	),
	withoutSourceControl: message(
		'fileTimeline.message.withoutSourceControl',
		'Adds to the sentence an empty Timeline section shows, given whole as message, that the Workspace holds no Git repository, as VS Code words it.',
	),
	workspace: message(
		'fileTimeline.section.workspace',
		'What the Timeline section’s header says beside its title while it shows the timeline of the whole Workspace.',
	),
});
