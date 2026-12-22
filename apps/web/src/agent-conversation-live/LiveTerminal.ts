import type {
	AgentConversation,
	ConversationSendMode,
	ConversationTurn,
	ConversationUserMessage,
	QueuedMessage,
} from '../agent-conversation-model';
import { agentAway, COMPACT_COMMAND, keptWords } from '../agent-conversation-policy';
import type { ConversationOutgoingMessage } from '../agent-conversation-view';
import type {
	LiveActResult,
	LiveAnsweredCommand,
	LiveCompactResult,
	LiveConversationActivity,
	LiveSendResult,
	LiveTerminalActions,
} from './agent-conversation-live-contract';
import type {
	LiveInterfaceOutcome,
	LiveInterfaceQueued,
	LiveInterfaceReading,
} from './live-interface-contract';
import type { LiveDriver } from './LiveDriver';
import { LiveWaits } from './LiveWaits';
import { cameBack, joinedInto, joinedQueues, waitingIn, type Waiting } from './message-queue';
import { withoutSpace } from './withoutSpace';

/**
 * How long a message the Agent took may go without its copy in the record once the Agent is idle, or
 * has taken it out of its queue, after which it no longer shows: the Agent let it go without a turn.
 */
const UNRECORDED_MS = 10_000;
/** How many of the record's new messages that matched none sent wait for one the Agent takes later. */
const UNMATCHED_KEPT = 8;
/** How long an Agent that took the command to compact may go without starting before it has not. */
const START_MS = 3_000;
/**
 * How long a bare command goes without showing in the conversation, in which one that opens a page of
 * the Agent's has the page show in its place.
 */
const OPENS_MS = 500;
/** A message that is one of the Agent's commands: a slash, its name, and what follows it. */
const COMMAND = /^\/([A-Za-z0-9][A-Za-z0-9_:.-]{0,63})(?:\s+(.*))?$/su;

const DONE: LiveActResult = { kind: 'done' };
const GONE: LiveActResult = { kind: 'refused', reason: 'state-changed' };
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

/**
 * What the record held last as a command got its answer, which the two show after: an entry of it, or
 * an item of a turn under way, null for the turn's own start.
 */
type Anchor =
	| { readonly kind: 'entry'; readonly entry: string | null }
	| { readonly kind: 'item'; readonly item: string | null; readonly turn: string };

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
interface TypedCommand {
	readonly name: string;
	readonly arguments: string | null;
}

/** One of the Agent's commands as it goes in: when, with the way to take the page it opened for it. */
export interface SentCommand {
	readonly at: number;
	/** It opened the page that shows, which stands for it from now on. */
	opened(): void;
}

/** What learns which of the Agent's pages a command opens, as the commands go in. */
export interface CommandWatch {
	/** `command` goes in now. */
	commandSent(command: SentCommand): void;
	/** `command` did not go in, so it opened nothing. */
	commandRefused(command: SentCommand): void;
}

/** What the person asks of one message among those that wait. */
type QueueWork = 'edit' | 'remove' | 'send-now';

/** The command `text` is, where it is one. */
function commandIn(text: string): TypedCommand | null {
	const match = COMMAND.exec(text.trim());
	if (match === null) return null;
	const [, name = '', rest = ''] = match;
	const given = rest.trim();
	return { arguments: given === '' ? null : given, name };
}

function busy(activity: LiveConversationActivity): boolean {
	return activity === 'working' || activity === 'waiting';
}

/** The person's messages in a turn, the last one first. */
function messagesBackwards({ items, prompt }: ConversationTurn): ConversationUserMessage[] {
	const sent = items.filter((item) => item.kind === 'user-message').reverse();
	return prompt === null ? sent : [...sent, prompt];
}

/**
 * The record's messages from the person after the one with id `since`, oldest first; null where it is
 * gone. One they went back past stands where they did.
 */
function userMessagesAfter(
	conversation: AgentConversation,
	since: string | null,
): ConversationUserMessage[] | null {
	const after: ConversationUserMessage[] = [];
	const { entries } = conversation;
	const isSince = ({ id }: ConversationUserMessage): boolean => id === since;
	for (let index = entries.length - 1; index >= 0; index -= 1) {
		const entry = entries[index];
		if (entry?.kind === 'separator') {
			if (entry.turns.some((turn) => messagesBackwards(turn).some(isSince))) return after.reverse();
		} else if (entry !== undefined) {
			for (const message of messagesBackwards(entry)) {
				if (isSince(message)) return after.reverse();
				after.push(message);
			}
		}
	}
	return since === null ? after.reverse() : null;
}

function lastUserMessage(conversation: AgentConversation): string | null {
	const { entries } = conversation;
	for (let index = entries.length - 1; index >= 0; index -= 1) {
		const entry = entries[index];
		const last = entry?.kind === 'turn' ? messagesBackwards(entry)[0] : undefined;
		if (last !== undefined) return last.id;
	}
	return null;
}

/** What each message that waits goes by: the id it was sent with, else one made of its words. */
function queueIds(waiting: readonly Waiting<Outgoing>[]): readonly string[] {
	const seen = new Map<string, number>();
	return waiting.map(({ sent, text }) => {
		const nth = (seen.get(text) ?? 0) + 1;
		seen.set(text, nth);
		return sent?.localId ?? `queued-${String(nth)}-${text}`;
	});
}

function viaOf({ command, place, text }: Outgoing): ConversationUserMessage['via'] {
	if (command || text === COMPACT_COMMAND) return 'command';
	return place === 'item' ? 'queued' : 'typed';
}

function shownMessage(sent: Outgoing): ConversationUserMessage {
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

function shownTurn(sent: Outgoing, runs: boolean): ConversationTurn {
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
function insertedAfter<Item extends { readonly id: string }>(
	items: readonly Item[],
	after: string | null,
	item: Item,
): readonly Item[] {
	const at = after === null ? 0 : items.findIndex(({ id }) => id === after) + 1;
	return after !== null && at === 0 ? items : [...items.slice(0, at), item, ...items.slice(at)];
}

/**
 * What the person does in a conversation through the Agent's terminal, which Orchbee types there for
 * them. A message shows where it goes at once, and the record's own copy takes its place once the
 * Agent writes it, matched by its text, or else by order once the Agent's screen showed it taken.
 *
 * What waits for a turn to end is what the Agent's own queue holds, wherever it was typed. The Agent
 * takes back or sends on only all of it at once, so for one of several the others go in again after.
 *
 * A command goes like a message. One the Agent answers with a line of its own keeps the line here,
 * where it was sent, as long as the conversation shows; one that opens a page of the Agent's has the
 * page stand for it.
 */
export class LiveTerminal implements Pick<
	LiveTerminalActions,
	'compact' | 'editQueued' | 'removeQueued' | 'send' | 'sendQueuedNow' | 'stop'
> {
	#activity: LiveConversationActivity;
	readonly #changed: () => void;
	/** Whether a message that is one of the Agent's commands goes as one. */
	readonly #commands: boolean;
	/** The conversation as its record has it. */
	#conversation: AgentConversation;
	#disposed = false;
	readonly #driver: LiveDriver;
	/** When the Agent last became idle; null while it is not. */
	#idleSince: number | null;
	/** The last of the record's messages from the person, which later ones come after. */
	#lastRecorded: string | null;
	#messages: readonly Outgoing[] = [];
	/** What learns which page each command opens. */
	readonly #pages: CommandWatch;
	/** The Agent's queue as its screen showed it last. */
	#queue: readonly LiveInterfaceQueued[] = [];
	/** How many of the record's messages from the person came since the conversation opened. */
	#recordedCount = 0;
	/** What waits while one of the queue's messages is dealt with, as it shows meanwhile. */
	#reworking: readonly QueuedMessage[] | null = null;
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
	readonly #timers = new Set<ReturnType<typeof setTimeout>>();
	/** Whether the record's start is still being read, before which earlier messages may appear. */
	#truncated: boolean;
	/** The record's new messages from the person that matched none sent, with their count. */
	#unmatched: readonly { readonly count: number; readonly id: string }[] = [];

	constructor(
		driver: LiveDriver,
		conversation: AgentConversation,
		activity: LiveConversationActivity,
		changed: () => void,
		commands: boolean,
		pages: CommandWatch,
	) {
		this.#activity = activity;
		this.#changed = changed;
		this.#commands = commands;
		this.#conversation = conversation;
		this.#driver = driver;
		this.#idleSince = activity === 'idle' ? Date.now() : null;
		this.#lastRecorded = lastUserMessage(conversation);
		this.#pages = pages;
		this.#truncated = conversation.truncatedStart;
		driver.knows(() => this.#known());
	}

	/** Whether a message that is one of the Agent's commands goes as one. */
	get takesCommands(): boolean {
		return this.#commands;
	}

	async send(message: ConversationOutgoingMessage): Promise<LiveSendResult> {
		const { localId, mode, text } = message;
		const command = this.#commands ? commandIn(text) : null;
		if (command !== null) return this.#run(localId, text, command);
		const waits = this.#waiting().length > 0;
		const sent = this.#show(localId, text, mode === null ? 'turn' : PLACES[mode]);
		if (sent.place === 'item' && waits) return this.#sendPast(sent);
		const typed = await this.#type(sent);
		if (typed.kind === 'refused') {
			this.#remove(sent);
			return typed;
		}
		// Not known to have arrived, it shows as not confirmed until the record's copy arrives.
		if (typed.kind === 'unknown') return DONE;
		this.#delivered(sent);
		return sent.place === 'item' ? this.#intoTurn(sent) : DONE;
	}

	/** Shows a command sent before the conversation did, with the line the Agent answered it with. */
	showAnswered({ answer, sentAt, text }: LiveAnsweredCommand): void {
		const command = commandIn(text);
		if (command === null) return;
		const sent = this.#show(globalThis.crypto.randomUUID(), text, 'turn', command, sentAt);
		sent.answer = answer;
		sent.shows = true;
		this.#anchorAnswers();
		this.#delivered(sent);
	}

	async stop(): Promise<LiveActResult> {
		const waiting = this.#waiting();
		const { displaced, outcome } = await this.#driver.reply({ kind: 'stop' });
		this.#returned(waiting, displaced);
		if (outcome.kind !== 'unknown') return outcome.kind === 'confirmed' ? DONE : outcome;
		// Whether it stopped shows once the Agent no longer works.
		if (this.#disposed || !busy(this.#activity)) return DONE;
		return new Promise((resolve) => {
			this.#stops.add(() => resolve(DONE));
		});
	}

	/**
	 * Has the Agent compact what came before, which shows at once as the command the Agent records as
	 * it starts; at work, the Agent does it once its turn ends. One with nothing to compact yet takes
	 * the command all the same and says so on its screen alone, so an idle Agent that does not start
	 * within a few seconds is not going to.
	 */
	async compact(): Promise<LiveCompactResult> {
		const waits = busy(this.#activity);
		const id = globalThis.crypto.randomUUID();
		const sent = this.#show(id, COMPACT_COMMAND, waits ? 'queue' : 'turn');
		const typed = await this.#driver.act({ kind: 'compact' });
		if (typed.kind === 'refused') {
			this.#remove(sent);
			return typed;
		}
		if (typed.kind === 'confirmed') this.#delivered(sent);
		if (waits || (await this.#startsOn(sent))) return DONE;
		this.#remove(sent);
		return typed.kind === 'confirmed' ? NOT_STARTED : NO_EFFECT;
	}

	editQueued(messageId: string): Promise<LiveActResult> {
		return this.#deal(messageId, 'edit');
	}

	removeQueued(messageId: string): Promise<LiveActResult> {
		return this.#deal(messageId, 'remove');
	}

	sendQueuedNow(messageId: string): Promise<LiveActResult> {
		return this.#deal(messageId, 'send-now');
	}

	/** Takes what the Session reads of the Agent's screen now, whose queue shows with its input box. */
	read(reading: LiveInterfaceReading): void {
		if (reading.kind === 'none') this.#queue = [];
		if (reading.kind !== 'read' || reading.surface.kind !== 'main') return;
		this.#queue = reading.surface.queued;
		const waiting = new Set(this.#waiting().map(({ sent }) => sent));
		for (const sent of this.#messages) {
			if (waiting.has(sent)) {
				sent.queue = 'waits';
				// What went as a prompt of its own waits all the same where a turn was under way by then,
				// and so does a command that starts a turn.
				if (sent.place === 'turn' || sent.command) sent.place = 'queue';
			} else if (sent.queue === 'waits') sent.queue = { leftAt: Date.now() };
		}
		this.#schedule();
	}

	/**
	 * The Agent's screen settled with `held` in its input box: a message sent from here that lies there
	 * did not go, so it comes back to the person. One that waited in the queue came there by the
	 * person's own hand, as they took the queue back in the terminal, and only no longer waits.
	 */
	settle(held: string | null): void {
		if (held === null) return;
		const key = withoutSpace(held);
		const lying = this.#messages.filter(
			({ deliveredAt, key: words, queue }) =>
				queue !== 'waits' && (deliveredAt === null || queue !== null) && key.includes(words),
		);
		if (lying.length === 0) return;
		this.#messages = this.#messages.filter((sent) => !lying.includes(sent));
		this.#changed();
		const stuck = lying.filter(({ queue }) => queue === null);
		if (stuck.length > 0) this.#driver.handBack(stuck.map(({ text }) => text));
	}

	/** Takes the record as it now stands: a new message from the person there replaces the one it copies. */
	recorded(conversation: AgentConversation): void {
		this.#conversation = conversation;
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
			const copied = this.#copiedBy(message, count);
			if (copied.length === 0) {
				this.#unmatched = [...this.#unmatched, { count, id: message.id }].slice(-UNMATCHED_KEPT);
			}
			for (const sent of copied) this.#record(sent, message.id);
		}
		this.#anchorAnswers();
	}

	setActivity(activity: LiveConversationActivity): void {
		this.#activity = activity;
		this.#startedBy = null;
		this.#idleSince = activity === 'idle' ? (this.#idleSince ?? Date.now()) : null;
		if (!busy(activity)) this.#answerStops();
		this.#starts.look();
		this.#schedule();
		this.#comeBack();
	}

	/**
	 * Whether the record's last turn is open because a message sent here started it, while the Agent
	 * is not yet seen working on it: a turn under way, which reads otherwise as one cut short.
	 */
	startedTurn(conversation: AgentConversation): boolean {
		if (this.#startedBy === null || agentAway(this.#activity)) return false;
		const last = conversation.entries.at(-1);
		return (
			last?.kind === 'turn' && last.ending === 'unfinished' && last.prompt?.id === this.#startedBy
		);
	}

	/** `conversation` with the messages sent that are not queued, each where it goes. */
	placed(conversation: AgentConversation): AgentConversation {
		let { entries } = conversation;
		/** The last of the answers that stand after one entry or item, which the next comes after. */
		const last = new Map<string | null, string>();
		const runs = !agentAway(this.#activity);
		for (const sent of this.#messages) {
			if (sent.place === 'queue' || !sent.shows) continue;
			const { anchor } = sent;
			if (anchor?.kind === 'entry') {
				const turn = shownTurn(sent, runs);
				entries = insertedAfter(entries, last.get(anchor.entry) ?? anchor.entry, turn);
				last.set(anchor.entry, turn.id);
				continue;
			}
			const message = shownMessage(sent);
			const into = anchor === null ? entries.at(-1) : entries.find(({ id }) => id === anchor.turn);
			if (into?.kind !== 'turn' || (anchor === null && sent.place === 'turn')) {
				if (anchor === null) entries = [...entries, shownTurn(sent, runs)];
				continue;
			}
			const after = anchor === null ? (into.items.at(-1)?.id ?? null) : anchor.item;
			const place = `${into.id}\n${after ?? ''}`;
			const items = insertedAfter(into.items, last.get(place) ?? after, message);
			last.set(place, message.id);
			entries = entries.map((entry) => (entry === into ? { ...into, items } : entry));
		}
		return entries === conversation.entries ? conversation : { ...conversation, entries };
	}

	/** What waits in the Agent's queue until its turn ends, with what is on its way there. */
	queued(): readonly QueuedMessage[] {
		if (this.#reworking !== null) return this.#reworking;
		const waiting = this.#waiting();
		const known = waiting.every(({ whole }) => whole);
		const ids = queueIds(waiting);
		const rows = waiting.flatMap(({ sending, sent, text, whole }, index): QueuedMessage[] => {
			// One on its way into the turn only passes the queue, and shows in the turn.
			if (sent?.place === 'item') return [];
			const ready = !sending;
			// The others go in again after one of them is dealt with, which takes all their words.
			const alone = ready && (known || waiting.length === 1);
			return [
				{
					attachments: [],
					canEdit: ready,
					canRemove: alone,
					canSendNow: alone,
					delivery: 'after-turn',
					id: ids[index] ?? '',
					sending: null,
					text: whole ? text : `${text}…`,
				},
			];
		});
		const ways = this.#messages.filter(
			(sent) => sent.place === 'queue' && !waiting.some((one) => one.sent === sent),
		);
		return [
			...rows,
			...ways.map(
				(sent): QueuedMessage => ({
					attachments: [],
					canEdit: false,
					canRemove: false,
					canSendNow: false,
					delivery: 'after-turn',
					id: sent.localId,
					sending: sent.sending ? { localId: sent.localId, sentAt: sent.sentAt } : null,
					text: sent.text,
				}),
			),
		];
	}

	dispose(): void {
		this.#disposed = true;
		if (this.#sweep !== null) clearTimeout(this.#sweep);
		this.#sweep = null;
		for (const timer of this.#timers) clearTimeout(timer);
		this.#timers.clear();
		this.#answerStops();
		this.#starts.end();
	}

	/** The Agent's queue with the messages sent from here that stand in it. */
	#waiting(): readonly Waiting<Outgoing>[] {
		return waitingIn(
			this.#queue,
			this.#messages.filter((sent) => sent.answer === null && !sent.recorded),
		);
	}

	/** The texts the Agent's input box or queue may hold that the conversation has whole itself. */
	#known(): readonly string[] {
		const waiting = this.#waiting();
		const queue = waiting.every(({ whole }) => whole)
			? joinedQueues(waiting.map(({ text }) => text))
			: [];
		const own = this.#messages.filter(({ answer, recorded }) => answer === null && !recorded);
		return [...new Set([...queue, ...own.map(({ text }) => text)])];
	}

	/**
	 * Types `sent` for the Agent as a message of its own. One the Agent is gone with by then, without
	 * a word on what became of it, comes back to the person.
	 */
	async #type(sent: Outgoing): Promise<LiveInterfaceOutcome> {
		sent.typing = true;
		const typed = await this.#driver.act({ kind: 'send', text: sent.text });
		sent.typing = false;
		if (typed.kind !== 'refused') this.#comeBack();
		return typed;
	}

	/**
	 * Gives back to the person what an Agent that runs no more left of what was sent here: the messages
	 * its record holds no copy of. Of one of its commands there is nothing left to do.
	 */
	#comeBack(): void {
		if (!agentAway(this.#activity) || this.#reworking !== null) return;
		const left = this.#messages.filter(
			({ answer, recorded, typing }) => answer === null && !recorded && !typing,
		);
		if (left.length === 0) return;
		this.#messages = this.#messages.filter((sent) => !left.includes(sent));
		this.#changed();
		this.#handBackMessages(left);
	}

	/** Gives `sent` back to the person, but for the Agent's commands. */
	#handBackMessages(sent: readonly Outgoing[]): void {
		this.#driver.handBack(sent.filter((one) => viaOf(one) !== 'command').map(({ text }) => text));
	}

	/** Has the Agent take `sent` from its queue into the turn under way, where nothing else waits. */
	async #intoTurn(sent: Outgoing): Promise<LiveSendResult> {
		if (this.#over(sent)) return DONE;
		const now = await this.#driver.act({ kind: 'send-now' });
		if (this.#over(sent)) return DONE;
		sent.sending = false;
		if (now.kind !== 'confirmed') sent.place = 'queue';
		this.#changed();
		return now.kind === 'refused' ? { kind: 'queued', reason: now.reason } : DONE;
	}

	/** Sends `sent` into the turn under way past the messages that wait, which go on waiting. */
	async #sendPast(sent: Outgoing): Promise<LiveSendResult> {
		const waiting = this.#waiting();
		// Without all their words the others could not go in again, so it waits with them.
		if (!waiting.every(({ whole }) => whole)) {
			sent.place = 'queue';
			this.#changed();
			const typed = await this.#type(sent);
			if (typed.kind === 'refused') {
				this.#remove(sent);
				return typed;
			}
			if (typed.kind === 'confirmed') this.#delivered(sent);
			return { kind: 'queued', reason: null };
		}
		const done = await this.#rework(waiting, (others) => this.#goesFirst(sent, others));
		if (done.kind === 'refused') this.#remove(sent);
		else if (sent.place === 'queue') return { kind: 'queued', reason: null };
		return done;
	}

	/** Deals with one of the messages that wait, and leaves the others waiting. */
	async #deal(messageId: string, work: QueueWork): Promise<LiveActResult> {
		const waiting = this.#reworking === null ? this.#waiting() : [];
		const one = waiting[queueIds(waiting).indexOf(messageId)];
		// The Agent took it meanwhile, which is what sending it now was to do.
		if (one === undefined) return work === 'send-now' ? DONE : GONE;
		if (work === 'send-now' && waiting.length === 1) {
			const now = await this.#driver.act({ kind: 'send-now' });
			if (now.kind === 'refused') return now;
			// Not known to have gone in, it stays queued until the record's copy arrives.
			if (now.kind === 'confirmed' && one.sent !== null && !one.sent.recorded) {
				one.sent.place = 'item';
				this.#changed();
			}
			return DONE;
		}
		return this.#rework(waiting, async (back) => {
			const others = back.filter((other) => other !== one);
			if (!back.includes(one)) {
				await this.#wait(others);
				return work === 'send-now' ? DONE : GONE;
			}
			if (work === 'send-now') {
				return this.#goesFirst(one.sent ?? this.#adopt(one.text, 'item'), others);
			}
			if (one.sent !== null) this.#remove(one.sent);
			if (work === 'edit') this.#driver.handBack([one.text], true);
			await this.#wait(others);
			return DONE;
		});
	}

	/**
	 * Takes every message out of the Agent's queue and has `then` see to those that came back, while
	 * what waited goes on showing as it did. Texts that cannot be told apart all go to the person.
	 */
	async #rework(
		waiting: readonly Waiting<Outgoing>[],
		then: (back: readonly Waiting<Outgoing>[]) => Promise<LiveActResult>,
	): Promise<LiveActResult> {
		this.#reworking = this.queued().map((message) => ({
			...message,
			canEdit: false,
			canRemove: false,
			canSendNow: false,
		}));
		this.#changed();
		try {
			const { displaced, outcome } = await this.#driver.reply({ kind: 'take-back' });
			const { from, others } = cameBack(
				waiting.map(({ text }) => text),
				displaced,
			);
			if (from === null) {
				if (displaced.length === 0) return outcome.kind === 'refused' ? outcome : GONE;
				this.#returned(waiting, displaced);
				return DONE;
			}
			this.#driver.handBack(others);
			return await then(waiting.slice(from));
		} finally {
			this.#reworking = null;
			this.#changed();
			this.#schedule();
			this.#comeBack();
		}
	}

	/** Sends `first` into the turn under way, then has `others` wait again. */
	async #goesFirst(first: Outgoing, others: readonly Waiting<Outgoing>[]): Promise<LiveActResult> {
		first.place = 'item';
		first.sending = true;
		this.#goesAgain(first);
		const typed = await this.#type(first);
		if (typed.kind === 'refused') {
			this.#remove(first);
			this.#driver.handBack([first.text]);
			await this.#wait(others);
			return typed;
		}
		if (typed.kind === 'confirmed') {
			this.#delivered(first);
			await this.#intoTurn(first);
		}
		await this.#wait(others);
		return DONE;
	}

	/** Has the messages wait again, in their order; one that cannot comes back to the person. */
	async #wait(messages: readonly Waiting<Outgoing>[]): Promise<void> {
		for (const { sent, text } of messages) {
			const one = sent ?? this.#adopt(text, 'queue');
			this.#goesAgain(one);
			const typed = await this.#type(one);
			if (typed.kind === 'refused') {
				this.#remove(one);
				this.#driver.handBack([text]);
			} else if (typed.kind === 'confirmed') this.#delivered(one);
		}
	}

	/** Forgets what came of `sent` before it came out of the queue, as it goes in again. */
	#goesAgain(sent: Outgoing): void {
		sent.deliveredAt = null;
		sent.queue = null;
	}

	/** Follows a message that came another way as one sent from here, as it goes in again. */
	#adopt(text: string, place: Place): Outgoing {
		return this.#show(globalThis.crypto.randomUUID(), text, place);
	}

	/**
	 * Gives the texts that came out of the Agent's input box and queue back to the person, those of
	 * the messages that waited a paragraph each, which then wait no more.
	 */
	#returned(waiting: readonly Waiting<Outgoing>[], displaced: readonly string[]): void {
		if (displaced.length === 0) return;
		const { from, others } = cameBack(
			waiting.map(({ text }) => text),
			displaced,
		);
		const keys = displaced.map(withoutSpace);
		const back =
			from === null
				? waiting.filter(({ text }) => keys.some((key) => key.includes(withoutSpace(text))))
				: waiting.slice(from);
		const gone = new Set(back.map(({ sent }) => sent));
		this.#messages = this.#messages.filter((sent) => !gone.has(sent));
		this.#changed();
		const texts = back.map(({ text }) => text).join('\n\n');
		this.#driver.handBack(from === null ? others : [...others, texts]);
	}

	/**
	 * Runs one of the Agent's commands. A bare one that opens a page of the Agent's never shows as a
	 * message; any other shows like one, with the line the Agent answers it with, where it does.
	 */
	async #run(localId: string, text: string, command: TypedCommand): Promise<LiveSendResult> {
		const sent = this.#show(localId, text, busy(this.#activity) ? 'item' : 'turn', command);
		const going: SentCommand = { at: Date.now(), opened: () => this.#remove(sent) };
		this.#pages.commandSent(going);
		const typed = await this.#driver.act({
			arguments: command.arguments,
			kind: 'command',
			name: command.name,
		});
		if (typed.kind === 'refused') {
			this.#pages.commandRefused(going);
			this.#remove(sent);
			return typed;
		}
		if (typed.kind === 'unknown') return DONE;
		if (typed.answer !== null) {
			sent.answer = typed.answer;
			sent.shows = true;
			this.#anchorAnswers();
		}
		this.#delivered(sent);
		return DONE;
	}

	/** Shows `text` where it goes in the conversation at once, as on its way to the Agent. */
	#show(
		localId: string,
		text: string,
		place: Place,
		command: TypedCommand | null = null,
		sentAt = Date.now(),
	): Outgoing {
		const sent: Outgoing = {
			after: this.#recordedCount,
			anchor: null,
			answer: null,
			command: command !== null,
			deliveredAt: null,
			key: withoutSpace(text),
			localId,
			place,
			queue: null,
			recorded: false,
			sending: true,
			sentAt,
			shows: command === null || command.arguments !== null,
			text,
			typing: false,
		};
		this.#messages = [...this.#messages, sent];
		this.#changed();
		if (!sent.shows) {
			const timer = setTimeout(() => {
				this.#timers.delete(timer);
				if (sent.shows || !this.#messages.includes(sent)) return;
				sent.shows = true;
				this.#changed();
			}, OPENS_MS);
			this.#timers.add(timer);
		}
		return sent;
	}

	/** Whether the Agent starts on `sent` soon, which it does once it works or recorded it. */
	#startsOn(sent: Outgoing): Promise<boolean> {
		return this.#starts.until(() => sent.recorded || busy(this.#activity), START_MS);
	}

	#delivered(sent: Outgoing): void {
		sent.deliveredAt = Date.now();
		if (sent.place !== 'item' || sent.command) sent.sending = false;
		// A copy the record showed before the Agent's screen did, which no text matched, is this one's.
		const copy = this.#unmatched.find(({ count }) => count > sent.after);
		if (copy !== undefined && sent.answer === null && !sent.recorded) {
			this.#unmatched = this.#unmatched.filter((unmatched) => unmatched !== copy);
			this.#record(sent, copy.id);
		}
		this.#changed();
		this.#schedule();
	}

	/** The messages sent here that the record's `count`th new one, `message`, is the copy of. */
	#copiedBy(message: ConversationUserMessage, count: number): readonly Outgoing[] {
		const { text } = message;
		const earlier = this.#messages.filter((sent) => sent.answer === null && sent.after < count);
		if (text.kind === 'inline') {
			const key = withoutSpace(text.text);
			// The person may have typed the command for Plan mode, which the record's copy leaves out.
			const kept = withoutSpace(keptWords(message));
			const same = earlier.find((sent) => sent.key === key || sent.key === kept);
			if (same !== undefined) return [same];
			const joined = joinedInto(
				key,
				earlier.filter(({ place }) => place !== 'turn'),
			);
			if (joined.length > 0) return joined;
		}
		return earlier.filter(({ deliveredAt }) => deliveredAt !== null).slice(0, 1);
	}

	/** Takes `sent` as copied by the record's message `copy`. */
	#record(sent: Outgoing, copy: string): void {
		sent.recorded = true;
		this.#messages = this.#messages.filter((one) => one !== sent);
		if (sent.place === 'turn' && !busy(this.#activity)) this.#startedBy = copy;
		this.#starts.look();
	}

	/**
	 * Has each answered command stand after what the record holds now, once no message sent before it
	 * is still on its way there.
	 */
	#anchorAnswers(): void {
		const last = this.#conversation.entries.at(-1);
		for (const sent of this.#messages) {
			if (sent.answer === null) {
				if (sent.place !== 'queue') return;
				continue;
			}
			sent.anchor ??=
				last?.kind === 'turn' && sent.place === 'item'
					? { item: last.items.at(-1)?.id ?? null, kind: 'item', turn: last.id }
					: { entry: last?.id ?? null, kind: 'entry' };
		}
	}

	/** Whether nothing is left to do for `sent`: the record has it, or it no longer shows. */
	#over(sent: Outgoing): boolean {
		return sent.recorded || !this.#messages.includes(sent);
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

	/** When a message the Agent took no longer shows for want of a copy; null for one that stays. */
	#dropsAt({ answer, deliveredAt, queue }: Outgoing): number | null {
		// What waits leaves the queue for a moment while one of its messages is dealt with.
		if (deliveredAt === null || answer !== null || this.#reworking !== null) return null;
		if (queue !== null && queue !== 'waits') return queue.leftAt + UNRECORDED_MS;
		return this.#idleSince === null ? null : Math.max(this.#idleSince, deliveredAt) + UNRECORDED_MS;
	}

	/** Lets go, once their time is up, of what the Agent took whose copies the record still lacks. */
	#schedule(): void {
		if (this.#sweep !== null) clearTimeout(this.#sweep);
		this.#sweep = null;
		if (this.#disposed) return;
		const due = this.#messages.flatMap((sent) => this.#dropsAt(sent) ?? []);
		if (due.length === 0) return;
		this.#sweep = setTimeout(() => this.#drop(), Math.max(0, Math.min(...due) - Date.now()));
	}

	/** The Agent records every message, so one without a copy never got there: the person has it back. */
	#drop(): void {
		this.#sweep = null;
		const now = Date.now();
		const over = this.#messages.filter((sent) => (this.#dropsAt(sent) ?? Infinity) <= now);
		if (over.length > 0) {
			this.#messages = this.#messages.filter((sent) => !over.includes(sent));
			this.#changed();
			this.#handBackMessages(over);
		}
		this.#schedule();
	}
}
