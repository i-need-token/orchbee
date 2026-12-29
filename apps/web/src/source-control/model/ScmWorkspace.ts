import type {
	FileError,
	GitPort,
	GitRepositorySummary,
	GitStatusEntry,
	GitSummary,
} from '../../file-session';
import { applyScmChange, type ScmRanChange } from './applyScmChange';
import { keepSameGroups, scmResourceGroups, type ScmResourceGroups } from './scm-resource';

/** One repository with the groups of its latest read status. */
export interface ScmRepositoryState {
	/** The groups at `revision`, kept while a newer status loads; null before the first read. */
	readonly groups: ScmResourceGroups | null;
	/** Status pages are being read for this repository now. */
	readonly loading: boolean;
	/** The groups show what a change did before a status read after it says. */
	readonly optimistic: boolean;
	/** The latest summary, whose counts follow the groups while they are optimistic. */
	readonly summary: GitRepositorySummary;
}

/** What Source Control knows of one Workspace. */
export interface ScmWorkspaceState {
	/** The summary is from before a gap: Git, which starts again, has yet to find the repositories. */
	readonly outdated: boolean;
	readonly repositories: readonly ScmRepositoryState[];
	/** The latest summary; null before the first. A gap keeps the last one until the next. */
	readonly summary: GitSummary | null;
}

/** A change that ran after the status at `revision`. */
interface RanChange {
	readonly change: ScmRanChange;
	readonly revision: number;
}

interface StatusLoad {
	abort: AbortController | null;
	/** The changes that `read` does not count, the oldest first. */
	changes: readonly RanChange[];
	/** The last summary that `changes` counted, with its counts. */
	counted: { readonly from: GitRepositorySummary; readonly to: GitRepositorySummary } | null;
	/** `read` with `changes`, as the rows show. */
	groups: ScmResourceGroups | null;
	/** The revision `read` holds, or null when it must be read again whatever the summary says. */
	loaded: number | null;
	/** The revision being read or waiting for a turn. */
	pending: number | null;
	read: ScmResourceGroups | null;
}

interface Observer {
	readonly listener: () => void;
	readonly status: boolean;
}

/** How many repositories read status pages at once, as VS Code opens at most five at a time. */
const MAXIMUM_CONCURRENT_LOADS = 5;

/** How long a service that starts again may take to find the repositories there were. */
const DISCOVERY_MILLISECONDS = 2000;

const EMPTY_STATE: ScmWorkspaceState = { outdated: false, repositories: [], summary: null };
const NO_CHANGES: readonly RanChange[] = [];

function applied(groups: ScmResourceGroups, changes: readonly RanChange[]): ScmResourceGroups {
	return changes.reduce((shown, { change }) => applyScmChange(shown, change), groups);
}

/** A summary with the counts that the changes after its status leave. */
function countedSummary(load: StatusLoad, summary: GitRepositorySummary): GitRepositorySummary {
	if (load.counted?.from === summary) return load.counted.to;
	const changes = load.changes.filter(({ revision }) => revision >= summary.revision);
	if (load.read === null || changes.length === 0) return summary;
	const before = load.read;
	const after = applied(before, changes);
	const moved = (count: number, size: (groups: ScmResourceGroups) => number): number =>
		Math.max(0, count + size(after) - size(before));
	const untracked = ({ workingTree }: ScmResourceGroups): number =>
		workingTree.filter(({ status }) => status === 'untracked').length;
	const counts = {
		index: moved(summary.counts.index, ({ index }) => index.length),
		merge: moved(summary.counts.merge, ({ merge }) => merge.length),
		untracked: moved(summary.counts.untracked, untracked),
		workingTree: moved(
			summary.counts.workingTree,
			(groups) => groups.workingTree.length - untracked(groups),
		),
	};
	load.counted = { from: summary, to: { ...summary, counts } };
	return load.counted.to;
}

/** Whether a summary may only say that the service has yet to look for repositories. */
function namesNothing({ candidates, git, repositories, unsafe }: GitSummary): boolean {
	return (
		git.state === 'ok' &&
		repositories.length === 0 &&
		candidates.length === 0 &&
		unsafe.length === 0
	);
}

/**
 * Source Control for one Workspace's session. It follows the summary while anyone observes it,
 * and reads each displayed repository's status pages at the summary's revision while an observer
 * wants rows, so a Workspace whose Changes nobody shows reads only its summary. A newer revision
 * replaces a read in progress, a stale one waits for the summary that follows, and the previous
 * groups stay until the new ones are whole. What a change run here did shows as soon as it ran,
 * until a status read after it is whole.
 *
 * What it knew stays for whoever observes it next, and through a gap: each repository as it was,
 * until the service has read its status again, and rows that turn out the same are the same objects.
 */
export class ScmWorkspace {
	/** A summary that names no repository, held back while the service may still look for them. */
	#discovering: { summary: GitSummary; readonly timer: ReturnType<typeof setTimeout> } | null =
		null;
	/** Counts the gaps, which void what was known of revisions before them. */
	#gaps = 0;
	readonly #git: GitPort;
	readonly #loads = new Map<string, StatusLoad>();
	readonly #observers = new Set<Observer>();
	#outdated = false;
	#queue: string[] = [];
	#running = 0;
	#state: ScmWorkspaceState = EMPTY_STATE;
	/** The latest summary as it came, by whose revisions the pages are read. */
	#summary: GitSummary | null = null;
	#unsubscribe: (() => void) | null = null;

	constructor(git: GitPort) {
		this.#git = git;
	}

	get state(): ScmWorkspaceState {
		return this.#state;
	}

	/**
	 * Calls `listener` after every change while observed. With `status`, the repositories' rows are
	 * read as well; otherwise only the summary is followed.
	 */
	observe(listener: () => void, options: { readonly status: boolean }): () => void {
		const observer: Observer = { listener, status: options.status };
		this.#observers.add(observer);
		this.#unsubscribe ??= this.#follow();
		this.#schedule();
		return () => {
			if (!this.#observers.delete(observer)) return;
			if (this.#observers.size === 0) {
				this.#unsubscribe?.();
				this.#unsubscribe = null;
				// Whoever observes it next gets a new stream, maybe of a service that started since.
				this.#lose();
			} else if (!this.#wantsStatus()) this.#stopLoads();
		};
	}

	/**
	 * Forgets all it knows, as of files that turned out to be another place's, and reads the place
	 * they are in now as for the first time.
	 */
	forget(): void {
		this.#gaps += 1;
		this.#stopDiscovering();
		this.#outdated = false;
		this.#summary = null;
		this.#state = EMPTY_STATE;
		this.#stopLoads();
		this.#loads.clear();
		if (this.#unsubscribe !== null) {
			// A new follower is told the summary of now again, or the first one of the new place.
			const unfollow = this.#unsubscribe;
			this.#unsubscribe = this.#follow();
			unfollow();
		}
		for (const observer of this.#observers) observer.listener();
	}

	/**
	 * Readies a change of a repository about to run; the call it returns, for when it ran, shows what
	 * it did in the rows.
	 */
	expect(repository: string): (change: ScmRanChange) => void {
		const summaryNow = (): GitRepositorySummary | undefined =>
			this.#state.summary?.repositories.find((each) => each.repository === repository);
		const gaps = this.#gaps;
		const before = summaryNow()?.revision;
		return (change) => {
			const load = this.#loads.get(repository);
			const summary = summaryNow();
			if (gaps !== this.#gaps || load === undefined || summary === undefined) return;
			if (!this.#wantsStatus()) return;
			// A change answers before the status that counts it. Should that one be here already, no
			// other would come to say what the rows show.
			const counted = summary.revision !== before && summary.busy === null && !summary.stale;
			if (counted) return;
			load.changes = [...load.changes, { change, revision: summary.revision }];
			load.counted = null;
			if (load.groups !== null) load.groups = applyScmChange(load.groups, change);
			this.#publish(this.#state.summary);
		};
	}

	#follow(): () => void {
		return this.#git.subscribe((event) => {
			if (event.kind === 'gap') this.#lose();
			else this.#summarize(event.summary);
		});
	}

	#wantsStatus(): boolean {
		for (const observer of this.#observers) if (observer.status) return true;
		return false;
	}

	/**
	 * Records were lost: a restarted service counts revisions afresh, so reads in progress are void and
	 * every repository is read again at the next summary, its rows shown until then.
	 */
	#lose(): void {
		this.#gaps += 1;
		this.#outdated = true;
		this.#stopDiscovering();
		for (const load of this.#loads.values()) {
			load.changes = NO_CHANGES;
			load.counted = null;
			load.loaded = null;
		}
		this.#stopLoads();
	}

	/**
	 * Takes a summary. After a gap, one that names no repository where there were some waits, as a
	 * service that starts again sends one before it looks for them.
	 */
	#summarize(summary: GitSummary): void {
		const known = this.#state.summary?.repositories.length ?? 0;
		if (!this.#outdated || known === 0 || !namesNothing(summary)) {
			this.#take(summary);
		} else if (this.#discovering === null) {
			const timer = setTimeout(() => {
				if (this.#discovering !== null) this.#take(this.#discovering.summary);
			}, DISCOVERY_MILLISECONDS);
			this.#discovering = { summary, timer };
		} else {
			this.#discovering.summary = summary;
		}
	}

	#stopDiscovering(): void {
		if (this.#discovering !== null) clearTimeout(this.#discovering.timer);
		this.#discovering = null;
	}

	/** A summary whose repositories without a status yet are as they were last known. */
	#bridge(summary: GitSummary): GitSummary {
		const known = new Map(
			this.#state.summary?.repositories.map((each) => [each.repository, each]) ?? [],
		);
		const repositories = summary.repositories.map((each) =>
			each.warm ? each : (known.get(each.repository) ?? each),
		);
		const bridged = repositories.some((each, index) => each !== summary.repositories[index]);
		return bridged ? { ...summary, repositories } : summary;
	}

	#take(summary: GitSummary): void {
		this.#stopDiscovering();
		const displayed = new Set(summary.repositories.map(({ repository }) => repository));
		for (const [repository, load] of this.#loads) {
			if (displayed.has(repository)) continue;
			if (load.abort !== null) {
				load.abort.abort();
				this.#running -= 1;
			}
			this.#loads.delete(repository);
		}
		this.#queue = this.#queue.filter((repository) => displayed.has(repository));
		this.#outdated = false;
		this.#summary = summary;
		this.#publish(this.#bridge(summary));
		this.#schedule();
	}

	/** Queues a read for each displayed repository whose status is newer than its rows. */
	#schedule(): void {
		const summary = this.#summary;
		if (summary === null || this.#outdated || !this.#wantsStatus()) return;
		for (const repository of summary.repositories) {
			// A repository whose status was never read has no pages yet.
			if (!repository.warm) continue;
			let load = this.#loads.get(repository.repository);
			if (load === undefined) {
				load = {
					abort: null,
					changes: NO_CHANGES,
					counted: null,
					groups: null,
					loaded: null,
					pending: null,
					read: null,
				};
				this.#loads.set(repository.repository, load);
			}
			if (load.loaded === repository.revision || load.pending === repository.revision) continue;
			load.abort?.abort();
			if (load.abort !== null) this.#running -= 1;
			load.abort = null;
			load.pending = repository.revision;
			if (!this.#queue.includes(repository.repository)) this.#queue.push(repository.repository);
		}
		this.#drain();
	}

	#drain(): void {
		while (this.#running < MAXIMUM_CONCURRENT_LOADS) {
			const repository = this.#queue.shift();
			if (repository === undefined) break;
			const load = this.#loads.get(repository);
			if (load === undefined || load.pending === null) continue;
			const abort = new AbortController();
			load.abort = abort;
			this.#running += 1;
			void this.#read(repository, load.pending, abort.signal).then((result) => {
				if (abort.signal.aborted || load.abort !== abort) return;
				load.abort = null;
				this.#running -= 1;
				const revision = load.pending;
				load.pending = null;
				if (result.kind === 'ok' && revision !== null) {
					// A status from before a change leaves it to be shown still.
					load.changes = load.changes.filter((ran) => ran.revision >= revision);
					load.counted = null;
					load.read = keepSameGroups(load.groups, scmResourceGroups(result.entries));
					load.groups = applied(load.read, load.changes);
					load.loaded = revision;
				}
				// A stale revision or a failure waits for the next summary to read again.
				this.#publish(this.#state.summary);
				this.#drain();
			});
		}
		this.#publish(this.#state.summary);
	}

	async #read(
		repository: string,
		revision: number,
		signal: AbortSignal,
	): Promise<
		| { readonly entries: readonly GitStatusEntry[]; readonly kind: 'ok' }
		| { readonly error: FileError; readonly kind: 'error' }
	> {
		const entries: GitStatusEntry[] = [];
		let cursor: string | undefined;
		for (;;) {
			const page = await this.#git.statusPage({ cursor, repository, revision }, signal);
			if (page.kind === 'error') return page;
			entries.push(...page.value.entries);
			if (page.value.cursor === null) return { entries, kind: 'ok' };
			cursor = page.value.cursor;
		}
	}

	#stopLoads(): void {
		for (const load of this.#loads.values()) {
			load.abort?.abort();
			load.abort = null;
			load.pending = null;
		}
		this.#queue = [];
		this.#running = 0;
		this.#publish(this.#state.summary);
	}

	#publish(summary: GitSummary | null): void {
		const repositories =
			summary?.repositories.map((repository) => {
				const load = this.#loads.get(repository.repository);
				return {
					groups: load?.groups ?? null,
					loading: load !== undefined && load.pending !== null,
					optimistic: load !== undefined && load.changes.length > 0,
					summary: load === undefined ? repository : countedSummary(load, repository),
				};
			}) ?? [];
		const outdated = this.#outdated;
		const previous = this.#state;
		const unchanged =
			previous.outdated === outdated &&
			previous.summary === summary &&
			previous.repositories.length === repositories.length &&
			previous.repositories.every(
				(state, index) =>
					state.groups === repositories[index]?.groups &&
					state.loading === repositories[index]?.loading &&
					state.optimistic === repositories[index]?.optimistic &&
					state.summary === repositories[index]?.summary,
			);
		if (unchanged) return;
		this.#state = { outdated, repositories, summary };
		for (const observer of this.#observers) observer.listener();
	}
}
