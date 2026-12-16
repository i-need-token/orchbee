/** Where a match is in a preview, as a range names a place. */
export interface MarkdownFindMatch extends StaticRangeInit {
	readonly endContainer: Text;
	readonly endOffset: number;
	/** How much of the preview's text, as find compares it, comes before. */
	readonly position: number;
	readonly startContainer: Text;
	readonly startOffset: number;
}

/** A preview's text as find compares it, and where each of its characters comes from. */
export interface MarkdownFindText {
	/** Each run of text that a match stays within ends with a line break, which no one types. */
	readonly folded: string;
	readonly nodes: readonly Text[];
	/**
	 * For each character of `folded`, and for its end, how many characters of the nodes' texts come
	 * before the one it was folded from.
	 */
	readonly offsets: readonly number[];
	/** For each node, how many characters the nodes before it hold. */
	readonly starts: readonly number[];
}

/** The elements whose text runs on from the text before them into the text after. */
const INLINE: ReadonlySet<string> = new Set(
	(
		'a abbr b bdo cite code del dfn em i ins kbd mark q ruby s samp small span strike strong sub ' +
		'sup time tt u var wbr'
	).split(' '),
);
/** The elements that show no text of the document. */
const WITHOUT_TEXT: ReadonlySet<string> = new Set(['button', 'rp']);
const COLLAPSIBLE = /[\t\n\f\r ]/u;
/** Accents, and what shows nothing by itself, such as soft hyphens and variation selectors. */
const IGNORED = /[\u0300-\u036F\uFE00-\uFE0F\p{Cf}]/gu;
const QUOTES: ReadonlyMap<string, string> = new Map([
	['\u05F3', "'"],
	['\u05F4', '"'],
	['\u2018', "'"],
	['\u2019', "'"],
	['\u201C', '"'],
	['\u201D', '"'],
]);

const foldedCharacters = new Map<string, string>();

/** What a character compares as: without its case and its accents, as Chromium's find compares. */
function foldCharacter(character: string): string {
	let folded = foldedCharacters.get(character);
	if (folded === undefined) {
		const plain = QUOTES.get(character) ?? character.normalize('NFKD').replace(IGNORED, '');
		// A syllable is put together again, or others that start with its parts would be found in it.
		folded = plain.normalize('NFC').toUpperCase().toLowerCase();
		foldedCharacters.set(character, folded);
	}
	return folded;
}

/** Text in which no character folds to anything but its lower case. */
const ASCII = /^\p{ASCII}*$/u;

/**
 * A text kept as data rather than shown, as find compares it: each character folded as in a preview,
 * so what finds a text in its data finds it where it shows.
 */
export function foldFindText(text: string): string {
	if (ASCII.test(text)) return text.toLowerCase();
	const folded: string[] = [];
	for (const character of text) folded.push(foldCharacter(character));
	return folded.join('');
}

/** The text of a preview as find compares it, which holds while the preview does not change. */
export function readFindText(root: Element): MarkdownFindText {
	const folded: string[] = [];
	const nodes: Text[] = [];
	const offsets: number[] = [];
	const starts: number[] = [];
	let length = 0;
	/** Where the whitespace starts that shows as one space once more text of the run follows. */
	let space: number | null = null;
	/** Whether the run has no text yet. */
	let fresh = true;
	const put = (characters: string, offset: number): void => {
		for (let index = 0; index < characters.length; index += 1) {
			folded.push(characters.charAt(index));
			offsets.push(offset);
		}
	};
	const endRun = (): void => {
		if (!fresh) put('\n', space ?? length);
		fresh = true;
		space = null;
	};
	const take = (node: Text, preformatted: boolean): void => {
		nodes.push(node);
		starts.push(length);
		let offset = length;
		for (const character of node.data) {
			if (!preformatted && COLLAPSIBLE.test(character)) {
				space ??= offset;
			} else {
				if (space !== null && !fresh) put(' ', space);
				space = null;
				fresh = false;
				put(foldCharacter(character), offset);
			}
			offset += character.length;
		}
		length = offset;
	};
	const visit = (parent: Element, preformatted: boolean): void => {
		for (const child of parent.childNodes) {
			if (child instanceof Text) take(child, preformatted);
			if (!(child instanceof Element) || WITHOUT_TEXT.has(child.localName)) continue;
			const inline = INLINE.has(child.localName);
			if (!inline) endRun();
			visit(child, preformatted || child.localName === 'pre');
			if (!inline) endRun();
		}
	};
	visit(root, false);
	endRun();
	offsets.push(length);
	return { folded: folded.join(''), nodes, offsets, starts };
}

/** The last index whose value is below `limit`, of values in order; -1 for none. */
function lastBelow(values: readonly number[], limit: number): number {
	let low = 0;
	let high = values.length;
	while (low < high) {
		const middle = Math.floor((low + high) / 2);
		if ((values[middle] ?? limit) < limit) low = middle + 1;
		else high = middle;
	}
	return low - 1;
}

/** Where the characters of `folded` from `start` to `end` are in the preview. */
function placeOf(
	{ nodes, offsets, starts }: MarkdownFindText,
	start: number,
	end: number,
): MarkdownFindMatch | null {
	const from = offsets[start];
	const last = offsets[end - 1];
	if (from === undefined || last === undefined) return null;
	// One character may fold to several, of which each stands for the whole.
	let after = end;
	while (offsets[after] === last) after += 1;
	const to = offsets[after];
	if (to === undefined) return null;
	const first = lastBelow(starts, from + 1);
	const final = lastBelow(starts, to);
	const startContainer = nodes[first];
	const endContainer = nodes[final];
	if (startContainer === undefined || endContainer === undefined) return null;
	return {
		endContainer,
		endOffset: to - (starts[final] ?? 0),
		position: start,
		startContainer,
		startOffset: from - (starts[first] ?? 0),
	};
}

/**
 * The matches of a text in a preview's text, in order and none over another, as Chromium's find in
 * page, which VS Code's preview uses, finds them: whatever the case and the accents, through markup
 * within a line of text but not from one block into another, and with whitespace as it shows.
 */
export function findInMarkdown(
	text: MarkdownFindText,
	query: string,
): readonly MarkdownFindMatch[] {
	const needle = Array.from(query, foldCharacter).join('');
	if (needle === '') return [];
	const matches: MarkdownFindMatch[] = [];
	let at = text.folded.indexOf(needle);
	while (at >= 0) {
		const end = at + needle.length;
		const match = placeOf(text, at, end);
		if (match !== null) matches.push(match);
		at = text.folded.indexOf(needle, end);
	}
	return matches;
}
