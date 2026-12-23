const LINE_BREAK = /\r?\n/u;
const LAST_LINE_BREAK = /\r?\n$/u;

/** How many unchanged lines a hunk keeps on either side of a change, as `git diff` does. */
const CONTEXT = 3;
/**
 * The most pairs of lines compared. Where more stand between the equal ends of two texts, all of
 * them read as replaced.
 */
const MOST_PAIRS = 1_000_000;

interface MarkedLine {
	readonly mark: ' ' | '+' | '-';
	readonly text: string;
}

/** A text's lines, without the line break at its end; none for an empty text. */
export function textLines(text: string): string[] {
	return text === '' ? [] : text.replace(LAST_LINE_BREAK, '').split(LINE_BREAK);
}

function marked(lines: readonly string[], mark: MarkedLine['mark']): MarkedLine[] {
	return lines.map((text) => ({ mark, text }));
}

/** What became of `before`, whose first and last lines are not those of `after`: the most lines kept. */
function comparedLines(before: readonly string[], after: readonly string[]): MarkedLine[] {
	if (before.length * after.length > MOST_PAIRS) {
		return [...marked(before, '-'), ...marked(after, '+')];
	}
	const width = after.length + 1;
	/** How many lines the texts from each pair of lines on have in common, in the same order. */
	const common = new Uint16Array((before.length + 1) * width);
	const from = (left: number, right: number): number => common[left * width + right] ?? 0;
	for (let left = before.length - 1; left >= 0; left -= 1) {
		for (let right = after.length - 1; right >= 0; right -= 1) {
			common[left * width + right] =
				before[left] === after[right]
					? from(left + 1, right + 1) + 1
					: Math.max(from(left + 1, right), from(left, right + 1));
		}
	}
	const lines: MarkedLine[] = [];
	// What a run of changes removes comes before what takes its place.
	let added: MarkedLine[] = [];
	const place = (): void => {
		for (const line of added) lines.push(line);
		added = [];
	};
	let left = 0;
	let right = 0;
	while (left < before.length || right < after.length) {
		const old = before[left];
		const now = after[right];
		const goes =
			old !== undefined && (now === undefined || from(left + 1, right) >= from(left, right + 1));
		if (old !== undefined && old === now) {
			place();
			lines.push({ mark: ' ', text: old });
			left += 1;
			right += 1;
		} else if (goes) {
			lines.push({ mark: '-', text: old });
			left += 1;
		} else if (now !== undefined) {
			added.push({ mark: '+', text: now });
			right += 1;
		}
	}
	place();
	return lines;
}

function replacedLines(before: string, after: string): readonly MarkedLine[] {
	const old = textLines(before);
	const now = textLines(after);
	const shorter = Math.min(old.length, now.length);
	let start = 0;
	while (start < shorter && old[start] === now[start]) start += 1;
	let end = 0;
	while (end < shorter - start && old.at(-1 - end) === now.at(-1 - end)) end += 1;
	return [
		...marked(old.slice(0, start), ' '),
		...comparedLines(old.slice(start, old.length - end), now.slice(start, now.length - end)),
		...marked(old.slice(old.length - end), ' '),
	];
}

/**
 * What `after` changes in `before`, a part of a file, as a unified diff with a few unchanged lines
 * around each change. Its hunks start at line 0, since nothing says where in the file the part is.
 */
export function lineDiff(before: string, after: string): string {
	let lines = replacedLines(before, after);
	if (before !== after && lines.every(({ mark }) => mark === ' ')) {
		// They differ only in their line breaks.
		lines = [...marked(before.split(LINE_BREAK), '-'), ...marked(after.split(LINE_BREAK), '+')];
	}
	const hunks: MarkedLine[][] = [];
	/** Where the hunk under way ends, unless another change is near. */
	let end = 0;
	lines.forEach(({ mark }, index) => {
		if (mark === ' ') return;
		const start = Math.max(end, index - CONTEXT);
		const next = Math.min(lines.length, index + 1 + CONTEXT);
		const hunk = hunks.at(-1);
		if (hunk === undefined || start > end) hunks.push(lines.slice(start, next));
		else hunk.push(...lines.slice(end, next));
		end = Math.max(end, next);
	});
	const count = (hunk: readonly MarkedLine[], other: '+' | '-'): string =>
		String(hunk.filter(({ mark }) => mark !== other).length);
	return hunks
		.map((hunk) =>
			[
				`@@ -0,${count(hunk, '+')} +0,${count(hunk, '-')} @@`,
				...hunk.map(({ mark, text }) => mark + text),
			].join('\n'),
		)
		.join('\n');
}
