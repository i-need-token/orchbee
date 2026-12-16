import type {
	ConversationCompaction,
	ConversationEntry,
	ConversationItem,
	ConversationSeparator,
	ConversationToolStep,
	ConversationTurn,
	ConversationUnrecognized,
	ConversationUserMessage,
} from '../agent-conversation-model';

type Mutable<Value> = { -readonly [Key in keyof Value]: Value[Key] };

/** A turn while a reader builds it. */
export interface DraftTurn extends Mutable<Omit<ConversationTurn, 'items' | 'unrecognized'>> {
	items: ConversationItem[];
	unrecognized: ConversationUnrecognized[];
	/** Whether the record said the turn is over, after which anything more starts another turn. */
	closed: boolean;
	/** When the last of its records was written. */
	lastTime: number | null;
}

/** A step while a reader builds it: its result arrives in a later record. */
export type DraftToolStep = Mutable<ConversationToolStep>;

/** A person's message while a reader builds it: its files and output arrive in later records. */
export type DraftUserMessage = Mutable<ConversationUserMessage>;

/** A separator while a reader builds it, whose summary or turns may arrive later. */
export interface DraftSeparator extends Mutable<
	Omit<ConversationSeparator, 'compaction' | 'turns'>
> {
	compaction: Mutable<ConversationCompaction> | null;
	turns: readonly ConversationTurn[];
}

/** What settles a turn as the conversation is finished: whether it is the last, then any more. */
export type TurnSettler = (turn: DraftTurn, last: boolean) => void;

/**
 * Puts a conversation's items into turns in the order a reader meets them: a prompt starts a turn,
 * anything after a turn closed starts one without a prompt, and a separator cuts the open turn, whose
 * remaining items continue in a turn of their own.
 */
export class ConversationAssembler {
	readonly #entries: (DraftSeparator | DraftTurn)[] = [];
	#turn: DraftTurn | null = null;
	/** Whether the next turn carries on the one a separator cut. */
	#cut = false;

	/** The turn being built, which closes as another starts. */
	get turn(): DraftTurn | null {
		return this.#turn;
	}

	/** The last separator, which a summary that follows it belongs to. */
	get lastSeparator(): DraftSeparator | null {
		const last = this.#entries.at(-1);
		return last?.kind === 'separator' ? last : null;
	}

	/** Starts a turn; one with a prompt never continues another. */
	start(id: string, prompt: ConversationUserMessage | null, time: number | null): DraftTurn {
		if (this.#turn !== null) this.#turn.closed = true;
		const turn: DraftTurn = {
			closed: false,
			continued: this.#cut && prompt === null,
			durationMs: null,
			ending: 'unfinished',
			id,
			items: [],
			kind: 'turn',
			lastTime: time,
			prompt,
			startedAt: time,
			unrecognized: [],
		};
		this.#cut = false;
		this.#entries.push(turn);
		this.#turn = turn;
		return turn;
	}

	/** The open turn, or a new one without a prompt where none is open. */
	open(id: string, time: number | null): DraftTurn {
		const turn = this.#turn;
		if (turn !== null && !turn.closed) {
			if (time !== null) turn.lastTime = time;
			return turn;
		}
		return this.start(id, null, time);
	}

	add(item: ConversationItem): DraftTurn {
		const turn = this.open(`t${item.id}`, item.time);
		turn.items.push(item);
		return turn;
	}

	separate(separator: DraftSeparator): void {
		const turn = this.#turn;
		this.#cut = turn !== null && !turn.closed;
		if (turn !== null) turn.closed = true;
		this.#turn = null;
		this.#entries.push(separator);
	}

	unrecognized(record: ConversationUnrecognized, time: number | null): void {
		this.open(`t${record.id}`, time).unrecognized.push(record);
	}

	/** The entries, after `settle` has decided how each turn ended. */
	finish(settle: TurnSettler): ConversationEntry[] {
		const turns = this.#entries.filter((entry): entry is DraftTurn => entry.kind === 'turn');
		const lastTurn = turns.at(-1);
		for (const turn of turns) {
			settle(turn, turn === lastTurn);
			if (turn.durationMs === null && turn.startedAt !== null && turn.lastTime !== null) {
				turn.durationMs = Math.max(0, turn.lastTime - turn.startedAt);
			}
		}
		return this.#entries.map((entry): ConversationEntry => {
			if (entry.kind === 'separator') return { ...entry };
			return {
				continued: entry.continued,
				durationMs: entry.durationMs,
				ending: entry.ending,
				id: entry.id,
				items: entry.items,
				kind: 'turn',
				prompt: entry.prompt,
				startedAt: entry.startedAt,
				unrecognized: entry.unrecognized,
			};
		});
	}
}
