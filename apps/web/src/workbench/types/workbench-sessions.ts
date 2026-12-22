import type { WorkbenchAgentState } from './workbench-agent-observation';

/** One Agent a Session's Server lists, and where its terminal sits. */
export interface WorkbenchSessionAgent {
	/** The reported Agent label, such as `claude`. */
	readonly agent: string;
	/** The terminal's place among its Panel's child terminals, from 1; null for the primary one. */
	readonly child: number | null;
	readonly completion: 'acknowledged' | 'awaiting-input' | 'none';
	/** The terminal's incarnation, which a terminal that replaces it does not share. */
	readonly generation: string;
	/** Its Terminal Host's epoch. */
	readonly hostEpoch: string;
	/** Its terminal within that Terminal Host. */
	readonly hostTerminalId: string;
	/** The terminal's own label. */
	readonly label: string;
	/** The Panel's place among its Tab's Panels, from 1. */
	readonly panel: number;
	readonly presentationId: string;
	/** Decimal digits that advance when the Agent's label or state changes. */
	readonly sequence: string;
	readonly state: WorkbenchAgentState;
	readonly tab: string;
	readonly workspace: string;
}

/**
 * How many of a Session's terminals run on one machine other than this computer, and whether that
 * machine's remote node serves them.
 */
export interface WorkbenchSessionMachine {
	readonly machine: string;
	readonly reachable: boolean;
	readonly terminals: number;
}

/**
 * One Session of this computer as the Session switcher shows it. A Session that is neither running
 * nor starting or stopping reads as stopped, since switching to it starts it.
 */
export interface WorkbenchSessionRow {
	/** The Agents its Server lists, while one answers and lists them. */
	readonly agents: readonly WorkbenchSessionAgent[] | null;
	/** Whether it reads as stopped because its Server ended without a stop, while its programs run on. */
	readonly interrupted: boolean;
	/** Its display name, which replaces its name in the switcher; null without one. */
	readonly label: string | null;
	/**
	 * Its terminals on each remote machine, while its Server answers and says; for a stopped
	 * Session, those its binding record says still run there, none of them reachable.
	 */
	readonly machines: readonly WorkbenchSessionMachine[] | null;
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
 * `in-use`; failed, when it could not finish; or cancelled by the person before it was asked for,
 * when its stop or deletion would have ended the Session the window shows with unsaved edits.
 */
export interface WorkbenchSessionChangeAnswer {
	readonly outcome: 'cancelled' | 'done' | 'failed' | 'refused';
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
	/**
	 * Shows `name` in this window, which starts it when it is stopped; the window reloads for it,
	 * at the terminal `presentationId` names while that Session still holds it.
	 */
	readonly switchTo: (name: string, presentationId?: string) => void;
}
