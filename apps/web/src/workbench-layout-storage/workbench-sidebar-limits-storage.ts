import { z } from 'zod';

import type { WorkbenchLayoutStorage } from './workbench-layout-storage';

/**
 * Which accounts the Sidebar shows the limits of on this device. Losing the record only brings back
 * those it shows by itself; the list of all of them always holds the others.
 */
const WORKBENCH_SIDEBAR_LIMITS_STORAGE_KEY = 'orchbee:workbench:sidebar-limits:v1';
/** More accounts than anybody keeps on their machines; a longer record is of no use. */
const ACCOUNTS_MAX = 512;
const KeysSchema = z.array(z.string()).max(ACCOUNTS_MAX).readonly();
const StoredSidebarLimitsSchema = z.strictObject({
	hidden: KeysSchema,
	off: z.boolean(),
	shown: KeysSchema,
});

/**
 * Whether the Sidebar shows no limits at all, and the accounts a person had it show and hide, by their
 * keys; it decides on any other.
 */
export type WorkbenchSidebarLimits = Readonly<z.output<typeof StoredSidebarLimitsSchema>>;

const DEFAULT_WORKBENCH_SIDEBAR_LIMITS: WorkbenchSidebarLimits = {
	hidden: [],
	off: false,
	shown: [],
};

/** What a person last chose on this device; nothing where they chose nothing or it cannot be read. */
export function readWorkbenchSidebarLimits(
	storage?: WorkbenchLayoutStorage,
): WorkbenchSidebarLimits {
	if (storage === undefined) return DEFAULT_WORKBENCH_SIDEBAR_LIMITS;

	try {
		const serializedValue = storage.getItem(WORKBENCH_SIDEBAR_LIMITS_STORAGE_KEY);
		if (serializedValue === null) return DEFAULT_WORKBENCH_SIDEBAR_LIMITS;
		const result = StoredSidebarLimitsSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : DEFAULT_WORKBENCH_SIDEBAR_LIMITS;
	} catch {
		return DEFAULT_WORKBENCH_SIDEBAR_LIMITS;
	}
}

/** Hears what a person chooses in another window of this device, so that all show the same. */
export function followWorkbenchSidebarLimits(
	storage: WorkbenchLayoutStorage | undefined,
	onChange: (limits: WorkbenchSidebarLimits) => void,
): () => void {
	if (storage === undefined) return () => undefined;
	const onStorage = ({ key }: StorageEvent): void => {
		// A storage emptied as a whole names no key.
		if (key === null || key === WORKBENCH_SIDEBAR_LIMITS_STORAGE_KEY) {
			onChange(readWorkbenchSidebarLimits(storage));
		}
	};
	window.addEventListener('storage', onStorage);
	return () => window.removeEventListener('storage', onStorage);
}

export function writeWorkbenchSidebarLimits(
	storage: WorkbenchLayoutStorage | undefined,
	limits: WorkbenchSidebarLimits,
): void {
	if (storage === undefined) return;

	try {
		storage.setItem(WORKBENCH_SIDEBAR_LIMITS_STORAGE_KEY, JSON.stringify(limits));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}
