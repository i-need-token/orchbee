import {
	defineAction,
	noActionInput,
	type ActionDisposable,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchMessages } from '@orchbee/i18n';

import { requestableUpdateOffer } from '../model/requestableUpdateOffer';
import type { WorkbenchClientUpdate } from '../types/workbench-client-update';
import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from './workbench-action-ids';

interface RegisterWorkbenchClientUpdateActionOptions {
	readonly clientUpdate: WorkbenchClientUpdate;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

/**
 * Update: asks the host to switch this window to the newer version it offers, downloaded and
 * installed first where it is not yet, or to move an older Session onto this window's version. It is
 * hidden while nothing is offered or what is offered is under way, so no surface lists it then, and
 * it has no default key. The request is its commit; the host either carries it out or says the
 * update waits.
 */
export function registerWorkbenchClientUpdateAction({
	clientUpdate,
	scope,
	typedRuntime,
}: RegisterWorkbenchClientUpdateActionOptions): ActionDisposable {
	return typedRuntime.register(
		scope,
		defineAction({
			category: { id: 'navigation', title: workbenchMessages.actionCategoryNavigation },
			execution: {
				concurrency: 'reject-duplicate',
				concurrencyKey: () => 'client-update',
				mode: 'foreground',
			},
			getAvailability: () =>
				requestableUpdateOffer(clientUpdate) === null ? { kind: 'hidden' } : { kind: 'enabled' },
			handler: {
				execute: (context) => {
					if (context.signal.aborted) return { kind: 'cancelled' };
					const offer = requestableUpdateOffer(clientUpdate);
					if (offer === null) return { code: 'client-update-unavailable', kind: 'blocked' };
					context.markCommitted();
					clientUpdate.request(offer.version);
					return { kind: 'completed' };
				},
			},
			id: WORKBENCH_ACTION_IDS.updateClient,
			input: noActionInput,
			title: workbenchMessages.update,
		}),
	);
}
