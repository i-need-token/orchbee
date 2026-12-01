import type { SearchTreeItem } from '../types/search-tree-item';

/**
 * Unique across the tree: a match's key extends its file's, and no path holds a line break. Each file
 * lies in the first folder searched that holds it, so no two rows stand for one folder.
 */
export function searchTreeKey(item: SearchTreeItem): string {
	switch (item.kind) {
		case 'input':
			return 'input';
		case 'folder':
			return item.path === null ? 'other' : `folder:${item.path}`;
		case 'file':
			return `file:${item.file.key}`;
		case 'match':
			return `match:${item.file.key}\n${item.match.key}`;
	}
}
