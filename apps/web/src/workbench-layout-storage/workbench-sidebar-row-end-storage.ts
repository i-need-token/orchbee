import { z } from 'zod';

import type { WorkbenchLayoutStorage } from './workbench-layout-storage';

/**
 * What the Sidebar's rows show at their end on this device. Losing the record only brings back what
 * they show at first; a row's card always tells all of it. The key names the Agent rows, whose choice
 * alone it held at first.
 */
const WORKBENCH_SIDEBAR_ROW_END_STORAGE_KEY = 'orchbee:workbench:agent-row-end:v1';
const StoredSidebarRowEndSchema = z.strictObject({
	/** The mark of the Agent's product. */
	agent: z.boolean(),
	/** The machine the Agent runs on, where that is another than this computer. */
	machine: z.boolean(),
	/** How long the Agent's state has lasted. */
	time: z.boolean(),
	/** The machine a Workspace runs on, where that is another than this computer. */
	workspaceMachine: z.boolean().default(true),
});

/** Which facts of an Agent every Agent row shows at its end, and of a Workspace every Workspace row. */
export type WorkbenchSidebarRowEnd = Readonly<z.output<typeof StoredSidebarRowEndSchema>>;

const DEFAULT_WORKBENCH_SIDEBAR_ROW_END: WorkbenchSidebarRowEnd = {
	agent: false,
	machine: false,
	time: false,
	workspaceMachine: true,
};

/** What a person last chose on this device; nothing where they chose nothing or it cannot be read. */
export function readWorkbenchSidebarRowEnd(
	storage?: WorkbenchLayoutStorage,
): WorkbenchSidebarRowEnd {
	if (storage === undefined) return DEFAULT_WORKBENCH_SIDEBAR_ROW_END;

	try {
		const serializedValue = storage.getItem(WORKBENCH_SIDEBAR_ROW_END_STORAGE_KEY);
		if (serializedValue === null) return DEFAULT_WORKBENCH_SIDEBAR_ROW_END;
		const result = StoredSidebarRowEndSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : DEFAULT_WORKBENCH_SIDEBAR_ROW_END;
	} catch {
		return DEFAULT_WORKBENCH_SIDEBAR_ROW_END;
	}
}

/**
 * Hears what a person chooses in another window of this device. Every window takes the last choice
 * made in any of them, whole, so all show the same.
 */
export function followWorkbenchSidebarRowEnd(
	storage: WorkbenchLayoutStorage | undefined,
	onChange: (rowEnd: WorkbenchSidebarRowEnd) => void,
): () => void {
	if (storage === undefined) return () => undefined;
	const onStorage = ({ key }: StorageEvent): void => {
		// A storage emptied as a whole names no key.
		if (key === null || key === WORKBENCH_SIDEBAR_ROW_END_STORAGE_KEY) {
			onChange(readWorkbenchSidebarRowEnd(storage));
		}
	};
	window.addEventListener('storage', onStorage);
	return () => window.removeEventListener('storage', onStorage);
}

export function writeWorkbenchSidebarRowEnd(
	storage: WorkbenchLayoutStorage | undefined,
	rowEnd: WorkbenchSidebarRowEnd,
): void {
	if (storage === undefined) return;

	try {
		storage.setItem(WORKBENCH_SIDEBAR_ROW_END_STORAGE_KEY, JSON.stringify(rowEnd));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}
