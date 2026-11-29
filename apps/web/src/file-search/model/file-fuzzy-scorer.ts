/**
 * VS Code's fuzzy scorer for Quick Open, over UTF-16 units as JavaScript strings hold them, so that
 * its scores and highlights agree with the port the backend's file lists score with.
 */

/** A highlighted span of a label or a description, `[start, end)` in UTF-16 units. */
export type FuzzyRange = readonly [start: number, end: number];

/** The separator of the machine whose paths are scored. */
export type FuzzySeparator = '/' | '\\';

/** A path the query names exactly, case aside where the machine ignores it. */
const PATH_IDENTITY_SCORE = 1 << 18;
/** The base of a label that starts with the query. */
const LABEL_PREFIX_SCORE_THRESHOLD = 1 << 17;
/** The base of any other label match; a label and description match scores below it. */
const LABEL_SCORE_THRESHOLD = 1 << 16;

/** One word of a query, as VS Code normalizes it. */
interface FuzzyQueryPiece {
	/** The word was quoted, so it matches only contiguously. */
	readonly expectContiguous: boolean;
	readonly normalized: string;
	readonly normalizedLower: string;
	/** What was typed. */
	readonly original: string;
	readonly pathNormalized: string;
}

/** A query prepared for one machine's separator. */
export interface FuzzyQuery extends FuzzyQueryPiece {
	readonly containsPathSeparator: boolean;
	/** The words of a query of several, each normalized; empty for a query of one. */
	readonly values: readonly FuzzyQueryPiece[];
}

/** What the scorer reads of an item; an empty description or path counts as none. */
export interface FuzzyItem {
	readonly description: string;
	readonly label: string;
	readonly path: string;
}

/** An item's score and the spans of its label and description that the query matched. */
export interface FuzzyItemScore {
	readonly descriptionMatches: readonly FuzzyRange[];
	readonly labelMatches: readonly FuzzyRange[];
	readonly score: number;
}

/** How the machine whose items are scored spells and compares paths. */
export interface FuzzyPathRules {
	readonly caseSensitive: boolean;
	readonly separator: FuzzySeparator;
}

const NO_ITEM_SCORE: FuzzyItemScore = Object.freeze({
	descriptionMatches: [],
	labelMatches: [],
	score: 0,
});
const NO_FUZZY_SCORE: readonly [number, readonly number[]] = [0, []];
/** Wildcards, quotes and every unit JavaScript's `\s` matches, U+FEFF among them. */
const IGNORED_QUERY_UNITS = /[*…"\s]/gu;

function prepareQueryPiece(original: string, separator: FuzzySeparator): FuzzyQueryPiece {
	const pathNormalized =
		separator === '\\' ? original.replaceAll('/', '\\') : original.replaceAll('\\', '/');
	let normalized = pathNormalized.replace(IGNORED_QUERY_UNITS, '');
	if (normalized.length > 1 && normalized.endsWith('#')) normalized = normalized.slice(0, -1);
	return {
		expectContiguous: original.startsWith('"') && original.endsWith('"'),
		normalized,
		normalizedLower: normalized.toLowerCase(),
		original,
		pathNormalized,
	};
}

/**
 * VS Code's `prepareQuery`: separators turned into the machine's, wildcards, quotes, white space
 * and a trailing `#` dropped, and the words a space parts scored one by one.
 */
export function prepareFuzzyQuery(original: string, separator: FuzzySeparator): FuzzyQuery {
	const whole = prepareQueryPiece(original, separator);
	const split = original.split(' ');
	const values =
		split.length > 1
			? split
					.map((piece) => prepareQueryPiece(piece, separator))
					.filter((piece) => piece.normalized !== '')
			: [];
	return {
		...whole,
		containsPathSeparator: whole.pathNormalized.includes(separator),
		values,
	};
}

/** Two lowercase units are the same, and `/` and `\` are the same as each other. */
function sameUnit(query: string | undefined, target: string | undefined): boolean {
	if (query === target) return true;
	return (query === '/' || query === '\\') && (target === '/' || target === '\\');
}

/** The bonus for matching right after a unit: a separator first, then other word boundaries. */
function boundaryBonus(previous: number): number {
	switch (previous) {
		case 0x2f: // /
		case 0x5c: // \
			return 5;
		case 0x5f: // _
		case 0x2d: // -
		case 0x2e: // .
		case 0x20: // space
		case 0x27: // '
		case 0x22: // "
		case 0x3a: // :
			return 4;
		default:
			return 0;
	}
}

/** The score of one matched unit, after `sequence` matched units in a row. */
function unitScore(query: string, target: string, targetIndex: number, sequence: number): number {
	let score = 1;
	if (sequence > 0) score += Math.min(sequence, 3) * 6 + Math.max(0, sequence - 3) * 3;
	if (query === target[targetIndex]) score += 1;
	if (targetIndex === 0) return score + 8;
	const bonus = boundaryBonus(target.charCodeAt(targetIndex - 1));
	if (bonus > 0) return score + bonus;
	const code = target.charCodeAt(targetIndex);
	return code >= 0x41 && code <= 0x5a && sequence === 0 ? score + 2 : score;
}

/**
 * VS Code's `scoreFuzzy`: the best score of the query's units in order over the target, and where
 * they matched. Lowercasing may lengthen a string, which is read at the original's indexes, as
 * VS Code reads it.
 */
function scoreFuzzy(
	target: string,
	query: string,
	queryLower: string,
	allowNonContiguous: boolean,
): readonly [number, readonly number[]] {
	const targetLength = target.length;
	const queryLength = query.length;
	if (targetLength === 0 || queryLength === 0 || targetLength < queryLength) return NO_FUZZY_SCORE;
	const targetLower = target.toLowerCase();
	let found = 0;
	for (let index = 0; index < targetLength && found < queryLength; index += 1) {
		if (sameUnit(queryLower[found], targetLower[index])) found += 1;
	}
	if (found < queryLength) return NO_FUZZY_SCORE;
	const scores = new Int32Array(queryLength * targetLength);
	const matches = new Int32Array(queryLength * targetLength);
	for (let queryIndex = 0; queryIndex < queryLength; queryIndex += 1) {
		const offset = queryIndex * targetLength;
		const queryUnit = query.charAt(queryIndex);
		const queryLowerUnit = queryLower[queryIndex];
		for (let targetIndex = 0; targetIndex < targetLength; targetIndex += 1) {
			const current = offset + targetIndex;
			const leftScore = targetIndex > 0 ? (scores[current - 1] ?? 0) : 0;
			scores[current] = leftScore;
			matches[current] = 0;
			if (!sameUnit(queryLowerUnit, targetLower[targetIndex])) continue;
			const diagonal = queryIndex > 0 && targetIndex > 0 ? current - targetLength - 1 : -1;
			const diagonalScore = diagonal < 0 ? 0 : (scores[diagonal] ?? 0);
			// Past the first unit, a match continues one the unit before had.
			if (queryIndex > 0 && diagonalScore === 0) continue;
			const sequence = diagonal < 0 ? 0 : (matches[diagonal] ?? 0);
			const score = diagonalScore + unitScore(queryUnit, target, targetIndex, sequence);
			if (
				score >= leftScore &&
				(allowNonContiguous || queryIndex > 0 || targetLower.startsWith(queryLower, targetIndex))
			) {
				matches[current] = sequence + 1;
				scores[current] = score;
			}
		}
	}
	const positions: number[] = [];
	let queryIndex = queryLength - 1;
	let targetIndex = targetLength - 1;
	while (queryIndex >= 0 && targetIndex >= 0) {
		if (matches[queryIndex * targetLength + targetIndex] === 0) {
			targetIndex -= 1;
		} else {
			positions.push(targetIndex);
			queryIndex -= 1;
			targetIndex -= 1;
		}
	}
	positions.reverse();
	return [scores[queryLength * targetLength - 1] ?? 0, positions];
}

/** Matched positions as spans, each run of adjacent positions one span. */
function spans(positions: readonly number[]): FuzzyRange[] {
	const result: [number, number][] = [];
	for (const position of positions) {
		const last = result.at(-1);
		if (last !== undefined && last[1] === position) last[1] += 1;
		else result.push([position, position + 1]);
	}
	return result;
}

/** Spans in order, those that overlap or touch merged. */
function normalizeSpans(ranges: readonly FuzzyRange[]): FuzzyRange[] {
	const merged: [number, number][] = [];
	for (const [start, end] of [...ranges].sort((one, other) => one[0] - other[0])) {
		const last = merged.at(-1);
		if (last === undefined || last[1] < start || end < last[0]) {
			merged.push([start, end]);
		} else {
			last[0] = Math.min(last[0], start);
			last[1] = Math.max(last[1], end);
		}
	}
	return merged;
}

/**
 * VS Code's `compareSubstringIgnoreCase` over the first `end` units of both strings: ASCII letters
 * fold, and at the first difference past ASCII the rest of each lowercases and compares whole, so
 * a lowercase that lengthens one tells them apart.
 */
function compareIgnoreCase(one: string, other: string, end: number): number {
	for (let index = 0; index < end; index += 1) {
		let codeA = one.charCodeAt(index);
		let codeB = other.charCodeAt(index);
		if (codeA === codeB) continue;
		if (codeA >= 128 || codeB >= 128) {
			const restA = one.slice(index, end).toLowerCase();
			const restB = other.slice(index, end).toLowerCase();
			if (restA === restB) return 0;
			return restA < restB ? -1 : 1;
		}
		if (codeA >= 0x61 && codeA <= 0x7a) codeA -= 32;
		if (codeB >= 0x61 && codeB <= 0x7a) codeB -= 32;
		if (codeA !== codeB) return codeA - codeB;
	}
	return 0;
}

function startsWithIgnoreCase(text: string, candidate: string): boolean {
	return (
		candidate.length <= text.length && compareIgnoreCase(text, candidate, candidate.length) === 0
	);
}

function equalsIgnoreCase(one: string, other: string): boolean {
	return one.length === other.length && compareIgnoreCase(one, other, one.length) === 0;
}

function scorePiece(
	item: FuzzyItem,
	piece: FuzzyQueryPiece,
	preferLabel: boolean,
	allowNonContiguous: boolean,
	separator: FuzzySeparator,
): FuzzyItemScore {
	const allow = allowNonContiguous && !piece.expectContiguous;
	const { description, label } = item;
	if (preferLabel || description === '') {
		const [score, positions] = scoreFuzzy(label, piece.normalized, piece.normalizedLower, allow);
		if (score !== 0) {
			const prefix = startsWithIgnoreCase(label, piece.normalized);
			const base = prefix
				? LABEL_PREFIX_SCORE_THRESHOLD + Math.round((piece.normalized.length / label.length) * 100)
				: LABEL_SCORE_THRESHOLD;
			return {
				descriptionMatches: [],
				labelMatches: prefix ? [[0, piece.normalized.length]] : spans(positions),
				score: base + score,
			};
		}
	}
	if (description === '') return NO_ITEM_SCORE;
	const prefix = item.path === '' ? description : `${description}${separator}`;
	const [score, positions] = scoreFuzzy(
		`${prefix}${label}`,
		piece.normalized,
		piece.normalizedLower,
		allow,
	);
	if (score === 0) return NO_ITEM_SCORE;
	const labelMatches: FuzzyRange[] = [];
	const descriptionMatches: FuzzyRange[] = [];
	const length = prefix.length;
	for (const [start, end] of spans(positions)) {
		if (start < length && end > length) {
			labelMatches.push([0, end - length]);
			descriptionMatches.push([start, length]);
		} else if (start >= length) {
			labelMatches.push([start - length, end - length]);
		} else {
			descriptionMatches.push([start, end]);
		}
	}
	return { descriptionMatches, labelMatches, score };
}

/**
 * VS Code's `scoreItemFuzzy`: the query's score on an item's label, else on its description and
 * label, every word of a query of several needing one. A query naming the item's path exactly beats
 * every other match. History matches only contiguously, so its caller allows no gaps.
 */
export function scoreFuzzyItem(
	item: FuzzyItem,
	query: FuzzyQuery,
	allowNonContiguous: boolean,
	rules: FuzzyPathRules,
): FuzzyItemScore {
	if (query.normalized === '' || item.label === '') return NO_ITEM_SCORE;
	const { path } = item;
	const identical =
		path !== '' &&
		(rules.caseSensitive
			? query.pathNormalized === path
			: equalsIgnoreCase(query.pathNormalized, path));
	if (identical) {
		return {
			descriptionMatches: item.description === '' ? [] : [[0, item.description.length]],
			labelMatches: [[0, item.label.length]],
			score: PATH_IDENTITY_SCORE,
		};
	}
	const preferLabel = path === '' || !query.containsPathSeparator;
	if (query.values.length <= 1) {
		return scorePiece(item, query, preferLabel, allowNonContiguous, rules.separator);
	}
	let score = 0;
	const labelMatches: FuzzyRange[] = [];
	const descriptionMatches: FuzzyRange[] = [];
	for (const piece of query.values) {
		const scored = scorePiece(item, piece, preferLabel, allowNonContiguous, rules.separator);
		if (scored.score === 0) return NO_ITEM_SCORE;
		score += scored.score;
		labelMatches.push(...scored.labelMatches);
		descriptionMatches.push(...scored.descriptionMatches);
	}
	return {
		descriptionMatches: normalizeSpans(descriptionMatches),
		labelMatches: normalizeSpans(labelMatches),
		score,
	};
}

/** The span from the first label match's start to the last one's end, the shorter first. */
function compareMatchLength(one: readonly FuzzyRange[], other: readonly FuzzyRange[]): number {
	const [firstA, lastA, firstB, lastB] = [one[0], one.at(-1), other[0], other.at(-1)];
	if (firstA === undefined || lastA === undefined) return firstB === undefined ? 0 : 1;
	if (firstB === undefined || lastB === undefined) return -1;
	return lastA[1] - firstA[0] - (lastB[1] - firstB[0]);
}

/** How far the matches spread over the description and the label. */
function matchDistance(item: FuzzyItem, score: FuzzyItemScore): number {
	const firstDescription = score.descriptionMatches[0];
	const firstLabel = score.labelMatches[0];
	const start = (firstDescription ?? firstLabel)?.[0] ?? -1;
	const lastLabel = score.labelMatches.at(-1);
	const lastDescription = score.descriptionMatches.at(-1);
	let end = -1;
	if (lastLabel !== undefined) {
		end = lastLabel[1];
		if (lastDescription !== undefined) end += item.description.length;
	} else if (lastDescription !== undefined) {
		end = lastDescription[1];
	}
	return end - start;
}

/**
 * Orders items the way VS Code's `compareItemsByFuzzyScore` does, under one query. Names that tie on
 * everything else go by the locale's numeric collation, as VS Code's `compareFileNames` does.
 */
export class FuzzyItemComparer {
	private readonly collator: Intl.Collator;

	public constructor(locale: string) {
		this.collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
	}

	/** Below zero when `one` goes first. */
	public compare(
		one: FuzzyItem,
		oneScore: FuzzyItemScore,
		other: FuzzyItem,
		otherScore: FuzzyItemScore,
		query: FuzzyQuery,
	): number {
		const [scoreA, scoreB] = [oneScore.score, otherScore.score];
		if ((scoreA === PATH_IDENTITY_SCORE || scoreB === PATH_IDENTITY_SCORE) && scoreA !== scoreB) {
			return scoreA === PATH_IDENTITY_SCORE ? -1 : 1;
		}
		if (scoreA > LABEL_SCORE_THRESHOLD || scoreB > LABEL_SCORE_THRESHOLD) {
			if (scoreA !== scoreB) return scoreA > scoreB ? -1 : 1;
			if (scoreA < LABEL_PREFIX_SCORE_THRESHOLD && scoreB < LABEL_PREFIX_SCORE_THRESHOLD) {
				const byLength = compareMatchLength(oneScore.labelMatches, otherScore.labelMatches);
				if (byLength !== 0) return byLength;
			}
			if (one.label.length !== other.label.length) return one.label.length - other.label.length;
		}
		if (scoreA !== scoreB) return scoreA > scoreB ? -1 : 1;
		const labelA = oneScore.labelMatches.length > 0;
		const labelB = otherScore.labelMatches.length > 0;
		if (labelA !== labelB) return labelA ? -1 : 1;
		const distanceA = matchDistance(one, oneScore);
		const distanceB = matchDistance(other, otherScore);
		if (distanceA !== 0 && distanceB !== 0 && distanceA !== distanceB) {
			return distanceB > distanceA ? -1 : 1;
		}
		return this.fallback(one, other, query);
	}

	/** Shorter texts first, then the label, the description and the path as names. */
	private fallback(one: FuzzyItem, other: FuzzyItem, query: FuzzyQuery): number {
		const lengthA = one.label.length + one.description.length;
		const lengthB = other.label.length + other.description.length;
		if (lengthA !== lengthB) return lengthA - lengthB;
		const paths = one.path !== '' && other.path !== '';
		if (paths && one.path.length !== other.path.length) return one.path.length - other.path.length;
		const lookFor = query.normalized;
		if (one.label !== other.label) return this.compareAnything(one.label, other.label, lookFor);
		if (
			one.description !== '' &&
			other.description !== '' &&
			one.description !== other.description
		) {
			return this.compareAnything(one.description, other.description, lookFor);
		}
		if (paths && one.path !== other.path)
			return this.compareAnything(one.path, other.path, lookFor);
		return 0;
	}

	/**
	 * VS Code's `compareAnything`: a name that starts with the query first, the shorter of two that
	 * do; then one that ends with it; then by name.
	 */
	private compareAnything(one: string, other: string, lookFor: string): number {
		const a = one.toLowerCase();
		const b = other.toLowerCase();
		const prefixA = a.startsWith(lookFor);
		if (prefixA !== b.startsWith(lookFor)) return prefixA ? -1 : 1;
		if (prefixA && a.length !== b.length) return a.length - b.length;
		const suffixA = a.endsWith(lookFor);
		if (suffixA !== b.endsWith(lookFor)) return suffixA ? -1 : 1;
		const order = this.collator.compare(a, b);
		if (order !== 0 || a === b) return order;
		// The numeric collation ties `foo1` and `foo01`; the code units part them.
		return a < b ? -1 : 1;
	}
}

/**
 * VS Code's `top`: the first `count` items in order. Past those, an item goes in only when it orders
 * strictly before the last one kept, so the earlier of two that tie stays.
 */
export function topItems<T>(
	items: readonly T[],
	compare: (one: T, other: T) => number,
	count: number,
): T[] {
	if (count <= 0) return [];
	const kept = items.slice(0, count).sort(compare);
	for (const item of items.slice(count)) {
		const last = kept.at(-1);
		if (last === undefined || compare(item, last) >= 0) continue;
		kept.pop();
		// The first kept item that orders after it, as VS Code's binary search finds it.
		let low = 0;
		let high = kept.length;
		while (low < high) {
			const middle = Math.floor((low + high) / 2);
			const other = kept[middle];
			if (other !== undefined && compare(item, other) < 0) high = middle;
			else low = middle + 1;
		}
		kept.splice(low, 0, item);
	}
	return kept;
}
