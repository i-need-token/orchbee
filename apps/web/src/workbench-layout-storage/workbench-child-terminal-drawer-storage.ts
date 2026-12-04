import { z } from 'zod';

import type { WorkbenchLayoutStorage } from './workbench-layout-storage';

const WORKBENCH_CHILD_TERMINAL_DRAWER_STORAGE_KEY = 'orchbee:workbench:child-terminal-drawer:v1';
// A share, not pixels: every drawer starts at the same share of its own Panel's terminal area.
const StoredChildTerminalDrawerSchema = z.strictObject({
	start: z.number().min(0).max(1),
});

/**
 * Where every child terminal drawer starts below the top of its Panel's terminal area, as a share of
 * that area, as this device last kept it; null before a person has moved a drawer's top edge.
 */
export function readWorkbenchChildTerminalDrawerStart(
	storage?: WorkbenchLayoutStorage,
): number | null {
	if (storage === undefined) return null;

	try {
		const serializedValue = storage.getItem(WORKBENCH_CHILD_TERMINAL_DRAWER_STORAGE_KEY);
		if (serializedValue === null) return null;
		const result = StoredChildTerminalDrawerSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data.start : null;
	} catch {
		return null;
	}
}

/** Keeps where a moved top edge settled; a share the record cannot hold leaves it as it was. */
export function writeWorkbenchChildTerminalDrawerStart(
	storage: WorkbenchLayoutStorage | undefined,
	start: number,
): void {
	if (storage === undefined) return;
	const result = StoredChildTerminalDrawerSchema.safeParse({ start });
	if (!result.success) return;

	try {
		storage.setItem(WORKBENCH_CHILD_TERMINAL_DRAWER_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}
