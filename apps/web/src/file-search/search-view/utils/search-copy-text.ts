import {
	compareTextSearchRows,
	type TextSearchFileResult,
	type TextSearchGroup,
	type TextSearchMatchRow,
} from '../../text-search';
import type { SearchTreeItem } from '../types/search-tree-item';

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

function filesText(files: readonly TextSearchFileResult[], lineBreak: string): string {
	return files.map((file) => fileText(file, lineBreak)).join(`${lineBreak}${lineBreak}`);
}

/** A row of the results as VS Code's Copy writes it, with `lineBreak` between its lines. */
export function searchRowText(
	item: Exclude<SearchTreeItem, { readonly kind: 'input' }>,
	lineBreak: string,
): string {
	switch (item.kind) {
		case 'group':
			return filesText(item.group.files, lineBreak);
		case 'file':
			return fileText(item.file, lineBreak);
		case 'match':
			return matchText(item.match, '');
	}
}

/** Every result as VS Code's Copy All writes them. */
export function searchResultsText(groups: readonly TextSearchGroup[], lineBreak: string): string {
	return filesText(
		groups.flatMap(({ files }) => files),
		lineBreak,
	);
}
