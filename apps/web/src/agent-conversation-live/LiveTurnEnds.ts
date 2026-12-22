import type { ConversationTurn } from '../agent-conversation-model';

/** Whether the record itself says that a turn is over; an error in it may be tried again after. */
function endedInRecord({ ending }: ConversationTurn): boolean {
	return ending === 'completed' || ending === 'interrupted';
}

/**
 * When turns were over, by what the window saw of them. Antigravity CLI records an answer by when it
 * was begun, so its record alone makes a turn end before its last answer was written, and one that
 * was stopped or failed end with the last step before that. The time that counted while the turn went
 * on is the time it took, so the window keeps it for the turn.
 */
export class LiveTurnEnds {
	readonly #ends: Map<string, number>;
	readonly #note: (turn: string, at: number) => void;
	/** The turns as they took their time, so that one that stays as it was is the same. */
	readonly #shown = new WeakMap<ConversationTurn, ConversationTurn>();
	/** The turn seen under way; null where none was since the last one ended. */
	#underWay: string | null = null;

	/** `known` are those the window knows of already, by the turn; `note` learns of each new one. */
	constructor(known: ReadonlyMap<string, number>, note: (turn: string, at: number) => void) {
		this.#ends = new Map(known);
		this.#note = note;
	}

	/** Takes how the last turn the record holds stands at `now`, and whether the Agent is at work. */
	read(last: ConversationTurn, busy: boolean, now: number): void {
		if (busy && !endedInRecord(last)) {
			this.#underWay = last.id;
			return;
		}
		if (this.#underWay !== last.id) return;
		this.#underWay = null;
		this.#ends.set(last.id, now);
		this.#note(last.id, now);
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
