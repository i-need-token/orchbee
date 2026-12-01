import type { CodeEditorTextRange } from '../../../code-editor';
import {
	filePathKey,
	type FilePathRules,
	type FileTextFile,
	type FileTextSpan,
} from '../../../file-session';
import { compareSearchPaths } from '../../model';
import { textSearchFolderIndex } from '../../text-search';

/** The first lines of a search editor's results, in the interface's language. */
export interface SearchEditorTexts {
	readonly limitHit: string;
	readonly noResults: string;
	readonly summary: (results: number, files: number) => string;
}

/** A search editor's results as its text shows them, and where its matches lie in that text. */
interface SearchEditorResults {
	readonly ranges: readonly CodeEditorTextRange[];
	readonly text: string;
}

/** One matched range with the preview it came in. */
interface MatchedRange {
	readonly lines: readonly string[];
	readonly preview: FileTextSpan;
	readonly source: FileTextSpan;
}

/** One file's matches and the lines around them, in the file's order. */
interface MatchedFile {
	readonly context: Map<number, string>;
	readonly matches: Map<string, MatchedRange>;
	readonly path: string;
}

/** A search's results as they arrive: a file's may come in more than one batch. */
export class SearchEditorMatches {
	readonly #files = new Map<string, MatchedFile>();
	readonly #rules: FilePathRules;

	constructor(rules: FilePathRules) {
		this.#rules = rules;
	}

	add(files: readonly FileTextFile[]): void {
		for (const found of files) {
			const key = filePathKey(found.path, this.#rules);
			let file = this.#files.get(key);
			if (file === undefined) {
				file = { context: new Map(), matches: new Map(), path: found.path };
				this.#files.set(key, file);
			}
			for (const { line, text } of found.context) file.context.set(line, text);
			for (const match of found.matches) {
				const lines = match.preview.split('\n');
				for (const { preview, source } of match.ranges) {
					const range = source.join(':');
					if (!file.matches.has(range)) file.matches.set(range, { lines, preview, source });
				}
			}
		}
	}

	/** The files with matches, in the order the Search view lists them for a search of `folders`. */
	files(folders: readonly string[]): readonly MatchedFile[] {
		const { separator } = this.#rules;
		const place = (path: string): number => {
			const index = textSearchFolderIndex(path, folders, this.#rules);
			return index < 0 ? folders.length : index;
		};
		return [...this.#files.values()]
			.filter(({ matches }) => matches.size > 0)
			.sort(
				(one, other) =>
					place(one.path) - place(other.path) ||
					compareSearchPaths(one.path, other.path, separator),
			);
	}
}

/** A preview's line as a text model takes it, without the line break some previews end it in. */
function plainLine(line: string): string {
	return line.replace(/\r$/u, '');
}

/**
 * One file's lines: the line that names it, then each matched line after its number and a colon, and
 * the lines around the matches after theirs and a space, with an empty line where lines are left out
 * between them. A match's ranges count from the first of these lines.
 */
function fileLines(
	file: MatchedFile,
	label: string,
): { readonly lines: readonly string[]; readonly ranges: readonly CodeEditorTextRange[] } {
	const matches = [...file.matches.values()].sort(
		(one, other) => one.source[0] - other.source[0] || one.source[1] - other.source[1],
	);
	const context = [...file.context].sort(([one], [other]) => one - other);
	const width = String((matches.at(-1)?.source[2] ?? 0) + 1).length;
	const lines = [`${label}:`];
	const ranges: CodeEditorTextRange[] = [];
	const places = new Map<number, number>();
	let last: number | null = null;
	let nextContext = 0;
	for (const { lines: preview, preview: span, source } of matches) {
		const [startLine, startColumn, endLine, endColumn] = span;
		for (let index = startLine; index <= endLine; index += 1) {
			const text = plainLine(preview[index] ?? '');
			const line = source[0] + index - startLine;
			const prefix = `  ${String(line + 1).padStart(width)}: `;
			let place = places.get(line);
			if (place === undefined) {
				for (; nextContext < context.length; nextContext += 1) {
					const [around, aroundText] = context[nextContext] ?? [line, ''];
					if (around >= line) break;
					if (last !== null && around !== last + 1) lines.push('');
					lines.push(`  ${String(around + 1).padStart(width)}  ${plainLine(aroundText)}`);
					last = around;
				}
				place = lines.push(prefix + text);
				places.set(line, place);
				last = line;
			}
			ranges.push({
				endColumn: prefix.length + (index === endLine ? endColumn : text.length) + 1,
				endLineNumber: place,
				startColumn: prefix.length + (index === startLine ? startColumn : 0) + 1,
				startLineNumber: place,
			});
		}
	}
	for (const [around, text] of context.slice(nextContext)) {
		lines.push(`  ${around + 1}  ${plainLine(text)}`);
	}
	return { lines, ranges };
}

/**
 * A search's results as VS Code's search editor writes them: how many there are, then each file with
 * its matched lines and those around them, an empty line after each.
 */
export function searchEditorResults(
	files: readonly MatchedFile[],
	{
		label,
		limitHit,
		texts,
	}: {
		/** What a file's line calls it. */
		readonly label: (path: string) => string;
		/** The search stopped at the most results it takes. */
		readonly limitHit: boolean;
		readonly texts: SearchEditorTexts;
	},
): SearchEditorResults {
	let count = 0;
	for (const { matches } of files) count += matches.size;
	const lines = [count === 0 ? texts.noResults : texts.summary(count, files.length)];
	if (limitHit) lines.push(texts.limitHit);
	lines.push('');
	const ranges: CodeEditorTextRange[] = [];
	for (const file of files) {
		const above = lines.length;
		const result = fileLines(file, label(file.path));
		lines.push(...result.lines, '');
		for (const range of result.ranges) {
			ranges.push({
				...range,
				endLineNumber: range.endLineNumber + above,
				startLineNumber: range.startLineNumber + above,
			});
		}
	}
	return { ranges, text: lines.join('\n') };
}
