/** What stands before a line's own text: quotes, list marks, a task's box and a heading's marks. */
const PREFIX =
	/^[ \t]*(?:>[ \t]?)*(?:(?:[-+*]|\d{1,9}[.)])[ \t]+)*(?:\[[ xX]\][ \t]+)?(?:#{1,6}[ \t]+)?/u;
/** A line that holds no more than the marks one starts with, or a part of them. */
const MARKS_ONLY =
	/^[ \t]*(?:>[ \t]?)*(?:(?:[-+*]|\d{1,9}[.)])[ \t]+)*(?:\[[ xX]?\]?|[-+*]+|\d{1,9}[.)]?|#{1,6}|=+)?[ \t]*$/u;
/** What an emphasis mark that opens never stands after, or before. */
const WORD = /[A-Za-z0-9]/u;
const ENDS = /[\s.,;:!?/)\]}]/u;

/** A mark that is open: the text it stands in from there on is, say, bold until the mark closes. */
interface OpenMark {
	readonly mark: string;
	/** What the text showed before it. */
	readonly before: number;
}

/** Where the bracket or parenthesis that `text` opens at `start` closes; -1 where it does not. */
function closing(text: string, start: number, open: string, close: string): number {
	let depth = 0;
	for (let at = start; at < text.length; at += 1) {
		const character = text[at];
		if (character === '\\') at += 1;
		else if (character === open) depth += 1;
		else if (character === close) {
			depth -= 1;
			if (depth === 0) return at;
		}
	}
	return -1;
}

function runLength(text: string, start: number): number {
	let end = start;
	while (text[end] === text[start]) end += 1;
	return end - start;
}

/**
 * The text of a line, or of a table's cell, that is still being written, with each mark it leaves
 * open closed where it ends: what is bold, or code, or a link once it is written shows as that from
 * its first letter on, and the marks themselves, or a link's address, never show for a moment.
 */
function marked(text: string): string {
	let shown = '';
	const open: OpenMark[] = [];
	let at = 0;
	while (at < text.length) {
		const character = text[at] ?? '';
		if (character === '\\') {
			// What it escapes is not written yet.
			if (at === text.length - 1) break;
			shown += text.slice(at, at + 2);
			at += 2;
		} else if (character === '`') {
			const length = runLength(text, at);
			const marks = '`'.repeat(length);
			let end = at + length;
			while (end < text.length && !(text[end] === '`' && runLength(text, end) === length)) {
				end += text[end] === '`' ? runLength(text, end) : 1;
			}
			if (end < text.length) {
				shown += text.slice(at, end + length);
				at = end + length;
			} else {
				const code = text.slice(at + length).replace(/`+$/u, '');
				if (code.trim() !== '') shown += `${marks}${code}${marks}`;
				at = text.length;
			}
		} else if (character === '[' || (character === '!' && text[at + 1] === '[')) {
			const bracket = character === '[' ? at : at + 1;
			const end = closing(text, bracket, '[', ']');
			const address = end !== -1 && text[end + 1] === '(' ? closing(text, end + 1, '(', ')') : -1;
			if (address !== -1) {
				shown += text.slice(at, address + 1);
				at = address + 1;
			} else if (end === -1 || end === text.length - 1 || text[end + 1] === '(') {
				// The rest is a link whose address is not written yet, which shows as its text.
				shown += marked(text.slice(bracket + 1, end === -1 ? text.length : end));
				at = text.length;
			} else {
				shown += text.slice(at, bracket + 1);
				at = bracket + 1;
			}
		} else if (character === '*' || character === '_' || character === '~') {
			const length = runLength(text, at);
			const before = text[at - 1] ?? ' ';
			const after = text[at + length] ?? '';
			const last = open.at(-1);
			if (last?.mark[0] === character && !/\s/u.test(before)) {
				if (length >= last.mark.length) {
					shown += last.mark;
					open.pop();
					at += last.mark.length;
				} else if (after === '') {
					// The first part of the mark that closes it.
					at = text.length;
				} else {
					shown += text.slice(at, at + length);
					at += length;
				}
			} else {
				const known = character === '~' ? length === 2 : length <= 3;
				const opens = known && after !== '' && !ENDS.test(after) && !WORD.test(before);
				if (opens) open.push({ before: shown.length, mark: character.repeat(length) });
				// One at the end says nothing yet: it may open what is written next.
				if (after !== '' || !known) shown += text.slice(at, at + length);
				at += length;
			}
		} else {
			shown += character;
			at += 1;
		}
	}
	for (let mark = open.pop(); mark !== undefined; mark = open.pop()) {
		const kept = shown.trimEnd();
		shown =
			kept.length > mark.before + mark.mark.length ? kept + mark.mark : kept.slice(0, mark.before);
	}
	return shown;
}

/**
 * The last line of a message still being written, `line`, as it shows until it is written to its
 * end: with each mark it leaves open closed, and nothing of one that holds only the marks a line
 * starts with, which could still turn into something else, such as a list's dash that under a line of
 * text would make a heading of it.
 */
export function markWrittenLine(line: string): string {
	if (MARKS_ONLY.test(line)) return '';
	const cell = line.trimStart().startsWith('|') ? line.lastIndexOf('|') + 1 : 0;
	const start = cell === 0 ? (PREFIX.exec(line)?.[0].length ?? 0) : cell;
	return line.slice(0, start) + marked(line.slice(start));
}
