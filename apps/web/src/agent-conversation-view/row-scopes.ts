import type { ConversationRow } from '../agent-conversation-policy';

const SEPARATOR = 'sep:';
const SIDE_QUESTION = 'side:';

/** The scope of the row that draws the separator `id`, which is its key too. */
export function separatorScope(id: string): string {
	return `${SEPARATOR}${id}`;
}

/** The scope of the rows of the side question `id`. */
export function sideQuestionScope(id: string): string {
	return `${SIDE_QUESTION}${id}`;
}

/**
 * The entry of the conversation that the row at `index` is of, or, for a row between two entries, the
 * one before it; null for none.
 */
export function entryAt(rows: readonly ConversationRow[], index: number): string | null {
	for (let at = index; at >= 0; at -= 1) {
		const scope = rows[at]?.turn ?? null;
		if (scope === null || scope.startsWith(SIDE_QUESTION)) continue;
		return scope.startsWith(SEPARATOR) ? scope.slice(SEPARATOR.length) : scope;
	}
	return null;
}
