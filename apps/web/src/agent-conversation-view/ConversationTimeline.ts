import type {
	AgentConversation,
	ConversationActivity,
	ConversationEntry,
	ConversationSeparator,
	ConversationTurn,
} from '../agent-conversation-model';
import {
	type ConversationPlace,
	type ConversationRow,
	type DividerRow,
	itemLocation,
	measureKeyOf,
	turnRows,
} from '../agent-conversation-policy';
import type { ConversationDisclosure } from './ConversationDisclosure';
import { sameRow } from './sameRow';

/** What a conversation's rows are built from. */
export interface ConversationTimelineInput {
	readonly conversation: AgentConversation;
	/** What the Agent is doing in the turn under way; null for a record or where it says nothing. */
	readonly activity: ConversationActivity | null;
	/** How tall the part still being read before the entries is guessed to be; null for none. */
	readonly placeholderHeight: number | null;
	readonly showInternalSteps: boolean;
	/** Shows the thinking with words in each opened process. */
	readonly showThinking: boolean;
	/** The disclosure's count of changes, which tells when what is open has changed. */
	readonly changes: number;
}

/** What a turn's rows show besides the turn and what is open in it. */
interface TurnShape {
	readonly internal: boolean;
	readonly thinking: boolean;
	readonly workspace: string | null;
	/** In a subagent's conversation, whether the turn starts with its task, and whether it ends it. */
	readonly task: boolean;
	readonly handoff: boolean;
	/** What the Agent is doing, for the turn under way. */
	readonly activity: ConversationActivity | null;
	/** Whether the conversation ends with the error the turn ended on. */
	readonly lastError: boolean;
}

interface TurnRows extends TurnShape {
	readonly version: number;
	readonly rows: readonly ConversationRow[];
	/**
	 * Whether the rows hold a thinking switch, as a process open with thinking in it does: only such
	 * rows come out otherwise when thinking shows or hides.
	 */
	readonly switches: boolean;
}

/** What of a conversation shows while another reading of it is built. */
interface ShownConversation {
	readonly conversation: AgentConversation;
	readonly activity: ConversationActivity | null;
	readonly placeholderHeight: number | null;
}

/** The key of the row that stands for a conversation's start while it is still being read. */
const PLACEHOLDER_KEY = 'placeholder';
/** How long building rows holds up the page at a time, in milliseconds. */
const SLICE_MS = 8;
/** How long building in the background waits for the page to be idle, in milliseconds. */
const IDLE_WAIT_MS = 50;

const NO_PARTS: ReadonlySet<string> = new Set();
const NOT_AUTO_OPEN: readonly string[] = [];

/** The line a separator draws between turns. */
function separatorDivider(separator: ConversationSeparator): DividerRow['divider'] {
	switch (separator.separator) {
		case 'compaction':
			return { kind: 'compaction', summary: separator.compaction?.summary ?? null };
		case 'rewind':
			return { kind: 'rewind', turns: separator.turns.length };
		case 'settings':
			return { changes: separator.settings, kind: 'settings' };
	}
}

function dayOf(time: number): string {
	const date = new Date(time);
	return `${String(date.getFullYear())}-${String(date.getMonth())}-${String(date.getDate())}`;
}

/** Runs `work` once the page is idle, or soon where it cannot tell; returns what cancels it. */
function whenIdle(work: () => void): () => void {
	if (typeof requestIdleCallback === 'function') {
		const handle = requestIdleCallback(work, { timeout: IDLE_WAIT_MS });
		return () => cancelIdleCallback(handle);
	}
	const handle = setTimeout(work, 0);
	return () => clearTimeout(handle);
}

/** In a subagent's conversation, its first and last turns: its task, and what it sent back. */
function subagentEnds(conversation: AgentConversation): {
	readonly first: ConversationTurn | null;
	readonly last: ConversationTurn | null;
} {
	if (conversation.parent === null) return { first: null, last: null };
	let first: ConversationTurn | null = null;
	let last: ConversationTurn | null = null;
	for (const entry of conversation.entries) {
		if (entry.kind !== 'turn') continue;
		first ??= entry;
		last = entry;
	}
	return { first, last };
}

/** The last of the conversation's entries, but for the lines that only say a setting changed. */
function lastEntry({ entries }: AgentConversation): ConversationEntry | null {
	for (let index = entries.length - 1; index >= 0; index -= 1) {
		const entry = entries[index];
		if (entry === undefined) continue;
		if (entry.kind !== 'separator' || entry.separator !== 'settings') return entry;
	}
	return null;
}

function turnShape(
	input: Pick<
		ConversationTimelineInput,
		'activity' | 'conversation' | 'showInternalSteps' | 'showThinking'
	>,
	ends: ReturnType<typeof subagentEnds>,
	turn: ConversationTurn,
): TurnShape {
	return {
		activity: turn.ending === null ? input.activity : null,
		handoff: turn === ends.last,
		internal: input.showInternalSteps,
		lastError:
			turn.ending !== null &&
			turn.items.at(-1)?.kind === 'error' &&
			turn === lastEntry(input.conversation),
		task: turn === ends.first,
		thinking: input.showThinking,
		workspace: input.conversation.workspace,
	};
}

function sameInput(one: ConversationTimelineInput, other: ConversationTimelineInput): boolean {
	return (
		one.conversation === other.conversation &&
		one.activity === other.activity &&
		one.placeholderHeight === other.placeholderHeight &&
		one.showInternalSteps === other.showInternalSteps &&
		one.showThinking === other.showThinking &&
		one.changes === other.changes
	);
}

/**
 * All the rows of one conversation, in order: each turn's rows as the display policy builds them,
 * the date where a turn starts on another day than the turn before, and the lines where the
 * conversation was compacted or rewound.
 *
 * A turn's rows are built once and kept until the turn or what is open in it changes, so opening one
 * process builds only what changed, and showing the thinking builds only the turns open where they
 * thought. Another reading of the conversation, as when the rest of the
 * record is read, is built a slice at a time while the page is idle, and the reading that shows
 * stays, with what opens and folds in it, until all its rows are built.
 *
 * Views take the rows from `rows`, the same array until what they describe changes, and take them
 * again when `subscribe` tells them a reading built in the background is ready.
 */
export class ConversationTimeline {
	readonly #disclosure: ConversationDisclosure;
	readonly #turns = new WeakMap<ConversationTurn, TurnRows>();
	/**
	 * The rows last built for the turn under way, by key: a row that comes out the same as before
	 * keeps its object, so that only what changed draws again as the turn goes on.
	 */
	#live: { readonly id: string; readonly rows: ReadonlyMap<string, ConversationRow> } | null = null;
	readonly #separators = new WeakMap<
		ConversationSeparator,
		{ readonly version: number; readonly row: ConversationRow }
	>();
	/** The date lines, by the turn they come before, kept so that the rows before a change stay the same. */
	readonly #dates = new Map<string, ConversationRow>();
	#placeholder: ConversationRow | null = null;
	readonly #listeners = new Set<() => void>();
	#last: {
		readonly input: ConversationTimelineInput;
		readonly rows: readonly ConversationRow[];
	} | null = null;
	/** The reading whose rows show. */
	#shown: ShownConversation | null = null;
	/** The reading being built, and the entry its building has reached. */
	#pending: ConversationTimelineInput | null = null;
	#next = 0;
	#cancelSlice: (() => void) | null = null;

	constructor(disclosure: ConversationDisclosure) {
		this.#disclosure = disclosure;
	}

	/** Follows when a reading built in the background shows, until the returned function is called. */
	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		if (this.#pending !== null) this.#continue();
		return () => {
			this.#listeners.delete(listener);
			// No view is left to show what would be built.
			if (this.#listeners.size === 0) this.#pause();
		};
	};

	/** The rows, the same array while the input stays the same. */
	rows(input: ConversationTimelineInput): readonly ConversationRow[] {
		const last = this.#last;
		if (last !== null && sameInput(last.input, input)) return last.rows;
		const shown = this.#shown;
		let rows: ConversationRow[];
		if (
			shown === null ||
			shown.conversation === input.conversation ||
			this.#buildTurns(input, SLICE_MS)
		) {
			this.#pause();
			this.#pending = null;
			this.#shown = {
				activity: input.activity,
				conversation: input.conversation,
				placeholderHeight: input.placeholderHeight,
			};
			rows = this.#build(input);
		} else {
			this.#continue();
			rows = this.#build({
				...input,
				activity: shown.activity,
				conversation: shown.conversation,
				placeholderHeight: shown.placeholderHeight,
			});
		}
		this.#last = { input, rows };
		return rows;
	}

	/**
	 * Where an item of the conversation shows once what holds it is open; null where no row shows it,
	 * as an item of a turn that was rewound past.
	 */
	placeOfItem(
		input: Pick<ConversationTimelineInput, 'activity' | 'conversation' | 'showInternalSteps'>,
		itemId: string,
		offset: number | null = null,
	): ConversationPlace | null {
		const ends = subagentEnds(input.conversation);
		for (const entry of input.conversation.entries) {
			if (
				entry.kind !== 'turn' ||
				(entry.prompt?.id !== itemId && !entry.items.some((item) => item.id === itemId))
			) {
				continue;
			}
			const shape = turnShape({ ...input, showThinking: true }, ends, entry);
			return itemLocation(
				{
					activity: shape.activity,
					handoff: shape.handoff,
					showInternalSteps: shape.internal,
					task: shape.task,
					turn: entry,
					workspace: shape.workspace,
				},
				itemId,
				offset,
			);
		}
		return null;
	}

	/**
	 * Builds the rows of the turns of `input` not built yet, for `budget` milliseconds once one is
	 * built; answers whether all of them are.
	 */
	#buildTurns(input: ConversationTimelineInput, budget: number): boolean {
		const pending = this.#pending;
		if (
			pending === null ||
			pending.conversation !== input.conversation ||
			pending.showInternalSteps !== input.showInternalSteps ||
			pending.showThinking !== input.showThinking
		) {
			this.#next = 0;
		}
		this.#pending = input;
		const end = performance.now() + budget;
		const { entries } = input.conversation;
		const ends = subagentEnds(input.conversation);
		let built = false;
		for (; this.#next < entries.length; this.#next += 1) {
			const entry = entries[this.#next];
			if (entry === undefined || entry.kind === 'separator') continue;
			const shape = turnShape(input, ends, entry);
			if (this.#kept(entry, shape) !== null) continue;
			if (built && performance.now() >= end) return false;
			this.#turnRows(entry, shape);
			built = true;
		}
		return true;
	}

	/** Builds the next slice of the reading being built once the page is idle. */
	#continue(): void {
		if (this.#cancelSlice !== null) return;
		this.#cancelSlice = whenIdle(() => {
			this.#cancelSlice = null;
			const pending = this.#pending;
			if (pending === null) return;
			if (!this.#buildTurns(pending, SLICE_MS)) {
				this.#continue();
				return;
			}
			// All its rows are built: the next rows views take show it.
			this.#last = null;
			for (const listener of this.#listeners) listener();
		});
	}

	#pause(): void {
		this.#cancelSlice?.();
		this.#cancelSlice = null;
	}

	#build(input: ConversationTimelineInput): ConversationRow[] {
		const { conversation, placeholderHeight } = input;
		const ends = subagentEnds(conversation);
		const rows: ConversationRow[] = [];
		if (placeholderHeight !== null) rows.push(this.#placeholderRow(placeholderHeight));
		let day: string | null = null;
		for (const entry of conversation.entries) {
			if (entry.kind === 'separator') {
				rows.push(this.#separatorRow(entry));
				continue;
			}
			// The first turn's day goes unsaid here: its messages' times carry it.
			if (entry.startedAt !== null) {
				const entryDay = dayOf(entry.startedAt);
				if (day !== null && entryDay !== day) rows.push(this.#dateRow(entry.id, entry.startedAt));
				day = entryDay;
			}
			for (const row of this.#turnRows(entry, turnShape(input, ends, entry))) rows.push(row);
		}
		return rows;
	}

	#placeholderRow(height: number): ConversationRow {
		const kept = this.#placeholder;
		if (kept?.kind === 'placeholder' && kept.height === height) return kept;
		const row: ConversationRow = {
			autoOpen: NOT_AUTO_OPEN,
			depth: 0,
			fold: null,
			height,
			key: PLACEHOLDER_KEY,
			kind: 'placeholder',
			measureKey: `${PLACEHOLDER_KEY}|${String(height)}`,
			open: false,
			parts: NO_PARTS,
			turn: null,
		};
		this.#placeholder = row;
		return row;
	}

	#dateRow(turnId: string, time: number): ConversationRow {
		const key = `d:${turnId}`;
		const kept = this.#dates.get(key);
		if (kept?.kind === 'divider' && kept.divider.kind === 'date' && kept.divider.time === time) {
			return kept;
		}
		const row: ConversationRow = {
			autoOpen: NOT_AUTO_OPEN,
			depth: 0,
			divider: { kind: 'date', time },
			fold: null,
			key,
			kind: 'divider',
			measureKey: key,
			open: false,
			parts: NO_PARTS,
			turn: null,
		};
		this.#dates.set(key, row);
		return row;
	}

	#turnRows(turn: ConversationTurn, shape: TurnShape): readonly ConversationRow[] {
		const kept = this.#kept(turn, shape);
		if (kept !== null) return kept;
		const version = this.#disclosure.version(turn.id);
		const built = turnRows({
			activity: shape.activity,
			disclosure: this.#disclosure,
			handoff: shape.handoff,
			lastError: shape.lastError,
			showInternalSteps: shape.internal,
			showThinking: shape.thinking,
			task: shape.task,
			turn,
			workspace: shape.workspace,
		});
		const live = this.#live;
		const rows =
			live?.id === turn.id
				? built.map((row) => {
						const before = live.rows.get(row.key);
						return before !== undefined && sameRow(before, row) ? before : row;
					})
				: built;
		if (turn.ending === null) {
			this.#live = { id: turn.id, rows: new Map(rows.map((row) => [row.key, row])) };
		} else if (live?.id === turn.id) {
			this.#live = null;
		}
		const switches = rows.some((row) => row.kind === 'thinking-switch');
		this.#turns.set(turn, { ...shape, rows, switches, version });
		return rows;
	}

	/** A turn's rows as built before, while nothing they show has changed since. */
	#kept(turn: ConversationTurn, shape: TurnShape): readonly ConversationRow[] | null {
		const kept = this.#turns.get(turn);
		return kept !== undefined &&
			kept.version === this.#disclosure.version(turn.id) &&
			kept.internal === shape.internal &&
			(kept.thinking === shape.thinking || !kept.switches) &&
			kept.workspace === shape.workspace &&
			kept.task === shape.task &&
			kept.handoff === shape.handoff &&
			kept.lastError === shape.lastError &&
			kept.activity === shape.activity
			? kept.rows
			: null;
	}

	#separatorRow(separator: ConversationSeparator): ConversationRow {
		const key = `sep:${separator.id}`;
		const version = this.#disclosure.version(key);
		const kept = this.#separators.get(separator);
		if (kept?.version === version) return kept.row;
		const open = this.#disclosure.isOpen(key, false);
		const parts = this.#disclosure.parts(key);
		const row: ConversationRow = {
			autoOpen: NOT_AUTO_OPEN,
			depth: 0,
			divider: separatorDivider(separator),
			fold: null,
			key,
			kind: 'divider',
			measureKey: measureKeyOf(key, open, parts),
			open,
			parts,
			turn: key,
		};
		this.#separators.set(separator, { row, version });
		return row;
	}
}
