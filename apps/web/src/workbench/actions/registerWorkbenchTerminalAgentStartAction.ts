import {
	defineAction,
	type ActionDisposable,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchMessages } from '@orchbee/i18n';

import type { WorkbenchAgentCatalogSource } from '../types/workbench-agent-start';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	workbenchTerminalAgentStartInput,
} from './workbench-action-ids';

interface RegisterWorkbenchTerminalAgentStartActionOptions {
	/** The Agents of the machine a terminal runs on; undefined where the Session does not tell them. */
	readonly agentCatalogOf: (presentationId: string) => WorkbenchAgentCatalogSource | undefined;
	readonly scope: ActionScope;
	readonly startAgentInTerminal: NonNullable<WorkbenchAuthority['startAgentInTerminal']>;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

/**
 * Start Agent in this terminal: asks the Session to start an Agent in a terminal that already runs,
 * so nobody has to remember the Agent's command or open a new Tab for it. The Session types the
 * start, with the person's launch settings, at an idle prompt of the terminal's shell and never into
 * a running program. It answers once it took the start, so a start it did not take fails here; one it
 * took that then typed nothing, or whose Agent did not run, says why in the notice every Agent
 * start's failure shows. Hidden while the Session starts no Agent on the terminal's machine.
 */
export function registerWorkbenchTerminalAgentStartAction({
	agentCatalogOf,
	scope,
	startAgentInTerminal,
	typedRuntime,
}: RegisterWorkbenchTerminalAgentStartActionOptions): ActionDisposable {
	return typedRuntime.register(
		scope,
		defineAction({
			category: { id: 'terminal', title: workbenchMessages.actionCategoryTerminal },
			execution: {
				// One start at a time for a terminal: its shell has one prompt to take a line.
				concurrency: 'reject-duplicate',
				concurrencyKey: (input) => `agent-start-in-terminal:${input.presentationId}`,
				mode: 'foreground',
			},
			getAvailability: (_context, { presentationId }) =>
				agentCatalogOf(presentationId)?.getSnapshot()?.startable === true
					? { kind: 'enabled' }
					: { kind: 'hidden' },
			handler: {
				execute: async (context, { presentationId, providerId }) => {
					if (context.signal.aborted) return { kind: 'cancelled' };
					// The request is the commit: the Session may take the start although its answer is lost.
					context.markCommitted();
					return (await startAgentInTerminal(presentationId, providerId))
						? { kind: 'completed' }
						: { failure: { code: 'agent-start-not-taken' }, kind: 'failed' };
				},
			},
			id: WORKBENCH_ACTION_IDS.startAgentInTerminal,
			input: workbenchTerminalAgentStartInput,
			title: workbenchMessages.panelStartAgentInTerminal,
		}),
	);
}
