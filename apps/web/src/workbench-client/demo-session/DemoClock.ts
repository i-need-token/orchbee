type FrameView = Pick<Window, 'cancelAnimationFrame' | 'requestAnimationFrame'>;

interface ScheduledAction {
	readonly action: () => void;
	readonly at: number;
	cancelled: boolean;
	readonly order: number;
}

/** The longest step one display frame moves the clock, so a page that was hidden resumes where it stopped. */
const MAXIMUM_FRAME_STEP_MILLISECONDS = 100;
/** A skip that finds nothing left to run this many turns in a row waits on something that never comes. */
const STALLED_TURNS = 8;
/** The frame interval used where the page offers no animation frames. */
const FALLBACK_FRAME_MILLISECONDS = 16;
/** A skip that plays more simulated time than this waits on something that never comes. */
const SKIP_LIMIT_MILLISECONDS = 60 * 60 * 1000;

function earlier(left: ScheduledAction, right: ScheduledAction): boolean {
	return left.at < right.at || (left.at === right.at && left.order < right.order);
}

/** Lets every pending promise reaction run: a message posted to the page's own channel runs after them all. */
function nextTask(channel: MessageChannel, waiting: (() => void)[]): Promise<void> {
	return new Promise((resolve) => {
		waiting.push(resolve);
		channel.port2.postMessage(null);
	});
}

/**
 * The simulated Session's time. Every script waits on it rather than on the page's timers, so the
 * tour pauses everything at once, and a jump to a chapter plays the chapters before it with no time
 * passing. Playing, it moves with the page's display frames; it stands still while the page is
 * hidden. What a frame's time runs, and the Workbench's work that follows, runs in a task of its
 * own after the frame, as a Server's message would arrive, and not in the frame that draws the
 * terminals.
 */
export class DemoClock {
	readonly #channel = new MessageChannel();
	readonly #queue: ScheduledAction[] = [];
	readonly #ticks = new MessageChannel();
	readonly #view: FrameView | null;
	readonly #waiting: (() => void)[] = [];
	#disposed = false;
	/** Simulated time the frames have played that the next tick still has to run. */
	#due = 0;
	#frame:
		| { readonly kind: 'frame'; readonly value: number }
		| { readonly kind: 'timeout'; readonly value: ReturnType<typeof globalThis.setTimeout> }
		| null = null;
	#hurry = 1;
	#lastFrame: number | null = null;
	#now = 0;
	#order = 0;
	#playing = false;
	#rate = 1;
	#skipping = 0;
	#ticking = false;

	public constructor(view: FrameView | null) {
		this.#view = view;
		this.#channel.port1.onmessage = () => {
			this.#waiting.shift()?.();
		};
		this.#ticks.port1.onmessage = () => {
			this.#onTick();
		};
	}

	public get playing(): boolean {
		return this.#playing;
	}

	/** How many milliseconds of simulated time pass for each one the page plays: 1 but in a time-lapse. */
	public get rate(): number {
		return this.#rate;
	}

	public set rate(rate: number) {
		this.#rate = Math.max(1, rate);
	}

	/**
	 * How many times faster than its rate the Session plays for the visitor: 1 but while the tour
	 * hurries a step to its end, which a time-lapse inside the step leaves in force.
	 */
	public get hurry(): number {
		return this.#hurry;
	}

	public set hurry(hurry: number) {
		this.#hurry = Math.max(1, hurry);
	}

	/** Milliseconds of simulated time since the Session began. */
	public now(): number {
		return this.#now;
	}

	/** Runs `action` once `delay` milliseconds of simulated time have passed; returns how to cancel it. */
	public schedule(delay: number, action: () => void): () => void {
		if (this.#disposed) return () => undefined;
		const entry: ScheduledAction = {
			action,
			at: this.#now + Math.max(0, delay),
			cancelled: false,
			order: this.#order,
		};
		this.#order += 1;
		this.#push(entry);
		return () => {
			entry.cancelled = true;
		};
	}

	public play(): void {
		if (this.#playing || this.#disposed) return;
		this.#playing = true;
		this.#lastFrame = null;
		this.#request();
	}

	public pause(): void {
		this.#playing = false;
		this.#due = 0;
		this.#cancelFrame();
	}

	/**
	 * Runs everything scheduled, in order and with no time passing, until `until` settles. It fails
	 * when nothing is left to run and `until` still has not settled, and when the clock is disposed
	 * first.
	 */
	public async skip(until: Promise<unknown>): Promise<void> {
		let settled = false;
		const done = until.then(
			() => {
				settled = true;
			},
			() => {
				settled = true;
			},
		);
		this.#skipping += 1;
		this.#cancelFrame();
		try {
			let stalled = 0;
			const limit = this.#now + SKIP_LIMIT_MILLISECONDS;
			while (!settled && !this.#disposed) {
				await nextTask(this.#channel, this.#waiting);
				if (settled) break;
				const next = this.#peek();
				if (next === undefined) {
					stalled += 1;
					if (stalled >= STALLED_TURNS) {
						throw new Error('The demo story stalled while skipping ahead.');
					}
					continue;
				}
				stalled = 0;
				if (next.at > limit)
					throw new Error('The demo story ran past its limit while skipping ahead.');
				this.#advance(next.at);
			}
			if (!settled) throw new Error('The demo clock stopped while skipping ahead.');
			await done;
			await until;
		} finally {
			this.#skipping -= 1;
			this.#lastFrame = null;
			if (this.#playing) this.#request();
		}
	}

	public dispose(): void {
		this.#disposed = true;
		this.#playing = false;
		this.#cancelFrame();
		this.#queue.length = 0;
		this.#channel.port1.onmessage = null;
		this.#channel.port1.close();
		this.#channel.port2.close();
		this.#ticks.port1.onmessage = null;
		this.#ticks.port1.close();
		this.#ticks.port2.close();
		for (const resolve of this.#waiting.splice(0)) resolve();
	}

	#advance(to: number): void {
		for (let next = this.#peek(); next !== undefined && next.at <= to; next = this.#peek()) {
			this.#pop();
			this.#now = Math.max(this.#now, next.at);
			try {
				next.action();
			} catch (error) {
				globalThis.reportError(error);
			}
		}
		this.#now = Math.max(this.#now, to);
	}

	#onFrame(time: number): void {
		this.#frame = null;
		if (!this.#playing || this.#skipping > 0 || this.#disposed) return;
		const step =
			this.#lastFrame === null
				? 0
				: Math.min(MAXIMUM_FRAME_STEP_MILLISECONDS, time - this.#lastFrame);
		this.#lastFrame = time;
		this.#due += Math.max(0, step) * this.#rate * this.#hurry;
		if (!this.#ticking) {
			this.#ticking = true;
			this.#ticks.port2.postMessage(null);
		}
		this.#request();
	}

	#onTick(): void {
		this.#ticking = false;
		const due = this.#due;
		this.#due = 0;
		if (!this.#playing || this.#skipping > 0 || this.#disposed) return;
		this.#advance(this.#now + due);
	}

	#request(): void {
		if (this.#frame !== null || this.#disposed) return;
		const view = this.#view;
		this.#frame =
			view === null
				? {
						kind: 'timeout',
						value: globalThis.setTimeout(
							() => this.#onFrame(performance.now()),
							FALLBACK_FRAME_MILLISECONDS,
						),
					}
				: { kind: 'frame', value: view.requestAnimationFrame((time) => this.#onFrame(time)) };
	}

	#cancelFrame(): void {
		const frame = this.#frame;
		this.#frame = null;
		if (frame === null) return;
		if (frame.kind === 'frame') this.#view?.cancelAnimationFrame(frame.value);
		else globalThis.clearTimeout(frame.value);
	}

	/** The next action still due, dropping cancelled ones from the front of the queue. */
	#peek(): ScheduledAction | undefined {
		let head = this.#queue[0];
		while (head?.cancelled === true) {
			this.#pop();
			head = this.#queue[0];
		}
		return head;
	}

	#push(entry: ScheduledAction): void {
		const queue = this.#queue;
		queue.push(entry);
		let index = queue.length - 1;
		while (index > 0) {
			const parentIndex = (index - 1) >> 1;
			const parent = queue[parentIndex];
			if (parent === undefined || !earlier(entry, parent)) break;
			queue[index] = parent;
			index = parentIndex;
		}
		queue[index] = entry;
	}

	#pop(): void {
		const queue = this.#queue;
		const last = queue.pop();
		if (last === undefined || queue.length === 0) return;
		let index = 0;
		while (true) {
			const left = 2 * index + 1;
			const right = left + 1;
			let smallest = last;
			let smallestIndex = -1;
			const leftEntry = queue[left];
			if (leftEntry !== undefined && earlier(leftEntry, smallest)) {
				smallest = leftEntry;
				smallestIndex = left;
			}
			const rightEntry = queue[right];
			if (rightEntry !== undefined && earlier(rightEntry, smallest)) {
				smallest = rightEntry;
				smallestIndex = right;
			}
			if (smallestIndex === -1) break;
			queue[index] = smallest;
			index = smallestIndex;
		}
		queue[index] = last;
	}
}
