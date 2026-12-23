import {
	defineAction,
	noActionInput,
	type ActionDisposable,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchMessages } from '@orchbee/i18n';

import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from './workbench-action-ids';

/** The page a star is given on; the address says nothing of where a visitor came from. */
const ORCHBEE_REPOSITORY_URL = 'https://github.com/i-need-token/orchbee';

interface RegisterWorkbenchRepositoryStarActionOptions {
	readonly openExternal: (target: string) => void;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

/** Star on GitHub: opens Orchbee's repository in the person's browser. It has no default key. */
export function registerWorkbenchRepositoryStarAction({
	openExternal,
	scope,
	typedRuntime,
}: RegisterWorkbenchRepositoryStarActionOptions): ActionDisposable {
	return typedRuntime.register(
		scope,
		defineAction({
			category: { id: 'navigation', title: workbenchMessages.actionCategoryNavigation },
			execution: {
				concurrency: 'reject-duplicate',
				concurrencyKey: () => 'repository-star',
				mode: 'foreground',
			},
			getAvailability: () => ({ kind: 'enabled' }),
			handler: {
				execute: (context) => {
					if (context.signal.aborted) return { kind: 'cancelled' };
					context.markCommitted();
					openExternal(ORCHBEE_REPOSITORY_URL);
					return { kind: 'completed' };
				},
			},
			id: WORKBENCH_ACTION_IDS.starRepository,
			input: noActionInput,
			title: workbenchMessages.starRepository,
		}),
	);
}
