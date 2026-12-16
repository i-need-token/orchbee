import { findInMarkdown, readFindText } from '../markdown-preview';

/** What the conversation's styles paint: every match in the row find shows, and the one it is at. */
const MATCHES_HIGHLIGHT = 'conversation-find-matches';
const ACTIVE_HIGHLIGHT = 'conversation-find-active';

/**
 * Paints the matches of `query` in a drawn row, the one at `ordinal` among them, or the last, as the
 * one find is at; answers where that one shows, or null where the row shows no match, as one whose
 * match is in what it folds.
 */
export function paintFindMatches(row: HTMLElement, query: string, ordinal: number): Range | null {
	const matches = findInMarkdown(readFindText(row), query);
	const ranges = matches.map((match) => {
		const range = new Range();
		range.setStart(match.startContainer, match.startOffset);
		range.setEnd(match.endContainer, match.endOffset);
		return range;
	});
	const current = ranges[Math.min(ordinal, ranges.length - 1)];
	if (current === undefined) {
		clearFindMatches();
		return null;
	}
	if ('highlights' in CSS) {
		const active = new Highlight(current);
		active.priority = 1;
		CSS.highlights.set(MATCHES_HIGHLIGHT, new Highlight(...ranges));
		CSS.highlights.set(ACTIVE_HIGHLIGHT, active);
	}
	return current;
}

/** Takes find's paint off the conversation. */
export function clearFindMatches(): void {
	if (!('highlights' in CSS)) return;
	CSS.highlights.delete(MATCHES_HIGHLIGHT);
	CSS.highlights.delete(ACTIVE_HIGHLIGHT);
}
