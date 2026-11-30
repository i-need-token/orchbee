// Only where the runtime has one; without it each code point counts as a character.
const GRAPHEMES =
	typeof Intl.Segmenter === 'function'
		? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
		: null;

/**
 * The column VS Code's status bar shows for the model column `column` of a line: a tab reaches the
 * next tab stop and every other code point counts one.
 */
export function statusbarColumn(lineContent: string, column: number, tabSize: number): number {
	let shown = 0;
	for (const character of lineContent.slice(0, Math.max(0, column - 1))) {
		shown = character === '\t' ? nextTabStop(shown, tabSize) : shown + 1;
	}
	return shown + 1;
}

/**
 * VS Code's visible column, from 0, at the model column `column` of a line: a tab reaches the next
 * tab stop, a wide character or an emoji takes two, and any other character one.
 */
export function visibleColumn(lineContent: string, column: number, tabSize: number): number {
	let shown = 0;
	for (const character of characters(lineContent.slice(0, Math.max(0, column - 1)))) {
		shown = nextVisibleColumn(character, shown, tabSize);
	}
	return shown;
}

/**
 * The model column of a line nearest VS Code's visible column `shown`, from 0: a visible column
 * inside a character goes to the nearer side of it, and the earlier side on a tie.
 */
export function columnFromVisibleColumn(
	lineContent: string,
	shown: number,
	tabSize: number,
): number {
	if (shown <= 0) return 1;
	let before = 0;
	let beforeColumn = 1;
	let offset = 0;
	for (const character of characters(lineContent)) {
		offset += character.length;
		const after = nextVisibleColumn(character, before, tabSize);
		if (after >= shown) return after - shown < shown - before ? offset + 1 : beforeColumn;
		before = after;
		beforeColumn = offset + 1;
	}
	return lineContent.length + 1;
}

function characters(text: string): Iterable<string> {
	return GRAPHEMES === null ? text : Array.from(GRAPHEMES.segment(text), ({ segment }) => segment);
}

function nextTabStop(shown: number, tabSize: number): number {
	return shown + tabSize - (shown % tabSize);
}

/** The visible column after `character`, which its first code point measures. */
function nextVisibleColumn(character: string, shown: number, tabSize: number): number {
	const codePoint = character.codePointAt(0) ?? 0;
	if (codePoint === 0x09) return nextTabStop(shown, tabSize);
	return isWide(codePoint) ? shown + 2 : shown + 1;
}

/** VS Code's `isFullWidthCharacter` and `isEmojiImprecise`, its cheap test for two columns. */
function isWide(codePoint: number): boolean {
	return (
		(codePoint >= 0x2e80 && codePoint <= 0xd7af) ||
		(codePoint >= 0xf900 && codePoint <= 0xfaff) ||
		(codePoint >= 0xff01 && codePoint <= 0xff5e) ||
		(codePoint >= 0x1f1e6 && codePoint <= 0x1f1ff) ||
		codePoint === 8986 ||
		codePoint === 8987 ||
		codePoint === 9200 ||
		codePoint === 9203 ||
		(codePoint >= 9728 && codePoint <= 10175) ||
		codePoint === 11088 ||
		codePoint === 11093 ||
		(codePoint >= 127744 && codePoint <= 128591) ||
		(codePoint >= 128640 && codePoint <= 128764) ||
		(codePoint >= 128992 && codePoint <= 129008) ||
		(codePoint >= 129280 && codePoint <= 129535) ||
		(codePoint >= 129648 && codePoint <= 129782)
	);
}
