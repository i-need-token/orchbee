import type { ConversationTextState } from '../hooks/useConversationText';

/** Past this many UTF-16 code units, a step's data shows as its text rather than as a tree. */
const TREE_LENGTH = 256 * 1024;

/** The values data holds: an object's by name, or an array's by place; null for a single value. */
export function valueEntries(value: unknown): (readonly [string, unknown])[] | null {
	if (Array.isArray(value)) return value.map((item: unknown, index) => [String(index), item]);
	if (typeof value !== 'object' || value === null) return null;
	return Object.entries(value);
}

/**
 * The values a step's text holds where it is JSON with values of its own, short enough to show as a
 * tree; null for any other text, which shows as written.
 */
export function structuredData(
	state: ConversationTextState | null,
): (readonly [string, unknown])[] | null {
	if (state?.kind !== 'read' || state.text.length > TREE_LENGTH) return null;
	const text = state.text.trim();
	if (!text.startsWith('{') && !text.startsWith('[')) return null;
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return null;
	}
	const entries = valueEntries(parsed);
	return entries === null || entries.length === 0 ? null : entries;
}
