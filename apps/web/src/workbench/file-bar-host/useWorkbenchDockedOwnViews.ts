import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import {
	fileTabName,
	fileTabPath,
	splitFileTabPath,
	type FileOverlayRegistry,
} from '../../file-overlay';
import { listWorkspaceDockedContexts } from '../../project-workspace';
import type { WorkbenchDockedOwnView } from '../model/WorkbenchDockedOwnViews';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';

interface UseWorkbenchDockedOwnViewsOptions {
	readonly registry: FileOverlayRegistry;
	/**
	 * Whether docked Areas draw their rows of Tabs: not where Workspaces have no Areas, and not in the
	 * narrow layout, whose bar lists an Area's Tabs alone.
	 */
	readonly rows: boolean;
	readonly runtime: Pick<WorkbenchProjectWorkspaceRuntime, 'getSnapshot' | 'subscribe'>;
	readonly windows: Pick<WorkbenchFloatingWindows, 'docked'>;
}

/**
 * Keeps the rows of the docked Areas saying the same as each Workspace's overlay of the views this
 * window alone holds there, such as a new file made from a row's menu: which there are and what they
 * are called. A view whose Area is gone, or whose row is not drawn any more, is not dropped: it stands
 * in its Workspace's floating window from then on, as a view the overlay's own row holds.
 */
export function useWorkbenchDockedOwnViews({
	registry,
	rows,
	runtime,
	windows,
}: UseWorkbenchDockedOwnViewsOptions): void {
	const intl = useOrchbeeIntl();
	// A view that leaves its row changes the overlay it follows.
	const following = React.useRef(false);
	const follow = useMemoizedFn(() => {
		if (following.current) return;
		following.current = true;
		try {
			const areaIds = new Set<string>();
			const views: WorkbenchDockedOwnView[] = [];
			for (const workspace of runtime.getSnapshot().workspaces) {
				const docked = rows ? listWorkspaceDockedContexts(workspace) : [];
				for (const areaId of docked) areaIds.add(areaId);
				const overlay = registry.peek(workspace.id);
				if (overlay === null) continue;
				const left: string[] = [];
				for (const tab of overlay.state.getState().tabs.tabs) {
					const { area, id, input } = tab;
					if (area === undefined) continue;
					if (!docked.includes(area)) {
						left.push(id);
						continue;
					}
					const title = fileTabName(tab, splitFileTabPath(fileTabPath(input)).name, intl);
					views.push({ areaId: area, id, title });
				}
				if (left.length > 0) overlay.dispatch({ area: null, ids: left, type: 'tabs-docked' });
			}
			windows.docked.retain(areaIds);
			windows.docked.follow(views);
		} finally {
			following.current = false;
		}
	});
	// What the views are called follows the language.
	React.useLayoutEffect(() => {
		follow();
		const stops = [registry.subscribeTabs(follow), runtime.subscribe(follow)];
		return () => {
			for (const stop of stops) stop();
		};
	}, [follow, intl, registry, rows, runtime]);
}
