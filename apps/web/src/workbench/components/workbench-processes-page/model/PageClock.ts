/** How often the running times move on. */
const TICK_MILLISECONDS = 1_000;

/**
 * The time the page's running times count to, taken once a second while the page is in sight and any
 * of them shows.
 */
export class PageClock {
	readonly #listeners = new Set<() => void>();
	#inSight = false;
	#time = Date.now();
	#timer: ReturnType<typeof setInterval> | null = null;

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
		this.#timer = setInterval(this.#tick, TICK_MILLISECONDS);
		this.#tick();
	}

	readonly #tick = (): void => {
		this.#time = Date.now();
		for (const listener of this.#listeners) listener();
	};
}
