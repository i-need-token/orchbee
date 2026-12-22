import { PointerDragKind } from '../../pointer-drag';
import type { WorkbenchContentDestination } from '../types/workbench-authority';
import type { WorkbenchDragGhost } from '../types/workbench-drag-ghost';

/**
 * A whole Panel a drag carries from its title bar, by the place this window showed it at as the drag
 * began, as the places outside its Tab's layout read it: an Area's Tab row takes it as a new Tab, a
 * Panel of another Tab beside it, and any other Panel's title bar or middle as a new Tab after the
 * Tab its Area shows. The Peek's page goes to the same places, from no place of the layout, so its
 * identities are empty.
 */
export interface WorkbenchPanelDragPayload {
	/** Whether it is its Tab's only Panel, so the move closes that Tab. */
	readonly aloneInTab: boolean;
	readonly ghost: WorkbenchDragGhost;
	/** Whether the floating window holds it already, so moving it there would change nothing. */
	readonly inFloatingWindow: boolean;
	/**
	 * Whether its own Tab's layout still carries the drag and moves it among that Tab's Panels, which
	 * then leave it to that layout; once a rest showed another Tab, the drag goes on by itself.
	 */
	readonly heldByItsTab: () => boolean;
	/**
	 * Moves it there through the Panel's Actions, and settles with them; a split names a Panel of
	 * another Tab.
	 */
	readonly move: (destination: WorkbenchContentDestination) => Promise<unknown> | undefined;
	readonly panelId: string;
	readonly tabId: string;
	readonly terminalContextId: string;
}

/**
 * Drags of a whole Panel, which move by the Panel layout's own pointer while it shows their Tab and
 * reach other places here.
 */
export const WORKBENCH_PANEL_DRAG = new PointerDragKind<WorkbenchPanelDragPayload>();
