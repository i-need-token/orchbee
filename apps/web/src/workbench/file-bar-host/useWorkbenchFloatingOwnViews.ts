import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import {
	fileTabName,
	fileTabPath,
	projectFileOverlayRow,
	splitFileTabPath,
	type FileOverlayRegistry,
	type FileOverlayStore,
} from '../../file-overlay';
import { NO_OWN_VIEWS, type WorkbenchFloatingOwnViews } from '../model/workbench-floating-row';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';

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

/**
 * Keeps each Workspace's overlay and its floating window saying the same of the views this window
 * alone holds, such as a new file's text: the floating window follows which there are, what they are
 * called and when one opens, and the overlay is open while the window shows them large, rather than
 * shrunk or with a Tab of its Area in front. A view that comes up large takes the keys from the
 * layout beside the window.
 */
export function useWorkbenchFloatingOwnViews({
	areas,
	registry,
	store,
	windows,
	workspaceId,
}: UseWorkbenchFloatingOwnViewsOptions): void {
	const intl = useOrchbeeIntl();
	/** The views of its own an overlay holds, beside the files that Panels show. */
	const ownViewsOf = useMemoizedFn(
		(overlay: FileOverlayStore | null): WorkbenchFloatingOwnViews => {
			if (overlay === null) return NO_OWN_VIEWS;
			const { activeId, stickyCount, tabs } = projectFileOverlayRow(overlay).state.getState().tabs;
			return {
				shownId: activeId,
				tabs: tabs.map((tab, index) => ({
					id: tab.id,
					pinned: index < stickyCount,
					title: fileTabName(tab, splitFileTabPath(fileTabPath(tab.input)).name, intl),
				})),
			};
		},
	);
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
				} else if (!shown && kind === 'open') overlay.dispatch({ type: 'gave-way' });
			}
		};
		const stopWindows = windows.subscribe(followWindows);
		const stopOverlays = registry.subscribeModes((id, kind) => {
			windows.followOwnViews(id, kind, ownViewsOf(registry.peek(id)));
			// A view that comes up large takes the keys, in a window that was large already too.
			if (kind === 'open') windows.keysWent(id, 'window');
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
	}, [areas, ownViewsOf, registry, windows]);
	// Where Workspaces have no Areas, the overlay's own frame is the one over the layout, and takes
	// the keys as it comes up large.
	React.useLayoutEffect(() => {
		if (areas) return undefined;
		return registry.subscribeModes((id, kind) => {
			if (kind === 'open') windows.keysWent(id, 'window');
		});
	}, [areas, registry, windows]);
	// An overlay starts with what the device kept of it, which no change says, and what its views are
	// called follows the language.
	React.useLayoutEffect(() => {
		if (!areas || store === null || workspaceId === null) return;
		windows.followOwnViews(workspaceId, store.state.getState().mode.kind, ownViewsOf(store));
	}, [areas, intl, ownViewsOf, store, windows, workspaceId]);
}
