import type {
	AgentConversation,
	ConversationSendMode,
	ConversationTurn,
	ConversationUserMessage,
	QueuedMessage,
} from '../agent-conversation-model';
import { COMPACT_COMMAND } from '../agent-conversation-policy';
import type { ConversationOutgoingMessage } from '../agent-conversation-view';
import type {
	LiveActResult,
	LiveCompactResult,
	LiveConversationActivity,
	LiveInterfaceAct,
	LiveSendResult,
	LiveTerminalActions,
} from './agent-conversation-live-contract';
import { LiveWaits } from './LiveWaits';

/**
 * How long a message the Agent took may go without its copy in the record once the Agent is idle,
 * after which it no longer shows: the Agent let it go without a turn.
 */
const UNRECORDED_MS = 10_000;
/** How many of the record's new messages that matched none sent wait for one the Agent takes later. */
const UNMATCHED_KEPT = 8;
/** How long an Agent that took the command to compact may go without starting before it has not. */
const START_MS = 3_000;
/** The longest one timer waits, as a timer takes no more than 2^31 - 1 milliseconds. */
const LONGEST_WAIT = 24 * 60 * 60 * 1000;
/** A message that is one of the Agent's commands: a slash, its name, and what follows it. */
const COMMAND = /^\/([A-Za-z0-9][A-Za-z0-9_:.-]{0,63})(?:\s+(.*))?$/su;

const DONE: LiveActResult = { kind: 'done' };
const NO_EFFECT: LiveCompactResult = { kind: 'refused', reason: 'no-effect' };
const NOT_STARTED: LiveCompactResult = { kind: 'not-started' };

/**
 * Where a message shows until its copy is recorded: in a turn of its own, in the turn under way, or
 * queued until that turn ends.
 */
type Place = 'item' | 'queue' | 'turn';

/** Where a message to a busy Agent shows, by how the person chose to send it. */
const PLACES: Readonly<Record<ConversationSendMode, Place>> = {
	'after-turn': 'queue',
	'into-turn': 'item',
	'stop-and-send': 'turn',
};

/** A message sent through the terminal whose copy the record does not show yet. */
interface Outgoing {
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
	/** When the Agent's screen showed that it took the message; null until it has. */
	deliveredAt: number | null;
	/** Whether the record's copy took its place. */
	recorded: boolean;
	/** Whether it is one of the Agent's commands, which goes as one. */
	readonly command: boolean;
	/** Whether it is a command that opened a screen of the Agent's own, which starts no turn. */
	openedScreen: boolean;
}

/** One of the Agent's commands a message names: its name without the slash, and what follows it. */
interface TypedCommand {
	readonly name: string;
	readonly arguments: string | null;
}

/**
 * One of the Agent's commands as it goes in: its line, as `/config`, and when, with the way to take
 * it as the command that opened the screen the conversation shows a card for.
 */
export interface SentCommand {
	readonly line: string;
	readonly at: number;
	/** It opened that screen: it went in, and starts no turn, as the card names it. */
	opened(): void;
}

/** What learns which of the Agent's screens a command opens, as the commands go in. */
export interface CommandWatch {
	/** `command` goes in now. */
	commandSent(command: SentCommand): void;
	/** `command` did not go in, so it opened nothing. */
	commandRefused(command: SentCommand): void;
}

/** The command `text` is, where it is one. */
function commandIn(text: string): TypedCommand | null {
	const match = COMMAND.exec(text.trim());
	if (match === null) return null;
	const [, name = '', rest = ''] = match;
	const given = rest.trim();
	return { arguments: given === '' ? null : given, name };
}

function withoutSpace(text: string): string {
	return text.replace(/\s+/gu, '');
}

function busy(activity: LiveConversationActivity): boolean {
	return activity === 'working' || activity === 'waiting';
}

/** The record's messages from the person after the one with id `since`, oldest first; null where it is gone. */
function userMessagesAfter(
	conversation: AgentConversation,
	since: string | null,
): ConversationUserMessage[] | null {
	const after: ConversationUserMessage[] = [];
	const { entries } = conversation;
	for (let index = entries.length - 1; index >= 0; index -= 1) {
		const entry = entries[index];
		if (entry?.kind !== 'turn') continue;
		for (let at = entry.items.length - 1; at >= 0; at -= 1) {
			const item = entry.items[at];
			if (item?.kind !== 'user-message') continue;
			if (item.id === since) return after.reverse();
			after.push(item);
		}
		if (entry.prompt === null) continue;
		if (entry.prompt.id === since) return after.reverse();
		after.push(entry.prompt);
	}
	return since === null ? after.reverse() : null;
}

function lastUserMessage(conversation: AgentConversation): string | null {
	const { entries } = conversation;
	for (let index = entries.length - 1; index >= 0; index -= 1) {
		const entry = entries[index];
		if (entry?.kind !== 'turn') continue;
		for (let at = entry.items.length - 1; at >= 0; at -= 1) {
			const item = entry.items[at];
			if (item?.kind === 'user-message') return item.id;
		}
		if (entry.prompt !== null) return entry.prompt.id;
	}
	return null;
}

function viaOf({ command, place, text }: Outgoing): ConversationUserMessage['via'] {
	if (place === 'item') return 'queued';
	return command || text === COMPACT_COMMAND ? 'command' : 'typed';
}

function shownMessage(sent: Outgoing): ConversationUserMessage {
	return {
		files: [],
		id: `sent-${sent.localId}`,
		images: [],
		kind: 'user-message',
		output: null,
		parts: [],
		sending: sent.sending ? { localId: sent.localId, sentAt: sent.sentAt } : null,
		text: { kind: 'inline', text: sent.text },
		time: sent.sentAt,
		via: viaOf(sent),
	};
}

function shownTurn(sent: Outgoing): ConversationTurn {
	return {
		continued: false,
		durationMs: null,
		// A command that opened a screen of the Agent's own is done, with nothing under way.
		ending: sent.openedScreen ? 'completed' : null,
		id: `sent-turn-${sent.localId}`,
		items: [],
		kind: 'turn',
		prompt: shownMessage(sent),
		startedAt: sent.sentAt,
		unrecognized: [],
	};
}

/**
 * What the person does in a conversation through the Agent's terminal, which Orchbee types there for
 * them. A message shows where it goes at once, and the record's own copy takes its place once the
 * Agent writes it, matched by its text, or else by order once the Agent's screen showed it taken. A
 * command that opened a screen of the Agent's own, as the watch of its commands learns, went in
 * though the Agent's screen could not show it taken, and starts no turn.
 */
export class LiveTerminal implements Pick<
	LiveTerminalActions,
	'compact' | 'send' | 'sendQueuedNow' | 'stop'
> {
	readonly #act: LiveInterfaceAct;
	#activity: LiveConversationActivity;
	readonly #changed: () => void;
	/** What learns which screen each command opens; null where nothing does. */
	readonly #commandWatch: CommandWatch | null;
	/** Whether a message that is one of the Agent's commands goes as one. */
	readonly #commands: boolean;
	#disposed = false;
	/** What waits for the Agent to be done with its turn. */
	readonly #idle = new LiveWaits();
	/** When the Agent last became idle; null while it is not. */
	#idleSince: number | null;
	/** The last of the record's messages from the person, which later ones come after. */
	#lastRecorded: string | null;
	#messages: readonly Outgoing[] = [];
	/** How many of the record's messages from the person came since the conversation opened. */
	#recordedCount = 0;
	/**
	 * The record's copy of a message sent here that started a turn before the Agent was seen working;
	 * null otherwise. Until the Agent's state next changes, that turn is under way, not cut short.
	 */
	#startedBy: string | null = null;
	/** What waits to see the Agent start on something. */
	readonly #starts = new LiveWaits();
	/** Stops whose outcome was not seen, each answered once the Agent no longer works. */
	readonly #stops = new Set<() => void>();
	#sweep: ReturnType<typeof setTimeout> | null = null;
	/** Whether the record's start is still being read, before which earlier messages may appear. */
	#truncated: boolean;
	/** The record's new messages from the person that matched none sent, with their count. */
	#unmatched: readonly { readonly count: number; readonly id: string }[] = [];

	constructor(
		act: LiveInterfaceAct,
		conversation: AgentConversation,
		activity: LiveConversationActivity,
		changed: () => void,
		commands: boolean,
		commandWatch: CommandWatch | null = null,
	) {
		this.#act = act;
		this.#activity = activity;
		this.#changed = changed;
		this.#commandWatch = commandWatch;
		this.#commands = commands;
		this.#idleSince = activity === 'idle' ? Date.now() : null;
		this.#lastRecorded = lastUserMessage(conversation);
		this.#truncated = conversation.truncatedStart;
	}

	/** Whether a message that is one of the Agent's commands goes as one. */
	get takesCommands(): boolean {
		return this.#commands;
	}

	async send(message: ConversationOutgoingMessage): Promise<LiveSendResult> {
		const { localId, mode, text } = message;
		const command = this.#commands ? commandIn(text) : null;
		if (command !== null) return this.#run(localId, text, command);
		const sent = this.#show(localId, text, mode === null ? 'turn' : PLACES[mode]);
		const typed = await this.#act({ kind: 'send', text });
		if (typed.kind === 'refused') {
			this.#remove(sent);
			return typed;
		}
		// Not known to have arrived, it shows as not confirmed until the record's copy arrives.
		if (typed.kind === 'unknown') return DONE;
		this.#delivered(sent);
		if (sent.place !== 'item' || sent.recorded) return DONE;
		// The Agent queued it, as it does with a message while it works; it goes into the turn from there.
		const now = await this.#act({ kind: 'send-now', text });
		if (sent.recorded) return DONE;
		if (now.kind === 'confirmed') {
			sent.sending = false;
		} else {
			sent.place = 'queue';
			sent.sending = false;
		}
		this.#changed();
		return now.kind === 'refused' ? { kind: 'queued', reason: now.reason } : DONE;
	}

	async stop(): Promise<LiveActResult> {
		const stopped = await this.#act({ kind: 'stop' });
		if (stopped.kind !== 'unknown') return stopped.kind === 'confirmed' ? DONE : stopped;
		// Whether it stopped shows once the Agent no longer works.
		if (this.#disposed || !busy(this.#activity)) return DONE;
		return new Promise((resolve) => {
			this.#stops.add(() => resolve(DONE));
		});
	}

	/**
	 * Has the Agent compact what came before, which shows at once as the command the Agent records as
	 * it starts. One with nothing to compact yet takes the command all the same and says so on its
	 * screen alone, so an Agent that does not start within a few seconds is not going to.
	 */
	async compact(): Promise<LiveCompactResult> {
		const sent = this.#show(globalThis.crypto.randomUUID(), COMPACT_COMMAND, 'turn');
		const typed = await this.#act({ kind: 'compact' });
		if (typed.kind === 'refused') {
			this.#remove(sent);
			return typed;
		}
		if (typed.kind === 'confirmed') this.#delivered(sent);
		if (await this.#startsOn(sent)) return DONE;
		this.#remove(sent);
		return typed.kind === 'confirmed' ? NOT_STARTED : NO_EFFECT;
	}

	async sendQueuedNow(messageId: string): Promise<LiveActResult> {
		const queued = this.#messages.find(
			(sent) => sent.localId === messageId && sent.place === 'queue',
		);
		// The record took it meanwhile.
		if (queued === undefined) return DONE;
		const now = await this.#act({ kind: 'send-now', text: queued.text });
		if (queued.recorded) return DONE;
		if (now.kind === 'refused') return now;
		// Not known to have gone in, it stays queued until the record's copy arrives.
		if (now.kind === 'confirmed') {
			queued.place = 'item';
			this.#changed();
		}
		return DONE;
	}

	/** Takes the record as it now stands: a new message from the person there replaces the one it copies. */
	recorded(conversation: AgentConversation): void {
		const whole = this.#truncated && !conversation.truncatedStart;
		this.#truncated = conversation.truncatedStart;
		// The record's start, now read, may hold messages older than any sent here.
		const arrived =
			whole && this.#lastRecorded === null
				? null
				: userMessagesAfter(conversation, this.#lastRecorded);
		if (arrived === null) {
			this.#lastRecorded = lastUserMessage(conversation);
			return;
		}
		this.#lastRecorded = arrived.at(-1)?.id ?? this.#lastRecorded;
		for (const message of arrived) {
			this.#recordedCount += 1;
			const count = this.#recordedCount;
			const key = message.text.kind === 'inline' ? withoutSpace(message.text.text) : null;
			const earlier = this.#messages.filter((sent) => sent.after < count);
			const copied =
				earlier.find((sent) => sent.key === key) ??
				earlier.find((sent) => sent.deliveredAt !== null);
			if (copied === undefined) {
				this.#unmatched = [...this.#unmatched, { count, id: message.id }].slice(-UNMATCHED_KEPT);
			} else {
				this.#record(copied, message.id);
			}
		}
	}

	setActivity(activity: LiveConversationActivity): void {
		this.#activity = activity;
		this.#startedBy = null;
		this.#idleSince = activity === 'idle' ? (this.#idleSince ?? Date.now()) : null;
		if (!busy(activity)) this.#answerStops();
		this.#starts.look();
		this.#idle.look();
		this.#schedule();
	}

	/**
	 * Whether the record's last turn is open because a message sent here started it, while the Agent
	 * is not yet seen working on it: a turn under way, which reads otherwise as one cut short.
	 */
	startedTurn(conversation: AgentConversation): boolean {
		if (this.#startedBy === null) return false;
		const last = conversation.entries.at(-1);
		return (
			last?.kind === 'turn' && last.ending === 'unfinished' && last.prompt?.id === this.#startedBy
		);
	}

	/** `conversation` with the messages sent that are not queued, each where it goes. */
	placed(conversation: AgentConversation): AgentConversation {
		let { entries } = conversation;
		for (const sent of this.#messages) {
			if (sent.place === 'queue') continue;
			const last = entries.at(-1);
			if (sent.place === 'item' && last?.kind === 'turn') {
				entries = [
					...entries.slice(0, -1),
					{ ...last, items: [...last.items, shownMessage(sent)] },
				];
			} else {
				entries = [...entries, shownTurn(sent)];
			}
		}
		return entries === conversation.entries ? conversation : { ...conversation, entries };
	}

	/** The messages sent that wait in the Agent's queue until its turn ends. */
	queued(): readonly QueuedMessage[] {
		return this.#messages
			.filter(({ place }) => place === 'queue')
			.map((sent) => ({
				attachments: [],
				canEdit: false,
				canRemove: false,
				canSendNow: sent.deliveredAt !== null,
				delivery: 'after-turn',
				id: sent.localId,
				sending: sent.sending ? { localId: sent.localId, sentAt: sent.sentAt } : null,
				text: sent.text,
			}));
	}

	dispose(): void {
		this.#disposed = true;
		if (this.#sweep !== null) clearTimeout(this.#sweep);
		this.#sweep = null;
		this.#answerStops();
		this.#starts.end();
		this.#idle.end();
	}

	/**
	 * Runs one of the Agent's commands, which shows at once as the person's command. The Agent takes
	 * none while it works, so one sent then waits in the queue until the turn under way ends.
	 */
	async #run(localId: string, text: string, command: TypedCommand): Promise<LiveSendResult> {
		const sent = this.#show(localId, text, busy(this.#activity) ? 'queue' : 'turn', true);
		while (!this.#disposed && busy(this.#activity)) {
			await this.#idle.until(() => !busy(this.#activity), LONGEST_WAIT);
		}
		if (this.#disposed) return DONE;
		if (sent.place === 'queue') {
			sent.place = 'turn';
			this.#changed();
		}
		const going: SentCommand = {
			at: Date.now(),
			line: `/${command.name}`,
			opened: () => this.#opened(sent),
		};
		this.#commandWatch?.commandSent(going);
		const typed = await this.#act({
			arguments: command.arguments,
			kind: 'command',
			name: command.name,
		});
		if (typed.kind === 'refused') {
			this.#commandWatch?.commandRefused(going);
			this.#remove(sent);
			return typed;
		}
		// One whose screen showed already went in then.
		if (typed.kind === 'confirmed' && sent.deliveredAt === null) this.#delivered(sent);
		return DONE;
	}

	/**
	 * Takes `sent`, one of the Agent's commands, as the one that opened the screen the conversation
	 * shows a card for: it went in, whatever else the screen showed of it, and starts no turn.
	 */
	#opened(sent: Outgoing): void {
		if (!this.#messages.includes(sent) || sent.openedScreen) return;
		sent.openedScreen = true;
		if (sent.deliveredAt === null) this.#delivered(sent);
		else this.#changed();
	}

	/** Shows `text` where it goes in the conversation at once, as on its way to the Agent. */
	#show(localId: string, text: string, place: Place, command = false): Outgoing {
		const sent: Outgoing = {
			after: this.#recordedCount,
			command,
			deliveredAt: null,
			key: withoutSpace(text),
			localId,
			openedScreen: false,
			place,
			recorded: false,
			sending: true,
			sentAt: Date.now(),
			text,
		};
		this.#messages = [...this.#messages, sent];
		this.#changed();
		return sent;
	}

	/** Whether the Agent starts on `sent` soon, which it does once it works or recorded it. */
	#startsOn(sent: Outgoing): Promise<boolean> {
		return this.#starts.until(() => sent.recorded || busy(this.#activity), START_MS);
	}

	#delivered(sent: Outgoing): void {
		sent.deliveredAt = Date.now();
		if (sent.place !== 'item') sent.sending = false;
		// A copy the record showed before the Agent's screen did, which no text matched, is this one's.
		const copy = this.#unmatched.find(({ count }) => count > sent.after);
		if (copy !== undefined && !sent.recorded) {
			this.#unmatched = this.#unmatched.filter((unmatched) => unmatched !== copy);
			this.#record(sent, copy.id);
		}
		this.#changed();
		this.#schedule();
	}

	/** Takes `sent` as copied by the record's message `copy`. */
	#record(sent: Outgoing, copy: string): void {
		sent.recorded = true;
		this.#messages = this.#messages.filter((one) => one !== sent);
		if (sent.place === 'turn' && !busy(this.#activity)) this.#startedBy = copy;
		this.#starts.look();
	}

	#remove(sent: Outgoing): void {
		if (!this.#messages.includes(sent)) return;
		this.#messages = this.#messages.filter((one) => one !== sent);
		this.#changed();
	}

	#answerStops(): void {
		for (const answer of this.#stops) answer();
		this.#stops.clear();
	}

	/** Drops, once their time is up, the messages the Agent took whose copies the record still lacks. */
	#schedule(): void {
		if (this.#sweep !== null) clearTimeout(this.#sweep);
		this.#sweep = null;
		const idleSince = this.#idleSince;
		if (this.#disposed || idleSince === null) return;
		let due: number | null = null;
		for (const sent of this.#messages) {
			if (sent.deliveredAt === null) continue;
			const at = Math.max(idleSince, sent.deliveredAt) + UNRECORDED_MS;
			due = due === null ? at : Math.min(due, at);
		}
		if (due === null) return;
		this.#sweep = setTimeout(() => this.#drop(), Math.max(0, due - Date.now()));
	}

	#drop(): void {
		this.#sweep = null;
		const idleSince = this.#idleSince;
		if (idleSince === null) return;
		const now = Date.now();
		const kept = this.#messages.filter(
			(sent) =>
				sent.deliveredAt === null || Math.max(idleSince, sent.deliveredAt) + UNRECORDED_MS > now,
		);
		if (kept.length !== this.#messages.length) {
			this.#messages = kept;
			this.#changed();
		}
		this.#schedule();
	}
}
