import { z } from 'zod';

import type { WorkbenchLayoutStorage } from './workbench-layout-storage';

/**
 * Which accounts the rail shows the limits of on this device, and in which order. Losing the record
 * only brings back those it shows by itself; the list of all of them always holds the others.
 */
const WORKBENCH_SHOWN_LIMITS_STORAGE_KEY = 'orchbee:workbench:shown-limits:v1';
/** More accounts than anybody keeps on their machines; a longer record is of no use. */
const ACCOUNTS_MAX = 512;
/**
 * What stands among the keys of accounts for the one ring of all those whose limits nobody was told.
 * No account goes by it, as each of their keys has a space.
 */
export const UNTOLD_LIMITS_KEY = 'untold';
const KeysSchema = z.array(z.string()).max(ACCOUNTS_MAX).readonly();
const StoredShownLimitsSchema = z.strictObject({
	hidden: KeysSchema,
	off: z.boolean(),
	order: KeysSchema,
	shown: KeysSchema,
});

/**
 * Whether the rail shows no limits at all, the accounts a person had it show and hide, by their keys,
 * and the order they put them in, the hidden ones included. The rail decides on any other.
 */
export type WorkbenchShownLimits = Readonly<z.output<typeof StoredShownLimitsSchema>>;

const DEFAULT_WORKBENCH_SHOWN_LIMITS: WorkbenchShownLimits = {
	hidden: [],
	off: false,
	order: [],
	shown: [],
};

/** What a person last chose on this device; nothing where they chose nothing or it cannot be read. */
export function readWorkbenchShownLimits(storage?: WorkbenchLayoutStorage): WorkbenchShownLimits {
	if (storage === undefined) return DEFAULT_WORKBENCH_SHOWN_LIMITS;

	try {
		const serializedValue = storage.getItem(WORKBENCH_SHOWN_LIMITS_STORAGE_KEY);
		if (serializedValue === null) return DEFAULT_WORKBENCH_SHOWN_LIMITS;
		const result = StoredShownLimitsSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : DEFAULT_WORKBENCH_SHOWN_LIMITS;
	} catch {
		return DEFAULT_WORKBENCH_SHOWN_LIMITS;
	}
}

/** Hears what a person chooses in another window of this device, so that all show the same. */
export function followWorkbenchShownLimits(
	storage: WorkbenchLayoutStorage | undefined,
	onChange: (limits: WorkbenchShownLimits) => void,
): () => void {
	if (storage === undefined) return () => undefined;
	const onStorage = ({ key }: StorageEvent): void => {
		// A storage emptied as a whole names no key.
		if (key === null || key === WORKBENCH_SHOWN_LIMITS_STORAGE_KEY) {
			onChange(readWorkbenchShownLimits(storage));
		}
	};
	window.addEventListener('storage', onStorage);
	return () => window.removeEventListener('storage', onStorage);
}

export function writeWorkbenchShownLimits(
	storage: WorkbenchLayoutStorage | undefined,
	limits: WorkbenchShownLimits,
): void {
	if (storage === undefined) return;

	try {
		storage.setItem(WORKBENCH_SHOWN_LIMITS_STORAGE_KEY, JSON.stringify(limits));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}
