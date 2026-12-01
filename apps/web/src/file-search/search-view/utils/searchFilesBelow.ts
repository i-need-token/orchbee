import type { TextSearchFileResult } from '../../text-search';
import type { SearchTreeFile, SearchTreeFolder } from '../types/search-tree-item';

/** The files of rows and of all rows below them, in the tree's order. */
export function* searchFilesBelow(
	items: readonly (SearchTreeFile | SearchTreeFolder)[],
): Generator<TextSearchFileResult> {
	for (const item of items) {
		if (item.kind === 'file') yield item.file;
		else yield* searchFilesBelow(item.children);
	}
}
