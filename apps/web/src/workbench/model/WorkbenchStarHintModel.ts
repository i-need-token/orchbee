import type { WorkbenchStarHintRecord } from '../types/workbench-star-hint';

/** How long the window runs before the hint may show: whoever just opened it came to do something. */
const SETTLING_MILLISECONDS = 3 * 60_000;
/** How often a shown hint looks whether its day has ended. */
const DAY_CHECK_MILLISECONDS = 60_000;

/**
 * The one-time hint that asks for a star on GitHub, as this window shows it. The person's first use
 * of each day is counted in the record this computer's Clients share; once that says the hint is due,
 * the window that claims it shows it until the person closes or follows it, or the day ends.
 */
export class WorkbenchStarHintModel {
	/** The day last counted, as the local calendar names it. */
	#day: string | null = null;
	#dayCheck: ReturnType<typeof setInterval> | undefined;
	#due = false;
	readonly #earliest = performance.now() + SETTLING_MILLISECONDS;
	readonly #listeners = new Set<() => void>();
	/** Whether the person opened the page or the window ended, after which nothing shows. */
	#over = false;
	readonly #record: WorkbenchStarHintRecord;
	#shown = false;

	constructor(record: WorkbenchStarHintRecord) {
		this.#record = record;
	}

	readonly getSnapshot = (): boolean => this.#shown;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** The person typed or clicked in the window. */
	readonly recordUse = (): void => {
		const today = localDay();
		if (this.#over || this.#day === today) return;
		this.#day = today;
		this.close();
		void this.#record.count().then((due) => {
			this.#due = due && !this.#over;
		});
	};

	/** The window has room for the hint now: claims and shows it once it is due. */
	readonly offer = (): void => {
		if (!this.#due || performance.now() < this.#earliest) return;
		this.#due = false;
		void this.#record.claim().then((won) => {
			if (won && !this.#over) this.#show(true);
		});
	};

	readonly close = (): void => this.#show(false);

	/** The person opened the page by any route, so the hint has nothing to add, now or later. */
	readonly follow = (): void => {
		if (this.#over) return;
		this.dispose();
		void this.#record.claim();
	};

	dispose(): void {
		this.#over = true;
		this.#due = false;
		this.close();
	}

	#show(shown: boolean): void {
		if (this.#shown === shown) return;
		this.#shown = shown;
		clearInterval(this.#dayCheck);
		if (shown) {
			this.#dayCheck = setInterval(() => {
				if (this.#day !== localDay()) this.close();
			}, DAY_CHECK_MILLISECONDS);
		}
		for (const listener of this.#listeners) listener();
	}
}

function localDay(): string {
	return new Date().toDateString();
}
