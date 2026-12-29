import type {
	FileError,
	FileRecordStorage,
	FileResult,
	GitCommitChange,
	GitLogCommit,
	GitRepositorySummary,
} from '../../file-session';
import { VirtualTreeModel } from '../../virtual-tree';
import { readGitChanges } from '../model/readGitChanges';
import { readGitRefs, type GitRefs } from '../model/readGitRefs';
import type { ScmGraphFilter, ScmGraphViewState, ScmViewMode } from '../model/scm-view-state';
import {
	readSourceControlGraphState,
	writeSourceControlGraphState,
} from '../model/source-control-view-state-storage';
import type { ScmRemoteOperations } from '../model/ScmRemoteOperations';
import { scmRemoteOperationsOf } from '../model/scmRemoteOperationsOf';
import type { SourceControlModel } from '../model/SourceControlModel';
import { scmGitHubRepositoryUrl } from '../utils/scmGitHubRepositoryUrl';
import {
	scmGraphHead,
	scmGraphReference,
	type ScmGraphHead,
	type ScmGraphReference,
} from './scm-graph-references';
import {
	keepSameScmGraphRows,
	SCM_GRAPH_INPUT,
	scmGraphEntryKey,
	scmGraphSource,
	type ScmGraphEntry,
	type ScmGraphItem,
} from './scm-graph-tree';
import { scmGraphEntries } from './scmGraphEntries';

/** VS Code's `scm.graph.pageSize`. */
const PAGE_SIZE = 50;
/** The most commits a page holds, as the backend takes it. */
const MAXIMUM_PAGE_SIZE = 1000;
/** How many revisions one log walks from at most. */
const MAXIMUM_REVISIONS = 256;
/** How many repositories' graphs one Workspace keeps, the least recently shown going first. */
const REMEMBERED_REPOSITORIES = 4;
/** Where VS Code reveals the commit `HEAD` is on: in the middle. */
const REVEALED_AT = 0.5;

/** About how many bytes each takes with its row, as measured: a commit beside its message. */
const COMMIT_BYTES = 1500;
const FILE_BYTES = 800;
const REFERENCE_BYTES = 200;

/** What the Graph's section draws besides its rows. */
export interface ScmGraphState {
	/** Whether its progress shows. */
	readonly busy: boolean;
	/** Whether the branch or commit `HEAD` is on is among the references shown. */
	readonly currentShown: boolean;
	/** Whether the repository's history was read and holds nothing to show. */
	readonly empty: boolean;
	/** The references shown; null until they were read. */
	readonly filter: 'all' | 'auto' | readonly ScmGraphReference[] | null;
	/** The repository's page on GitHub; null without one. */
	readonly gitHub: string | null;
	/** Where `HEAD` is, as last read. */
	readonly head: ScmGraphHead;
	readonly loadingMore: boolean;
	readonly mode: ScmViewMode;
	/** Whether the references moved without the rows following them. */
	readonly outdated: boolean;
	/** Whether nobody asked for the read that runs, which has rows to show meanwhile. */
	readonly quiet: boolean;
	/** The repository shown; null while there is none. */
	readonly repository: string | null;
}

interface ScmGraphModelOptions {
	readonly sourceControl: SourceControlModel;
	readonly storage: FileRecordStorage | undefined;
}

/** The history shown, as far as it was loaded. */
interface LoadedGraph {
	readonly commits: readonly GitLogCommit[];
	/** Where the next commits start; null once all were loaded. */
	readonly cursor: string | null;
	/** The references it starts from. */
	readonly filter: readonly ScmGraphReference[];
	readonly head: ScmGraphHead;
	/** The filter the Workspace keeps, which chose them; undefined for VS Code's Auto. */
	readonly kept: ScmGraphFilter | undefined;
	readonly mergeBase: string | null;
	readonly query: ScmGraphQuery;
	/** The repository's references as it was loaded for them. */
	readonly references: ReadReferences;
	readonly repository: string;
}

/** What the log walks: every reference, or these revisions; none of them without any. */
interface ScmGraphQuery {
	readonly all: boolean;
	readonly revisions: readonly string[];
}

interface ReadReferences extends GitRefs {
	readonly head: ScmGraphHead;
}

/** What the Graph knows of one repository, with the list that shows it. */
interface RepositoryGraph {
	/** Whether it is from before the Graph last came to show it, so what moved since comes in place. */
	away: boolean;
	/** The files each opened commit or node changed, by the commits they are between. */
	readonly changes: Map<string, readonly GitCommitChange[]>;
	/** The status at which the history could not be read, which a newer one tries again. */
	failed: GitRepositorySummary | null;
	loaded: LoadedGraph | null;
	/** The references as last read; null where the next load is to read them. */
	references: ReadReferences | null;
	rows: readonly ScmGraphItem[];
	/** The status its references were last read at; null where they are to be read. */
	seen: GitRepositorySummary | null;
	state: ScmGraphState;
	readonly tree: VirtualTreeModel<string, ScmGraphItem>;
}

const NO_HEAD: ScmGraphHead = { base: null, current: null, remote: null };
const NO_ROWS: readonly ScmGraphItem[] = [];

/** The references VS Code's Auto shows: the current branch, its remote one and its base. */
function automaticFilter({ base, current, remote }: ScmGraphHead): readonly ScmGraphReference[] {
	return [current, remote, base].filter((reference) => reference !== null);
}

/** Whether a reference came, went or moved between two reads. */
function referencesMoved(one: ReadReferences, other: ReadReferences): boolean {
	const commits = new Map(one.refs.map((ref) => [scmGraphReference(ref).id, ref.commit]));
	return (
		commits.size !== other.refs.length ||
		other.refs.some((ref) => commits.get(scmGraphReference(ref).id) !== ref.commit)
	);
}

function sameReference(one: ScmGraphReference | null, other: ScmGraphReference | null): boolean {
	return one?.id === other?.id && one?.commit === other?.commit;
}

/** Whether nothing a repository's references follow changed between two of its statuses. */
function sameStatus(one: GitRepositorySummary, other: GitRepositorySummary): boolean {
	return (
		one.revision === other.revision &&
		one.head.branch === other.head.branch &&
		one.head.commit === other.head.commit &&
		one.upstream?.name === other.upstream?.name
	);
}

/** Commits with those after them, some of which history that moved between two pages may repeat. */
function continued(
	commits: readonly GitLogCommit[],
	next: readonly GitLogCommit[],
): readonly GitLogCommit[] {
	const known = new Set(commits.map(({ commit }) => commit));
	return [...commits, ...next.filter(({ commit }) => !known.has(commit))];
}

/** What names the changes between an entry's commits. */
function changesId({ comparison: { from, to } }: ScmGraphEntry): string {
	return `${from ?? ''}\0${to}`;
}

/**
 * The Graph of one Workspace's Source Control: the repository it shows, the references it starts
 * from, and the history loaded so far with the files each commit changed. It loads the history again
 * from its start when the references moved, and scrolls to the top, as VS Code's graph does.
 *
 * It follows Source Control while it is awake, as its section shows its rows. Between, and for the
 * repositories it showed before, it keeps what it read and where its list was: that shows at once as
 * it comes back, and what moved meanwhile then changes only the rows it moved, with the list where
 * it is.
 */
export class ScmGraphModel {
	readonly #graphs = new Map<string | null, RepositoryGraph>();
	readonly #listeners = new Set<() => void>();
	readonly #operations: ScmRemoteOperations;
	readonly #options: ScmGraphModelOptions;
	#awake = false;
	/** Whether a background fetch of the repository shown ended since the references were read. */
	#background = false;
	/** The repository the person chose; null for the one last used. */
	#chosen: string | null = null;
	#disposed = false;
	/** The graph shown. */
	#graph: RepositoryGraph;
	/** The look at the references that runs, and whether it should run again once it ends. */
	#looking: { again: boolean; readonly controller: AbortController } | null = null;
	/** Hears a read that failed, while awake. */
	#onFailed: ((error: FileError) => void) | null = null;
	/** Stops the read of the history that runs; null while none does. */
	#read: AbortController | null = null;
	/** Settles once the read that runs does. */
	#reads: Promise<void> = Promise.resolve();
	#view: ScmGraphViewState;

	constructor(options: ScmGraphModelOptions) {
		const { sourceControl, storage } = options;
		this.#options = options;
		this.#operations = scmRemoteOperationsOf(sourceControl.session.git);
		this.#view = readSourceControlGraphState(storage, sourceControl.session.workspaceId);
		this.#graph = this.#graphOf(null);
		this.#follow();
	}

	get state(): ScmGraphState {
		return this.#graph.state;
	}

	/** The rows of the repository shown; each repository has a list of its own. */
	get tree(): VirtualTreeModel<string, ScmGraphItem> {
		return this.#graph.tree;
	}

	/** About how many bytes what it holds takes: commits, the files read of them, and references. */
	get weight(): number {
		let weight = 0;
		for (const { changes, loaded } of this.#graphs.values()) {
			for (const { message } of loaded?.commits ?? []) weight += COMMIT_BYTES + message.length;
			weight += (loaded?.references.refs.length ?? 0) * REFERENCE_BYTES;
			for (const files of changes.values()) weight += files.length * FILE_BYTES;
		}
		return weight;
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/**
	 * Follows Source Control until the call it returns, one section at a time; `onFailed` hears a read
	 * that failed.
	 */
	wake(onFailed: (error: FileError) => void): () => void {
		const { sourceControl } = this.#options;
		const unsubscribes = [
			sourceControl.subscribe(() => this.#follow()),
			// What a background fetch moved is looked for as it ends, before anything else moves more.
			this.#operations.subscribe((repository) => {
				if (repository !== this.state.repository) return;
				this.#background = true;
				void this.#check();
			}),
		];
		this.#awake = true;
		this.#onFailed = onFailed;
		this.#recall();
		this.#follow();
		return () => {
			if (unsubscribes.length === 0) return;
			for (const unsubscribe of unsubscribes.splice(0)) unsubscribe();
			this.#awake = false;
			this.#onFailed = null;
			this.#stop();
		};
	}

	/** The commit or node known by the key; null once it left the graph. */
	entry(key: string): ScmGraphEntry | null {
		for (const item of this.#graph.rows) {
			if (item.kind === 'entry' && scmGraphEntryKey(item.entry) === key) return item.entry;
		}
		return null;
	}

	/** Shows a repository; null for the one last used. */
	choose(repository: string | null): void {
		this.#chosen = repository;
		this.#follow();
	}

	/** Shows other references of the repository shown, which the Workspace remembers. */
	setFilter(filter: ScmGraphFilter | 'auto'): void {
		const { repository } = this.state;
		if (repository === null) return;
		this.#keepFilter(repository, filter);
		void this.#load();
	}

	/** View as List or View as Tree, which the Workspace remembers. */
	setMode(mode: ScmViewMode): void {
		if (this.#view.mode === mode) return;
		this.#keep({ ...this.#view, mode });
		this.#listAsKept();
	}

	/** Loads the history again from its start, as far as one page. */
	refresh(): Promise<void> {
		this.#graph.references = null;
		return this.#load();
	}

	/** Loads the next commits. */
	async loadMore(): Promise<void> {
		if (this.#read === null) await this.#loadPages(() => true);
	}

	/** Shows the commit `HEAD` is on, loading the history as far as it. */
	async revealCurrent(): Promise<void> {
		await this.#reads;
		const { current } = this.state.head;
		const commit = current?.commit ?? null;
		if (commit === null || !this.state.currentShown) return;
		if (this.#reveal(commit)) return;
		await this.#loadPages((commits) => commits.some((each) => each.commit === commit));
		this.#reveal(commit);
	}

	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#stop();
		this.#listeners.clear();
		for (const { tree } of this.#graphs.values()) tree.dispose();
	}

	/** Follows Source Control: the repository shown, and its status, which its references move with. */
	#follow(): void {
		if (this.#disposed) return;
		const { sourceControl } = this.#options;
		const { active, workspace } = sourceControl.state;
		const summaries = sourceControl.state.repositories.map(({ summary }) => summary);
		const find = (repository: string | null): GitRepositorySummary | null =>
			summaries.find((summary) => summary.repository === repository) ?? null;
		if (this.#chosen !== null && find(this.#chosen) === null) {
			this.#chosen = summaries[0]?.repository ?? null;
		}
		const shown = find(this.#chosen) ?? find(active) ?? summaries[0] ?? null;
		const repository = shown?.repository ?? null;
		if (repository !== this.state.repository) this.#show(repository);
		if (!this.#awake || !sourceControl.awake) return;
		const graph = this.#graph;
		if (workspace.outdated) {
			// What it knows is from before records were lost, as if it came back now.
			graph.away = true;
			graph.seen = null;
			return;
		}
		// A repository that closed would open again as another one.
		for (const [kept, { tree }] of this.#graphs) {
			if (kept === null || find(kept) !== null) continue;
			this.#graphs.delete(kept);
			tree.dispose();
		}
		// A repository's references are read once its status was.
		if (shown === null || !shown.warm) return;
		if (graph.seen === null && graph.loaded === null) {
			void this.#load();
		} else if (graph.failed !== null) {
			if (graph.failed !== shown) void this.#load({ quiet: true });
		} else if (graph.seen === null || !sameStatus(graph.seen, shown)) {
			void this.#check();
		}
	}

	/** Shows another repository's graph: as it was left where it is kept, and empty otherwise. */
	#show(repository: string | null): void {
		this.#stop();
		this.#background = false;
		this.#graph = this.#graphOf(repository);
		this.#tell();
		this.#listAsKept();
	}

	#graphOf(repository: string | null): RepositoryGraph {
		const graph = this.#graphs.get(repository) ?? this.#emptyGraph(repository);
		this.#graphs.delete(repository);
		this.#graphs.set(repository, graph);
		for (const [kept, { tree }] of this.#graphs) {
			if (this.#graphs.size <= REMEMBERED_REPOSITORIES) break;
			this.#graphs.delete(kept);
			tree.dispose();
		}
		return graph;
	}

	#emptyGraph(repository: string | null): RepositoryGraph {
		const { sourceControl } = this.#options;
		const graph: RepositoryGraph = {
			away: false,
			changes: new Map(),
			failed: null,
			loaded: null,
			references: null,
			rows: NO_ROWS,
			seen: null,
			state: {
				busy: false,
				currentShown: false,
				empty: false,
				filter: null,
				gitHub: null,
				head: NO_HEAD,
				loadingMore: false,
				mode: this.#view.mode,
				outdated: false,
				quiet: false,
				repository,
			},
			tree: new VirtualTreeModel({
				expandedByDefault: ({ kind }) => kind === 'folder',
				input: SCM_GRAPH_INPUT,
				source: scmGraphSource({
					changes: (entry, signal) => this.#changesOf(graph, entry, signal),
					options: () => ({
						compareNames: sourceControl.compareNames,
						mode: graph.state.mode,
						separator: sourceControl.state.rules?.separator ?? '/',
					}),
					rows: () => graph.rows,
				}),
			}),
		};
		return graph;
	}

	/** Takes up what the Workspace remembers, which another of its sessions may have changed since. */
	#recall(): void {
		const { sourceControl, storage } = this.#options;
		if (storage === undefined) return;
		this.#view = readSourceControlGraphState(storage, sourceControl.session.workspaceId);
		this.#listAsKept();
	}

	/** Lists the changes below the entries the way the Workspace remembers. */
	#listAsKept(): void {
		const { mode } = this.#view;
		if (this.state.mode === mode) return;
		this.#publish({ mode });
		void this.tree.refresh(null, { recursive: true });
	}

	/** Ends what is read of the repository shown, which is looked at again as it next shows. */
	#stop(): void {
		this.#looking?.controller.abort();
		this.#looking = null;
		this.#read?.abort();
		this.#read = null;
		const graph = this.#graph;
		graph.away = true;
		// The rows follow those they were loaded for, whichever were read since.
		graph.references = graph.loaded?.references ?? null;
		graph.seen = null;
		if (graph.state.busy) this.#publish({ busy: false, loadingMore: false, quiet: false });
	}

	/** Looks whether the references moved, and once more where that was asked for while it did. */
	async #check(): Promise<void> {
		if (this.#looking !== null) {
			this.#looking.again = true;
			return;
		}
		const looking = { again: true, controller: new AbortController() };
		this.#looking = looking;
		while (looking.again) {
			looking.again = false;
			if (!(await this.#look(looking.controller.signal))) break;
		}
		if (this.#looking === looking) this.#looking = null;
	}

	/** Reads the references again and loads the history anew when they moved; false when it could not. */
	async #look(signal: AbortSignal): Promise<boolean> {
		const graph = this.#graph;
		const { references: before } = graph;
		const { repository } = graph.state;
		// A load that runs reads the references itself and looks again at its end.
		if (before === null || repository === null) return false;
		const silent = this.#background || this.#operations.isFetching(repository);
		this.#background = false;
		const result = await this.#readReferences(signal);
		if (signal.aborted || graph.references !== before || result.kind === 'error') return false;
		const after = result.value;
		const { head, remotes } = after;
		const gitHub = scmGitHubRepositoryUrl(remotes);
		graph.references = after;
		const sameBranch = before.head.current?.id === head.current?.id;
		if (
			!sameBranch ||
			referencesMoved(before, after) ||
			(graph.away && !this.#filtersAsKept(graph))
		) {
			// VS Code parity: what a background fetch moved leaves a scrolled Graph as it is.
			const stays = sameBranch && silent && !graph.away && graph.tree.scrollTop > 0;
			if (stays) this.#publish({ gitHub, head, outdated: true });
			else void this.#load({ quiet: true });
			return true;
		}
		if (
			gitHub !== graph.state.gitHub ||
			!sameReference(before.head.remote, head.remote) ||
			!sameReference(before.head.base, head.base)
		) {
			this.#publish({ gitHub, head });
		}
		if (graph.loaded !== null) graph.loaded = { ...graph.loaded, references: after };
		this.#settle(graph);
		return true;
	}

	/** The graph now shows what its repository has, once a whole status said so. */
	#settle(graph: RepositoryGraph): void {
		if (graph.seen?.stale === false) graph.away = false;
	}

	/** Whether the history loaded starts from the references the Workspace remembers. */
	#filtersAsKept({ loaded }: RepositoryGraph): boolean {
		if (loaded === null) return true;
		return JSON.stringify(loaded.kept) === JSON.stringify(this.#keptFilter(loaded.repository));
	}

	async #readReferences(signal: AbortSignal): Promise<FileResult<ReadReferences>> {
		const graph = this.#graph;
		const summary = this.#options.sourceControl.state.repositories.find(
			(each) => each.summary.repository === graph.state.repository,
		)?.summary;
		if (summary === undefined) return { error: { code: 'not-found' }, kind: 'error' };
		graph.seen = summary;
		const { git } = this.#options.sourceControl.session;
		const result = await readGitRefs(git, { repository: summary.repository }, signal);
		if (result.kind === 'error') return result;
		return {
			kind: 'ok',
			value: { ...result.value, head: scmGraphHead(summary, result.value.refs) },
		};
	}

	/**
	 * Loads the first page of the history in place of a load that runs; quietly, without telling. What
	 * moved while the graph was away comes with as many commits as it had, and leaves the list where
	 * it is.
	 */
	async #load({ quiet = false }: { readonly quiet?: boolean } = {}): Promise<void> {
		const graph = this.#graph;
		const { repository } = graph.state;
		if (repository === null) return;
		const inPlace = quiet && graph.away;
		const held = inPlace ? (graph.loaded?.commits.length ?? 0) : 0;
		await this.#reading({ more: false, quiet }, async (signal) => {
			const references = await this.#currentReferences(signal);
			if (signal.aborted) return null;
			if (references.kind === 'error') return references.error;
			const { head, remotes } = references.value;
			const { filter, query } = this.#resolveFilter(repository, references.value);
			// New commits push down those that a scrolled list has in sight.
			const count = graph.tree.scrollTop > 0 ? held + PAGE_SIZE : Math.max(held, PAGE_SIZE);
			const [page, mergeBase] = await Promise.all([
				this.#readFirst(count, repository, query, signal),
				this.#readMergeBase(repository, head, signal),
			]);
			if (signal.aborted) return null;
			if (page.kind === 'error') return page.error;
			const kept = this.#keptFilter(repository);
			this.#setLoaded(graph, {
				...page.value,
				filter,
				head,
				kept,
				mergeBase,
				query,
				references: references.value,
				repository,
			});
			const { current } = head;
			const chosen = kept !== undefined && kept !== 'all';
			this.#publish({
				currentShown: current !== null && (!chosen || filter.some(({ id }) => id === current.id)),
				empty: page.value.commits.length === 0,
				filter: chosen ? filter : (kept ?? 'auto'),
				gitHub: scmGitHubRepositoryUrl(remotes),
				head,
				outdated: false,
			});
			if (!inPlace) graph.tree.setScrollTop(0);
			this.#settle(graph);
			return null;
		});
	}

	/** Loads pages after the history loaded, until what was loaded satisfies the check or it ends. */
	async #loadPages(enough: (commits: readonly GitLogCommit[]) => boolean): Promise<void> {
		const graph = this.#graph;
		await this.#reading({ more: true, quiet: false }, async (signal) => {
			for (;;) {
				const { loaded } = graph;
				if (loaded === null || loaded.cursor === null) return null;
				const page = await this.#readPage(
					loaded.repository,
					loaded.query,
					{ cursor: loaded.cursor, limit: PAGE_SIZE },
					signal,
				);
				if (signal.aborted) return null;
				if (page.kind === 'error') return page.error;
				const commits = continued(loaded.commits, page.value.commits);
				this.#setLoaded(graph, { ...loaded, commits, cursor: page.value.cursor });
				if (enough(commits)) return null;
			}
		});
	}

	#reading(
		options: { readonly more: boolean; readonly quiet: boolean },
		read: (signal: AbortSignal) => Promise<FileError | null>,
	): Promise<void> {
		this.#reads = this.#runRead(options, read);
		return this.#reads;
	}

	/** Runs a read of the history in place of one that runs, with its progress shown. */
	async #runRead(
		{ more, quiet }: { readonly more: boolean; readonly quiet: boolean },
		read: (signal: AbortSignal) => Promise<FileError | null>,
	): Promise<void> {
		const running = new AbortController();
		const graph = this.#graph;
		this.#read?.abort();
		this.#read = running;
		graph.failed = null;
		this.#publish({ busy: true, loadingMore: more, quiet: quiet && graph.loaded !== null });
		const error = await read(running.signal);
		if (this.#read !== running) return;
		this.#read = null;
		if (error !== null && error.code !== 'cancelled') {
			if (!more) {
				graph.failed = graph.seen;
				graph.references = null;
			}
			if (!quiet) this.#onFailed?.(error);
		}
		this.#publish({ busy: false, loadingMore: false, quiet: false });
		this.#follow();
	}

	async #currentReferences(signal: AbortSignal): Promise<FileResult<ReadReferences>> {
		const graph = this.#graph;
		if (graph.references !== null) return { kind: 'ok', value: graph.references };
		const result = await this.#readReferences(signal);
		if (result.kind === 'ok' && !signal.aborted) graph.references = result.value;
		return result;
	}

	/** Reads the history's first commits, at least `count` of them where it has as many. */
	async #readFirst(
		count: number,
		repository: string,
		query: ScmGraphQuery,
		signal: AbortSignal,
	): Promise<FileResult<Pick<LoadedGraph, 'commits' | 'cursor'>>> {
		let commits: readonly GitLogCommit[] = [];
		let cursor: string | null = null;
		do {
			const limit = Math.min(count - commits.length, MAXIMUM_PAGE_SIZE);
			const page = await this.#readPage(repository, query, { cursor, limit }, signal);
			if (page.kind === 'error') return page;
			commits = continued(commits, page.value.commits);
			({ cursor } = page.value);
		} while (cursor !== null && commits.length < count);
		return { kind: 'ok', value: { commits, cursor } };
	}

	async #readPage(
		repository: string,
		{ all, revisions }: ScmGraphQuery,
		{ cursor, limit }: { readonly cursor: string | null; readonly limit: number },
		signal: AbortSignal,
	): Promise<FileResult<Pick<LoadedGraph, 'commits' | 'cursor'>>> {
		if (!all && revisions.length === 0) return { kind: 'ok', value: { commits: [], cursor: null } };
		return this.#options.sourceControl.session.git.log(
			{
				...(all ? { all } : { revisions }),
				cursor: cursor ?? undefined,
				limit,
				repository,
			},
			signal,
		);
	}

	/** The best common ancestor of the current branch and its remote one; null without either. */
	async #readMergeBase(
		repository: string,
		{ current, remote }: ScmGraphHead,
		signal: AbortSignal,
	): Promise<string | null> {
		const first = current?.commit ?? null;
		const second = remote?.commit ?? null;
		if (first === null || second === null) return null;
		const { git } = this.#options.sourceControl.session;
		const result = await git.mergeBase({ first, repository, second }, signal);
		return result.kind === 'ok' ? result.value : null;
	}

	/** The references the repository's graph starts from, and what its log walks for them. */
	#resolveFilter(
		repository: string,
		{ head, refs }: ReadReferences,
	): { readonly filter: readonly ScmGraphReference[]; readonly query: ScmGraphQuery } {
		const kept = this.#keptFilter(repository);
		const every = refs.map(scmGraphReference);
		if (kept === 'all') return { filter: every, query: { all: true, revisions: [] } };
		const ids = new Set(kept);
		const chosen = every.filter(({ id }) => ids.has(id));
		// References that are gone leave the filter, and without any VS Code returns to Auto.
		if (kept !== undefined) {
			this.#keepFilter(repository, chosen.length === 0 ? 'auto' : chosen.map(({ id }) => id));
		}
		const filter = chosen.length === 0 ? automaticFilter(head) : chosen;
		const revisions = [...new Set(filter.flatMap(({ commit }) => commit ?? []))];
		return revisions.length > MAXIMUM_REVISIONS
			? { filter, query: { all: true, revisions: [] } }
			: { filter, query: { all: false, revisions } };
	}

	#keptFilter(repository: string): ScmGraphFilter | undefined {
		return this.#view.filters.find((each) => each.repository === repository)?.references;
	}

	#keepFilter(repository: string, filter: ScmGraphFilter | 'auto'): void {
		const others = this.#view.filters.filter((each) => each.repository !== repository);
		const filters = filter === 'auto' ? others : [{ references: filter, repository }, ...others];
		this.#keep({ ...this.#view, filters });
	}

	#keep(view: ScmGraphViewState): void {
		this.#view = view;
		const { sourceControl, storage } = this.#options;
		writeSourceControlGraphState(storage, sourceControl.session.workspaceId, view);
	}

	/** Shows a history as far as it was loaded, whose unchanged rows the list leaves alone. */
	#setLoaded(graph: RepositoryGraph, loaded: LoadedGraph): void {
		graph.loaded = loaded;
		const entries = scmGraphEntries(loaded);
		const listed = new Set(entries.map(changesId));
		for (const id of graph.changes.keys()) if (!listed.has(id)) graph.changes.delete(id);
		const rows: ScmGraphItem[] = entries.map((entry) => ({ entry, kind: 'entry' }));
		if (loaded.cursor !== null) {
			const lanes = entries.at(-1)?.row.output ?? [];
			rows.push({ kind: 'more', lanes, repository: loaded.repository });
		}
		const kept = keepSameScmGraphRows(graph.rows, rows);
		if (kept === graph.rows) return;
		graph.rows = kept;
		void graph.tree.refresh(null);
	}

	#changesOf(
		graph: RepositoryGraph,
		entry: ScmGraphEntry,
		signal: AbortSignal,
	): readonly GitCommitChange[] | Promise<readonly GitCommitChange[]> {
		return graph.changes.get(changesId(entry)) ?? this.#readChanges(graph, entry, signal);
	}

	async #readChanges(
		graph: RepositoryGraph,
		entry: ScmGraphEntry,
		signal: AbortSignal,
	): Promise<readonly GitCommitChange[]> {
		const { comparison, repository } = entry;
		const { git } = this.#options.sourceControl.session;
		const result = await readGitChanges(git, { ...comparison, repository }, signal);
		if (result.kind === 'ok') {
			graph.changes.set(changesId(entry), result.value);
			return result.value;
		}
		if (!signal.aborted && result.error.code !== 'cancelled') this.#onFailed?.(result.error);
		// The row collapses, and asks again when it next expands.
		throw new DOMException('The changes could not be read', 'AbortError');
	}

	#reveal(commit: string): boolean {
		const { rows, tree } = this.#graph;
		const row = rows.find((item) => item.kind === 'entry' && item.entry.row.id === commit);
		if (row?.kind !== 'entry') return false;
		const key = scmGraphEntryKey(row.entry);
		tree.reveal(key, { relativeTop: REVEALED_AT });
		tree.setSelection([key]);
		tree.setFocus(key);
		return true;
	}

	#publish(change: Partial<ScmGraphState>): void {
		if (this.#disposed) return;
		this.#graph.state = { ...this.#graph.state, ...change };
		this.#tell();
	}

	#tell(): void {
		for (const listener of this.#listeners) listener();
	}
}
