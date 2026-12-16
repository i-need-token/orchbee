import type { TabModel } from '@orchbee/tab-strip';
import * as React from 'react';

import { listWorkspaceDockedContexts } from '../../project-workspace';
import type { WorkbenchFloatingAreaModes } from '../model/WorkbenchFloatingAreaModes';
import type { WorkbenchFloatingAreaPlaces } from '../model/WorkbenchFloatingAreaPlaces';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';

/** A docked Area of Tabs: its Tab row and the terminal area its Panels fill. */
const DOCKED_AREA = '[data-slot="workbench-docked-area"]';
/** A docked Area's terminal area, which an expanded floating window covers. */
const COVERED_AREA = '[data-slot="workbench-tab-content"]';

/** The shown Workspace, if any. */
function shownWorkspace(runtime: WorkbenchProjectWorkspaceRuntime) {
	const { activeLocation, workspaces } = runtime.getSnapshot();
	return activeLocation.kind === 'workspace'
		? workspaces.find(({ id }) => id === activeLocation.workspaceId)
		: undefined;
}

/**
 * Every expanded floating window of the shown Workspace, the File Bar's included, goes back to a
 * window, out of the way of what it covered; whether any did.
 */
function makeWay(
	runtime: WorkbenchProjectWorkspaceRuntime,
	modes: WorkbenchFloatingAreaModes,
): boolean {
	const workspace = shownWorkspace(runtime);
	const fileBar = workspace?.floatingFileBar;
	let changed = false;
	for (const id of [
		...(workspace?.floatingTerminalContextIds ?? []),
		...(fileBar === undefined ? [] : [fileBar.areaId]),
	]) {
		if (modes.modeOf(id) !== 'expanded') continue;
		modes.set(id, 'window');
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
	const raised = places.raise(terminalContextId);
	return raised || modes.modeOf(terminalContextId) !== before;
}

/** The Tab each docked Area of the shown Workspace shows, by its Area. */
interface DockedTabs {
	readonly shown: ReadonlyMap<string, string | null>;
	readonly tabs: readonly TabModel[];
	readonly workspaceId: string | null;
}

function dockedTabs(runtime: WorkbenchProjectWorkspaceRuntime): DockedTabs {
	const workspace = shownWorkspace(runtime);
	const shown = new Map<string, string | null>();
	const tabs: TabModel[] = [];
	for (const terminalContextId of workspace === undefined
		? []
		: listWorkspaceDockedContexts(workspace)) {
		const context = runtime.getTerminalContext(terminalContextId);
		if (context === null) continue;
		shown.set(terminalContextId, context.tabModel.getSnapshot().activeTabId);
		tabs.push(context.tabModel);
	}
	return { shown, tabs, workspaceId: workspace?.id ?? null };
}

/** Whether a docked Area kept in both shows another Tab, the same Workspace shown. */
function showsAnotherTab(before: DockedTabs, after: DockedTabs): boolean {
	if (after.workspaceId === null || after.workspaceId !== before.workspaceId) return false;
	for (const [area, tabId] of after.shown) {
		if (before.shown.has(area) && before.shown.get(area) !== tabId) return true;
	}
	return false;
}

/**
 * Keeps which Area of Tabs this window's keys act on, as the spec's click-to-focus rule has it: a
 * press or focus inside an Area, in a floating window or in a docked Area's Tab row or Panels, gives
 * it the keys, and anywhere else, as the Sidebar or the File Bar, leaves them where they were. A
 * window shrunk to picture-in-picture gives them back to the docked Area that last had them, as the
 * terminal takes the keys first. An expanded window goes back to a window when a docked Area shows
 * another Tab, or when the keyboard goes to the terminal area it covers.
 */
export function useWorkbenchAreaFocus(
	runtime: WorkbenchProjectWorkspaceRuntime,
	modes: WorkbenchFloatingAreaModes,
	places: WorkbenchFloatingAreaPlaces,
	rootReference: React.RefObject<HTMLElement | null>,
): void {
	// A request that names an Area, as a control from the Session does, brings it in front first.
	// A request that names a docked Area makes way for it.
	React.useLayoutEffect(
		() =>
			runtime.bindAreaShow((terminalContextId) =>
				terminalContextId !== null &&
				shownWorkspace(runtime)?.floatingTerminalContextIds?.includes(terminalContextId) === true
					? bringForward(runtime, modes, places, terminalContextId)
					: makeWay(runtime, modes),
			),
		[modes, places, runtime],
	);
	// The docked Area that last had the keys, which takes them back from a window shrunk away.
	const lastDockedReference = React.useRef<string | null>(null);
	React.useEffect(() => {
		const root = rootReference.current;
		if (root === null) return undefined;
		const { ownerDocument } = root;
		const take = (event: Event): void => {
			const { target } = event;
			if (!(target instanceof Element) || !root.contains(target)) return;
			// A folded Area's name moves the keys itself, to that Area or back.
			if (target.closest('[data-slot="workbench-folded-areas"]') !== null) return;
			const floating = target.closest('[data-slot="workbench-floating-window"]');
			const docked = floating === null ? target.closest(DOCKED_AREA) : null;
			// The File Bar's window, as the docked File Bar, leaves the keys' Area as it was.
			if (floating !== null) {
				const area = floating.getAttribute('data-terminal-context-id');
				if (area !== null) runtime.focusArea(area);
			} else if (docked !== null) {
				const area = docked.getAttribute('data-terminal-context-id');
				lastDockedReference.current = area;
				runtime.focusArea(area);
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
		let shown: DockedTabs = { shown: new Map(), tabs: [], workspaceId: null };
		let unsubscribeTabs: readonly (() => void)[] = [];
		const follow = (): void => {
			const next = dockedTabs(runtime);
			if (
				next.tabs.length !== shown.tabs.length ||
				next.tabs.some((tabs, index) => tabs !== shown.tabs[index])
			) {
				for (const unsubscribeEach of unsubscribeTabs) unsubscribeEach();
				unsubscribeTabs = next.tabs.map((tabs) => tabs.subscribe(follow));
			}
			// Another Workspace shown leaves its windows as they were; only another Tab moves them.
			const moved = showsAnotherTab(shown, next);
			shown = next;
			if (moved) makeWay(runtime, modes);
		};
		follow();
		const unsubscribe = runtime.subscribe(follow);
		return () => {
			unsubscribe();
			for (const unsubscribeEach of unsubscribeTabs) unsubscribeEach();
		};
	}, [modes, runtime]);
	React.useEffect(
		() =>
			modes.subscribe(() => {
				const focused = runtime.getFocusedArea();
				if (focused !== null && modes.modeOf(focused) === 'pip') {
					runtime.focusArea(lastDockedReference.current);
				}
			}),
		[modes, runtime],
	);
}
