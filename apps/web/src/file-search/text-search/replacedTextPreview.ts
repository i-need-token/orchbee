import {
	applyTextEdits,
	textLineStarts,
	textSpanOffsets,
	withLineEnding,
	type TextSearchEdit,
	type TextSearchReplacement,
} from '../model';
import {
	compareTextSearchRows,
	withoutCarriageReturns,
	type TextSearchFileResult,
} from './text-search-results';

/**
 * A file's text with its matches replaced as a replace would replace them now, as VS Code's replace
 * preview shows it: each match the text still holds where the search found it takes what replaces
 * it, in the text's line breaks, and a match the text no longer holds stays as it is.
 */
export function replacedTextPreview(
	file: TextSearchFileResult,
	replacement: TextSearchReplacement,
	text: string,
): string {
	const starts = textLineStarts(text);
	const lineEnding = text.includes('\r\n') ? 'crlf' : 'lf';
	const edits: TextSearchEdit[] = [];
	let end = 0;
	for (const row of [...file.matches].sort(compareTextSearchRows)) {
		const offsets = textSpanOffsets(text, starts, row.range);
		if (offsets === null || offsets[0] < end) continue;
		const found = text.slice(offsets[0], offsets[1]);
		const held = withoutCarriageReturns(found);
		const matched = withoutCarriageReturns(row.matched);
		if (row.whole ? held !== matched : !held.startsWith(matched)) continue;
		const replaced = replacement.textFor(found, row.context);
		edits.push({ span: row.range, text: withLineEnding(replaced, lineEnding) });
		end = offsets[1];
	}
	return applyTextEdits(text, starts, edits) ?? text;
}
