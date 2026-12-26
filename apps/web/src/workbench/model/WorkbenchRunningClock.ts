/**
 * The time a view's running times count to, taken once a tick while the view is in sight and any of
 * them shows.
 */
export class WorkbenchRunningClock {
	readonly #listeners = new Set<() => void>();
	readonly #tickMilliseconds: number;
	#inSight = false;
	#time = Date.now();
	#timer: ReturnType<typeof setInterval> | null = null;

	/** `tickMilliseconds` is how often the running times move on. */
	constructor(tickMilliseconds: number) {
		this.#tickMilliseconds = tickMilliseconds;
	}

	/** The time as last taken, the same between two ticks. */
	readonly time = (): number => this.#time;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		this.#follow();
		return () => {
			this.#listeners.delete(listener);
			this.#follow();
		};
	};

	show(inSight: boolean): void {
		this.#inSight = inSight;
		this.#follow();
	}

	#follow(): void {
		const runs = this.#inSight && this.#listeners.size > 0;
		if (runs === (this.#timer !== null)) return;
		if (this.#timer !== null) {
			clearInterval(this.#timer);
			this.#timer = null;
			return;
		}
		this.#timer = setInterval(this.#tick, this.#tickMilliseconds);
		this.#tick();
	}

	readonly #tick = (): void => {
		this.#time = Date.now();
		for (const listener of this.#listeners) listener();
	};
}
