import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';

/** As the authority's context: what a command may read of its Action, and its commit point. */
type WebContentsContext = Pick<ActionExecutionContext, 'markCommitted' | 'signal'>;

/**
 * The browser profile a page opens with: the Default one, a named one, or a Temporary instance, which
 * is a new blank one unless `temporaryId` names a live instance to share.
 */
export type WorkbenchWebContentProfileChoice =
	| { readonly kind: 'default' }
	| { readonly kind: 'named'; readonly profileId: string }
	| { readonly kind: 'temporary'; readonly temporaryId?: string | undefined };

/** A page to open in a Workspace, as `content.web.open` names it. */
export interface WorkbenchWebContentOpen {
	/** A new Tab of an Area of Tabs at `index`, a boundary among its Tabs, or at its end. */
	readonly destination: {
		readonly index?: number | undefined;
		readonly kind: 'new-tab';
		readonly terminalContextId: string;
	};
	/** The machine its `localhost` and LAN names resolve on: `local` or a saved machine. */
	readonly machine: string;
	/** The page whose link or window opened it. */
	readonly opener?: { readonly contentId: string } | undefined;
	readonly profile: WorkbenchWebContentProfileChoice;
	/** None for a new blank page. */
	readonly url?: string | undefined;
	readonly workspaceId: string;
}

/** Where a page stands once it opened, or the Tab where the same page already stood. */
export interface WorkbenchWebContentOpened {
	readonly contentId: string;
	/**
	 * Whether the same address, machine and profile was open already where the page would land, which
	 * then shows again without loading anew.
	 */
	readonly existing: boolean;
	readonly panelId: string;
	readonly tabId: string;
	readonly terminalContextId: string;
}

/** The Session's commands on web pages, offered where it serves them. */
export interface WorkbenchWebContents {
	readonly open: (
		context: WebContentsContext,
		request: WorkbenchWebContentOpen,
	) => Promise<ActionResult<WorkbenchWebContentOpened>>;
	/** Opens a page's address again on another machine, `local` or a saved one, in a new instance. */
	readonly setMachine: (
		context: WebContentsContext,
		change: { readonly contentId: string; readonly machine: string },
	) => Promise<ActionResult<void>>;
}
