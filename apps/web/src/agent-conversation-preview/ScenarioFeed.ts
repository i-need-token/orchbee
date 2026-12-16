import type {
	ConversationActions,
	ConversationFeed,
	ConversationSnapshot,
} from '../agent-conversation-view';
import type { PreviewScenario, ScenarioStage } from './preview-scenario';

/**
 * A scenario's conversation as its view takes it: what the scenario set up, changed by its timers and
 * by what the person does, and word of the changes at most once a frame, as from a running Agent.
 */
export class ScenarioFeed implements ConversationFeed {
	readonly #view: Window;
	readonly #listeners = new Set<() => void>();
	readonly #timers = new Set<number>();
	#snapshot: ConversationSnapshot;
	#frame: number | null = null;
	#left = false;
	readonly actions: Partial<ConversationActions>;

	constructor(view: Window, scenario: PreviewScenario) {
		this.#view = view;
		const stage: ScenarioStage = {
			after: (ms, task) => this.#after(ms, task),
			current: () => this.#snapshot,
			now: () => Date.now(),
			reply: (ms, value) => new Promise((resolve) => this.#after(ms, () => resolve(value))),
			update: (change) => this.#update(change),
		};
		const setup = scenario.start(stage);
		this.#snapshot = setup.snapshot;
		this.actions = setup.actions;
	}

	readonly current = (): ConversationSnapshot => this.#snapshot;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	readonly now = (): number => Date.now();

	/** Stops the scenario's timers, so that nothing changes it any more. */
	leave(): void {
		this.#left = true;
		for (const timer of this.#timers) this.#view.clearTimeout(timer);
		this.#timers.clear();
		if (this.#frame !== null) this.#view.cancelAnimationFrame(this.#frame);
		this.#frame = null;
	}

	#after(ms: number, task: () => void): void {
		if (this.#left) return;
		const timer = this.#view.setTimeout(() => {
			this.#timers.delete(timer);
			task();
		}, ms);
		this.#timers.add(timer);
	}

	#update(change: (snapshot: ConversationSnapshot) => ConversationSnapshot): void {
		if (this.#left) return;
		this.#snapshot = change(this.#snapshot);
		this.#frame ??= this.#view.requestAnimationFrame(() => {
			this.#frame = null;
			for (const listener of this.#listeners) listener();
		});
	}
}
