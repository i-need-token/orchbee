import * as React from 'react';

import { workspaceHoldsArea } from '../../project-workspace';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import { WORKBENCH_LARGE_FLOATING_FRAME } from '../utils/workbench-floating-frame-dom';
import {
	listenForWorkbenchFocus,
	resolveWorkbenchDockedAreaFromTarget,
	resolveWorkbenchFloatingAreaFromTarget,
} from '../utils/workbench-focus-dom';

/** The shown Workspace, if any. */
function shownWorkspace(runtime: WorkbenchProjectWorkspaceRuntime) {
	const { activeLocation, workspaces } = runtime.getSnapshot();
	return activeLocation.kind === 'workspace'
		? workspaces.find(({ id }) => id === activeLocation.workspaceId)
		: undefined;
}

/**
 * Keeps which Area of Tabs this window's keys act on, as the spec's click-to-focus rule has it: a
 * press or focus inside an Area, the floating window's or a docked one's Tab row or Panels, gives it
 * the keys, and anywhere else, as the Sidebar or the File Bar, leaves them where they were. The
 * floating window takes the keys as it shows large and keeps them until the person goes into a docked
 * Area, by a press, by the keys or by a request that names that Area; the window then stays open
 * beside what they work in, and has the keys again once they go back into it. Its Area gives the keys
 * back, as the window shrinks, as the keys go into the layout or as it goes behind this window's own
 * views, to the docked Area that last had them. Each Workspace keeps its own while another shows, and
 * finds its window as it was left. Whether the window gives way to what was asked for is the frame's
 * to tell, which hears of each docked Area a request names.
 */
export function useWorkbenchAreaFocus(
	runtime: WorkbenchProjectWorkspaceRuntime,
	windows: WorkbenchFloatingWindows,
	rootReference: React.RefObject<HTMLElement | null>,
): void {
	// A request that names an Area, as a jump to an Agent or a control from the Session does, brings it
	// in front first, in a Workspace the window does not show yet too.
	React.useLayoutEffect(
		() =>
			runtime.bindAreaShow((terminalContextId) => {
				const workspace = runtime
					.getSnapshot()
					.workspaces.find((each) => workspaceHoldsArea(each, terminalContextId));
				if (workspace === undefined) return false;
				const before = windows.of(workspace.id);
				if (workspace.floatingTerminalContextId === terminalContextId) {
					windows.show(workspace.id, 'area');
					windows.keysWent(workspace.id, 'window');
				} else {
					windows.askDocked(workspace.id, terminalContextId);
				}
				return windows.of(workspace.id) !== before;
			}),
		[runtime, windows],
	);
	React.useEffect(() => {
		const root = rootReference.current;
		if (root === null) return undefined;
		const { ownerDocument } = root;
		const take = (event: Event): void => {
			const { target } = event;
			if (!(target instanceof Element) || !root.contains(target)) return;
			const workspace = shownWorkspace(runtime);
			if (target.closest(WORKBENCH_LARGE_FLOATING_FRAME) !== null) {
				if (workspace !== undefined) windows.keysWent(workspace.id, 'window');
				const floating = resolveWorkbenchFloatingAreaFromTarget(target);
				// Behind this window's own views only its Tab row shows, whose Tab brings it in front.
				if (floating !== null && windows.showsArea(floating)) runtime.focusArea(floating);
				return;
			}
			const docked = resolveWorkbenchDockedAreaFromTarget(target);
			if (docked === null) return;
			if (workspace !== undefined) windows.keysWent(workspace.id, 'layout');
			runtime.focusArea(docked);
		};
		ownerDocument.addEventListener('pointerdown', take, true);
		// The keys a closing menu gives back leave the Area as its choice set it, as one that moved
		// what it was opened on into another Area does.
		const stopListening = listenForWorkbenchFocus(ownerDocument, (event, givenBack) => {
			if (!givenBack) take(event);
		});
		return () => {
			ownerDocument.removeEventListener('pointerdown', take, true);
			stopListening();
		};
	}, [rootReference, runtime, windows]);
	React.useLayoutEffect(() => {
		const follow = (): void => {
			for (const [workspaceId, { areaId }] of windows.getSnapshot()) {
				if (areaId === null) continue;
				if (windows.showsArea(areaId) && !windows.keysBeside(workspaceId)) {
					runtime.focusArea(areaId);
				} else {
					runtime.leaveArea(areaId);
				}
			}
		};
		follow();
		const unsubscribeWindows = windows.subscribe(follow);
		const unsubscribeRuntime = runtime.subscribe(follow);
		return () => {
			unsubscribeWindows();
			unsubscribeRuntime();
		};
	}, [runtime, windows]);
}
