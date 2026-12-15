/** The record a conversation was read from: its size, and how many turns and entries it holds. */
export interface PreviewRecordReading {
	readonly size: number;
	readonly turns: number;
	readonly entries: number;
}

/** What the page reads of itself while a conversation shows, for the requirements' numbers. */
export interface PreviewReadingsSnapshot {
	/** From choosing a conversation to its first rows on screen; null until they show. */
	readonly firstScreenMs: number | null;
	/** From choosing a conversation to having read all of its record; null until then. */
	readonly fullReadMs: number | null;
	readonly fullReading: boolean;
	readonly record: PreviewRecordReading | null;
	/** Conversation rows drawn now. */
	readonly rows: number;
	/** Elements on the page now. */
	readonly elements: number;
	/** The page's script memory now and at most since the last opening or reset, in bytes; null where the browser gives none. */
	readonly memory: { readonly used: number; readonly peak: number } | null;
	/** Tasks that held the page for more than 50 ms since the last opening or reset. */
	readonly longTasks: number;
	readonly longestTaskMs: number;
	/** From the last click to the screen that followed it. */
	readonly lastClickMs: number | null;
}

/** How often the page counts its rows and elements and reads its memory. */
const SAMPLE_INTERVAL_MS = 1000;
/** How long the page waits for a chosen conversation's first rows before it stops looking. */
const FIRST_SCREEN_WAIT_MS = 60_000;
/** A conversation row with content, which the part still being read is not. */
const CONTENT_ROW = "[data-row-key]:not([data-kind='placeholder'])";

const EMPTY: PreviewReadingsSnapshot = {
	elements: 0,
	firstScreenMs: null,
	fullReadMs: null,
	fullReading: false,
	lastClickMs: null,
	longTasks: 0,
	longestTaskMs: 0,
	memory: null,
	record: null,
	rows: 0,
};

/** The script memory Chromium reports for the page, which other browsers do not give. */
function heapUsed(performance: Performance): number | null {
	const memory: unknown = Reflect.get(performance, 'memory');
	if (typeof memory !== 'object' || memory === null) return null;
	const used: unknown = Reflect.get(memory, 'usedJSHeapSize');
	return typeof used === 'number' ? used : null;
}

function sameSnapshot(one: PreviewReadingsSnapshot, other: PreviewReadingsSnapshot): boolean {
	return (
		one.elements === other.elements &&
		one.firstScreenMs === other.firstScreenMs &&
		one.fullReadMs === other.fullReadMs &&
		one.fullReading === other.fullReading &&
		one.lastClickMs === other.lastClickMs &&
		one.longTasks === other.longTasks &&
		one.longestTaskMs === other.longestTaskMs &&
		one.memory?.used === other.memory?.used &&
		one.memory?.peak === other.memory?.peak &&
		one.record === other.record &&
		one.rows === other.rows
	);
}

/**
 * The page's performance readings: how long a chosen conversation took to show and to read in
 * full, how much the page draws and holds now, and which tasks held it up. They stay on this page.
 */
export class PreviewReadings {
	readonly #view: Window;
	readonly #listeners = new Set<() => void>();
	#snapshot = EMPTY;
	/** When the conversation that shows was chosen. */
	#openedAt: number | null = null;
	#frame: number | null = null;
	#peak = 0;

	constructor(view: Window) {
		this.#view = view;
	}

	readonly snapshot = (): PreviewReadingsSnapshot => this.#snapshot;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Reads the page until the returned function is called. */
	start(): () => void {
		const view = this.#view;
		const stops: (() => void)[] = [];
		if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
			const observer = new PerformanceObserver((list) => {
				let { longestTaskMs, longTasks } = this.#snapshot;
				for (const entry of list.getEntries()) {
					longTasks += 1;
					longestTaskMs = Math.max(longestTaskMs, entry.duration);
				}
				this.#update({ longestTaskMs, longTasks });
			});
			observer.observe({ type: 'longtask' });
			stops.push(() => observer.disconnect());
		}
		// Taken once the frame the click changed is painted, which a timer after the frame follows.
		const onClick = (event: MouseEvent): void => {
			const start = event.timeStamp;
			view.requestAnimationFrame(() => {
				view.setTimeout(() => this.#update({ lastClickMs: view.performance.now() - start }), 0);
			});
		};
		view.addEventListener('click', onClick, { capture: true });
		stops.push(() => view.removeEventListener('click', onClick, { capture: true }));
		const interval = view.setInterval(() => this.#sample(), SAMPLE_INTERVAL_MS);
		stops.push(() => view.clearInterval(interval));
		this.#sample();
		return () => {
			for (const stop of stops) stop();
			this.#stopLooking();
		};
	}

	/** A conversation was chosen: its readings start over, and its first screen is waited for. */
	opening(): void {
		const view = this.#view;
		this.#stopLooking();
		const start = view.performance.now();
		this.#openedAt = start;
		this.#peak = heapUsed(view.performance) ?? 0;
		this.#update({
			firstScreenMs: null,
			fullReadMs: null,
			fullReading: true,
			longestTaskMs: 0,
			longTasks: 0,
			record: null,
		});
		const look = (): void => {
			this.#frame = null;
			if (view.performance.now() - start > FIRST_SCREEN_WAIT_MS) return;
			if (view.document.querySelector(CONTENT_ROW) === null) {
				this.#frame = view.requestAnimationFrame(look);
				return;
			}
			// The rows are in the frame now being drawn, whose painting the timer follows.
			view.setTimeout(() => {
				if (this.#openedAt === start) {
					this.#update({ firstScreenMs: view.performance.now() - start });
				}
			}, 0);
		};
		this.#frame = view.requestAnimationFrame(look);
	}

	/** The whole record of the conversation that shows has been read. */
	read(record: PreviewRecordReading): void {
		const start = this.#openedAt;
		if (start === null) return;
		this.#update({ fullReadMs: this.#view.performance.now() - start, fullReading: false, record });
	}

	/** Reading the record of the conversation chosen failed. */
	failed(): void {
		this.#stopLooking();
		this.#update({ fullReading: false });
	}

	/** Counts long tasks, the peak memory and the last click from now on, to read one action alone. */
	reset(): void {
		this.#peak = heapUsed(this.#view.performance) ?? 0;
		this.#update({ lastClickMs: null, longestTaskMs: 0, longTasks: 0 });
		this.#sample();
	}

	#sample(): void {
		const { document, performance } = this.#view;
		const used = heapUsed(performance);
		if (used !== null) this.#peak = Math.max(this.#peak, used);
		this.#update({
			elements: document.getElementsByTagName('*').length,
			memory: used === null ? null : { peak: this.#peak, used },
			rows: document.querySelectorAll('[data-row-key]').length,
		});
	}

	#stopLooking(): void {
		if (this.#frame !== null) this.#view.cancelAnimationFrame(this.#frame);
		this.#frame = null;
	}

	#update(change: Partial<PreviewReadingsSnapshot>): void {
		const next = { ...this.#snapshot, ...change };
		if (sameSnapshot(next, this.#snapshot)) return;
		this.#snapshot = next;
		for (const listener of this.#listeners) listener();
	}
}
