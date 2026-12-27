import { z } from 'zod';

import type { WorkbenchLayoutStorage } from './workbench-layout-storage';

/**
 * What the Sidebar's Agent rows show at their end on this device. Losing the record only takes that
 * out of the rows again; an Agent's card still tells it.
 */
const WORKBENCH_AGENT_ROW_END_STORAGE_KEY = 'orchbee:workbench:agent-row-end:v1';
const StoredAgentRowEndSchema = z.strictObject({
	/** The mark of the Agent's product. */
	agent: z.boolean(),
	/** The machine the Agent runs on, where that is another than this computer. */
	machine: z.boolean(),
	/** How long the Agent's state has lasted. */
	time: z.boolean(),
});

/** Which facts of an Agent every row shows at its end. */
export type WorkbenchAgentRowEnd = Readonly<z.output<typeof StoredAgentRowEndSchema>>;

const DEFAULT_WORKBENCH_AGENT_ROW_END: WorkbenchAgentRowEnd = {
	agent: false,
	machine: false,
	time: false,
};

/** What a person last chose on this device; nothing where they chose nothing or it cannot be read. */
export function readWorkbenchAgentRowEnd(storage?: WorkbenchLayoutStorage): WorkbenchAgentRowEnd {
	if (storage === undefined) return DEFAULT_WORKBENCH_AGENT_ROW_END;

	try {
		const serializedValue = storage.getItem(WORKBENCH_AGENT_ROW_END_STORAGE_KEY);
		if (serializedValue === null) return DEFAULT_WORKBENCH_AGENT_ROW_END;
		const result = StoredAgentRowEndSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : DEFAULT_WORKBENCH_AGENT_ROW_END;
	} catch {
		return DEFAULT_WORKBENCH_AGENT_ROW_END;
	}
}

/**
 * Hears what a person chooses in another window of this device. Every window takes the last choice
 * made in any of them, whole, so all show the same.
 */
export function followWorkbenchAgentRowEnd(
	storage: WorkbenchLayoutStorage | undefined,
	onChange: (rowEnd: WorkbenchAgentRowEnd) => void,
): () => void {
	if (storage === undefined) return () => undefined;
	const onStorage = ({ key }: StorageEvent): void => {
		// A storage emptied as a whole names no key.
		if (key === null || key === WORKBENCH_AGENT_ROW_END_STORAGE_KEY) {
			onChange(readWorkbenchAgentRowEnd(storage));
		}
	};
	window.addEventListener('storage', onStorage);
	return () => window.removeEventListener('storage', onStorage);
}

export function writeWorkbenchAgentRowEnd(
	storage: WorkbenchLayoutStorage | undefined,
	rowEnd: WorkbenchAgentRowEnd,
): void {
	if (storage === undefined) return;

	try {
		storage.setItem(WORKBENCH_AGENT_ROW_END_STORAGE_KEY, JSON.stringify(rowEnd));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}
