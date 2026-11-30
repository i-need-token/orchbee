import {
	filePathKey,
	type FileError,
	type FilePathRules,
	type FileTextMatch,
	type FileTextQuery,
	type FileTextSpan,
} from '../../file-session';
import {
	applyTextEdits,
	previewTextMatch,
	textLineStarts,
	textOffsetPosition,
	textSpanOffsets,
	withLineEnding,
	type TextSearchEdit,
	type TextSearchReplacement,
} from '../model';
import { searchOpenTexts, type FileSearchOpenText } from './searchOpenTexts';
import { eachFewAtOnce, writeRequestId, type TextSearchFiles } from './text-search-files';
import {
	textSearchFileResult,
	type TextSearchFileResult,
	type TextSearchMatchRow,
} from './text-search-results';
import type { TextReplacement, TextSearchFileChange } from './TextSearchReplaceUndo';

/** One file a replace replaces in: the rows to replace, or all its matches. */
export interface TextSearchReplaceTarget {
	readonly file: TextSearchFileResult;
	/** The rows to replace, in the file's order; null for all of its matches, as Replace All does. */
	readonly rows: readonly TextSearchMatchRow[] | null;
}

/** How a replace in one file ended. */
export type TextSearchFileReplace =
	/** The file no longer holds what the search found there, so nothing was replaced. */
	| { readonly kind: 'changed'; readonly path: string }
	| { readonly error: FileError; readonly kind: 'failed'; readonly path: string }
	| {
			readonly change: TextSearchFileChange;
			readonly kind: 'replaced';
			readonly occurrences: number;
			readonly path: string;
			/** The rows the file keeps, where the replacements moved them; empty for a whole file. */
			readonly rows: readonly TextSearchMatchRow[];
			/** Why the tab could not save the replacements, which it keeps unsaved; null once saved. */
			readonly unsaved: FileError | null;
	  };

interface TextSearchReplaceRequest {
	readonly files: TextSearchFiles;
	/** The open tabs' text, which a replace edits and saves in place of the files on disk. */
	readonly openTexts: readonly FileSearchOpenText[];
	/** The query the results came from, which finds an open tab's matches as they are now. */
	readonly query: FileTextQuery;
	readonly replacement: TextSearchReplacement;
	readonly rules: FilePathRules;
	readonly signal: AbortSignal;
	readonly targets: readonly TextSearchReplaceTarget[];
}

/** U+FFFD, what the decoder put where the file's bytes were not text in its encoding. */
const REPLACEMENT_CHARACTER = '\uFFFD';
const UNDECODABLE: FileError = { code: 'failed' };
const READ_ONLY: FileError = { code: 'read-only' };

function byPlace(one: TextSearchMatchRow, other: TextSearchMatchRow): number {
	return one.range[0] - other.range[0] || one.range[1] - other.range[1];
}

/** An open tab's matches as its model holds them now, as VS Code's file match follows its model. */
function currentRows(
	text: FileSearchOpenText,
	request: TextSearchReplaceRequest,
): readonly TextSearchMatchRow[] {
	const [file] = searchOpenTexts([text], request.query, () => true, request.rules).files;
	return file === undefined ? [] : textSearchFileResult(file, request.rules).matches;
}

/** Text as a model's lines give it, which the disk's search gives with their carriage returns. */
function withoutCarriageReturns(text: string): string {
	return text.replaceAll('\r\n', '\n');
}

/** The current rows that are still the targets as the search found them; null once one is not. */
function stillFound(
	current: readonly TextSearchMatchRow[],
	targets: readonly TextSearchMatchRow[],
): TextSearchMatchRow[] | null {
	const byKey = new Map(current.map((row) => [row.key, row]));
	const found: TextSearchMatchRow[] = [];
	for (const target of targets) {
		const row = byKey.get(target.key);
		if (
			row === undefined ||
			withoutCarriageReturns(row.matched) !== withoutCarriageReturns(target.matched)
		) {
			return null;
		}
		found.push(row);
	}
	return found;
}

/**
 * Replaces in an open tab, as VS Code's bulk edit edits the model of an open editor: the matches its
 * model holds now, one step of the model's own undo, and a save.
 */
async function replaceInTab(
	target: TextSearchReplaceTarget,
	text: FileSearchOpenText,
	request: TextSearchReplaceRequest,
): Promise<TextSearchFileReplace> {
	const { path } = target.file;
	const { document } = text;
	if (document === null) return { error: READ_ONLY, kind: 'failed', path };
	const { model } = document;
	const current = currentRows(text, request);
	const rows = target.rows === null ? current : stillFound(current, target.rows);
	if (rows === null || rows.length === 0) return { kind: 'changed', path };
	const lineEnding = model.getEOL() === '\r\n' ? 'crlf' : 'lf';
	const replacements: TextReplacement[] = [];
	const edits = rows.map((row) => {
		const [startLine, startColumn, endLine, endColumn] = row.range;
		const range = {
			endColumn: endColumn + 1,
			endLineNumber: endLine + 1,
			startColumn: startColumn + 1,
			startLineNumber: startLine + 1,
		};
		// The model holds the whole match, which a long line's preview cuts.
		const before = model.getValueInRange(range);
		const after = withLineEnding(request.replacement.textFor(before, row.context), lineEnding);
		replacements.push([
			model.getOffsetAt({ column: range.startColumn, lineNumber: range.startLineNumber }),
			before,
			after,
		]);
		return { range, text: after };
	});
	model.pushStackElement();
	model.pushEditOperations(null, edits, () => null);
	model.pushStackElement();
	const change: TextSearchFileChange = {
		applied: true,
		disk: null,
		encoding: document.encoding,
		key: target.file.key,
		model: { alternative: model.getAlternativeVersionId(), model },
		path,
		replacements,
	};
	const saved = await document.save();
	if (saved.kind === 'ok' && saved.value !== null) {
		change.disk = { applied: true, version: saved.value };
	}
	return {
		change,
		kind: 'replaced',
		occurrences: rows.length,
		path,
		rows: target.rows === null ? [] : currentRows(text, request),
		unsaved: saved.kind === 'error' ? saved.error : null,
	};
}

/**
 * The rows a file keeps after the replacements, where they moved them, with their previews made
 * again from its text as the search makes them.
 */
function keptRows(
	file: TextSearchFileResult,
	replaced: ReadonlySet<string>,
	before: { readonly starts: readonly number[]; readonly text: string },
	text: string,
	replacements: readonly TextReplacement[],
	request: TextSearchReplaceRequest,
): readonly TextSearchMatchRow[] {
	const starts = textLineStarts(text);
	const lines = text.split('\n');
	const matches: FileTextMatch[] = [];
	for (const row of file.matches) {
		if (replaced.has(row.key)) continue;
		const offsets = textSpanOffsets(before.text, before.starts, row.range);
		if (offsets === null) continue;
		let shift = 0;
		for (const [offset, was, now] of replacements) {
			if (offset + was.length > offsets[0]) break;
			shift += now.length - was.length;
		}
		const start = textOffsetPosition(starts, offsets[0] + shift);
		const end = textOffsetPosition(starts, offsets[1] + shift);
		const span: FileTextSpan = [start[0], start[1], end[0], end[1]];
		const spanned = lines.slice(span[0], span[2] + 1);
		// A one-line preview leaves out the line's carriage return, as the backend's does.
		const previewLines =
			span[0] === span[2] ? spanned.map((line) => line.replace(/\r$/u, '')) : spanned;
		matches.push(previewTextMatch(previewLines, [span], request.query.preview.charsPerLine));
	}
	return textSearchFileResult({ matches, path: file.path }, request.rules).matches;
}

/**
 * Replaces in a file no tab holds, as VS Code's bulk edit loads its model: the text read, the
 * targets checked against it, and the text written over the version read, so a file that changed
 * since the search, or while it was read, keeps what it holds.
 */
async function replaceOnDisk(
	target: TextSearchReplaceTarget,
	request: TextSearchReplaceRequest,
): Promise<TextSearchFileReplace> {
	const { files, signal } = request;
	const { path } = target.file;
	const changed: TextSearchFileReplace = { kind: 'changed', path };
	const read = await files.content.read({ limit: files.limit, mode: 'text', path }, signal);
	if (read.kind === 'error') {
		return read.error.code === 'not-found' ? changed : { error: read.error, kind: 'failed', path };
	}
	const content = read.value;
	if (content.kind !== 'text' || content.changed || content.version.sha256 === null) return changed;
	// Bytes the encoding cannot read would not survive the text written back.
	if (content.text.includes(REPLACEMENT_CHARACTER)) {
		return { error: UNDECODABLE, kind: 'failed', path };
	}
	const { text } = content;
	const starts = textLineStarts(text);
	// Text without a line break takes the machine's, as a new text model does.
	const machineLineEnding = request.rules.os === 'windows' ? 'crlf' : 'lf';
	const lineEnding = content.lineEnding === 'none' ? machineLineEnding : content.lineEnding;
	const rows = [...(target.rows ?? target.file.matches)].sort(byPlace);
	const edits: TextSearchEdit[] = [];
	const replacements: TextReplacement[] = [];
	for (const row of rows) {
		const offsets = textSpanOffsets(text, starts, row.range);
		if (offsets === null) return changed;
		const found = text.slice(offsets[0], offsets[1]);
		if (row.whole ? found !== row.matched : !found.startsWith(row.matched)) return changed;
		const after = withLineEnding(request.replacement.textFor(found, row.context), lineEnding);
		edits.push({ span: row.range, text: after });
		replacements.push([offsets[0], found, after]);
	}
	const replaced = applyTextEdits(text, starts, edits);
	if (replaced === null) return changed;
	const written = await files.content.write(
		{
			bom: content.bom,
			encoding: content.encoding,
			path,
			precondition: { ...content.version, sha256: content.version.sha256 },
			requestId: writeRequestId(),
			text: replaced,
		},
		signal,
	);
	if (written.kind === 'error') {
		return written.error.code === 'content-newer'
			? changed
			: { error: written.error, kind: 'failed', path };
	}
	const change: TextSearchFileChange = {
		applied: true,
		// Characters the encoding cannot hold were written as `?`, so an undo would not line up.
		disk: written.value.replaced > 0 ? null : { applied: true, version: written.value.version },
		encoding: content.encoding,
		key: target.file.key,
		model: null,
		path,
		replacements,
	};
	return {
		change,
		kind: 'replaced',
		occurrences: rows.length,
		path,
		rows:
			target.rows === null
				? []
				: keptRows(
						target.file,
						new Set(rows.map(({ key }) => key)),
						{ starts, text },
						replaced,
						replacements,
						request,
					),
		unsaved: null,
	};
}

/**
 * Replaces the targets' matches, as VS Code's replace service applies one bulk edit and saves each
 * file it changed: an open tab's in its model, which it then saves, and another file's on the disk,
 * a few files at a time. A replacement's line breaks take the file's. Files a cancelled replace did
 * not reach are left out of what it answers.
 */
export async function replaceTextSearch(
	request: TextSearchReplaceRequest,
): Promise<readonly TextSearchFileReplace[]> {
	const open = new Map(
		request.openTexts.map((text) => [filePathKey(text.resource.path, request.rules), text]),
	);
	const results = await eachFewAtOnce(
		request.targets,
		(target) => {
			const text = open.get(target.file.key);
			const replacing =
				text === undefined ? replaceOnDisk(target, request) : replaceInTab(target, text, request);
			return replacing.catch(
				(): TextSearchFileReplace => ({
					error: { code: 'failed' },
					kind: 'failed',
					path: target.file.path,
				}),
			);
		},
		request.signal,
	);
	return results.filter((result) => result !== undefined);
}
