import type { FileTextMatch, FileTextRange, FileTextSpan } from '../../file-session';

/** VS Code's mark for the text a one-line preview skips between two matches. */
const ELIDED_PREFIX = '⟪ ';
const ELIDED_SUFFIX = ' characters skipped ⟫';
const ELIDED_MINIMUM = (ELIDED_PREFIX.length + ELIDED_SUFFIX.length + 5) * 2;
/** The characters a result row keeps before its match, and in all. */
const ROW_LEADING = 26;
const ROW_MAXIMUM = 250;

/** The text before, inside and after a match as its result row shows it. */
export interface TextSearchRowPreview {
	readonly after: string;
	readonly before: string;
	/** The whole text before the match, which the row's tooltip shows. */
	readonly fullBefore: string;
	readonly inside: string;
}

/**
 * The match VS Code's `TextSearchMatch` makes of `lines`, the lines from the first range's to the
 * last's, and the ranges in them: one line cut around its ranges to `charsPerLine` after each start,
 * with the text skipped between two far apart marked, or every line whole for ranges that span lines.
 */
export function previewTextMatch(
	lines: readonly string[],
	ranges: readonly FileTextSpan[],
	charsPerLine: number,
): FileTextMatch {
	const [first] = ranges;
	if (first === undefined) return { preview: lines.join('\n'), ranges: [] };
	const line = first[0];
	if (!ranges.every(([start, , end]) => start === line && end === line)) {
		return {
			preview: `${lines.join('\n')}\n`,
			ranges: ranges.map((source) => ({
				preview: [source[0] - line, source[1], source[2] - line, source[3]],
				source,
			})),
		};
	}
	const text = lines[0] ?? '';
	const leading = Math.floor(charsPerLine / 5);
	let preview = '';
	let shift = 0;
	let lastEnd = 0;
	const located: FileTextRange[] = [];
	for (const source of ranges) {
		const start = Math.max(source[1] - leading, 0);
		const end = source[1] + charsPerLine;
		if (start > lastEnd + leading + ELIDED_MINIMUM) {
			const elision = `${ELIDED_PREFIX}${start - lastEnd}${ELIDED_SUFFIX}`;
			preview += elision + text.slice(start, end);
			shift += start - (lastEnd + elision.length);
		} else {
			preview += text.slice(lastEnd, end);
		}
		lastEnd = end;
		located.push({ preview: [0, source[1] - shift, 0, source[3] - shift], source });
	}
	return { preview, ranges: located };
}

/** VS Code's `lcut`: the text's end within `length`, cut at a word boundary behind `prefix`. */
function cutStart(text: string, length: number, prefix: string): string {
	const trimmed = text.trimStart();
	if (trimmed.length < length) return trimmed;
	const boundary = /\b/gu;
	let cut = 0;
	while (boundary.test(trimmed)) {
		if (trimmed.length - boundary.lastIndex < length) break;
		cut = boundary.lastIndex;
		boundary.lastIndex += 1;
	}
	return cut === 0 ? trimmed : prefix + trimmed.slice(cut).trimStart();
}

/**
 * A result row's text, as VS Code's match draws it from its preview's `lines`: the range's line with
 * up to 26 characters before the match, behind `…` when cut, and 250 characters in all.
 */
export function textSearchRowPreview(
	lines: readonly string[],
	range: FileTextRange,
): TextSearchRowPreview {
	const [startLine, startColumn, endLine, endColumn] = range.preview;
	const line = lines[startLine] ?? '';
	const end = startLine === endLine ? endColumn : line.length;
	const fullBefore = line.slice(0, startColumn);
	const before = cutStart(fullBefore, ROW_LEADING, '…');
	let remaining = ROW_MAXIMUM - before.length;
	const inside = line.slice(startColumn, end).slice(0, Math.max(remaining, 0));
	remaining -= inside.length;
	const after = line.slice(end).slice(0, Math.max(remaining, 0));
	return { after, before, fullBefore, inside };
}
