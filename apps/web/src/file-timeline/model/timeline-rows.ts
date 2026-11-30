import type { TimelineItem } from '../types/timeline';
import { sameTimelineTime, timelineTime, type TimelineTime } from './timeline-time';
import type { TimelinePages } from './TimelinePages';

export interface TimelineItemRow {
	/** Whether the row above reads the same time, which then shows only while the row stands out. */
	readonly hideTime: boolean;
	readonly item: TimelineItem;
	readonly key: string;
	readonly kind: 'item';
	readonly source: string;
	readonly time: TimelineTime;
}

/** The last row while there is more, which loads it as it shows. */
export interface TimelineMoreRow {
	readonly key: 'more';
	readonly kind: 'more';
	readonly loading: boolean;
}

export type TimelineRow = TimelineItemRow | TimelineMoreRow;

interface TimelineRowsOptions {
	/** The sources the filter leaves out. */
	readonly excluded: ReadonlySet<string>;
	/** Whether a request runs. */
	readonly loading: boolean;
	/** How many items show at most. */
	readonly maximum: number;
	readonly now: number;
	/** Each source's loaded items, in the order the sources loaded. */
	readonly pages: ReadonlyMap<string, TimelinePages>;
}

export interface TimelineRows {
	/** How many items show. */
	readonly count: number;
	readonly rows: readonly TimelineRow[];
}

interface Candidate {
	readonly items: readonly TimelineItem[];
	index: number;
	readonly source: string;
}

/** The key of an item's row, by which the item's source renames it there. */
export function timelineItemKey(source: string, id: string): string {
	return `${source}:${id}`;
}

/** The candidate whose next item is the newest; the later source's where two are as new. */
function newest(candidates: readonly Candidate[]): Candidate | null {
	let found: Candidate | null = null;
	let timestamp = 0;
	for (const candidate of candidates) {
		const item = candidate.items[candidate.index];
		if (item === undefined || (found !== null && item.timestamp < timestamp)) continue;
		found = candidate;
		({ timestamp } = item);
	}
	return found;
}

/**
 * The rows of a timeline, newest first, as VS Code's merges its sources: while a source has more to
 * load, nothing older than what it loaded shows, since what comes could belong above it.
 */
export function timelineRows({
	excluded,
	loading,
	maximum,
	now,
	pages,
}: TimelineRowsOptions): TimelineRows {
	const candidates: Candidate[] = [];
	let more = false;
	let end = Number.NEGATIVE_INFINITY;
	for (const [source, { items, next, stale }] of pages) {
		if (excluded.has(source) || (stale && pages.size > 1)) continue;
		candidates.push({ index: 0, items, source });
		if (next === null) continue;
		more = true;
		const last = items[Math.min(maximum, items.length - 1)];
		if (pages.size > 1 && last !== undefined) end = Math.max(end, last.timestamp);
	}
	const rows: TimelineRow[] = [];
	let previous: TimelineTime | null = null;
	for (;;) {
		const candidate = newest(candidates);
		const item = candidate?.items[candidate.index];
		if (candidate === null || item === undefined || item.timestamp < end) break;
		if (rows.length === maximum) {
			more = true;
			break;
		}
		candidate.index += 1;
		const time = timelineTime(item.timestamp, now);
		rows.push({
			hideTime: previous !== null && sameTimelineTime(previous, time),
			item,
			key: timelineItemKey(candidate.source, item.id),
			kind: 'item',
			source: candidate.source,
			time,
		});
		previous = time;
	}
	const count = rows.length;
	if (count > 0 && (more || loading)) rows.push({ key: 'more', kind: 'more', loading });
	return { count, rows };
}
