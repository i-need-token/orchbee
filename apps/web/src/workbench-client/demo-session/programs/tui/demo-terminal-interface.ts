import type { Tui, TuiPage } from '@orchbee/web-tui';

/** The real terminal interface built for the browser, once the page loaded it. */
export interface DemoTerminalInterfaceModule {
	readonly Tui: typeof Tui;
}

/** A Workspace's Tab, which the terminal interface shows. */
export interface DemoTuiPlace {
	readonly tabId: string;
	readonly workspaceId: string;
}

/** What takes the terminal interface one step closer to where the tour wants it. */
export type DemoTuiRouteStep =
	| { readonly kind: 'arrived' }
	/** The key that follows the prefix: `]` for the next Workspace, a digit or `n` for a Tab. */
	| { readonly kind: 'key'; readonly key: ']' | 'n' | `${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}` }
	/** The Session holds no such Tab. */
	| { readonly kind: 'lost' };

/**
 * A row of the terminal interface's Sidebar that its focus stands on: a Workspace's, or a Panel's
 * main Agent row, by the Panel's main terminal.
 */
export type DemoTuiSidebarRow =
	| { readonly kind: 'agent'; readonly presentationId: string }
	| { readonly kind: 'workspace'; readonly workspaceId: string };

/** The page one run of the terminal interface reaches the Session through. */
export interface DemoTuiPageHandle {
	readonly page: TuiPage;
	/**
	 * The epoch of the host that serves the page's terminals, in 32 lowercase hexadecimal digits,
	 * which the bindings of the Agents the page reports carry.
	 */
	readonly hostEpoch: string;
	/** The capabilities the page's Session serves, as a Session's handshake answer lists them. */
	readonly session: readonly string[];
	/** The Tab whose terminals the interface shows, while it shows one Tab's alone. */
	shownTab(): DemoTuiPlace | null;
	/** Ends every stream and terminal the interface opened. */
	dispose(): void;
}

/** The simulated Session as the terminal interface reaches it. */
export interface DemoTuiSession {
	/** The simulated machine's home folder, which the interface shows paths under as `~`. */
	readonly homeFolder: string;
	/** Whether the simulated machine's keyboard is a Mac's, whose labels the interface then shows. */
	readonly macKeyboard: boolean;
	/** The Session's name, which the interface's Session switcher lists alone; null offers none. */
	readonly sessionName: string | null;
	/** The interface's module once the page loaded it; null until then. */
	module(): DemoTerminalInterfaceModule | null;
	/**
	 * A fresh page for one run of the interface, which calls `wake` as it has news for it; null
	 * until the Session first publishes.
	 */
	openPage(wake: () => void): DemoTuiPageHandle | null;
	/** The step from `shown` toward `target`. */
	route(shown: DemoTuiPlace, target: DemoTuiPlace): DemoTuiRouteStep;
	/**
	 * How many rows the Sidebar's focus moves down, or up for a negative count, from `from` to the
	 * main Agent row of the Panel whose main terminal is `to`, while the main Agent rows `unfolded`
	 * names show their sub-Agent rows. Null where the Sidebar does not show both rows, or shows them
	 * in different Projects.
	 */
	sidebarMoves(from: DemoTuiSidebarRow, to: string, unfolded: ReadonlySet<string>): number | null;
	/**
	 * Hears when the module loads, the Session first publishes, or the tour wants another place or
	 * another row unfolded.
	 */
	subscribe(listener: () => void): () => void;
	/** Where the tour wants the interface; null while nothing asks. */
	target(): DemoTuiPlace | null;
	/**
	 * The main Agent rows the tour wants the interface's Sidebar to unfold, by the main terminals of
	 * their Panels, in the order it asked.
	 */
	unfolded(): readonly string[];
}
