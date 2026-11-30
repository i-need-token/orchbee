/** How many files' view states the overlay keeps, as VS Code's text editor memento does. */
const VIEW_STATE_LIMIT = 100;

/**
 * Where each file's editor was scrolled and what it selected, so a file shows as it was left when
 * its tab returns, even after the tab closed. Past the limit, the state saved longest ago goes.
 */
export class CodeEditorViewStates<State> {
	/** By a file's key: the key of the file it took the place of, until its own state is kept. */
	private readonly followed = new Map<string, string>();
	/** By a file's key: reads the state of the editor that shows it. */
	private readonly shown = new Map<string, () => State | null>();
	private readonly states = new Map<string, State>();

	public get(key: string): State | undefined {
		return this.states.get(this.followed.get(key) ?? key);
	}

	/** Where a file's editor is while it shows, and otherwise where it was left. */
	public current(key: string): State | undefined {
		return this.shown.get(key)?.() ?? this.get(key);
	}

	/** Reads a file's current state from the editor that shows it, until the returned call. */
	public show(key: string, read: () => State | null): () => void {
		this.shown.set(key, read);
		return () => {
			if (this.shown.get(key) === read) this.shown.delete(key);
		};
	}

	/**
	 * Shows a file where another's editor is left, as VS Code shows the file that Save As wrote in
	 * the saved one's place. The other's state is read as the file shows, so it may be kept only then.
	 */
	public follow(key: string, other: string): void {
		this.followed.set(key, other);
	}

	public set(key: string, state: State): void {
		this.followed.delete(key);
		this.states.delete(key);
		this.states.set(key, state);
		if (this.states.size <= VIEW_STATE_LIMIT) return;
		for (const oldest of this.states.keys()) {
			this.states.delete(oldest);
			return;
		}
	}
}
