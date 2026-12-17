import type { ActionInvocationSource } from '@orchbee/actions';

import type { WorkbenchActionMenuCommand } from './workbench-action-menu';
import type { WorkbenchShortcutPlatform } from './workbench-shortcut-platform';
import type {
	WorkbenchBrowserProfiles,
	WorkbenchWebContentProfileChoice,
} from './workbench-web-contents';

/**
 * A page's own rows of a menu, by its content: Open in System Browser and Copy URL, where they
 * apply; none for a blank page. Each row runs its action from `source`.
 */
export type WorkbenchWebPageMenu = (
	contentId: string,
	source: ActionInvocationSource,
) => readonly WorkbenchActionMenuCommand[];

/** What a running page does from its address bar, its `⋯` menu or its keys. */
export type WorkbenchWebPageCommand =
	| 'actual-size'
	| 'back'
	| 'close-debug-connection'
	| 'devtools'
	| 'forward'
	| 'reload'
	| 'stop'
	| 'zoom-in'
	| 'zoom-out';

/** A page's commands, the same from every surface that offers them. */
export interface WorkbenchWebPageCommands {
	/** Open in System Browser and Copy URL, where they apply. */
	readonly addressRows: WorkbenchWebPageMenu;
	/** One command's row, which runs it from `source`; null while it is hidden. */
	readonly row: (
		command: WorkbenchWebPageCommand,
		contentId: string,
		source: ActionInvocationSource,
	) => WorkbenchActionMenuCommand | null;
	/** Runs a command, as a key or a button does; whether the page could do it. */
	readonly run: (
		command: WorkbenchWebPageCommand,
		contentId: string,
		source: ActionInvocationSource,
	) => boolean;
}

/**
 * What a page or its popup shows instead of itself, which the window draws where it would be: a load
 * that failed, a certificate the person may accept for this site, a site that asks the person to sign
 * in, a page process that ended or stopped answering, a page that closed itself, or a machine the page
 * cannot reach.
 */
export type WorkbenchWebPageCard =
	| { readonly error: string; readonly kind: 'load-failed' }
	| {
			readonly error: string;
			readonly kind: 'certificate';
			readonly origin: string;
			readonly promptId: number;
	  }
	| { readonly kind: 'authentication'; readonly origin: string; readonly promptId: number }
	| { readonly kind: 'closed' | 'crashed' | 'machine-unreachable' | 'unresponsive' };

/** A permission a page asks the person for, while it shows. */
export type WorkbenchWebPagePermission =
	| 'camera'
	| 'camera-microphone'
	| 'clipboard-read'
	| 'geolocation'
	| 'microphone'
	| 'notifications';

/** One download of a page into this computer's Downloads folder, under the name it took there. */
export interface WorkbenchWebPageDownload {
	readonly downloadId: number;
	readonly fileName: string;
	readonly receivedBytes: number;
	readonly state: 'cancelled' | 'completed' | 'failed' | 'progressing';
	readonly totalBytes: number | null;
}

/** The window a page opened at a size of its own, as a sign-in does, which shows over the page. */
export interface WorkbenchWebPagePopup {
	readonly card: WorkbenchWebPageCard | null;
	readonly loading: boolean;
	readonly origin: string | null;
	readonly popupId: number;
	readonly title: string;
}

/**
 * A JavaScript alert or confirm a page or its popup shows, which waits for the person: what it says,
 * the site of the frame that asks, none for a frame without one, and whether it takes the keyboard,
 * as it does when the person was in the page. Desktop covers the page with its still meanwhile.
 */
export interface WorkbenchWebPageDialog {
	readonly dialogId: number;
	readonly kind: 'alert' | 'confirm';
	readonly message: string;
	readonly origin: string | null;
	readonly takesKeyboard: boolean;
}

/** What a running page shows, as Desktop reports it. */
export interface WorkbenchWebPageState {
	readonly canGoBack: boolean;
	readonly canGoForward: boolean;
	readonly card: WorkbenchWebPageCard | null;
	/** Whether the page's debug connection is open, through which programs may control it. */
	readonly debugConnection: boolean;
	/** The dialog of the topmost of the page and its popup that shows one. */
	readonly dialog: WorkbenchWebPageDialog | null;
	readonly downloads: readonly WorkbenchWebPageDownload[];
	readonly loading: boolean;
	readonly permissionPrompts: readonly {
		readonly origin: string;
		readonly permission: WorkbenchWebPagePermission;
		readonly promptId: number;
	}[];
	readonly popup: WorkbenchWebPagePopup | null;
	readonly title: string;
	/** The address it shows; null before its first one. */
	readonly url: string | null;
	readonly zoomPercent: number;
}

/** A still of a covered page, which the window shows where the page was until it shows again. */
export interface WorkbenchWebPageStill {
	/** Where the still is drawn: below the page's popup header for a still of its popup. */
	readonly popupId: number | null;
	readonly source: string;
	readonly stillId: number;
}

/** What a find in a page found: how many matches, and which one is current, from 1. */
interface WorkbenchWebPageFound {
	readonly activeMatch: number;
	readonly matches: number;
}

export interface WorkbenchWebPagesSnapshot {
	/** Each running page's state, by its content. */
	readonly pages: ReadonlyMap<string, WorkbenchWebPageState>;
	readonly found: ReadonlyMap<string, WorkbenchWebPageFound>;
	/** Whether Chromium's sandbox contains the pages; null until Desktop says. */
	readonly sandboxed: boolean | null;
	readonly stills: ReadonlyMap<string, WorkbenchWebPageStill>;
}

/** Where the window shows a page, bottom to top among the pages it shows. */
export interface WorkbenchWebPageSlot {
	/** In the document's CSS pixels from the top left of its viewport. */
	readonly bounds: {
		readonly height: number;
		readonly width: number;
		readonly x: number;
		readonly y: number;
	};
	readonly contentId: string;
	/** Whether anything of the window covers some of it, which the page itself would hide. */
	readonly covered: boolean;
	/** How tall the header is that the window draws over the page's popup, at the top of its place. */
	readonly popupHeaderHeight: number;
}

/** A key the window keeps while a page has the keyboard. */
export interface WorkbenchWebPageKey {
	readonly alt: boolean;
	/** The physical key, as `KeyboardEvent.code` names it. */
	readonly code: string;
	readonly control: boolean;
	readonly keyId: string;
	readonly meta: boolean;
	readonly shift: boolean;
	/** Whether the keyboard comes back to the window before the key arrives. */
	readonly takesKeyboard: boolean;
}

/**
 * What Desktop tells the window about a page, besides its state: the page took the keyboard, a key
 * the window keeps was pressed in it, or it asked to open an address as a new page, as a link to a
 * new window does.
 */
export type WorkbenchWebPageEvent =
	| { readonly contentId: string; readonly kind: 'focused' }
	| { readonly contentId: string; readonly keyId: string; readonly kind: 'key-pressed' }
	| {
			readonly background: boolean;
			readonly contentId: string;
			readonly kind: 'open-requested';
			readonly url: string;
	  };

export type WorkbenchWebPageNavigation =
	| { readonly kind: 'back' | 'forward' | 'reload' | 'stop' }
	| { readonly kind: 'open'; readonly url: string };

/** What a page in a Panel hears from the window. */
export interface WorkbenchWebPageSlotHandlers {
	/** A page key that takes the person into the page's own find or address field. */
	readonly onCommand: (command: 'find' | 'focus-address') => void;
	/** The page took the keyboard, as a press in it does. */
	readonly onFocused: () => void;
}

/** Where a Panel shows its page. */
export interface WorkbenchWebPageSlotPlacement {
	/** Whether the Panel draws over the page itself, as its drop zone does. */
	readonly covered: boolean;
	readonly element: HTMLElement;
	/** The header the Panel draws at the top of `element` over the page's popup; null without one. */
	readonly popupHeader: HTMLElement | null;
}

export interface WorkbenchWebPageSlotRegistration {
	readonly dispose: () => void;
	/** Where the page shows, or null while its Panel shows it nowhere, as a Tab being replaced. */
	readonly place: (placement: WorkbenchWebPageSlotPlacement | null) => void;
}

/** The window's pages for its Panels: Desktop's pages, where each shows, and their commands. */
/** A page that uses a named profile, as the profile's menu lists it. */
export interface WorkbenchWebPageProfileUser {
	readonly contentId: string;
	readonly title: string;
	/** The name of the Workspace it is in. */
	readonly workspace: string;
}

/** What refused a new profile once asked for: its name is taken, or anything else. */
export type WorkbenchWebPageProfileRefusal = 'failed' | 'taken';

/**
 * A profile whose sign-ins Desktop keeps on this computer: Default or a named one, as Temporary keeps
 * none.
 */
export type WorkbenchWebPageLogins =
	| { readonly kind: 'default' }
	| { readonly kind: 'named'; readonly profileId: string };

/**
 * How clearing a profile's sign-ins ended: cleared, the pages that use it loaded again; not cleared,
 * as the pages named ask before they are left, which stay as they are while the others load again;
 * or failed.
 */
export type WorkbenchWebPageLoginsCleared =
	| { readonly kind: 'cleared' }
	| { readonly contentIds: readonly string[]; readonly kind: 'confirms-leaving' }
	| { readonly kind: 'failed' };

/** The Session's browser profiles, as a page's Profile menu offers them. */
export interface WorkbenchWebPageProfiles {
	readonly catalog: WorkbenchBrowserProfiles;
	/**
	 * Clears a profile's sign-ins on this computer, for every machine, once the person confirms;
	 * absent where the window runs no pages.
	 */
	readonly clearSignIns:
		| ((profile: WorkbenchWebPageLogins, source: ActionInvocationSource) => void)
		| undefined;
	/** Gives a page the Default profile, a named one, or a new blank Temporary one. */
	readonly choose: (
		contentId: string,
		profile: WorkbenchWebContentProfileChoice,
		source: ActionInvocationSource,
	) => void;
	/** Adds a named profile and gives the page it: null once added, else what refused it. */
	readonly create: (
		contentId: string,
		name: string,
		source: ActionInvocationSource,
	) => Promise<WorkbenchWebPageProfileRefusal | null>;
	/** Deletes a named profile, or for one being deleted, has Desktop clear its sign-ins again. */
	readonly remove: (profileId: string, source: ActionInvocationSource) => void;
	/** The pages of every Workspace that use a named profile, which keep it from being deleted. */
	readonly users: (profileId: string) => readonly WorkbenchWebPageProfileUser[];
}

export interface WorkbenchWebPageHost {
	readonly commands: WorkbenchWebPageCommands;
	/** Ends the sandbox warning on every page of this install until the sandbox state changes. */
	readonly dismissSandboxWarning: () => void;
	/**
	 * Gives a page the keyboard once it shows uncovered, unless the window's focus is by then in
	 * `keepIn`, its Panel's own controls, or in a dialog or a menu.
	 */
	readonly focus: (contentId: string, keepIn: Element) => void;
	readonly isCovered: (contentId: string) => boolean;
	readonly pages: WorkbenchWebPages;
	/** The platform whose page keys the pages use. */
	readonly platform: WorkbenchShortcutPlatform;
	/** The Session's browser profiles, where it serves them. */
	readonly profiles: WorkbenchWebPageProfiles | undefined;
	readonly register: (
		contentId: string,
		handlers: WorkbenchWebPageSlotHandlers,
	) => WorkbenchWebPageSlotRegistration;
	/**
	 * Whether each page warns that Chromium's sandbox does not contain it, as where the system refuses
	 * the sandbox, until the person dismisses the warning.
	 */
	readonly sandboxWarning: boolean;
	readonly subscribeCovered: (listener: () => void) => () => void;
	/** The system whose file manager shows a download, as the command to show it names it. */
	readonly system: string;
}

/**
 * Desktop's web pages, which it runs beside the window and lays over the places the window shows
 * them in. The window says where each page shows and which keys it keeps; Desktop reports each page's
 * state and stills, and the person's requests reach the page through it.
 */
export interface WorkbenchWebPages {
	readonly acceptCertificate: (contentId: string, promptId: number) => void;
	readonly answerAuthentication: (
		contentId: string,
		promptId: number,
		credentials: { readonly password: string; readonly username: string } | null,
	) => void;
	/** Answers a page's dialog: OK, or Cancel, which an alert takes as OK. */
	readonly answerDialog: (contentId: string, dialogId: number, accept: boolean) => void;
	readonly answerPermission: (contentId: string, promptId: number, allow: boolean) => void;
	readonly cancelDownload: (downloadId: number) => void;
	/**
	 * Clears a profile's sign-ins on this computer, for every machine, after the leave check of the
	 * pages that use it unless `leave`; a window that ends first hears that it failed.
	 */
	readonly clearLogins: (
		profile: WorkbenchWebPageLogins,
		leave: boolean,
	) => Promise<WorkbenchWebPageLoginsCleared>;
	/** Closes the page's debug connection, which ends its programs' connections and voids its token. */
	readonly closeDebugConnection: (contentId: string) => void;
	readonly closePopup: (contentId: string, popupId: number) => void;
	readonly endFind: (contentId: string) => void;
	readonly find: (
		contentId: string,
		find: {
			readonly forward: boolean;
			readonly matchCase: boolean;
			readonly next: boolean;
			readonly text: string;
		},
	) => void;
	/** Gives a page the keyboard. */
	readonly focus: (contentId: string) => void;
	/** Gives the keyboard back to the window from whichever page has it. */
	readonly focusWindow: () => void;
	readonly getSnapshot: () => WorkbenchWebPagesSnapshot;
	readonly keys: (keys: readonly WorkbenchWebPageKey[]) => void;
	readonly layout: (slots: readonly WorkbenchWebPageSlot[]) => void;
	readonly listen: (listener: (event: WorkbenchWebPageEvent) => void) => () => void;
	readonly navigate: (contentId: string, navigation: WorkbenchWebPageNavigation) => void;
	readonly revealDownload: (downloadId: number) => void;
	/** Says the window shows a still Desktop sent, so Desktop can hide the page. */
	readonly stillShown: (contentId: string, stillId: number) => void;
	readonly subscribe: (listener: () => void) => () => void;
	readonly toggleDevTools: (contentId: string) => void;
	readonly zoom: (contentId: string, zoom: 'in' | 'out' | 'reset') => void;
}
