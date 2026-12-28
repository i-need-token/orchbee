import { z } from 'zod';

import type { WorkbenchLayoutStorage } from './workbench-layout-storage';

/**
 * How the status lines that Agents draw show in their conversations on this device. Losing the record
 * only shows them whole again.
 */
const WORKBENCH_AGENT_STATUS_LINE_STORAGE_KEY = 'orchbee:workbench:agent-status-line:v1';
const StoredAgentStatusLineSchema = z.strictObject({
	/** Whether one of several lines shows only the first. */
	folded: z.boolean(),
	hidden: z.boolean(),
});

export type WorkbenchAgentStatusLine = Readonly<z.output<typeof StoredAgentStatusLineSchema>>;

const DEFAULT_WORKBENCH_AGENT_STATUS_LINE: WorkbenchAgentStatusLine = {
	folded: false,
	hidden: false,
};

/** What a person last chose on this device; all of every line where they chose nothing. */
export function readWorkbenchAgentStatusLine(
	storage?: WorkbenchLayoutStorage,
): WorkbenchAgentStatusLine {
	if (storage === undefined) return DEFAULT_WORKBENCH_AGENT_STATUS_LINE;

	try {
		const serializedValue = storage.getItem(WORKBENCH_AGENT_STATUS_LINE_STORAGE_KEY);
		if (serializedValue === null) return DEFAULT_WORKBENCH_AGENT_STATUS_LINE;
		const result = StoredAgentStatusLineSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : DEFAULT_WORKBENCH_AGENT_STATUS_LINE;
	} catch {
		return DEFAULT_WORKBENCH_AGENT_STATUS_LINE;
	}
}

/**
 * Hears what a person chooses in another window of this device. Every window takes the last choice
 * made in any of them, whole, so all show the same.
 */
export function followWorkbenchAgentStatusLine(
	storage: WorkbenchLayoutStorage | undefined,
	onChange: (statusLine: WorkbenchAgentStatusLine) => void,
): () => void {
	if (storage === undefined) return () => undefined;
	const onStorage = ({ key }: StorageEvent): void => {
		// A storage emptied as a whole names no key.
		if (key === null || key === WORKBENCH_AGENT_STATUS_LINE_STORAGE_KEY) {
			onChange(readWorkbenchAgentStatusLine(storage));
		}
	};
	window.addEventListener('storage', onStorage);
	return () => window.removeEventListener('storage', onStorage);
}

export function writeWorkbenchAgentStatusLine(
	storage: WorkbenchLayoutStorage | undefined,
	statusLine: WorkbenchAgentStatusLine,
): void {
	if (storage === undefined) return;

	try {
		storage.setItem(WORKBENCH_AGENT_STATUS_LINE_STORAGE_KEY, JSON.stringify(statusLine));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}
