import { useOrchbeeIntl } from '@orchbee/i18n';
import { useMemo } from 'react';

import { FILE_DRAG, type FileDragFile } from '../../../file-drag';
import { filePathName, type FilePathRules } from '../../../file-session';
import type { VirtualTreeDragAndDrop } from '../../../virtual-tree';
import { isNewFilePath } from '../../model';
import { textSearchRange } from '../../text-search';
import type { SearchTreeItem } from '../types/search-tree-item';

/**
 * Dragging the results, as VS Code's Search view does: a file's row drags the file and a match's row
 * its file at the match, labelled with the file's name, or with how many rows the drag takes. A
 * folder's row starts no drag, nor does a new file's, which has no path to drop.
 */
export function useSearchDrag(
	rules: FilePathRules | null,
	workspaceId: string | null,
): VirtualTreeDragAndDrop<string, SearchTreeItem> | undefined {
	const intl = useOrchbeeIntl();
	return useMemo(() => {
		if (rules === null || workspaceId === null) return undefined;
		return {
			drag: (rows, { element: { kind } }) => {
				if (kind !== 'file' && kind !== 'match') return null;
				const files = new Map<string, FileDragFile>();
				let count = 0;
				for (const { element } of rows) {
					if (element.kind !== 'file' && element.kind !== 'match') continue;
					const { key, path } = element.file;
					if (isNewFilePath(path)) continue;
					count += 1;
					// A file opens once, at the first of its rows.
					if (files.has(key)) continue;
					files.set(
						key,
						element.kind === 'file'
							? { path }
							: { path, selection: textSearchRange(element.match) },
					);
				}
				const carried = [...files.values()];
				const [first] = carried;
				if (first === undefined) return null;
				return FILE_DRAG.carry(
					{ files: carried, paths: carried.map(({ path }) => path), rules, workspaceId },
					count === 1 ? filePathName(first.path, rules) : intl.formatNumber(count),
				);
			},
		};
	}, [intl, rules, workspaceId]);
}
