import type { FilePathRules } from '../../../file-session';
import {
	compareTextSearchRows,
	type TextSearchFileResult,
	type TextSearchGroup,
	type TextSearchMatchRow,
} from '../../text-search';
import type { SearchTreeRow } from '../types/search-tree-item';
import { searchFilesBelow } from './searchFilesBelow';
import { searchTreeItems } from './searchTreeItems';

/** A match as VS Code copies it: each line after its place, the first with its column. */
function matchText({ lines, range }: TextSearchMatchRow, indent: string): string {
	const [startLine, startColumn] = range;
	const places = lines.map((_, index) =>
		index === 0 ? `${startLine + 1},${startColumn + 1}` : `${startLine + 1 + index}`,
	);
	const width = Math.max(0, ...places.map((place) => place.length));
	return lines
		.map((line, index) => {
			const place = places[index] ?? '';
			return `${indent}${place}: ${' '.repeat(width - place.length)}${line.replace(/\r$/u, '')}`;
		})
		.join('\n');
}

function fileText({ matches, path }: TextSearchFileResult, lineBreak: string): string {
	const rows = [...matches].sort(compareTextSearchRows).map((match) => matchText(match, '  '));
	return `${path}${lineBreak}${rows.join(lineBreak)}`;
}

/**
 * Every result as VS Code's Copy All writes them, with `lineBreak` between their lines: the files in
 * the tree's order, whichever layout the results show.
 */
export function searchResultsText(
	groups: readonly TextSearchGroup[],
	lineBreak: string,
	rules: FilePathRules,
): string {
	return groups
		.flatMap((group) => [...searchFilesBelow(searchTreeItems([group], 'tree', rules))])
		.map((file) => fileText(file, lineBreak))
		.join(`${lineBreak}${lineBreak}`);
}

/** A row of the results as VS Code's Copy writes it, with `lineBreak` between its lines. */
export function searchRowText(
	item: SearchTreeRow,
	lineBreak: string,
	rules: FilePathRules,
): string {
	switch (item.kind) {
		case 'folder': {
			const files = [...searchFilesBelow(item.children)];
			return searchResultsText([{ files, folder: item.path }], lineBreak, rules);
		}
		case 'file':
			return fileText(item.file, lineBreak);
		case 'match':
			return matchText(item.match, '');
	}
}
