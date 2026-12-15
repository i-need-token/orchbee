import type { TabModel } from '@orchbee/tab-strip';
import * as React from 'react';

import type { WorkbenchFloatingAreaModes } from '../model/WorkbenchFloatingAreaModes';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';

/** The docked Area of Tabs: its Tab row and the terminal area its Panels fill. */
const DOCKED_AREA = '[data-slot="workbench-tab-bar"], [data-slot="workbench-tab-content"]';
/** The docked Area's terminal area, which an expanded floating window covers. */
const COVERED_AREA = '[data-slot="workbench-tab-content"]';

/** Every expanded floating window goes back to a window, out of the way of what it covered. */
function makeWay(modes: WorkbenchFloatingAreaModes): void {
	for (const [terminalContextId, mode] of modes.getSnapshot()) {
		if (mode === 'expanded') modes.set(terminalContextId, 'window');
	}
}

/** The Tab the shown Workspace's docked Area shows, by its Area and its own id; null without one. */
function dockedTab(runtime: WorkbenchProjectWorkspaceRuntime): {
	readonly key: string | null;
	readonly tabs: TabModel | null;
} {
	const { activeLocation, workspaces } = runtime.getSnapshot();
	const workspace =
		activeLocation.kind === 'workspace'
			? workspaces.find(({ id }) => id === activeLocation.workspaceId)
			: undefined;
	const context =
		workspace === undefined ? null : runtime.getTerminalContext(workspace.terminalContextId);
	if (context === null) return { key: null, tabs: null };
	const { activeTabId } = context.tabModel.getSnapshot();
	return { key: `${context.terminalContextId}\u0000${activeTabId ?? ''}`, tabs: context.tabModel };
}

/**
 * Keeps which Area of Tabs this window's keys act on, as the spec's click-to-focus rule has it: a
 * press or focus inside a floating window gives it the keys, one in the docked Area's Tab row or
 * Panels gives them back, and anywhere else, as the Sidebar or the File Bar, leaves them where they
 * were. A window shrunk to picture-in-picture gives them back, as the terminal takes the keys first.
 * An expanded window goes back to a window when the docked Area shows another Tab, or when the keyboard
 * goes to the terminal area it covers.
 */
export function useWorkbenchAreaFocus(
	runtime: WorkbenchProjectWorkspaceRuntime,
	modes: WorkbenchFloatingAreaModes,
	rootReference: React.RefObject<HTMLElement | null>,
): void {
	React.useEffect(() => {
		const root = rootReference.current;
		if (root === null) return undefined;
		const { ownerDocument } = root;
		const take = (event: Event): void => {
			const { target } = event;
			if (!(target instanceof Element) || !root.contains(target)) return;
			const floating = target.closest('[data-slot="workbench-floating-window"]');
			if (floating !== null) {
				runtime.focusArea(floating.getAttribute('data-terminal-context-id'));
			} else if (target.closest(DOCKED_AREA) !== null) {
				runtime.focusArea(null);
				if (event.type === 'focusin' && target.closest(COVERED_AREA) !== null) makeWay(modes);
			}
		};
		ownerDocument.addEventListener('pointerdown', take, true);
		ownerDocument.addEventListener('focusin', take, true);
		return () => {
			ownerDocument.removeEventListener('pointerdown', take, true);
			ownerDocument.removeEventListener('focusin', take, true);
		};
	}, [modes, rootReference, runtime]);
	React.useEffect(() => {
		let shown: ReturnType<typeof dockedTab> = { key: null, tabs: null };
		let unsubscribeTabs: (() => void) | null = null;
		const follow = (): void => {
			const next = dockedTab(runtime);
			if (next.tabs !== shown.tabs) {
				unsubscribeTabs?.();
				unsubscribeTabs = next.tabs?.subscribe(follow) ?? null;
			}
			const moved = next.key !== shown.key && shown.key !== null;
			shown = next;
			if (moved) makeWay(modes);
		};
		follow();
		const unsubscribe = runtime.subscribe(follow);
		return () => {
			unsubscribe();
			unsubscribeTabs?.();
		};
	}, [modes, runtime]);
	React.useEffect(
		() =>
			modes.subscribe(() => {
				const focused = runtime.getFocusedArea();
				if (focused !== null && modes.modeOf(focused) === 'pip') runtime.focusArea(null);
			}),
		[modes, runtime],
	);
}
