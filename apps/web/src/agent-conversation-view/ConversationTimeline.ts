import type {
	AgentConversation,
	ConversationSeparator,
	ConversationTurn,
} from '../agent-conversation-model';
import { measureKeyOf, turnRows } from './conversation-display-policy';
import type { ConversationRow } from './conversation-rows';
import type { ConversationDisclosure } from './ConversationDisclosure';

/** What a conversation's rows are built from. */
export interface ConversationTimelineInput {
	readonly conversation: AgentConversation;
	/** How tall the part still being read before the entries is guessed to be; null for none. */
	readonly placeholderHeight: number | null;
	readonly showInternalSteps: boolean;
	/** The disclosure's count of changes, which tells when what is open has changed. */
	readonly changes: number;
}

interface TurnRows {
	readonly version: number;
	readonly internal: boolean;
	readonly workspace: string | null;
	readonly rows: readonly ConversationRow[];
}

/** What of a conversation shows while another reading of it is built. */
interface ShownConversation {
	readonly conversation: AgentConversation;
	readonly placeholderHeight: number | null;
}

/** The key of the row that stands for a conversation's start while it is still being read. */
const PLACEHOLDER_KEY = 'placeholder';
/** How long building rows holds up the page at a time, in milliseconds. */
const SLICE_MS = 8;
/** How long building in the background waits for the page to be idle, in milliseconds. */
const IDLE_WAIT_MS = 50;

const NO_PARTS: ReadonlySet<string> = new Set();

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

function sameInput(one: ConversationTimelineInput, other: ConversationTimelineInput): boolean {
	return (
		one.conversation === other.conversation &&
		one.placeholderHeight === other.placeholderHeight &&
		one.showInternalSteps === other.showInternalSteps &&
		one.changes === other.changes
	);
}

/**
 * All the rows of one conversation, in order: each turn's rows as the display policy builds them,
 * the date where a turn starts on another day than the one before, and the lines where the
 * conversation was compacted or rewound.
 *
 * A turn's rows are built once and kept until the turn or what is open in it changes, so opening one
 * process builds only what changed. Another reading of the conversation, as when the rest of the
 * record is read, is built a slice at a time while the page is idle, and the reading that shows
 * stays, with what opens and folds in it, until all its rows are built.
 *
 * Views take the rows from `rows`, the same array until what they describe changes, and take them
 * again when `subscribe` tells them a reading built in the background is ready.
 */
export class ConversationTimeline {
	readonly #disclosure: ConversationDisclosure;
	readonly #turns = new WeakMap<ConversationTurn, TurnRows>();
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
				conversation: input.conversation,
				placeholderHeight: input.placeholderHeight,
			};
			rows = this.#build(input);
		} else {
			this.#continue();
			rows = this.#build({
				...input,
				conversation: shown.conversation,
				placeholderHeight: shown.placeholderHeight,
			});
		}
		this.#last = { input, rows };
		return rows;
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
			pending.showInternalSteps !== input.showInternalSteps
		) {
			this.#next = 0;
		}
		this.#pending = input;
		const end = performance.now() + budget;
		const { entries, workspace } = input.conversation;
		let built = false;
		for (; this.#next < entries.length; this.#next += 1) {
			const entry = entries[this.#next];
			if (entry === undefined || entry.kind === 'separator') continue;
			if (this.#kept(entry, workspace, input.showInternalSteps) !== null) continue;
			if (built && performance.now() >= end) return false;
			this.#turnRows(entry, workspace, input.showInternalSteps);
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

	#build({
		conversation,
		placeholderHeight,
		showInternalSteps,
	}: ConversationTimelineInput): ConversationRow[] {
		const rows: ConversationRow[] = [];
		if (placeholderHeight !== null) {
			rows.push({
				depth: 0,
				fold: null,
				height: placeholderHeight,
				key: PLACEHOLDER_KEY,
				kind: 'placeholder',
				measureKey: `${PLACEHOLDER_KEY}|${String(placeholderHeight)}`,
				open: false,
				parts: NO_PARTS,
				turn: null,
			});
		}
		let day: string | null = null;
		for (const entry of conversation.entries) {
			if (entry.kind === 'separator') {
				rows.push(this.#separatorRow(entry));
				continue;
			}
			if (entry.startedAt !== null) {
				const entryDay = dayOf(entry.startedAt);
				if (entryDay !== day) {
					day = entryDay;
					const key = `d:${entry.id}`;
					rows.push({
						depth: 0,
						divider: { kind: 'date', time: entry.startedAt },
						fold: null,
						key,
						kind: 'divider',
						measureKey: key,
						open: false,
						parts: NO_PARTS,
						turn: null,
					});
				}
			}
			for (const row of this.#turnRows(entry, conversation.workspace, showInternalSteps)) {
				rows.push(row);
			}
		}
		return rows;
	}

	#turnRows(
		turn: ConversationTurn,
		workspace: string | null,
		internal: boolean,
	): readonly ConversationRow[] {
		const kept = this.#kept(turn, workspace, internal);
		if (kept !== null) return kept;
		const version = this.#disclosure.version(turn.id);
		const rows = turnRows({
			disclosure: this.#disclosure,
			showInternalSteps: internal,
			turn,
			workspace,
		});
		this.#turns.set(turn, { internal, rows, version, workspace });
		return rows;
	}

	/** A turn's rows as built before, while nothing they show has changed since. */
	#kept(
		turn: ConversationTurn,
		workspace: string | null,
		internal: boolean,
	): readonly ConversationRow[] | null {
		const kept = this.#turns.get(turn);
		return kept !== undefined &&
			kept.version === this.#disclosure.version(turn.id) &&
			kept.internal === internal &&
			kept.workspace === workspace
			? kept.rows
			: null;
	}

	#separatorRow(separator: ConversationSeparator): ConversationRow {
		const key = `sep:${separator.id}`;
		const open = this.#disclosure.isOpen(key, false);
		const parts = this.#disclosure.parts(key);
		return {
			depth: 0,
			divider:
				separator.separator === 'rewind'
					? { kind: 'rewind', turns: separator.turns.length }
					: { kind: 'compaction', summary: separator.compaction?.summary ?? null },
			fold: null,
			key,
			kind: 'divider',
			measureKey: measureKeyOf(key, open, parts),
			open,
			parts,
			turn: key,
		};
	}
}
