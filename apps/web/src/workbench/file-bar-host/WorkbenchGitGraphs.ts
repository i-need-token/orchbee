import type { IntlShape } from '@orchbee/i18n';

import type { FileOverlayGitGraphView } from '../../file-overlay';
import type { GitGraphHost, OpenGitGraph } from '../../git-graph';
import type { GitGraphAim } from '../../git-graph-actions';
import type { WorkbenchLayoutStorage } from '../../workbench-layout-storage';

/** The graphs' code, which a window that never shows one never evaluates. */
const loadGitGraph = () => import('../../git-graph');

type GitGraphChunk = Awaited<ReturnType<typeof loadGitGraph>>;

/** A tab that shows a graph, in the Workspace it belongs to. */
export interface WorkbenchGitGraphPlace extends Pick<
	FileOverlayGitGraphView,
	'repository' | 'tab'
> {
	readonly workspaceId: string;
}

/** A repository whose graph a Workspace can open. */
export interface WorkbenchGitGraphRepository {
	readonly machine: string;
	readonly repository: string;
	readonly workspaceId: string;
}

interface WorkbenchGitGraphsOptions {
	readonly hostOf: (place: WorkbenchGitGraphPlace) => GitGraphHost;
	readonly intl: () => IntlShape;
	/** The machine that holds a Workspace's files, by its id. */
	readonly machineOf: (workspaceId: string) => string;
	/** Tells the person that the graphs' code did not load. */
	readonly onLoadFailed: () => void;
	/** Where the device keeps how graphs are shown; absent where it keeps nothing. */
	readonly storage: () => WorkbenchLayoutStorage | undefined;
	/** Whether a Workspace still has a tab. */
	readonly tabStands: (workspaceId: string, tabId: string) => boolean;
}

interface HeldGraph {
	readonly graph: OpenGitGraph;
	/** The key of its repository. */
	readonly shows: string;
	readonly tabId: string;
	readonly workspaceId: string;
}

function heldKey(workspaceId: string, tabId: string): string {
	return JSON.stringify([workspaceId, tabId]);
}

function repositoryKey({ machine, repository, workspaceId }: WorkbenchGitGraphRepository): string {
	return JSON.stringify([workspaceId, machine, repository]);
}

/** The graphs open in the window's Workspaces, each kept for as long as its tab is, shown or not. */
export class WorkbenchGitGraphs {
	/** What graphs that are still to open go to, by the keys of their repositories. */
	readonly #aims = new Map<string, GitGraphAim>();
	#chunk: GitGraphChunk | null = null;
	readonly #graphs = new Map<string, HeldGraph>();
	readonly #listeners = new Set<() => void>();
	#loading = false;
	readonly #options: WorkbenchGitGraphsOptions;

	constructor(options: WorkbenchGitGraphsOptions) {
		this.#options = options;
	}

	/** The graphs' code; null until it has loaded. */
	readonly chunk = (): GitGraphChunk | null => this.#chunk;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	/** Loads the graphs' code, again after it failed. */
	load(): void {
		if (this.#chunk !== null || this.#loading) return;
		this.#loading = true;
		void loadGitGraph()
			.then(
				(chunk) => {
					this.#chunk = chunk;
					this.#notify();
				},
				() => this.#options.onLoadFailed(),
			)
			.finally(() => {
				this.#loading = false;
			});
	}

	/** A tab's graph; null until it was opened. */
	of({
		tab,
		workspaceId,
	}: Pick<WorkbenchGitGraphPlace, 'tab' | 'workspaceId'>): OpenGitGraph | null {
		return this.#graphs.get(heldKey(workspaceId, tab.id))?.graph ?? null;
	}

	/** Has a repository's graph go to something, at once or as soon as its tab shows it. */
	goTo(place: WorkbenchGitGraphRepository, aim: GitGraphAim): void {
		const shows = repositoryKey(place);
		const held = [...this.#graphs.values()].find((each) => each.shows === shows);
		if (held === undefined) this.#aims.set(shows, aim);
		else held.graph.goTo(aim);
	}

	/** Opens a tab's graph, where the code has loaded and it is not open yet. */
	open(place: WorkbenchGitGraphPlace): void {
		const { repository, tab, workspaceId } = place;
		const key = heldKey(workspaceId, tab.id);
		if (this.#chunk === null || this.#graphs.has(key)) return;
		const { hostOf, intl, machineOf, storage } = this.#options;
		const machine = tab.machine ?? machineOf(workspaceId);
		const graph = new this.#chunk.OpenGitGraph({
			host: hostOf(place),
			intl,
			machine,
			repository,
			storage: storage(),
		});
		const shows = repositoryKey({ machine, repository, workspaceId });
		this.#graphs.set(key, { graph, shows, tabId: tab.id, workspaceId });
		const aim = this.#aims.get(shows);
		if (aim !== undefined) {
			this.#aims.delete(shows);
			graph.goTo(aim);
		}
		this.#notify();
	}

	/** Lets go of the graphs whose tabs closed. */
	prune(): void {
		for (const [key, { graph, tabId, workspaceId }] of this.#graphs) {
			if (this.#options.tabStands(workspaceId, tabId)) continue;
			this.#graphs.delete(key);
			graph.dispose();
		}
	}

	dispose(): void {
		for (const { graph } of this.#graphs.values()) graph.dispose();
		this.#graphs.clear();
	}

	#notify(): void {
		for (const listener of this.#listeners) listener();
	}
}
