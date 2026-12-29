import type { FileError, FilePathRules, FileRoot, FileWorkspaceSession } from '../../file-session';
import type { ExplorerTree } from './ExplorerTree';

/** Hears of a folder below the root that could not be listed, by its name. */
type ExplorerReportUnreadable = (name: string, error: FileError) => void;

interface ExplorerPlaceOptions {
	/** Opens the session's tree, which follows the files from then on. */
	readonly open: (report: ExplorerReportUnreadable) => ExplorerTree;
	readonly session: FileWorkspaceSession;
}

/** A tree that takes more bytes than this while nothing shows it is read anew for the next view. */
const MOST_BYTES = 6 * 1024 * 1024;

/**
 * What the Explorer shows of one session's files: their tree, which follows them while a view shows
 * it, and between stays as it was for the next one.
 */
export class ExplorerPlace {
	readonly session: FileWorkspaceSession;
	readonly #listeners = new Set<() => void>();
	readonly #open: ExplorerPlaceOptions['open'];
	/** What the view that shows the tree hears; null while none does. */
	#report: ExplorerReportUnreadable | null = null;
	#tree: ExplorerTree | null = null;

	constructor({ open, session }: ExplorerPlaceOptions) {
		this.session = session;
		this.#open = open;
	}

	/** The tree; null until a view first shows it. */
	get tree(): ExplorerTree | null {
		return this.#tree;
	}

	/** About how many bytes what it holds takes. */
	get weight(): number {
		return this.#tree?.weight ?? 0;
	}

	/** Hears of another tree; bound, for `useSyncExternalStore`. */
	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Shows the tree in a view until the returned function is called. */
	show(report: ExplorerReportUnreadable): () => void {
		this.#report = report;
		if (this.#tree === null) this.#take(this.#open((...said) => this.#report?.(...said)));
		else this.#tree.wake();
		return () => {
			if (this.#report !== report) return;
			this.#report = null;
			this.#tree?.rest();
			if (this.weight > MOST_BYTES) this.dispose();
		};
	}

	/** The files' root moved: a tree at rest goes with the folder it shows, and one in view follows. */
	follow(root: FileRoot, rules: FilePathRules): void {
		if (this.#report === null && this.#tree?.isOf(root, rules) === false) this.dispose();
	}

	dispose(): void {
		if (this.#tree === null) return;
		this.#tree.dispose();
		this.#take(null);
	}

	#take(tree: ExplorerTree | null): void {
		this.#tree = tree;
		for (const listener of this.#listeners) listener();
	}
}
