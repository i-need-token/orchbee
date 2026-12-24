import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import type { ReactNode } from 'react';

import type { WorkbenchActionMenuEntry } from './workbench-action-menu';

type OwnViewTabsAnswer = ActionResult<void> | Promise<ActionResult<void>>;

/**
 * What the Tabs of the views this window alone holds, such as a new file's text, show in the floating
 * window's row, and what the row's own gestures and commands do with them.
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
	/** Moves them together among each other, to stand before one of them or, for null, last. */
	readonly move: (
		context: ActionExecutionContext,
		tabIds: readonly string[],
		before: string | null,
	) => OwnViewTabsAnswer;
	/** The one whose place the next view opened for a look takes; null for none. */
	readonly previewId: string | null;
	/** The menu of the row's blank space while the window holds only such views. */
	readonly rowMenu: () => readonly WorkbenchActionMenuEntry[];
	/** Shows one and gives it the keys. */
	readonly select: (context: ActionExecutionContext, tabId: string) => OwnViewTabsAnswer;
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
