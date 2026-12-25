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
	/** Whether the Agent compacted the conversation in the middle of it, and went on in another turn. */
	compacted: boolean;
	/** Whether an earlier run of the Agent left it, whose end may have cut it off, and with which it is over. */
	left: boolean;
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

/** Where reading stood: how many entries there were, and the open turn with its items then. */
export interface AssemblerMark {
	readonly entries: number;
	readonly items: number;
	readonly turn: DraftTurn | null;
}

/**
 * Puts a conversation's items into turns in the order a reader meets them: a prompt starts a turn,
 * anything after a turn closed starts one without a prompt, and a separator cuts the open turn, whose
 * remaining items continue in a turn of their own.
 */
export class ConversationAssembler {
	readonly #entries: (DraftSeparator | DraftTurn)[] = [];
	/** The turns a rewind took back, under the separator that marks it. */
	readonly #rewound = new Map<DraftSeparator, DraftTurn[]>();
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
			compacted: false,
			continued: this.#cut && prompt === null,
			durationMs: null,
			ending: 'unfinished',
			id,
			items: [],
			kind: 'turn',
			lastTime: time,
			left: false,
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
			if (time !== null) turn.lastTime = Math.max(turn.lastTime ?? time, time);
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
		if (turn !== null) {
			turn.compacted = this.#cut && separator.separator === 'compaction';
			turn.closed = true;
		}
		this.#turn = null;
		this.#entries.push(separator);
	}

	unrecognized(record: ConversationUnrecognized, time: number | null): void {
		this.open(`t${record.id}`, time).unrecognized.push(record);
	}

	/** Where reading stands, for a rewind back to it. */
	mark(): AssemblerMark {
		return {
			entries: this.#entries.length,
			items: this.#turn?.items.length ?? 0,
			turn: this.#turn,
		};
	}

	/**
	 * Takes back everything read since `mark`, which `separator` holds as rewound turns, as the record
	 * says the person rewound the conversation there; what is read next goes on from it.
	 */
	rewind(mark: AssemblerMark, separator: DraftSeparator): void {
		const rewound: DraftTurn[] = [];
		const { turn } = mark;
		if (turn !== null && turn.items.length > mark.items) {
			rewound.push({
				...turn,
				continued: true,
				id: `${turn.id}${separator.id}`,
				items: turn.items.splice(mark.items),
				prompt: null,
				unrecognized: [],
			});
			// The person went back into it, to a message they sent while it was under way.
			turn.ending = 'completed';
		}
		const forks: DraftSeparator[] = [];
		for (const entry of this.#entries.splice(mark.entries)) {
			if (entry.kind === 'turn') rewound.push(entry);
			// What is left still came from the conversation the fork left.
			else if (entry.separator === 'fork') forks.push(entry);
			else rewound.push(...(this.#rewound.get(entry) ?? []));
		}
		if (turn !== null) turn.closed = true;
		this.#rewound.set(separator, rewound);
		this.#entries.push(...forks, separator);
		this.#turn = null;
		this.#cut = false;
	}

	/**
	 * The entries, after `settle` has decided how each turn ended. What it decides goes only into the
	 * entries, so a reader that reads on as its record grows can finish again.
	 */
	finish(settle: TurnSettler): ConversationEntry[] {
		const turns = this.#entries.filter((entry): entry is DraftTurn => entry.kind === 'turn');
		const lastTurn = turns.at(-1);
		const settled = (turn: DraftTurn, last: boolean): ConversationTurn => {
			const { calledOff, ending, items } = turn;
			settle(turn, last);
			let { durationMs } = turn;
			// A turn with nothing after its prompt, or nothing timed later, does not say how long it took.
			if (
				durationMs === null &&
				turn.items.length > 0 &&
				turn.startedAt !== null &&
				turn.lastTime !== null &&
				turn.lastTime > turn.startedAt
			) {
				durationMs = turn.lastTime - turn.startedAt;
			}
			const entry: ConversationTurn = {
				...(turn.calledOff === true ? { calledOff: true } : {}),
				...(turn.compacted ? { compacted: true } : {}),
				continued: turn.continued,
				durationMs,
				ending: turn.ending,
				id: turn.id,
				items: [...turn.items],
				kind: 'turn',
				prompt: turn.prompt,
				startedAt: turn.startedAt,
				unrecognized: [...turn.unrecognized],
			};
			turn.calledOff = calledOff;
			turn.ending = ending;
			turn.items = items;
			return entry;
		};
		return this.#entries.map((entry): ConversationEntry => {
			if (entry.kind === 'turn') return settled(entry, entry === lastTurn);
			const rewound = this.#rewound.get(entry);
			if (rewound === undefined) return { ...entry };
			return { ...entry, turns: rewound.map((turn) => settled(turn, false)) };
		});
	}
}
