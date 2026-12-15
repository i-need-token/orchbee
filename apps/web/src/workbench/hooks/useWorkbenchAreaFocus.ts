import type { TabModel } from '@orchbee/tab-strip';
import * as React from 'react';

import { defaultFloatingAreaPlaces } from '../components/workbench-floating-areas/utils/floating-area-places';
import type { WorkbenchFloatingAreaModes } from '../model/WorkbenchFloatingAreaModes';
import type { WorkbenchFloatingAreaPlaces } from '../model/WorkbenchFloatingAreaPlaces';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';

/** The docked Area of Tabs: its Tab row and the terminal area its Panels fill. */
const DOCKED_AREA = '[data-slot="workbench-tab-bar"], [data-slot="workbench-tab-content"]';
/** The docked Area's terminal area, which an expanded floating window covers. */
const COVERED_AREA = '[data-slot="workbench-tab-content"]';

/** The shown Workspace, if any. */
function shownWorkspace(runtime: WorkbenchProjectWorkspaceRuntime) {
	const { activeLocation, workspaces } = runtime.getSnapshot();
	return activeLocation.kind === 'workspace'
		? workspaces.find(({ id }) => id === activeLocation.workspaceId)
		: undefined;
}

/**
 * Every expanded floating window of the shown Workspace goes back to a window, out of the way of what
 * it covered; whether any did.
 */
function makeWay(
	runtime: WorkbenchProjectWorkspaceRuntime,
	modes: WorkbenchFloatingAreaModes,
): boolean {
	let changed = false;
	for (const terminalContextId of shownWorkspace(runtime)?.floatingTerminalContextIds ?? []) {
		if (modes.modeOf(terminalContextId) !== 'expanded') continue;
		modes.set(terminalContextId, 'window');
		changed = true;
	}
	return changed;
}

/**
 * Brings a floating window of the shown Workspace in front: out of picture in picture and above the
 * others, still expanded if it was; whether that changed anything.
 */
function bringForward(
	runtime: WorkbenchProjectWorkspaceRuntime,
	modes: WorkbenchFloatingAreaModes,
	places: WorkbenchFloatingAreaPlaces,
	terminalContextId: string,
): boolean {
	const floating = shownWorkspace(runtime)?.floatingTerminalContextIds ?? [];
	if (!floating.includes(terminalContextId)) return false;
	const before = modes.modeOf(terminalContextId);
	modes.show(terminalContextId);
	const shown = floating.filter((id) => runtime.getTerminalContext(id) !== null);
	const raised = places.raise(
		terminalContextId,
		defaultFloatingAreaPlaces(shown.map((id) => ({ terminalContextId: id }))),
	);
	return raised || modes.modeOf(terminalContextId) !== before;
}

/** The Tab the shown Workspace's docked Area shows, by its Area and its own id; null without one. */
function dockedTab(runtime: WorkbenchProjectWorkspaceRuntime): {
	readonly area: string | null;
	readonly tabId: string | null;
	readonly tabs: TabModel | null;
} {
	const workspace = shownWorkspace(runtime);
	const context =
		workspace === undefined ? null : runtime.getTerminalContext(workspace.terminalContextId);
	if (context === null) return { area: null, tabId: null, tabs: null };
	const { activeTabId } = context.tabModel.getSnapshot();
	return { area: context.terminalContextId, tabId: activeTabId, tabs: context.tabModel };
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
	places: WorkbenchFloatingAreaPlaces,
	rootReference: React.RefObject<HTMLElement | null>,
): void {
	// A request that names an Area, as a control from the Session does, brings it in front first.
	React.useLayoutEffect(
		() =>
			runtime.bindAreaShow((terminalContextId) =>
				terminalContextId === null
					? makeWay(runtime, modes)
					: bringForward(runtime, modes, places, terminalContextId),
			),
		[modes, places, runtime],
	);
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
				if (event.type === 'focusin' && target.closest(COVERED_AREA) !== null) {
					makeWay(runtime, modes);
				}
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
		let shown: ReturnType<typeof dockedTab> = { area: null, tabId: null, tabs: null };
		let unsubscribeTabs: (() => void) | null = null;
		const follow = (): void => {
			const next = dockedTab(runtime);
			if (next.tabs !== shown.tabs) {
				unsubscribeTabs?.();
				unsubscribeTabs = next.tabs?.subscribe(follow) ?? null;
			}
			// Another Workspace shown leaves its windows as they were; only another Tab moves them.
			const moved = next.area !== null && next.area === shown.area && next.tabId !== shown.tabId;
			shown = next;
			if (moved) makeWay(runtime, modes);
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
