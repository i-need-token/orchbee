import * as React from 'react';

import {
	projectFileOverlayRow,
	type FileOverlayRegistry,
	type FileOverlayStore,
} from '../../file-overlay';
import type {
	WorkbenchFloatingOwnViews,
	WorkbenchFloatingWindows,
} from '../model/WorkbenchFloatingWindows';

interface UseWorkbenchFloatingOwnViewsOptions {
	/** Whether the Workspaces are laid out in Areas, whose floating windows show the views. */
	readonly areas: boolean;
	readonly registry: FileOverlayRegistry;
	/** The shown Workspace's overlay; null outside a Workspace. */
	readonly store: FileOverlayStore | null;
	readonly windows: WorkbenchFloatingWindows;
	/** The shown Workspace; null outside a Workspace. */
	readonly workspaceId: string | null;
}

/** The views of its own an overlay holds, beside the files that Panels show. */
function ownViewsOf(store: FileOverlayStore | null): WorkbenchFloatingOwnViews {
	if (store === null) return { ids: [], shownId: null };
	const { activeId, tabs } = projectFileOverlayRow(store).state.getState().tabs;
	return { ids: tabs.map(({ id }) => id), shownId: activeId };
}

/**
 * Keeps each Workspace's overlay and its floating window saying the same of the views this window
 * alone holds, such as a new file's text: the floating window follows which there are and when
 * one opens, and the overlay is open while the window shows them large, rather than shrunk or with a
 * Tab of its Area in front.
 */
export function useWorkbenchFloatingOwnViews({
	areas,
	registry,
	store,
	windows,
	workspaceId,
}: UseWorkbenchFloatingOwnViewsOptions): void {
	React.useLayoutEffect(() => {
		if (!areas) return undefined;
		const followWindows = (): void => {
			for (const [id, { front, mode }] of windows.getSnapshot()) {
				const overlay = registry.peek(id);
				if (overlay === null) continue;
				const { kind } = overlay.state.getState().mode;
				const shown = front === 'own-views' && mode.kind === 'open';
				if (shown && kind === 'pip') {
					// The one that shows acts from then on, whatever a Panel behind the window shows.
					const { shownId } = ownViewsOf(overlay);
					overlay.dispatch(
						shownId === null ? { type: 'pip-restored' } : { id: shownId, type: 'tab-activated' },
					);
				} else if (!shown && kind === 'open') overlay.dispatch({ type: 'terminal-replaced' });
			}
		};
		const stopWindows = windows.subscribe(followWindows);
		const stopOverlays = registry.subscribeModes((id, kind) => {
			windows.followOwnViews(id, kind, ownViewsOf(registry.peek(id)));
		});
		const stopTabs = registry.subscribeTabs(() => {
			for (const id of windows.getSnapshot().keys()) {
				windows.renewOwnViews(id, ownViewsOf(registry.peek(id)));
			}
		});
		return () => {
			stopWindows();
			stopOverlays();
			stopTabs();
		};
	}, [areas, registry, windows]);
	// An overlay starts with what the device kept of it, which no change says.
	React.useLayoutEffect(() => {
		if (!areas || store === null || workspaceId === null) return;
		windows.followOwnViews(workspaceId, store.state.getState().mode.kind, ownViewsOf(store));
	}, [areas, store, windows, workspaceId]);
}
