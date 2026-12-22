import type { ReactNode } from 'react';

/** A Panel that shows a file content, with its body, which the content's view fills. */
export interface WorkbenchPanelFile {
	readonly body: HTMLElement;
	readonly content: {
		readonly contentId: string;
		/** Null until a window names the view of a file a layout placed by its path. */
		readonly editor: string | null;
		readonly label: string;
		readonly machine: string;
	};
	readonly panelId: string;
	/**
	 * The place for the file's own title actions, in the Panel's title bar or, for a file alone in its
	 * Tab, at the end of the Tab's row; null while there is none.
	 */
	readonly titleActions: HTMLElement | null;
	/** How many buttons that place has room for; absent, it has room for them all. */
	readonly titleActionsMost?: number | undefined;
	/** The size of the controls there. */
	readonly titleActionsSize: 'icon-sm' | 'icon-xs';
	/**
	 * Takes the rows of the file's More Actions into the menu that place has of its own, null while
	 * there are none; absent where it has none.
	 */
	readonly offerTitleMenu?: ((rows: ReactNode) => void) | undefined;
}

/** Where a Panel's file stands: in which Tab of which Area. */
export interface WorkbenchPanelFilePlace {
	/** Whether that Tab is pinned. */
	readonly pinned: boolean;
	/** Whether this window shows its Panel now, rather than another Tab. */
	readonly shown: boolean;
	readonly tabId: string;
	readonly terminalContextId: string;
}

/** The views of file contents, as the Panels that show them reach them. */
export interface WorkbenchPanelFileViews {
	/** Tells the views of a Panel that shows a file content, until the returned function runs. */
	readonly attach: (file: WorkbenchPanelFile) => () => void;
	/**
	 * Shows a content's view in a Panel's body as it was in the Panel before, until the returned function
	 * runs. A Panel that `waits`, as its Tab is not in sight yet, has the view only while no other does.
	 */
	readonly stand: (contentId: string, body: HTMLElement, waits: boolean) => () => void;
}

/** Where a file alone in its Tab puts its title actions: the end of the Tab's row. */
export interface WorkbenchRowContentPlace {
	readonly element: HTMLElement;
	/** How many buttons the row has room for there. */
	readonly most: number;
	/** Takes the rows of the file's More Actions into the row's own menu; absent where it has none. */
	readonly offerMenu?: ((rows: ReactNode) => void) | undefined;
}
