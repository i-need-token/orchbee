import {
	filePathKey,
	type FilePathRules,
	type FileResource,
	type FileTextFile,
	type FileTextMatch,
	type FileTextQuery,
	type FileTextSpan,
} from '../../file-session';
import { previewTextMatch } from '../model';

/** VS Code's default `editor.wordSeparators`, which its in-memory search reads whole words by. */
const WORD_SEPARATORS = '`~!@#$%^&*()-=+[{]}\\|;:\'",.<>/?';

/** A range of a text model by its 1-based lines and columns, as Monaco's. */
interface FileSearchTextRange {
	readonly endColumn: number;
	readonly endLineNumber: number;
	readonly startColumn: number;
	readonly startLineNumber: number;
}

/** What the search reads of an open tab's text model, which Monaco's `ITextModel` offers. */
interface FileSearchTextModel {
	findMatches(
		searchString: string,
		searchOnlyEditableRange: boolean,
		isRegex: boolean,
		matchCase: boolean,
		wordSeparators: string | null,
		captureMatches: boolean,
		limitResultCount?: number,
	): readonly { readonly range: FileSearchTextRange }[];
	getLineContent(lineNumber: number): string;
}

/** A text file open in the overlay, whose model holds its text with the edits not saved yet. */
export interface FileSearchOpenText {
	readonly model: FileSearchTextModel;
	readonly resource: FileResource;
}

/** What the open tabs gave a search: their results, and the files whose disk results they replace. */
interface OpenTextResults {
	readonly files: readonly FileTextFile[];
	/** Every open file the search admitted, matched or not, by key. */
	readonly keys: ReadonlySet<string>;
	readonly limitHit: boolean;
}

/** The matches of one model, in runs that start on the line the run before ended on. */
function matchesOf(
	model: FileSearchTextModel,
	ranges: readonly FileSearchTextRange[],
	charsPerLine: number,
): FileTextMatch[] {
	const runs: FileSearchTextRange[][] = [];
	let previousEnd = -1;
	for (const range of ranges) {
		const run = runs.at(-1);
		if (run === undefined || range.startLineNumber !== previousEnd) runs.push([range]);
		else run.push(range);
		previousEnd = range.endLineNumber;
	}
	return runs.map((run) => {
		const firstLine = run[0]?.startLineNumber ?? 1;
		const lastLine = run.at(-1)?.endLineNumber ?? firstLine;
		const lines: string[] = [];
		for (let line = firstLine; line <= lastLine; line += 1) lines.push(model.getLineContent(line));
		const spans = run.map(
			(range): FileTextSpan => [
				range.startLineNumber - 1,
				range.startColumn - 1,
				range.endLineNumber - 1,
				range.endColumn - 1,
			],
		);
		return previewTextMatch(lines, spans, charsPerLine);
	});
}

/**
 * Searches the open tabs' models in memory, unsaved edits included, as VS Code's search service
 * searches its open editors before the disk: each file the query admits, up to the most results the
 * query takes in each, and none after one that reached it. Whole words follow VS Code's default word
 * separators, where rg reads `\b`.
 */
export function searchOpenTexts(
	texts: readonly FileSearchOpenText[],
	query: FileTextQuery,
	admits: (path: string) => boolean,
	rules: FilePathRules,
): OpenTextResults {
	const files: FileTextFile[] = [];
	const keys = new Set<string>();
	const asked = query.maxResults + 1;
	for (const { model, resource } of texts) {
		const key = filePathKey(resource.path, rules);
		if (keys.has(key) || !admits(resource.path)) continue;
		keys.add(key);
		let found = model.findMatches(
			query.pattern,
			false,
			query.regex,
			query.caseSensitive,
			query.wholeWord ? WORD_SEPARATORS : null,
			false,
			asked,
		);
		const limitHit = found.length >= asked;
		if (limitHit) found = found.slice(0, asked - 1);
		if (found.length > 0) {
			files.push({
				matches: matchesOf(
					model,
					found.map(({ range }) => range),
					query.preview.charsPerLine,
				),
				path: resource.path,
			});
		}
		if (limitHit) return { files, keys, limitHit };
	}
	return { files, keys, limitHit: false };
}
