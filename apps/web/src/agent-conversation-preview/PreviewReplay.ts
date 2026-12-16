import type { AgentConversation, ConversationTurn } from '../agent-conversation-model';
import type {
	ConversationActions,
	ConversationFeed,
	ConversationSnapshot,
} from '../agent-conversation-view';
import { scenarioDraft } from './composer-scenario-agent';
import type { OpenedTranscript } from './OpenedTranscript';
import { TurnReplay } from './TurnReplay';

/** How fast a replay goes: as the Agent worked, or ten or a hundred times as fast. */
export type ReplaySpeed = 1 | 10 | 100;

/** A replay under way, of a turn of the conversation that shows. */
interface ShownReplay {
	/** The opening of the conversation it replays a turn of. */
	readonly opening: number;
	/** Tells one replay from the next, each of which shows in a view of its own. */
	readonly serial: number;
	readonly feed: ConversationFeed;
	readonly playing: boolean;
	readonly ended: boolean;
}

export interface PreviewReplayState {
	readonly speed: ReplaySpeed;
	readonly replay: ShownReplay | null;
}

/** How often a replay moves on, in milliseconds: about once a frame. */
const TICK_MS = 16;

/** A replay of the turn of `conversation` with the most items; null for one without turns. */
function longestTurnReplay(conversation: AgentConversation): TurnReplay | null {
	let found: { index: number; turn: ConversationTurn } | null = null;
	for (const [index, entry] of conversation.entries.entries()) {
		if (entry.kind !== 'turn') continue;
		if (found === null || entry.items.length > found.turn.items.length) {
			found = { index, turn: entry };
		}
	}
	return found === null ? null : new TurnReplay(conversation, found.index, found.turn);
}

/**
 * A replay as its view takes it: the conversation as it stood at the replay's moment, taken at most
 * once a tick, which goes on whether or not the view shows.
 */
class ReplayRun implements ConversationFeed {
	readonly #view: Window;
	readonly #replay: TurnReplay;
	readonly #changed: () => void;
	readonly #listeners = new Set<() => void>();
	#snapshot: ConversationSnapshot;
	#speed: ReplaySpeed;
	/** Where the replay stands on its own clock. */
	#at = 0;
	/** The record's time the replay stands at. */
	#time: number;
	/** When the replay last moved on, by the page's clock; null while it does not play. */
	#movedAt: number | null = null;
	#timer: number | null = null;

	constructor(view: Window, replay: TurnReplay, speed: ReplaySpeed, changed: () => void) {
		this.#view = view;
		this.#replay = replay;
		this.#speed = speed;
		this.#changed = changed;
		this.#time = replay.timeAt(0);
		this.#snapshot = replay.at(this.#time);
	}

	/**
	 * A replay takes nothing from the person but a draft, which it keeps while it shows, so that
	 * typing into the input box can be timed while the turn plays.
	 */
	readonly actions: Partial<ConversationActions> = scenarioDraft('');

	readonly current = (): ConversationSnapshot => this.#snapshot;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	readonly now = (): number => this.#time;

	get playing(): boolean {
		return this.#movedAt !== null;
	}

	get ended(): boolean {
		return this.#at >= this.#replay.length;
	}

	play(): void {
		if (this.playing || this.ended) return;
		this.#movedAt = this.#view.performance.now();
		this.#schedule();
		this.#changed();
	}

	pause(): void {
		if (!this.playing) return;
		this.#halt();
		this.#changed();
	}

	/** Pauses, then moves on to the next moment at which something changes. */
	step(): void {
		this.#halt();
		this.#moveTo(this.#replay.replayTimeOf(this.#replay.nextMoment(this.#time)));
		this.#changed();
	}

	setSpeed(speed: ReplaySpeed): void {
		if (this.playing) this.#moveOn();
		this.#speed = speed;
	}

	dispose(): void {
		this.#halt();
		this.#listeners.clear();
	}

	#schedule(): void {
		this.#timer = this.#view.setTimeout(() => {
			this.#timer = null;
			this.#moveOn();
			if (this.ended) {
				this.#movedAt = null;
				this.#changed();
				return;
			}
			this.#schedule();
		}, TICK_MS);
	}

	#moveOn(): void {
		const movedAt = this.#movedAt;
		if (movedAt === null) return;
		const now = this.#view.performance.now();
		this.#movedAt = now;
		this.#moveTo(this.#at + (now - movedAt) * this.#speed);
	}

	#moveTo(at: number): void {
		this.#at = Math.min(at, this.#replay.length);
		this.#time = this.#replay.timeAt(this.#at);
		const snapshot = this.#replay.at(this.#time);
		if (snapshot === this.#snapshot) return;
		this.#snapshot = snapshot;
		for (const listener of this.#listeners) listener();
	}

	#halt(): void {
		if (this.#timer !== null) this.#view.clearTimeout(this.#timer);
		this.#timer = null;
		this.#movedAt = null;
	}
}

/**
 * The page's replay: the turn of the conversation that shows with the most items, played again as
 * if its Agent worked on it now, at the speed chosen. It stops when another conversation shows.
 */
export class PreviewReplay {
	readonly #view: Window;
	readonly #opened: OpenedTranscript;
	readonly #listeners = new Set<() => void>();
	#state: PreviewReplayState = { replay: null, speed: 100 };
	#run: ReplayRun | null = null;
	#serial = 0;

	constructor(view: Window, opened: OpenedTranscript) {
		this.#view = view;
		this.#opened = opened;
		opened.subscribe(() => {
			const shown = opened.state();
			const replay = this.#state.replay;
			if (replay === null) return;
			if (shown.kind !== 'shown' || shown.opening !== replay.opening) this.stop();
		});
	}

	readonly state = (): PreviewReplayState => this.#state;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Replays the longest turn of the conversation that shows, once all of its record is read. */
	start(): void {
		const shown = this.#opened.state();
		if (shown.kind !== 'shown' || !shown.complete) return;
		const replay = longestTurnReplay(shown.feed.current().conversation);
		if (replay === null) return;
		this.#run?.dispose();
		const run = new ReplayRun(this.#view, replay, this.#state.speed, () => this.#update());
		this.#run = run;
		this.#serial += 1;
		this.#set({
			...this.#state,
			replay: {
				ended: false,
				feed: run,
				opening: shown.opening,
				playing: false,
				serial: this.#serial,
			},
		});
		run.play();
	}

	pause(): void {
		this.#run?.pause();
	}

	resume(): void {
		this.#run?.play();
	}

	step(): void {
		this.#run?.step();
	}

	stop(): void {
		this.#run?.dispose();
		this.#run = null;
		if (this.#state.replay !== null) this.#set({ ...this.#state, replay: null });
	}

	setSpeed(speed: ReplaySpeed): void {
		this.#run?.setSpeed(speed);
		this.#set({ ...this.#state, speed });
	}

	#update(): void {
		const run = this.#run;
		const replay = this.#state.replay;
		if (run === null || replay === null) return;
		if (replay.playing === run.playing && replay.ended === run.ended) return;
		this.#set({ ...this.#state, replay: { ...replay, ended: run.ended, playing: run.playing } });
	}

	#set(state: PreviewReplayState): void {
		this.#state = state;
		for (const listener of this.#listeners) listener();
	}
}
