/**
 * One Session of this computer as the Session switcher shows it. A Session that is neither running
 * nor starting or stopping reads as stopped, since switching to it starts it.
 */
export interface WorkbenchSessionRow {
	/** Its display name, which replaces its name in the switcher; null without one. */
	readonly label: string | null;
	/** The name commands select it by. */
	readonly name: string;
	readonly state: 'running' | 'starting' | 'stopped' | 'stopping';
	/** The terminals its Server runs, while one answers. */
	readonly terminals: number | null;
}

export interface WorkbenchSessionsSnapshot {
	/** The Session this window shows, by name. */
	readonly current: string;
	/** `default` first, then in the order they were made. */
	readonly sessions: readonly WorkbenchSessionRow[];
}

/** One change to a Session. A null display name clears it; a null copy starts from the defaults. */
export type WorkbenchSessionChange =
	| {
			readonly copy: string | null;
			readonly kind: 'create';
			readonly label: string | null;
			readonly name: string;
	  }
	| { readonly kind: 'delete'; readonly name: string }
	| { readonly kind: 'rename'; readonly label: string | null; readonly name: string }
	| { readonly kind: 'stop'; readonly name: string };

/**
 * What became of one change: done; refused, with the reason nothing changed, such as `exists` or
 * `in-use`; or failed, when it could not finish.
 */
export interface WorkbenchSessionChangeAnswer {
	readonly outcome: 'done' | 'failed' | 'refused';
	readonly reason: string | null;
}

/**
 * This computer's Sessions, for the Session switcher. The snapshot is null until the first reading
 * and once the window can no longer read them; `getSnapshot` and `subscribe` keep their identity.
 */
export interface WorkbenchSessions {
	readonly change: (change: WorkbenchSessionChange) => Promise<WorkbenchSessionChangeAnswer>;
	readonly getSnapshot: () => WorkbenchSessionsSnapshot | null;
	/** Reads the Sessions again at once, as the menu does when it opens. */
	readonly refresh: () => void;
	readonly subscribe: (listener: () => void) => () => void;
	/** Shows `name` in this window, which starts it when it is stopped; the window reloads for it. */
	readonly switchTo: (name: string) => void;
}
