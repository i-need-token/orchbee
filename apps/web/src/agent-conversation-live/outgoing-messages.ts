import type {
	ConversationSendMode,
	ConversationTurn,
	ConversationUserMessage,
} from '../agent-conversation-model';
import { COMPACT_COMMAND } from '../agent-conversation-policy';
import type { Waiting } from './message-queue';

/** A message that is one of the Agent's commands: a slash, its name, and what follows it. */
const COMMAND = /^\/([A-Za-z0-9][A-Za-z0-9_:.-]{0,63})(?:\s+(.*))?$/su;

/**
 * Where a message shows until its copy is recorded: in a turn of its own, in the turn under way, or
 * queued until that turn ends.
 */
export type Place = 'item' | 'queue' | 'turn';

/** Where a message to a busy Agent shows, by how the person chose to send it. */
export const PLACES: Readonly<Record<ConversationSendMode, Place>> = {
	'after-turn': 'queue',
	'into-turn': 'item',
	'stop-and-send': 'turn',
};

/**
 * What the record held last as a command got its answer, which the two show after: an entry of it, or
 * an item of a turn under way, null for the turn's own start.
 */
type Anchor =
	| { readonly kind: 'entry'; readonly entry: string | null }
	| { readonly kind: 'item'; readonly item: string | null; readonly turn: string };

/** A message sent through the terminal whose copy the record does not show yet. */
export interface Outgoing {
	readonly localId: string;
	readonly text: string;
	/** The text without white space, which its copy in the record is matched by. */
	readonly key: string;
	readonly sentAt: number;
	/** How many of the record's new messages came before it was sent; only a later one copies it. */
	readonly after: number;
	place: Place;
	/** Shows as being sent: until the Agent took it, and for the turn under way until it went in. */
	sending: boolean;
	/** Whether it is being typed for the Agent now, which says itself what became of that. */
	typing: boolean;
	/** When the Agent's screen showed that it took the message; null until it has. */
	deliveredAt: number | null;
	/** Whether it waits in the Agent's queue, or since when it no longer does; null before it has. */
	queue: 'waits' | { readonly leftAt: number } | null;
	/** Whether the record's copy took its place. */
	recorded: boolean;
	/** Whether it is one of the Agent's commands, which goes as one. */
	readonly command: boolean;
	/** Whether it shows; a command that may open a page of the Agent's waits a moment for that. */
	shows: boolean;
	/** What the Agent printed to a command that opens nothing, which its record keeps nothing of. */
	answer: string | null;
	/** Where an answered command stands for good; null while a message before it is on its way. */
	anchor: Anchor | null;
}

/** One of the Agent's commands a message names: its name without the slash, and what follows it. */
export interface TypedCommand {
	readonly name: string;
	readonly arguments: string | null;
}

/** The command `text` is, where it is one. */
export function commandIn(text: string): TypedCommand | null {
	const match = COMMAND.exec(text.trim());
	if (match === null) return null;
	const [, name = '', rest = ''] = match;
	const given = rest.trim();
	return { arguments: given === '' ? null : given, name };
}

/** What each message that waits goes by: the id it was sent with, else one made of its words. */
export function queueIds(waiting: readonly Waiting<Outgoing>[]): readonly string[] {
	const seen = new Map<string, number>();
	return waiting.map(({ sent, text }) => {
		const nth = (seen.get(text) ?? 0) + 1;
		seen.set(text, nth);
		return sent?.localId ?? `queued-${String(nth)}-${text}`;
	});
}

export function viaOf({ command, place, text }: Outgoing): ConversationUserMessage['via'] {
	if (command || text === COMPACT_COMMAND) return 'command';
	return place === 'item' ? 'queued' : 'typed';
}

export function shownMessage(sent: Outgoing): ConversationUserMessage {
	return {
		files: [],
		id: `sent-${sent.localId}`,
		images: [],
		kind: 'user-message',
		output: sent.answer === null ? null : { kind: 'inline', text: sent.answer },
		parts: [],
		planned: false,
		sending: sent.sending ? { localId: sent.localId, sentAt: sent.sentAt } : null,
		text: { kind: 'inline', text: sent.text },
		time: sent.sentAt,
		via: viaOf(sent),
	};
}

/** Whether `sent` is the command the Agent exits at, which starts no turn. */
function exits(sent: Outgoing): boolean {
	return sent.command && commandIn(sent.text)?.name === 'exit';
}

export function shownTurn(sent: Outgoing, runs: boolean): ConversationTurn {
	return {
		continued: false,
		durationMs: null,
		// Nothing is under way for a command the Agent answered at once, nor for the one it exits at, nor
		// once it runs no more.
		ending: sent.answer === null && !exits(sent) && runs ? null : 'completed',
		id: `sent-turn-${sent.localId}`,
		items: [],
		kind: 'turn',
		prompt: shownMessage(sent),
		startedAt: sent.sentAt,
		unrecognized: [],
	};
}

/** `items` with `item` after the one with id `after`, or first for null; as they are where that is gone. */
export function insertedAfter<Item extends { readonly id: string }>(
	items: readonly Item[],
	after: string | null,
	item: Item,
): readonly Item[] {
	const at = after === null ? 0 : items.findIndex(({ id }) => id === after) + 1;
	return after !== null && at === 0 ? items : [...items.slice(0, at), item, ...items.slice(at)];
}
