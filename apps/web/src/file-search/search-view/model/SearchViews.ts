import type { FileRecordStorage, FileWorkspaceSession } from '../../../file-session';
import { searchBoxHistories, type SearchBoxTexts } from '../../model';
import type { FileSearchChangedFiles } from '../../text-search';
import { EMPTY_SEARCH_VIEW_BOXES } from './search-view-boxes';
import { forgetSearchViews, readSearchView, writeSearchView } from './search-view-storage';
import {
	SearchViewModel,
	type SearchViewMemory,
	type SearchViewModelOptions,
} from './SearchViewModel';

/** Workspaces whose boxes are remembered, least recently followed going. */
const REMEMBERED_WORKSPACES = 50;
/** How long the boxes stay as they are before this device saves them. */
const SAVE_DELAY = 500;

/** What a window's Search views take from it. */
export interface SearchViewsOptions extends Omit<
	SearchViewModelOptions,
	'changed' | 'changedFiles' | 'memory' | 'session'
> {
	/** The files Source Control lists changes of, for a session. */
	readonly changedFiles: (session: FileWorkspaceSession) => FileSearchChangedFiles;
	/** Where each Workspace's boxes and their histories persist; undefined for nowhere. */
	readonly storage: FileRecordStorage | undefined;
}

/**
 * A window's Search view: the model of the session the File Bar holds, whether or not the File Bar
 * shows. Another session starts another model, with what its Workspace's boxes held last in this
 * window, or else on this device, and the one before ends with what it runs.
 */
export class SearchViews {
	readonly #listeners = new Set<() => void>();
	readonly #memories = new Map<string, SearchViewMemory>();
	readonly #options: SearchViewsOptions;
	#current: SearchViewModel | null = null;
	#listed: ReadonlySet<string> = new Set();
	/** The current model's boxes wait to be saved. */
	#saving: ReturnType<typeof setTimeout> | null = null;

	constructor(options: SearchViewsOptions) {
		this.#options = options;
	}

	/** The followed session's model; null without one. */
	get current(): SearchViewModel | null {
		return this.#current;
	}

	/** Follows the session the File Bar holds from now on; null while it holds none. */
	follow(session: FileWorkspaceSession | null): void {
		const previous = this.#current;
		if ((previous?.session ?? null) === session) return;
		if (previous !== null) {
			this.#save();
			this.#remember(previous.session.workspaceId, previous.memory);
			previous.dispose();
		}
		const { changedFiles, fileOperations, openTexts } = this.#options;
		this.#current =
			session === null
				? null
				: new SearchViewModel({
						changed: () => this.#saveLater(),
						changedFiles: changedFiles(session),
						fileOperations,
						memory: this.#memories.get(session.workspaceId) ?? this.#stored(session.workspaceId),
						openTexts,
						session,
					});
		for (const listener of this.#listeners) listener();
	}

	/** Keeps what is remembered of the Workspaces the window lists, and forgets what was saved of others. */
	retain(workspaceIds: ReadonlySet<string>): void {
		const gone = new Set([...this.#listed].filter((workspaceId) => !workspaceIds.has(workspaceId)));
		this.#listed = new Set(workspaceIds);
		for (const workspaceId of this.#memories.keys()) {
			if (workspaceIds.has(workspaceId)) continue;
			this.#memories.delete(workspaceId);
			gone.add(workspaceId);
		}
		forgetSearchViews(this.#options.storage, [...gone]);
	}

	/** Calls `listener` as another session is followed; the returned function stops following. */
	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** What a Workspace's view opens with the first time in this window. */
	#stored(workspaceId: string): SearchViewMemory {
		const stored = readSearchView(this.#options.storage, workspaceId);
		return {
			boxes: stored?.boxes ?? EMPTY_SEARCH_VIEW_BOXES,
			dormant: stored !== null,
			histories: searchBoxHistories(stored?.texts, () => this.#saveLater()),
		};
	}

	#remember(workspaceId: string, memory: SearchViewMemory): void {
		this.#memories.delete(workspaceId);
		this.#memories.set(workspaceId, memory);
		for (const remembered of this.#memories.keys()) {
			if (this.#memories.size <= REMEMBERED_WORKSPACES) break;
			this.#memories.delete(remembered);
		}
	}

	#saveLater(): void {
		if (this.#saving !== null) clearTimeout(this.#saving);
		this.#saving = setTimeout(() => this.#save(), SAVE_DELAY);
	}

	/** Saves the current model's boxes, where they wait to be. */
	#save(): void {
		const model = this.#current;
		if (this.#saving === null || model === null) return;
		clearTimeout(this.#saving);
		this.#saving = null;
		const { excludes, includes, pattern, replace } = model.histories;
		const texts: SearchBoxTexts = {
			excludes: excludes.texts,
			includes: includes.texts,
			pattern: pattern.texts,
			replace: replace.texts,
		};
		writeSearchView(this.#options.storage, model.session.workspaceId, {
			boxes: model.boxes,
			texts,
		});
	}
}
