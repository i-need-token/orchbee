import type {
	FileError,
	FileResult,
	GitCommitDetails,
	GitComparedChange,
	GitPort,
	GitTagDetails,
} from '../../file-session';
import { asksTheSame, type GraphReadRequest, type GraphVersions } from './graph-read-request';
import { KeptValues } from './KeptValues';

/** A file that changed, and between which versions. */
export interface GraphChange {
	readonly change: GitComparedChange;
	readonly versions: GraphVersions;
}

/** What a tag says, by its full name. */
interface GraphTagDetails extends GitTagDetails {
	readonly name: string;
}

/** What was read for a request. */
export interface GraphReadState {
	/** The changes, one pair of versions after another; null until all are read. */
	readonly changes: readonly GraphChange[] | null;
	readonly details: GitCommitDetails | null;
	readonly error: FileError | null;
	readonly request: GraphReadRequest | null;
	/** What the tags asked for say, as far as they were read. */
	readonly tags: readonly GraphTagDetails[];
}

/** How long a choice rests before it is read, so that going through the list reads nothing. */
const READ_DELAY_MS = 60;
/** How many answers are kept for the way back, and how many files at most in all of one kind. */
const KEPT = 64;
const KEPT_FILES = 50_000;
/** About what a file of an answer takes in memory. */
const FILE_BYTES = 300;
/** How many untracked files are listed at most. */
const MOST_UNTRACKED = 2000;

const NOTHING_READ: GraphReadState = {
	changes: null,
	details: null,
	error: null,
	request: null,
	tags: [],
};

/** The files that changed up to the ones there are now, and the status they were read at. */
interface ChangesNow {
	readonly changes: readonly GitComparedChange[];
	readonly status: string;
}

/** A name for versions compared. */
function versionsKey({ from, to }: GraphVersions): string {
	return `${from ?? ''}..${to ?? ''}`;
}

/** A name for the files Git does not track. */
const UNTRACKED = 'untracked';

function isSameChange(one: GitComparedChange, other: GitComparedChange | undefined): boolean {
	return (
		one.path === other?.path &&
		one.original === other.original &&
		one.type === other.type &&
		one.insertions === other.insertions &&
		one.deletions === other.deletions
	);
}

/**
 * Reads what the details show: a commit in full, and the files that changed. What commits say never
 * changes, so answers are kept, and going back to one shows it at once. What changed up to the files
 * as they are now is kept as well, to show until it was read again.
 */
export class GraphChangeReads {
	/** Between two commits, or from nothing. */
	readonly #changes = new KeptValues<readonly GitComparedChange[]>({
		heaviest: KEPT_FILES,
		most: KEPT,
		weigh: ({ length }) => length,
	});
	readonly #details = new KeptValues<GitCommitDetails>({ most: KEPT });
	readonly #listeners = new Set<() => void>();
	readonly #repository: string;
	/** Null while no session shows the repository. */
	#git: GitPort | null = null;
	/** Up to the files as they are now. */
	readonly #now = new KeptValues<ChangesNow>({
		heaviest: KEPT_FILES,
		most: KEPT,
		weigh: ({ changes }) => changes.length,
	});
	#reading: AbortController | null = null;
	/** How often what serves it changed, as each session counts its statuses on its own. */
	#served = 0;
	#state: GraphReadState = NOTHING_READ;
	/** By the objects that hold them. */
	readonly #tags = new KeptValues<GitTagDetails>({ most: KEPT });
	#timer: ReturnType<typeof setTimeout> | null = null;

	public constructor(repository: string) {
		this.#repository = repository;
	}

	/** About how many bytes the files kept take. */
	public get weight(): number {
		return (this.#changes.weight + this.#now.weight) * FILE_BYTES;
	}

	/** Reads through this from now on, or not at all for null; what is still wanted waits for it. */
	public serve(git: GitPort | null): void {
		this.#stop();
		this.#git = git;
		this.#served += 1;
		const { error, request } = this.#state;
		if (error !== null) this.#change({ error: null });
		if (request !== null) void this.#readAll(request);
	}

	public readonly state = (): GraphReadState => this.#state;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	/** Reads this in place of what was wanted before; null wants nothing. */
	public want(request: GraphReadRequest | null): void {
		const before = this.#state;
		const same = asksTheSame(before.request, request);
		if (same && before.request?.revision === request?.revision) return;
		this.#stop();
		if (request === null) {
			this.#change(NOTHING_READ);
			return;
		}
		// While the working tree moves, what was read of it stays until it is read again.
		const changes = this.#keptChanges(request);
		const details = request.commit === null ? null : (this.#details.get(request.commit) ?? null);
		this.#change({ changes, details, error: null, request, tags: this.#keptTags(request) });
		this.#timer = setTimeout(() => {
			this.#timer = null;
			void this.#readAll(request);
		}, READ_DELAY_MS);
	}

	/** Reads what failed once more. */
	public retry(): void {
		const { request } = this.#state;
		if (request === null) return;
		this.#stop();
		this.#change({ error: null });
		void this.#readAll(request);
	}

	public dispose(): void {
		this.#stop();
		this.#git = null;
		this.#listeners.clear();
	}

	#stop(): void {
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = null;
		this.#reading?.abort();
		this.#reading = null;
	}

	/** What was read of the changes asked for last; null while some never were. */
	#keptChanges({ untracked, versions }: GraphReadRequest): readonly GraphChange[] | null {
		const all: GraphChange[] = [];
		for (const pair of versions) {
			const key = versionsKey(pair);
			const known = pair.to === null ? this.#now.get(key)?.changes : this.#changes.get(key);
			if (known === undefined) return null;
			for (const change of known) all.push({ change, versions: pair });
		}
		const added = untracked ? this.#now.get(UNTRACKED)?.changes : [];
		if (added === undefined) return null;
		for (const change of added) all.push({ change, versions: { from: null, to: null } });
		// The same changes stay the same list, which nothing then draws again.
		const { changes: before } = this.#state;
		const same =
			before?.length === all.length &&
			before.every(
				({ change, versions: pair }, at) =>
					change === all[at]?.change &&
					pair.from === all[at].versions.from &&
					pair.to === all[at].versions.to,
			);
		return same ? before : all;
	}

	#keptTags({ tags }: GraphReadRequest): readonly GraphTagDetails[] {
		return tags.flatMap(({ name, object }) => {
			const known = this.#tags.get(object);
			return known === undefined ? [] : [{ ...known, name }];
		});
	}

	async #readAll(request: GraphReadRequest): Promise<void> {
		const git = this.#git;
		if (git === null) return;
		const controller = new AbortController();
		this.#reading = controller;
		const { signal } = controller;
		const { commit, revision, untracked, versions } = request;
		void this.#readTags(git, request, signal);
		const results = await Promise.all([
			this.#keep(this.#details, commit, async (name) => {
				const result = await git.commitDetails(
					{ commit: name, repository: this.#repository },
					signal,
				);
				if (result.kind === 'ok' && !signal.aborted) this.#change({ details: result.value });
				return result;
			}),
			...versions.map((pair) => {
				const compare = (): ReturnType<GitPort['compare']> =>
					git.compare({ ...pair, repository: this.#repository }, signal);
				return pair.to === null
					? this.#keepNow(versionsKey(pair), revision, compare)
					: this.#keep(this.#changes, versionsKey(pair), compare);
			}),
			untracked
				? this.#keepNow(UNTRACKED, revision, () => this.#readUntracked(git, revision, signal))
				: null,
		]);
		if (signal.aborted) return;
		this.#reading = null;
		// Files that moved while they were read come with the next status, which asks again.
		const failed = results.find((error) => error !== null && error.code !== 'stale-revision');
		this.#change({
			changes: this.#keptChanges(request) ?? this.#state.changes,
			error: failed ?? null,
		});
	}

	/** Reads what the tags say, which the rest does without where it cannot be read. */
	async #readTags(git: GitPort, request: GraphReadRequest, signal: AbortSignal): Promise<void> {
		if (request.tags.length === 0) return;
		await Promise.all(
			request.tags.map(({ name, object }) =>
				this.#keep(this.#tags, object, () =>
					git.tagDetails({ name, repository: this.#repository }, signal),
				),
			),
		);
		if (!signal.aborted) this.#change({ tags: this.#keptTags(request) });
	}

	/** Reads one thing unless it is kept, or nothing is asked; why it could not be read. */
	async #keep<Value>(
		kept: KeptValues<Value>,
		key: string | null,
		read: (key: string) => Promise<FileResult<Value>>,
	): Promise<FileError | null> {
		if (key === null || kept.get(key) !== undefined) return null;
		const result = await read(key);
		if (result.kind === 'error') return result.error;
		kept.set(key, result.value);
		return null;
	}

	/** Reads what changed up to the files as they are now, unless it was at this very status. */
	async #keepNow(
		key: string,
		revision: number,
		read: () => Promise<FileResult<readonly GitComparedChange[]>>,
	): Promise<FileError | null> {
		const status = `${this.#served}@${revision}`;
		const before = this.#now.get(key);
		if (before?.status === status) return null;
		const result = await read();
		if (result.kind === 'error') return result.error;
		const now = result.value;
		const known = before?.changes;
		const same =
			known?.length === now.length && known.every((one, at) => isSameChange(one, now[at]));
		this.#now.set(key, { changes: same ? known : now, status });
		return null;
	}

	async #readUntracked(
		git: GitPort,
		revision: number,
		signal: AbortSignal,
	): Promise<FileResult<readonly GitComparedChange[]>> {
		const found: GitComparedChange[] = [];
		let cursor: string | undefined;
		do {
			const page = await git.statusPage({ cursor, repository: this.#repository, revision }, signal);
			if (page.kind === 'error') return page;
			for (const { path, x } of page.value.entries) {
				if (x !== '?') continue;
				found.push({ deletions: null, insertions: null, original: null, path, type: 'added' });
			}
			cursor = page.value.cursor ?? undefined;
		} while (cursor !== undefined && found.length < MOST_UNTRACKED);
		return { kind: 'ok', value: found };
	}

	#change(change: Partial<GraphReadState>): void {
		this.#state = { ...this.#state, ...change };
		for (const listener of this.#listeners) listener();
	}
}
