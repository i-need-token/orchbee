import {
	asMessage,
	joinedTexts,
	shellCommandIn,
	type AgentConversation,
	type ConversationUserMessage,
	type QueuedMessage,
} from '../agent-conversation-model';
import { agentAway, COMPACT_COMMAND, keptWords, textAtHand } from '../agent-conversation-policy';
import type { ConversationOutgoingMessage } from '../agent-conversation-view';
import type {
	LiveActResult,
	LiveCompactResult,
	LiveConversationActivity,
	LiveFirstMessage,
	LiveKeptCommand,
	LiveSendResult,
	LiveTerminalActions,
} from './agent-conversation-live-contract';
import type {
	LiveInterfaceIntent,
	LiveInterfaceOutcome,
	LiveInterfaceQueued,
	LiveInterfaceReading,
	LiveInterfaceShell,
} from './live-interface-contract';
import type { LiveDriver } from './LiveDriver';
import { LiveWaits } from './LiveWaits';
import {
	cameBack,
	joinedInto,
	joinedQueues,
	rowsWithout,
	waitingIn,
	type Waiting,
} from './message-queue';
import {
	commandIn,
	insertedAfter,
	PLACES,
	queueIds,
	RAN_UNSEEN,
	shownMessage,
	shownTurn,
	viaOf,
	wordsOf,
	type Failure,
	type Outgoing,
	type OutgoingKind,
	type Place,
	type TypedCommand,
} from './outgoing-messages';
import { lastUserMessage, userMessagesAfter } from './recorded-messages';
import { followedShells, type ShellRow } from './followedShells';
import { withoutSpace } from './withoutSpace';

/**
 * How long a message the Agent took may go without its copy in the record once the Agent is idle, or
 * has taken it out of its queue, after which it no longer shows: the Agent let it go without a turn.
 */
const UNRECORDED_MS = 10_000;
/**
 * How long after a message left the Agent's queue an error that the screen goes on naming is that of
 * the turn before, where the Agent was not seen at work since; after that it is the message's own.
 */
const LEFT_MS = 1_000;
/** How many of the record's new messages that matched none sent wait for one the Agent takes later. */
const UNMATCHED_KEPT = 8;
/** How long an Agent that took a message may go without starting on it before it is not going to. */
const START_MS = 3_000;
/**
 * How long a bare command goes without showing in the conversation, in which one that opens a page of
 * the Agent's has the page show in its place.
 */
const OPENS_MS = 500;

const DONE: LiveActResult = { kind: 'done' };
const GONE: LiveActResult = { kind: 'refused', reason: 'state-changed' };
const NO_EFFECT: LiveCompactResult = { kind: 'refused', reason: 'no-effect' };
const NOT_STARTED: LiveCompactResult = { kind: 'not-started' };

/** One of the Agent's commands as it goes in: when, with the way to take the page it opened for it. */
export interface SentCommand {
	readonly at: number;
	/** It opened the page that shows, which stands for it from now on. */
	opened(): void;
}

/** What a conversation's commands take beside its terminal. */
interface CommandWays {
	/** Whether a message that is a command, of the Agent's or for the person's own shell, goes as one. */
	readonly runs: boolean;
	/** What learns which page each of the Agent's commands opens. */
	readonly pages: CommandWatch;
	/** Those run before the conversation last closed, and what takes them as it closes. */
	readonly kept: readonly LiveKeptCommand[];
	readonly keeps: (commands: readonly LiveKeptCommand[]) => void;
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

/** Whether a turn is under way, of which a command the person runs in their own shell is none. */
function inTurn(activity: LiveConversationActivity): boolean {
	return activity === 'working' || activity === 'waiting';
}

/** Since when `sent` is out of the Agent's queue; null where it waits there, or never did. */
function leftAt({ queue }: Outgoing): number | null {
	return queue === null || queue === 'waits' ? null : queue.leftAt;
}

/** Whether `sent` left the Agent's queue only now. */
function justLeft(sent: Outgoing): boolean {
	const at = leftAt(sent);
	return at !== null && Date.now() - at < LEFT_MS;
}

/**
 * Whether `sent` is a bare command that the Agent took without a word or a turn, as `/clear`, which had it
 * go to another conversation: there is nothing of it to show in this one again. One that waits in the
 * Agent's queue has yet to do anything.
 */
function goneUnseen({ answer, failure, kind, queue, text, worked }: Outgoing): boolean {
	const bare = kind === 'command' && commandIn(text)?.arguments === null;
	return bare && queue !== 'waits' && answer === null && failure === null && !worked;
}

/** All in a text but its letters and digits. */
const SIGNS = /[^\p{L}\p{N}]+/gu;

/**
 * Whether `message`, the record's, may be the one whose words are `key` as the Agent wrote that anew,
 * so that it still has all of its letters in their order.
 */
function mayRead({ text }: ConversationUserMessage, key: string): boolean {
	// Of a long one only the start is at hand.
	if (text.kind !== 'inline') return true;
	const read = text.text.toLowerCase();
	let at = 0;
	for (const letter of key.toLowerCase().replace(SIGNS, '')) {
		at = read.indexOf(letter, at) + 1;
		if (at === 0) return false;
	}
	return true;
}

/** Whether what the person sends waits. */
function busy(activity: LiveConversationActivity): boolean {
	return inTurn(activity) || activity === 'awaiting-command';
}

/**
 * What the person does in a conversation through the Agent's terminal, which Orchbee types there for
 * them. A message shows where it goes at once, and the record's own copy takes its place once the
 * Agent writes it, matched by its text, or else by order once the Agent's screen showed it taken.
 *
 * What waits for a turn to end is what the Agent's own queue holds, wherever it was typed. The Agent
 * takes back or sends on only all of it at once, so for one of several the others go in again after.
 * Out of the queue, it starts a turn, and shows as one.
 *
 * A command goes like a message. One the Agent answers with a line of its own keeps the line here,
 * where it was sent; one that opens a page of the Agent's has the page stand for it. One for the
 * person's own shell shows as the Agent's screen has it, also where it was typed there and still runs.
 * The Agent's record holds nothing of either, so the window keeps them while the conversation is closed,
 * as it does a message that the record has no copy of by then: its turn may fail before it ever has.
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
	/**
	 * What went before the conversation opened and has no copy in the end of the record, the start of
	 * which is still being read, each with the last of the record's messages before it, or null for none.
	 */
	#early: ReadonlyMap<Outgoing, string | null> = new Map();
	/** When the Agent last became idle; null while it is not. */
	#idleSince: number | null;
	readonly #keeps: CommandWays['keeps'];
	/** The last of the record's messages from the person, which later ones come after. */
	#lastRecorded: string | null;
	#messages: readonly Outgoing[];
	/** What learns which page each command opens. */
	readonly #pages: CommandWatch;
	/** The Agent's queue as its screen showed it last. */
	#queue: readonly LiveInterfaceQueued[] = [];
	/** How many of the record's messages from the person came since the conversation opened. */
	#recordedCount = 0;
	/** What waits while one of the queue's messages is dealt with, as it shows meanwhile. */
	#reworking: readonly QueuedMessage[] | null = null;
	/**
	 * The record's copy of a message sent here that started a turn, on which the Agent was not seen at
	 * work before; null otherwise. Until its state next changes, that turn is under way, not cut short.
	 */
	#startedBy: string | null = null;
	/** What waits to see the Agent start on something. */
	readonly #starts = new LiveWaits();
	/** Stops whose outcome was not seen, each answered once the Agent no longer works. */
	readonly #stops = new Set<() => void>();
	#sweep: ReturnType<typeof setTimeout> | null = null;
	readonly #timers = new Set<ReturnType<typeof setTimeout>>();
	/** The commands for the person's own shell on the Agent's screen as read last; null before. */
	#shells: readonly ShellRow[] | null = null;
	/** Whether the record's start is still being read, before which earlier messages may appear. */
	#truncated: boolean;
	/** What is being typed for the Agent now. */
	readonly #typing = new Set<Promise<unknown>>();
	/** The record's new messages from the person that matched none sent, with their count. */
	#unmatched: readonly {
		readonly count: number;
		readonly message: ConversationUserMessage;
	}[] = [];

	constructor(
		driver: LiveDriver,
		conversation: AgentConversation,
		activity: LiveConversationActivity,
		changed: () => void,
		{ keeps, kept, pages, runs }: CommandWays,
	) {
		this.#activity = activity;
		this.#changed = changed;
		this.#commands = runs;
		this.#conversation = conversation;
		this.#driver = driver;
		this.#idleSince = activity === 'idle' ? Date.now() : null;
		this.#keeps = keeps;
		this.#lastRecorded = lastUserMessage(conversation);
		this.#messages = kept.map((command) => ({ ...command }));
		this.#pages = pages;
		this.#truncated = conversation.truncatedStart;
		driver.knows(() => this.#known());
		const [first] = kept;
		if (first !== undefined) this.#leaveCopied(this.#messages, first.seen);
	}

	/** Whether a message that is one of the Agent's commands goes as one. */
	get takesCommands(): boolean {
		return this.#commands;
	}

	/** Settles once what is being typed for the Agent went or came back; null while nothing is. */
	sending(): Promise<unknown> | null {
		return this.#typing.size === 0 ? null : Promise.allSettled(this.#typing);
	}

	/** Sends `message`, which the conversation may have `shown` already while it waited for the Agent. */
	async send(message: ConversationOutgoingMessage, shown = false): Promise<LiveSendResult> {
		const { localId, mode, text } = message;
		const command = this.#commands ? commandIn(text) : null;
		if (command !== null) return this.#run(localId, text, command, shown);
		const waits = this.#waiting().length > 0;
		// A command for the person's own shell never goes into a turn.
		const sent = this.#show(localId, text, mode === null ? 'turn' : PLACES[mode]);
		if (sent.kind === 'shell' && sent.place === 'item') sent.place = 'queue';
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

	/**
	 * Shows what the Agent took before the conversation showed, in the order it went. One that the record
	 * has by now is left out, and any other goes on as if it had been sent here.
	 */
	showFirst(messages: readonly LiveFirstMessage[]): void {
		const taken = messages.flatMap((message) => {
			const { answer, error, sentAt, text } = message;
			if (answer !== null || shellCommandIn(text) !== null) {
				this.#showFirstCommand(message);
				return [];
			}
			const place = error === null ? 'queue' : 'turn';
			const id = globalThis.crypto.randomUUID();
			const sent = this.#follows(id, text, place, sentAt, commandIn(text));
			sent.deliveredAt = Date.now();
			sent.sending = false;
			sent.shows = true;
			sent.worked = true;
			// It may wait in the queue still, by the screen as read last or next.
			if (error === null) sent.queue = 'waits';
			return [{ error, sent }];
		});
		this.#leaveCopied(
			taken.map(({ sent }) => sent),
			null,
		);
		for (const { error, sent } of taken) {
			if (error === null || sent.recorded) continue;
			// Nothing came before it. The Agent may have said the same as it started.
			sent.anchor = { entry: null, kind: 'entry' };
			this.#fail([sent], { at: Date.now(), error, sure: false });
		}
		this.#lookQueue();
		this.#anchorAnswers();
		this.#changed();
		this.#schedule();
		this.#comeBack();
	}

	/**
	 * Shows a command that started the Agent: one of the Agent's with the line it answered it with, and
	 * one for the person's own shell as the Agent's screen has it.
	 */
	#showFirstCommand({ answer, sentAt, text }: LiveFirstMessage): void {
		const command = commandIn(text);
		if (command === null && answer !== null) return;
		const sent = this.#follows(globalThis.crypto.randomUUID(), text, 'turn', sentAt, command);
		sent.answer = answer;
		sent.shows = true;
		this.#anchorAnswers();
		this.#delivered(sent);
		if (sent.kind !== 'shell' || this.#shells === null) return;
		// The screen read so far may have it, which then showed as one that came another way.
		const shells = this.#shells.map(({ shell }) => shell);
		this.#messages = this.#messages.filter(
			(one) => one.sentAt !== null || one.key !== sent.key || one.kind !== 'shell',
		);
		this.#shells = null;
		this.#follow(shells);
		this.#changed();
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
		const typed = await this.#type(sent, { kind: 'compact' });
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
		if (reading.kind === 'none') {
			this.#queue = [];
			this.#shells = null;
		}
		if (reading.kind !== 'read' || reading.surface.kind !== 'main') return;
		this.#queue = reading.surface.queued;
		this.#lookQueue();
		this.#follow(reading.surface.shells);
		this.#schedule();
	}

	/** Has each message sent here know whether it waits in the Agent's queue as the screen showed that last. */
	#lookQueue(): void {
		const waiting = new Set(this.#waiting().map(({ sent }) => sent));
		for (const sent of this.#messages) {
			if (waiting.has(sent)) {
				sent.queue = 'waits';
				// What went as a prompt of its own waits all the same where a turn was under way by then,
				// and so does a command that starts a turn.
				if (sent.place === 'turn' || sent.kind === 'command') sent.place = 'queue';
			} else if (sent.queue === 'waits') {
				sent.queue = { leftAt: Date.now() };
				sent.deliveredAt ??= Date.now();
				sent.worked = inTurn(this.#activity);
			}
		}
	}

	/**
	 * The Agent's screen settled with `held` in its input box: a message sent from here that lies there
	 * did not go, so it comes back to the person. One that waited in the queue came there by the
	 * person's own hand, as they took the queue back in the terminal, and only no longer waits. Any
	 * other that is out of the queue starts a turn.
	 */
	settle(held: string | null): void {
		if (held !== null) this.#leaveLying(held);
		if (this.#reworking !== null) return;
		const starts = this.#messages.filter(
			({ deliveredAt, kind, place, queue }) =>
				place === 'queue' && kind !== 'shell' && queue !== 'waits' && deliveredAt !== null,
		);
		if (starts.length === 0) return;
		for (const sent of starts) {
			sent.place = 'turn';
			sent.sending = false;
			// The Agent may have taken it before its screen was read with the message in the queue.
			sent.queue ??= { leftAt: sent.deliveredAt ?? Date.now() };
		}
		this.#changed();
		this.#schedule();
	}

	/** Lets go of the messages that lie in the Agent's input box, which holds `held`. */
	#leaveLying(held: string): void {
		const key = withoutSpace(held);
		const command = shellCommandIn(held) !== null;
		const lying = this.#messages.filter((sent) => {
			const { deliveredAt, failure, key: words, kind, place, queue, run } = sent;
			const left = queue !== null && queue !== 'waits' && (place !== 'turn' || justLeft(sent));
			return (
				((deliveredAt === null && queue === null) || left) &&
				failure === null &&
				run === null &&
				(kind !== 'shell' || command) &&
				key.includes(words)
			);
		});
		if (lying.length === 0) return;
		this.#messages = this.#messages.filter((sent) => !lying.includes(sent));
		this.#changed();
		const stuck = lying.filter(({ queue }) => queue === null);
		if (stuck.length > 0) this.#driver.handBack(stuck.map(({ text }) => text));
	}

	/** Takes the record as it now stands: a new message from the person there replaces the one it copies. */
	recorded(conversation: AgentConversation): void {
		const [known] = userMessagesAfter(this.#conversation, null) ?? [];
		this.#conversation = conversation;
		const whole = this.#truncated && !conversation.truncatedStart;
		this.#truncated = conversation.truncatedStart;
		if (whole) this.#leaveEarly(known?.id ?? null);
		this.#takeArrived(whole);
		if (!whole) return;
		// Only now is all of the record there to tell what never got into it.
		this.#schedule();
		this.#comeBack();
	}

	/** Has the record's new messages replace what they copy; its start may be read only now, as `whole` says. */
	#takeArrived(whole: boolean): void {
		// The record's start, now read, may hold messages older than any sent here.
		const arrived =
			whole && this.#lastRecorded === null
				? null
				: userMessagesAfter(this.#conversation, this.#lastRecorded);
		if (arrived === null) {
			this.#lastRecorded = lastUserMessage(this.#conversation);
			return;
		}
		this.#lastRecorded = arrived.at(-1)?.id ?? this.#lastRecorded;
		for (const message of arrived) {
			this.#recordedCount += 1;
			const count = this.#recordedCount;
			const copied = this.#copiedBy(
				message,
				this.#messages.filter(({ after }) => after < count),
			);
			if (copied.length === 0) {
				this.#unmatched = [...this.#unmatched, { count, message }].slice(-UNMATCHED_KEPT);
			}
			for (const sent of copied) this.#record(sent, message.id);
		}
		this.#anchorAnswers();
	}

	setActivity(activity: LiveConversationActivity): void {
		const begins = inTurn(activity) && !inTurn(this.#activity);
		this.#activity = activity;
		this.#startedBy = null;
		if (begins) {
			this.#goOn();
			for (const sent of this.#messages) sent.worked = true;
		}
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

	/**
	 * Whether the Agent was at work last on a turn that a message sent here started and that the record
	 * is still to take. It takes one a good moment later, by when that turn may be over, or never, where
	 * the turn failed.
	 */
	aheadOfRecord(): boolean {
		const last = this.#conversation.entries.at(-1)?.id ?? null;
		return this.#messages.some((sent) =>
			sent.failure === null
				? this.#startsNext(sent) && sent.worked
				: sent.anchor === null || (sent.anchor.kind === 'entry' && sent.anchor.entry === last),
		);
	}

	/**
	 * The Agent's screen says that `error` ended the turn it was at work on last, which is the one that
	 * the last message sent here started, seen at work or not, or all that left the queue at once. Where
	 * it does not say so `anew`, it may have said that of the turn before, so only a message the Agent
	 * took by now counts, and not a command that may just open a page; nor does one that left the queue
	 * only now, as that turn ended. True where a turn is over by it that a message sent here started.
	 */
	failed(error: string, anew: boolean): boolean {
		const started = this.#startedBy !== null;
		this.#startedBy = null;
		const next = this.#messages.filter((sent) => {
			const { deliveredAt, kind, queue, text, worked } = sent;
			if (kind === 'shell' || !this.#startsNext(sent)) return false;
			if (queue !== null) return worked || !justLeft(sent);
			const opens = kind === 'command' && commandIn(text)?.arguments === null;
			return anew || (deliveredAt !== null && !opens);
		});
		const joined = (next.at(-1)?.queue ?? null) !== null;
		const over = joined ? next.filter(({ queue }) => queue !== null) : next.slice(-1);
		const sure = anew && (!joined || over.every(({ worked }) => worked));
		this.#fail(over, { at: Date.now(), error, sure });
		return started || over.length > 0;
	}

	/**
	 * From when on an error that the Agent's screen names all along is that of a message, which left the
	 * queue only now without the Agent seen at work since; null for none.
	 */
	mayFailAt(): number | null {
		const left = this.#messages.find(
			(sent) => this.#startsNext(sent) && !sent.worked && justLeft(sent),
		);
		const at = left === undefined ? null : leftAt(left);
		return at === null ? null : at + LEFT_MS;
	}

	/**
	 * `conversation` with the messages sent that are not queued, each where it goes. The Agent's screen
	 * may say that the person `stopped` the turn it was at work on last.
	 */
	placed(conversation: AgentConversation, stopped = false): AgentConversation {
		let { entries } = conversation;
		/** The last of the answers that stand after one entry or item, which the next comes after. */
		const last = new Map<string | null, string>();
		const runs = !agentAway(this.#activity);
		for (const sent of this.#messages) {
			if (sent.place === 'queue' || !sent.shows) continue;
			const { anchor } = sent;
			if (anchor?.kind === 'entry') {
				const turn = shownTurn(sent, runs, stopped && sent.worked);
				entries = insertedAfter(entries, last.get(anchor.entry) ?? anchor.entry, turn);
				last.set(anchor.entry, turn.id);
				continue;
			}
			const message = shownMessage(sent, runs);
			const into = anchor === null ? entries.at(-1) : entries.find(({ id }) => id === anchor.turn);
			if (into?.kind !== 'turn' || (anchor === null && sent.place === 'turn')) {
				if (anchor === null) {
					entries = [...entries, shownTurn(sent, runs, stopped && sent.worked)];
				}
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
		// Nothing goes past a command the Agent waits for, and no command for the shell into a turn.
		const turn = this.#activity !== 'awaiting-command';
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
					canSendNow: alone && turn && shellCommandIn(text) === null,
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
					sending: shownMessage(sent, true).sending,
					text: sent.text,
				}),
			),
		];
	}

	/** Has the window keep what was sent here, but for what is only on its way to the Agent. */
	#keep(): void {
		const back = this.#unsent();
		this.#keeps(
			this.#messages.flatMap((sent) => {
				if (sent.typing) return [];
				const taken = sent.deliveredAt !== null || sent.queue !== null;
				if (!taken && sent.kind === 'shell') return [];
				if (goneUnseen(sent)) return [];
				return [
					{
						...sent,
						after: 0,
						byWords: true,
						deliveredAt: taken ? (sent.deliveredAt ?? Date.now()) : null,
						returns: back.includes(sent) && viaOf(sent) !== 'command',
						seen: this.#early.has(sent) ? (this.#early.get(sent) ?? null) : this.#lastRecorded,
						sending: !taken,
						worked: true,
					},
				];
			}),
		);
	}

	dispose(): void {
		this.#disposed = true;
		this.#keep();
		if (this.#sweep !== null) clearTimeout(this.#sweep);
		this.#sweep = null;
		for (const timer of this.#timers) clearTimeout(timer);
		this.#timers.clear();
		this.#answerStops();
		this.#starts.end();
	}

	/** The Agent's queue with the messages sent from here that stand in it. */
	#waiting(): readonly Waiting<Outgoing>[] {
		return waitingIn(this.#queue, this.#left());
	}

	/** What was sent here of which nothing else tells yet what became of it. */
	#left(): readonly Outgoing[] {
		return this.#messages.filter(
			({ answer, failure, recorded, run }) =>
				answer === null && failure === null && run === null && !recorded,
		);
	}

	/** Whether `sent` starts the turn after the last one the record holds, or is out of the queue to. */
	#startsNext(sent: Outgoing): boolean {
		const { place, queue } = sent;
		const next = queue === null ? place === 'turn' : queue !== 'waits' && place !== 'item';
		return next && this.#left().includes(sent);
	}

	/** The texts the Agent's input box or queue may hold that the conversation has whole itself. */
	#known(): readonly string[] {
		const waiting = this.#waiting();
		const queue = waiting.every(({ whole }) => whole)
			? joinedQueues(waiting.map(({ text }) => text))
			: [];
		return [...new Set([...queue, ...this.#left().map(({ text }) => text)])];
	}

	/**
	 * Takes the commands for the person's own shell that the Agent's screen shows now, each for the one
	 * sent from here that it is. One that came another way shows here too as long as it runs, since the
	 * person may wait for it. One no longer in sight ends without a word.
	 */
	#follow(shown: readonly LiveInterfaceShell[]): void {
		const own = this.#messages.filter(({ kind }) => kind === 'shell');
		this.#shells = followedShells(this.#shells, shown, own);
		const seen = new Set<Outgoing>();
		for (const row of this.#shells) {
			const { among, shell } = row;
			if (row.sent === null && shell.state !== 'ended' && among.length === 0) {
				row.sent = this.#follows(globalThis.crypto.randomUUID(), `!${shell.command}`, 'turn', null);
			}
			if (row.sent === null) continue;
			seen.add(row.sent);
			row.sent.run = shell;
			row.sent.place = 'turn';
			row.sent.sending = false;
			row.sent.deliveredAt ??= Date.now();
		}
		for (const sent of own) {
			if (sent.run !== null && sent.run.state !== 'ended' && !seen.has(sent)) sent.run = RAN_UNSEEN;
		}
		this.#anchorAnswers();
	}

	/**
	 * Types `sent` for the Agent, as a message of its own but for another `intent`. One the Agent is
	 * gone with by then, without a word on what became of it, comes back to the person.
	 */
	async #type(
		sent: Outgoing,
		intent: LiveInterfaceIntent = { kind: 'send', text: sent.text },
	): Promise<LiveInterfaceOutcome> {
		sent.typing = true;
		const typing = this.#driver.act(intent);
		this.#typing.add(typing);
		const typed = await typing;
		this.#typing.delete(typing);
		sent.typing = false;
		if (typed.kind === 'refused') return typed;
		this.#comeBack();
		if (this.#disposed) {
			if (typed.kind === 'confirmed') sent.deliveredAt = Date.now();
			this.#keep();
		}
		return typed;
	}

	/**
	 * What an Agent that runs no more leaves of what was sent here: the messages its record holds no copy
	 * of. One for the person's own shell that it took may have run.
	 */
	#unsent(): readonly Outgoing[] {
		return this.#left().filter(
			({ deliveredAt, kind, queue, typing }) =>
				!typing && (kind !== 'shell' || deliveredAt === null || queue === 'waits'),
		);
	}

	/**
	 * Gives back to the person what an Agent that runs no more left of what was sent here, once all of the
	 * record is there to tell. Of one of its commands there is nothing left to do.
	 */
	#comeBack(): void {
		if (!agentAway(this.#activity) || this.#reworking !== null) return;
		const left = this.#unsent().filter((sent) => !this.#early.has(sent));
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
			this.#reworking = this.#reworking?.filter(({ id }) => id !== messageId) ?? null;
			if (one.sent === null) this.#changed();
			else this.#remove(one.sent);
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
			const back = waiting.slice(from);
			this.#queue = rowsWithout(this.#queue, back);
			this.#driver.handBack(others);
			return await then(back);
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

	/** Shows a message that came another way as one sent from here now. */
	#adopt(text: string, place: Place): Outgoing {
		return this.#show(globalThis.crypto.randomUUID(), text, place);
	}

	/**
	 * Gives the texts that came out of the Agent's input box and queue back to the person, those of
	 * the messages that waited a paragraph each, which then wait no more. A text that starts as a
	 * command does may hold messages that waited beside one, which then must not run with it.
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
		// The Agent's screen may have shown them last, and they are the person's again.
		this.#queue = rowsWithout(this.#queue, back);
		this.#changed();
		if (from === null) {
			this.#driver.handBack(waiting.length > 1 ? others.map(asMessage) : others);
			return;
		}
		const texts = back.reduce((joined, { text }) => joinedTexts(joined, text), '');
		this.#driver.handBack([...others, texts]);
	}

	/**
	 * Runs one of the Agent's commands. A bare one that opens a page of the Agent's never shows as a
	 * message, but for one `shown` before it could go; any other shows like one, with the line the Agent
	 * answers it with, where it does.
	 */
	async #run(
		localId: string,
		text: string,
		command: TypedCommand,
		shown: boolean,
	): Promise<LiveSendResult> {
		const place = inTurn(this.#activity) ? 'item' : 'turn';
		const sent = this.#show(localId, text, place, command, shown);
		const going: SentCommand = { at: Date.now(), opened: () => this.#remove(sent) };
		this.#pages.commandSent(going);
		const typed = await this.#type(sent, {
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
		shown = false,
	): Outgoing {
		const sent = this.#follows(localId, text, place, Date.now(), command);
		if (shown) sent.shows = true;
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

	/** Has `text` stand among what was sent, to show with what else changes. */
	#follows(
		localId: string,
		text: string,
		place: Place,
		sentAt: number | null,
		command: TypedCommand | null = null,
	): Outgoing {
		let kind: OutgoingKind = 'message';
		if (command !== null) kind = 'command';
		else if (this.#commands && shellCommandIn(text) !== null) kind = 'shell';
		const sent: Outgoing = {
			after: this.#recordedCount,
			anchor: null,
			answer: null,
			byWords: false,
			deliveredAt: null,
			failure: null,
			key: wordsOf(kind, text),
			kind,
			localId,
			place,
			queue: null,
			recorded: false,
			run: null,
			sending: true,
			sentAt,
			shows: command === null || command.arguments !== null,
			text,
			typing: false,
			worked: false,
		};
		this.#messages = [...this.#messages, sent];
		return sent;
	}

	/** Whether the Agent starts on `sent` soon, which it does once it works or recorded it. */
	#startsOn(sent: Outgoing): Promise<boolean> {
		return this.#starts.until(() => sent.recorded || busy(this.#activity), START_MS);
	}

	#delivered(sent: Outgoing): void {
		sent.deliveredAt = Date.now();
		if (sent.place !== 'item' || sent.kind === 'command') sent.sending = false;
		// A copy the record showed before the Agent's screen did, which no text matched, is this one's.
		const copy = this.#unmatched.find(
			({ count, message }) => count > sent.after && mayRead(message, sent.key),
		);
		const recorded = sent.recorded || sent.answer !== null || sent.kind === 'shell';
		if (copy !== undefined && !recorded && sent.failure === null && sent.queue !== 'waits') {
			this.#unmatched = this.#unmatched.filter((unmatched) => unmatched !== copy);
			this.#record(sent, copy.message.id);
		}
		this.#changed();
		this.#schedule();
	}

	/** The turn that `messages` started, more than one out of the queue, is over and stands where it is. */
	#fail(messages: readonly Outgoing[], failure: Failure): void {
		if (messages.length === 0) return;
		for (const sent of messages) {
			sent.failure = failure;
			sent.deliveredAt ??= failure.at;
			sent.place = 'turn';
			sent.sending = false;
			sent.worked = true;
		}
		this.#anchorAnswers();
		this.#changed();
		this.#schedule();
	}

	/**
	 * The Agent begins on a turn: that of the message sent last, where it took that only now and the
	 * error its screen named meanwhile was that of the turn before.
	 */
	#goOn(): void {
		const failure = this.#messages.at(-1)?.failure ?? null;
		if (failure === null || failure.sure || Date.now() - failure.at >= START_MS) return;
		for (const sent of this.#messages) {
			if (sent.failure !== failure) continue;
			sent.anchor = null;
			sent.failure = null;
		}
	}

	/**
	 * The messages among `earlier`, sent before it, that the record's `message` is the copy of. The next
	 * one the record has is that of the first that the Agent took, though it may read otherwise. But a
	 * message that failed, or that went on unseen here, may never get there, so of such a one only its
	 * words tell the copy, however late that comes.
	 */
	#copiedBy(message: ConversationUserMessage, earlier: readonly Outgoing[]): readonly Outgoing[] {
		const { text } = message;
		const sent = earlier.filter(({ answer, kind }) => answer === null && kind !== 'shell');
		const open = sent.filter(({ failure }) => failure === null);
		const failed = sent.filter(({ failure }) => failure !== null);
		const key = withoutSpace(textAtHand(text));
		// The person may have typed the command for Plan mode, which the record's copy leaves out.
		const kept = withoutSpace(keptWords(message));
		const whole = text.kind === 'inline';
		const same = [...open, ...failed].find(({ key: words }) =>
			whole ? words === key || words === kept : words.startsWith(key) || words.startsWith(kept),
		);
		if (same !== undefined) return [same];
		if (whole) {
			const joined = joinedInto(
				key,
				open.filter(({ place, queue }) => place !== 'turn' || queue !== null),
			);
			if (joined.length > 0) return joined;
			// Those that failed as one, which the Agent joined.
			for (const failure of new Set(failed.map((one) => one.failure))) {
				const as = failed.filter((one) => one.failure === failure);
				if (as.map(({ key: words }) => words).join('') === key) return as;
			}
		}
		return open
			.filter((one) => !one.byWords && one.deliveredAt !== null && one.queue !== 'waits')
			.filter(({ key: words }) => mayRead(message, words))
			.slice(0, 1);
	}

	/**
	 * Takes out those of `sent`, which went before the conversation opened, that the record has a copy of
	 * after its message `since`. Of a long one only the end may be read so far, all of which came after
	 * where `since` is not in it; its start is looked through once that is read too.
	 */
	#leaveCopied(sent: readonly Outgoing[], since: string | null): void {
		const conversation = this.#conversation;
		const after = since === null ? null : userMessagesAfter(conversation, since);
		const unread = after === null && conversation.truncatedStart;
		const all = since === null || unread ? userMessagesAfter(conversation, null) : after;
		this.#leaveRecorded(sent, all ?? []);
		if (!unread) return;
		const left = sent.filter(({ recorded }) => !recorded);
		this.#early = new Map([...this.#early, ...left.map((one) => [one, since] as const)]);
	}

	/** Looks for copies of what went early in the record's start, now read, up to its message `known`. */
	#leaveEarly(known: string | null): void {
		const early = [...this.#early.keys()].filter((sent) => this.#messages.includes(sent));
		const [since = null] = this.#early.values();
		this.#early = new Map();
		const after = userMessagesAfter(this.#conversation, since) ?? [];
		const end = after.findIndex(({ id }) => id === known);
		this.#leaveRecorded(early, end === -1 ? after : after.slice(0, end));
	}

	/** Takes out those of `sent` that the record's `messages` are copies of, each of one or of a queue. */
	#leaveRecorded(sent: readonly Outgoing[], messages: readonly ConversationUserMessage[]): void {
		for (const message of messages) {
			const left = sent.filter(({ recorded }) => !recorded);
			for (const one of this.#copiedBy(message, left)) this.#record(one, message.id);
		}
	}

	/** Takes `sent` as copied by the record's message `copy`. */
	#record(sent: Outgoing, copy: string): void {
		sent.recorded = true;
		this.#messages = this.#messages.filter((one) => one !== sent);
		// The record may have it before the Agent's screen is read without it.
		if (sent.queue === 'waits') this.#queue = rowsWithout(this.#queue, [sent]);
		// What waited for a command starts a turn once that ended.
		const starts = sent.place === 'turn' || this.#activity === 'awaiting-command';
		if (starts && !sent.worked && !inTurn(this.#activity)) this.#startedBy = copy;
		this.#starts.look();
	}

	/**
	 * Has each command that was answered or ran, and each message that failed, stand after what the
	 * record holds now, once no message sent before it is still on its way there.
	 */
	#anchorAnswers(): void {
		const last = this.#conversation.entries.at(-1);
		for (const sent of this.#messages) {
			if (sent.answer === null && sent.failure === null && sent.run === null) {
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
	#dropsAt(sent: Outgoing): number | null {
		const { answer, deliveredAt, failure, place, run } = sent;
		// What waits leaves the queue for a moment while one of its messages is dealt with.
		if (deliveredAt === null || this.#reworking !== null || this.#early.has(sent)) return null;
		if (answer !== null || failure !== null || run !== null) return null;
		const left = leftAt(sent);
		if (left !== null && place !== 'turn') return left + UNRECORDED_MS;
		const since = this.#idleSince;
		return since === null ? null : Math.max(since, left ?? deliveredAt) + UNRECORDED_MS;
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

	/**
	 * The Agent records every message, so one without a copy never got there: the person has it back. A
	 * command for their own shell that it took ran all the same, out of sight, and stays.
	 */
	#drop(): void {
		this.#sweep = null;
		const now = Date.now();
		const over = this.#messages.filter((sent) => (this.#dropsAt(sent) ?? Infinity) <= now);
		if (over.length > 0) {
			const lost = over.filter(({ kind }) => kind !== 'shell');
			for (const sent of over) {
				if (lost.includes(sent)) continue;
				sent.place = 'turn';
				sent.run = RAN_UNSEEN;
			}
			this.#messages = this.#messages.filter((sent) => !lost.includes(sent));
			this.#anchorAnswers();
			this.#changed();
			this.#handBackMessages(lost);
		}
		this.#schedule();
	}
}
