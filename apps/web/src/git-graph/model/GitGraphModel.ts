import {
	readFileSnapshot,
	type FileError,
	type FilePathRules,
	type FileWorkspaceSession,
	type GitGraph,
	type GitPort,
	type GitRepositorySummary,
	type GitWorktree,
} from '../../file-session';
import type { ScmPlacedRepository } from '../../source-control';
import { NO_ROW } from '../graph/graph-rows';
import type { GraphAwayMachine } from '../types/git-graph-host';
import { CommitSummaries } from './CommitSummaries';
import { findHere, foundAlone, foundRows } from './found-rows';
import type { GraphColumns } from './graph-columns';
import { isGraphQueryEmpty, parseGraphQuery } from './graph-find';
import { rowKeyAt, rowOfKey, stashKey, UNCOMMITTED_KEY } from './graph-row-keys';
import { choose, NO_SELECTION, type GraphChoice, type GraphSelection } from './graph-selection';
import { DEFAULT_GRAPH_VIEW_OPTIONS, type GraphViewOptions } from './graph-view-options';
import { GraphBranchList } from './GraphBranchList';
import { GraphChangeReads } from './GraphChangeReads';
import { GraphDetailsView } from './GraphDetailsView';
import { GraphFinder, type GraphFound } from './GraphFinder';
import type { GraphPanes } from './graph-panes';
import type { GraphComparison } from './graphSubject';
import { KeptValues } from './KeptValues';
import {
	readHistory,
	remoteFolder,
	showHistory,
	type ReadHistory,
	type ShownHistory,
} from './shown-history';

/**
 * How many of the latest commits are read before the others, which shows a large repository at once;
 * how many are read after them, and how many at most once older ones are asked for.
 */
const FIRST_COMMITS = 2000;
const USUAL_COMMITS = 200_000;
const MOST_COMMITS = 1_000_000;
/** How many lines run side by side until the view says how wide it is. */
const DEFAULT_LANES = 8;
/** How long a session may take to tell of the repository before the graph says that Git does not answer. */
const SILENT_MS = 8000;
/** How many commits, comparisons and such have their details show again as they were left. */
const KEPT_VIEWS = 48;
/** About what a commit's place in the graph takes in memory: its name, its parents and its lines. */
const COMMIT_BYTES = 200;

/** What a search of the graph found, as far as it got. */
export interface GraphFindState extends Pick<GraphFound, 'busy' | 'error' | 'more'> {
	/** Whether what is typed asks for anything yet; a filter without its value does not. */
	readonly asks: boolean;
	/** The row of the match shown now, among `rows`; -1 for none. */
	readonly at: number;
	/** How many matches the graph leaves out as it is shown now. */
	readonly hidden: number;
	/** Whether the graph shows the matches alone. */
	readonly only: boolean;
	/** The matches among what shows, by row, from the top. */
	readonly rows: readonly number[];
	readonly typed: string;
}

/** A tag whose details were asked for by name: another one each time, also for the same tag. */
export interface GraphAskedTag {
	/** The tag's full name. */
	readonly name: string;
}

export interface GitGraphState {
	/** The machine that has the repository, while it is not connected; null while it is. */
	readonly away: GraphAwayMachine | null;
	/** The columns beside the message that a person left on. */
	readonly columns: GraphColumns;
	/** Which of them the list has room for; null while no list is drawn to say. */
	readonly columnsShown: GraphColumns | null;
	/** The versions compared on purpose, until something else is chosen; null for none. */
	readonly compared: GraphComparison | null;
	/** Why the history could not be read last; null while it could. */
	readonly error: FileError | null;
	readonly find: GraphFindState | null;
	/** What shows; null until it was read once. */
	readonly history: ShownHistory | null;
	/** Whether a session shows the repository now; without one Git can do nothing there. */
	readonly live: boolean;
	readonly options: GraphViewOptions;
	readonly panes: GraphPanes;
	/** Whether the history is being read. */
	readonly reading: boolean;
	/**
	 * The repositories that the session which showed this one last showed with it, this one among
	 * them, by what places each among the others; empty until one told.
	 */
	readonly repositories: readonly ScmPlacedRepository[];
	/** The folder that session's files start at; null until it said so, and where it has none. */
	readonly root: string | null;
	/** How the repository's machine spells paths; null until it said so. */
	readonly rules: FilePathRules | null;
	readonly selection: GraphSelection;
	/** What the repository's status says; null before it was read. */
	readonly summary: GitRepositorySummary | null;
	/** The tag whose details were asked for, until something else is chosen; null for none. */
	readonly tag: GraphAskedTag | null;
	/** The commits that show all their labels because someone asked, though they take many lines. */
	readonly wholeLabels: ReadonlySet<string>;
	/** The repository's other working trees, as they were read last. */
	readonly worktrees: readonly GitWorktree[];
}

/** The row at the top of the list, and how many pixels of it are scrolled past. */
export interface GraphScroll {
	/** Null for the top of the list, which stays the top as commits arrive. */
	readonly key: string | null;
	readonly past: number;
}

interface GitGraphModelOptions {
	readonly columns: GraphColumns;
	readonly onColumns: (change: Partial<GraphColumns>) => void;
	readonly onOptions: (options: GraphViewOptions) => void;
	readonly onPanes: (change: Partial<GraphPanes>) => void;
	readonly options: GraphViewOptions;
	readonly panes: GraphPanes;
	readonly repository: string;
}

/** What a field that asks for nothing yet has found. */
const NOTHING_FOUND: Omit<GraphFindState, 'typed'> = {
	asks: false,
	at: -1,
	busy: false,
	error: null,
	hidden: 0,
	more: false,
	only: false,
	rows: [],
};

/** A place in the history that was asked for before it was read. */
interface PendingPlace {
	/** Goes there; false while it was not read. */
	readonly go: () => boolean;
	/** Whether it may be further back than the usual part of the history. */
	readonly old: boolean;
}

/** A session that shows the repository, and the views that follow the repository through it. */
interface FollowedSession {
	readonly session: FileWorkspaceSession;
	readonly stopping: AbortController;
	views: number;
}

/** Whether a read failed only because its session went, after which another one is looked for. */
function isSessionGone({ code }: FileError): boolean {
	return code === 'cancelled' || code === 'terminal-closed';
}

/** Whether two statuses tell of the same history, as far as a status can. */
function isSameHistory(one: GitRepositorySummary, other: GitRepositorySummary): boolean {
	return (
		one.revision === other.revision &&
		one.head.branch === other.head.branch &&
		one.head.commit === other.head.commit &&
		(one.busy === null) === (other.busy === null)
	);
}

function hasChanges({ counts }: GitRepositorySummary): boolean {
	return counts.index + counts.merge + counts.untracked + counts.workingTree > 0;
}

/**
 * One repository's graph for as long as its tab is open: the history as it was read last, the part
 * that shows, the rows chosen and the search. While a view follows it through a session, it reads
 * again whenever the repository's status says that something moved, and keeps what is chosen by what
 * it is, not by where it was. Between sessions everything stays as it was.
 */
export class GitGraphModel {
	readonly #listeners = new Set<() => void>();
	readonly #onColumns: (change: Partial<GraphColumns>) => void;
	readonly #onOptions: (options: GraphViewOptions) => void;
	readonly #onPanes: (change: Partial<GraphPanes>) => void;
	/** The list of branches beside the graph, which keeps its place while the view is away. */
	readonly branches = new GraphBranchList();
	/** What the details show of the commits chosen. */
	readonly changes: GraphChangeReads;
	/** Where the list was scrolled to, for the view to go on from; null before it was. */
	public scrolled: GraphScroll | null = null;
	readonly repository: string;
	readonly summaries: CommitSummaries;
	/** The merges, by name, that do the other thing than the options say. */
	#foldingExcept: ReadonlySet<string> = new Set();
	readonly #finder: GraphFinder;
	/** Null while no view follows the repository, or none of the sessions shows it. */
	#followed: FollowedSession | null = null;
	#lanes = DEFAULT_LANES;
	#limit = FIRST_COMMITS;
	/** Whether something moved while the history was being read. */
	#outdated = false;
	#outdatedWorktrees = false;
	/** Where to go once the history that has it was read, unless something else is chosen first. */
	#pending: PendingPlace | null = null;
	/** The history as Git listed it, and how many commits were asked for, for the next read to go on. */
	#listed: { readonly graph: GitGraph; readonly limit: number } | null = null;
	#read: ReadHistory | null = null;
	#reading: AbortController | null = null;
	#readingWorktrees: AbortController | null = null;
	/** The key of the row to bring into sight. */
	#reveal: string | null = null;
	/** Null until the first one was followed. */
	#session: FileWorkspaceSession | null = null;
	/** Runs while a session has yet to tell of the repository. */
	#silence: ReturnType<typeof setTimeout> | undefined;
	#state: GitGraphState;
	/** Whether the first match is still to be shown. */
	#toFirstFound = false;
	/** How the details of what was chosen last were left, by its name. */
	readonly #views = new KeptValues<GraphDetailsView>({ most: KEPT_VIEWS });

	public constructor({
		columns,
		onColumns,
		onOptions,
		onPanes,
		options,
		panes,
		repository,
	}: GitGraphModelOptions) {
		this.#onColumns = onColumns;
		this.#onOptions = onOptions;
		this.#onPanes = onPanes;
		this.repository = repository;
		this.changes = new GraphChangeReads(repository);
		this.#finder = new GraphFinder({
			here: (query) => findHere(this.#read, query),
			onFound: () => this.#showFound(),
			repository,
		});
		this.#state = {
			away: null,
			columns,
			columnsShown: null,
			compared: null,
			error: null,
			find: null,
			history: null,
			live: false,
			options,
			panes,
			reading: false,
			repositories: [],
			root: null,
			rules: null,
			selection: NO_SELECTION,
			summary: null,
			tag: null,
			wholeLabels: new Set(),
			worktrees: [],
		};
		this.summaries = new CommitSummaries(null, ({ error }) => this.#fail(error));
	}

	/** The session that showed the repository last, through which it is changed; one did by then. */
	public get session(): FileWorkspaceSession {
		if (this.#session === null) throw new Error('No session has shown the repository yet.');
		return this.#session;
	}

	/** About how many bytes what was read takes. */
	public get weight(): number {
		const commits = this.#listed?.graph.commits.count ?? 0;
		return commits * COMMIT_BYTES + this.summaries.weight + this.changes.weight;
	}

	public readonly state = (): GitGraphState => this.#state;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	/** The key of a row to bring into sight, told once; the view asks each time it drew what shows. */
	public takeReveal(): string | null {
		const reveal = this.#reveal;
		this.#reveal = null;
		return reveal;
	}

	/** How the details of something were left, by the name of what they are about. */
	public viewOf(name: string): GraphDetailsView {
		return this.#views.get(name) ?? this.#views.set(name, new GraphDetailsView());
	}

	/** Tells how the machine that has the repository stands while it is not connected. */
	public setAway(away: GraphAwayMachine | null): void {
		if (this.#state.away !== away) this.#change({ away });
	}

	/**
	 * Follows the repository for a view, through a session that shows it, until the returned call. What
	 * was read stays for the next one, which only reads what changed since.
	 */
	public follow(session: FileWorkspaceSession): () => void {
		let followed = this.#followed;
		if (followed?.session !== session) followed = this.#enter(session);
		followed.views += 1;
		return () => {
			followed.views -= 1;
			if (followed.views === 0 && this.#followed === followed) this.#leave();
		};
	}

	public dispose(): void {
		this.#leave();
		this.#finder.dispose();
		this.branches.dispose();
		this.changes.dispose();
		this.summaries.dispose();
		this.#listeners.clear();
	}

	/** Reads the history again; what is there already stays until it differs. */
	public refresh(): void {
		if (this.#followed === null) return;
		if (this.#reading !== null) {
			this.#outdated = true;
			return;
		}
		void this.#readHistory(this.#followed.session.git);
	}

	/** Looks again at what is uncommitted in the repository's other working trees. */
	public refreshWorktrees(): void {
		if (this.#followed === null || !this.#state.live) return;
		if (this.#readingWorktrees !== null) {
			this.#outdatedWorktrees = true;
			return;
		}
		void this.#readWorktrees(this.#followed.session.git);
	}

	/** Whether older commits were left out, and whether they can still be read. */
	public older(): 'left-out' | 'readable' | null {
		const listed = this.#listed;
		if (listed === null || !listed.graph.more || listed.limit === FIRST_COMMITS) return null;
		return listed.limit === USUAL_COMMITS ? 'readable' : 'left-out';
	}

	/** Reads further back than usual. */
	public readOlder(): void {
		this.#limit = MOST_COMMITS;
		this.refresh();
	}

	/** How many lines have room side by side. */
	public setLanes(lanes: number): void {
		if (this.#lanes === lanes) return;
		this.#lanes = lanes;
		if (this.#read !== null) this.#show();
	}

	public setOptions(change: Partial<GraphViewOptions>): void {
		const options = { ...this.#state.options, ...change };
		const ordered = options.order !== this.#state.options.order;
		const listed = this.#listed;
		const folded = options.foldMerges !== this.#state.options.foldMerges;
		if (folded) this.#foldingExcept = new Set();
		this.#onOptions(options);
		this.#change({ options });
		if (ordered && listed !== null) this.#read = readHistory(listed.graph, options.order);
		this.#showAround();
	}

	public setPanes(change: Partial<GraphPanes>): void {
		this.#change({ panes: { ...this.#state.panes, ...change } });
		this.#onPanes(change);
	}

	/** Turns columns beside the message on or off, for this graph and those opened after it. */
	public setColumns(change: Partial<GraphColumns>): void {
		this.#change({ columns: { ...this.#state.columns, ...change } });
		this.#onColumns(change);
	}

	/** Which of the columns left on have room, as the list that is drawn says; null as it goes. */
	public setColumnsShown(shown: GraphColumns | null): void {
		if (this.#state.columnsShown !== shown) this.#change({ columnsShown: shown });
	}

	/** Shows every branch again, however the graph was narrowed down; a search stays as it is. */
	public showEverything(): void {
		const { branchOrder, order } = this.#state.options;
		this.setOptions({ ...DEFAULT_GRAPH_VIEW_OPTIONS, branchOrder, order });
	}

	/** Shows all labels of a commit that has very many, or a few of them again. */
	public toggleLabels(commit: string): void {
		const wholeLabels = new Set(this.#state.wholeLabels);
		if (!wholeLabels.delete(commit)) wholeLabels.add(commit);
		this.#change({ wholeLabels });
	}

	/** Shows or leaves out what one merge brought in. */
	public toggleMerge(commit: string): void {
		const except = new Set(this.#foldingExcept);
		if (!except.delete(commit)) except.add(commit);
		this.#foldingExcept = except;
		this.#show();
	}

	public choose(key: string, choice: GraphChoice = 'only'): void {
		const { history, selection } = this.#state;
		if (history === null) return;
		this.#pending = null;
		this.#toFirstFound = false;
		this.#change({
			compared: null,
			selection: choose(selection, key, choice, (from, to) => {
				const [first, last] = [rowOfKey(history, from), rowOfKey(history, to)].sort(
					(one, other) => one - other,
				);
				if (first === undefined || last === undefined || first === NO_ROW) return [to];
				return Array.from({ length: last - first + 1 }, (_, at) =>
					rowKeyAt(history, first + at),
				).filter((found) => found !== null);
			}),
			tag: null,
		});
	}

	public clearSelection(): void {
		this.#change({ compared: null, selection: NO_SELECTION, tag: null });
	}

	/** Shows what differs between two versions; `to` is null for the files as they are now. */
	public compare(from: string, to: string | null): void {
		this.#change({ compared: { from, to } });
	}

	/**
	 * Chooses a commit and shows it, whatever the graph leaves out now: one the options hide brings
	 * every branch back.
	 */
	public goTo(commit: string): boolean {
		return this.#goToKey(commit, () => this.#read?.index.rowOf(commit) !== NO_ROW);
	}

	/** Goes to a commit from anywhere in the history, reading further back for it if need be. */
	public goToOld(commit: string): void {
		this.#goOnceRead({ go: () => this.goTo(commit), old: true });
	}

	/**
	 * Goes to a branch or tag, reading further back for it if need be. While only some branches show,
	 * one that does not takes their place; one that was left out comes back.
	 */
	public goToReference(name: string): void {
		this.#goOnceRead({ go: () => this.#showReference(name), old: true });
	}

	/**
	 * Goes to a tag's commit, where the details then show what the tag says and who made it, also
	 * where that repeats the commit or the commit has many tags.
	 */
	public showTag(name: string): void {
		this.#goOnceRead({
			go: () => {
				if (!this.#showReference(name)) return false;
				this.#change({ tag: { name } });
				return true;
			},
			old: true,
		});
	}

	#showReference(name: string): boolean {
		const reference = this.#read?.references.byName.get(name);
		const { history, options } = this.#state;
		if (reference === undefined || history === null) return false;
		const { commit, kind, remote } = reference;
		if (this.#read?.index.rowOf(commit) === NO_ROW) return false;
		if (!this.#isShown(commit)) this.showOnlyFound(false);
		if (!this.#isShown(commit)) {
			if (options.scope.kind === 'all') {
				const folder = remoteFolder(remote ?? '');
				this.setOptions({
					hidden: options.hidden.filter((each) => each !== name && each !== folder),
					remotes: options.remotes || kind === 'remote-branch',
					tags: options.tags || kind === 'tag',
				});
			} else {
				this.setOptions({ scope: { kind: 'refs', refs: [name] } });
			}
		}
		return this.goTo(commit);
	}

	public goToStash(commit: string): boolean {
		return this.#goToKey(
			stashKey(commit),
			() => this.#read?.graph.stashes.some((stash) => stash.commit === commit) === true,
		);
	}

	public goToUncommitted(): boolean {
		return this.#goToKey(UNCOMMITTED_KEY, () => false);
	}

	/** Chooses a row that shows and brings it into sight. */
	public goToRow(key: string): void {
		this.choose(key);
		this.#revealRow(key);
	}

	/** Chooses a commit once the history has it, as one a command makes. */
	public goToOnceRead(commit: string): void {
		this.#goOnceRead({ go: () => this.goTo(commit), old: false });
	}

	/** Searches the whole history, also where it is not shown; an empty text ends the search. */
	public find(typed: string): void {
		const narrowed = this.#alone() !== null;
		const query = parseGraphQuery(typed);
		const asks = !isGraphQueryEmpty(query);
		const before = this.#state.find ?? { ...NOTHING_FOUND, typed };
		this.#finder.ask(asks ? query : null);
		this.#toFirstFound = asks;
		if (!asks) {
			this.#change({
				find: typed === '' ? null : { ...NOTHING_FOUND, only: before.only, typed },
			});
			if (narrowed) this.#showAround();
			return;
		}
		this.#change({ find: { ...before, asks, busy: true, error: null, more: false, typed } });
	}

	/** Searches the history and shows what is found alone, as a file's own history. */
	public findOnly(typed: string): void {
		this.find(typed);
		this.showOnlyFound(true);
	}

	/** Leaves what the search did not find out of the graph, or brings it back around the row chosen. */
	public showOnlyFound(only: boolean): void {
		const { find } = this.#state;
		if (find === null || find.only === only) return;
		this.#change({ find: { ...find, only } });
		if (only) this.#toFirstFound = true;
		// While nothing was found yet, what shows stays until something is.
		if (!only || this.#alone() !== null) this.#showAround();
	}

	/** Searches once more for what is typed, as after a search that failed. */
	public findAgain(): void {
		const { find } = this.#state;
		if (find !== null) this.find(find.typed);
	}

	/** Goes to the next match, or the one before, around the ends; a search that failed begins again. */
	public step(direction: -1 | 1): void {
		const { find, history } = this.#state;
		if (find === null || history === null) return;
		const { length } = find.rows;
		if (length === 0) {
			if (find.error !== null) this.findAgain();
			return;
		}
		const at =
			find.at === -1 && direction === -1 ? length - 1 : (find.at + direction + length) % length;
		this.#goToMatch(at);
	}

	#enter(session: FileWorkspaceSession): FollowedSession {
		this.#leave();
		const { repository } = this;
		const stopping = new AbortController();
		const followed: FollowedSession = { session, stopping, views: 0 };
		this.#session = session;
		this.#followed = followed;
		this.#awaitStatus();
		const stopHearing = session.git.subscribe((event) => {
			if (event.kind === 'gap') {
				// The process that knew the repository may be gone, and the next one has yet to find it.
				this.#rest();
				this.#awaitStatus();
				return;
			}
			const summary = event.summary.repositories.find((each) => each.repository === repository);
			if (summary === undefined) return;
			this.#takeRepositories(event.summary.repositories);
			if (this.#state.live) this.#hear(summary);
			else this.#begin(followed, summary);
		});
		stopping.signal.addEventListener('abort', stopHearing);
		return followed;
	}

	#leave(): void {
		if (this.#followed === null) return;
		this.#followed.stopping.abort();
		this.#followed = null;
		this.#rest();
	}

	/** Reads through a session, now that its first status says that Git knows the repository there. */
	#begin({ session, stopping }: FollowedSession, summary: GitRepositorySummary): void {
		const { repository } = this;
		const { git } = session;
		clearTimeout(this.#silence);
		this.#takeSummary(summary);
		this.#change({ live: true });
		this.changes.serve(git);
		this.summaries.serve((commits, signal) => git.commits({ commits, repository }, signal));
		this.#finder.serve(git);
		this.refresh();
		if (this.#read !== null) this.refreshWorktrees();
		// Each session has its own folder to start at; the machine spells paths one way.
		void readFileSnapshot(session, stopping.signal).then((snapshot) => {
			if (snapshot === null) return;
			const root = snapshot.root.state === 'none' ? null : snapshot.root.path;
			const { root: before, rules } = this.#state;
			if (rules === null || before !== root) this.#change({ root, rules: rules ?? snapshot.rules });
		});
	}

	/** Reads nothing until a session tells of the repository again; what was read stays. */
	#rest(): void {
		clearTimeout(this.#silence);
		this.#reading?.abort();
		this.#reading = null;
		this.#readingWorktrees?.abort();
		this.#readingWorktrees = null;
		this.changes.serve(null);
		this.#finder.serve(null);
		this.summaries.serve(null);
		this.#change({ error: null, live: false, reading: false });
	}

	/** Gives the session its time to tell of the repository, and says so once it does not. */
	#awaitStatus(): void {
		this.#silence = setTimeout(() => this.#fail({ code: 'unavailable' }), SILENT_MS);
	}

	/** Takes what a session says of the repository after its first status, and reads what moved. */
	#hear(summary: GitRepositorySummary): void {
		const { error, summary: before } = this.#state;
		this.#takeSummary(summary);
		const moved = before === null || !isSameHistory(before, summary);
		if (moved) this.#finder.outdate();
		if (moved || error !== null) this.refresh();
	}

	/** Takes which repositories a session shows with this one, for the switcher on the bar. */
	#takeRepositories(summaries: readonly GitRepositorySummary[]): void {
		const repositories = summaries.map(
			({ commonDirectory, repository, submodules }): ScmPlacedRepository => ({
				commonDirectory,
				repository,
				submodules,
			}),
		);
		// Every status tells of them all, and nearly none changes which they are.
		if (JSON.stringify(repositories) === JSON.stringify(this.#state.repositories)) return;
		this.#change({ repositories });
	}

	#takeSummary(summary: GitRepositorySummary): void {
		const { summary: before } = this.#state;
		// What the status said before a new process took over holds until that one has read it.
		if (before !== null && !summary.warm) return;
		this.#change({ summary });
		if (this.#read !== null && (before === null || hasChanges(before) !== hasChanges(summary))) {
			this.#show();
		}
	}

	#fail(error: FileError): void {
		if (!isSessionGone(error)) this.#change({ error });
	}

	#goToMatch(at: number): void {
		const { find, history } = this.#state;
		const row = find?.rows[at];
		if (find === null || history === null || row === undefined) return;
		const key = rowKeyAt(history, row);
		this.#change({ find: { ...find, at } });
		if (key !== null) this.goToRow(key);
	}

	/** Shows how far the search got, in a graph of nothing else if that was asked for. */
	#showFound(): void {
		const { find } = this.#state;
		const { found } = this.#finder;
		if (find === null || found === null) return;
		const { busy, error, more } = found;
		this.#change({ find: { ...find, busy, error, more } });
		if (this.#alone() === null) this.#placeFound();
		else this.#show();
	}

	/** Finds the rows of the matches in what shows, and shows the first one unless the person is at one. */
	#placeFound(): void {
		const { find, history, selection } = this.#state;
		const { found } = this.#finder;
		if (find === null || history === null || found === null) return;
		const { hidden, rows } = foundRows(history, found.keys);
		const at = selection.active === null ? -1 : rows.indexOf(rowOfKey(history, selection.active));
		this.#change({ find: { ...find, at, hidden, rows } });
		if (!this.#toFirstFound || rows.length === 0) return;
		this.#toFirstFound = false;
		if (at === -1) this.#goToMatch(0);
	}

	/** What alone shows; null while everything does, as it does until the search has found something. */
	#alone(): ReturnType<typeof foundAlone> | null {
		const { find } = this.#state;
		const { found } = this.#finder;
		if (find?.only !== true || !find.asks || found === null || this.#read === null) return null;
		return found.busy && found.keys.size === 0 ? null : foundAlone(this.#read, found.keys);
	}

	#goOnceRead(place: PendingPlace): void {
		if (place.go()) return;
		this.#pending = place;
		if (this.#reading === null && this.#seeksOlder()) this.readOlder();
	}

	/** Whether where to go is further back than was read, and can still be read. */
	#seeksOlder(): boolean {
		return this.#pending?.old === true && this.older() === 'readable';
	}

	#goToKey(key: string, exists: () => boolean): boolean {
		if (this.#state.history === null) return false;
		if (!this.#isShown(key)) {
			if (!exists()) return false;
			this.showOnlyFound(false);
			if (!this.#isShown(key)) this.showEverything();
		}
		this.goToRow(key);
		return true;
	}

	#isShown(key: string): boolean {
		const { history } = this.#state;
		return history !== null && rowOfKey(history, key) !== NO_ROW;
	}

	/** Lays the graph out again and keeps the row chosen in sight. */
	#showAround(): void {
		if (this.#read !== null) this.#show();
		const { active } = this.#state.selection;
		if (active !== null) this.#revealRow(active);
	}

	#revealRow(key: string): void {
		this.#reveal = key;
		this.#change({});
	}

	async #readHistory(git: GitPort): Promise<void> {
		const controller = new AbortController();
		this.#reading = controller;
		this.#outdated = false;
		this.#change({ reading: true });
		const limit = this.#limit;
		const previous = this.#listed?.limit === limit ? this.#listed.graph : undefined;
		const result = await git.graph(
			{ commits: limit, previous, repository: this.repository },
			controller.signal,
		);
		if (controller.signal.aborted) return;
		this.#reading = null;
		if (result.kind === 'error') {
			this.#change({ reading: false });
			this.#fail(result.error);
		} else {
			// The first lines of its commits may have failed with it, or in its place.
			if (this.#state.error !== null) this.summaries.again();
			if (result.value.kind === 'graph') this.#take(result.value, limit);
			if (limit === FIRST_COMMITS && this.#listed?.graph.more === true) {
				this.#limit = USUAL_COMMITS;
				this.#outdated = true;
			} else if (this.#seeksOlder()) {
				this.#limit = MOST_COMMITS;
				this.#outdated = true;
			}
			this.#change({ error: null, reading: this.#outdated });
		}
		if (this.#outdated) this.refresh();
	}

	async #readWorktrees(git: GitPort): Promise<void> {
		const controller = new AbortController();
		this.#readingWorktrees = controller;
		this.#outdatedWorktrees = false;
		const result = await git.worktrees(
			{ changes: true, repository: this.repository },
			controller.signal,
		);
		if (controller.signal.aborted) return;
		this.#readingWorktrees = null;
		if (result.kind === 'ok') {
			const branch = this.#listed?.graph.head.branch ?? null;
			const worktrees = result.value.filter(
				(worktree) =>
					worktree.path !== this.repository &&
					(worktree.branch === null || worktree.branch !== branch),
			);
			// Each return to the graph looks at them, and mostly nothing moved in them meanwhile.
			if (JSON.stringify(worktrees) !== JSON.stringify(this.#state.worktrees)) {
				this.#change({ worktrees });
				if (this.#read !== null) this.#show();
			}
		}
		if (this.#outdatedWorktrees) this.refreshWorktrees();
	}

	#take(graph: GitGraph, limit: number): void {
		this.#listed = { graph, limit };
		this.#read = readHistory(graph, this.#state.options.order);
		const { byName } = this.#read.references;
		const { scope } = this.#state.options;
		// Branches picked out that are all gone would leave nothing to show.
		if (scope.kind === 'refs' && !scope.refs.some((name) => byName.has(name))) {
			this.setOptions({ scope: { kind: 'all' } });
		} else {
			this.#show();
		}
		this.refreshWorktrees();
		if (this.#pending?.go() === true) this.#pending = null;
		this.#finder.refresh();
	}

	/** Lays out what the options show of the history read last. */
	#show(): void {
		if (this.#read === null) return;
		const { options, selection, summary, worktrees } = this.#state;
		const { index } = this.#read;
		const history = showHistory({
			foldingExcept: new Set([...this.#foldingExcept].map((commit) => index.rowOf(commit))),
			history: this.#read,
			lanes: this.#lanes,
			only: this.#alone(),
			options,
			uncommitted: summary !== null && hasChanges(summary),
			worktrees,
		});
		const chosen = selection.chosen.filter((key) => rowOfKey(history, key) !== NO_ROW);
		const kept = (key: string | null): string | null =>
			key === null || rowOfKey(history, key) === NO_ROW ? null : key;
		this.#change({
			history,
			selection:
				chosen.length === selection.chosen.length
					? selection
					: { active: kept(selection.active), anchor: kept(selection.anchor), chosen },
		});
		this.#placeFound();
	}

	#change(change: Partial<GitGraphState>): void {
		this.#state = { ...this.#state, ...change };
		for (const listener of this.#listeners) listener();
	}
}
