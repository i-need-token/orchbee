import type { ConversationTurn } from '../agent-conversation-model';

/** How long a turn was at rest before the Agent's work is no more taken for the turn going on. */
const RESTED_MS = 1_000;

/** What the Agent does, by its screen or what the Session observes of it. */
interface AgentWork {
	/** It works, or waits for the person in a turn. */
	readonly busy: boolean;
	/** Its screen says that it does nothing. */
	readonly rests: boolean;
}

/** Whether the record itself says that a turn is over; an error in it may be tried again after. */
function endedInRecord({ ending }: ConversationTurn): boolean {
	return ending === 'completed' || ending === 'interrupted';
}

/**
 * When turns were over, by what the window saw of them. Antigravity CLI records an answer by when it
 * was begun, so its record alone makes a turn end before its last answer was written, and one that
 * was stopped or failed end with the last step before that. The time that counted while the turn went
 * on is the time it took, so the window keeps it for the turn. A turn once at rest goes on only with
 * something new in its record, since the Agent also works to open another conversation.
 */
export class LiveTurnEnds {
	readonly #ends: Map<string, number>;
	readonly #note: (turn: string, at: number) => void;
	/** The turns as they took their time, so that one that stays as it was is the same. */
	readonly #shown = new WeakMap<ConversationTurn, ConversationTurn>();
	/** The last turn at rest: its last item then, and since when; null while it is not. */
	#rested: { readonly item: string | null; readonly since: number; readonly turn: string } | null =
		null;
	/** The turn seen under way; null where none was since the last one ended. */
	#underWay: string | null = null;

	/** `known` are those the window knows of already, by the turn; `note` learns of each new one. */
	constructor(known: ReadonlyMap<string, number>, note: (turn: string, at: number) => void) {
		this.#ends = new Map(known);
		this.#note = note;
	}

	/** Whether the last turn the record holds, as read last, is the one the Agent is at work on. */
	goesOn(last: ConversationTurn): boolean {
		return this.#underWay === last.id && !endedInRecord(last);
	}

	/** Takes how the last turn the record holds stands at `now`, and what the Agent does. */
	read(last: ConversationTurn, { busy, rests }: AgentWork, now: number): void {
		const item = last.items.at(-1)?.id ?? null;
		const rested = this.#rested;
		const same = rested?.turn === last.id && rested.item === item;
		if (busy && !endedInRecord(last)) {
			if (same && now - rested.since >= RESTED_MS) return;
			this.#rested = null;
			this.#underWay = last.id;
			return;
		}
		if (rests && !same) this.#rested = { item, since: now, turn: last.id };
		if (this.#underWay !== last.id) return;
		this.#underWay = null;
		this.#ends.set(last.id, now);
		this.#note(last.id, now);
	}

	/**
	 * Until when a turn that is over still shows as going on at `now`: the Agent's screen says that it
	 * is over a moment before the record has its last answer, whose last word may be an error until
	 * then that the Agent got over. Null for one whose record says how it ended, and once that moment
	 * has passed.
	 */
	heldUntil(turn: ConversationTurn, now: number): number | null {
		const at = this.#ends.get(turn.id);
		if (endedInRecord(turn) || at === undefined || now - at >= RESTED_MS) return null;
		return at + RESTED_MS;
	}

	/** The turn, which is over, with the time it took. */
	shown(turn: ConversationTurn): ConversationTurn {
		const at = this.#ends.get(turn.id);
		if (at === undefined || turn.startedAt === null) return turn;
		const durationMs = at - turn.startedAt;
		if (durationMs <= (turn.durationMs ?? 0)) return turn;
		const kept = this.#shown.get(turn);
		if (kept?.durationMs === durationMs) return kept;
		const shown = { ...turn, durationMs };
		this.#shown.set(turn, shown);
		return shown;
	}
}
