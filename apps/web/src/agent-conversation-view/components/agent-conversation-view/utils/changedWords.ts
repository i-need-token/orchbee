import type { DiffLine } from './diffLines';

/** A part of a line, from `start` up to `end`. */
export interface LinePart {
	readonly start: number;
	readonly end: number;
}

/** Two lines tell what changed between them only where they have at least this much in common. */
const LEAST_ALIKE = 0.4;
/** Blocks with more lines than this against each other are not compared line by line. */
const MOST_PAIRS = 2500;

const WORD = /[\p{L}\p{N}_$]/u;

/** Whether a word goes on across `at`, between the character before it and the one there. */
function insideWord(text: string, at: number): boolean {
	return WORD.test(text[at - 1] ?? '') && WORD.test(text[at] ?? '');
}

interface Compared {
	/** How much of the longer line the two have in common, from 0 to 1. */
	readonly alike: number;
	readonly now: LinePart;
	readonly old: LinePart;
}

/** What differs between two lines, in whole words, by what they start and end with alike. */
function compared(old: string, now: string): Compared {
	const shorter = Math.min(old.length, now.length);
	let start = 0;
	while (start < shorter && old[start] === now[start]) start += 1;
	let end = 0;
	while (end < shorter - start && old.at(-1 - end) === now.at(-1 - end)) end += 1;
	const alike = (start + end) / Math.max(old.length, now.length, 1);
	while (start > 0 && (insideWord(old, start) || insideWord(now, start))) start -= 1;
	while (end > 0 && (insideWord(old, old.length - end) || insideWord(now, now.length - end))) {
		end -= 1;
	}
	return {
		alike,
		now: { end: now.length - end, start },
		old: { end: old.length - end, start },
	};
}

/**
 * The words that changed in the lines of a change, by the line's place: each removed line against the
 * added one that took its place, which is the next of those after it that is much like it. A line that
 * nothing took the place of, or that something quite different did, has none, since all of it changed.
 */
export function changedWords(lines: readonly DiffLine[]): ReadonlyMap<number, LinePart> {
	const words = new Map<number, LinePart>();
	for (let at = 0; at < lines.length;) {
		const removedFrom = at;
		while (lines[at]?.kind === 'removed') at += 1;
		const addedFrom = at;
		while (lines[at]?.kind === 'added') at += 1;
		const removed = addedFrom - removedFrom;
		const added = at - addedFrom;
		if (removed === 0 || added === 0) {
			// Neither kind, or only one of them: nothing to compare here.
			if (at === removedFrom) at += 1;
			continue;
		}
		if (removed * added > MOST_PAIRS) continue;
		let next = addedFrom;
		for (let index = removedFrom; index < addedFrom; index += 1) {
			const old = lines[index]?.text ?? '';
			for (let other = next; other < at; other += 1) {
				const { alike, now, old: gone } = compared(old, lines[other]?.text ?? '');
				if (alike < LEAST_ALIKE) continue;
				if (gone.end > gone.start) words.set(index, gone);
				if (now.end > now.start) words.set(other, now);
				next = other + 1;
				break;
			}
		}
	}
	return words;
}
