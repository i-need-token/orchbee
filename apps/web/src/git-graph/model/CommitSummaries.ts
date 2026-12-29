import type { FileResult, GitCommitSummary } from '../../file-session';

/** How many commits one read asks for. */
const BATCH = 128;
/** How many reads run at once; rows left behind by scrolling are not read any more. */
const MAXIMUM_READS = 3;
/** How many are kept, about 12 MB of them, for a graph that is open for days. */
const MOST_KNOWN = 20_000;
/** About what one takes in memory. */
const SUMMARY_BYTES = 600;

type ReadCommits = (
	commits: readonly string[],
	signal: AbortSignal,
) => Promise<FileResult<readonly GitCommitSummary[]>>;

/**
 * What the commits of a history say of themselves, read for the ones asked for last and kept, up to a
 * number of them. A commit never changes, so nothing here goes stale.
 */
export class CommitSummaries {
	readonly #known = new Map<string, GitCommitSummary>();
	readonly #listeners = new Set<() => void>();
	/** Commits that could not be read, which are not asked for again. */
	readonly #missing = new Set<string>();
	readonly #onFailed: (result: Extract<FileResult<unknown>, { kind: 'error' }>) => void;
	readonly #reading = new Map<string, AbortController>();
	/** The commits wanted apart from the list's, as those the details name. */
	#besides: readonly string[] = [];
	/** The commits of the list wanted now. */
	#listed: readonly string[] = [];
	#read: ReadCommits | null;
	#reads = 0;
	#version = 0;
	/** The commits wanted now that are neither known nor being read, in the order to read them. */
	#wanted: readonly string[] = [];

	/** `read` is null as long as nothing can read them, until `serve` gives one that can. */
	public constructor(
		read: ReadCommits | null,
		onFailed: (result: Extract<FileResult<unknown>, { kind: 'error' }>) => void,
	) {
		this.#read = read;
		this.#onFailed = onFailed;
	}

	/** Reads through this from now on, or not at all for null; what is still wanted waits for it. */
	public serve(read: ReadCommits | null): void {
		this.#stopReading();
		this.#read = read;
		this.#wantAll();
	}

	/** About how many bytes what is kept takes. */
	public get weight(): number {
		return this.#known.size * SUMMARY_BYTES;
	}

	/** Changes each time a commit became known. */
	public readonly version = (): number => this.#version;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	public of(commit: string): GitCommitSummary | undefined {
		return this.#known.get(commit);
	}

	/** Whether a commit was asked for and the repository could not say anything of it. */
	public isMissing(commit: string): boolean {
		return this.#missing.has(commit);
	}

	/** Reads these commits first, in this order, in place of what was wanted before. */
	public want(commits: readonly string[]): void {
		this.#listed = commits;
		this.#wantAll();
	}

	/** Reads these before the ones `want` names, in place of what was wanted besides them before. */
	public wantBesides(commits: readonly string[]): void {
		this.#besides = commits;
		this.#wantAll();
	}

	/** Reads what is still wanted once more, as after a read that failed. */
	public again(): void {
		this.#wantAll();
	}

	public dispose(): void {
		this.#read = null;
		this.#stopReading();
		this.#listeners.clear();
	}

	#stopReading(): void {
		for (const controller of new Set(this.#reading.values())) controller.abort();
		this.#reading.clear();
	}

	#wantAll(): void {
		this.#wanted = [...this.#besides, ...this.#listed].filter(
			(commit) =>
				!this.#known.has(commit) && !this.#missing.has(commit) && !this.#reading.has(commit),
		);
		this.#pump();
	}

	/** Lets go of the ones read first where there are too many, but of none that shows now. */
	#forgetFirst(): void {
		if (this.#known.size <= MOST_KNOWN) return;
		const shown = new Set([...this.#besides, ...this.#listed]);
		for (const commit of this.#known.keys()) {
			if (this.#known.size <= MOST_KNOWN) return;
			if (!shown.has(commit)) this.#known.delete(commit);
		}
	}

	#pump(): void {
		const read = this.#read;
		if (read === null) return;
		while (this.#reads < MAXIMUM_READS && this.#wanted.length > 0) {
			const commits = this.#wanted.slice(0, BATCH);
			this.#wanted = this.#wanted.slice(BATCH);
			void this.#readBatch(read, commits);
		}
	}

	async #readBatch(read: ReadCommits, commits: readonly string[]): Promise<void> {
		const controller = new AbortController();
		this.#reads += 1;
		for (const commit of commits) this.#reading.set(commit, controller);
		const result = await read(commits, controller.signal);
		this.#reads -= 1;
		if (controller.signal.aborted) {
			this.#pump();
			return;
		}
		for (const commit of commits) this.#reading.delete(commit);
		if (result.kind === 'ok') {
			for (const summary of result.value) this.#known.set(summary.commit, summary);
			for (const commit of commits) if (!this.#known.has(commit)) this.#missing.add(commit);
			this.#forgetFirst();
			this.#version += 1;
			for (const listener of this.#listeners) listener();
		} else if (result.error.code !== 'cancelled') {
			this.#onFailed(result);
		}
		this.#pump();
	}
}
