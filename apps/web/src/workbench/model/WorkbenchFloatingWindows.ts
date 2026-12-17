import {
	closeFloatingFrameMode,
	createFloatingFrameMode,
	openFloatingFrameMode,
	transitionFloatingFrameMode,
	type FloatingFrameMode,
	type FloatingFrameModeEvent,
} from '../../floating-frame';

/** What a floating window shows: a Tab of its Area, or one of the views this Client alone holds. */
export type WorkbenchFloatingWindowFront = 'area' | 'own-views';

/** A Workspace's floating window as this Client shows it. */
export interface WorkbenchFloatingWindow {
	/** Its Area of Tabs, by its terminal context; null while it holds only the Client's own views. */
	readonly areaId: string | null;
	readonly front: WorkbenchFloatingWindowFront;
	readonly mode: FloatingFrameMode;
	/** How many views that this Client alone has it holds, such as a new file's text. */
	readonly ownViews: number;
}

const NO_AREAS: ReadonlyMap<string, string> = new Map();

/** Whether a floating window shows its Area's Tabs large, rather than shrunk or behind own views. */
function showsFloatingArea({ front, mode }: WorkbenchFloatingWindow): boolean {
	return mode.kind === 'open' && front === 'area';
}

function sameWindow(first: WorkbenchFloatingWindow, second: WorkbenchFloatingWindow): boolean {
	return (
		first.areaId === second.areaId &&
		first.front === second.front &&
		first.mode === second.mode &&
		first.ownViews === second.ownViews
	);
}

/**
 * The floating window of each Workspace: the one pop-up that holds the Workspace's floating Area of
 * Tabs and the views this Client alone has. It is there while it holds either. It lies large over the
 * layout or shrinks to picture-in-picture, and keeps the tier it was last large at. One that nothing
 * here asked to show, which another Client or an Agent opened or a later run finds, starts shrunk, so
 * the terminal keeps the keys; one that appears while this Client waits for what it asked for starts
 * large.
 */
export class WorkbenchFloatingWindows {
	/** A Workspace's window that holds nothing. */
	private closed: WorkbenchFloatingWindow = {
		areaId: null,
		front: 'area',
		mode: createFloatingFrameMode(false),
		ownViews: 0,
	};
	private expected = 0;
	private readonly listeners = new Set<() => void>();
	private windows: ReadonlyMap<string, WorkbenchFloatingWindow> = new Map();

	/** Takes the floating Areas there already, by their Workspaces, which it finds as any other. */
	public constructor(areas: ReadonlyMap<string, string> = NO_AREAS) {
		this.followAreas(areas);
	}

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
		if (front === 'area' ? window.areaId === null : window.ownViews === 0) return;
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
	 * Follows the views this Client alone holds in a Workspace: none, or how many and whether they show
	 * large, which brings them in front of the Area's Tabs. Shrunk, they leave the Area in front where
	 * it was.
	 */
	public readonly followOwnViews = (
		workspaceId: string,
		shown: FloatingFrameMode['kind'],
		ownViews: number,
	): void => {
		const before = this.of(workspaceId);
		const { areaId, front, mode } = before;
		if (shown === 'closed') {
			if (before.ownViews === 0) return;
			this.put(workspaceId, {
				areaId,
				front: 'area',
				mode: areaId === null ? closeFloatingFrameMode(mode) : mode,
				ownViews: 0,
			});
			return;
		}
		if (shown === 'open') {
			const open = openFloatingFrameMode(mode);
			this.put(workspaceId, { areaId, front: 'own-views', mode: open, ownViews });
			return;
		}
		if (areaId !== null && front === 'area') {
			this.put(workspaceId, { ...before, ownViews });
			return;
		}
		this.put(workspaceId, {
			areaId,
			front: 'own-views',
			mode: mode.kind === 'pip' ? mode : { ...mode, kind: 'pip' },
			ownViews,
		});
	};

	/** Follows how many views this Client alone holds in a window that holds some. */
	public readonly countOwnViews = (workspaceId: string, ownViews: number): void => {
		const window = this.of(workspaceId);
		if (window.ownViews > 0 && ownViews > 0) this.put(workspaceId, { ...window, ownViews });
	};

	/** Drops the windows of Workspaces that are gone. */
	public readonly retain = (workspaceIds: ReadonlySet<string>): void => {
		const kept = [...this.windows].filter(([workspaceId]) => workspaceIds.has(workspaceId));
		if (kept.length === this.windows.size) return;
		this.windows = new Map(kept);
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

	/** Tells every window whether the Client offers left-expand, and starts later ones knowing it. */
	public readonly setLeftExpandOffered = (leftExpandOffered: boolean): void => {
		if (leftExpandOffered === this.closed.mode.leftExpandOffered) return;
		const follow = (window: WorkbenchFloatingWindow): WorkbenchFloatingWindow => ({
			...window,
			mode: transitionFloatingFrameMode(window.mode, { leftExpandOffered, type: 'layout-changed' }),
		});
		this.closed = follow(this.closed);
		this.windows = new Map([...this.windows].map(([id, window]) => [id, follow(window)]));
		this.notify();
	};

	private withArea(
		before: WorkbenchFloatingWindow,
		areaId: string | null,
	): WorkbenchFloatingWindow {
		const { mode, ownViews } = before;
		if (areaId === null) {
			return ownViews > 0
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
		if (sameWindow(this.of(workspaceId), window)) return;
		this.windows = new Map(this.windows).set(workspaceId, window);
		this.notify();
	}

	private notify(): void {
		for (const listener of this.listeners) listener();
	}
}
