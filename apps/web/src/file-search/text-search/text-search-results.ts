import {
	filePathKey,
	type FilePathRules,
	type FileTextFile,
	type FileTextSpan,
} from '../../file-session';
import { textSearchRowPreview, type TextSearchRowPreview } from '../model';

/** One result row: a range a file matched, and the text its row shows. */
export interface TextSearchMatchRow {
	/**
	 * The match's preview as the search carried it, which a replacement that names parts of the match
	 * reads them from where its expression needs the text around the match, as VS Code's does.
	 */
	readonly context: string;
	/** Unique within its file. */
	readonly key: string;
	/**
	 * The whole lines the match lies in, which Copy copies: the first is the one its row shows part of
	 * and its accessible name quotes.
	 */
	readonly lines: readonly string[];
	/** The matched text as the preview carries it, its lines joined by line feeds. */
	readonly matched: string;
	readonly preview: TextSearchRowPreview;
	/** Where the match lies in the file: 0-based lines and UTF-16 columns, the end exclusive. */
	readonly range: FileTextSpan;
	/** Whether `matched` holds all of the match, which a preview cut within the match does not. */
	readonly whole: boolean;
}

export interface TextSearchFileResult {
	readonly key: string;
	readonly matches: readonly TextSearchMatchRow[];
	/** The file's path; for a new file, the name its tab is numbered by. */
	readonly path: string;
	/** The words of a new file's first line, which name its tab; undefined without any. */
	readonly words?: string | undefined;
}

/** The files found in one place: a folder the search searched, or open files outside them. */
export interface TextSearchGroup {
	readonly files: readonly TextSearchFileResult[];
	/** The folder searched; null for VS Code's Other files, the open files outside every folder. */
	readonly folder: string | null;
}

/** The text of a preview's span, its lines joined by line feeds, as VS Code's `fullMatchText`. */
function spanText(lines: readonly string[], span: FileTextSpan): string {
	const [startLine, startColumn, endLine, endColumn] = span;
	if (startLine === endLine) return (lines[startLine] ?? '').slice(startColumn, endColumn);
	return [
		(lines[startLine] ?? '').slice(startColumn),
		...lines.slice(startLine + 1, endLine),
		(lines[endLine] ?? '').slice(0, endColumn),
	].join('\n');
}

/** A file's results as its rows show them, one row for each range, each range once. */
export function textSearchFileResult(
	file: Pick<FileTextFile, 'matches' | 'path'>,
	rules: FilePathRules,
): TextSearchFileResult {
	const rows = new Map<string, TextSearchMatchRow>();
	for (const match of file.matches) {
		const lines = match.preview.split('\n');
		for (const range of match.ranges) {
			const key = range.source.join(':');
			if (rows.has(key)) continue;
			const [startLine, startColumn, endLine, endColumn] = range.source;
			const matched = spanText(lines, range.preview);
			rows.set(key, {
				context: match.preview,
				key,
				lines: lines.slice(range.preview[0], range.preview[2] + 1),
				matched,
				preview: textSearchRowPreview(lines, range),
				range: range.source,
				// A one-line preview stops a set length after the match's start; more lines show whole.
				whole: startLine !== endLine || matched.length === endColumn - startColumn,
			});
		}
	}
	return { key: filePathKey(file.path, rules), matches: [...rows.values()], path: file.path };
}

/** A row as VS Code's match names itself: where it lies in its file and the text it matched. */
export function textSearchRowId({ key, matched }: TextSearchMatchRow): string {
	return `${key} ${matched}`;
}

/** Where a row's match lies, by a text model's 1-based lines and columns. */
export function textSearchRange({ range }: TextSearchMatchRow): {
	readonly endColumn: number;
	readonly endLineNumber: number;
	readonly startColumn: number;
	readonly startLineNumber: number;
} {
	const [startLine, startColumn, endLine, endColumn] = range;
	return {
		endColumn: endColumn + 1,
		endLineNumber: endLine + 1,
		startColumn: startColumn + 1,
		startLineNumber: startLine + 1,
	};
}

/** A file of a search's results, or one of its matches, wherever the results hold it. */
export interface TextSearchPlace {
	/** The file's key. */
	readonly file: string;
	/** The match's row, as `textSearchRowId` names it; null for the file. */
	readonly row: string | null;
}

/** Some of a file's results, which a replace replaces or Dismiss takes out. */
export interface TextSearchTarget {
	readonly file: TextSearchFileResult;
	/** Its rows, in the file's order; null for all of them. */
	readonly rows: readonly TextSearchMatchRow[] | null;
}

/** Orders a file's rows by where they start in it. */
export function compareTextSearchRows(one: TextSearchMatchRow, other: TextSearchMatchRow): number {
	return one.range[0] - other.range[0] || one.range[1] - other.range[1];
}

/** Text as a model's lines give it, which the disk's search gives with their carriage returns. */
export function withoutCarriageReturns(text: string): string {
	return text.replaceAll('\r\n', '\n');
}

/** One file's results from two batches, in the order they came, each row once. */
export function joinedTextSearchResults(
	earlier: TextSearchFileResult,
	later: TextSearchFileResult,
): TextSearchFileResult {
	const keys = new Set(earlier.matches.map((row) => row.key));
	return {
		...earlier,
		matches: [...earlier.matches, ...later.matches.filter((row) => !keys.has(row.key))],
	};
}
