/** A range of a text file by its 1-based lines and columns, as Monaco's. */
export interface QuickOpenRange {
	readonly endColumn: number;
	readonly endLineNumber: number;
	readonly startColumn: number;
	readonly startLineNumber: number;
}

/** What Quick Open's text names: the file to find, and where in it to go. */
export interface QuickOpenFilter {
	/** The text before the position, which the files match. */
	readonly filter: string;
	/** Where the file opens, as typed after its name; null for nowhere in particular. */
	readonly range: QuickOpenRange | null;
}

/**
 * VS Code's `LINE_COLON_PATTERN`: a line, a column and a range after a file's name, as `:12`,
 * `:12:3`, `#12`, `(12,3)`, `:line 12`, `:12-15` or `:12:3-15:7`, ending the text.
 */
const LINE_COLON_PATTERN =
	/\s?[#:(](?:line )?(\d*)(?:[#:,](\d*))?(?:-(\d*)(?:[#:,](\d*))?)?\)?:?\s*$/u;

interface QuickOpenPlace {
	readonly column: number;
	readonly line: number;
}

/** A typed line or column, as one the editor takes; null where none was typed. */
function placeOf(digits: string | undefined): number | null {
	if (digits === undefined || digits === '') return null;
	return Math.min(Math.max(Number.parseInt(digits, 10), 1), Number.MAX_SAFE_INTEGER);
}

function before(one: QuickOpenPlace, other: QuickOpenPlace): boolean {
	return one.line < other.line || (one.line === other.line && one.column < other.column);
}

/**
 * VS Code's `extractRangeFromFilter`: the position typed after a file's name, and the text before it.
 * A line alone goes to its start, a column too to that column, and an end to the range up to it; a
 * mark with no line goes to the file's start. A range runs from whichever end comes first, as
 * Monaco's do, and a line or column past what the editor takes goes to its last.
 */
export function extractQuickOpenRange(text: string): QuickOpenFilter {
	const match = LINE_COLON_PATTERN.exec(text);
	if (match === null) return { filter: text, range: null };
	const filter = text.slice(0, match.index);
	const line = placeOf(match[1]);
	if (line === null) {
		return {
			filter,
			range: { endColumn: 1, endLineNumber: 1, startColumn: 1, startLineNumber: 1 },
		};
	}
	const start = { column: placeOf(match[2]) ?? 1, line };
	const endLine = placeOf(match[3]);
	const end = endLine === null ? start : { column: placeOf(match[4]) ?? 1, line: endLine };
	const [first, last] = before(end, start) ? [end, start] : [start, end];
	return {
		filter,
		range: {
			endColumn: last.column,
			endLineNumber: last.line,
			startColumn: first.column,
			startLineNumber: first.line,
		},
	};
}
