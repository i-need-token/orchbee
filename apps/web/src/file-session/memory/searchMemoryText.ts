import { filePathKey } from '../filePathKey';
import type { FileTextFile, FileTextMatch, FileTextQuery } from '../file-search-port';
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

/**
 * Searches the text files under the query's folders line by line, every file one result in path
 * order, with each matched line as its whole preview. It reads no globs or ignore files, which the
 * machine has none of, and finds no match across lines.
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
		for (const [line, text] of node.content.split('\n').entries()) {
			const lineRanges: FileTextMatch['ranges'][number][] = [];
			for (const match of text.matchAll(pattern)) {
				if (match[0].length === 0) continue;
				if (ranges === query.maxResults) {
					if (matches.length > 0 || lineRanges.length > 0) {
						if (lineRanges.length > 0) matches.push({ preview: text, ranges: lineRanges });
						found.push({ matches, path: node.path });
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
		if (matches.length > 0) found.push({ matches, path: node.path });
	}
	return { files: found, limitHit: false };
}
