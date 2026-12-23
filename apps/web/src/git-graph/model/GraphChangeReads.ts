import type {
	FileError,
	FileResult,
	GitCommitDetails,
	GitComparedChange,
	GitPort,
	GitTagDetails,
} from '../../file-session';
import { asksTheSame, type GraphReadRequest, type GraphVersions } from './graph-read-request';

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
/** How many answers are kept for the way back. */
const KEPT = 64;
/** How many untracked files are listed at most. */
const MOST_UNTRACKED = 2000;

const NOTHING_READ: GraphReadState = {
	changes: null,
	details: null,
	error: null,
	request: null,
	tags: [],
};

/** The answers used last, by what was asked. */
class Kept<Value> {
	readonly #values = new Map<string, Value>();

	public get(key: string): Value | undefined {
		const value = this.#values.get(key);
		if (value === undefined) return undefined;
		this.#values.delete(key);
		this.#values.set(key, value);
		return value;
	}

	public set(key: string, value: Value): void {
		this.#values.set(key, value);
		const [oldest] = this.#values.keys();
		if (this.#values.size > KEPT && oldest !== undefined) this.#values.delete(oldest);
	}
}

/** A name for versions compared; the files as they are now are another version with each status. */
function versionsKey({ from, to }: GraphVersions, revision: number): string {
	return `${from ?? ''}..${to ?? `@${revision}`}`;
}

/** A name for the files Git did not track at a status. */
function untrackedKey(revision: number): string {
	return `untracked@${revision}`;
}

/**
 * Reads what the details show: a commit in full, and the files that changed. What commits say never
 * changes, so answers are kept, and going back to one shows it at once.
 */
export class GraphChangeReads {
	/** Between two commits, or from nothing. */
	readonly #changes = new Kept<readonly GitComparedChange[]>();
	readonly #details = new Kept<GitCommitDetails>();
	readonly #listeners = new Set<() => void>();
	readonly #repository: string;
	/** Null while no session shows the repository. */
	#git: GitPort | null = null;
	/** Up to the files as they are now, by a session's own count of its statuses. */
	#now = new Kept<readonly GitComparedChange[]>();
	#reading: AbortController | null = null;
	#state: GraphReadState = NOTHING_READ;
	/** By the objects that hold them. */
	readonly #tags = new Kept<GitTagDetails>();
	#timer: ReturnType<typeof setTimeout> | null = null;

	public constructor(repository: string) {
		this.#repository = repository;
	}

	/** Reads through this from now on, or not at all for null; what is still wanted waits for it. */
	public serve(git: GitPort | null): void {
		this.#stop();
		this.#git = git;
		this.#now = new Kept();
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
		const changes = this.#keptChanges(request) ?? (same ? before.changes : null);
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

	#keptChanges({ revision, untracked, versions }: GraphReadRequest): readonly GraphChange[] | null {
		const all: GraphChange[] = [];
		for (const pair of versions) {
			const known = this.#keptOf(pair).get(versionsKey(pair, revision));
			if (known === undefined) return null;
			for (const change of known) all.push({ change, versions: pair });
		}
		const added = untracked ? this.#now.get(untrackedKey(revision)) : [];
		if (added === undefined) return null;
		for (const change of added) all.push({ change, versions: { from: null, to: null } });
		return all;
	}

	#keptTags({ tags }: GraphReadRequest): readonly GraphTagDetails[] {
		return tags.flatMap(({ name, object }) => {
			const known = this.#tags.get(object);
			return known === undefined ? [] : [{ ...known, name }];
		});
	}

	#keptOf({ to }: GraphVersions): Kept<readonly GitComparedChange[]> {
		return to === null ? this.#now : this.#changes;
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
			...versions.map((pair) =>
				this.#keep(this.#keptOf(pair), versionsKey(pair, revision), () =>
					git.compare({ ...pair, repository: this.#repository }, signal),
				),
			),
			this.#keep(this.#now, untracked ? untrackedKey(revision) : null, () =>
				this.#readUntracked(git, revision, signal),
			),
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
		kept: Kept<Value>,
		key: string | null,
		read: (key: string) => Promise<FileResult<Value>>,
	): Promise<FileError | null> {
		if (key === null || kept.get(key) !== undefined) return null;
		const result = await read(key);
		if (result.kind === 'error') return result.error;
		kept.set(key, result.value);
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
