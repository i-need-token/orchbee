import type { ActionInvocation, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileOverlayOpenFile } from '../../../file-overlay';
import {
	filePathName,
	type FilePathRules,
	type FileResource,
	type FileWorkspaceSession,
} from '../../../file-session';
import type { VirtualTreeModel, VirtualTreeOpenEvent } from '../../../virtual-tree';
import { foundFileToOpen, isNewFilePath, type TextSearchReplacement } from '../../model';
import {
	textSearchRange,
	type FileTextSearch,
	type TextSearchFileResult,
	type TextSearchMatchRow,
} from '../../text-search';
import type { SearchTreeItem, SearchTreeMatch } from '../types/search-tree-item';
import { useDebouncedOpen } from './useDebouncedOpen';

interface SearchOpen {
	/** Opens the match Focus Next or Previous Search Result selected, as a preview with the keys. */
	readonly openMatch: (item: SearchTreeMatch) => void;
	/**
	 * Opens the match Dismiss or Open in Search View went to as a preview that leaves the keys where
	 * they are.
	 */
	readonly openUnfocused: (item: SearchTreeMatch) => void;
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
	/** The results' tree; null before there are any. */
	readonly model: VirtualTreeModel<string, SearchTreeItem> | null;
	readonly openFile: FileOverlayOpenFile;
	/** What the rows show replaces each match; null while they show none. */
	readonly replacement: TextSearchReplacement | null;
	/** The Workspace's path rules, which name a file; null before the search told them. */
	readonly rules: FilePathRules | null;
	readonly scope: ActionScope;
	/** The search, which hears which match opened last. */
	readonly search: FileTextSearch | null;
	readonly session: FileWorkspaceSession | null;
}

/**
 * Where VS Code's Search view selects a match it opens: the match, or, while the rows show what
 * replaces it, as much of its first line as the replacement's length from its start.
 */
function selectionOf(match: TextSearchMatchRow, replacement: TextSearchReplacement | null) {
	const range = textSearchRange(match);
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
 * expands it, which the tree has done. While several rows are selected, a match that takes the focus
 * opens too, as a preview that leaves the keys in the results.
 */
export function useSearchOpen({
	activeFile,
	model,
	openFile,
	replacement,
	rules,
	scope,
	search,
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
				...foundFileToOpen({ key: file.key, path: file.path }),
				focus,
				preview,
				...(match === undefined ? {} : { selection: selectionOf(match, replacement) }),
				terminal: session.terminal,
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
		// A new file has no text on the disk for a preview to leave as it is.
		if (isNewFilePath(file.path)) {
			openAt(file, match, focus, preview);
			return;
		}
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
				selection: textSearchRange(match),
				terminal: session.terminal,
				workspaceId: session.workspaceId,
			},
			invocation,
		);
	};
	const show = (item: SearchTreeMatch, focus: boolean, preview: boolean): void => {
		if (replacement === null) openAt(item.file, item.match, focus, preview);
		else openPreview(item.file, item.match, focus, preview);
	};
	const openItem = (item: SearchTreeMatch, focus: boolean, preview: boolean): void => {
		search?.opened(item.file, item.match);
		show(item, focus, preview);
	};
	const onOpen = useDebouncedOpen((event: VirtualTreeOpenEvent<string, SearchTreeItem>) => {
		const item = event.row.element;
		if (item.kind !== 'match') return;
		openItem(item, event.sideBySide || !event.preserveFocus, !event.sideBySide && !event.pinned);
	});
	// VS Code's results open a match the focus moves to while more than one row is selected.
	const openFocused = useDebouncedOpen<VirtualTreeModel<string, SearchTreeItem>>((tree) => {
		const index = tree.focus === null || tree.selection.size < 2 ? -1 : tree.indexOf(tree.focus);
		const item = index < 0 ? null : tree.rowAt(index).element;
		if (item?.kind === 'match') show(item, false, true);
	});
	React.useEffect(
		() =>
			model?.subscribe(({ kind }) => {
				if (kind === 'focus') openFocused(model);
			}),
		[model, openFocused],
	);
	const openMatch = useMemoizedFn((item: SearchTreeMatch) => openItem(item, true, true));
	const openUnfocused = useMemoizedFn((item: SearchTreeMatch) => openItem(item, false, true));
	const open = useMemoizedFn((item: SearchTreeItem) => {
		if (item.kind === 'file') {
			openAt(item.file, item.file.matches.at(-1), false, true);
		} else if (item.kind === 'match') {
			search?.opened(item.file, item.match);
			// VS Code's `hasToOpenFile`: the active editor's own file takes the match where it shows.
			if (activeFile?.key === item.file.key) openAt(item.file, item.match, false, true);
			else openPreview(item.file, item.match, false, true);
		}
	});
	const openWithCursors = useMemoizedFn((file: TextSearchFileResult) => {
		if (session === null) return;
		openFile(
			{
				...foundFileToOpen({ key: file.key, path: file.path }),
				cursors: file.matches.map(textSearchRange),
				focus: true,
				preview: false,
				terminal: session.terminal,
				workspaceId: session.workspaceId,
			},
			invocation,
		);
	});
	return { onOpen, open, openMatch, openUnfocused, openWithCursors };
}
