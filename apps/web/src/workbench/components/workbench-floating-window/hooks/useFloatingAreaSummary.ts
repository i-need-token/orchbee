import * as React from 'react';

import type { WorkbenchTerminalContext } from '../../../model/WorkbenchProjectWorkspaceRuntime';
import { subscribeToNothing } from '../../../utils/subscribeToNothing';
import { floatingAreaSummary, type FloatingAreaSummary } from '../utils/floatingAreaSummary';

/** What the floating window's Area of Tabs shows, as it changes; null without one. */
export function useFloatingAreaSummary(
	context: WorkbenchTerminalContext | null,
): FloatingAreaSummary | null {
	const panels = context?.panelWorkspaceStore;
	const tabs = context?.tabModel;
	const readPanels = () => panels?.getSnapshot() ?? null;
	const readTabs = () => tabs?.getSnapshot() ?? null;
	const state = React.useSyncExternalStore(
		panels?.subscribe ?? subscribeToNothing,
		readPanels,
		readPanels,
	);
	const row = React.useSyncExternalStore(tabs?.subscribe ?? subscribeToNothing, readTabs, readTabs);
	return React.useMemo(
		() =>
			state === null || row === null ? null : floatingAreaSummary(state, row.activeTabId, row.tabs),
		[row, state],
	);
}
