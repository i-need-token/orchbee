/** What a line of a unified diff shows as. */
type DiffLineKind = 'added' | 'context' | 'hunk' | 'removed';

export interface DiffLine {
	readonly kind: DiffLineKind;
	/** The line's number before the change for a removed line, after it for any other; null for a hunk's header. */
	readonly number: number | null;
	/** The line without its mark. */
	readonly text: string;
}

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/u;

/**
 * A unified diff's lines, numbered as its hunk headers say. A hunk holds as many lines as its header
 * counts, so a removed line that reads `-- note` is never taken for a file's `---` header, and what
 * lies between hunks, such as a file's headers, is left out.
 */
export function diffLines(text: string): DiffLine[] {
	const lines: DiffLine[] = [];
	let before = 0;
	let after = 0;
	// The lines of the current hunk still to come, on each side of the change.
	let removing = 0;
	let adding = 0;
	for (const raw of text.split('\n')) {
		const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
		const header = HUNK_HEADER.exec(line);
		if (header !== null) {
			before = Number(header[1]);
			removing = header[2] === undefined ? 1 : Number(header[2]);
			after = Number(header[3]);
			adding = header[4] === undefined ? 1 : Number(header[4]);
			lines.push({ kind: 'hunk', number: null, text: line });
		} else if ((removing > 0 || adding > 0) && !line.startsWith('\\')) {
			if (line.startsWith('-')) {
				lines.push({ kind: 'removed', number: before, text: line.slice(1) });
				before += 1;
				removing -= 1;
			} else if (line.startsWith('+')) {
				lines.push({ kind: 'added', number: after, text: line.slice(1) });
				after += 1;
				adding -= 1;
			} else {
				lines.push({ kind: 'context', number: after, text: line.slice(1) });
				before += 1;
				after += 1;
				removing -= 1;
				adding -= 1;
			}
		}
	}
	return lines;
}
