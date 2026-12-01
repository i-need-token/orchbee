import type { SearchTreeRow } from '../types/search-tree-item';

/** The rows right below a row: a folder's folders and files, or a file's matches. */
export function searchTreeChildren(row: SearchTreeRow): readonly SearchTreeRow[] {
	switch (row.kind) {
		case 'folder':
			return row.children;
		case 'file': {
			const { file } = row;
			return file.matches.map((match) => ({ file, kind: 'match', match }));
		}
		case 'match':
			return [];
	}
}
