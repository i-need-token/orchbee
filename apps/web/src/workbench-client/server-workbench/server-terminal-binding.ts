import type { WorkbenchSnapshot } from '@orchbee/workbench-client-protocol';

import type { ServerTerminalBinding } from '../server-connection';
import { findServerPresentation, listServerPresentations } from './server-presentation-lookup';

/** The terminal a Presentation is bound to in this snapshot, if it holds one. */
export function findServerTerminalBinding(
	snapshot: WorkbenchSnapshot,
	presentationId: string,
): ServerTerminalBinding | null {
	const binding = findServerPresentation(snapshot, presentationId)?.binding ?? null;
	return binding === null ? null : { sessionId: snapshot.sessionId, ...binding };
}

/** Names one terminal of a session, so a Presentation bound to another one names another. */
export function serverTerminalBindingKey(binding: {
	readonly terminalId: string;
	readonly workerId: string;
}): string {
	return `${binding.workerId}:${binding.terminalId}`;
}

/**
 * Every Presentation in this snapshot, in every Workspace, with the key of the terminal it is bound
 * to, or null where it holds none.
 */
export function listServerTerminalBindings(
	snapshot: WorkbenchSnapshot,
): Map<string, string | null> {
	return new Map(
		listServerPresentations(snapshot).map(({ binding, presentationId }) => [
			presentationId,
			binding === null ? null : serverTerminalBindingKey(binding),
		]),
	);
}
