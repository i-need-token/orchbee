import type { TimelineItem, TimelineLoad, TimelinePage } from '../types/timeline';

/** What has loaded of one source's timeline, newest first, as VS Code's timeline aggregate. */
export class TimelinePages {
	/** Whether the source changed since, so the items load again before they show. */
	stale = false;
	#items: readonly TimelineItem[];
	#next: TimelineLoad | null;

	constructor(page: TimelinePage) {
		this.#items = sorted(page.items);
		this.#next = page.next;
	}

	get items(): readonly TimelineItem[] {
		return this.#items;
	}

	/** Loads the items after these; null when there are none. */
	get next(): TimelineLoad | null {
		return this.#next;
	}

	/** Adds the page after these items; false when it brought nothing. */
	add(page: TimelinePage): boolean {
		this.#next = page.next;
		if (page.items.length === 0) return false;
		const ids = new Set(page.items.map(({ id }) => id));
		this.#items = sorted([...this.#items.filter(({ id }) => !ids.has(id)), ...page.items]);
		return true;
	}
}

function sorted(items: readonly TimelineItem[]): readonly TimelineItem[] {
	return [...items].sort((one, other) => other.timestamp - one.timestamp);
}
