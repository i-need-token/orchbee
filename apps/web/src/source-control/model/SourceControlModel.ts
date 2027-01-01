import type { FileChangeSide } from '../../file-overlay';
import type {
	FilePathRules,
	FileRecordStorage,
	FileResource,
	FileRoot,
	FileRootEvent,
	FileWorkspaceSession,
	GitRemote,
	GitRepositorySummary,
} from '../../file-session';
import { readSetting, type UserSettingsControl } from '../../user-settings';
import { VirtualTreeModel } from '../../virtual-tree';
import { scmActionButtonShown, type ScmPostCommit } from './scm-action-button';
import { showsScmChange } from './scm-change-sides';
import { scmRepositoryParents } from './scm-repository-parents';
import {
	SCM_GROUP_IDS,
	type ScmGroupId,
	type ScmResource,
	type ScmResourceGroups,
	type ScmResourceStatus,
} from './scm-resource';
import {
	SCM_TREE_INPUT,
	scmRowsTo,
	scmTreeSource,
	type ScmTreeItem,
	type ScmTreeSnapshot,
	type ScmTreeSource,
} from './scm-tree';
import type {
	ScmRepositoriesViewState,
	ScmRepositorySelectionMode,
	ScmRepositorySortKey,
	ScmViewMode,
	ScmViewSortKey,
	ScmViewState,
} from './scm-view-state';
import {
	showScmRepositories,
	sortScmRepositories,
	visibleScmRepositories,
} from './scm-visible-repositories';
import { countScmLines, type ScmLineCounts } from './countScmLines';
import type { ScmClosedRepositories } from './ScmClosedRepositories';
import type { ScmCommitInput } from './ScmCommitInput';
import type { ScmCommitInputs } from './ScmCommitInputs';
import { ScmRepositoryReads } from './ScmRepositoryReads';
import type { ScmRepositoryState, ScmWorkspace, ScmWorkspaceState } from './ScmWorkspace';
import { scmWorkspaceOf } from './scmWorkspaceOf';
import {
	readSourceControlRepositories,
	readSourceControlSelectionMode,
	readSourceControlViewState,
	writeSourceControlRepositories,
	writeSourceControlSelectionMode,
	writeSourceControlViewState,
} from './source-control-view-state-storage';

type ChangesViewState = ReturnType<VirtualTreeModel<string, ScmTreeItem>['viewState']>;

/** What one Workspace's Source Control keeps for as long as the window, whichever model shows it. */
export interface ScmViewMemory {
	/** Where the Changes tree was: expansion, focus, selection and scroll. */
	changes: ChangesViewState | null;
	/** The repositories displayed last, the ones discovered later after those before them. */
	discovered: readonly string[];
	/** Each repository's commit input. */
	readonly inputs: ScmCommitInputs;
}

/** The Git settings Source Control reads, each at its default until the settings arrive. */
interface ScmGitSettings {
	readonly confirmSync: boolean;
	readonly enableSmartCommit: boolean;
	readonly suggestSmartCommit: boolean;
}

/** A Git setting one of VS Code's questions writes when answered with Always, Never or Don't Show Again. */
export type ScmWrittenSetting =
	| 'git.confirm_sync'
	| 'git.enable_smart_commit'
	| 'git.suggest_smart_commit';

/** What this window runs in a repository, which its action button and row show. */
export interface ScmLocalActivity {
	/** What a checkout that runs names, such as a branch; null while none runs. */
	readonly checkingOut: string | null;
	/** The commit itself runs. */
	readonly committing: boolean;
	/** The push or sync a commit asked for runs after it. */
	readonly postCommit: boolean;
	/** Another change runs, which only the view's progress shows. */
	readonly running: boolean;
	/** A sync, push, pull or publish runs. */
	readonly syncing: boolean;
}

const IDLE: ScmLocalActivity = {
	checkingOut: null,
	committing: false,
	postCommit: false,
	running: false,
	syncing: false,
};

/** Everything the Source Control view draws from, apart from its two trees. */
export interface SourceControlState {
	/**
	 * The repository last used, as VS Code's active repository: that of the file the overlay shows, or
	 * of the row focused here, whichever changed last. Focus counts only in a repository that Changes
	 * shows, and goes to the first of those once it shows that one no longer.
	 */
	readonly active: string | null;
	/** What this window runs in each repository; a repository missing here runs nothing. */
	readonly activity: ReadonlyMap<string, ScmLocalActivity>;
	/** How many repositories are closed in the Workspace. */
	readonly closed: number;
	/** What the changes of each repository Changes shows add and remove, as counted last. */
	readonly lineCounts: ReadonlyMap<string, ScmLineCounts>;
	/** Each displayed repository's remotes, once read; a repository not read yet has none. */
	readonly remotes: ReadonlyMap<string, readonly GitRemote[]>;
	/** The repositories the view lists, sorted: those discovery found, apart from the ones closed here. */
	readonly repositories: readonly ScmRepositoryState[];
	readonly repositoriesView: ScmRepositoriesViewState;
	/** The Workspace's root; null before the root stream describes it. */
	readonly root: FileRoot | null;
	readonly rules: FilePathRules | null;
	/** How many of the repositories Changes shows. */
	readonly selectionMode: ScmRepositorySelectionMode;
	readonly settings: ScmGitSettings;
	readonly view: ScmViewState;
	/** The repositories Changes shows, in its order; the Repositories list selects the same. */
	readonly visible: readonly ScmRepositoryState[];
	readonly workspace: ScmWorkspaceState;
}

interface SourceControlModelOptions {
	/** The repositories closed in each Workspace, which discovery no longer displays. */
	readonly closed: ScmClosedRepositories;
	/** VS Code's `compareFileNames` for the locale. */
	readonly compareNames: (one: string, other: string) => number;
	readonly memory: ScmViewMemory;
	readonly session: FileWorkspaceSession;
	/** The user's settings; without them the Git settings keep their defaults and answers persist nowhere. */
	readonly settings: UserSettingsControl | undefined;
	/** A status's localized hover text, which Sort by Status compares. */
	readonly statusText: (status: ScmResourceStatus) => string;
	readonly storage: FileRecordStorage | undefined;
}

/** The repositories list's input; repository paths are never empty. */
const REPOSITORIES_INPUT = '';

/** About how many bytes a change takes with its row, as measured. */
const CHANGE_BYTES = 750;

function gitSettings(control: UserSettingsControl | undefined): ScmGitSettings {
	const snapshot = control?.getSnapshot().snapshot ?? null;
	return {
		confirmSync: readSetting(snapshot, 'git.confirm_sync'),
		enableSmartCommit: readSetting(snapshot, 'git.enable_smart_commit'),
		suggestSmartCommit: readSetting(snapshot, 'git.suggest_smart_commit'),
	};
}

function sameSettings(one: ScmGitSettings, other: ScmGitSettings): boolean {
	return (
		one.confirmSync === other.confirmSync &&
		one.enableSmartCommit === other.enableSmartCommit &&
		one.suggestSmartCommit === other.suggestSmartCommit
	);
}

function sameRoot(one: FileRoot | null, other: FileRoot): boolean {
	if (one === null || one.state === 'none' || other.state === 'none') {
		return one?.state === other.state;
	}
	return one.state === other.state && one.path === other.path;
}

function sameRules(one: FilePathRules | null, other: FilePathRules | null): boolean {
	return (
		one?.caseSensitive === other?.caseSensitive &&
		one?.os === other?.os &&
		one?.separator === other?.separator
	);
}

function repositoryPath({ summary }: ScmRepositoryState): string {
	return summary.repository;
}

function sameItems<Item>(one: readonly Item[], other: readonly Item[]): boolean {
	return one.length === other.length && one.every((item, index) => item === other[index]);
}

function sameRemotes(one: readonly GitRemote[] | undefined, other: readonly GitRemote[]): boolean {
	return (
		one?.length === other.length &&
		one.every(({ fetchUrl, name, pushUrl }, index) => {
			const remote = other[index];
			return name === remote?.name && fetchUrl === remote.fetchUrl && pushUrl === remote.pushUrl;
		})
	);
}

/** What a repository's remotes were read for: a new branch or upstream reads them again. */
function remotesKey({ head, upstream }: GitRepositorySummary): string {
	return `${head.branch ?? ''}\n${upstream?.name ?? ''}`;
}

/**
 * Source Control for one Workspace's session: the root and its path rules, the summary with each
 * displayed repository's rows, each repository's remotes for its sync control and what its commit
 * input starts with, the view mode and sort the Workspace remembers, which repositories it has
 * Changes show, and the Changes and Repositories trees, which refresh in the task their data
 * changes. Changes shows the repositories the Repositories tree selects, where submodules and linked
 * worktrees stand below the repository they belong to.
 *
 * It follows the session while it is awake. Between, it asks nothing of the session's machine and
 * keeps what it showed, which shows at once as it wakes and gives way only to what changed since.
 */
export class SourceControlModel {
	readonly changes: VirtualTreeModel<string, ScmTreeItem>;
	/** VS Code's `compareFileNames` for the locale, which the view's pickers sort by as well. */
	readonly compareNames: SourceControlModelOptions['compareNames'];
	readonly repositories: VirtualTreeModel<string, string>;
	/** The Workspace's session, which the Graph reads its history with as well. */
	readonly session: FileWorkspaceSession;
	/** A status's localized hover text, the one Sort by Status compares. */
	readonly statusText: SourceControlModelOptions['statusText'];
	readonly #closed: ScmClosedRepositories;
	/** By the status each repository's changes were counted at. */
	readonly #lineReads = new ScmRepositoryReads<number>();
	readonly #listeners = new Set<() => void>();
	readonly #memory: ScmViewMemory;
	readonly #remoteReads = new ScmRepositoryReads<string>();
	readonly #settings: UserSettingsControl | undefined;
	readonly #source: ScmTreeSource;
	readonly #storage: FileRecordStorage | undefined;
	/** By the status each repository's template was read at. */
	readonly #templateReads = new ScmRepositoryReads<number>();
	readonly #workspace: ScmWorkspace;
	#awake = false;
	/** The last of the counts that wait for one another. */
	#counting: Promise<void> = Promise.resolve();
	/** The repositories displayed, the ones discovered later after those before them. */
	#discovered: readonly string[];
	#disposed = false;
	/** The repository of the row focused last; null before one was. */
	#focused: string | null = null;
	/** The file the overlay showed last and its repository, which count as used once. */
	#followedFile: string | null = null;
	/** What the overlay's tab showed as the Changes tree last followed it, and how the tree listed it. */
	#followedTab: string | null = null;
	/** The repository each is shown under in the Repositories tree; one missing here is at the top. */
	#parents: ReadonlyMap<string, string> = new Map();
	/** Whether the Repositories tree changes because of the model, not the person. */
	#selecting = false;
	/** Which visible repositories had an action button when the Changes tree last refreshed. */
	#shownButtons: readonly boolean[] = [];
	/** The groups the Changes tree last refreshed with, to refresh only when they change. */
	#shownGroups: readonly (ScmResourceGroups | null)[] = [];
	/** The rows the Repositories tree last refreshed with, each repository after its parent. */
	#shownRepositories: readonly string[] = [];
	/** The repositories the Changes tree last refreshed with. */
	#shownVisible: readonly string[] = [];
	#state: SourceControlState;

	constructor(options: SourceControlModelOptions) {
		this.#closed = options.closed;
		this.compareNames = options.compareNames;
		this.#memory = options.memory;
		this.#discovered = options.memory.discovered;
		this.session = options.session;
		this.#settings = options.settings;
		this.statusText = options.statusText;
		this.#storage = options.storage;
		this.#workspace = scmWorkspaceOf(options.session.git);
		this.#state = {
			active: null,
			activity: new Map(),
			closed: options.closed.of(options.session.workspaceId).size,
			lineCounts: new Map(),
			remotes: new Map(),
			repositories: [],
			repositoriesView: readSourceControlRepositories(options.storage, options.session.workspaceId),
			root: null,
			rules: null,
			selectionMode: readSourceControlSelectionMode(options.storage),
			settings: gitSettings(options.settings),
			view: readSourceControlViewState(options.storage, options.session.workspaceId),
			visible: [],
			workspace: this.#workspace.state,
		};
		this.#source = scmTreeSource(() => this.#snapshot());
		this.changes = new VirtualTreeModel({
			expandedByDefault: () => true,
			input: SCM_TREE_INPUT,
			source: this.#source,
		});
		const repositoriesBelow = (item: string): readonly string[] =>
			this.#state.repositories
				.map(repositoryPath)
				.filter((each) => (this.#parents.get(each) ?? REPOSITORIES_INPUT) === item);
		this.repositories = new VirtualTreeModel({
			expandedByDefault: (item) => !this.#parents.has(item),
			input: REPOSITORIES_INPUT,
			source: {
				children: repositoriesBelow,
				hasChildren: (item) => item === REPOSITORIES_INPUT || repositoriesBelow(item).length > 0,
				key: (item) => item,
			},
		});
		this.repositories.subscribe((event) => {
			if (this.repositories.focus !== null) this.#onFocus(this.repositories.focus);
			if (this.#selecting) return;
			if (event.kind === 'selection') this.#onSelection();
			// Rows that show again hold no selection of their own.
			else if (event.kind === 'rows') this.#select();
		});
		this.changes.subscribe(() => {
			const index = this.changes.focus === null ? -1 : this.changes.indexOf(this.changes.focus);
			if (index < 0) return;
			const { element } = this.changes.rowAt(index);
			if (element.kind !== 'workspace') this.#onFocus(element.repository);
		});
		const remembered = this.#memory.changes;
		if (remembered !== null) void this.changes.restoreViewState(remembered);
		this.#onWorkspace();
	}

	/** Follows the session until the call it returns; one view at a time has it awake. */
	wake(): () => void {
		this.#awake = true;
		const unsubscribes = [
			this.#workspace.observe(() => this.#onWorkspace(), { status: true }),
			this.session.subscribe((event) => this.#onRoot(event)),
			this.#settings?.subscribe(() => this.#onSettings()) ?? (() => undefined),
		];
		this.#recall();
		this.#onSettings();
		// What another view already read changes nothing the observer is told of.
		this.#onWorkspace();
		return () => {
			if (unsubscribes.length === 0) return;
			for (const unsubscribe of unsubscribes.splice(0)) unsubscribe();
			this.#awake = false;
			for (const reads of [this.#lineReads, this.#remoteReads, this.#templateReads]) {
				reads.keep([]);
			}
			this.#memory.changes = this.changes.viewState();
			this.#memory.discovered = this.#discovered;
			this.#memory.inputs.save();
		};
	}

	/** Whether it follows the session, so that its state is of now. */
	get awake(): boolean {
		return this.#awake;
	}

	/** About how many bytes the changes it lists take. */
	get weight(): number {
		const changes = this.#state.repositories.reduce(
			(sum, { groups }) =>
				SCM_GROUP_IDS.reduce((rows, group) => rows + (groups?.[group].length ?? 0), sum),
			0,
		);
		return changes * CHANGE_BYTES;
	}

	/** The repository's commit input, which outlasts the view. */
	input(repository: string): ScmCommitInput {
		return this.#memory.inputs.of(repository);
	}

	/** The commit input's editor measured its content anew; its row follows. */
	setInputHeight(repository: string, height: number): void {
		const input = this.input(repository);
		if (input.height === height) return;
		input.height = height;
		void this.changes.refresh(this.#repositoryKey(repository));
	}

	/** Whether the row of every repository Changes shows is collapsed. */
	repositoriesCollapsed(): boolean {
		return this.#state.visible.every(({ summary }) => {
			const index = this.changes.indexOf(this.#repositoryKey(summary.repository));
			return index >= 0 && this.changes.rowAt(index).collapsed;
		});
	}

	/** Collapses the row of every repository Changes shows, VS Code's Collapse All Repositories. */
	collapseRepositories(): void {
		for (const { summary } of this.#state.visible) {
			this.changes.collapse(this.#repositoryKey(summary.repository));
		}
	}

	/** Expands the row of every repository Changes shows, VS Code's Expand All Repositories. */
	expandRepositories(): void {
		for (const { summary } of this.#state.visible) {
			void this.changes.expand(this.#repositoryKey(summary.repository));
		}
	}

	/** Records what this window starts or ends running in a repository. */
	setActivity(repository: string, change: Partial<ScmLocalActivity>): void {
		const activity = new Map(this.#state.activity);
		const next = { ...(activity.get(repository) ?? IDLE), ...change };
		const { checkingOut, committing, postCommit, running, syncing } = next;
		if (checkingOut !== null || committing || postCommit || running || syncing) {
			activity.set(repository, next);
		} else {
			activity.delete(repository);
		}
		this.#publish({ ...this.#state, activity });
	}

	/** VS Code's post-commit command storage: what the action button's primary press offers. */
	remember(repository: string, post: ScmPostCommit | undefined): void {
		const input = this.input(repository);
		if (input.remembered === post) return;
		input.remembered = post;
		this.#publish({ ...this.#state });
	}

	/** Keeps a question's answer in the user's settings; without them it is not kept. */
	writeSetting(key: ScmWrittenSetting, value: boolean): void {
		void this.#settings?.set(key, value);
	}

	get state(): SourceControlState {
		return this.#state;
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** The repositories closed here, which Reopen Closed Repositories offers, in closing order. */
	get closedRepositories(): readonly string[] {
		return [...this.#closed.of(this.session.workspaceId)];
	}

	/**
	 * Close Repository: the view stops showing these repositories until Reopen Closed Repositories,
	 * which the Workspace remembers, as VS Code's does.
	 */
	close(repositories: readonly string[]): void {
		this.#closed.close(this.session.workspaceId, repositories);
		this.#onWorkspace();
	}

	/** Reopen Closed Repositories: the view shows these again once discovery finds them. */
	reopen(repositories: readonly string[]): void {
		this.#closed.reopen(this.session.workspaceId, repositories);
		this.#onWorkspace();
	}

	/** VS Code's Collapse All on a group: each row below it collapses with everything under it. */
	collapseGroup(repository: string, group: ScmGroupId): void {
		const groups = this.#state.repositories.find(
			({ summary }) => summary.repository === repository,
		)?.groups;
		if (groups === null || groups === undefined) return;
		const item: ScmTreeItem = { group, kind: 'group', repository, resources: groups[group] };
		for (const child of this.#source.children(item)) {
			this.changes.collapse(this.#source.key(child), { recursive: true });
		}
	}

	/**
	 * The overlay shows a file, whose repository is the one last used then; null for one in none. The
	 * same file says nothing new as the view shows again.
	 */
	followFile(file: FileResource | null, repository: string | null): void {
		const followed = `${file?.key ?? ''}\n${repository ?? ''}`;
		if (followed === this.#followedFile) return;
		this.#followedFile = followed;
		if (repository !== null) this.#use(repository);
	}

	/**
	 * Selects and focuses the change that a tab showing `side` shows, and scrolls to it, as VS Code's
	 * `scm.autoReveal` does: the last group's of the first repository that lists one, with what holds it
	 * expanded. Nothing moves while the focused and selected rows are of it already, nor again for a
	 * tab the tree followed as it lists the changes now, which leaves the tree where the person did.
	 */
	async followTab(side: FileChangeSide, signal: AbortSignal): Promise<void> {
		const { rules, view, visible } = this.#state;
		if (rules === null) return;
		const listed = visible.filter(({ groups }) => groups !== null).map(repositoryPath);
		const followed = JSON.stringify([side, view.mode, listed]);
		if (followed === this.#followedTab) return;
		this.#followedTab = followed;
		const shows = (repository: string, resource: ScmResource): boolean =>
			showsScmChange(side, resource, repository, rules);
		const isOfIt = (key: string): boolean => {
			const index = this.changes.indexOf(key);
			const element = index < 0 ? null : this.changes.rowAt(index).element;
			return element?.kind === 'resource' && shows(element.repository, element.resource);
		};
		const { focus, selection } = this.changes;
		if (focus !== null && isOfIt(focus) && [...selection].some(isOfIt)) return;
		for (const { groups, summary } of visible) {
			if (groups === null) continue;
			for (const group of [...SCM_GROUP_IDS].reverse()) {
				const resource = groups[group].find((each) => shows(summary.repository, each));
				if (resource === undefined) continue;
				const keys = scmRowsTo(this.#source, summary.repository, resource).map(this.#source.key);
				const own = keys.pop();
				for (const key of keys) {
					await this.changes.expand(key).catch(() => undefined);
					if (signal.aborted || this.#disposed) {
						this.#followedTab = null;
						return;
					}
				}
				if (own === undefined || this.changes.indexOf(own) < 0) return;
				this.changes.reveal(own);
				this.changes.setSelection([own]);
				this.changes.setFocus(own);
				return;
			}
		}
	}

	/** Has Changes show a repository, after those it shows, or no longer show it; one always shows. */
	toggleRepository(repository: string): void {
		const { selectionMode, visible } = this.#state;
		const shown = visible.map(repositoryPath);
		if (!shown.includes(repository)) {
			this.#setVisible(selectionMode === 'single' ? [repository] : [...shown, repository]);
		} else if (shown.length > 1) {
			this.#setVisible(shown.filter((each) => each !== repository));
		}
	}

	/** Sort by Discovery Time, Name or Path, which the Workspace remembers. */
	setRepositorySortKey(sortKey: ScmRepositorySortKey): void {
		this.#setRepositoriesView({ ...this.#state.repositoriesView, sortKey });
	}

	/**
	 * Select Single Repository, which leaves Changes the first one it shows, or Select Multiple
	 * Repositories, which has it show all; every Workspace remembers it.
	 */
	setSelectionMode(selectionMode: ScmRepositorySelectionMode): void {
		const { repositories, selectionMode: previous, visible } = this.#state;
		if (selectionMode === previous) return;
		writeSourceControlSelectionMode(this.#storage, selectionMode);
		this.#state = { ...this.#state, selectionMode };
		const shown = selectionMode === 'single' ? visible.slice(0, 1) : repositories;
		this.#setVisible(shown.map(repositoryPath));
	}

	/** View as List or View as Tree, which the Workspace remembers. */
	setViewMode(mode: ScmViewMode): void {
		this.#setView({ ...this.#state.view, mode });
	}

	/** Sort Changes by Name, Path or Status, which the Workspace remembers. */
	setSortKey(sortKey: ScmViewSortKey): void {
		this.#setView({ ...this.#state.view, sortKey });
	}

	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.changes.dispose();
		this.repositories.dispose();
		this.#listeners.clear();
	}

	/** Takes up what the Workspace remembers, which another of its sessions may have changed since. */
	#recall(): void {
		if (this.#storage === undefined) return;
		const { workspaceId } = this.session;
		const previous = this.#state.view;
		const view = readSourceControlViewState(this.#storage, workspaceId);
		this.#state = {
			...this.#state,
			repositoriesView: readSourceControlRepositories(this.#storage, workspaceId),
			selectionMode: readSourceControlSelectionMode(this.#storage),
			view,
		};
		if (previous.mode === view.mode && previous.sortKey === view.sortKey) return;
		void this.changes.refresh(null, { recursive: true });
	}

	#shows(repository: string): boolean {
		return this.#state.visible.some(({ summary }) => summary.repository === repository);
	}

	#onFocus(repository: string): void {
		if (repository === this.#focused || !this.#shows(repository)) return;
		this.#focused = repository;
		this.#use(repository);
	}

	#use(repository: string): void {
		if (repository !== this.#state.active) this.#publish({ ...this.#state, active: repository });
	}

	#setView(view: ScmViewState): void {
		const previous = this.#state.view;
		if (previous.mode === view.mode && previous.sortKey === view.sortKey) return;
		writeSourceControlViewState(this.#storage, this.session.workspaceId, view);
		this.#publish({ ...this.#state, view });
		void this.changes.refresh(null, { recursive: true });
	}

	/** The person selected rows of the Repositories tree: Changes shows those, and none selected nothing. */
	#onSelection(): void {
		const { repositories, visible } = this.#state;
		const { selection } = this.repositories;
		const selected = repositories.map(repositoryPath).filter((each) => selection.has(each));
		const kept = visible.map(repositoryPath).filter((each) => selection.has(each));
		const added = selected.filter((each) => !kept.includes(each));
		// One more repository comes after those shown, as VS Code's selection lists it; several, as a
		// range or everything, are in the list's order.
		const next = added.length > 1 ? selected : [...kept, ...added];
		if (next.length > 0) this.#setVisible(next);
	}

	/** Has the Repositories tree select what Changes shows. */
	#select(): void {
		this.#selecting = true;
		this.repositories.setSelection(this.#shownVisible);
		this.#selecting = false;
	}

	#setVisible(visible: readonly string[]): void {
		const { repositories, repositoriesView, selectionMode } = this.#state;
		const listed = repositories.map(repositoryPath);
		this.#setRepositoriesView(
			showScmRepositories(repositoriesView, listed, visible, selectionMode),
		);
	}

	#setRepositoriesView(repositoriesView: ScmRepositoriesViewState): void {
		writeSourceControlRepositories(this.#storage, this.session.workspaceId, repositoriesView);
		this.#showRepositories({ ...this.#state, repositoriesView });
	}

	#repositoryKey(repository: string): string {
		return this.#source.key({ kind: 'repository', repository });
	}

	#snapshot(): ScmTreeSnapshot {
		const { rules, view, visible } = this.#state;
		return {
			options: {
				compareNames: this.compareNames,
				mode: view.mode,
				separator: rules?.separator ?? '/',
				sortKey: view.sortKey,
				statusText: this.statusText,
			},
			repositories: visible.map(({ groups, summary }) => ({
				button: scmActionButtonShown(summary),
				groups,
				inputHeight: this.input(summary.repository).height,
				repository: summary.repository,
			})),
		};
	}

	#onRoot(event: FileRootEvent): void {
		if (event.kind === 'gap') return;
		// An update carries the root only when it moved, appeared or went missing.
		const root = event.root;
		if (root === null) return;
		const before = this.#state;
		const rules = event.kind === 'snapshot' ? event.rules : before.rules;
		// The snapshot of a session that is followed again mostly says what is known.
		if (sameRoot(before.root, root) && sameRules(before.rules, rules)) return;
		const separatorChanged = rules?.separator !== before.rules?.separator;
		const state = { ...before, root, rules };
		if (!separatorChanged) {
			this.#publish(state);
			return;
		}
		this.#showRepositories(state);
		void this.changes.refresh(null, { recursive: true });
	}

	#onWorkspace(): void {
		const workspace = this.#workspace.state;
		const closed = this.#closed.of(this.session.workspaceId);
		const displayed = workspace.repositories.filter(
			({ summary }) => !closed.has(summary.repository),
		);
		const listed = displayed.map(repositoryPath);
		const known = this.#discovered.filter((each) => listed.includes(each));
		this.#discovered = [...known, ...listed.filter((each) => !known.includes(each))];
		this.#clearRebased(displayed);
		// What is known from before a gap is read again once a summary says what it is now.
		if (this.#awake && !workspace.outdated) {
			this.#readRemotes(displayed);
			this.#readTemplates(displayed);
		}
		this.#showRepositories({
			...this.#state,
			closed: closed.size,
			repositories: displayed,
			workspace,
		});
	}

	/**
	 * Publishes a state with its repositories sorted and those Changes shows, which both trees follow:
	 * the Repositories tree selects what Changes shows whenever that or its rows change.
	 */
	#showRepositories(state: SourceControlState): void {
		const { repositoriesView, rules, selectionMode } = state;
		const states = new Map(state.repositories.map((each) => [repositoryPath(each), each]));
		const statesOf = (paths: readonly string[]): readonly ScmRepositoryState[] =>
			paths.flatMap((path) => states.get(path) ?? []);
		const discovered = this.#discovered.filter((each) => states.has(each));
		const sorted = sortScmRepositories(discovered, {
			compareNames: this.compareNames,
			separator: rules?.separator ?? '/',
			sortKey: repositoriesView.sortKey,
		});
		const shown = visibleScmRepositories(sorted, repositoriesView, selectionMode);
		const visible = statesOf(shown);
		const summaries = state.repositories.map(({ summary }) => summary);
		const parentsBefore = this.#parents;
		this.#parents = rules === null ? new Map() : scmRepositoryParents(summaries, rules);
		this.#publish({ ...state, repositories: statesOf(sorted), visible });
		const groups = visible.map((repository) => repository.groups);
		const buttons = visible.map(({ summary }) => scmActionButtonShown(summary));
		const rows = sorted.flatMap((each) => [this.#parents.get(each) ?? '', each]);
		const listChanged = !sameItems(rows, this.#shownRepositories);
		const visibleChanged = !sameItems(shown, this.#shownVisible);
		const rowsChanged =
			!sameItems(groups, this.#shownGroups) || !sameItems(buttons, this.#shownButtons);
		const added = new Set(
			this.#shownRepositories.length === 0
				? []
				: [...this.#parents]
						.filter(([each, parent]) => parentsBefore.get(each) !== parent)
						.map(([, parent]) => parent),
		);
		this.#shownRepositories = rows;
		this.#shownVisible = shown;
		this.#shownGroups = groups;
		this.#shownButtons = buttons;
		if (listChanged) {
			this.#selecting = true;
			void this.repositories.refresh(null, { recursive: true });
			// A repository that takes another in expands, with those below it.
			for (const parent of added) void this.repositories.expand(parent, { recursive: true });
			this.#selecting = false;
		}
		if (listChanged || visibleChanged) this.#select();
		if (visibleChanged || rowsChanged) void this.changes.refresh(null, { recursive: true });
		this.#countLines();
		const [first] = shown;
		if (this.#focused !== null && !this.#shows(this.#focused) && first !== undefined) {
			this.#onFocus(first);
		}
	}

	#onSettings(): void {
		const settings = gitSettings(this.#settings);
		if (sameSettings(settings, this.#state.settings)) return;
		this.#publish({ ...this.#state, settings });
	}

	/**
	 * Counts what the changes of each repository shown add and remove, again at every status, as a
	 * file that changes once more lists the same. The rows keep their counts until new ones are here.
	 */
	#countLines(): void {
		const { repositories, visible, workspace } = this.#state;
		// After a gap a service counts its statuses anew.
		const follows = this.#awake && !workspace.outdated;
		this.#lineReads.keep(follows ? repositories.map(repositoryPath) : []);
		if (!follows || !this.session.capabilities.has('files-line-counts')) return;
		for (const { summary } of visible) {
			const { repository, revision, warm } = summary;
			const signal = warm ? this.#lineReads.start(repository, revision) : null;
			if (signal === null) continue;
			const count = async (): Promise<void> => {
				if (signal.aborted) return;
				const counts = await countScmLines(this.session.git, summary, signal);
				if (signal.aborted) return;
				const lineCounts = new Map(this.#state.lineCounts);
				lineCounts.set(repository, counts);
				this.#publish({ ...this.#state, lineCounts });
			};
			// One after another, so that many repositories do not all start Git at once.
			this.#counting = this.#counting.then(count, count);
		}
	}

	/** Reads the remotes of each repository that is new or whose branch or upstream changed. */
	#readRemotes(repositories: readonly ScmRepositoryState[]): void {
		this.#remoteReads.keep(repositories.map(repositoryPath));
		for (const { summary } of repositories) {
			const { repository, warm } = summary;
			const signal = warm ? this.#remoteReads.start(repository, remotesKey(summary)) : null;
			if (signal === null) continue;
			void this.session.git.refs({ repository }, signal).then((result) => {
				if (signal.aborted || result.kind === 'error') return;
				if (sameRemotes(this.#state.remotes.get(repository), result.value.remotes)) return;
				const remotes = new Map(this.#state.remotes);
				remotes.set(repository, result.value.remotes);
				this.#publish({ ...this.#state, remotes });
			});
		}
	}

	/** Empties the commit input of each repository whose rebase ended, whatever its message became. */
	#clearRebased(repositories: readonly ScmRepositoryState[]): void {
		const rebasing = new Set<string>();
		for (const { summary } of this.#state.repositories) {
			if (summary.operation === 'rebase') rebasing.add(summary.repository);
		}
		for (const { summary } of repositories) {
			const { operation, repository, warm } = summary;
			if (warm && operation !== 'rebase' && rebasing.has(repository)) {
				this.input(repository).restart();
			}
		}
	}

	/**
	 * Reads what each repository's commit input starts with, at every status as VS Code does: while a
	 * rebase waits at a commit, that commit's message.
	 */
	#readTemplates(repositories: readonly ScmRepositoryState[]): void {
		this.#templateReads.keep(repositories.map(repositoryPath));
		for (const { summary } of repositories) {
			const { operation, repository, revision, warm } = summary;
			const signal = warm ? this.#templateReads.start(repository, revision) : null;
			if (signal === null) continue;
			void this.session.git.commitTemplate(repository, signal).then((result) => {
				if (signal.aborted || result.kind === 'error') return;
				const input = this.input(repository);
				// A rebase goes on with its commit's own message, whatever the input held.
				if (operation === 'rebase' && result.value.message !== input.start) {
					input.restart(result.value);
				} else input.follow(result.value);
			});
		}
	}

	#publish(state: SourceControlState): void {
		if (this.#disposed) return;
		this.#state = state;
		for (const listener of this.#listeners) listener();
	}
}
