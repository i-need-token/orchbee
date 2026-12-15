import { z } from 'zod';

import type { WorkbenchLayoutStorage } from './workbench-layout-storage';

const WORKBENCH_FLOATING_AREAS_STORAGE_KEY = 'orchbee:workbench:floating-areas:v1';
/** The most floating windows whose places the device keeps; the least recently raised go first. */
const MAXIMUM_KEPT_FLOATING_AREAS = 64;
// Shares of the terminal area, not pixels, so a window keeps its place as the window resizes.
const ShareSchema = z.number().min(0).max(1);
const StoredFloatingAreaSchema = z.strictObject({
	height: ShareSchema,
	id: z.string().min(1).max(128),
	left: ShareSchema,
	top: ShareSchema,
	width: ShareSchema,
});
const StoredFloatingAreasSchema = z.strictObject({
	areas: z.array(StoredFloatingAreaSchema).max(MAXIMUM_KEPT_FLOATING_AREAS),
});

/** Where a floating window stands over the terminal area, by its Area of Tabs, as shares of that area. */
export type WorkbenchFloatingAreaPlace = z.infer<typeof StoredFloatingAreaSchema>;

/**
 * The places of the floating windows this device last kept, from the lowest to the topmost; empty
 * before any moved or where the record cannot be read.
 */
export function readWorkbenchFloatingAreas(
	storage?: WorkbenchLayoutStorage,
): readonly WorkbenchFloatingAreaPlace[] {
	if (storage === undefined) return [];
	try {
		const serializedValue = storage.getItem(WORKBENCH_FLOATING_AREAS_STORAGE_KEY);
		if (serializedValue === null) return [];
		const result = StoredFloatingAreasSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data.areas : [];
	} catch {
		return [];
	}
}

/** Keeps the floating windows' places, the topmost last; beyond the limit the lowest are dropped. */
export function writeWorkbenchFloatingAreas(
	storage: WorkbenchLayoutStorage | undefined,
	areas: readonly WorkbenchFloatingAreaPlace[],
): void {
	if (storage === undefined) return;
	const result = StoredFloatingAreasSchema.safeParse({
		areas: areas.slice(-MAXIMUM_KEPT_FLOATING_AREAS),
	});
	if (!result.success) return;
	try {
		storage.setItem(WORKBENCH_FLOATING_AREAS_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}
