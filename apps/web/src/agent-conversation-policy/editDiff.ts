/** A line of a file edit as the Agent draws it: its number, its mark, and its words where it has any. */
const LINE = /^ *(\d+) {2}([-+ ])(?: {2}(.*))?$/u;
/** One without a mark or words: an empty line that stays as it was. */
const EMPTY = /^ *(\d+)$/u;
/** What stands in the place of the lines the Agent has no room for. */
const FOLDED = /^ *… (\d+) more lines?\b/u;

interface EditLine {
	readonly mark: ' ' | '+' | '-';
	readonly number: number;
	/** The column the line's words start at, where the rest of a line too long for its row goes on. */
	readonly start: number;
	text: string;
}

function editLine(row: string): EditLine | null {
	const match = LINE.exec(row);
	if (match !== null) {
		const [, number = '', mark, text = ''] = match;
		return {
			mark: mark === '+' || mark === '-' ? mark : ' ',
			number: Number(number),
			start: row.length - text.length,
			text,
		};
	}
	const empty = EMPTY.exec(row);
	return empty === null
		? null
		: { mark: ' ', number: Number(empty[1]), start: row.length, text: '' };
}

/** What `row` adds to the words of `line`, the last one drawn above it; null where it is no part of it. */
function wrappedRest(line: EditLine | undefined, row: string): string | null {
	if (line === undefined || line.text === '') return null;
	const rest = row.slice(line.start);
	return row.slice(0, line.start).trim() === '' && rest.trim() !== '' ? rest : null;
}

/** Where the lines of one side start: at the first of them, less those that stayed as they were before it. */
function startOf(lines: readonly EditLine[], mark: '+' | '-'): number {
	const at = lines.findIndex((line) => line.mark === mark);
	const first = lines[at];
	if (first === undefined) return lines[0]?.number ?? 1;
	return first.number - lines.slice(0, at).filter((line) => line.mark === ' ').length;
}

function hunk(lines: readonly EditLine[], numbers: 'change' | 'file'): string {
	const old = lines.filter((line) => line.mark !== '+').length;
	const now = lines.filter((line) => line.mark !== '-').length;
	const from = (mark: '+' | '-'): string => String(numbers === 'file' ? startOf(lines, mark) : 0);
	return [
		`@@ -${from('-')},${String(old)} +${from('+')},${String(now)} @@`,
		...lines.map(({ mark, text }) => mark + text),
	].join('\n');
}

/** The change to a file that the Agent shows. */
export interface EditDiff {
	readonly added: number;
	/** A unified diff of the lines the Agent shows. */
	readonly diff: string;
	readonly removed: number;
	/** How many more lines there are, which the Agent had no room for. */
	readonly unshown: number;
}

/**
 * The lines of a file edit as the Agent's screen draws them, a row each with its number and its mark
 * and more for a long one, as a unified diff; null where no row says anything of one. `numbers` says what
 * their numbers count: the `file`'s lines, or only the `change`'s own, which then stand nowhere. What
 * the Agent leaves out between two parts, and its own hints under them, are no lines.
 */
export function editDiff(rows: readonly string[], numbers: 'change' | 'file'): EditDiff | null {
	const parts: EditLine[][] = [[]];
	let unshown = 0;
	for (const row of rows) {
		const line = editLine(row);
		const last = parts.at(-1)?.at(-1);
		const rest = line === null ? wrappedRest(last, row) : null;
		if (line !== null) parts.at(-1)?.push(line);
		else if (last !== undefined && rest !== null) last.text += ` ${rest}`;
		else {
			unshown += Number(FOLDED.exec(row)?.[1] ?? 0);
			if (last !== undefined) parts.push([]);
		}
	}
	const filled = parts.filter((part) => part.length > 0);
	if (filled.length === 0 && unshown === 0) return null;
	const count = (mark: EditLine['mark']): number =>
		filled.flat().filter((line) => line.mark === mark).length;
	return {
		added: count('+'),
		diff: filled.map((part) => hunk(part, numbers)).join('\n'),
		removed: count('-'),
		unshown,
	};
}
