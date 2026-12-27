import { z } from 'zod';

import { DEFAULT_GRAPH_COLUMNS, type GraphColumns } from './graph-columns';
import type { GraphViewStorage } from './graph-view-storage';

/**
 * Which columns a person left on beside the message, kept on this device for every repository. It is
 * a record of its own: the one that keeps how graphs are shown was released with the shape it has.
 */
const GRAPH_COLUMNS_STORAGE_KEY = 'orchbee:git-graph:columns:v1';

const StoredGraphColumnsSchema = z.strictObject({
	author: z.boolean(),
	commit: z.boolean(),
	date: z.boolean(),
});

/** The columns left on last, whichever repository a graph showed; all of them where none is kept. */
export function readGraphColumns(storage: GraphViewStorage | undefined): GraphColumns {
	try {
		const serializedValue = storage?.getItem(GRAPH_COLUMNS_STORAGE_KEY) ?? null;
		if (serializedValue === null) return DEFAULT_GRAPH_COLUMNS;
		const result = StoredGraphColumnsSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : DEFAULT_GRAPH_COLUMNS;
	} catch {
		return DEFAULT_GRAPH_COLUMNS;
	}
}

/** Keeps what one graph changed, beside what the others that are open did. */
export function writeGraphColumns(
	storage: GraphViewStorage | undefined,
	change: Partial<GraphColumns>,
): void {
	if (storage === undefined) return;
	const result = StoredGraphColumnsSchema.safeParse({ ...readGraphColumns(storage), ...change });
	if (!result.success) return;
	try {
		storage.setItem(GRAPH_COLUMNS_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local view memory is best effort and must not block the interface.
	}
}
