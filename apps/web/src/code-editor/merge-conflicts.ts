/** A range by 1-based lines and columns, as Monaco's. */
export interface MergeConflictRange {
	readonly endColumn: number;
	readonly endLineNumber: number;
	readonly startColumn: number;
	readonly startLineNumber: number;
}

/** What a marker heads: one side of a conflict, or a common ancestor of both. */
interface MergeConflictRegion {
	/** The text between the marker's line and the next marker's, line breaks included. */
	readonly content: MergeConflictRange;
	/** The content without its last line break, which is what is colored. */
	readonly decorated: MergeConflictRange;
	/** The marker's line. */
	readonly header: MergeConflictRange;
}

/** A conflict that a merge left in a file's text. */
export interface MergeConflict {
	readonly ancestors: readonly MergeConflictRegion[];
	readonly current: MergeConflictRegion;
	readonly incoming: MergeConflictRegion;
	/** From the start of the first marker to the line below the last one, or the text's end. */
	readonly range: MergeConflictRange;
	/** The line between the sides. */
	readonly splitter: MergeConflictRange;
}

/** What a conflict is resolved to: one of its sides, or the current one and then the incoming one. */
export type MergeConflictChoice = 'both' | 'current' | 'incoming';

/** A side of a conflict. */
export type MergeConflictSide = 'current' | 'incoming';

/** Text by its lines. */
export interface MergeConflictText {
	readonly lineBreak: string;
	readonly lines: readonly string[];
}

/** Where a cursor is, by a 1-based line and column, as Monaco's. */
interface TextPosition {
	readonly column: number;
	readonly lineNumber: number;
}

/** Where a command that moves among the conflicts goes, or why it goes nowhere. */
type MergeConflictTarget = MergeConflict | 'none' | 'only';

const CURRENT = '<<<<<<<';
const ANCESTOR = '|||||||';
const SPLITTER = '=======';
const INCOMING = '>>>>>>>';

/** The markers of a conflict read so far, by their lines. */
interface OpenConflict {
	readonly ancestors: number[];
	readonly current: number;
	splitter: number | null;
}

const LINE_BREAK = /\r\n|\r|\n/u;

/** A text by its lines, whose breaks are all alike, as an editor's are. */
export function mergeConflictText(text: string): MergeConflictText {
	return { lineBreak: LINE_BREAK.exec(text)?.[0] ?? '\n', lines: text.split(LINE_BREAK) };
}

function lineRange(lines: readonly string[], line: number): MergeConflictRange {
	const endColumn = (lines[line - 1]?.length ?? 0) + 1;
	return { endColumn, endLineNumber: line, startColumn: 1, startLineNumber: line };
}

/** What the marker on the line `header` heads, up to the marker on the line `next`. */
function regionOf(lines: readonly string[], header: number, next: number): MergeConflictRegion {
	const start = { startColumn: 1, startLineNumber: header + 1 };
	const content = { ...start, endColumn: 1, endLineNumber: next };
	return {
		content,
		decorated:
			next === header + 1
				? content
				: {
						...start,
						endColumn: lineRange(lines, next - 1).endColumn,
						endLineNumber: next - 1,
					},
		header: lineRange(lines, header),
	};
}

function conflictOf(
	lines: readonly string[],
	{ ancestors, current }: OpenConflict,
	splitter: number,
	incoming: number,
): MergeConflict {
	const last = incoming === lines.length;
	return {
		ancestors: ancestors.map((header, index) =>
			regionOf(lines, header, ancestors[index + 1] ?? splitter),
		),
		current: regionOf(lines, current, ancestors[0] ?? splitter),
		incoming: {
			...regionOf(lines, splitter, incoming),
			header: lineRange(lines, incoming),
		},
		range: {
			endColumn: last ? lineRange(lines, incoming).endColumn : 1,
			endLineNumber: last ? incoming : incoming + 1,
			startColumn: 1,
			startLineNumber: current,
		},
		splitter: lineRange(lines, splitter),
	};
}

/**
 * The conflicts of a text by VS Code's reading of their markers, in order. A conflict that starts
 * inside another ends the reading, and one without its splitter is none.
 */
export function mergeConflicts(lines: readonly string[]): readonly MergeConflict[] {
	const conflicts: MergeConflict[] = [];
	let open: OpenConflict | null = null;
	for (const [index, text] of lines.entries()) {
		const line = index + 1;
		if (text.startsWith(CURRENT)) {
			if (open !== null) break;
			open = { ancestors: [], current: line, splitter: null };
		} else if (open === null) {
			continue;
		} else if (open.splitter === null && text.startsWith(ANCESTOR)) {
			open.ancestors.push(line);
		} else if (open.splitter === null && text === SPLITTER) {
			open.splitter = line;
		} else if (text.startsWith(INCOMING)) {
			if (open.splitter !== null) conflicts.push(conflictOf(lines, open, open.splitter, line));
			open = null;
		}
	}
	return conflicts;
}

/** The lines between a region's marker and the next one, each with its line break. */
function textOf({ lineBreak, lines }: MergeConflictText, { content }: MergeConflictRegion): string {
	return lines
		.slice(content.startLineNumber - 1, content.endLineNumber - 1)
		.map((line) => `${line}${lineBreak}`)
		.join('');
}

/** What takes a conflict's place: VS Code takes a side that is one empty line as nothing. */
export function acceptedMergeConflict(
	text: MergeConflictText,
	conflict: MergeConflict,
	choice: MergeConflictChoice,
): string {
	if (choice === 'both') {
		return `${textOf(text, conflict.current)}${textOf(text, conflict.incoming)}`;
	}
	const accepted = textOf(text, conflict[choice]);
	return accepted === text.lineBreak ? '' : accepted;
}

/** The whole text with what `replaced` makes of each conflict in its place. */
function replaceMergeConflicts(
	{ lineBreak, lines }: MergeConflictText,
	conflicts: readonly MergeConflict[],
	replaced: (conflict: MergeConflict) => string,
): string {
	const parts: string[] = [];
	let next = 0;
	for (const conflict of conflicts) {
		const before = lines.slice(next, conflict.range.startLineNumber - 1);
		parts.push(...before.map((line) => `${line}${lineBreak}`), replaced(conflict));
		next = conflict.incoming.header.startLineNumber;
	}
	return `${parts.join('')}${lines.slice(next).join(lineBreak)}`;
}

/** The whole text with a side of each conflict accepted. */
export function acceptedMergeConflicts(
	text: MergeConflictText,
	conflicts: readonly MergeConflict[],
	side: MergeConflictSide,
): string {
	return replaceMergeConflicts(text, conflicts, (conflict) =>
		acceptedMergeConflict(text, conflict, side),
	);
}

/** The whole text with a side of each conflict in its place, as Compare Changes shows it. */
export function comparedMergeConflicts(
	text: MergeConflictText,
	conflicts: readonly MergeConflict[],
	side: MergeConflictSide,
): string {
	return replaceMergeConflicts(text, conflicts, (conflict) => textOf(text, conflict[side]));
}

/** The line a conflict's start has in the text that compares the incoming changes. */
export function comparedMergeConflictLine(
	conflicts: readonly MergeConflict[],
	conflict: MergeConflict,
): number {
	let line = conflict.range.startLineNumber;
	for (const { incoming, range } of conflicts) {
		if (range.startLineNumber === conflict.range.startLineNumber) break;
		const { endLineNumber, startLineNumber } = incoming.content;
		line -= range.endLineNumber - range.startLineNumber - (endLineNumber - startLineNumber);
	}
	return line;
}

/** Below zero where `one` comes first, zero where both are the same place. */
function compare(one: TextPosition, other: TextPosition): number {
	return one.lineNumber - other.lineNumber || one.column - other.column;
}

function startOf({ startColumn, startLineNumber }: MergeConflictRange): TextPosition {
	return { column: startColumn, lineNumber: startLineNumber };
}

function endOf({ endColumn, endLineNumber }: MergeConflictRange): TextPosition {
	return { column: endColumn, lineNumber: endLineNumber };
}

/** The conflict a position lies in, the start of the line below it included; null outside all. */
export function mergeConflictAt(
	conflicts: readonly MergeConflict[],
	position: TextPosition,
): MergeConflict | null {
	return (
		conflicts.find(
			({ range }) => compare(startOf(range), position) <= 0 && compare(position, endOf(range)) <= 0,
		) ?? null
	);
}

/** The part of a conflict that a position in it lies in. */
export function mergeConflictPartAt(
	{ ancestors, splitter }: MergeConflict,
	position: TextPosition,
): MergeConflictSide | 'ancestors' | 'splitter' {
	if (compare(position, startOf(ancestors[0]?.header ?? splitter)) < 0) return 'current';
	if (compare(position, endOf(splitter)) > 0) return 'incoming';
	return compare(position, startOf(splitter)) < 0 ? 'ancestors' : 'splitter';
}

/** The next or the previous conflict from a position, the other end's after the last one. */
export function mergeConflictFrom(
	conflicts: readonly MergeConflict[],
	position: TextPosition,
	direction: 'next' | 'previous',
): MergeConflictTarget {
	const [only, ...others] = conflicts;
	if (only === undefined) return 'none';
	const at = mergeConflictAt(conflicts, position);
	if (others.length === 0) return at === null ? only : 'only';
	const next = direction === 'next';
	const ordered = next ? conflicts : [...conflicts].reverse();
	const beyond = ordered.find((each) => {
		const order = compare(startOf(each.range), position);
		return (next ? order > 0 : order < 0) && mergeConflictAt([each], position) === null;
	});
	return beyond ?? ordered[0] ?? 'none';
}
