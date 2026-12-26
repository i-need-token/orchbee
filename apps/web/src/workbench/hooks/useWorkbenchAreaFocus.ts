import type { TabModel } from '@orchbee/tab-strip';
import * as React from 'react';

import { listWorkspaceDockedContexts, workspaceHoldsArea } from '../../project-workspace';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import {
	listenForWorkbenchFocus,
	resolveWorkbenchFloatingAreaFromTarget,
} from '../utils/workbench-focus-dom';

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

/** The Tabs of each docked Area of the shown Workspace and the one it shows, by its Area. */
interface DockedTabs {
	readonly areas: ReadonlyMap<string, { readonly shownId: string | null; readonly tabs: TabModel }>;
	readonly workspaceId: string | null;
}

function dockedTabs(runtime: WorkbenchProjectWorkspaceRuntime): DockedTabs {
	const workspace = shownWorkspace(runtime);
	const areas = new Map<string, { readonly shownId: string | null; readonly tabs: TabModel }>();
	for (const terminalContextId of workspace === undefined
		? []
		: listWorkspaceDockedContexts(workspace)) {
		const tabs = runtime.getTerminalContext(terminalContextId)?.tabModel;
		if (tabs === undefined) continue;
		areas.set(terminalContextId, { shownId: tabs.getSnapshot().activeTabId, tabs });
	}
	return { areas, workspaceId: workspace?.id ?? null };
}

/**
 * Whether a docked Area kept in both shows another Tab, the same Workspace shown. One that shows the
 * next Tab because its own left, closed or moved, or ended by its program, was not asked to, and
 * neither was one that had none and shows the first another Client or an Agent opens there.
 */
function showsAnotherTab(before: DockedTabs, after: DockedTabs): boolean {
	if (after.workspaceId === null || after.workspaceId !== before.workspaceId) return false;
	for (const [area, { shownId, tabs }] of after.areas) {
		const earlier = before.areas.get(area)?.shownId ?? null;
		if (earlier === null || shownId === null || shownId === earlier) continue;
		if (tabs.getSnapshot().tabs.some((tab) => tab.id === earlier)) return true;
	}
	return false;
}

/**
 * Keeps which Area of Tabs this window's keys act on, as the spec's click-to-focus rule has it: a
 * press or focus inside an Area, the floating window's or a docked one's Tab row or Panels, gives it
 * the keys, and anywhere else, as the Sidebar or the File Bar, leaves them where they were. The
 * floating window's Area takes them as it shows large, and gives them back, as it shrinks or goes
 * behind this window's own views, to the docked Area that last had them; each Workspace keeps its own
 * while another shows. The window shrinks out of the way as another Workspace shows, as a docked Area
 * is asked to show another Tab or the person presses the one it shows, and as a request names a docked
 * Area.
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
		const take = (event: Event): void => {
			const { target } = event;
			if (!(target instanceof Element) || !root.contains(target)) return;
			const floating = resolveWorkbenchFloatingAreaFromTarget(target);
			if (floating !== null) {
				// Behind this window's own views only its Tab row shows, whose Tab brings it in front.
				if (windows.showsArea(floating)) runtime.focusArea(floating);
				return;
			}
			const docked = target.closest(DOCKED_AREA)?.getAttribute('data-terminal-context-id') ?? null;
			if (docked === null) return;
			const workspace = shownWorkspace(runtime);
			if (workspace !== undefined && pressesTab(event, target)) {
				windows.dispatch(workspace.id, { type: 'terminal-replaced' });
			}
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
		let shownId = shownWorkspace(runtime)?.id ?? null;
		const follow = (): void => {
			const left = shownId;
			shownId = shownWorkspace(runtime)?.id ?? null;
			if (left !== null && left !== shownId) windows.dispatch(left, { type: 'terminal-replaced' });
			for (const { areaId } of windows.getSnapshot().values()) {
				if (areaId === null) continue;
				if (windows.showsArea(areaId)) runtime.focusArea(areaId);
				else runtime.leaveArea(areaId);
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
		let shown: DockedTabs = { areas: new Map(), workspaceId: null };
		let unsubscribeTabs: readonly (() => void)[] = [];
		const follow = (): void => {
			const next = dockedTabs(runtime);
			const models = [...next.areas.values()].map(({ tabs }) => tabs);
			const followed = [...shown.areas.values()].map(({ tabs }) => tabs);
			if (
				models.length !== followed.length ||
				models.some((tabs, index) => tabs !== followed[index])
			) {
				for (const unsubscribeEach of unsubscribeTabs) unsubscribeEach();
				unsubscribeTabs = models.map((tabs) => tabs.subscribe(follow));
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
