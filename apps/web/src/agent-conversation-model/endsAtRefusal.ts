import type { ConversationItem } from './agent-conversation';

/**
 * Whether a turn's `items` end as the person declined a step: that one is the last, but for calls
 * that were made along with it and were cut short by the refusal.
 */
export function endsAtRefusal(items: readonly ConversationItem[]): boolean {
	for (let index = items.length - 1; index >= 0; index -= 1) {
		const item = items[index];
		if (item?.kind !== 'tool') return false;
		if (item.status !== 'interrupted') return item.status === 'denied';
	}
	return false;
}
