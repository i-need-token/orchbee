/**
 * The docked Area of Tabs each Workspace shows over its whole layout in this window, until restored.
 * Maximizing is this window's own, so the Session hears nothing of it, and nothing outlives the run.
 */
export class WorkbenchMaximizedAreas {
	private areas: ReadonlyMap<string, string> = new Map();
	private readonly listeners = new Set<() => void>();

	public readonly getSnapshot = (): ReadonlyMap<string, string> => this.areas;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	/** The Area of Tabs the Workspace maximizes, by its Terminal Context; null for none. */
	public of(workspaceId: string): string | null {
		return this.areas.get(workspaceId) ?? null;
	}

	/** Maximizes an Area of the Workspace, or restores its layout with null. */
	public set(workspaceId: string, terminalContextId: string | null): void {
		if (this.of(workspaceId) === terminalContextId) return;
		const next = new Map(this.areas);
		if (terminalContextId === null) next.delete(workspaceId);
		else next.set(workspaceId, terminalContextId);
		this.areas = next;
		for (const listener of this.listeners) listener();
	}
}
