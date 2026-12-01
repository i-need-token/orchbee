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
import { layScmGraph, type ScmGraphColor, type ScmGraphRow } from './scm-graph-lanes';
import {
	scmGraphDecorations,
	scmGraphHead,
	scmGraphReference,
	type ScmGraphDecoration,
	type ScmGraphHead,
	type ScmGraphReference,
} from './scm-graph-references';
import {
	SCM_GRAPH_INPUT,
	scmGraphEntryKey,
	scmGraphSource,
	type ScmGraphEntry,
	type ScmGraphItem,
} from './scm-graph-tree';

/** VS Code's `scm.graph.pageSize`. */
const PAGE_SIZE = 50;
/** How many revisions one log walks from at most. */
const MAXIMUM_REVISIONS = 256;
/** Where VS Code reveals the commit `HEAD` is on: in the middle. */
const REVEALED_AT = 0.5;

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
	/** The repository shown; null while there is none. */
	readonly repository: string | null;
}

interface ScmGraphModelOptions {
	/** The repository last used, which the Graph shows first. */
	readonly active: string | null;
	/** Hears a read of the history that failed. */
	readonly onFailed: (error: FileError) => void;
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
	readonly mergeBase: string | null;
	readonly query: ScmGraphQuery;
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

/** The entries of the history loaded, in the order and lanes VS Code's graph gives them. */
function entriesOf({
	commits,
	filter,
	head: { base, current, remote },
	mergeBase,
	repository,
}: LoadedGraph): readonly ScmGraphEntry[] {
	const colors = new Map<string, ScmGraphColor | null>();
	if (current !== null) {
		colors.set(current.id, 'current');
		if (remote !== null) colors.set(remote.id, 'remote');
		if (base !== null) colors.set(base.id, 'base');
	}
	for (const { id } of filter) if (!colors.has(id)) colors.set(id, null);
	const tip = (
		reference: ScmGraphReference | null,
	): { readonly commit: string; readonly id: string } | null => {
		if (reference === null || reference.commit === null) return null;
		return { commit: reference.commit, id: reference.id };
	};
	const shown = (reference: ScmGraphReference | null): boolean =>
		reference !== null && filter.some(({ id }) => id === reference.id);
	const rows = layScmGraph<ScmGraphDecoration>({
		base,
		colors,
		commits: commits.map(({ commit, parents, refs }) => ({
			id: commit,
			parents,
			references: scmGraphDecorations(commit, refs),
		})),
		current: tip(current),
		incoming: shown(remote),
		mergeBase,
		outgoing: shown(current),
		remote: tip(remote),
	});
	const commitsById = new Map(commits.map((commit) => [commit.commit, commit]));
	return rows.flatMap((row) =>
		entryOf(row, commitsById, { current, mergeBase, remote, repository }),
	);
}

function entryOf(
	row: ScmGraphRow<ScmGraphDecoration>,
	commits: ReadonlyMap<string, GitLogCommit>,
	{
		current,
		mergeBase,
		remote,
		repository,
	}: Pick<ScmGraphHead, 'current' | 'remote'> & Pick<LoadedGraph, 'mergeBase' | 'repository'>,
): readonly ScmGraphEntry[] {
	if (row.kind === 'commit' || row.kind === 'head') {
		const commit = commits.get(row.id);
		if (commit === undefined) return [];
		const comparison = { from: commit.parents[0] ?? null, to: commit.commit };
		return [{ commit, comparison, names: null, repository, row }];
	}
	const [from, to] = row.kind === 'incoming' ? [current, remote] : [remote, current];
	if (from === null || to === null || to.commit === null) return [];
	return [
		{
			commit: null,
			comparison: { from: mergeBase, to: to.commit },
			names: { from: from.name, to: to.name },
			repository,
			row,
		},
	];
}

/**
 * The Graph of one Workspace's Source Control while its section shows: the repository it shows, the
 * references it starts from, and the history loaded so far with the files each commit changed. It
 * loads the history again from its start when the references moved, and scrolls to the top, as VS
 * Code's graph does.
 */
export class ScmGraphModel {
	readonly tree: VirtualTreeModel<string, ScmGraphItem>;
	readonly #changes = new Map<string, readonly GitCommitChange[]>();
	readonly #listeners = new Set<() => void>();
	readonly #operations: ScmRemoteOperations;
	readonly #options: ScmGraphModelOptions;
	/** The repository last used, which the Graph shows unless the person chose another. */
	#active: string | null;
	/** Whether a background fetch of the repository shown ended since the references were read. */
	#background = false;
	/** A look at the references runs, or should run again once it ends. */
	#checking: 'again' | 'idle' | 'running' = 'idle';
	/** The repository the person chose; null for the one last used. */
	#chosen: string | null = null;
	readonly #disposing = new AbortController();
	/** The status at which the history could not be read, which a newer one tries again. */
	#failed: GitRepositorySummary | null = null;
	#loaded: LoadedGraph | null = null;
	/** Stops the read of the history that runs; null while none does. */
	#read: AbortController | null = null;
	/** Settles once the read that runs does. */
	#reads: Promise<void> = Promise.resolve();
	#references: ReadReferences | null = null;
	#rows: readonly ScmGraphItem[] = NO_ROWS;
	/** The status of the repository shown that its references were last read at. */
	#seen: GitRepositorySummary | null = null;
	#state: ScmGraphState;
	readonly #unsubscribe: () => void;
	#view: ScmGraphViewState;

	constructor(options: ScmGraphModelOptions) {
		const { sourceControl, storage } = options;
		this.#active = options.active;
		this.#options = options;
		this.#view = readSourceControlGraphState(storage, sourceControl.session.workspaceId);
		this.#state = {
			busy: false,
			currentShown: false,
			empty: false,
			filter: null,
			gitHub: null,
			head: NO_HEAD,
			loadingMore: false,
			mode: this.#view.mode,
			outdated: false,
			repository: null,
		};
		this.tree = new VirtualTreeModel({
			expandedByDefault: ({ kind }) => kind === 'folder',
			input: SCM_GRAPH_INPUT,
			source: scmGraphSource({
				changes: (entry, signal) => this.#changesOf(entry, signal),
				options: () => ({
					compareNames: sourceControl.compareNames,
					mode: this.#state.mode,
					separator: sourceControl.state.rules?.separator ?? '/',
				}),
				rows: () => this.#rows,
			}),
		});
		this.#operations = scmRemoteOperationsOf(sourceControl.session.git);
		const unsubscribe = [
			sourceControl.subscribe(() => this.#follow()),
			// What a background fetch moved is looked for as it ends, before anything else moves more.
			this.#operations.subscribe(({ background, repository }) => {
				if (!background || repository !== this.#state.repository) return;
				this.#background = true;
				void this.#check();
			}),
		];
		this.#unsubscribe = () => {
			for (const each of unsubscribe) each();
		};
		this.#follow();
	}

	get state(): ScmGraphState {
		return this.#state;
	}

	/** The repository the person chose; null while the Graph follows the one last used. */
	get chosen(): string | null {
		return this.#chosen;
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** The commit or node known by the key; null once it left the graph. */
	entry(key: string): ScmGraphEntry | null {
		for (const item of this.#rows) {
			if (item.kind === 'entry' && scmGraphEntryKey(item.entry) === key) return item.entry;
		}
		return null;
	}

	/** The repository last used, as VS Code's active repository. */
	setActive(repository: string | null): void {
		this.#active = repository;
		this.#follow();
	}

	/** Shows a repository; null for the one last used. */
	choose(repository: string | null): void {
		this.#chosen = repository;
		this.#follow();
	}

	/** Shows other references of the repository shown, which the Workspace remembers. */
	setFilter(filter: ScmGraphFilter | 'auto'): void {
		const { repository } = this.#state;
		if (repository === null) return;
		this.#keepFilter(repository, filter);
		void this.#load();
	}

	/** View as List or View as Tree, which the Workspace remembers. */
	setMode(mode: ScmViewMode): void {
		if (this.#state.mode === mode) return;
		this.#keep({ ...this.#view, mode });
		this.#publish({ mode });
		void this.tree.refresh(null, { recursive: true });
	}

	/** Loads the history again from its start, as far as one page. */
	refresh(): Promise<void> {
		this.#references = null;
		return this.#load();
	}

	/** Loads the next commits. */
	async loadMore(): Promise<void> {
		if (this.#read === null) await this.#loadPages(() => true);
	}

	/** Shows the commit `HEAD` is on, loading the history as far as it. */
	async revealCurrent(): Promise<void> {
		await this.#reads;
		const { current } = this.#state.head;
		const commit = current?.commit ?? null;
		if (commit === null || !this.#state.currentShown) return;
		if (this.#reveal(commit)) return;
		await this.#loadPages((commits) => commits.some((each) => each.commit === commit));
		this.#reveal(commit);
	}

	dispose(): void {
		if (this.#disposing.signal.aborted) return;
		this.#disposing.abort();
		this.#read?.abort();
		this.#unsubscribe();
		this.#listeners.clear();
		this.tree.dispose();
	}

	/** Follows Source Control: the repository shown, and its status, which its references move with. */
	#follow(): void {
		if (this.#disposing.signal.aborted) return;
		const summaries = this.#options.sourceControl.state.repositories.map(({ summary }) => summary);
		const find = (repository: string | null): GitRepositorySummary | null =>
			summaries.find((summary) => summary.repository === repository) ?? null;
		if (this.#chosen !== null && find(this.#chosen) === null) {
			this.#chosen = summaries[0]?.repository ?? null;
		}
		const shown = find(this.#chosen) ?? find(this.#active) ?? summaries[0] ?? null;
		const repository = shown?.repository ?? null;
		if (repository !== this.#state.repository) this.#show(repository);
		// A repository's references are read once its status was.
		if (shown === null || !shown.warm) return;
		if (this.#seen === null) {
			void this.#load();
		} else if (this.#failed !== null) {
			if (this.#failed !== shown) void this.#load({ quiet: true });
		} else if (!sameStatus(this.#seen, shown)) {
			void this.#check();
		}
	}

	/** Empties the Graph for another repository. */
	#show(repository: string | null): void {
		this.#read?.abort();
		this.#read = null;
		this.#changes.clear();
		this.#failed = null;
		this.#loaded = null;
		this.#references = null;
		this.#seen = null;
		this.#setRows(NO_ROWS);
		this.#publish({
			busy: false,
			currentShown: false,
			empty: false,
			filter: null,
			gitHub: null,
			head: NO_HEAD,
			loadingMore: false,
			outdated: false,
			repository,
		});
	}

	/** Reads the references again and loads the history anew when they moved. */
	async #check(): Promise<void> {
		if (this.#checking !== 'idle') {
			this.#checking = 'again';
			return;
		}
		try {
			do {
				this.#checking = 'running';
				const before = this.#references;
				const { repository } = this.#state;
				// A load that runs reads the references itself and looks again at its end.
				if (before === null || repository === null) return;
				const silent = this.#background || this.#operations.isFetching(repository);
				this.#background = false;
				const result = await this.#readReferences(this.#disposing.signal);
				if (this.#disposing.signal.aborted || this.#references !== before) return;
				if (result.kind === 'error') return;
				const after = result.value;
				const { head, remotes } = after;
				const gitHub = scmGitHubRepositoryUrl(remotes);
				this.#references = after;
				if (before.head.current?.id !== head.current?.id) {
					void this.#load({ quiet: true });
				} else if (referencesMoved(before, after)) {
					// VS Code parity: what a background fetch moved leaves a scrolled Graph as it is.
					if (silent && this.tree.scrollTop > 0) this.#publish({ gitHub, head, outdated: true });
					else void this.#load({ quiet: true });
				} else if (
					gitHub !== this.#state.gitHub ||
					!sameReference(before.head.remote, head.remote) ||
					!sameReference(before.head.base, head.base)
				) {
					this.#publish({ gitHub, head });
				}
			} while (this.#isChecking('again'));
		} finally {
			this.#checking = 'idle';
		}
	}

	#isChecking(value: 'again' | 'running'): boolean {
		return this.#checking === value;
	}

	async #readReferences(signal: AbortSignal): Promise<FileResult<ReadReferences>> {
		const { repository } = this.#state;
		const summary = this.#options.sourceControl.state.repositories.find(
			(each) => each.summary.repository === repository,
		)?.summary;
		if (summary === undefined) return { error: { code: 'not-found' }, kind: 'error' };
		this.#seen = summary;
		const { git } = this.#options.sourceControl.session;
		const result = await readGitRefs(git, { repository: summary.repository }, signal);
		if (result.kind === 'error') return result;
		return {
			kind: 'ok',
			value: { ...result.value, head: scmGraphHead(summary, result.value.refs) },
		};
	}

	/** Loads the first page of the history in place of a load that runs; quietly, without telling. */
	async #load({ quiet = false }: { readonly quiet?: boolean } = {}): Promise<void> {
		const { repository } = this.#state;
		if (repository === null) return;
		await this.#reading({ more: false, quiet }, async (signal) => {
			const references = await this.#currentReferences(signal);
			if (signal.aborted) return null;
			if (references.kind === 'error') return references.error;
			const { head, remotes } = references.value;
			const { filter, query } = this.#resolveFilter(repository, references.value);
			const [page, mergeBase] = await Promise.all([
				this.#readPage(repository, query, null, signal),
				this.#readMergeBase(repository, head, signal),
			]);
			if (signal.aborted) return null;
			if (page.kind === 'error') return page.error;
			this.#setLoaded({
				...page.value,
				filter,
				head,
				mergeBase,
				query,
				repository,
			});
			const { current } = head;
			const kept = this.#keptFilter(repository);
			const chosen = kept !== undefined && kept !== 'all';
			this.#publish({
				currentShown: current !== null && (!chosen || filter.some(({ id }) => id === current.id)),
				empty: page.value.commits.length === 0,
				filter: chosen ? filter : (kept ?? 'auto'),
				gitHub: scmGitHubRepositoryUrl(remotes),
				head,
				outdated: false,
			});
			this.tree.setScrollTop(0);
			return null;
		});
	}

	/** Loads pages after the history loaded, until what was loaded satisfies the check or it ends. */
	async #loadPages(enough: (loaded: readonly GitLogCommit[]) => boolean): Promise<void> {
		await this.#reading({ more: true, quiet: false }, async (signal) => {
			for (;;) {
				const loaded = this.#loaded;
				if (loaded === null || loaded.cursor === null) return null;
				const page = await this.#readPage(loaded.repository, loaded.query, loaded.cursor, signal);
				if (signal.aborted) return null;
				if (page.kind === 'error') return page.error;
				// History that moved between two pages may repeat commits.
				const known = new Set(loaded.commits.map(({ commit }) => commit));
				const commits = page.value.commits.filter(({ commit }) => !known.has(commit));
				this.#setLoaded({
					...loaded,
					commits: [...loaded.commits, ...commits],
					cursor: page.value.cursor,
				});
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
		this.#read?.abort();
		this.#read = running;
		this.#failed = null;
		this.#publish({ busy: true, loadingMore: more });
		const error = await read(running.signal);
		if (this.#read !== running) return;
		this.#read = null;
		if (error !== null && error.code !== 'cancelled') {
			if (!more) {
				this.#failed = this.#seen;
				this.#references = null;
			}
			if (!quiet) this.#options.onFailed(error);
		}
		this.#publish({ busy: false, loadingMore: false });
		this.#follow();
	}

	async #currentReferences(signal: AbortSignal): Promise<FileResult<ReadReferences>> {
		if (this.#references !== null) return { kind: 'ok', value: this.#references };
		const result = await this.#readReferences(signal);
		if (result.kind === 'ok' && !signal.aborted) this.#references = result.value;
		return result;
	}

	async #readPage(
		repository: string,
		{ all, revisions }: ScmGraphQuery,
		cursor: string | null,
		signal: AbortSignal,
	): Promise<FileResult<Pick<LoadedGraph, 'commits' | 'cursor'>>> {
		if (!all && revisions.length === 0) return { kind: 'ok', value: { commits: [], cursor: null } };
		return this.#options.sourceControl.session.git.log(
			{
				...(all ? { all } : { revisions }),
				cursor: cursor ?? undefined,
				limit: PAGE_SIZE,
				repository,
				statistics: true,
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

	#setLoaded(loaded: LoadedGraph): void {
		this.#loaded = loaded;
		const entries = entriesOf(loaded);
		const rows: ScmGraphItem[] = entries.map((entry) => ({ entry, kind: 'entry' }));
		if (loaded.cursor !== null) {
			const lanes = entries.at(-1)?.row.output ?? [];
			rows.push({ kind: 'more', lanes, repository: loaded.repository });
		}
		this.#setRows(rows);
	}

	#setRows(rows: readonly ScmGraphItem[]): void {
		this.#rows = rows;
		void this.tree.refresh(null, { recursive: true });
	}

	#changesOf(
		entry: ScmGraphEntry,
		signal: AbortSignal,
	): readonly GitCommitChange[] | Promise<readonly GitCommitChange[]> {
		const { comparison, repository } = entry;
		const id = `${comparison.from ?? ''}\0${comparison.to}`;
		return this.#changes.get(id) ?? this.#readChanges(id, { ...comparison, repository }, signal);
	}

	async #readChanges(
		id: string,
		range: Parameters<typeof readGitChanges>[1],
		signal: AbortSignal,
	): Promise<readonly GitCommitChange[]> {
		const result = await readGitChanges(this.#options.sourceControl.session.git, range, signal);
		if (result.kind === 'ok') {
			this.#changes.set(id, result.value);
			return result.value;
		}
		if (!signal.aborted && result.error.code !== 'cancelled') this.#options.onFailed(result.error);
		// The row collapses, and asks again when it next expands.
		throw new DOMException('The changes could not be read', 'AbortError');
	}

	#reveal(commit: string): boolean {
		const row = this.#rows.find((item) => item.kind === 'entry' && item.entry.row.id === commit);
		if (row?.kind !== 'entry') return false;
		const key = scmGraphEntryKey(row.entry);
		this.tree.reveal(key, { relativeTop: REVEALED_AT });
		this.tree.setSelection([key]);
		this.tree.setFocus(key);
		return true;
	}

	#publish(change: Partial<ScmGraphState>): void {
		if (this.#disposing.signal.aborted) return;
		this.#state = { ...this.#state, ...change };
		for (const listener of this.#listeners) listener();
	}
}
