import type {
	ActionAvailabilityContext,
	ActionExecutionContext,
	ActionRuntime,
	ActionScope,
} from '@orchbee/actions';
import { TAB_STRIP_ACTION_IDS, type TabSelectionInput } from '@orchbee/tab-strip';

import type { WorkbenchRowTab } from '../model/resolveWorkbenchRowInFront';
import {
	prepareDescendantAction,
	type DescendantActionPreparation,
} from './prepareDescendantAction';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchFileOverlayTabSelectInput,
} from './workbench-action-ids';

/**
 * Prepares what shows a Tab of a row and gives it the keys: the Action of the Tab's own strip, or for
 * a view this window alone has, the overlay's.
 */
export function prepareRowTabSelection({
	tab,
	...place
}: {
	readonly context: ActionAvailabilityContext | ActionExecutionContext;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
	readonly tab: WorkbenchRowTab;
}): DescendantActionPreparation {
	switch (tab.kind) {
		case 'own-view': {
			const input: WorkbenchFileOverlayTabSelectInput = {
				open: { focus: true, pinned: false },
				tabId: tab.id,
				workspaceId: tab.workspaceId,
			};
			const actionId = WORKBENCH_ACTION_IDS.selectFileOverlayTab;
			return prepareDescendantAction({ ...place, actionId, input });
		}
		case 'tab': {
			const input: TabSelectionInput = { mode: 'replace', tabId: tab.id };
			return prepareDescendantAction({
				...place,
				actionId: TAB_STRIP_ACTION_IDS.selectTab,
				input,
			});
		}
	}
}
