import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { WorkbenchNamedTerminal } from '../../../model/nameWorkbenchTerminals';

/** A terminal as the page's rows name it. */
export interface PageTerminal {
	/** The Agent it runs, by its provider; null for none. */
	readonly agent: string | null;
	readonly name: string;
	readonly presentationId: TerminalPresentationId;
	readonly workspaceId: string;
	readonly workspaceName: string;
}

/** Every terminal by its Presentation, in the sidebar's order. */
export function pageTerminals(
	named: readonly WorkbenchNamedTerminal[],
): ReadonlyMap<string, PageTerminal> {
	return new Map(
		named.map(({ agent, destination, name }) => {
			const { presentationId, workspaceId, workspaceName } = destination;
			return [
				presentationId,
				{
					agent: agent?.providerId ?? null,
					name,
					presentationId,
					workspaceId,
					workspaceName,
				},
			] as const;
		}),
	);
}
