import type {
	AgentConversation,
	AgentPage,
	AgentPageChoice,
	AgentPageRow,
	ConversationEntry,
	ConversationSeparator,
	ConversationTurn,
	ConversationUserMessage,
} from '../agent-conversation-model';
import { changedFiles, stepKind, stepOutcome, textAtHand } from './conversation-display-policy';
import type { ChangedFile } from './conversation-rows';

/** How Antigravity CLI titles its list of the person's messages that the conversation can go back to. */
const MESSAGE_LIST = /^Rewind Conversation\b/u;
/** The same where going back leaves the files as they are. */
const FILES_STAY = /\(chat only\)$/u;
/** What a row of that list ends in where the message goes on. */
const GOES_ON = '...';
/** What the list says under a message the Agent changed files after. */
const CHANGED = /\bfiles? changed\b/u;
/** What it says under a message whose steps it no longer keeps. */
const CLEARED = /\bcan't rewind here\b/u;

/** Where the person went back to in a conversation. */
export interface ConversationRewind {
	/** The message, which went with all that came after it. */
	readonly to: string;
	/** The last of their messages the conversation held then. */
	readonly last: string;
	readonly time: number;
}

/** What goes with the conversation where the person goes back to one of their messages. */
export interface RewindLoss {
	/**
	 * The files that change back to what they were, as far as the conversation tells; none where only
	 * the Agent's list says that there are some, or may be.
	 */
	readonly files: readonly ChangedFile[];
	/**
	 * Whether the message is from before the conversation was copied from another one. Antigravity CLI
	 * goes back to it only with every file left as it is.
	 */
	readonly pastFork: boolean;
	/** Whether the Agent ran commands since, whose changes to files stay. */
	readonly ranCommands: boolean;
}

/** Whether the files go back to what they were with the conversation, or stay as they are. */
export type RewoundFiles = 'change' | 'stay';

/** Whether a page lists the person's messages, each of which the conversation can go back to. */
export function listsMessages({ title }: AgentPage): boolean {
	return MESSAGE_LIST.test(title);
}

function messagesIn(turn: ConversationTurn): ConversationUserMessage[] {
	const sent = turn.items.filter((item) => item.kind === 'user-message');
	return turn.prompt === null ? sent : [turn.prompt, ...sent];
}

/** The person's messages that the conversation goes on from, the oldest first. */
function messagesOf({ entries }: AgentConversation): ConversationUserMessage[] {
	return entries.flatMap((entry) => (entry.kind === 'turn' ? messagesIn(entry) : []));
}

/** The person's message with this id that the conversation goes on from; null where it holds none. */
export function messageIn(
	conversation: AgentConversation,
	messageId: string,
): ConversationUserMessage | null {
	return messagesOf(conversation).find(({ id }) => id === messageId) ?? null;
}

/**
 * How many of the person's messages come after one that the conversation goes on from, and how many of
 * those have the same text, whatever its spaces and line breaks.
 */
export function messagesAfter(
	conversation: AgentConversation,
	{ id, text }: ConversationUserMessage,
): { readonly later: number; readonly same: number } {
	const messages = messagesOf(conversation);
	const after = messages.slice(messages.findIndex((message) => message.id === id) + 1);
	const words = withoutSpace(textAtHand(text));
	return {
		later: after.length,
		same: after.filter((message) => withoutSpace(textAtHand(message.text)) === words).length,
	};
}

function withoutSpace(text: string): string {
	return text.replace(/\s+/gu, '');
}

/** Whether a row of the list, which shows a message on one line and cuts it short, shows this one. */
function shows(row: string, { text }: ConversationUserMessage): boolean {
	const whole = withoutSpace(textAtHand(text));
	const shown = withoutSpace(row);
	return (
		whole === shown ||
		(shown.endsWith(GOES_ON) && whole.startsWith(shown.slice(0, -GOES_ON.length)))
	);
}

/** The rows of a page from one of its choices on; none where that is gone. */
function rowsFrom({ rows }: AgentPage, at: AgentPageChoice): readonly AgentPageRow[] {
	const same = rows.flatMap(({ kind, text }, index) =>
		kind === 'choice' && text === at.text ? [index] : [],
	);
	const place = same[at.above];
	return place === undefined ? [] : rows.slice(place);
}

/** Whether a page has more rows further down than those that show. */
function goesOn({ window }: AgentPage): boolean {
	return window !== null && window.last < window.total;
}

/**
 * The message that a choice of the page that lists them stands for; null where the conversation does
 * not tell. The page ends with where the conversation is now, and may show only a part of its rows.
 */
export function listedMessage(
	conversation: AgentConversation,
	page: AgentPage,
	at: AgentPageChoice,
): ConversationUserMessage | null {
	const [chosen, ...further] = rowsFrom(page, at).filter(({ kind }) => kind === 'choice');
	if (chosen === undefined) return null;
	const messages = messagesOf(conversation);
	const same = messages.filter((message) => shows(at.text, message));
	const { window } = page;
	if (window === null || !goesOn(page)) {
		return same.at(-1 - further.filter(({ text }) => text === at.text).length) ?? null;
	}
	// What stands further down may say the same, so it counts from the end.
	const counted = messages.at(window.last - further.length - window.total);
	if (counted !== undefined && same.includes(counted)) return counted;
	return same.length === 1 ? (same[0] ?? null) : null;
}

/** Whether the conversation can go back to a message, by what the list says under it. */
export function keepsMessage(said: string): boolean {
	return !CLEARED.test(said);
}

/**
 * The choice of the page that lists them which stands for the message with this id, and which the
 * conversation can go back to; null where none of those that show does.
 */
export function messageRow(
	conversation: AgentConversation,
	page: AgentPage,
	messageId: string,
): AgentPageChoice | null {
	const above = new Map<string, number>();
	for (const { kind, text } of page.rows) {
		if (kind !== 'choice') continue;
		const row = { above: above.get(text) ?? 0, text };
		above.set(text, row.above + 1);
		if (listedMessage(conversation, page, row)?.id !== messageId) continue;
		const said = rowsFrom(page, row)[1];
		return said?.kind === 'detail' && !keepsMessage(said.text) ? null : row;
	}
	return null;
}

interface PartedConversation {
	readonly before: readonly ConversationEntry[];
	readonly after: readonly ConversationTurn[];
	/** Whether the conversation was copied from another one after the message. */
	readonly pastFork: boolean;
}

/** A conversation in two where a message starts: what comes before it, and its turns from there on. */
function partedAt({ entries }: AgentConversation, messageId: string): PartedConversation | null {
	const at = entries.findIndex(
		(entry) => entry.kind === 'turn' && messagesIn(entry).some(({ id }) => id === messageId),
	);
	const turn = entries[at];
	if (turn?.kind !== 'turn') return null;
	const before = entries.slice(0, at);
	const after: ConversationTurn[] = [];
	const item = turn.items.findIndex(({ id }) => id === messageId);
	if (item === -1) after.push(turn);
	else {
		// It went into a turn under way, which keeps what came before it.
		before.push({
			...turn,
			durationMs: null,
			ending: 'completed',
			items: turn.items.slice(0, item),
		});
		after.push({
			...turn,
			continued: true,
			id: `${turn.id}-${messageId}`,
			items: turn.items.slice(item),
			prompt: null,
			unrecognized: [],
		});
	}
	let pastFork = false;
	for (const entry of entries.slice(at + 1)) {
		if (entry.kind === 'turn') after.push(entry);
		else if (entry.separator === 'fork') {
			// What is left still came from the conversation the fork left.
			before.push(entry);
			pastFork = true;
		} else after.push(...entry.turns);
	}
	return { after, before, pastFork };
}

function separatorId({ to }: ConversationRewind): string {
	return `rewound-${to}`;
}

/** Whether a rewind of the record's own took back the message `to`. */
function tookBack(entry: ConversationEntry, to: string): entry is ConversationSeparator {
	return (
		entry.kind === 'separator' &&
		entry.turns.some((turn) => messagesIn(turn).some(({ id }) => id === to))
	);
}

/**
 * The conversation a record holds, without what the person went back past: Antigravity CLI goes on
 * from there at once, while its record says so only with what comes next. The line that stands for
 * what went is the same once the record has it. One that went on without going back, as where the
 * Agent ended before the next message, holds everything still.
 */
export function rewound(
	recorded: AgentConversation,
	rewinds: readonly ConversationRewind[],
): AgentConversation {
	const last = messagesOf(recorded).at(-1)?.id;
	let conversation = recorded;
	for (const rewind of rewinds) {
		const id = separatorId(rewind);
		const { entries } = conversation;
		if (entries.some((entry) => tookBack(entry, rewind.to))) {
			conversation = {
				...conversation,
				entries: entries.map((entry) => (tookBack(entry, rewind.to) ? { ...entry, id } : entry)),
			};
			continue;
		}
		const parted = last === rewind.last ? partedAt(conversation, rewind.to) : null;
		if (parted === null) continue;
		const separator: ConversationSeparator = {
			compaction: null,
			id,
			kind: 'separator',
			origin: null,
			separator: 'rewind',
			settings: [],
			time: rewind.time,
			turns: parted.after,
		};
		conversation = { ...conversation, entries: [...parted.before, separator] };
	}
	return conversation;
}

/** The person going back to a message now; null where the conversation holds none of theirs. */
export function rewindTo(
	recorded: AgentConversation,
	message: ConversationUserMessage,
	time: number,
): ConversationRewind | null {
	const last = messagesOf(recorded).at(-1);
	return last === undefined ? null : { last: last.id, time, to: message.id };
}

/**
 * What changed in a conversation from one of the person's messages on, by what it tells; null where
 * it does not hold the message.
 */
export function changedSince(
	conversation: AgentConversation,
	messageId: string,
): RewindLoss | null {
	const parted = partedAt(conversation, messageId);
	if (parted === null) return null;
	const steps = parted.after.flatMap(({ items }) => items.filter((item) => item.kind === 'tool'));
	return {
		files: changedFiles(steps, conversation.workspace).files,
		pastFork: parted.pastFork,
		ranCommands: steps.some((step) => {
			const kind = stepKind(step);
			const outcome = stepOutcome(step).kind;
			return (
				(kind === 'run' || kind === 'background') && outcome !== 'blocked' && outcome !== 'declined'
			);
		}),
	};
}

/**
 * What the person loses besides the conversation itself where they go back to the message a choice
 * of its page stands for; null for nothing. Antigravity CLI changes the files its tools for that
 * changed since then back at once, with what the person did to them after it, or, past a fork, leaves
 * them as no one would expect.
 */
export function rewindLoss(
	conversation: AgentConversation,
	page: AgentPage,
	at: AgentPageChoice,
): RewindLoss | null {
	if (!listsMessages(page) || FILES_STAY.test(page.title)) return null;
	const message = listedMessage(conversation, page, at);
	const since = message === null ? null : changedSince(conversation, message.id);
	const listed = rowsFrom(page, at).some(
		({ kind, text }) => kind === 'detail' && CHANGED.test(text),
	);
	// Of the messages further down than the page shows only the conversation tells.
	if (!listed && !(goesOn(page) && (since === null || since.files.length > 0))) return null;
	return since ?? { files: [], pastFork: false, ranCommands: false };
}
