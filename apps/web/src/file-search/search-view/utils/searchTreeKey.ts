import type { SearchTreeItem } from '../types/search-tree-item';

/** Unique across the tree: a match's key extends its file's, and no path holds a line break. */
export function searchTreeKey(item: SearchTreeItem): string {
	switch (item.kind) {
		case 'input':
			return 'input';
		case 'group':
			return item.group.folder === null ? 'other' : `folder:${item.group.folder}`;
		case 'file':
			return `file:${item.file.key}`;
		case 'match':
			return `match:${item.file.key}\n${item.match.key}`;
	}
}
