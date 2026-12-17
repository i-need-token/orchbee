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
	const readActiveTab = () => tabs?.getSnapshot().activeTabId ?? null;
	const state = React.useSyncExternalStore(
		panels?.subscribe ?? subscribeToNothing,
		readPanels,
		readPanels,
	);
	const activeTabId = React.useSyncExternalStore(
		tabs?.subscribe ?? subscribeToNothing,
		readActiveTab,
		readActiveTab,
	);
	return React.useMemo(
		() => (state === null ? null : floatingAreaSummary(state, activeTabId)),
		[activeTabId, state],
	);
}
