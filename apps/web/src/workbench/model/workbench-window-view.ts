import type { FileBarViewId } from '../../file-bar';
import type { WorkbenchFloatingAreaMode } from './WorkbenchFloatingAreaModes';

/** Where something stands in the window, in CSS pixels from its top-left corner. */
export interface WorkbenchWindowBounds {
	readonly height: number;
	readonly width: number;
	readonly x: number;
	readonly y: number;
}

/** A floating window of the shown Workspace as the window draws it. */
export interface WorkbenchFloatingWindowView {
	/** Where it stands; null while it shows as picture in picture or is not drawn. */
	readonly bounds: WorkbenchWindowBounds | null;
	readonly mode: WorkbenchFloatingAreaMode;
	/** Its place among the shown Workspace's floating windows, 0 the lowest. */
	readonly stack: number;
}

/** What the mounted Workbench draws of the shown Workspace that the Workbench's state does not hold. */
export interface WorkbenchWindowView {
	readonly fileBar: {
		/** Whether the keys are in the File Bar. */
		readonly focused: boolean;
		/** Drawn; asked for but folded away for want of room; or not drawn at all. */
		readonly visibility: 'folded' | 'hidden' | 'visible';
		/** The view it shows while drawn; null while it is not. */
		readonly view: FileBarViewId | null;
	};
	/** Each floating window, the File Bar's included, by its Area. */
	readonly floating: ReadonlyMap<string, WorkbenchFloatingWindowView>;
	/** The docked Areas kept out of view: folded for want of room, or behind the maximized one. */
	readonly hiddenAreas: ReadonlySet<string>;
	/** The docked Area maximized over the others; null for none. */
	readonly maximizedArea: string | null;
	/** The folded Area shown over the layout; null for none. */
	readonly overArea: string | null;
	/**
	 * The page the window's Peek shows over the layout: its content once Desktop named it, null before;
	 * null for no Peek.
	 */
	readonly peek: { readonly contentId: string | null } | null;
	/** The window's size in CSS pixels. */
	readonly size: { readonly height: number; readonly width: number };
}
