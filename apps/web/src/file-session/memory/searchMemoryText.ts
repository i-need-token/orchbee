import { filePathKey } from '../filePathKey';
import type {
	FileTextContextLine,
	FileTextFile,
	FileTextMatch,
	FileTextQuery,
} from '../file-search-port';
import type { MemoryFileSystem } from './MemoryFileSystem';

/** What a text search of the in-memory machine found, file by file, best order first. */
export interface MemoryTextFound {
	readonly files: readonly FileTextFile[];
	readonly limitHit: boolean;
}

function escapeRegExp(text: string): string {
	return text.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
}

/** The query's pattern as one expression, or null for one JavaScript cannot read. */
function expression(query: FileTextQuery): RegExp | null {
	const source = query.regex ? query.pattern : escapeRegExp(query.pattern);
	try {
		return new RegExp(
			query.wholeWord ? String.raw`\b(?:${source})\b` : source,
			query.caseSensitive ? 'gu' : 'giu',
		);
	} catch {
		return null;
	}
}

/** The lines within `count` of a matched one that no match lies on. */
function contextLines(
	lines: readonly string[],
	matches: readonly FileTextMatch[],
	count: number,
): FileTextContextLine[] {
	const matched = new Set(matches.flatMap(({ ranges }) => ranges.map(({ source }) => source[0])));
	return lines.flatMap((text, line) => {
		if (matched.has(line)) return [];
		for (let near = line - count; near <= line + count; near += 1) {
			if (matched.has(near)) return [{ line, text }];
		}
		return [];
	});
}

/**
 * Searches the text files under the query's folders line by line, every file one result in path
 * order, with each matched line as its whole preview and the lines around them the query asked for.
 * It reads no globs or ignore files, which the machine has none of, and finds no match across lines.
 */
export function searchMemoryText(
	files: MemoryFileSystem,
	query: FileTextQuery,
): MemoryTextFound | null {
	const pattern = expression(query);
	if (pattern === null) return null;
	const nodes = query.folders
		.flatMap((folder) => files.within(folder.path))
		.filter((node) => node.kind === 'file' && typeof node.content === 'string');
	nodes.sort((one, other) =>
		filePathKey(one.path, files.rules).localeCompare(filePathKey(other.path, files.rules)),
	);
	const found: FileTextFile[] = [];
	let ranges = 0;
	for (const node of nodes) {
		if (node.kind !== 'file' || typeof node.content !== 'string') continue;
		const matches: FileTextMatch[] = [];
		const lines = node.content.split('\n');
		const file = (): FileTextFile => ({
			context: contextLines(lines, matches, query.context),
			matches,
			path: node.path,
		});
		for (const [line, text] of lines.entries()) {
			const lineRanges: FileTextMatch['ranges'][number][] = [];
			for (const match of text.matchAll(pattern)) {
				if (match[0].length === 0) continue;
				if (ranges === query.maxResults) {
					if (matches.length > 0 || lineRanges.length > 0) {
						if (lineRanges.length > 0) matches.push({ preview: text, ranges: lineRanges });
						found.push(file());
					}
					return { files: found, limitHit: true };
				}
				const end = match.index + match[0].length;
				lineRanges.push({
					preview: [0, match.index, 0, end],
					source: [line, match.index, line, end],
				});
				ranges += 1;
			}
			if (lineRanges.length > 0) matches.push({ preview: text, ranges: lineRanges });
		}
		if (matches.length > 0) found.push(file());
	}
	return { files: found, limitHit: false };
}
