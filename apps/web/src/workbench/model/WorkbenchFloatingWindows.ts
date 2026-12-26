import {
	closeFloatingFrameMode,
	createFloatingFrameMode,
	openFloatingFrameMode,
	transitionFloatingFrameMode,
	type FloatingFrameMode,
	type FloatingFrameModeEvent,
} from '../../floating-frame';
import {
	NO_OWN_VIEWS,
	NO_ROW_ORDER,
	sameRowIds,
	sameRowOwnViews,
	type WorkbenchOwnViewRowOrder,
	type WorkbenchOwnViewRowSource,
	type WorkbenchRowOwnViews,
} from './workbench-own-view-row';
import { WorkbenchDockedOwnViews } from './WorkbenchDockedOwnViews';

/** What a floating window shows: a Tab of its Area, or one of the views this Client alone holds. */
export type WorkbenchFloatingWindowFront = 'area' | 'own-views';

/** A Workspace's floating window as this Client shows it. */
export interface WorkbenchFloatingWindow {
	/** Its Area of Tabs, by its terminal context; null while it holds only the Client's own views. */
	readonly areaId: string | null;
	readonly front: WorkbenchFloatingWindowFront;
	readonly mode: FloatingFrameMode;
	readonly ownViews: WorkbenchRowOwnViews;
	/** What was in front, the latest first: an own view by its id, null for a Tab of the Area. */
	readonly recent: readonly (string | null)[];
	readonly rowOrder: WorkbenchOwnViewRowOrder;
}

const NO_AREAS: ReadonlyMap<string, string> = new Map();

/** Hears a docked Area a request named, by its Workspace and its terminal context. */
type DockedAskListener = (workspaceId: string, terminalContextId: string) => void;

/** Whether a floating window shows its Area's Tabs large, rather than shrunk or behind own views. */
function showsFloatingArea({ front, mode }: WorkbenchFloatingWindow): boolean {
	return mode.kind === 'open' && front === 'area';
}

/**
 * The window as it calls its own views once they are `ownViews`: one that takes the place of another, as
 * the file a new one was saved as does, is that view.
 */
function withViewsRenamed(
	window: WorkbenchFloatingWindow,
	{ tabs }: WorkbenchRowOwnViews,
): WorkbenchFloatingWindow {
	const { ownViews, recent, rowOrder } = window;
	const index = ownViews.tabs.findIndex(({ id }, at) => id !== tabs[at]?.id);
	const from = ownViews.tabs[index]?.id;
	const to = tabs[index]?.id;
	if (from === undefined || to === undefined || ownViews.tabs.length !== tabs.length) return window;
	if (tabs.some(({ id }) => id === from)) return window;
	const nameNow = <Id extends string | null>(id: Id): Id | string => (id === from ? to : id);
	return {
		...window,
		ownViews: { ...ownViews, shownId: nameNow(ownViews.shownId) },
		recent: recent.map(nameNow),
		rowOrder: {
			kept: rowOrder.kept.map(nameNow),
			proposed: rowOrder.proposed?.map(nameNow) ?? null,
		},
	};
}

/** What is in front once the own views are `ownViews`: what was before one that closed in front. */
function frontWithout(
	{ areaId, front, ownViews, recent }: WorkbenchFloatingWindow,
	{ tabs }: WorkbenchRowOwnViews,
): WorkbenchFloatingWindowFront {
	const held = new Set<string | null>(tabs.map(({ id }) => id));
	if (areaId === null || front === 'area' || held.has(ownViews.shownId)) return front;
	return recent.find((each) => each === null || held.has(each)) === null ? 'area' : front;
}

function sameWindow(first: WorkbenchFloatingWindow, second: WorkbenchFloatingWindow): boolean {
	return (
		first.areaId === second.areaId &&
		first.front === second.front &&
		first.mode === second.mode &&
		sameRowOwnViews(first.ownViews, second.ownViews) &&
		sameRowIds(first.rowOrder.kept, second.rowOrder.kept) &&
		sameRowIds(first.rowOrder.proposed, second.rowOrder.proposed)
	);
}

/**
 * The floating window of each Workspace: the one pop-up that holds the Workspace's floating Area of
 * Tabs and the views this Client alone has. It is there while it holds either. It lies large over the
 * layout or shrinks to picture-in-picture, and keeps the tier it was last large at. Large, it has the
 * keys from when it comes up until the person takes them into the layout beside it, where it stays
 * open, and again once they go back into it. One that nothing
 * here asked to show, which another Client or an Agent opened or a later run finds, starts shrunk, so
 * the terminal keeps the keys; one that appears while this Client waits for what it asked for starts
 * large, as does the one this window was left large with. Beside the windows it keeps the views this
 * Client alone holds in the rows of docked Areas, which a request for such an Area's Tabs goes behind.
 */
export class WorkbenchFloatingWindows {
	/** A Workspace's window that holds nothing. */
	private readonly closed: WorkbenchFloatingWindow = {
		areaId: null,
		front: 'area',
		mode: createFloatingFrameMode(),
		ownViews: NO_OWN_VIEWS,
		recent: [],
		rowOrder: NO_ROW_ORDER,
	};
	private readonly askListeners = new Set<DockedAskListener>();
	/** The Workspaces whose keys the person took into the layout beside their large window. */
	private beside: ReadonlySet<string> = new Set();
	private expected = 0;
	private readonly listeners = new Set<() => void>();
	private readonly rows = new Map<string, WorkbenchOwnViewRowSource>();
	private windows: ReadonlyMap<string, WorkbenchFloatingWindow> = new Map();

	/** Takes the floating Areas there already, by their Workspaces, which it finds as any other. */
	public constructor(areas: ReadonlyMap<string, string> = NO_AREAS) {
		this.followAreas(areas);
	}

	/** The views this Client alone holds in the rows of docked Areas, as a new file made there. */
	public readonly docked = new WorkbenchDockedOwnViews();

	public readonly getSnapshot = (): ReadonlyMap<string, WorkbenchFloatingWindow> => this.windows;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	public readonly of = (workspaceId: string): WorkbenchFloatingWindow =>
		this.windows.get(workspaceId) ?? this.closed;

	/** Whether an Area of Tabs shows large in its floating window; false for a docked one too. */
	public readonly showsArea = (terminalContextId: string): boolean => {
		for (const window of this.windows.values()) {
			if (window.areaId === terminalContextId) return showsFloatingArea(window);
		}
		return false;
	};

	/**
	 * Whether the keys are in the layout beside a Workspace's large window, or beside the file
	 * overlay's own frame where Workspaces have no Areas, rather than in it. It says nothing of a
	 * window that is shrunk or away, which takes the keys as it next comes up large.
	 */
	public readonly keysBeside = (workspaceId: string): boolean => this.beside.has(workspaceId);

	/** The person's keys went into a Workspace's docked layout, or into its window. */
	public readonly keysWent = (workspaceId: string, to: 'layout' | 'window'): void => {
		if (this.setKeysBeside(workspaceId, to === 'layout')) this.notify();
	};

	/**
	 * A request named a docked Area of a Workspace, as a jump to an Agent does: the keys go there, and
	 * who hears it lets the window give way where it lies mostly over what was asked for.
	 */
	public readonly askDocked = (workspaceId: string, terminalContextId: string): void => {
		this.keysWent(workspaceId, 'layout');
		for (const listener of this.askListeners) listener(workspaceId, terminalContextId);
		// What was asked for is a Tab of the Area, which shows in front of this Client's views there.
		this.docked.showArea(terminalContextId);
	};

	/**
	 * A request named a view this Client alone holds in the row of a docked Area: the keys go there,
	 * the view comes in front in its row, and who hears it lets the window give way as for a Tab of
	 * that Area. It answers the Area; null for a view that no docked row holds.
	 */
	public readonly askDockedView = (workspaceId: string, tabId: string): string | null => {
		const areaId = this.docked.holderOf(tabId);
		if (areaId === null) return null;
		this.keysWent(workspaceId, 'layout');
		for (const listener of this.askListeners) listener(workspaceId, areaId);
		this.docked.showView(tabId);
		return areaId;
	};

	/** Hears each docked Area a request names, by its Workspace and its terminal context. */
	public readonly subscribeDockedAsks = (listener: DockedAskListener): (() => void) => {
		this.askListeners.add(listener);
		return () => {
			this.askListeners.delete(listener);
		};
	};

	/** Whether an Area of Tabs is a floating window's. */
	public readonly holdsArea = (terminalContextId: string): boolean => {
		for (const { areaId } of this.windows.values()) if (areaId === terminalContextId) return true;
		return false;
	};

	public readonly dispatch = (workspaceId: string, event: FloatingFrameModeEvent): void => {
		const window = this.of(workspaceId);
		this.put(workspaceId, { ...window, mode: transitionFloatingFrameMode(window.mode, event) });
	};

	/** Shows a Workspace's window large, with its Area or this Client's own views in front. */
	public readonly show = (workspaceId: string, front: WorkbenchFloatingWindowFront): void => {
		const window = this.of(workspaceId);
		if (front === 'area' ? window.areaId === null : window.ownViews.tabs.length === 0) return;
		this.put(workspaceId, { ...window, front, mode: openFloatingFrameMode(window.mode) });
	};

	/**
	 * Puts a Workspace's Area in front of this Client's own views in its window, as large or small as
	 * the window is, and answers whether it shows large.
	 */
	public readonly bringForward = (workspaceId: string): boolean => {
		const window = this.of(workspaceId);
		if (window.areaId === null) return false;
		this.put(workspaceId, { ...window, front: 'area' });
		return window.mode.kind === 'open';
	};

	/**
	 * Whether what a drag drops into a Workspace's window stays small there, as it does unless the
	 * window is large already: a closed one opens as picture-in-picture where the drag showed it.
	 */
	public readonly takesDropSmall = (workspaceId: string): boolean =>
		this.of(workspaceId).mode.kind !== 'open';

	/** Follows which Area of Tabs floats in each Workspace. */
	public readonly followAreas = (areas: ReadonlyMap<string, string>): void => {
		for (const workspaceId of new Set([...this.windows.keys(), ...areas.keys()])) {
			const before = this.of(workspaceId);
			const areaId = areas.get(workspaceId) ?? null;
			if (before.areaId === areaId) continue;
			this.put(workspaceId, this.withArea(before, areaId));
		}
	};

	/**
	 * Follows the views this Client alone holds in a Workspace: none, or which and whether they show
	 * large, which brings them in front of the Area's Tabs. Shrunk, they leave the Area in front where
	 * it was.
	 */
	public readonly followOwnViews = (
		workspaceId: string,
		shown: FloatingFrameMode['kind'],
		ownViews: WorkbenchRowOwnViews,
	): void => {
		const before = this.of(workspaceId);
		const { areaId, front, mode } = before;
		if (shown === 'closed') {
			if (before.ownViews.tabs.length === 0) return;
			this.put(workspaceId, {
				...before,
				front: 'area',
				mode: areaId === null ? closeFloatingFrameMode(mode) : mode,
				ownViews: NO_OWN_VIEWS,
				rowOrder: NO_ROW_ORDER,
			});
			return;
		}
		if (shown === 'open') {
			const open = openFloatingFrameMode(mode);
			this.put(workspaceId, { ...before, front: 'own-views', mode: open, ownViews });
			return;
		}
		if (areaId !== null && front === 'area') {
			this.put(workspaceId, { ...before, ownViews });
			return;
		}
		this.put(workspaceId, {
			...before,
			front: 'own-views',
			mode: mode.kind === 'pip' ? mode : { ...mode, kind: 'pip' },
			ownViews,
		});
	};

	/**
	 * Follows which views this Client alone holds in a window that holds some. One that closes in front
	 * gives way to what was in front before it, be that a Tab of the Area.
	 */
	public readonly renewOwnViews = (workspaceId: string, ownViews: WorkbenchRowOwnViews): void => {
		const before = this.of(workspaceId);
		if (before.ownViews.tabs.length === 0 || ownViews.tabs.length === 0) return;
		const window = withViewsRenamed(before, ownViews);
		this.put(workspaceId, { ...window, front: frontWithout(window, ownViews), ownViews });
	};

	/** Keeps the order a window's row holds its Tabs in, which settles any change it waited for. */
	public readonly keepRowOrder = (workspaceId: string, ids: readonly string[]): void => {
		this.put(workspaceId, {
			...this.of(workspaceId),
			rowOrder: { kept: ids, proposed: null },
		});
	};

	/** The order a window's row takes once the Area's Session has made a change; null for none. */
	public readonly proposeRowOrder = (workspaceId: string, ids: readonly string[] | null): void => {
		const window = this.of(workspaceId);
		this.put(workspaceId, { ...window, rowOrder: { ...window.rowOrder, proposed: ids } });
	};

	/** A Workspace's window as the one row of its Tabs keeps it, the same while the Workspace is there. */
	public readonly rowOf = (workspaceId: string): WorkbenchOwnViewRowSource => {
		const held = this.rows.get(workspaceId);
		if (held !== undefined) return held;
		const row: WorkbenchOwnViewRowSource = {
			keepOrder: (ids) => {
				this.keepRowOrder(workspaceId, ids);
			},
			proposeOrder: (ids) => {
				this.proposeRowOrder(workspaceId, ids);
			},
			read: () => this.of(workspaceId),
			showArea: () => {
				this.bringForward(workspaceId);
			},
			subscribe: this.subscribe,
		};
		this.rows.set(workspaceId, row);
		return row;
	};

	/** Drops the windows of Workspaces that are gone. */
	public readonly retain = (workspaceIds: ReadonlySet<string>): void => {
		for (const workspaceId of this.rows.keys()) {
			if (!workspaceIds.has(workspaceId)) this.rows.delete(workspaceId);
		}
		const kept = [...this.windows].filter(([workspaceId]) => workspaceIds.has(workspaceId));
		const beside = [...this.beside].filter((workspaceId) => workspaceIds.has(workspaceId));
		if (kept.length === this.windows.size && beside.length === this.beside.size) return;
		this.windows = new Map(kept);
		this.beside = new Set(beside);
		this.notify();
	};

	/** Waits for what this Client asked to show in a window, until the returned function runs. */
	public readonly expect = (): (() => void) => {
		this.expected += 1;
		let waiting = true;
		return () => {
			if (!waiting) return;
			waiting = false;
			this.expected -= 1;
		};
	};

	/** Whether this Client waits for what it asked to show in a window. */
	public readonly expects = (): boolean => this.expected > 0;

	private withArea(
		before: WorkbenchFloatingWindow,
		areaId: string | null,
	): WorkbenchFloatingWindow {
		const { mode, ownViews } = before;
		if (areaId === null) {
			return ownViews.tabs.length > 0
				? { ...before, areaId, front: 'own-views' }
				: { ...before, areaId, front: 'area', mode: closeFloatingFrameMode(mode) };
		}
		if (this.expected > 0) {
			return { ...before, areaId, front: 'area', mode: openFloatingFrameMode(mode) };
		}
		return mode.kind === 'closed'
			? { ...before, areaId, front: 'area', mode: { ...mode, kind: 'pip' } }
			: { ...before, areaId };
	}

	private put(workspaceId: string, window: WorkbenchFloatingWindow): void {
		const before = this.of(workspaceId);
		if (sameWindow(before, window)) return;
		const inFront = window.front === 'area' ? null : window.ownViews.shownId;
		const recent = [inFront, ...window.recent.filter((each) => each !== inFront)];
		this.windows = new Map(this.windows).set(workspaceId, { ...window, recent });
		// A window that comes up large has the keys.
		if (window.mode.kind === 'open' && before.mode.kind !== 'open') {
			this.setKeysBeside(workspaceId, false);
		}
		this.notify();
	}

	/** Whether that changed where a Workspace's keys are. */
	private setKeysBeside(workspaceId: string, beside: boolean): boolean {
		if (this.beside.has(workspaceId) === beside) return false;
		const next = new Set(this.beside);
		if (beside) next.add(workspaceId);
		else next.delete(workspaceId);
		this.beside = next;
		return true;
	}

	private notify(): void {
		for (const listener of this.listeners) listener();
	}
}
