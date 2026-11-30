import { fileTimelineMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';

import { splitFileTabPath } from '../../file-overlay';
import type { FileResource, LocalHistoryEntry } from '../../file-session';

/** An entry of a file's local history. */
export interface LocalHistoryVersion {
	readonly entry: LocalHistoryEntry;
	readonly resource: FileResource;
}

const SOURCES: Readonly<Record<LocalHistoryEntry['source'], MessageDescriptor>> = {
	move: fileTimelineMessages.entryMoved,
	rename: fileTimelineMessages.entryRenamed,
	restore: fileTimelineMessages.entryRestored,
	save: fileTimelineMessages.entrySaved,
};

/** The name of a file, as its tab shows it. */
export function localHistoryFileName({ path }: FileResource): string {
	return splitFileTabPath(path).name;
}

/** What VS Code calls an entry: the name a person gave it, or how it came to be. */
export function localHistoryEntryLabel(intl: IntlShape, entry: LocalHistoryEntry): string {
	return entry.label ?? intl.formatMessage(SOURCES[entry.source]);
}

/** When an entry was made, as VS Code's local history writes it. */
export function localHistoryDate(
	intl: IntlShape,
	{ timestamp }: Pick<LocalHistoryEntry, 'timestamp'>,
): string {
	return intl.formatDate(timestamp, {
		day: 'numeric',
		hour: 'numeric',
		minute: 'numeric',
		month: 'long',
		year: 'numeric',
	});
}

/** The same in a title, where VS Code keeps a date's first slash from reading as a path's. */
function localHistoryTitleDate(intl: IntlShape, entry: LocalHistoryEntry): string {
	return localHistoryDate(intl, entry).replace('/', '-');
}

/** The title of a tab that shows an entry's contents. */
export function localHistoryContentsTitle(
	intl: IntlShape,
	{ entry, resource }: LocalHistoryVersion,
): string {
	return intl.formatMessage(fileTimelineMessages.entryContentsTitle, {
		date: localHistoryTitleDate(intl, entry),
		label: localHistoryEntryLabel(intl, entry),
		name: localHistoryFileName(resource),
	});
}

/** The title of a diff of an entry and its file. */
export function localHistoryFileDiffTitle(
	intl: IntlShape,
	{ entry, resource }: LocalHistoryVersion,
): string {
	return intl.formatMessage(fileTimelineMessages.compareFileTitle, {
		date: localHistoryTitleDate(intl, entry),
		label: localHistoryEntryLabel(intl, entry),
		name: localHistoryFileName(resource),
	});
}

/** The title of a diff of two entries. */
export function localHistoryEntriesDiffTitle(
	intl: IntlShape,
	left: LocalHistoryVersion,
	right: LocalHistoryVersion,
): string {
	return intl.formatMessage(fileTimelineMessages.compareEntriesTitle, {
		leftDate: localHistoryTitleDate(intl, left.entry),
		leftLabel: localHistoryEntryLabel(intl, left.entry),
		leftName: localHistoryFileName(left.resource),
		rightDate: localHistoryTitleDate(intl, right.entry),
		rightLabel: localHistoryEntryLabel(intl, right.entry),
		rightName: localHistoryFileName(right.resource),
	});
}
