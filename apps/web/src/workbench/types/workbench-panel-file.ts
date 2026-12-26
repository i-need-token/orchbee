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
	/** The place for the file's own title actions in the Panel's title bar; null while there is none. */
	readonly titleActions: HTMLElement | null;
	/** How many buttons that place has room for; absent, it has room for them all. */
	readonly titleActionsMost?: number | undefined;
	/** Takes the rows of the file's More Actions into the Panel's menu, null while there are none. */
	readonly offerTitleMenu: (rows: ReactNode) => void;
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
