import { isBlankCellText } from './isBlankCellText';

export interface TextShapingCell {
	readonly text: string;
	readonly width: number;
	readonly styleKey: string;
	readonly eligible: boolean;
}

interface TextShapingSpan {
	readonly start: number;
	readonly end: number;
	readonly columns: number;
	readonly text: string;
}

export type TextShapingPlan = readonly (TextShapingSpan | null)[];

export interface TextShapingReader {
	readonly length: number;
	eligible(index: number): boolean;
	sameStyle(left: number, right: number): boolean;
	text(index: number): string;
	width(index: number): number;
}

export interface TextShapingOptions {
	/** Keep browser shaping for complex scripts when optional Latin ligatures are disabled. */
	readonly allowOptionalLigatures?: boolean;
	/** Bound one shaped raster by terminal columns when the rendering backend has a finite surface. */
	readonly maximumRunColumns?: number;
	/** Shape words instead of whole stretches, for a backend that keeps one raster per run. */
	readonly splitWords?: boolean;
}

/** Hebrew, Arabic and the other scripts whose words the browser puts in order across blanks. */
const RIGHT_TO_LEFT =
	/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;

/**
 * Build Ghostty-style, row-bounded shaping runs for the browser text shaper.
 *
 * A run includes empty cells as spaces, retains wide-cell columns, and ends at font-style, cursor,
 * preedit, sprite, or other caller-provided boundaries. With `splitWords` it also ends at blank
 * cells, unless the stretch holds right-to-left text. Browser font fallback remains the font
 * resolver; this planner only owns terminal-cell run boundaries.
 */
export function buildTextShapingPlan(
	source: readonly TextShapingCell[] | TextShapingReader,
	options: TextShapingOptions = {},
): TextShapingPlan {
	const reader = isTextShapingReader(source)
		? source
		: {
				length: source.length,
				eligible: (index: number) => source[index]?.eligible === true,
				sameStyle: (left: number, right: number) =>
					source[left]?.styleKey === source[right]?.styleKey,
				text: (index: number) => source[index]?.text ?? '',
				width: (index: number) => source[index]?.width ?? 0,
			};
	const maximumRunColumns = options.maximumRunColumns ?? Number.POSITIVE_INFINITY;
	if (
		maximumRunColumns !== Number.POSITIVE_INFINITY &&
		(!Number.isSafeInteger(maximumRunColumns) || maximumRunColumns < 1)
	) {
		throw new RangeError('maximumRunColumns must be a positive safe integer');
	}
	return buildTextShapingPlanFromReader(
		reader,
		options.allowOptionalLigatures !== false,
		maximumRunColumns,
		options.splitWords === true,
	);
}

function buildTextShapingPlanFromReader(
	reader: TextShapingReader,
	allowOptionalLigatures: boolean,
	maximumRunColumns: number,
	splitWords: boolean,
): TextShapingPlan {
	const plan: (TextShapingSpan | null)[] = Array.from({ length: reader.length }, () => null);
	let column = 0;
	while (column < reader.length) {
		if (!isRunCell(reader, column)) {
			column++;
			continue;
		}

		const start = column;
		let end = start + 1;
		let runColumns = Math.max(0, reader.width(start));
		while (
			end < reader.length &&
			isRunCell(reader, end) &&
			reader.sameStyle(start, end) &&
			!isRejectedLigatureBoundary(reader.text(end - 1), reader.text(end)) &&
			runColumns + Math.max(0, reader.width(end)) <= maximumRunColumns
		) {
			runColumns += Math.max(0, reader.width(end));
			end++;
		}

		const ranges =
			splitWords && end - start > 1 && !containsRightToLeft(reader, start, end)
				? wordRanges(reader, start, end)
				: [{ start, end }];
		for (const range of ranges) {
			const shaped = allowOptionalLigatures
				? range
				: complexShapingRange(reader, range.start, range.end);
			// One cell needs no shaping, but a word keeps the raster it has inside a longer run.
			const minimumCells = splitWords && allowOptionalLigatures && end - start > 1 ? 1 : 2;
			const span =
				shaped === null || shaped.end - shaped.start < minimumCells
					? null
					: createSpan(reader, shaped.start, shaped.end);
			if (span === null) continue;
			for (let index = span.start; index < span.end; index++) plan[index] = span;
		}
		column = end;
	}
	return plan;
}

function wordRanges(
	reader: TextShapingReader,
	start: number,
	end: number,
): readonly { readonly start: number; readonly end: number }[] {
	const ranges: { readonly start: number; readonly end: number }[] = [];
	let wordStart = -1;
	for (let index = start; index < end; index++) {
		if (reader.width(index) > 0 && isBlankCellText(reader.text(index))) {
			if (wordStart >= 0) ranges.push({ start: wordStart, end: index });
			wordStart = -1;
		} else if (wordStart < 0) {
			wordStart = index;
		}
	}
	if (wordStart >= 0) ranges.push({ start: wordStart, end });
	return ranges;
}

function containsRightToLeft(reader: TextShapingReader, start: number, end: number): boolean {
	for (let index = start; index < end; index++) {
		if (RIGHT_TO_LEFT.test(reader.text(index))) return true;
	}
	return false;
}

function isTextShapingReader(
	source: readonly TextShapingCell[] | TextShapingReader,
): source is TextShapingReader {
	return 'eligible' in source;
}

function isRunCell(reader: TextShapingReader, index: number): boolean {
	if (!reader.eligible(index)) return false;
	const width = reader.width(index);
	return width >= 0 && width <= 2;
}

function complexShapingRange(
	reader: TextShapingReader,
	start: number,
	end: number,
): { readonly start: number; readonly end: number } | null {
	let complexStart = -1;
	let complexEnd = -1;
	for (let index = start; index < end; index++) {
		if (!containsNonAscii(reader.text(index))) continue;
		if (complexStart < 0) complexStart = index;
		complexEnd = index + 1;
	}
	if (complexStart < 0) return null;
	while (complexEnd < end && reader.width(complexEnd) === 0) complexEnd++;
	return { start: complexStart, end: complexEnd };
}

function containsNonAscii(text: string): boolean {
	for (const character of text) {
		if ((character.codePointAt(0) ?? 0) > 0x7f) return true;
	}
	return false;
}

function isRejectedLigatureBoundary(left: string, right: string): boolean {
	return (left === 'f' && (right === 'i' || right === 'l')) || (left === 's' && right === 't');
}

function createSpan(reader: TextShapingReader, start: number, end: number): TextShapingSpan | null {
	let columns = 0;
	let text = '';
	let hasText = false;
	for (let index = start; index < end; index++) {
		const width = reader.width(index);
		columns += width;
		if (width === 0) continue;
		const cellText = reader.text(index);
		if (cellText.length > 0) hasText = true;
		text += cellText || ' ';
	}
	if (columns <= 0 || !hasText) return null;
	return { start, end, columns, text };
}
