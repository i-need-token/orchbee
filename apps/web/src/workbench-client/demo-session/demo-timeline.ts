import type { DemoClock } from './DemoClock';

/**
 * Time for the simulated Session's scripts, on the Session's clock. A scope owns its timers:
 * disposing it cancels them, and a wait it handed out then never settles, so a script of a closed
 * terminal simply stops.
 */
export class DemoTimeline {
	readonly #cancels = new Set<() => void>();
	readonly #clock: DemoClock;
	readonly #parent: DemoTimeline | null;
	readonly #scopes = new Set<DemoTimeline>();
	#disposed = false;

	public constructor(clock: DemoClock, parent: DemoTimeline | null = null) {
		this.#clock = clock;
		this.#parent = parent;
	}

	public get disposed(): boolean {
		return this.#disposed;
	}

	/** Milliseconds of simulated time since the Session began. */
	public now(): number {
		return this.#clock.now();
	}

	/** Runs `action` once after `milliseconds`; returns how to cancel it. */
	public after(milliseconds: number, action: () => void): () => void {
		if (this.#disposed) return () => undefined;
		const cancel = this.#clock.schedule(milliseconds, () => {
			this.#cancels.delete(cancel);
			action();
		});
		this.#cancels.add(cancel);
		return () => {
			this.#cancels.delete(cancel);
			cancel();
		};
	}

	public dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		for (const scope of this.#scopes) scope.dispose();
		for (const cancel of this.#cancels) cancel();
		this.#cancels.clear();
		if (this.#parent !== null) this.#parent.#scopes.delete(this);
	}

	/** Runs `action` every `milliseconds`; returns how to stop it. */
	public every(milliseconds: number, action: () => void): () => void {
		let stopped = false;
		let cancel: () => void = () => undefined;
		const schedule = (): void => {
			cancel = this.after(milliseconds, () => {
				if (stopped) return;
				schedule();
				action();
			});
		};
		schedule();
		return () => {
			stopped = true;
			cancel();
		};
	}

	/** A scope whose timers end with it or with this timeline, whichever ends first. */
	public scope(): DemoTimeline {
		const scope = new DemoTimeline(this.#clock, this);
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
 * The story's own time, which the Agents' clocks and the time of day they print count: it runs
 * `scale` times as fast as the timeline's, and a new scale counts only from when it is set.
 */
export class DemoStoryClock {
	readonly #timeline: DemoTimeline;
	/** The timeline's time when the scale was last set, and the story's time then. */
	#at: number;
	#scale = 1;
	#story = 0;
	/** The time of day the story starts at, in seconds after midnight. */
	public startOfDay = 0;

	public constructor(timeline: DemoTimeline) {
		this.#timeline = timeline;
		this.#at = timeline.now();
	}

	/** Milliseconds of the story so far. */
	public now(): number {
		return this.#story + (this.#timeline.now() - this.#at) * this.#scale;
	}

	public get scale(): number {
		return this.#scale;
	}

	public set scale(scale: number) {
		this.#story = this.now();
		this.#at = this.#timeline.now();
		this.#scale = scale;
	}

	/** The story's time of day now, in seconds after midnight. */
	public timeOfDay(): number {
		return (this.startOfDay + Math.floor(this.now() / 1_000)) % 86_400;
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
