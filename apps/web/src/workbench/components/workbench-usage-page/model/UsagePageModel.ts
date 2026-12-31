import type { UsagePageSource } from '../../../types/workbench-usage-page';
import type { UsageSpan } from './usage-clock';
import { accountOf, type UsagePlace, type UsageTime, usualPlace } from './usage-range';
import type { UsageDimension } from './usage-table';
import type { UsageMetric, UsageSplit } from './usage-view';
import { UsageReports } from './UsageReports';
import { UsageTitles } from './UsageTitles';

/** What the person chose to see. */
export interface UsageChoice extends UsagePlace {
	/** The number that the chart and the list show. */
	readonly metric: UsageMetric;
	/** What tells most of what was used, so that the page opens with it; null until that is known. */
	readonly own: 'agent' | 'model' | null;
	/** What the person divided the chart by; null for what the page opened with. */
	readonly split: UsageSplit | null;
}

const FIRST_CHOICE: UsageChoice = {
	before: null,
	filters: {},
	metric: 'tokens',
	own: null,
	split: null,
	time: { back: 0, kind: 'preset', preset: 'thirty-days' },
};

/**
 * One page as this window shows it. It stays while the page moves between the floating window, a Tab
 * and a Panel, so a page that comes back shows what it showed.
 */
export class UsagePageModel {
	static readonly #models = new WeakMap<UsagePageSource, UsagePageModel>();

	readonly reports: UsageReports;
	readonly titles: UsageTitles;
	readonly #listeners = new Set<() => void>();
	#choice = FIRST_CHOICE;

	private constructor(source: UsagePageSource) {
		this.reports = new UsageReports(source);
		this.titles = new UsageTitles(source);
	}

	/** The model of the page that `source` belongs to, which is one object while the page is there. */
	static of(source: UsagePageSource): UsagePageModel {
		const known = this.#models.get(source);
		if (known !== undefined) return known;
		const model = new UsagePageModel(source);
		this.#models.set(source, model);
		return model;
	}

	readonly getSnapshot = (): UsageChoice => this.#choice;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	show(time: UsageTime): void {
		const choice = this.#choice;
		const account = accountOf(time);
		// All that an account did counts towards its allowance, whatever was chosen for the others.
		const apart = account !== null && account !== accountOf(choice.time);
		this.#put({
			...choice,
			before: placeBefore(time, choice),
			filters: apart ? {} : choice.filters,
			time,
		});
	}

	/** Shows a time of the person's own, of the account that is shown alone while one is. */
	pick(span: UsageSpan): void {
		this.show({ account: accountOf(this.#choice.time), kind: 'picked', ...span });
	}

	/** Goes back from a cycle or from a time of the person's own to what was shown before. */
	leave(): void {
		const { before, filters, time } = this.#choice;
		if (before === null) return;
		const same = accountOf(time) === accountOf(before.time);
		this.#put({ ...this.#choice, ...before, filters: same ? filters : before.filters });
	}

	count(metric: UsageMetric): void {
		this.#put({ ...this.#choice, metric });
	}

	/** Holds what the page opens with, so that no later report turns it over while a person reads. */
	settle(own: 'agent' | 'model'): void {
		if (this.#choice.own === null) this.#put({ ...this.#choice, own });
	}

	divide(split: UsageSplit): void {
		this.#put({ ...this.#choice, split });
	}

	/** Counts a member of `dimension` that was not counted, or leaves it out again. */
	toggle(dimension: UsageDimension, key: string): void {
		const { filters } = this.#choice;
		const keys = new Set(filters[dimension]);
		if (!keys.delete(key)) keys.add(key);
		// With none chosen, all are counted.
		if (keys.size === 0) this.widen(dimension);
		else this.#put({ ...this.#choice, filters: { ...filters, [dimension]: keys } });
	}

	/** Counts one member of `dimension` alone. */
	only(dimension: UsageDimension, key: string): void {
		const { filters } = this.#choice;
		this.#put({ ...this.#choice, filters: { ...filters, [dimension]: new Set([key]) } });
	}

	/** Counts all members of `dimension` again, or everything where none is named. */
	widen(dimension?: UsageDimension): void {
		const filters = { ...this.#choice.filters };
		if (dimension !== undefined) delete filters[dimension];
		this.#put({ ...this.#choice, filters: dimension === undefined ? {} : filters });
	}

	#put(choice: UsageChoice): void {
		this.#choice = choice;
		for (const listener of this.#listeners) listener();
	}
}

/** Where the page goes back to from `time`, which follows `shown`; null where it stays. */
function placeBefore(time: UsageTime, shown: UsagePlace): UsagePlace | null {
	if (time.kind === 'preset') return null;
	// One pick after another, or one cycle, takes the place of the last.
	if (time.kind === shown.time.kind) return shown.before;
	const { before, filters, time: last } = time.kind === 'picked' ? shown : usualPlace(shown);
	return { before, filters, time: last };
}
