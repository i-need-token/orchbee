import {
	shellCommandIn,
	type ConversationSendMode,
	type ConversationTurn,
	type ConversationUserMessage,
} from '../agent-conversation-model';
import { COMPACT_COMMAND } from '../agent-conversation-policy';
import type { LiveInterfaceShell } from './live-interface-contract';
import type { Waiting } from './message-queue';
import { turnError } from './turnError';
import { withoutSpace } from './withoutSpace';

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

/** How a command for the person's own shell went, as far as the Agent's screen showed it. */
export interface ShellRun {
	/** Null for one that went out of sight before it was seen to end. */
	readonly state: LiveInterfaceShell['state'] | null;
	/** What it printed; empty until it ended. */
	readonly output: string;
	/** How many lines are left out before those. */
	readonly hidden: number;
}

/** A command that ran where nobody saw how it ended. */
export const RAN_UNSEEN: ShellRun = { hidden: 0, output: '', state: null };

/**
 * How a turn failed whose message the record may never hold: the same object for all the messages that
 * the Agent took out of its queue as one.
 */
export interface Failure {
	/** When the Agent's screen was read to say so. */
	readonly at: number;
	/** The error it named, in the Agent's words. */
	readonly error: string;
	/** Whether it can be no other turn's, as one the screen had named before the message went. */
	readonly sure: boolean;
}

/** What goes to the Agent: a command of its own, one for the person's shell, or a message. */
export type OutgoingKind = 'command' | 'message' | 'shell';

/** A message sent through the terminal whose copy the record does not show yet. */
export interface Outgoing {
	readonly localId: string;
	readonly kind: OutgoingKind;
	readonly text: string;
	/** Its words without white space, by which its copy in the record or on the screen is told. */
	readonly key: string;
	/** Null for one that another way than this conversation had run. */
	readonly sentAt: number | null;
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
	/**
	 * Whether only a message of its words is taken for the record's copy: what the Agent did with it was
	 * not all seen here, so that the next one the record has may be another, and it would be lost.
	 */
	byWords: boolean;
	/**
	 * Whether the Agent was seen to begin on something once it went, or left the queue: on it, where it
	 * starts a turn.
	 */
	worked: boolean;
	/** How a command for the person's own shell runs or ran; null until it is known to. */
	run: ShellRun | null;
	/** Whether it shows; a command that may open a page of the Agent's waits a moment for that. */
	shows: boolean;
	/** What the Agent printed to a command that opens nothing, which its record keeps nothing of. */
	answer: string | null;
	/** How the turn it started failed; null while the Agent's screen says nothing of that. */
	failure: Failure | null;
	/**
	 * Where a command that was answered or ran, or a message that failed, stands for good; null while a
	 * message before it is on its way.
	 */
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

/** What `text` goes to the Agent as; a command goes as a message like any other unless one `runs`. */
export function kindOf(text: string, runs: boolean): OutgoingKind {
	if (!runs) return 'message';
	if (commandIn(text) !== null) return 'command';
	return shellCommandIn(text) === null ? 'message' : 'shell';
}

/** The words of `text`, sent as `kind`, by which its copy is told. */
export function wordsOf(kind: OutgoingKind, text: string): string {
	return withoutSpace(kind === 'shell' ? (shellCommandIn(text) ?? text) : text);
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

/** What of a message says how it shows. */
type Shown = Pick<
	Outgoing,
	'answer' | 'failure' | 'kind' | 'localId' | 'place' | 'run' | 'sending' | 'sentAt' | 'text'
>;

export function viaOf({
	kind,
	place,
	text,
}: Pick<Shown, 'kind' | 'place' | 'text'>): ConversationUserMessage['via'] {
	if (kind === 'shell') return 'shell';
	if (kind === 'command' || text === COMPACT_COMMAND) return 'command';
	return place === 'item' ? 'queued' : 'typed';
}

/** What the Agent answered a command with, or what one for the person's own shell printed. */
function outputOf({ answer, run }: Shown): string | null {
	return run?.state === 'ended' ? run.output : answer;
}

/** `sent` as the conversation shows it, whose Agent `runs`. */
export function shownMessage(sent: Shown, runs: boolean): ConversationUserMessage {
	const { kind, localId, run, sentAt, text } = sent;
	const output = outputOf(sent);
	return {
		files: [],
		id: `sent-${localId}`,
		images: [],
		kind: 'user-message',
		output: output === null ? null : { kind: 'inline', text: output },
		outputBefore: run?.hidden ?? 0,
		parts: [],
		planned: false,
		running: runs && (run?.state === 'awaited' || run?.state === 'running'),
		sending: sent.sending && sentAt !== null ? { localId, sentAt } : null,
		text: {
			kind: 'inline',
			text: kind === 'shell' ? (shellCommandIn(text) ?? text).trim() : text,
		},
		time: sentAt,
		via: viaOf(sent),
	};
}

/** Whether the Agent goes on with a turn of its own over `sent`, as far as is known. */
function startsTurn({ answer, kind, text }: Shown): boolean {
	// None for a command it answered at once, for the one it exits at, or for the person's own shell.
	if (answer !== null || kind === 'shell') return false;
	return kind !== 'command' || commandIn(text)?.name !== 'exit';
}

/**
 * The turn `sent` starts, whose Agent `runs`; the person may have `stopped` it already, or an error
 * ended it.
 */
export function shownTurn(sent: Shown, runs: boolean, stopped = false): ConversationTurn {
	const ending = runs && startsTurn(sent) ? null : 'completed';
	const turn: ConversationTurn = {
		continued: false,
		durationMs: null,
		ending: stopped ? 'interrupted' : ending,
		id: `sent-turn-${sent.localId}`,
		items: [],
		kind: 'turn',
		prompt: shownMessage(sent, runs),
		startedAt: sent.sentAt,
		unrecognized: [],
	};
	if (sent.failure === null) return turn;
	return { ...turn, ending: 'failed', items: [turnError(sent.failure.error, turn)] };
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
