import type { FileRecordStorage, FileRoot, FileWorkspaceSession } from '../../../file-session';
import { sameFileRoot, searchBoxHistories, type SearchBoxTexts } from '../../model';
import type { FileSearchChangedFiles } from '../../text-search';
import { EMPTY_SEARCH_VIEW_BOXES, type SearchViewBoxes } from './search-view-boxes';
import { forgetSearchViews, readSearchView, writeSearchView } from './search-view-storage';
import {
	SearchViewModel,
	type SearchViewMemory,
	type SearchViewModelOptions,
} from './SearchViewModel';

/** Workspaces whose boxes are remembered, least recently followed going. */
const REMEMBERED_WORKSPACES = 50;
/** Views that stay with their results while the window follows others, the one left longest ago going. */
const KEPT_VIEWS = 8;
/** Results those may hold together; a view with more searches again as it comes back. */
const KEPT_RESULTS = 10_000;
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

/** A session's files in one place; others stand for them once they are found in another. */
interface SearchViewFiles {
	/** Their root as it was last told; null before the first. */
	readonly root: () => FileRoot | null;
}

/** A view at rest, and the files it is of. */
interface LeftView {
	readonly files: SearchViewFiles;
	readonly model: SearchViewModel;
}

function sameBoxes(one: SearchViewBoxes, other: SearchViewBoxes | undefined): boolean {
	return (
		one.detailsShown === other?.detailsShown &&
		one.input === other.input &&
		one.layout === other.layout &&
		one.replace === other.replace
	);
}

/**
 * A window's Search view: the model of the session the File Bar holds, whether or not the File Bar
 * shows. Another session starts another model, with what its Workspace's boxes held last in this
 * window, or else on this device. The one before rests with its results and comes back with them,
 * unless its files are in another place by then or its Workspace's boxes hold something else.
 */
export class SearchViews {
	/** By the session, the one left longest ago first. */
	readonly #left = new Map<FileWorkspaceSession, LeftView>();
	readonly #listeners = new Set<() => void>();
	readonly #memories = new Map<string, SearchViewMemory>();
	readonly #options: SearchViewsOptions;
	#current: SearchViewModel | null = null;
	/** The files the current view is of; null until they are known. */
	#files: SearchViewFiles | null = null;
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

	/**
	 * Follows the session the File Bar holds from now on; null while it holds none. `files` are the
	 * session's, null while nothing says that they are where they were.
	 */
	follow(session: FileWorkspaceSession | null, files: SearchViewFiles | null): void {
		const previous = this.#current;
		const same = (previous?.session ?? null) === session;
		if (same && (files === null || this.#files === null || files === this.#files)) {
			this.#files ??= files;
			return;
		}
		if (previous !== null) {
			this.#save();
			this.#remember(previous.session.workspaceId, previous.memory);
			if (same || this.#files === null) previous.dispose();
			else this.#leave(previous, this.#files);
		}
		this.#files = files;
		this.#current =
			session === null ? null : (this.#comeBack(session, files) ?? this.#open(session));
		for (const listener of this.#listeners) listener();
	}

	/** Ends every view, as the window goes or its files come from elsewhere. */
	clear(): void {
		this.follow(null, null);
		for (const { model } of this.#left.values()) model.dispose();
		this.#left.clear();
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
		for (const [session, { model }] of this.#left) {
			if (workspaceIds.has(session.workspaceId)) continue;
			this.#left.delete(session);
			model.dispose();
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

	#open(session: FileWorkspaceSession): SearchViewModel {
		const { changedFiles, fileOperations, openTexts } = this.#options;
		return new SearchViewModel({
			changed: () => this.#saveLater(),
			changedFiles: changedFiles(session),
			fileOperations,
			memory: this.#memories.get(session.workspaceId) ?? this.#stored(session.workspaceId),
			openTexts,
			session,
		});
	}

	/** Has a view rest, and ends those past the bounds. */
	#leave(model: SearchViewModel, files: SearchViewFiles): void {
		model.rest();
		this.#left.set(model.session, { files, model });
		let views = 0;
		let results = 0;
		for (const [session, left] of [...this.#left].reverse()) {
			const { resultCount } = left.model.search.state;
			if (views < KEPT_VIEWS && results + resultCount <= KEPT_RESULTS) {
				views += 1;
				results += resultCount;
				continue;
			}
			this.#left.delete(session);
			left.model.dispose();
		}
	}

	/** Wakes the view left over a session's files; null where nothing of them stayed. */
	#comeBack(session: FileWorkspaceSession, files: SearchViewFiles | null): SearchViewModel | null {
		const left = this.#left.get(session);
		if (left === undefined) return null;
		this.#left.delete(session);
		const { model } = left;
		const { root } = model.search;
		const stands =
			(files === null || files === left.files) &&
			root !== null &&
			sameFileRoot(left.files.root(), root);
		if (!stands || !sameBoxes(model.boxes, this.#memories.get(session.workspaceId)?.boxes)) {
			model.dispose();
			return null;
		}
		this.#files = left.files;
		model.wake();
		return model;
	}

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
