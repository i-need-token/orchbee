import type { FileBarViewId } from '../../file-bar';

/** Where something stands in the window, in CSS pixels from its top-left corner. */
export interface WorkbenchWindowBounds {
	readonly height: number;
	readonly width: number;
	readonly x: number;
	readonly y: number;
}

/** The shown Workspace's floating window as the window draws it. */
export interface WorkbenchFloatingWindowView {
	/** Its Area of Tabs, by its terminal context. */
	readonly areaId: string;
	/** Where it stands; null while it shows as picture in picture or is not drawn. */
	readonly bounds: WorkbenchWindowBounds | null;
	/** Over the whole window, over less of it, or shrunk to picture in picture. */
	readonly mode: 'expanded' | 'pip' | 'window';
	/** Whether its Area's Tabs show; false while a view this window alone holds shows in front. */
	readonly showsArea: boolean;
}

/** What the mounted Workbench draws of the shown Workspace that the Workbench's state does not hold. */
export interface WorkbenchWindowView {
	readonly fileBar: {
		/** Whether the keys are in the File Bar. */
		readonly focused: boolean;
		/** Drawn; asked for but put aside for want of room; or not drawn at all. */
		readonly visibility: 'folded' | 'hidden' | 'visible';
		/** The view it shows while drawn; null while it is not. */
		readonly view: FileBarViewId | null;
	};
	/** The floating window; null while it holds no Area of Tabs. */
	readonly floating: WorkbenchFloatingWindowView | null;
	/** The docked Areas kept out of view: behind the maximized one, or left out by the mobile layout. */
	readonly hiddenAreas: ReadonlySet<string>;
	/** The docked Area maximized over the others; null for none. */
	readonly maximizedArea: string | null;
	/**
	 * The page the window's Peek shows over the layout: its content once Desktop named it, null before;
	 * null for no Peek.
	 */
	readonly peek: { readonly contentId: string | null } | null;
	/** The window's size in CSS pixels. */
	readonly size: { readonly height: number; readonly width: number };
}
