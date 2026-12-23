import { z } from 'zod';

import type { WorkbenchLayoutStorage } from './workbench-layout-storage';

/**
 * What each Panel that shows an Agent shows again on this device once its window opens anew: the
 * Agent, whether the Panel showed its conversation or its terminal, and the ID of the conversation it
 * was in last, never anything said there. An entry names its Session, outside which a Presentation's
 * ID is not unique. Losing the record only has such a Panel show what the device's next one does.
 */
const WORKBENCH_AGENT_PANELS_STORAGE_KEY = 'orchbee:workbench:agent-panels:v1';
/** The Panels the record keeps, most recently changed first; an entry takes under 350 characters. */
const MAXIMUM_STORED_PANELS = 200;

const StoredAgentPanelsSchema = z.strictObject({
	panels: z
		.array(
			z.strictObject({
				agent: z.enum(['antigravity', 'claude-code', 'codex']),
				conversationId: z
					.string()
					.regex(/^[0-9A-Za-z_-]{1,128}$/u)
					.nullable(),
				presentationId: z.string().regex(/^[0-9a-f]{32}$/u),
				session: z.string().regex(/^[a-z0-9._-]{1,64}$/u),
				view: z.enum(['conversation', 'terminal']),
			}),
		)
		.max(MAXIMUM_STORED_PANELS),
});

type StoredAgentPanel = z.output<typeof StoredAgentPanelsSchema>['panels'][number];

/** What this device keeps of one Panel that shows an Agent, under its main Presentation. */
export type WorkbenchAgentPanelRecord = Omit<StoredAgentPanel, 'presentationId' | 'session'>;

function readStored(storage: WorkbenchLayoutStorage): readonly StoredAgentPanel[] {
	try {
		const serializedValue = storage.getItem(WORKBENCH_AGENT_PANELS_STORAGE_KEY);
		if (serializedValue === null) return [];
		const result = StoredAgentPanelsSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data.panels : [];
	} catch {
		return [];
	}
}

function writeStored(storage: WorkbenchLayoutStorage, panels: readonly StoredAgentPanel[]): void {
	const result = StoredAgentPanelsSchema.safeParse({
		panels: panels.slice(0, MAXIMUM_STORED_PANELS),
	});
	if (!result.success) return;
	try {
		storage.setItem(WORKBENCH_AGENT_PANELS_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}

/** What this device keeps of the Panels of `session`, by their main Presentations. */
export function readWorkbenchAgentPanels(
	storage: WorkbenchLayoutStorage | undefined,
	session: string,
): ReadonlyMap<string, WorkbenchAgentPanelRecord> {
	if (storage === undefined) return new Map();
	return new Map(
		readStored(storage)
			.filter((entry) => entry.session === session)
			.map(({ agent, conversationId, presentationId, view }) => [
				presentationId,
				{ agent, conversationId, view },
			]),
	);
}

/** Keeps what one Panel of `session` shows now as the most recently changed, or forgets it for null. */
export function writeWorkbenchAgentPanel(
	storage: WorkbenchLayoutStorage | undefined,
	session: string,
	presentationId: string,
	panel: WorkbenchAgentPanelRecord | null,
): void {
	if (storage === undefined) return;
	const others = readStored(storage).filter(
		(entry) => entry.session !== session || entry.presentationId !== presentationId,
	);
	writeStored(
		storage,
		panel === null ? others : [{ ...panel, presentationId, session }, ...others],
	);
}

/** Forgets every Panel of a Session that is gone, as one made again by its name starts anew. */
export function forgetWorkbenchAgentPanels(
	storage: WorkbenchLayoutStorage | undefined,
	session: string,
): void {
	if (storage === undefined) return;
	const stored = readStored(storage);
	const kept = stored.filter((entry) => entry.session !== session);
	if (kept.length < stored.length) writeStored(storage, kept);
}
