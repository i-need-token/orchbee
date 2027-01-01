import type { ConversationItem, ConversationTurn } from '../agent-conversation-model';
import type { ConversationEnding } from './agent-conversation-live-contract';
import type { LiveInterfaceEnding } from './live-interface-contract';
import { turnError } from './turnError';

function stepOf(said: LiveInterfaceEnding): number | null {
	return said.kind === 'failed' ? said.step : null;
}

/** Whether both say the same of one turn; an error's words may be drawn anew, but not its step. */
function same(one: LiveInterfaceEnding, other: LiveInterfaceEnding): boolean {
	if (one.kind === 'interrupted' || other.kind === 'interrupted') return one.kind === other.kind;
	return one.step === other.step && (one.step !== null || one.text === other.text);
}

/** A step as the end of its turn leaves it, which its result no longer reaches. */
function leftStep(item: ConversationItem, stopped: boolean): ConversationItem {
	if (item.kind !== 'tool' || item.status !== 'running' || item.subagent !== null) return item;
	return { ...item, status: stopped ? 'interrupted' : 'unknown' };
}

function endedAs(turn: ConversationTurn, { error }: ConversationEnding): ConversationTurn {
	const items = turn.items.map((item) => leftStep(item, error === null));
	return error === null
		? { ...turn, ending: 'interrupted', items }
		: { ...turn, ending: 'failed', items: [...items, error] };
}

/**
 * How turns ended that a person stopped, or an error ended, which the Agent's record leaves out. Its
 * screen says so above the input box of the last turn alone, until something else comes there, so
 * what it said is kept for the turn. What the record holds of a turn after that counts instead. After
 * a new start the screen says that a turn was stopped where the end of the run before cut it off too,
 * as the record may, so of a turn that an earlier run left neither tells that the person stopped it.
 * An error without a number may come before any turn of the new run, and is none of that turn's either.
 */
export class LiveEndings {
	readonly #endings: Map<string, ConversationEnding>;
	readonly #note: (ending: ConversationEnding) => void;
	/** What the screen says now, as it is kept for its turn; null while that turn is not known. */
	#placed: ConversationEnding | null = null;
	/** What the screen says now; null while it says nothing of an ending. */
	#said: LiveInterfaceEnding | null = null;
	/** The turns as they ended, so that one that stays as it was is the same. */
	readonly #shown = new WeakMap<
		ConversationTurn,
		{ readonly ending: ConversationEnding | null; readonly turn: ConversationTurn }
	>();
	/** Whether the Agent has worked since the last ending was placed. */
	#worked = false;

	/** `known` are those the window knows of already; `note` learns of each new one. */
	constructor(known: readonly ConversationEnding[], note: (ending: ConversationEnding) => void) {
		this.#endings = new Map(known.map((ending) => [ending.turn, ending]));
		this.#note = note;
	}

	/** The error the screen says ended its last turn, in the Agent's words; null where it says none. */
	get error(): string | null {
		return this.#said?.kind === 'failed' ? this.#said.text : null;
	}

	/** Whether the screen says that the person stopped its last turn. */
	get stopped(): boolean {
		return this.#said?.kind === 'interrupted';
	}

	/**
	 * Takes what the screen says of its last turn's ending, which it leaves out while the Agent works;
	 * true where it did not say that before.
	 */
	read(said: LiveInterfaceEnding | null, busy: boolean): boolean {
		if (busy) this.#worked = true;
		if (busy || said === null) {
			this.#said = null;
			this.#placed = null;
			return false;
		}
		const anew = this.#said === null || !same(this.#said, said);
		if (anew) this.#placed = null;
		this.#said = said;
		return anew;
	}

	/** Has what the screen says be of a turn that came after the one it was taken for. */
	ofLaterTurn(): void {
		this.#placed = null;
	}

	/**
	 * Takes `turn`, the last the record holds, for the one the screen speaks of, unless that is one
	 * the record is still to take. An error tells by its step, which comes after `lastStep`, the last
	 * that the record holds. Where the Agent numbers none, it is not `turn` that finished, that is known
	 * to have ended before the Agent worked last, or otherwise, or of which `other` tells that the Agent
	 * is only to begin on it, or was at work on a later one since. The record takes the last of a turn
	 * after its screen says it ended. An earlier run may have `left` it.
	 */
	place(turn: ConversationTurn, lastStep: number | null, other: boolean, left: boolean): void {
		const said = this.#said;
		if (said === null || (left && stepOf(said) === null)) return;
		const afterItem = turn.items.at(-1)?.id ?? null;
		const placed = this.#placed;
		if (placed !== null) {
			if (placed.turn === turn.id && placed.afterItem !== afterItem) {
				this.#keep({ ...placed, afterItem });
			}
			return;
		}
		if (turn.ending === 'completed') return;
		const step = stepOf(said);
		const numbered = step !== null && lastStep !== null;
		if (numbered ? step !== lastStep + 1 : other) return;
		const known = this.#of(turn);
		if (known !== undefined) {
			const stopped = said.kind === 'interrupted';
			const again = (known.error === null) === stopped && known.step === step;
			if (again && !(stopped && this.#worked)) this.#placed = known;
			return;
		}
		// A number comes again once the person went back.
		const taken = [...this.#endings.values()].some((one) => one.step === step);
		if (!numbered && step !== null && taken) return;
		const error = said.kind === 'failed' ? turnError(said.text, turn) : null;
		this.#keep({ afterItem, error, step, turn: turn.id });
	}

	/**
	 * The turn as it ended, where the screen said so and the record does not. One that an earlier run
	 * `left`, and that its record only says was called off, may not have finished.
	 */
	shown(turn: ConversationTurn, left: boolean): ConversationTurn {
		const ending = this.#of(turn) ?? null;
		const cutOff = ending === null && left && turn.calledOff === true;
		if ((ending === null && !cutOff) || turn.ending === 'completed') return turn;
		const kept = this.#shown.get(turn);
		if (kept !== undefined && kept.ending === ending) return kept.turn;
		const shown: ConversationTurn =
			ending === null ? { ...turn, ending: 'unfinished' } : endedAs(turn, ending);
		this.#shown.set(turn, { ending, turn: shown });
		return shown;
	}

	#keep(ending: ConversationEnding): void {
		this.#endings.set(ending.turn, ending);
		this.#placed = ending;
		this.#worked = false;
		this.#note(ending);
	}

	/** What is known of how `turn` ended, while the record holds no more of it than then. */
	#of(turn: ConversationTurn): ConversationEnding | undefined {
		const ending = this.#endings.get(turn.id);
		return ending?.afterItem === (turn.items.at(-1)?.id ?? null) ? ending : undefined;
	}
}
