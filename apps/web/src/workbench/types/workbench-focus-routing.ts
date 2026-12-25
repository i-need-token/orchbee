import type * as React from 'react';

import type { WorkbenchLayoutStop } from '../model/resolveWorkbenchAreaFocusTarget';
import type {
	WorkbenchFocusIntent,
	WorkbenchFocusRegion,
	WorkbenchFocusResolution,
	WorkbenchTerminalFocusRequest,
} from '../model/resolveWorkbenchFocusTarget';

/** A region that a part of the Workbench shows only at times, and that says how it takes the keys. */
export type WorkbenchSuppliedFocusRegion = Extract<
	WorkbenchFocusRegion,
	'file-bar' | 'file-overlay'
>;

/** What can show in front of the layout, as the floating window shows over the terminal. */
export interface WorkbenchFront {
	/** Whether it now lies over an element, which cannot take the keys back then. */
	readonly covers: (element: HTMLElement) => boolean;
	/** Gives it the keys in place of an element it covers. */
	readonly focus: () => void;
}

/**
 * The file or web page a Panel shows in the terminal's place, where the keys given back to the
 * terminal area go while the focused Panel of the Area they act on shows one.
 */
export interface WorkbenchContentFocusTarget {
	/** Gives the content's view the keys. */
	readonly focus: (contentId: string) => void;
	/**
	 * Takes the keys back from the web page that has them or still waits for them, as a terminal is
	 * given them: a page holds them outside the document, where the terminal's focus does not reach.
	 */
	readonly release: () => void;
	/** The content the focused Panel shows; null while it shows a terminal or there is none. */
	readonly resolve: () => string | null;
}

/** The docked Areas of Tabs the region cycle visits, one stop each, where a Session lays them out. */
export interface WorkbenchFocusAreas {
	/**
	 * The shown Workspace's layout in its order: its docked Areas of Tabs that have a Tab to take the
	 * keys, those behind a maximized one included, and the File Bar where the layout holds it.
	 */
	readonly layout: () => readonly WorkbenchLayoutStop[];
	/**
	 * Brings an Area of Tabs in front with the keys on it, by its context, whose focused Panel's
	 * terminal or file the region cycle then gives the keyboard.
	 */
	readonly enter: (terminalContextId: string) => void;
	/** The Area of Tabs the keys act on, by its context; null where no Workspace is open. */
	readonly focused: () => string | null;
	/** Watches the Area of Tabs the keys act on now: the returned function tells whether it left. */
	readonly watchFocused: () => () => boolean;
}

/** A pending request's claim on the keyboard. Any later press by the person ends it for good. */
export interface WorkbenchTerminalHandover {
	/**
	 * Gives the terminal the keyboard, once whatever surface asked has finished closing. While the
	 * terminal shown as the request began still shows, nothing replaced it, so what covers it takes the
	 * keyboard back instead, as it does where the keys' Area of Tabs left meanwhile, as a floating
	 * window's does with its last Tab. `focus`, when given, gives the keyboard in the terminal's place
	 * at that moment, as to the view of a file that moved.
	 */
	readonly complete: (focus?: () => void) => void;
	readonly held: () => boolean;
}

/**
 * Who asks for a focus move. A command surface's row never counts that surface as blocking: it
 * resolves from the region the closing surface gives focus back to and moves focus after that.
 */
export interface WorkbenchFocusInvocation {
	readonly fromCommandSurface: boolean;
}

export interface WorkbenchFocusRouting {
	/**
	 * Does what a menu's row is for once the menu has closed and given the keyboard back, or at once
	 * without one open. A view it opens over the layout then keeps the keyboard, which the closing menu
	 * would take from it and give to what it covers.
	 */
	readonly afterMenu: (act: () => void) => void;
	readonly beginTerminalHandover: () => WorkbenchTerminalHandover;
	/**
	 * Marks the terminal covered until the returned function uncovers it. Meanwhile the terminal takes
	 * no keys by itself, as when focus leaves for no element, since they would go behind what covers
	 * it, and the keyboard given back goes to `takeKeys`, which answers false once it covers nothing.
	 * Only `requestTerminalFocus` still gives the covered terminal the keys.
	 */
	readonly coverTerminal: (takeKeys: () => boolean) => () => void;
	readonly focus: (
		intent: WorkbenchFocusIntent,
		invocation?: WorkbenchFocusInvocation,
	) => WorkbenchFocusResolution;
	readonly getResolution: (
		intent: WorkbenchFocusIntent,
		invocation?: WorkbenchFocusInvocation,
	) => WorkbenchFocusResolution;
	readonly onBlurCapture: (event: React.FocusEvent<HTMLDivElement>) => void;
	readonly onFocusCapture: (event: React.FocusEvent<HTMLDivElement>) => void;
	/**
	 * Gives the keyboard back as a view, surface or close lets it go: to what covers the terminal while
	 * something does, else to the terminal, or the file or page the focused Panel shows in its place.
	 * False while a menu or dialog holds it.
	 */
	readonly returnKeyboard: () => boolean;
	readonly sidebarFocusRequest: number;
	/**
	 * Adds a region to the cycle and the direct focus routes, with how it takes the keys, until the
	 * returned function withdraws it.
	 */
	readonly supplyRegion: (region: WorkbenchSuppliedFocusRegion, focus: () => void) => () => void;
	readonly tabStripFocusRequest: number;
	/**
	 * The Area of Tabs whose Tab row the last request is for, the one the keys acted on as it was made;
	 * null where a Session has no Areas, for its one Tab row.
	 */
	readonly tabStripFocusArea: string | null;
	readonly terminalAutoFocusAllowed: boolean;
	readonly terminalFocusRequest: WorkbenchTerminalFocusRequest | null;
	/**
	 * Gives the keyboard to the focused Panel's terminal, or to its file's view or its page where it
	 * shows one; false where none can take it.
	 */
	readonly requestTerminalFocus: () => boolean;
}
