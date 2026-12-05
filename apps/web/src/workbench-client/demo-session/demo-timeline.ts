/**
 * Time for the simulated Session's scripts. A scope owns its timers: disposing it cancels them, and
 * a wait it handed out then never settles, so a script of a closed terminal simply stops.
 */
type TimerHandle = ReturnType<typeof globalThis.setTimeout>;
type IntervalHandle = ReturnType<typeof globalThis.setInterval>;

export class DemoTimeline {
	readonly #intervals = new Set<IntervalHandle>();
	readonly #scopes = new Set<DemoTimeline>();
	readonly #timeouts = new Set<TimerHandle>();
	readonly #parent: DemoTimeline | null;
	#disposed = false;

	public constructor(parent: DemoTimeline | null = null) {
		this.#parent = parent;
	}

	public get disposed(): boolean {
		return this.#disposed;
	}

	/** Runs `action` once after `milliseconds`; returns how to cancel it. */
	public after(milliseconds: number, action: () => void): () => void {
		if (this.#disposed) return () => undefined;
		const handle = globalThis.setTimeout(() => {
			this.#timeouts.delete(handle);
			action();
		}, milliseconds);
		this.#timeouts.add(handle);
		return () => {
			this.#timeouts.delete(handle);
			globalThis.clearTimeout(handle);
		};
	}

	public dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		for (const scope of this.#scopes) scope.dispose();
		for (const handle of this.#timeouts) globalThis.clearTimeout(handle);
		for (const handle of this.#intervals) globalThis.clearInterval(handle);
		this.#timeouts.clear();
		this.#intervals.clear();
		if (this.#parent !== null) this.#parent.#scopes.delete(this);
	}

	/** Runs `action` every `milliseconds`; returns how to stop it. */
	public every(milliseconds: number, action: () => void): () => void {
		if (this.#disposed) return () => undefined;
		const handle = globalThis.setInterval(action, milliseconds);
		this.#intervals.add(handle);
		return () => {
			this.#intervals.delete(handle);
			globalThis.clearInterval(handle);
		};
	}

	/** A scope whose timers end with it or with this timeline, whichever ends first. */
	public scope(): DemoTimeline {
		const scope = new DemoTimeline(this);
		if (this.#disposed) scope.dispose();
		else this.#scopes.add(scope);
		return scope;
	}

	/** Settles after `milliseconds`, or never once this scope ends. */
	public wait(milliseconds: number): Promise<void> {
		return new Promise((resolve) => {
			this.after(milliseconds, resolve);
		});
	}
}

/**
 * One shared beat for everything that animates, such as streamed text and spinners, so a hundred
 * Agents move on one timer rather than a hundred.
 */
export class DemoTicker {
	readonly #listeners = new Set<(tick: number) => void>();
	readonly #timeline: DemoTimeline;
	#stop: (() => void) | null = null;
	#tick = 0;

	public static readonly INTERVAL_MILLISECONDS = 80;

	public constructor(timeline: DemoTimeline) {
		this.#timeline = timeline;
	}

	public get tick(): number {
		return this.#tick;
	}

	public subscribe(listener: (tick: number) => void): () => void {
		this.#listeners.add(listener);
		this.#stop ??= this.#timeline.every(DemoTicker.INTERVAL_MILLISECONDS, () => {
			this.#tick += 1;
			for (const each of this.#listeners) each(this.#tick);
		});
		return () => {
			this.#listeners.delete(listener);
			if (this.#listeners.size > 0) return;
			this.#stop?.();
			this.#stop = null;
		};
	}
}
