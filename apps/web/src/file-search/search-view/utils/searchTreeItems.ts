import {
	fileFolders,
	fileNameComparer,
	type FileFolderEntries,
	type FilePathRules,
} from '../../../file-session';
import type { TextSearchFileResult, TextSearchGroup } from '../../text-search';
import type {
	SearchResultsLayout,
	SearchTreeFile,
	SearchTreeFolder,
} from '../types/search-tree-item';

type SearchTreeFolderRow = SearchTreeFile | SearchTreeFolder;

const compareNames = fileNameComparer();

/** A folder's rows in the tree: its folders, then its files. */
function entryItems({
	files,
	folders,
}: FileFolderEntries<TextSearchFileResult>): SearchTreeFolderRow[] {
	return [
		...folders.map(
			(folder): SearchTreeFolder => ({
				children: entryItems(folder),
				described: false,
				kind: 'folder',
				names: folder.names,
				path: folder.path,
			}),
		),
		...files.map(({ file }): SearchTreeFile => ({ described: false, file, kind: 'file' })),
	];
}

function groupItem(
	{ files, folder }: TextSearchGroup,
	layout: SearchResultsLayout,
	rules: FilePathRules,
): SearchTreeFolder {
	const children =
		layout === 'tree' && folder !== null
			? entryItems(
					fileFolders(folder, files, {
						compareNames,
						pathOf: ({ path }) => path,
						separator: rules.separator,
					}),
				)
			: files.map((file): SearchTreeFile => ({ described: true, file, kind: 'file' }));
	return { children, described: layout === 'list', kind: 'folder', names: null, path: folder };
}

/**
 * VS Code's results tree: what the one place the results lie in holds, or a row for each folder
 * searched and for Other files when they lie in more than one. A folder searched holds its files, in
 * the list all of them and in the tree those right in it, after the folders that hold the others,
 * where a folder that holds nothing but one other joins it in one compact row. Other files stay a list.
 */
export function searchTreeItems(
	groups: readonly TextSearchGroup[],
	layout: SearchResultsLayout,
	rules: FilePathRules,
): readonly SearchTreeFolderRow[] {
	const items = groups.map((group) => groupItem(group, layout, rules));
	const [only] = items;
	return items.length === 1 && only !== undefined ? only.children : items;
}
