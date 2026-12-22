/** A line of a file edit as the Agent draws it: its number, its mark, and its words where it has any. */
const LINE = /^ *(\d+) {2}([-+ ])(?: {2}(.*))?$/u;
/** One without a mark or words: an empty line that stays as it was. */
const EMPTY = /^ *(\d+)$/u;

interface EditLine {
	readonly mark: ' ' | '+' | '-';
	readonly number: number;
	readonly text: string;
}

function editLine(row: string): EditLine | null {
	const match = LINE.exec(row);
	if (match !== null) {
		const [, number = '', mark, text = ''] = match;
		return { mark: mark === '+' || mark === '-' ? mark : ' ', number: Number(number), text };
	}
	const empty = EMPTY.exec(row);
	return empty === null ? null : { mark: ' ', number: Number(empty[1]), text: '' };
}

/** Where the lines of one side start: at the first of them, less those that stayed as they were before it. */
function startOf(lines: readonly EditLine[], mark: '+' | '-'): number {
	const at = lines.findIndex((line) => line.mark === mark);
	const first = lines[at];
	if (first === undefined) return lines[0]?.number ?? 1;
	return first.number - lines.slice(0, at).filter((line) => line.mark === ' ').length;
}

function hunk(lines: readonly EditLine[]): string {
	const old = lines.filter((line) => line.mark !== '+').length;
	const now = lines.filter((line) => line.mark !== '-').length;
	return [
		`@@ -${String(startOf(lines, '-'))},${String(old)} +${String(startOf(lines, '+'))},${String(now)} @@`,
		...lines.map(({ mark, text }) => mark + text),
	].join('\n');
}

/** The change to a file that the Agent asks to make. */
export interface EditDiff {
	readonly added: number;
	/** A unified diff of the lines the Agent shows. */
	readonly diff: string;
	readonly removed: number;
}

/**
 * The lines of a file edit as the Agent's screen draws them, a row each with its number and its mark,
 * as a unified diff; null where no row is such a line. What the Agent leaves out between two parts,
 * and its own hints under them, are no lines.
 */
export function editDiff(rows: readonly string[]): EditDiff | null {
	const parts: EditLine[][] = [[]];
	for (const row of rows) {
		const line = editLine(row);
		if (line !== null) parts.at(-1)?.push(line);
		else if (parts.at(-1)?.length !== 0) parts.push([]);
	}
	const filled = parts.filter((part) => part.length > 0);
	if (filled.length === 0) return null;
	const count = (mark: EditLine['mark']): number =>
		filled.flat().filter((line) => line.mark === mark).length;
	return { added: count('+'), diff: filled.map(hunk).join('\n'), removed: count('-') };
}
