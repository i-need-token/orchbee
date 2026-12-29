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

/** Where a page opened from: another page's link or window, or a terminal's link, by its Presentation. */
type WorkbenchWebContentOpener =
	| { readonly contentId: string; readonly kind: 'page' }
	| { readonly kind: 'terminal'; readonly presentationId: string };

/**
 * Where a page opens: beside a Panel, by the Session's rule for the Panel to its right; a new Panel on
 * that side of one; a new Tab of an Area of Tabs at `index`, a boundary among its Tabs, or at its end;
 * or its Workspace's floating window, which opens with it where there is none.
 */
type WorkbenchWebContentDestination =
	| {
			readonly kind: 'beside';
			readonly panelId: string;
			readonly tabId: string;
			readonly terminalContextId: string;
	  }
	| {
			readonly direction: 'above' | 'below' | 'left' | 'right';
			readonly kind: 'split';
			readonly panelId: string;
			readonly tabId: string;
			readonly terminalContextId: string;
	  }
	| {
			readonly index?: number | undefined;
			readonly kind: 'new-tab';
			readonly terminalContextId: string;
	  }
	| { readonly kind: 'float' };

/** A page to open in a Workspace, as `content.web.open` names it. */
export interface WorkbenchWebContentOpen {
	readonly destination: WorkbenchWebContentDestination;
	/** The machine its `localhost` and LAN names resolve on: `local` or a saved machine. */
	readonly machine: string;
	readonly opener?: WorkbenchWebContentOpener | undefined;
	readonly profile: WorkbenchWebContentProfileChoice;
	/** An address of the web, or a file's; none for a new blank page. */
	readonly url?: string | undefined;
	readonly workspaceId: string;
}

/**
 * A page another Client asks this window to show, as the command line and the TUI of earlier releases
 * ask a window for a Peek.
 */
export interface WorkbenchRequestedPage extends Pick<
	WorkbenchWebContentOpen,
	'machine' | 'opener' | 'profile'
> {
	readonly url: string;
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

/** A named browser profile of the Session. */
export interface WorkbenchBrowserProfile {
	/**
	 * Whether it is being deleted: no page takes it while Desktop clears its sign-ins on every
	 * machine, and it stays listed until they are cleared, as after a clearing that failed.
	 */
	readonly deleting: boolean;
	readonly name: string;
	readonly profileId: string;
}

/** The Session's named browser profiles in the order they were created, as each change publishes them. */
export interface WorkbenchBrowserProfiles {
	readonly getSnapshot: () => readonly WorkbenchBrowserProfile[];
	readonly subscribe: (listener: () => void) => () => void;
}

/** The Session's commands on web pages and their browser profiles, offered where it serves them. */
export interface WorkbenchWebContents {
	/** Adds a named profile; what it answers is the new profile's identity. */
	readonly createProfile: (
		context: WebContentsContext,
		request: { readonly name: string },
	) => Promise<ActionResult<string>>;
	/**
	 * Deletes a named profile no page uses: it is marked as being deleted until Desktop cleared its
	 * sign-ins on every machine. Asked again of a profile being deleted, Desktop clears them again.
	 */
	readonly deleteProfile: (
		context: WebContentsContext,
		request: { readonly profileId: string },
	) => Promise<ActionResult<void>>;
	readonly open: (
		context: WebContentsContext,
		request: WorkbenchWebContentOpen,
	) => Promise<ActionResult<WorkbenchWebContentOpened>>;
	/** Whether the Session keeps a page whose address is a file's. */
	readonly opensFiles: boolean;
	readonly profiles: WorkbenchBrowserProfiles;
	/**
	 * Opens a page's address again on another machine, `local` or a saved one, in a new instance. A
	 * page that asks before it is left refuses it `page-unsaved`, unless `leaveConfirmed` says the
	 * person chose to leave it once the Session knew it asks.
	 */
	readonly setMachine: (
		context: WebContentsContext,
		change: {
			readonly contentId: string;
			readonly leaveConfirmed?: boolean | undefined;
			readonly machine: string;
		},
	) => Promise<ActionResult<void>>;
	/** Opens a page's address again with another profile, in a new instance, as `setMachine` does. */
	readonly setProfile: (
		context: WebContentsContext,
		change: {
			readonly contentId: string;
			readonly leaveConfirmed?: boolean | undefined;
			readonly profile: WorkbenchWebContentProfileChoice;
		},
	) => Promise<ActionResult<void>>;
	/**
	 * Calls `listener` with the pages the Session knows ask before they are left, once it has read
	 * them and again as that changes, until the returned stop. A page is known once it asked.
	 */
	readonly watchPagesConfirmingLeave: (
		listener: (contentIds: ReadonlySet<string>) => void,
	) => () => void;
}
