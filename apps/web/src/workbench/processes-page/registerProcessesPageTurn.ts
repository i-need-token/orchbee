import {
	defineAction,
	type ActionDisposable,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { processesPageMessages } from '@orchbee/i18n';

import {
	WORKBENCH_ACTION_IDS,
	workbenchProcessesPageTurnInput,
	type WorkbenchActionCatalog,
} from '../actions/workbench-action-ids';
import type { WorkbenchProcesses } from '../types/workbench-processes';

interface RegisterProcessesPageTurnOptions {
	readonly processes: WorkbenchProcesses;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

/** Turning the page of ports and processes to its other category. */
export function registerProcessesPageTurn({
	processes,
	scope,
	typedRuntime,
}: RegisterProcessesPageTurnOptions): ActionDisposable {
	return typedRuntime.register(
		scope,
		defineAction({
			category: { id: 'processes-page', title: processesPageMessages.title },
			execution: {
				concurrency: 'replace-latest',
				concurrencyKey: ({ contentId }) => contentId,
				mode: 'foreground',
			},
			getAvailability: () => ({ kind: 'enabled' }),
			handler: { execute: (context, input) => processes.turn(context, input) },
			id: WORKBENCH_ACTION_IDS.turnProcessesPage,
			input: workbenchProcessesPageTurnInput,
			title: processesPageMessages.categoryLabel,
		}),
	);
}
