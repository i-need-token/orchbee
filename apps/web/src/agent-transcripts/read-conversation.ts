import type { AgentConversation, ConversationTurn } from '../agent-conversation-model';
import { digestedLength, NO_DIGEST } from './entry-digests';
import type { LiveReadConversation } from './TranscriptWorkerClient';

/** A conversation as its record was read, from which a later reading of the record goes on. */
export interface ReadConversation extends LiveReadConversation {
	/** How many bytes at the record's start the conversation lacks; none where it holds all of it. */
	readonly unread: number;
}

/** How much text of a conversation is kept while it does not show, in characters of its JSON. */
export interface KeptText {
	/** Its end, in whole turns. */
	readonly end: number;
	/** The most it may be instead to hold all of its last turn, or of the turns from a place on. */
	readonly most: number;
}

/** How much text `read` holds, in characters of its JSON. */
export function readLength({ digests }: ReadConversation): number {
	return digests.reduce((sum, digest) => sum + digestedLength(digest), 0);
}

/** `turn` with the last of its items alone, as many as hold no more text than `most`. */
function endOfTurn(turn: ConversationTurn, most: number): ConversationTurn {
	let first = turn.items.length;
	let left = most;
	while (first > 0) {
		left -= JSON.stringify(turn.items[first - 1]).length;
		if (left < 0) break;
		first -= 1;
	}
	return { ...turn, items: turn.items.slice(first) };
}

/**
 * The end of `read` that is kept of it, as `text` says, and from `place` on where that may be: the
 * entry someone reads further up, null for nobody. What is left out counts as not read yet.
 */
export function endOfReading(
	read: ReadConversation,
	text: KeptText,
	place: string | null,
): ReadConversation {
	const { conversation, digests, size, unread } = read;
	const { entries } = conversation;
	const lengths = digests.map(digestedLength);
	const lengthFrom = (first: number): number =>
		lengths.slice(first).reduce((sum, length) => sum + length, 0);
	const whole = lengthFrom(0);
	if (whole <= text.end) return read;
	const wanted = [entries.findIndex(({ id }) => id === place), entries.length - 1]
		.filter((first) => first >= 0)
		.map(lengthFrom)
		.find((length) => length <= text.most);
	const most = Math.max(text.end, wanted ?? 0);
	let first = entries.length;
	let kept = 0;
	while (first > 0 && kept + (lengths[first - 1] ?? 0) <= most) {
		first -= 1;
		kept += lengths[first] ?? 0;
	}
	if (first === 0) return read;
	const last = entries.at(-1);
	const cut = first === entries.length && last?.kind === 'turn' ? endOfTurn(last, most) : null;
	return {
		...read,
		conversation: {
			...conversation,
			entries: cut === null ? entries.slice(first) : [cut],
			truncatedStart: true,
		},
		digests: cut === null ? digests.slice(first) : [NO_DIGEST],
		unread: unread + Math.round((size - unread) * (1 - (cut === null ? kept : most) / whole)),
	};
}

/** `conversation` from where `end`, the end of another reading of it, starts; null where it lacks that. */
export function startingWith(
	conversation: AgentConversation,
	end: AgentConversation,
): AgentConversation | null {
	const [start] = end.entries;
	const first = conversation.entries.findIndex(({ id }) => id === start?.id);
	const entry = conversation.entries[first];
	if (start === undefined || entry === undefined) return null;
	const items = start.kind === 'turn' ? start.items : [];
	const from = entry.kind === 'turn' ? entry.items.findIndex(({ id }) => id === items[0]?.id) : -1;
	const opened =
		entry.kind === 'turn' && from > 0 ? { ...entry, items: entry.items.slice(from) } : entry;
	return {
		...conversation,
		entries: [opened, ...conversation.entries.slice(first + 1)],
		truncatedStart: true,
	};
}
