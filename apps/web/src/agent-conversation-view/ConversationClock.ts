/** How often the counters of what is under way move on, in milliseconds. */
const TICK_MS = 1_000;

/**
 * The time a view's counters show, such as how long a turn or a step has gone on: its feed's time,
 * taken again once a second while anything counts and the view is on screen. A hidden view's clock
 * stands still, so that it draws nothing.
 */
export class ConversationClock {
	readonly #now: () => number;
	readonly #listeners = new Set<() => void>();
	#time: number;
	#timer: ReturnType<typeof setTimeout> | null = null;
	#onScreen = true;

	constructor(now: () => number) {
		this.#now = now;
		this.#time = now();
	}

	/**
	 * The time as last taken, the same between ticks. While nothing counts there are none, so that what
	 * starts to count then has the time taken again first.
	 */
	readonly time = (): number => {
		if (this.#timer === null && this.#onScreen) {
			const now = this.#now();
			if (Math.abs(now - this.#time) >= TICK_MS) this.#time = now;
		}
		return this.#time;
	};

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		this.#schedule();
		return () => {
			this.#listeners.delete(listener);
			if (this.#listeners.size === 0) this.#stop();
		};
	};

	/** Stands still while the view is off screen, and takes the time again once it is back. */
	show(onScreen: boolean): void {
		if (onScreen === this.#onScreen) return;
		this.#onScreen = onScreen;
		if (!onScreen) {
			this.#stop();
			return;
		}
		this.#tick();
	}

	#tick(): void {
		this.#time = this.#now();
		for (const listener of this.#listeners) listener();
		this.#schedule();
	}

	#schedule(): void {
		if (this.#timer !== null || !this.#onScreen || this.#listeners.size === 0) return;
		this.#timer = setTimeout(() => {
			this.#timer = null;
			this.#tick();
		}, TICK_MS);
	}

	#stop(): void {
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = null;
	}
}
