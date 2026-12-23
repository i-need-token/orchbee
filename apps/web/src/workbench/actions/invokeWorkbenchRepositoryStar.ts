import type { ActionRuntime, ActionScope } from '@orchbee/actions';

import { WORKBENCH_ACTION_IDS } from './workbench-action-ids';

/**
 * Runs Star on GitHub from a button, from the scope it was registered in or one below it. It runs
 * through the runtime itself, since a typed runtime runs only the Actions it registered.
 */
export function invokeWorkbenchRepositoryStar(runtime: ActionRuntime, scope: ActionScope): void {
	runtime.execute(WORKBENCH_ACTION_IDS.starRepository, undefined, { scope, source: 'button' });
}
