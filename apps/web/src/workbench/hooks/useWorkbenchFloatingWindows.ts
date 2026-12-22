import * as React from 'react';

import { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';

/** The floating Area of Tabs of each Workspace that has one. */
function floatingAreas(runtime: WorkbenchProjectWorkspaceRuntime): ReadonlyMap<string, string> {
	return new Map(
		runtime
			.getSnapshot()
			.workspaces.flatMap(
				({ floatingTerminalContextId, id }): readonly (readonly [string, string])[] =>
					floatingTerminalContextId === undefined ? [] : [[id, floatingTerminalContextId]],
			),
	);
}

/**
 * The floating windows a window finds as it starts, shrunk but for one whose Area has the window's
 * keys: it was left large.
 */
function findFloatingWindows(runtime: WorkbenchProjectWorkspaceRuntime): WorkbenchFloatingWindows {
	const areas = floatingAreas(runtime);
	const windows = new WorkbenchFloatingWindows(areas);
	const focused = new Set(runtime.getFocusedAreas());
	for (const [workspaceId, area] of areas) if (focused.has(area)) windows.show(workspaceId, 'area');
	return windows;
}

/** How this window shows each Workspace's floating window, which follows the Areas that float. */
export function useWorkbenchFloatingWindows(
	runtime: WorkbenchProjectWorkspaceRuntime,
): WorkbenchFloatingWindows {
	const [windows] = React.useState(() => findFloatingWindows(runtime));
	React.useLayoutEffect(() => {
		const follow = (): void => {
			windows.retain(new Set(runtime.getSnapshot().workspaces.map(({ id }) => id)));
			windows.followAreas(floatingAreas(runtime));
		};
		follow();
		return runtime.subscribe(follow);
	}, [runtime, windows]);
	return windows;
}
