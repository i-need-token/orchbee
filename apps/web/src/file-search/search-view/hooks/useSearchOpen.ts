import type { ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';

import type { FileOverlayOpenFile } from '../../../file-overlay';
import type { FileWorkspaceSession } from '../../../file-session';
import type { VirtualTreeOpenEvent } from '../../../virtual-tree';
import type { SearchTreeItem } from '../types/search-tree-item';

/**
 * Opens a match the tree asks to open in the file overlay with the match selected, as VS Code's
 * Search view opens it in the editor: a click or Space as a preview that leaves the keys in the
 * results, a double click, Enter or a middle click pinned with the keys, and Open to the Side pinned
 * with the keys, since the overlay has one group. A file or folder row's open only expands it, which
 * the tree has done.
 */
export function useSearchOpen(
	openFile: FileOverlayOpenFile,
	scope: ActionScope,
	session: FileWorkspaceSession | null,
): (event: VirtualTreeOpenEvent<string, SearchTreeItem>) => void {
	return useMemoizedFn((event: VirtualTreeOpenEvent<string, SearchTreeItem>) => {
		const item = event.row.element;
		if (session === null || item.kind !== 'match') return;
		const [startLine, startColumn, endLine, endColumn] = item.match.range;
		openFile(
			{
				focus: event.sideBySide || !event.preserveFocus,
				preview: !event.sideBySide && !event.pinned,
				resource: { key: item.file.key, path: item.file.path },
				selection: {
					endColumn: endColumn + 1,
					endLineNumber: endLine + 1,
					startColumn: startColumn + 1,
					startLineNumber: startLine + 1,
				},
				workspaceId: session.workspaceId,
			},
			// The tree turned a click or a key into the open, so the view runs the Action itself.
			{ scope, source: 'programmatic' },
		);
	});
}
