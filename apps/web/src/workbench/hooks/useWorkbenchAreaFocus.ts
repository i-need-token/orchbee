import type { TabModel } from '@orchbee/tab-strip';
import * as React from 'react';

import { listWorkspaceDockedContexts } from '../../project-workspace';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import { resolveWorkbenchFloatingAreaFromTarget } from '../utils/workbench-focus-dom';

/** A docked Area of Tabs: its Tab row and the terminal area its Panels fill. */
const DOCKED_AREA = '[data-slot="workbench-docked-area"]';

/** Whether a press is the primary one on a Tab itself, not on a button it has. */
function pressesTab(event: Event, target: Element): boolean {
	return (
		event instanceof PointerEvent &&
		event.type === 'pointerdown' &&
		event.button === 0 &&
		target.closest('button') === null &&
		target.closest('[data-tab-id]') !== null
	);
}

/** The shown Workspace, if any. */
function shownWorkspace(runtime: WorkbenchProjectWorkspaceRuntime) {
	const { activeLocation, workspaces } = runtime.getSnapshot();
	return activeLocation.kind === 'workspace'
		? workspaces.find(({ id }) => id === activeLocation.workspaceId)
		: undefined;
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
 * press or focus inside an Area, the floating window's or a docked one's Tab row or Panels, gives it
 * the keys, and anywhere else, as the Sidebar or the File Bar, leaves them where they were. The
 * floating window's Area takes them as it shows large, and gives them back, as it shrinks or goes
 * behind this window's own views, to the docked Area that last had them. The window shrinks out of the
 * way as another Workspace shows, as a docked Area shows another Tab or the person presses the one it
 * shows, and as a request names a docked Area.
 */
export function useWorkbenchAreaFocus(
	runtime: WorkbenchProjectWorkspaceRuntime,
	windows: WorkbenchFloatingWindows,
	rootReference: React.RefObject<HTMLElement | null>,
	focusTerminal: () => void,
): void {
	// A request that names an Area, as a control from the Session does, brings it in front first.
	React.useLayoutEffect(
		() =>
			runtime.bindAreaShow((terminalContextId) => {
				const workspace = shownWorkspace(runtime);
				if (workspace === undefined) return false;
				const before = windows.of(workspace.id);
				if (
					terminalContextId !== null &&
					workspace.floatingTerminalContextId === terminalContextId
				) {
					windows.show(workspace.id, 'area');
				} else {
					windows.dispatch(workspace.id, { type: 'terminal-replaced' });
				}
				return windows.of(workspace.id) !== before;
			}),
		[runtime, windows],
	);
	React.useEffect(() => {
		const root = rootReference.current;
		if (root === null) return undefined;
		const { ownerDocument } = root;
		// A press that uncovers the docked Area gives it the keys as it ends: until then the press would
		// leave them on the Tab.
		let uncovered = false;
		const settle = (): void => {
			if (!uncovered) return;
			uncovered = false;
			focusTerminal();
		};
		const take = (event: Event): void => {
			if (event.type === 'pointerdown') uncovered = false;
			const { target } = event;
			if (!(target instanceof Element) || !root.contains(target)) return;
			const floating = resolveWorkbenchFloatingAreaFromTarget(target);
			if (floating !== null) {
				// Behind this window's own views only its Tab row shows, whose Tab brings it in front.
				if (windows.showsArea(floating)) runtime.focusArea(floating);
				return;
			}
			const docked = target.closest(DOCKED_AREA);
			if (docked === null) return;
			const workspace = shownWorkspace(runtime);
			if (workspace !== undefined && pressesTab(event, target)) {
				const before = windows.of(workspace.id);
				windows.dispatch(workspace.id, { type: 'terminal-replaced' });
				uncovered = windows.of(workspace.id) !== before;
			}
			runtime.focusArea(docked.getAttribute('data-terminal-context-id'));
		};
		ownerDocument.addEventListener('click', settle, true);
		ownerDocument.addEventListener('pointerdown', take, true);
		ownerDocument.addEventListener('focusin', take, true);
		return () => {
			ownerDocument.removeEventListener('click', settle, true);
			ownerDocument.removeEventListener('pointerdown', take, true);
			ownerDocument.removeEventListener('focusin', take, true);
		};
	}, [focusTerminal, rootReference, runtime, windows]);
	React.useLayoutEffect(() => {
		let shownId = shownWorkspace(runtime)?.id ?? null;
		const follow = (): void => {
			const workspace = shownWorkspace(runtime);
			const left = shownId;
			shownId = workspace?.id ?? null;
			if (left !== null && left !== shownId) windows.dispatch(left, { type: 'terminal-replaced' });
			if (workspace === undefined) return;
			const { areaId } = windows.of(workspace.id);
			if (areaId === null) return;
			const focused = runtime.getFocusedArea();
			if (windows.showsArea(areaId)) {
				if (focused !== areaId) runtime.focusArea(areaId);
			} else if (focused === areaId) {
				runtime.focusArea(runtime.getLastDockedArea());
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
			const { workspaceId } = next;
			// What this window moves into the floating window leaves another Tab shown where it was.
			const replaced = workspaceId !== null && showsAnotherTab(shown, next) && !windows.expects();
			shown = next;
			if (replaced) windows.dispatch(workspaceId, { type: 'terminal-replaced' });
		};
		follow();
		const unsubscribe = runtime.subscribe(follow);
		return () => {
			unsubscribe();
			for (const unsubscribeEach of unsubscribeTabs) unsubscribeEach();
		};
	}, [runtime, windows]);
}
