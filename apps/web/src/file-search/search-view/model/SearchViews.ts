import type { FileWorkspaceSession } from '../../../file-session';
import { EMPTY_SEARCH_VIEW_BOXES, type SearchViewBoxes } from './search-view-boxes';
import { SearchViewModel, type SearchViewModelOptions } from './SearchViewModel';

/** Workspaces whose boxes are remembered, least recently followed going. */
const REMEMBERED_WORKSPACES = 50;

/** What a window's Search views take from it. */
export type SearchViewsOptions = Omit<SearchViewModelOptions, 'boxes' | 'session'>;

/**
 * A window's Search view: the model of the session the File Bar holds, whether or not the File Bar
 * shows. Another session starts another model, with what its Workspace's boxes held last, and the
 * one before ends with what it runs.
 */
export class SearchViews {
	readonly #boxes = new Map<string, SearchViewBoxes>();
	readonly #listeners = new Set<() => void>();
	readonly #options: SearchViewsOptions;
	#current: SearchViewModel | null = null;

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
			this.#remember(previous.session.workspaceId, previous.boxes);
			previous.dispose();
		}
		this.#current =
			session === null
				? null
				: new SearchViewModel({
						...this.#options,
						boxes: this.#boxes.get(session.workspaceId) ?? EMPTY_SEARCH_VIEW_BOXES,
						session,
					});
		for (const listener of this.#listeners) listener();
	}

	/** Calls `listener` as another session is followed; the returned function stops following. */
	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	#remember(workspaceId: string, boxes: SearchViewBoxes): void {
		this.#boxes.delete(workspaceId);
		this.#boxes.set(workspaceId, boxes);
		for (const remembered of this.#boxes.keys()) {
			if (this.#boxes.size <= REMEMBERED_WORKSPACES) break;
			this.#boxes.delete(remembered);
		}
	}
}
