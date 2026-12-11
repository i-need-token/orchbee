import type { IntlShape } from '@orchbee/i18n';

import type { FileChangeSide } from '../../file-overlay';
import type { TimelineOpenInput } from '../types/timeline';
import {
	localHistoryContentsTitle,
	localHistoryEntriesDiffTitle,
	localHistoryFileDiffTitle,
	type LocalHistoryVersion,
} from './local-history-titles';

/** How an entry opens, in which Workspace's overlay, and from which terminal's files. */
export interface LocalHistoryOpenOptions {
	readonly focus: boolean;
	readonly preview: boolean;
	/** The terminal whose files these are, by its Presentation; null for the Workspace's own. */
	readonly terminal: string | null;
	readonly workspaceId: string;
}

/** An entry as one side of a change. */
export function localHistorySide({
	entry,
	resource,
}: LocalHistoryVersion): Extract<FileChangeSide, { readonly kind: 'history' }> {
	return { entry: entry.id, kind: 'history', resource };
}

/** VS Code's Show Contents: an entry's contents, read-only. */
export function openLocalHistoryContents(
	intl: IntlShape,
	version: LocalHistoryVersion,
	options: LocalHistoryOpenOptions,
): TimelineOpenInput {
	return {
		...options,
		change: {
			kind: 'change',
			left: null,
			right: localHistorySide(version),
			title: localHistoryContentsTitle(intl, version),
		},
	};
}

/** VS Code's Compare with File: the diff of an entry and its file. */
export function openLocalHistoryFileDiff(
	intl: IntlShape,
	version: LocalHistoryVersion,
	options: LocalHistoryOpenOptions,
): TimelineOpenInput {
	return {
		...options,
		change: {
			kind: 'change',
			left: localHistorySide(version),
			right: { kind: 'file', resource: version.resource },
			title: localHistoryFileDiffTitle(intl, version),
		},
	};
}

/** The diff of two entries, as VS Code's Compare with Previous and Compare with Selected open it. */
export function openLocalHistoryEntriesDiff(
	intl: IntlShape,
	left: LocalHistoryVersion,
	right: LocalHistoryVersion,
	options: LocalHistoryOpenOptions,
): TimelineOpenInput {
	return {
		...options,
		change: {
			kind: 'change',
			left: localHistorySide(left),
			right: localHistorySide(right),
			title: localHistoryEntriesDiffTitle(intl, left, right),
		},
	};
}
