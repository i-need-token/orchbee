/** Where a file stood among the Tabs of an Area, docked or floating. */
export interface WorkbenchFilePlace {
	readonly floating: boolean;
	/** Where a new Tab stands in its place: its own Tab's, or right after a Tab it shared. */
	readonly index: number;
	readonly terminalContextId: string;
}

/** As many closed files as Reopen Closed Editor brings back. */
const MAXIMUM_CLOSED = 20;

/**
 * Where the files of the Workspaces' Panels last stood before they closed, by their file tabs, so that
 * the one Reopen Closed Editor brings back stands there again. Files that close together left the same
 * row, so each keeps its place in it.
 */
export class WorkbenchClosedFilePlaces {
	readonly #closed = new Map<string, Map<string, WorkbenchFilePlace>>();
	readonly #open = new Map<string, ReadonlyMap<string, WorkbenchFilePlace>>();

	/** Takes where a Workspace's files stand now; one that stood before and does no more has closed. */
	follow(workspaceId: string, open: ReadonlyMap<string, WorkbenchFilePlace>): void {
		const closed = this.#closed.get(workspaceId) ?? new Map<string, WorkbenchFilePlace>();
		for (const [fileTabId, place] of this.#open.get(workspaceId) ?? []) {
			if (open.has(fileTabId)) continue;
			closed.delete(fileTabId);
			closed.set(fileTabId, place);
		}
		for (const fileTabId of open.keys()) closed.delete(fileTabId);
		for (const fileTabId of closed.keys()) {
			if (closed.size <= MAXIMUM_CLOSED) break;
			closed.delete(fileTabId);
		}
		this.#closed.set(workspaceId, closed);
		this.#open.set(workspaceId, open);
	}

	/** Where a file that is closed last stood; null for one that did not close in this window's time. */
	of(workspaceId: string, fileTabId: string): WorkbenchFilePlace | null {
		return this.#closed.get(workspaceId)?.get(fileTabId) ?? null;
	}

	/** Forgets the Workspaces that are gone. */
	retain(workspaceIds: ReadonlySet<string>): void {
		for (const each of [this.#closed, this.#open]) {
			for (const id of each.keys()) if (!workspaceIds.has(id)) each.delete(id);
		}
	}
}
