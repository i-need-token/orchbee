import type { ActionInvocation, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';

import type { FileOverlayOpenFile } from '../../../file-overlay';
import {
	filePathName,
	type FilePathRules,
	type FileResource,
	type FileWorkspaceSession,
} from '../../../file-session';
import type { VirtualTreeOpenEvent } from '../../../virtual-tree';
import type { TextSearchReplacement } from '../../model';
import type { TextSearchFileResult, TextSearchMatchRow } from '../../text-search';
import type { SearchTreeItem, SearchTreeMatch } from '../types/search-tree-item';
import { useDebouncedOpen } from './useDebouncedOpen';

interface SearchOpen {
	/** Opens the match Dismiss moved to as a preview that leaves the keys in the results. */
	readonly openDismissed: (item: SearchTreeMatch) => void;
	/** Opens the match Focus Next or Previous Search Result selected, as a preview with the keys. */
	readonly openMatch: (item: SearchTreeMatch) => void;
	/**
	 * Opens the row a replace moved to as a preview that leaves the keys in the results, as VS Code
	 * does after a row's Replace: a match in its replace preview, unless the active tab shows its file,
	 * and a file at its last match.
	 */
	readonly open: (item: SearchTreeItem) => void;
	/** Opens what the tree asks to open, only the first and the last row of a burst. */
	readonly onOpen: (event: VirtualTreeOpenEvent<string, SearchTreeItem>) => void;
	/** Opens a file pinned, with the keys and a cursor at each of its matches. */
	readonly openWithCursors: (file: TextSearchFileResult) => void;
}

interface SearchOpenOptions {
	/** The file the overlay's active tab shows; null for none. */
	readonly activeFile: FileResource | null;
	readonly openFile: FileOverlayOpenFile;
	/** What the rows show replaces each match; null while they show none. */
	readonly replacement: TextSearchReplacement | null;
	/** The Workspace's path rules, which name a file; null before the search told them. */
	readonly rules: FilePathRules | null;
	readonly scope: ActionScope;
	readonly session: FileWorkspaceSession | null;
}

/** Where VS Code's text editor goes for a match: its range, by 1-based lines and columns. */
function rangeOf(match: TextSearchMatchRow) {
	const [startLine, startColumn, endLine, endColumn] = match.range;
	return {
		endColumn: endColumn + 1,
		endLineNumber: endLine + 1,
		startColumn: startColumn + 1,
		startLineNumber: startLine + 1,
	};
}

/**
 * Where VS Code's Search view selects a match it opens: the match, or, while the rows show what
 * replaces it, as much of its first line as the replacement's length from its start.
 */
function selectionOf(match: TextSearchMatchRow, replacement: TextSearchReplacement | null) {
	const range = rangeOf(match);
	if (replacement === null) return range;
	const replaced = replacement.textFor(match.matched, match.context);
	return {
		...range,
		endColumn: range.startColumn + replaced.length,
		endLineNumber: range.startLineNumber,
	};
}

/**
 * Opens a match the tree asks to open in the file overlay, as VS Code's Search view opens it: a
 * click or Space as a preview that leaves the keys in the results, a double click, Enter or a middle
 * click pinned with the keys, and Open to the Side pinned with the keys, since the overlay has one
 * group. While the rows show what replaces each match, the match opens in its file's replace
 * preview, a diff of the file with its text as the replacements would leave it, its line in the
 * middle; otherwise the file opens with the match selected. A file or folder row's open only
 * expands it, which the tree has done.
 */
export function useSearchOpen({
	activeFile,
	openFile,
	replacement,
	rules,
	scope,
	session,
}: SearchOpenOptions): SearchOpen {
	const intl = useOrchbeeIntl();
	// The tree turned a click or a key into the open, so the view runs the Action itself.
	const invocation: ActionInvocation = { scope, source: 'programmatic' };
	const openAt = (
		file: TextSearchFileResult,
		match: TextSearchMatchRow | undefined,
		focus: boolean,
		preview: boolean,
	): void => {
		if (session === null) return;
		openFile(
			{
				focus,
				preview,
				resource: { key: file.key, path: file.path },
				...(match === undefined ? {} : { selection: selectionOf(match, replacement) }),
				workspaceId: session.workspaceId,
			},
			invocation,
		);
	};
	const openPreview = (
		file: TextSearchFileResult,
		match: TextSearchMatchRow,
		focus: boolean,
		preview: boolean,
	): void => {
		if (session === null) return;
		const resource = { key: file.key, path: file.path };
		const name = rules === null ? file.path : filePathName(file.path, rules);
		openFile(
			{
				change: {
					kind: 'change',
					left: { kind: 'file', resource },
					right: { kind: 'replace', resource },
					title: intl.formatMessage(fileSearchMessages.viewReplacePreviewTitle, { name }),
				},
				focus,
				preview,
				selection: rangeOf(match),
				workspaceId: session.workspaceId,
			},
			invocation,
		);
	};
	const openItem = (item: SearchTreeMatch, focus: boolean, preview: boolean): void => {
		if (replacement === null) openAt(item.file, item.match, focus, preview);
		else openPreview(item.file, item.match, focus, preview);
	};
	const onOpen = useDebouncedOpen((event: VirtualTreeOpenEvent<string, SearchTreeItem>) => {
		const item = event.row.element;
		if (item.kind !== 'match') return;
		openItem(item, event.sideBySide || !event.preserveFocus, !event.sideBySide && !event.pinned);
	});
	const openDismissed = useMemoizedFn((item: SearchTreeMatch) => openItem(item, false, true));
	const openMatch = useMemoizedFn((item: SearchTreeMatch) => openItem(item, true, true));
	const open = useMemoizedFn((item: SearchTreeItem) => {
		if (item.kind === 'file') {
			openAt(item.file, item.file.matches.at(-1), false, true);
		} else if (item.kind === 'match') {
			// VS Code's `hasToOpenFile`: the active editor's own file takes the match where it shows.
			if (activeFile?.key === item.file.key) openAt(item.file, item.match, false, true);
			else openPreview(item.file, item.match, false, true);
		}
	});
	const openWithCursors = useMemoizedFn((file: TextSearchFileResult) => {
		if (session === null) return;
		openFile(
			{
				cursors: file.matches.map(rangeOf),
				focus: true,
				preview: false,
				resource: { key: file.key, path: file.path },
				workspaceId: session.workspaceId,
			},
			invocation,
		);
	});
	return { onOpen, open, openDismissed, openMatch, openWithCursors };
}
