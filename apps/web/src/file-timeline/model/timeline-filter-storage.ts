import { z } from 'zod';

/** Where the timeline's filter is saved between runs. */
export type TimelineFilterStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** The sources the filter leaves out, which every Workspace shares. */
const EXCLUDED_SOURCES_KEY = 'orchbee:file-timeline:excluded-sources:v1';

const StoredExcludedSourcesSchema = z.strictObject({
	excluded: z.array(z.string().min(1).max(64)).max(16),
});

/** The sources the person filtered out; none where nothing valid is saved. */
export function readExcludedTimelineSources(
	storage: TimelineFilterStorage | undefined,
): ReadonlySet<string> {
	try {
		const saved = storage?.getItem(EXCLUDED_SOURCES_KEY) ?? null;
		if (saved === null) return new Set();
		const parsed = StoredExcludedSourcesSchema.safeParse(JSON.parse(saved));
		return new Set(parsed.success ? parsed.data.excluded : []);
	} catch {
		return new Set();
	}
}

/** Saves the filter once the person changed it. */
export function writeExcludedTimelineSources(
	storage: TimelineFilterStorage | undefined,
	excluded: ReadonlySet<string>,
): void {
	try {
		storage?.setItem(EXCLUDED_SOURCES_KEY, JSON.stringify({ excluded: [...excluded].sort() }));
	} catch {
		// The filter still holds for this run.
	}
}
