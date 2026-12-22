import { PointerDragKind } from '../../pointer-drag';
import type {
	WorkbenchAreaDestination,
	WorkbenchAreaReference,
	WorkbenchTabDestination,
} from '../types/workbench-authority';
import type { WorkbenchDragGhost } from '../types/workbench-drag-ghost';

/** A side of an Area, where a drop beside it goes. */
export type WorkbenchAreaSide = Extract<WorkbenchAreaDestination, { kind: 'edge' }>['direction'];

/**
 * A Tab, or a whole Tab Group by its name, that a drag carries out of its Area's Tab row, by the place
 * this window showed it at as the drag left the row.
 */
export interface WorkbenchTabDragPayload {
	/** Whether it is all a docked Area holds, so a new Area beside that one would change nothing. */
	readonly aloneInArea: boolean;
	readonly ghost: WorkbenchDragGhost;
	/** Whether the floating window holds it already, so moving it there would change nothing. */
	readonly inFloatingWindow: boolean;
	/** Moves it there through the Tab's move Action, as its Move to list does, and settles with it. */
	readonly move: (destination: WorkbenchTabDestination) => Promise<unknown>;
	/**
	 * Moves it to the end of another Workspace's first Area of Tabs, as a drop on that Workspace in the
	 * Sidebar does; its own Workspace takes nothing that way.
	 */
	readonly moveToWorkspace: (workspaceId: string) => Promise<unknown> | undefined;
	/** Whether it stands among the pinned Tabs, where it lands in another Area too. */
	readonly pinned: boolean;
	/**
	 * Puts it back in its own Tab row at `index`, a boundary in the row's order as it stands, as a
	 * drag that never left the row reorders it there.
	 */
	readonly returnTo: (index: number) => void;
	readonly terminalContextId: string;
	readonly workspaceId: string;
}

/** Drags of a Tab, or a Tab Group by its name, that left their Area's Tab row. */
export const WORKBENCH_TAB_DRAG = new PointerDragKind<WorkbenchTabDragPayload>();

/**
 * Where a release on a docked Area's edge moves a whole Area: beside that Area on that side, or, for
 * the File Bar on a left or right edge that is the layout's own, along that side of the whole layout.
 */
type WorkbenchAreaEdgeDrop =
	| {
			readonly kind: 'beside';
			readonly side: WorkbenchAreaSide;
			readonly target: WorkbenchAreaReference;
	  }
	| { readonly kind: 'layout-edge'; readonly side: 'left' | 'right' };

/** A whole docked Area a drag carries: an Area of Tabs by its Tab row's blank space, or the File Bar. */
export interface WorkbenchAreaDragPayload {
	readonly area: WorkbenchAreaReference;
	/**
	 * Where a release on the `side` edge of the docked Area `target` moves it; null where that would
	 * leave the layout as it is.
	 */
	readonly edgeDrop: (
		target: WorkbenchAreaReference,
		side: WorkbenchAreaSide,
	) => WorkbenchAreaEdgeDrop | null;
	/**
	 * Moves it into the floating window with all its Tabs, as its Area menu does, and settles with it;
	 * null for the File Bar and for a layout's only Area of Tabs, which stay docked.
	 */
	readonly float: (() => Promise<unknown>) | null;
	/** The Tab an Area of Tabs shows; null for the File Bar. */
	readonly ghost: WorkbenchDragGhost | null;
	/**
	 * Moves its Tabs to the end of another Area of Tabs, as its Area menu's merge does, and settles
	 * with it; the File Bar has none.
	 */
	readonly merge: (targetTerminalContextId: string) => Promise<unknown> | undefined;
	/** Moves it there, as its Area menu does, and settles with it. */
	readonly relocate: (destination: WorkbenchAreaDestination) => Promise<unknown>;
	readonly workspaceId: string;
}

/** Drags of a whole docked Area. */
export const WORKBENCH_AREA_DRAG = new PointerDragKind<WorkbenchAreaDragPayload>();

/** How much of an Area each edge takes for a drop beside it, as an editor group's edges in VS Code. */
const AREA_EDGE_SHARE = 0.25;

/**
 * The side of `bounds` whose quarter at an edge `point` lies in, nearest first; null over the middle.
 */
export function workbenchAreaDropSide(
	bounds: DOMRectReadOnly,
	point: { readonly clientX: number; readonly clientY: number },
): WorkbenchAreaSide | null {
	if (bounds.width <= 0 || bounds.height <= 0) return null;
	const sides = [
		{ direction: 'left', share: (point.clientX - bounds.left) / bounds.width },
		{ direction: 'right', share: (bounds.right - point.clientX) / bounds.width },
		{ direction: 'above', share: (point.clientY - bounds.top) / bounds.height },
		{ direction: 'below', share: (bounds.bottom - point.clientY) / bounds.height },
	] as const;
	const nearest = sides.reduce((closest, side) => (side.share < closest.share ? side : closest));
	return nearest.share <= AREA_EDGE_SHARE ? nearest.direction : null;
}
