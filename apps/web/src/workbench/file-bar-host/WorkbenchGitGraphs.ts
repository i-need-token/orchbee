import type { IntlShape } from '@orchbee/i18n';

import type { FileOverlayGitGraphView } from '../../file-overlay';
import type { GitGraphHost, OpenGitGraph } from '../../git-graph';
import type { GitGraphAim } from '../../git-graph-actions';
import type { WorkbenchLayoutStorage } from '../../workbench-layout-storage';

/** The graphs' code, which a window that never shows one never evaluates. */
const loadGitGraph = () => import('../../git-graph');

type GitGraphChunk = Awaited<ReturnType<typeof loadGitGraph>>;

/** How many graphs that no tab shows any more stay for the way back, and how much they may hold. */
const LEFT_GRAPHS = 3;
const LEFT_BYTES = 32 * 1024 * 1024;

/** A tab that shows a graph, in the Workspace it belongs to. */
export interface WorkbenchGitGraphPlace extends Pick<
	FileOverlayGitGraphView,
	'repository' | 'tab'
> {
	/** The machine that has the repository, by its id; a Workspace's own changes as it moves. */
	readonly machine: string;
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
	/** Tells the person that the graphs' code did not load. */
	readonly onLoadFailed: () => void;
	/** Where the device keeps how graphs are shown; absent where it keeps nothing. */
	readonly storage: () => WorkbenchLayoutStorage | undefined;
	/** Whether a Workspace still has a tab. */
	readonly tabStands: (workspaceId: string, tabId: string) => boolean;
	readonly workspaceStands: (workspaceId: string) => boolean;
}

interface HeldGraph {
	readonly graph: OpenGitGraph;
	/** When its tab closed or went on to another repository, counted up; null while one shows it. */
	left: number | null;
	readonly machine: string;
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

/**
 * The graphs open in the window's Workspaces, each kept as it is for as long as its tab is, shown or
 * not. The last few whose tabs closed or went on to another repository stay for the way back.
 */
export class WorkbenchGitGraphs {
	/** What graphs that are still to open go to, by the keys of their repositories. */
	readonly #aims = new Map<string, GitGraphAim>();
	#chunk: GitGraphChunk | null = null;
	readonly #graphs = new Map<string, HeldGraph>();
	#left = 0;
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

	/** A tab's graph; null until it was opened, and again once its repository is another machine's. */
	of({
		machine,
		tab,
		workspaceId,
	}: Pick<WorkbenchGitGraphPlace, 'machine' | 'tab' | 'workspaceId'>): OpenGitGraph | null {
		const held = this.#graphs.get(heldKey(workspaceId, tab.id));
		return held?.machine === machine ? held.graph : null;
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
		const { machine, repository, tab, workspaceId } = place;
		const key = heldKey(workspaceId, tab.id);
		const held = this.#graphs.get(key);
		if (this.#chunk === null || held?.machine === machine) return;
		held?.graph.dispose();
		const { hostOf, intl, storage } = this.#options;
		const graph = new this.#chunk.OpenGitGraph({
			host: hostOf(place),
			intl,
			machine,
			repository,
			storage: storage(),
		});
		const shows = repositoryKey({ machine, repository, workspaceId });
		this.#graphs.set(key, { graph, left: null, machine, shows, tabId: tab.id, workspaceId });
		const aim = this.#aims.get(shows);
		if (aim !== undefined) {
			this.#aims.delete(shows);
			graph.goTo(aim);
		}
		this.#notify();
	}

	/** Lets go of the graphs that no tab shows any more, but for the last few of them. */
	prune(): void {
		const { tabStands, workspaceStands } = this.#options;
		const left: { readonly held: HeldGraph; readonly key: string; readonly when: number }[] = [];
		for (const [key, held] of this.#graphs) {
			if (tabStands(held.workspaceId, held.tabId)) {
				held.left = null;
				continue;
			}
			if (held.left === null) {
				this.#left += 1;
				held.left = this.#left;
			}
			left.push({ held, key, when: held.left });
		}
		left.sort((one, other) => other.when - one.when);
		let bytes = 0;
		for (const [place, { held, key }] of left.entries()) {
			bytes += held.graph.model.weight;
			const stays = place < LEFT_GRAPHS && bytes <= LEFT_BYTES && workspaceStands(held.workspaceId);
			if (stays) continue;
			this.#graphs.delete(key);
			held.graph.dispose();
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
