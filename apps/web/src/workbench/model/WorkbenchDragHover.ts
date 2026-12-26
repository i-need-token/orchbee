import {
	showWorkbenchClientTarget,
	type WorkbenchClientTarget,
} from './workbench-client-selection';
import type { WorkbenchFloatingWindows } from './WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/** How long a drag rests over a Tab or a Workspace before it shows it. */
const REST_MS = 600;

/** What a drag rests over: a Tab of an Area's row, or a Workspace in the Sidebar. */
export type WorkbenchDragRest =
	| { readonly kind: 'tab'; readonly tabId: string; readonly terminalContextId: string }
	| { readonly kind: 'workspace'; readonly workspaceId: string };

function restKey(rest: WorkbenchDragRest): string {
	return rest.kind === 'tab'
		? `tab\u0000${rest.terminalContextId}\u0000${rest.tabId}`
		: `workspace\u0000${rest.workspaceId}`;
}

/** One drag: how to put back, newest last, what its rests showed. */
interface HoverDrag {
	/** The Area of Tabs the keys acted on as the drag began; null for the first docked one. */
	readonly area: string | null;
	readonly focused: Element | null;
	readonly undo: (() => void)[];
}

/**
 * Where a drag of a whole Tab, a whole Panel or the Peek's page goes on its way. Resting 0.6 s over a
 * Tab of an Area's row or over a Workspace in the Sidebar shows it, so the drag can drop into what it
 * shows, and a drag that leaves a floating window shrinks that window, which lies over the places the
 * drag goes to. A drag that ends without a drop shows again the Workspace and Tabs it started from,
 * gives the keys back to the Area they acted on and the keyboard to what held it, or, where what it
 * showed has gone, to that Area's terminal, and shows the floating windows again that it shrank, so it
 * leaves the window as it found it.
 */
export class WorkbenchDragHover {
	private drag: HoverDrag | null = null;
	private resting: { readonly key: string; readonly since: number; shown: boolean } | null = null;
	private readonly floatingWindows: WorkbenchFloatingWindows;
	private readonly returnKeys: () => void;
	private readonly runtime: WorkbenchProjectWorkspaceRuntime;

	/** `returnKeys` gives the keyboard to the terminal of the Area the keys act on. */
	public constructor(
		runtime: WorkbenchProjectWorkspaceRuntime,
		floatingWindows: WorkbenchFloatingWindows,
		returnKeys: () => void,
	) {
		this.runtime = runtime;
		this.floatingWindows = floatingWindows;
		this.returnKeys = returnKeys;
	}

	/** A drag started; the returned function ends it, saying whether it dropped. */
	public readonly begin = (ownerDocument: Document): ((dropped: boolean) => void) => {
		const drag: HoverDrag = {
			area: this.runtime.getFocusedArea(),
			focused: ownerDocument.activeElement,
			undo: [],
		};
		this.drag = drag;
		this.resting = null;
		return (dropped) => {
			if (this.drag !== drag) return;
			this.drag = null;
			this.resting = null;
			if (dropped || drag.undo.length === 0) return;
			for (const undo of drag.undo.reverse()) undo();
			if (drag.area !== null) this.runtime.focusArea(drag.area);
			const { focused } = drag;
			// What a rest showed instead may have taken the place of what held the keyboard.
			if (focused instanceof HTMLElement && focused.isConnected) {
				focused.focus({ preventScroll: true });
			} else {
				this.returnKeys();
			}
		};
	};

	/** The drag rests over `rest` now, or over nothing; 0.6 s over the same place shows it, once. */
	public readonly rest = (rest: WorkbenchDragRest | null): void => {
		const { drag } = this;
		if (drag === null) return;
		if (rest === null) {
			this.resting = null;
			return;
		}
		const key = restKey(rest);
		const now = performance.now();
		if (this.resting?.key !== key) {
			this.resting = { key, shown: false, since: now };
			return;
		}
		if (this.resting.shown || now - this.resting.since < REST_MS) return;
		this.resting.shown = true;
		const undo = this.show(rest);
		if (undo !== null) drag.undo.push(undo);
	};

	/**
	 * The drag left the Area `terminalContextId`. Where that is the Area a large floating window shows,
	 * the window shrinks out of the drag's way.
	 */
	public readonly leaveFloatingWindow = (terminalContextId: string): void => {
		for (const [workspaceId, { areaId }] of this.floatingWindows.getSnapshot()) {
			if (areaId !== terminalContextId) continue;
			this.shrinkFloatingWindow(workspaceId);
			return;
		}
	};

	/** The drag goes on over the layout: a Workspace's floating window, while large, shrinks for it. */
	public readonly shrinkFloatingWindow = (workspaceId: string): void => {
		const { drag, floatingWindows } = this;
		const { front, mode } = floatingWindows.of(workspaceId);
		if (drag === null || mode.kind !== 'open') return;
		const beside = floatingWindows.keysBeside(workspaceId);
		floatingWindows.dispatch(workspaceId, { type: 'gave-way' });
		drag.undo.push(() => {
			floatingWindows.show(workspaceId, front);
			// It comes back as it was left: beside what has the keys, where they were there.
			if (beside) floatingWindows.keysWent(workspaceId, 'layout');
		});
	};

	/** Shows what the drag rested over, and returns how to put back what that changed. */
	private show(rest: WorkbenchDragRest): (() => void) | null {
		const { floatingWindows, runtime } = this;
		const snapshot = runtime.getSnapshot();
		const origin = snapshot.activeLocation;
		let target: WorkbenchClientTarget;
		let tabBefore: { readonly tabId: string; readonly terminalContextId: string } | null = null;
		if (rest.kind === 'workspace') {
			const workspace = snapshot.workspaces.find(({ id }) => id === rest.workspaceId);
			if (
				workspace === undefined ||
				(origin.kind === 'workspace' && origin.workspaceId === rest.workspaceId)
			) {
				return null;
			}
			target = { kind: 'context', terminalContextId: workspace.terminalContextId };
		} else {
			const before = runtime.getTerminalContext(rest.terminalContextId)?.tabModel.getSnapshot();
			if (before === undefined || before.activeTabId === rest.tabId) return null;
			tabBefore =
				before.activeTabId === null
					? null
					: { tabId: before.activeTabId, terminalContextId: rest.terminalContextId };
			target = rest;
		}
		const windowsBefore = floatingWindows.getSnapshot();
		if (showWorkbenchClientTarget(runtime, target).kind !== 'shown') return null;
		return () => {
			if (tabBefore !== null) showWorkbenchClientTarget(runtime, { ...tabBefore, kind: 'tab' });
			if (origin.kind === 'workspace') {
				const workspace = runtime
					.getSnapshot()
					.workspaces.find(({ id }) => id === origin.workspaceId);
				if (workspace !== undefined) {
					showWorkbenchClientTarget(runtime, {
						kind: 'context',
						terminalContextId: workspace.terminalContextId,
					});
				}
			}
			for (const [workspaceId, { front, mode }] of windowsBefore) {
				if (mode.kind === 'open') floatingWindows.show(workspaceId, front);
			}
		};
	}
}
