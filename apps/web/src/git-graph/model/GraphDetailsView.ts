import type { ChangedFilesLeft } from '../../changed-files';

/** What a person asked of the details of one thing. */
interface GraphDetailsAsked {
	/** The parent a merge's changes are told against, in place of its first one; null for that one. */
	readonly parent: string | null;
	/** Whether all branches that have the commit show. */
	readonly whole: boolean;
}

/**
 * How a person left the details of one thing, for whenever they show again: the folders folded in
 * its files, both scroll places, and what was asked of it.
 */
export class GraphDetailsView {
	#asked: GraphDetailsAsked = { parent: null, whole: false };
	readonly #listeners = new Set<() => void>();
	/** The list of its files, as it was left; null before it was. */
	public files: ChangedFilesLeft | null = null;
	/** How far what is said of it is scrolled, in pixels. */
	public scrolled = 0;

	public readonly asked = (): GraphDetailsAsked => this.#asked;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	public ask(change: Partial<GraphDetailsAsked>): void {
		this.#asked = { ...this.#asked, ...change };
		for (const listener of this.#listeners) listener();
	}
}
