import type { ConversationItem } from '../../../../agent-conversation-model';
import { textAtHand, type ConversationPlace } from '../../../../agent-conversation-policy';
import type { ConversationHit } from '../../../ConversationSearch';
import { messageApart } from './messageApart';

/** What opens to show a place find found: rows by the scope each is in, and parts of rows. */
export interface FindOpens {
	readonly rows: ReadonlyMap<string, string>;
	readonly parts: ReadonlyMap<
		string,
		{ readonly scope: string; readonly parts: ReadonlySet<string> }
	>;
}

/** Rows whose text shows only once they open, by how their keys start. */
const OPEN_TO_SHOW = ['e:', 'k:', 'n:', 'pl:', 'q:', 'r:'];
/**
 * Rows that show their first searched text, their object, while folded, and the rest once open: a
 * subagent, a step, and the step under way in a turn's last line.
 */
const OPEN_PAST_TITLE = ['a:', 'act:', 's:'];

/**
 * What opens to show a hit at its place: the turn's process and the group it is in, the row itself
 * where it shows the hit only open, and the whole of a long message the person sent, with the texts it
 * quotes and the blocks they pasted.
 */
export function findOpens(
	place: ConversationPlace,
	hit: ConversationHit,
	item: ConversationItem | null,
): FindOpens {
	const rows = new Map<string, string>();
	for (const key of place.opens) rows.set(key, place.scope);
	const opens =
		OPEN_TO_SHOW.some((start) => place.key.startsWith(start)) ||
		(hit.field > 0 && OPEN_PAST_TITLE.some((start) => place.key.startsWith(start)));
	if (opens) rows.set(place.key, place.scope);
	const parts = new Map<string, { readonly scope: string; readonly parts: ReadonlySet<string> }>();
	if (place.key.startsWith('p:') && item?.kind === 'user-message') {
		const shown = new Set(['all']);
		item.parts.forEach((part, index) => {
			if (part.kind === 'typed') return;
			shown.add(`pasted:${String(index)}`);
			shown.add(`pasted:${String(index)}:all`);
		});
		const { after, before } = messageApart(textAtHand(item.text), item.files);
		[...before, ...after].forEach((_, index) => shown.add(`quote:${String(index)}`));
		parts.set(place.key, { parts: shown, scope: place.scope });
	}
	return { parts, rows };
}
