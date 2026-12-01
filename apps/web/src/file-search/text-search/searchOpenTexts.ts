import {
	filePathKey,
	type FileContentVersion,
	type FilePathRules,
	type FileResult,
	type FileTextContextLine,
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

/** What a listener on a model is let go by. */
interface FileSearchModelListener {
	dispose(): void;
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
	getLineCount(): number;
	onDidChangeContent(listener: () => void): FileSearchModelListener;
	/** Calls `listener` while the model still holds its text. */
	onWillDispose(listener: () => void): FileSearchModelListener;
}

/** One edit of a text model: the range it replaces and the text that takes its place. */
interface FileSearchTextEdit {
	readonly range: FileSearchTextRange;
	readonly text: string | null;
}

/**
 * What a replace edits a model with, which Monaco's `ITextModel` offers: edits it pushes as one
 * step of the model's own undo, which its Undo and Redo take back and make again.
 */
export interface FileSearchEditableModel extends FileSearchTextModel {
	canUndo(): boolean;
	/** Returns to an earlier value as undo or redo returns to that edit. */
	getAlternativeVersionId(): number;
	/** The model's line ending, which text it takes in gets. */
	getEOL(): string;
	getOffsetAt(position: { readonly column: number; readonly lineNumber: number }): number;
	getValueInRange(range: FileSearchTextRange): string;
	pushEditOperations(
		beforeCursorState: null,
		editOperations: FileSearchTextEdit[],
		cursorStateComputer: () => null,
	): unknown;
	pushStackElement(): void;
	redo(): Promise<void> | void;
	undo(): Promise<void> | void;
}

/** The document an open tab saves its file with, which a replace saves its edits through. */
export interface FileSearchOpenDocument {
	/** The encoding the document read the file in and saves it in. */
	readonly encoding: string;
	readonly model: FileSearchEditableModel;
	/** The model holds edits the file does not. */
	readonly unsaved: boolean;
	/**
	 * Saves the model over the file as the tab's Save does: the version written, null when there was
	 * nothing to write, or why it could not.
	 */
	save(): Promise<FileResult<FileContentVersion | null>>;
}

/** A search's matches in an open text, as its editors highlight them. */
interface FileSearchHighlights {
	/** The one of the matches opened last, which stands out from the others; null for none. */
	readonly current: FileSearchTextRange | null;
	readonly matches: readonly FileSearchTextRange[];
	/** Called as the cursor of one of the editors leaves the current match. */
	readonly moved: () => void;
}

/**
 * A text open in the overlay, whose model holds it with the edits not saved yet: a file's, or a new
 * file's, which no file holds yet.
 */
export interface FileSearchOpenText {
	/** What saves the tab's file; null for a tab that cannot save it, as a read-only one. */
	readonly document: FileSearchOpenDocument | null;
	readonly model: FileSearchTextModel;
	/** The file's path; for a new file, the name its tab is numbered by. */
	readonly path: string;
	/** Highlights matches in the text's editors in place of those before; null for none. */
	highlight(highlights: FileSearchHighlights | null): void;
}

/** The texts of a Workspace's open tabs. */
export interface FileSearchOpenTexts {
	/**
	 * The paths of the files the tabs show and the names of the new files, in the row's order, shown
	 * yet or not, which Search only in Open Editors searches.
	 */
	files(): readonly string[];
	/** The texts now, in the row's order. */
	list(): readonly FileSearchOpenText[];
	/**
	 * The new files the tabs show, by the names they are numbered by, each with the words of its first
	 * line that name its tab; undefined without any.
	 */
	newFiles(): ReadonlyMap<string, string | undefined>;
	/** Calls `listener` after the list may have changed; the returned function stops following. */
	subscribe(listener: () => void): () => void;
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

/** The lines within `count` of the matches in `ranges`, which come in order, that none lies on. */
function contextOf(
	model: FileSearchTextModel,
	ranges: readonly FileSearchTextRange[],
	count: number,
): FileTextContextLine[] {
	if (count === 0) return [];
	const lines: FileTextContextLine[] = [];
	const last = model.getLineCount();
	let shown = 0;
	const show = (from: number, to: number): void => {
		for (let line = Math.max(from, shown + 1); line <= to; line += 1) {
			lines.push({ line: line - 1, text: model.getLineContent(line) });
			shown = line;
		}
	};
	for (const [index, range] of ranges.entries()) {
		show(range.startLineNumber - count, range.startLineNumber - 1);
		shown = Math.max(shown, range.endLineNumber);
		const next = ranges[index + 1]?.startLineNumber ?? last + 1;
		show(range.endLineNumber + 1, Math.min(range.endLineNumber + count, next - 1, last));
	}
	return lines;
}

/**
 * Searches the open tabs' models in memory, unsaved edits included, as VS Code's search service
 * searches its open editors before the disk: each file the query admits, up to the most results the
 * query takes in each, and none after one that reached it, with the lines around them the query asks
 * for. Whole words follow VS Code's default word separators, where rg reads `\b`.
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
	for (const { model, path } of texts) {
		const key = filePathKey(path, rules);
		if (keys.has(key) || !admits(path)) continue;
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
			const ranges = found.map(({ range }) => range);
			files.push({
				context: contextOf(model, ranges, query.context),
				matches: matchesOf(model, ranges, query.preview.charsPerLine),
				path,
			});
		}
		if (limitHit) return { files, keys, limitHit };
	}
	return { files, keys, limitHit: false };
}
