import * as React from 'react';

import {
	collectPanelLeaves,
	panelTerminal,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import { findWorkbenchAgentDestination } from '../model/project-workbench-agent-overview';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import { resolveActiveTerminalPresentationId } from '../utils/resolveActiveTerminalPresentationId';

/** The terminal this window focuses in a Workspace, and the one whose directory the Workspace follows. */
export interface WorkbenchFocusedTerminal {
	/**
	 * The main terminal of the leading Panel of the first Area's first Tab, whose directory the
	 * Workspace follows while it runs on the Workspace's machine; null while that Panel shows none.
	 */
	readonly first: string | null;
	/**
	 * The one the focused Panel shows in the Area of Tabs the keys act on; while that Panel shows a
	 * file or a page, the last one that did, as long as the Workspace holds it. It stays while the
	 * keys go elsewhere, and each Workspace keeps its own; null without one.
	 */
	readonly focused: string | null;
}

function readFirstTerminal(runtime: WorkbenchProjectWorkspaceRuntime): string | null {
	const context = runtime.getActiveTerminalContext();
	const firstTabId = context?.tabModel.getSnapshot().tabs[0]?.id;
	const first = context?.panelWorkspaceStore
		.getSnapshot()
		.tabs.find((tab) => tab.tabId === firstTabId);
	const leading = first === undefined ? undefined : collectPanelLeaves(first.root)[0];
	return leading === undefined
		? null
		: (panelTerminal(leading)?.primaryPresentation.presentationId ?? null);
}

/** The terminals of the shown Workspace that its File Bar follows. */
export function useWorkbenchFocusedTerminal(
	runtime: WorkbenchProjectWorkspaceRuntime,
): WorkbenchFocusedTerminal {
	// The last terminal the keys acted on in each Workspace.
	const [lastFocused] = React.useState(() => new Map<string, string>());
	const subscribe = React.useMemo(
		() => (listener: () => void) => {
			const stopView = runtime.subscribeClientView(listener);
			const stopTopology = runtime.subscribeTerminalTopology(listener);
			return () => {
				stopView();
				stopTopology();
			};
		},
		[runtime],
	);
	const readFirst = () => readFirstTerminal(runtime);
	const readFocused = (): string | null => {
		const { activeLocation } = runtime.getSnapshot();
		if (activeLocation.kind !== 'workspace') return null;
		const { workspaceId } = activeLocation;
		const focused = resolveActiveTerminalPresentationId(runtime);
		if (focused !== null) {
			lastFocused.set(workspaceId, focused);
			return focused;
		}
		const last = lastFocused.get(workspaceId);
		return last !== undefined &&
			findWorkbenchAgentDestination(runtime, last)?.workspaceId === workspaceId
			? last
			: null;
	};
	const first = React.useSyncExternalStore(subscribe, readFirst, readFirst);
	const focused = React.useSyncExternalStore(subscribe, readFocused, readFocused);
	return React.useMemo(() => ({ first, focused }), [first, focused]);
}
