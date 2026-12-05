/** A matched span of a text, `[start, end)` in UTF-16 units. */
export type SearchMatchRange = readonly [start: number, end: number];

/** What a search finds an item by. */
export interface SearchMatchItem {
	/** Reviewed words that find the item without showing where, as "dark mode" finds the theme. */
	readonly aliases?: readonly string[] | undefined;
	/** The item's name in the other language, which a term matches as it does the name. */
	readonly alternateName?: string | undefined;
	/** Supporting text, such as a category, a description or a folder, which matches last. */
	readonly detail?: string | undefined;
	/** The item's name, as it shows. */
	readonly name: string;
	/**
	 * A file's path from its root. A file alone also matches a term whose letters come in order in
	 * its name, or along its path for a term with `/`, either slash parting its folders.
	 */
	readonly path?: string | undefined;
}

/** How well an item matched a query, and what of it to highlight. */
export interface SearchMatch {
	/** The matched spans of the other-language name; null when no term matched it. */
	readonly alternateName: readonly SearchMatchRange[] | null;
	readonly detail: readonly SearchMatchRange[];
	readonly name: readonly SearchMatchRange[];
	/** Lower is better: the sum of each term's best tier, one less for an exact name. */
	readonly score: number;
}

/**
 * A query's terms: its words, in compatibility form and lower case, each of which must match. They
 * fold character by character as the texts they match do, so "New Project…" finds itself.
 */
export function searchTerms(query: string): readonly string[] {
	return foldedString(query).split(/\s+/u).filter(Boolean);
}

/** No query: everything matches, and nothing shows as matched. */
const NO_SEARCH_MATCH: SearchMatch = Object.freeze({
	alternateName: null,
	detail: Object.freeze([]),
	name: Object.freeze([]),
	score: 0,
});

/**
 * How an item matches a query's terms, or null when one term matches nothing. Each term takes its
 * best tier, lower first: the start of the name (1), the start of a word in it (2), the initials of
 * words in a row (3, for two or more letters and digits), anywhere in the name (4), an alias (5), the
 * detail (6), and for a file, letters in order (7). The other-language name weighs as the name does.
 * A query that is the whole name, in either language, matches one better still.
 */
export function matchSearchItem(
	item: SearchMatchItem,
	terms: readonly string[],
): SearchMatch | null {
	if (terms.length === 0) return NO_SEARCH_MATCH;
	const name = foldedText(item.name);
	const alternate = item.alternateName === undefined ? null : foldedText(item.alternateName);
	const detail = item.detail === undefined ? null : foldedText(item.detail);
	const aliases = (item.aliases ?? []).map(foldedString);
	const nameRanges: SearchMatchRange[] = [];
	const alternateRanges: SearchMatchRange[] = [];
	const detailRanges: SearchMatchRange[] = [];
	let alternateMatched = false;
	let score = 0;
	for (const term of terms) {
		const found = termMatch(term, { aliases, alternate, detail, name, path: item.path });
		if (found === null) return null;
		score += found.tier;
		switch (found.field) {
			case 'alternate':
				alternateMatched = true;
				alternateRanges.push(...found.ranges);
				break;
			case 'detail':
				detailRanges.push(...found.ranges);
				break;
			case 'name':
				nameRanges.push(...found.ranges);
				break;
			case 'alias':
			case 'path':
				break;
		}
	}
	const whole = terms.join(' ');
	if (name.text === whole || alternate?.text === whole) score -= 1;
	return {
		alternateName: alternateMatched ? mergedRanges(alternateRanges) : null,
		detail: mergedRanges(detailRanges),
		name: mergedRanges(nameRanges),
		score,
	};
}

/** A text folded for matching, the same length as it shows, and where its words start. */
interface FoldedText {
	readonly starts: readonly number[];
	readonly text: string;
}

interface TermMatch {
	readonly field: 'alias' | 'alternate' | 'detail' | 'name' | 'path';
	readonly ranges: readonly SearchMatchRange[];
	readonly tier: number;
}

/** An item's texts, folded for matching. */
interface FoldedItem {
	/** Aliases show nowhere, so they fold as the terms do and keep no word starts. */
	readonly aliases: readonly string[];
	readonly alternate: FoldedText | null;
	readonly detail: FoldedText | null;
	readonly name: FoldedText;
	readonly path: string | undefined;
}

const ALIAS_TIER = 5;
const DETAIL_TIER = 6;
const FILE_TIER = 7;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const DIGIT = /\p{N}/u;
const UPPER = /\p{Lu}/u;
const LOWER = /\p{Ll}/u;
/** Scripts written without spaces, where each character starts a word. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const INITIALS = /^[a-z0-9]{2,}$/u;

/**
 * Folds each character to its compatibility form in lower case where that keeps its length, so that
 * a matched span of the folded text is the same span of the text as it shows.
 */
function foldedText(text: string): FoldedText {
	let folded = '';
	const starts: number[] = [];
	let previous = '';
	let index = 0;
	for (const character of text) {
		folded += foldedCharacter(character);
		if (startsWord(character, previous)) starts.push(index);
		previous = character;
		index += character.length;
	}
	return { starts, text: folded };
}

function foldedString(text: string): string {
	return Array.from(text, foldedCharacter).join('');
}

function foldedCharacter(character: string): string {
	const compatible = character.normalize('NFKC').toLowerCase();
	if (compatible.length === character.length) return compatible;
	const lower = character.toLowerCase();
	return lower.length === character.length ? lower : character;
}

/** A letter or digit after anything else, a capital after a small letter, a digit after a letter. */
function startsWord(character: string, previous: string): boolean {
	if (!LETTER_OR_DIGIT.test(character)) return false;
	if (previous === '' || !LETTER_OR_DIGIT.test(previous) || UNSPACED.test(character)) return true;
	if (UPPER.test(character) && LOWER.test(previous)) return true;
	return DIGIT.test(character) && !DIGIT.test(previous);
}

/** A term's best match in an item; the name wins a tie with the other-language name. */
function termMatch(term: string, item: FoldedItem): TermMatch | null {
	const inName = withField(matchText(term, item.name), 'name');
	const inAlternate =
		item.alternate === null ? null : withField(matchText(term, item.alternate), 'alternate');
	const named = inAlternate !== null && (inName === null || inAlternate.tier < inName.tier);
	const best = named ? inAlternate : inName;
	if (best !== null) return best;
	if (item.aliases.some((alias) => alias.includes(term))) {
		return { field: 'alias', ranges: [], tier: ALIAS_TIER };
	}
	const inDetail =
		item.detail === null ? null : withField(matchText(term, item.detail), 'detail', DETAIL_TIER);
	if (inDetail !== null) return inDetail;
	return item.path === undefined ? null : fileMatch(term, item.name, item.path);
}

function withField(
	found: { readonly ranges: readonly SearchMatchRange[]; readonly tier: number } | null,
	field: TermMatch['field'],
	tier?: number,
): TermMatch | null {
	return found === null ? null : { field, ranges: found.ranges, tier: tier ?? found.tier };
}

/** A term's best place in a text: its start, a word's start, initials, or anywhere. */
function matchText(
	term: string,
	{ starts, text }: FoldedText,
): { readonly ranges: readonly SearchMatchRange[]; readonly tier: number } | null {
	if (text.startsWith(term)) return { ranges: [[0, term.length]], tier: 1 };
	for (const start of starts) {
		if (text.startsWith(term, start)) return { ranges: [[start, start + term.length]], tier: 2 };
	}
	const initials = initialsOf(term, text, starts);
	if (initials !== null) return { ranges: initials, tier: 3 };
	const at = text.indexOf(term);
	return at < 0 ? null : { ranges: [[at, at + term.length]], tier: 4 };
}

/** Where a term's letters start words in a row, as `tfb` does in Toggle File Bar. */
function initialsOf(
	term: string,
	text: string,
	starts: readonly number[],
): readonly SearchMatchRange[] | null {
	if (!INITIALS.test(term)) return null;
	for (let first = 0; first + term.length <= starts.length; first += 1) {
		const run = starts.slice(first, first + term.length);
		if (run.every((start, place) => text[start] === term[place])) {
			return run.map((start) => [start, start + 1] as const);
		}
	}
	return null;
}

/** A file's letters in order: in its name, or along its path for a term with `/`. */
function fileMatch(term: string, name: FoldedText, path: string): TermMatch | null {
	const inName = subsequence(term, name.text);
	if (inName !== null) return { field: 'name', ranges: inName, tier: FILE_TIER };
	if (!term.includes('/')) return null;
	if (subsequence(term, foldedText(path.replaceAll('\\', '/')).text) === null) return null;
	return { field: 'path', ranges: [], tier: FILE_TIER };
}

function subsequence(term: string, text: string): readonly SearchMatchRange[] | null {
	const ranges: SearchMatchRange[] = [];
	let next = 0;
	for (let index = 0; index < text.length && next < term.length; index += 1) {
		if (text[index] !== term[next]) continue;
		ranges.push([index, index + 1]);
		next += 1;
	}
	return next === term.length ? ranges : null;
}

/** Spans in order, those that touch or overlap joined. */
function mergedRanges(ranges: readonly SearchMatchRange[]): readonly SearchMatchRange[] {
	const sorted = [...ranges].sort((one, other) => one[0] - other[0] || one[1] - other[1]);
	const merged: [number, number][] = [];
	for (const [start, end] of sorted) {
		const last = merged.at(-1);
		if (last !== undefined && start <= last[1]) last[1] = Math.max(last[1], end);
		else merged.push([start, end]);
	}
	return merged;
}
