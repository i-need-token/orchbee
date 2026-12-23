import type { FileError, GitCommitSearch, GitPort } from '../../file-session';
import { graphSearches, searchesManyFiles, type GraphQuery } from './graph-find';

/** How many commits one search of the history finds at most, and how many of them it tells of soon. */
const MOST = 2000;
const FIRST = 50;
/** How long a search waits for more to be typed. */
const DELAY_MS = 180;
/** A search that took longer is not made again in full each time the history moves. */
const LONG_MS = 5000;

/** What a search found so far. */
export interface GraphFound {
	/** Whether Git still searches. */
	readonly busy: boolean;
	/** Why Git did not search all of it; null while it does or once it did. */
	readonly error: FileError | null;
	/** The commits and stashes found, by the keys of their rows. */
	readonly keys: ReadonlySet<string>;
	/** Whether there are more than were read. */
	readonly more: boolean;
}

interface GraphFinderOptions {
	/** What a search finds without Git. */
	readonly here: (query: GraphQuery) => ReadonlySet<string>;
	readonly onFound: () => void;
	readonly repository: string;
}

/** One search as Git runs it, from the first commit it finds on. */
interface GraphSearchRun {
	readonly cursor: string | null;
	readonly git: GitPort;
	/** How many commits it may find in all. */
	readonly left: number;
	readonly onCommits: (commits: readonly string[]) => void;
	readonly search: GitCommitSearch;
	readonly signal: AbortSignal;
}

/**
 * Searches a repository's whole history, also where it is not shown: it tells of the first finds as soon
 * as there are any, and looks again once the history moved. What it found stays while no session serves it.
 */
export class GraphFinder {
	#controller: AbortController | null = null;
	#found: GraphFound | null = null;
	#git: GitPort | null = null;
	/** Whether the search took long the last time. */
	#long = false;
	readonly #options: GraphFinderOptions;
	/** Whether the history may have moved since it was searched. */
	#outdated = false;
	#query: GraphQuery | null = null;
	#timer: ReturnType<typeof setTimeout> | null = null;

	public constructor(options: GraphFinderOptions) {
		this.#options = options;
	}

	/** Null until a search began. */
	public get found(): GraphFound | null {
		return this.#found;
	}

	/** Looks for something else, once nothing more was typed for a moment; for nothing any more with null. */
	public ask(query: GraphQuery | null): void {
		this.#stop();
		this.#found = null;
		this.#long = false;
		this.#query = query;
		if (query === null) return;
		this.#timer = setTimeout(() => {
			this.#timer = null;
			void this.#find(query, false);
		}, DELAY_MS);
	}

	/** Searches through this session from now on, or not at all for null. */
	public serve(git: GitPort | null): void {
		this.#controller?.abort();
		this.#controller = null;
		this.#git = git;
		if (this.#query === null) return;
		this.#outdated = true;
		const found = this.#found;
		if (found === null || (!found.busy && found.error === null)) return;
		// A search that did not get to its end begins again.
		if (git !== null) void this.#find(this.#query, false);
		else if (!found.busy) this.#tell({ ...found, busy: true, error: null });
	}

	/** Says that the history moved, which `refresh` then looks through again. */
	public outdate(): void {
		this.#outdated = true;
	}

	/** Looks again if the history moved; what was found stays until all of it was looked for. */
	public refresh(): void {
		if (!this.#outdated || this.#query === null || this.#found?.busy !== false) return;
		void this.#find(this.#query, true);
	}

	public dispose(): void {
		this.#stop();
	}

	#stop(): void {
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = null;
		this.#controller?.abort();
		this.#controller = null;
	}

	#tell(found: GraphFound): void {
		this.#found = found;
		this.#options.onFound();
	}

	async #find(query: GraphQuery, again: boolean): Promise<void> {
		this.#controller?.abort();
		const controller = new AbortController();
		const { signal } = controller;
		this.#controller = controller;
		this.#outdated = false;
		// What a long search found stands: a commit keeps its files, and one that is gone shows nowhere.
		const before = again && this.#long && searchesManyFiles(query) ? this.#found : null;
		const keys = new Set([...this.#options.here(query), ...(before?.keys ?? [])]);
		const progress = (commits: readonly string[]): void => {
			for (const commit of commits) keys.add(commit);
			if (!again) this.#tell({ busy: true, error: null, keys, more: false });
		};
		progress([]);
		const git = this.#git;
		if (git === null) return;
		const began = performance.now();
		const run = { cursor: null, git, left: MOST, onCommits: progress, signal };
		const ends = await Promise.all(
			graphSearches(query).map(async (search) => {
				if (!searchesManyFiles(query)) return this.#run({ ...run, search });
				// What the files there are now tell comes first, as all of it may take minutes.
				const first = await this.#run({ ...run, search: { ...search, quick: true } });
				return before === null ? this.#run({ ...run, search }) : first;
			}),
		);
		if (signal.aborted) return;
		if (before === null) this.#long = performance.now() - began > LONG_MS;
		this.#tell({
			busy: false,
			error: ends.find(({ error }) => error !== null)?.error ?? before?.error ?? null,
			keys,
			more: before?.more === true || ends.some(({ more }) => more),
		});
		// The history may have moved in the meantime.
		this.refresh();
	}

	async #run(run: GraphSearchRun): Promise<Pick<GraphFound, 'error' | 'more'>> {
		const { cursor, git, left, onCommits, search, signal } = run;
		const result = await git.findCommits(
			{
				...search,
				...(cursor === null ? {} : { cursor }),
				limit: cursor === null ? FIRST : left,
				repository: this.#options.repository,
			},
			signal,
		);
		if (signal.aborted) return { error: null, more: false };
		if (result.kind === 'error') return { error: result.error, more: false };
		const { commits, cursor: next } = result.value;
		onCommits(commits);
		const rest = left - commits.length;
		if (next === null || rest === 0 || commits.length === 0) {
			return { error: null, more: next !== null };
		}
		return this.#run({ ...run, cursor: next, left: rest });
	}
}
