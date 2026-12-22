import type {
	AgentConversation,
	AgentPage,
	AgentPageChoice,
	AgentPageRow,
	ConversationEntry,
	ConversationItem,
	ConversationSeparator,
	ConversationTurn,
	ConversationUserMessage,
} from '../agent-conversation-model';
import { changedFiles, keptWords, stepKind, stepOutcome } from './conversation-display-policy';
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

/** What the person decided about a file the Agent wrote for them. */
export interface FileDecision {
	readonly approved: boolean;
	/** What the Agent calls the file. */
	readonly name: string;
}

/**
 * Something Antigravity CLI keeps as a message of the person's, before which the conversation can go
 * back: one they sent, a command among them, or what they decided about files it wrote, which goes to
 * it as a message too.
 */
export interface RewindPoint {
	readonly id: string;
	/** What the Agent keeps of it, or where not `whole` the beginning of that. */
	readonly kept: string;
	readonly whole: boolean;
	/** The message the person sent; null for what they decided about files. */
	readonly message: ConversationUserMessage | null;
	/** What they decided about files; empty for a message they sent. */
	readonly decisions: readonly FileDecision[];
}

/** Where the person went back to in a conversation. */
export interface ConversationRewind {
	/** The point's id, which went with all that came after it. */
	readonly to: string;
	/** The last such point the conversation held then. */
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

/** Shared, so that a page that lists no messages changes nothing as the conversation goes on. */
const NO_POINTS: readonly (RewindPoint | null)[] = [];

/** Whether a page lists the person's messages, each of which the conversation can go back to. */
export function listsMessages({ title }: AgentPage): boolean {
	return MESSAGE_LIST.test(title);
}

function sentPoint(message: ConversationUserMessage): RewindPoint {
	return {
		decisions: [],
		id: message.id,
		kept: keptWords(message),
		message,
		whole: message.text.kind === 'inline',
	};
}

/** What the person decided about a file the Agent wrote; null for any other item. */
function decisionIn(item: ConversationItem): FileDecision | null {
	if (item.kind !== 'request' || item.request.kind !== 'plan-review') return null;
	const { name, option } = item.request;
	return name === null ? null : { approved: option?.kind === 'allow-once', name };
}

/** The decisions a turn starts with, which went together; null for a turn that starts otherwise. */
function decidedPoint({ items, prompt }: ConversationTurn): RewindPoint | null {
	const [first] = items;
	if (prompt !== null || first === undefined) return null;
	const decisions: FileDecision[] = [];
	for (const item of items) {
		const decision = decisionIn(item);
		if (decision === null) break;
		decisions.push(decision);
	}
	if (decisions.length === 0) return null;
	const kept = decisions
		.map(({ approved, name }) => `[${approved ? 'Approved' : 'Rejected'}] ${name}`)
		.join('\n');
	return { decisions, id: first.id, kept, message: null, whole: true };
}

function pointsIn(turn: ConversationTurn): RewindPoint[] {
	const sent = turn.items.flatMap((item) =>
		item.kind === 'user-message' ? [sentPoint(item)] : [],
	);
	const start = turn.prompt === null ? decidedPoint(turn) : sentPoint(turn.prompt);
	return start === null ? sent : [start, ...sent];
}

/** The points the conversation goes on from, the oldest first. */
function pointsOf({ entries }: AgentConversation): RewindPoint[] {
	return entries.flatMap((entry) => (entry.kind === 'turn' ? pointsIn(entry) : []));
}

/** The point before the person's message with this id; null where the conversation holds none. */
export function pointAt(conversation: AgentConversation, messageId: string): RewindPoint | null {
	return pointsOf(conversation).find(({ id }) => id === messageId) ?? null;
}

/**
 * How many of the messages Antigravity CLI keeps as the person's come after the one at a point, and
 * how many of those have the same text, whatever its spaces and line breaks.
 */
export function keptAfter(
	conversation: AgentConversation,
	{ id, kept }: RewindPoint,
): { readonly later: number; readonly same: number } {
	const points = pointsOf(conversation);
	const after = points.slice(points.findIndex((point) => point.id === id) + 1);
	const words = withoutSpace(kept);
	return {
		later: after.length,
		same: after.filter((point) => withoutSpace(point.kept) === words).length,
	};
}

function withoutSpace(text: string): string {
	return text.replace(/\s+/gu, '');
}

/** Whether a row of the list, which shows a message on one line and cuts it short, shows this one. */
function shows(row: string, { kept }: RewindPoint): boolean {
	const whole = withoutSpace(kept);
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
 * The point that a choice of the page that lists the messages stands for; null where the conversation
 * does not tell. The page ends with where the conversation is now, and may show only a part of its
 * rows.
 */
export function listedPoint(
	conversation: AgentConversation,
	page: AgentPage,
	at: AgentPageChoice,
): RewindPoint | null {
	const [chosen, ...further] = rowsFrom(page, at).filter(({ kind }) => kind === 'choice');
	if (chosen === undefined) return null;
	const points = pointsOf(conversation);
	const same = points.filter((point) => shows(at.text, point));
	const { window } = page;
	if (window === null || !goesOn(page)) {
		return same.at(-1 - further.filter(({ text }) => text === at.text).length) ?? null;
	}
	// What stands further down may say the same, so it counts from the end.
	const counted = points.at(window.last - further.length - window.total);
	if (counted !== undefined && same.includes(counted)) return counted;
	return same.length === 1 ? (same[0] ?? null) : null;
}

/** The choices of a page in their order, each as a step names it. */
function choicesOf({ rows }: AgentPage): AgentPageChoice[] {
	const above = new Map<string, number>();
	return rows.flatMap(({ kind, text }) => {
		if (kind !== 'choice') return [];
		const choice = { above: above.get(text) ?? 0, text };
		above.set(text, choice.above + 1);
		return [choice];
	});
}

/**
 * The points that the choices of the page that lists the messages stand for, in their order, each
 * null where the conversation does not tell; empty for any other page.
 */
export function listedPoints(
	conversation: AgentConversation,
	page: AgentPage | null,
): readonly (RewindPoint | null)[] {
	if (page === null || !listsMessages(page)) return NO_POINTS;
	return choicesOf(page).map((choice) => listedPoint(conversation, page, choice));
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
	for (const row of choicesOf(page)) {
		if (listedPoint(conversation, page, row)?.id !== messageId) continue;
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

/** A conversation in two at a point: what comes before it, and its turns from there on. */
function partedAt({ entries }: AgentConversation, messageId: string): PartedConversation | null {
	const at = entries.findIndex(
		(entry) => entry.kind === 'turn' && pointsIn(entry).some(({ id }) => id === messageId),
	);
	const turn = entries[at];
	if (turn?.kind !== 'turn') return null;
	const before = entries.slice(0, at);
	const after: ConversationTurn[] = [];
	const item = turn.items.findIndex(({ id }) => id === messageId);
	if (item === -1 || (item === 0 && turn.prompt === null)) after.push(turn);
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

/**
 * What is left of a conversation the person went back in, with its plans as the Agent has them again:
 * one waits for the person where what answered it or passed over it went, and none has a newer one
 * that went.
 */
function waitingAgain(before: readonly ConversationEntry[]): ConversationEntry[] {
	const newer = new Set<string>();
	/** Whether nothing the person said comes after the place the way back from the end is at. */
	let unanswered = true;
	const again = (item: ConversationItem): ConversationItem => {
		if (item.kind === 'user-message' || decisionIn(item) !== null) unanswered = false;
		if (item.kind !== 'plan' || item.path === null || newer.has(item.path)) return item;
		newer.add(item.path);
		if (unanswered && item.asked) return { ...item, review: 'awaiting' };
		return item.review === 'superseded' ? { ...item, review: null } : item;
	};
	const entries = [...before].reverse().map((entry) => {
		if (entry.kind !== 'turn') return entry;
		const items = [...entry.items].reverse().map(again).reverse();
		if (entry.prompt !== null) unanswered = false;
		return items.every((item, index) => item === entry.items[index]) ? entry : { ...entry, items };
	});
	return entries.reverse();
}

function separatorId({ to }: ConversationRewind): string {
	return `rewound-${to}`;
}

/** Whether a rewind of the record's own took back the message `to`. */
function tookBack(entry: ConversationEntry, to: string): entry is ConversationSeparator {
	return (
		entry.kind === 'separator' &&
		entry.turns.some((turn) => pointsIn(turn).some(({ id }) => id === to))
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
	const last = pointsOf(recorded).at(-1)?.id;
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
		conversation = { ...conversation, entries: [...waitingAgain(parted.before), separator] };
	}
	return conversation;
}

/** The person going back to a point now; null where the conversation holds none. */
export function rewindTo(
	recorded: AgentConversation,
	point: RewindPoint,
	time: number,
): ConversationRewind | null {
	const last = pointsOf(recorded).at(-1);
	return last === undefined ? null : { last: last.id, time, to: point.id };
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
	const point = listedPoint(conversation, page, at);
	const since = point === null ? null : changedSince(conversation, point.id);
	const listed = rowsFrom(page, at).some(
		({ kind, text }) => kind === 'detail' && CHANGED.test(text),
	);
	// Of the messages further down than the page shows only the conversation tells.
	if (!listed && !(goesOn(page) && (since === null || since.files.length > 0))) return null;
	return since ?? { files: [], pastFork: false, ranCommands: false };
}
