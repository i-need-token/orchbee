import type { ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';

import type { FileOverlayOpenFile } from '../../../file-overlay';
import type { FileWorkspaceSession } from '../../../file-session';
import type { VirtualTreeOpenEvent } from '../../../virtual-tree';
import type { TextSearchReplacement } from '../../model';
import type { TextSearchFileResult, TextSearchMatchRow } from '../../text-search';
import type { SearchTreeItem } from '../types/search-tree-item';

interface SearchOpen {
	/** Opens a file or a match as a preview that leaves the keys in the results. */
	readonly open: (item: SearchTreeItem) => void;
	/** Opens what the tree asks to open. */
	readonly onOpen: (event: VirtualTreeOpenEvent<string, SearchTreeItem>) => void;
}

/**
 * Where VS Code's Search view selects a match it opens: the match, or, while the rows show what
 * replaces it, as much of its first line as the replacement's length from its start.
 */
function selectionOf(match: TextSearchMatchRow, replacement: TextSearchReplacement | null) {
	const [startLine, startColumn, endLine, endColumn] = match.range;
	if (replacement !== null) {
		const replaced = replacement.textFor(match.matched, match.context);
		return {
			endColumn: startColumn + 1 + replaced.length,
			endLineNumber: startLine + 1,
			startColumn: startColumn + 1,
			startLineNumber: startLine + 1,
		};
	}
	return {
		endColumn: endColumn + 1,
		endLineNumber: endLine + 1,
		startColumn: startColumn + 1,
		startLineNumber: startLine + 1,
	};
}

/**
 * Opens a match the tree asks to open in the file overlay with the match selected, as VS Code's
 * Search view opens it in the editor: a click or Space as a preview that leaves the keys in the
 * results, a double click, Enter or a middle click pinned with the keys, and Open to the Side pinned
 * with the keys, since the overlay has one group. A file or folder row's open only expands it, which
 * the tree has done. `replacement` is what the rows show replaces each match; null while they show
 * none.
 */
export function useSearchOpen(
	openFile: FileOverlayOpenFile,
	scope: ActionScope,
	session: FileWorkspaceSession | null,
	replacement: TextSearchReplacement | null,
): SearchOpen {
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
			// The tree turned a click or a key into the open, so the view runs the Action itself.
			{ scope, source: 'programmatic' },
		);
	};
	const onOpen = useMemoizedFn((event: VirtualTreeOpenEvent<string, SearchTreeItem>) => {
		const item = event.row.element;
		if (item.kind !== 'match') return;
		openAt(
			item.file,
			item.match,
			event.sideBySide || !event.preserveFocus,
			!event.sideBySide && !event.pinned,
		);
	});
	// VS Code opens a file at its last match.
	const open = useMemoizedFn((item: SearchTreeItem) => {
		if (item.kind === 'match') openAt(item.file, item.match, false, true);
		else if (item.kind === 'file') openAt(item.file, item.file.matches.at(-1), false, true);
	});
	return { onOpen, open };
}
