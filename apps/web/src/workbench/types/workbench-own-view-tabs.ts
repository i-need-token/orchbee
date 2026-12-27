import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import type { ReactNode } from 'react';

import type { WorkbenchActionMenuEntry } from './workbench-action-menu';

type OwnViewTabsAnswer = ActionResult<void> | Promise<ActionResult<void>>;

/**
 * What the Tabs of the views this window alone holds, such as a new file's text, show in the row
 * that holds them, the floating window's or a docked Area's, and what the row's own gestures and
 * commands do with them.
 */
export interface WorkbenchOwnViewTabs {
	/**
	 * Closes them together, and asks once about the unsaved text among them, whose answer it waits for:
	 * `cancelled` where one stays.
	 */
	readonly close: (context: ActionExecutionContext, tabIds: readonly string[]) => OwnViewTabsAnswer;
	readonly icons: ReadonlyMap<string, ReactNode>;
	/** Keeps the one open for a look open from now on, as a double click on it asks. */
	readonly keep: (tabId: string) => void;
	/** The rows a Tab's menu adds for what its view shows. */
	readonly menuRows: (tabId: string) => readonly WorkbenchActionMenuEntry[];
	/**
	 * Moves them together among each other in the floating window's row, to stand before one of them
	 * or, for null, last.
	 */
	readonly move: (
		context: ActionExecutionContext,
		tabIds: readonly string[],
		before: string | null,
	) => OwnViewTabsAnswer;
	/** The one whose place the next view opened for a look takes; null for none. */
	readonly previewId: string | null;
	/** The menu of the blank space of the floating window's row while the window holds only such views. */
	readonly rowMenu: () => readonly WorkbenchActionMenuEntry[];
	/** Shows one and gives it the keys. */
	readonly select: (context: ActionExecutionContext, tabId: string) => OwnViewTabsAnswer;
	/** The same for a row of its Tab's menu, which asks once the menu has closed. */
	readonly selectFromMenu: (tabId: string) => void;
	/** Pins or unpins them in the floating window's row. */
	readonly setPinned: (
		context: ActionExecutionContext,
		tabIds: readonly string[],
		pinned: boolean,
	) => OwnViewTabsAnswer;
	/** Shows one and leaves the keys where they are. */
	readonly show: (tabId: string) => void;
	/** Those with unsaved text, or that list a file with some. */
	readonly unsavedIds: ReadonlySet<string>;
}
