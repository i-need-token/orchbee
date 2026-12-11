import * as React from 'react';

import type { WorkbenchTerminalContext } from '../model/WorkbenchProjectWorkspaceRuntime';
import { firstPresentationId, focusedPresentationId } from '../utils/panel-presentations';
import { subscribeToNothing } from '../utils/subscribeToNothing';

const NO_PANEL_TABS: readonly [] = [];

/** The terminal this window focuses in a Workspace, and the one whose directory the Workspace follows. */
export interface WorkbenchFocusedTerminal {
	/**
	 * The primary terminal of the first Tab's leading Panel, whose directory the Workspace follows
	 * while it runs on the Workspace's machine; null without a Tab.
	 */
	readonly first: string | null;
	/**
	 * The one its active Tab's focused Panel shows. It stays while the keys go elsewhere, and each
	 * Workspace keeps its own; null without a Tab.
	 */
	readonly focused: string | null;
}

/** The terminals of the Workspace whose terminals `terminalContext` holds that the File Bar follows. */
export function useWorkbenchFocusedTerminal(
	terminalContext: WorkbenchTerminalContext | null,
): WorkbenchFocusedTerminal {
	const panelWorkspaceStore = terminalContext?.panelWorkspaceStore;
	const readPanelTabs = () => panelWorkspaceStore?.getSnapshot().tabs ?? NO_PANEL_TABS;
	const panelTabs = React.useSyncExternalStore(
		panelWorkspaceStore?.subscribe ?? subscribeToNothing,
		readPanelTabs,
		readPanelTabs,
	);
	const tabModel = terminalContext?.tabModel;
	const readActiveTabId = () => tabModel?.getSnapshot().activeTabId ?? null;
	const activeTabId = React.useSyncExternalStore(
		tabModel?.subscribe ?? subscribeToNothing,
		readActiveTabId,
		readActiveTabId,
	);
	const readFirstTabId = () => tabModel?.getSnapshot().tabs[0]?.id ?? null;
	const firstTabId = React.useSyncExternalStore(
		tabModel?.subscribe ?? subscribeToNothing,
		readFirstTabId,
		readFirstTabId,
	);
	const first = firstPresentationId(panelTabs, firstTabId);
	const focused = focusedPresentationId(panelTabs, activeTabId);
	return React.useMemo(() => ({ first, focused }), [first, focused]);
}
