import { z } from 'zod';

import type { WorkbenchLayoutStorage } from './workbench-layout-storage';

const WORKBENCH_AGENT_PANEL_VIEW_STORAGE_KEY = 'orchbee:workbench:agent-panel-view:v1';
const StoredAgentPanelViewSchema = z.strictObject({
	view: z.enum(['conversation', 'terminal']),
});

/** What a Panel running an Agent shows: the Agent's conversation, or its terminal. */
export type WorkbenchAgentPanelView = z.output<typeof StoredAgentPanelViewSchema>['view'];

/**
 * What a Panel running an Agent shows first on this device, as a person last switched one; null
 * before anyone has switched one here.
 */
export function readWorkbenchAgentPanelView(
	storage?: WorkbenchLayoutStorage,
): WorkbenchAgentPanelView | null {
	if (storage === undefined) return null;

	try {
		const serializedValue = storage.getItem(WORKBENCH_AGENT_PANEL_VIEW_STORAGE_KEY);
		if (serializedValue === null) return null;
		const result = StoredAgentPanelViewSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data.view : null;
	} catch {
		return null;
	}
}

/** Keeps what a person switched a Panel to, which Panels then show first on this device. */
export function writeWorkbenchAgentPanelView(
	storage: WorkbenchLayoutStorage | undefined,
	view: WorkbenchAgentPanelView,
): void {
	if (storage === undefined) return;
	const result = StoredAgentPanelViewSchema.safeParse({ view });
	if (!result.success) return;

	try {
		storage.setItem(WORKBENCH_AGENT_PANEL_VIEW_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}
