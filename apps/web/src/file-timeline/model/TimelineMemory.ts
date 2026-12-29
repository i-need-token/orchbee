import type { VirtualTreeModel } from '../../virtual-tree';
import type { TimelineTarget } from '../types/timeline';
import { timelineTargetKey } from './timeline-target';
import type { TimelinePages } from './TimelinePages';

/** What was read of a timeline as it was left, and where its list was. */
interface TimelineLeft {
	/** How many items showed at most. */
	readonly maximum: number;
	/** Each source's loaded items, in the order the sources loaded. */
	readonly pages: ReadonlyMap<string, TimelinePages>;
	readonly view: ReturnType<VirtualTreeModel<string, unknown>['viewState']>;
}

/** Timelines that stay for the way back, the one left longest ago going first. */
const MOST_TIMELINES = 5;
/** Items those may hold together, of about a kilobyte each. */
const MOST_ITEMS = 500;

/** The timelines left last, each with what was read of it. */
class TimelinesLeft {
	/** By the target, the one left longest ago first. */
	readonly #left = new Map<string, TimelineLeft>();

	/** Hands out what was read of a target; null for nothing. */
	take(target: TimelineTarget): TimelineLeft | null {
		const key = timelineTargetKey(target);
		const left = this.#left.get(key) ?? null;
		this.#left.delete(key);
		return left;
	}

	keep(target: TimelineTarget, left: TimelineLeft): void {
		const key = timelineTargetKey(target);
		this.#left.delete(key);
		this.#left.set(key, left);
		let timelines = 0;
		let items = 0;
		for (const [kept, { pages }] of [...this.#left].reverse()) {
			let size = 0;
			for (const { items: read } of pages.values()) size += read.length;
			if (timelines === MOST_TIMELINES || items + size > MOST_ITEMS) {
				this.#left.delete(kept);
				continue;
			}
			timelines += 1;
			items += size;
		}
	}
}

/** What the timeline of a session's files keeps while no view shows it. */
export class TimelineMemory {
	/**
	 * The timelines left last. One that shows meanwhile goes on with those it started with, so that
	 * what it read before the files moved is not kept for after.
	 */
	left = new TimelinesLeft();
	/** The timeline pinned; null while it follows the active tab. */
	pinned: TimelineTarget | null = null;

	/** Forgets what was read, as the files are in another folder now. */
	forget(): void {
		this.left = new TimelinesLeft();
	}
}
