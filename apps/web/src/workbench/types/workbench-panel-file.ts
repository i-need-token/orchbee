import type { ReactNode } from 'react';

import type { WorkbenchActionMenuCommand } from './workbench-action-menu';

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

/** A file's title in two parts, of which the folder gives way first where the room runs out. */
export interface WorkbenchPanelFileTitle {
	readonly folder: string;
	readonly name: string;
}

type WorkbenchTitledFile = WorkbenchPanelFile['content'] & { readonly path: string | null };

/** What the title bar of a Panel says and offers of the file the Panel shows. */
export interface WorkbenchPanelFileTitles {
	/** The rows that the menu of the file's own Tab has of it, read as a menu opens. */
	readonly rows: (content: WorkbenchTitledFile) => readonly WorkbenchActionMenuCommand[];
	/** The file's title with the folder it is in; null where its label says all there is. */
	readonly titleOf: (content: WorkbenchTitledFile) => WorkbenchPanelFileTitle | null;
}
