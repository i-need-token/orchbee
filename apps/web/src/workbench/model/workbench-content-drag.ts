import { PointerDragKind } from '../../pointer-drag';
import type { WorkbenchContentDestination } from '../types/workbench-authority';

/** A Panel content a drag carries, by the place this window showed it at as the drag began. */
export interface WorkbenchContentDragPayload {
	/** Whether it is alone in its Tab, so a new Tab of its own Area would change nothing. */
	readonly aloneInTab: boolean;
	/** Whether it is alone in a floating window of one Tab, so floating it would change nothing. */
	readonly aloneInWindow: boolean;
	readonly contentId: string;
	/** Moves it there through the Move to Action, as its menu does. */
	readonly move: (destination: WorkbenchContentDestination) => void;
	readonly panelId: string;
	/** Whether it is its Panel's only content, which a split of that Panel cannot take. */
	readonly sole: boolean;
	readonly tabId: string;
	readonly terminalContextId: string;
}

/** Drags of a Panel content, from its tab in the Panel's title bar. */
export const WORKBENCH_CONTENT_DRAG = new PointerDragKind<WorkbenchContentDragPayload>();

/**
 * A whole Panel a drag carries from its title bar, by the place this window showed it at as the drag
 * began, as the places outside its Tab's layout read it: an Area's Tab row takes it as a new Tab.
 */
export interface WorkbenchPanelDragPayload {
	/** Whether it is its Tab's only Panel, so the move closes that Tab. */
	readonly aloneInTab: boolean;
	/** Whether it is alone in a floating window of one Tab, so floating it would change nothing. */
	readonly aloneInWindow: boolean;
	readonly move: (
		destination: Extract<WorkbenchContentDestination, { kind: 'float' | 'new-tab' }>,
	) => void;
	readonly panelId: string;
	readonly tabId: string;
	readonly terminalContextId: string;
}

/** Drags of a whole Panel, which move by the Panel layout's own pointer and reach other places here. */
export const WORKBENCH_PANEL_DRAG = new PointerDragKind<WorkbenchPanelDragPayload>();
