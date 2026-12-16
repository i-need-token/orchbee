import type { ConversationRow } from '../agent-conversation-policy';

/** How deep a row's own objects go, as a step's presentation and the target in it. */
const DEPTH = 4;

function sameValue(one: unknown, other: unknown, depth: number): boolean {
	if (Object.is(one, other)) return true;
	if (depth === 0 || typeof one !== 'object' || typeof other !== 'object') return false;
	if (one === null || other === null) return false;
	if (Array.isArray(one) || Array.isArray(other)) {
		if (!Array.isArray(one) || !Array.isArray(other) || one.length !== other.length) return false;
		for (let index = 0; index < one.length; index += 1) {
			const value: unknown = one[index];
			if (!sameValue(value, other[index], depth - 1)) return false;
		}
		return true;
	}
	// Anything but a plain object, as a set or an item of the conversation, is the same only as itself.
	if (
		Object.getPrototypeOf(one) !== Object.prototype ||
		Object.getPrototypeOf(other) !== Object.prototype
	) {
		return false;
	}
	const others: ReadonlyMap<string, unknown> = new Map(Object.entries(other));
	const entries = Object.entries(one);
	if (entries.length !== others.size) return false;
	for (const [key, value] of entries) {
		if (!others.has(key) || !sameValue(value, others.get(key), depth - 1)) return false;
	}
	return true;
}

/**
 * Whether two rows built from a turn show the same: the same items of the conversation, and the
 * same of what the policy made of them.
 */
export function sameRow(one: ConversationRow, other: ConversationRow): boolean {
	return sameValue(one, other, DEPTH);
}
