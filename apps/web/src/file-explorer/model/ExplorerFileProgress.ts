/** How long a file operation runs before the view says so, as VS Code's Explorer waits. */
const PROGRESS_DELAY_MILLISECONDS = 500;

/**
 * The Workspaces with a file operation of the Explorer's that has run for a moment, where the
 * Explorer shows VS Code's progress bar. An operation counts until it ends, while its tree shows or
 * another Workspace's does.
 */
export class ExplorerFileProgress {
	readonly #listeners = new Set<() => void>();
	/** How many operations of each Workspace have run for a moment. */
	readonly #running = new Map<string, number>();

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Whether an operation of the Workspace has run for a moment and still runs. */
	shows(workspaceId: string): boolean {
		return this.#running.has(workspaceId);
	}

	/** Counts an operation of the Workspace until the returned function runs. */
	start(workspaceId: string): () => void {
		let counted = false;
		const timer = setTimeout(() => {
			counted = true;
			this.#count(workspaceId, 1);
		}, PROGRESS_DELAY_MILLISECONDS);
		return () => {
			clearTimeout(timer);
			if (!counted) return;
			counted = false;
			this.#count(workspaceId, -1);
		};
	}

	#count(workspaceId: string, change: number): void {
		const running = (this.#running.get(workspaceId) ?? 0) + change;
		if (running > 0) this.#running.set(workspaceId, running);
		else this.#running.delete(workspaceId);
		for (const listener of this.#listeners) listener();
	}
}
