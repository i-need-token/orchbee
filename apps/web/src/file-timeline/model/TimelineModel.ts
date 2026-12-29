import { VirtualTreeModel } from '../../virtual-tree';
import { LOCAL_HISTORY_SOURCE_ID } from '../constants/timeline-sources';
import type {
	TimelineChange,
	TimelineFollowing,
	TimelineLoad,
	TimelinePage,
	TimelineSource,
	TimelineTarget,
} from '../types/timeline';
import { timelineRows, type TimelineRow } from './timeline-rows';
import { followedTimelineTarget, sameTimelineTarget } from './timeline-target';
import type { TimelineMemory } from './TimelineMemory';
import { TimelinePages } from './TimelinePages';

/** VS Code's `timeline.pageSize`, which the pane's height and 22px rows set. */
const PAGE_SIZE = 50;
/** VS Code's debounce of a refresh that may soon be joined by another source's items. */
const REFRESH_DELAY_MS = 500;

const ROOT = { key: '', kind: 'root' } as const;

export type TimelineTreeItem = TimelineRow | typeof ROOT;

/** What the section says in place of items. */
export type TimelineMessage =
	| 'all-filtered'
	| 'loading'
	| 'no-filtered'
	| 'no-information'
	| 'no-local-history'
	| 'no-target';

export interface TimelineState {
	/** The key of the row being renamed; null for none. */
	readonly editing: string | null;
	/** The sources the filter leaves out. */
	readonly excluded: ReadonlySet<string>;
	readonly loading: boolean;
	readonly message: TimelineMessage | null;
	readonly pinned: boolean;
	/** The sources that provide timelines now, which the filter lists. */
	readonly sources: readonly TimelineSource[];
	readonly target: TimelineTarget | null;
}

interface TimelineModelOptions {
	readonly excluded: ReadonlySet<string>;
	readonly memory: TimelineMemory;
}

interface TimelineRequest {
	readonly controller: AbortController;
	readonly limit: number;
	readonly load: TimelineLoad;
	/** Whether its answer takes the place of what the source has, which shows until then. */
	readonly renews: boolean;
}

/**
 * VS Code's timeline pane without its drawing: the timeline of the active tab's file, or of a pinned
 * target, merged from its sources page by page. A source whose items change loads them again, at
 * least as many as show, which stay until then; while the section hides, nothing loads, and what
 * changed meanwhile loads as it shows again. A timeline that was left shows again as it was, and
 * loads again behind that.
 */
export class TimelineModel {
	readonly tree: VirtualTreeModel<string, TimelineTreeItem>;
	/** The sources that provided timelines when last asked. */
	#available: ReadonlySet<string> = new Set();
	#count = 0;
	#disposed = false;
	#editing: string | null = null;
	#empty = true;
	#excluded: ReadonlySet<string>;
	#following: TimelineFollowing = { kind: 'none' };
	readonly #left: TimelineMemory['left'];
	readonly #listeners = new Set<() => void>();
	#maximum = PAGE_SIZE;
	readonly #memory: TimelineMemory;
	#message: TimelineMessage | null = null;
	readonly #pages = new Map<string, TimelinePages>();
	readonly #pending = new Map<string, TimelineRequest>();
	#pendingRefresh = false;
	#pinned: boolean;
	#refreshTimer: ReturnType<typeof setTimeout> | null = null;
	#rows: readonly TimelineRow[] = [];
	#shown = false;
	#sources: readonly TimelineSource[] = [];
	#state: TimelineState;
	#target: TimelineTarget | null;
	#unsubscribe: readonly (() => void)[] = [];

	constructor({ excluded, memory }: TimelineModelOptions) {
		this.#excluded = excluded;
		this.#left = memory.left;
		this.#memory = memory;
		this.#pinned = memory.pinned !== null;
		this.#target = memory.pinned;
		this.tree = new VirtualTreeModel<string, TimelineTreeItem>({
			input: ROOT,
			source: {
				children: (item) => (item.kind === 'root' ? this.#rows : []),
				hasChildren: (item) => item.kind === 'root',
				key: (item) => item.key,
			},
		});
		this.#state = this.#snapshot();
	}

	get state(): TimelineState {
		return this.#state;
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** The sources, whose titles and items are for one locale; others replace them all. */
	setSources(sources: readonly TimelineSource[]): void {
		if (this.#disposed) return;
		for (const unsubscribe of this.#unsubscribe) unsubscribe();
		this.#sources = sources;
		this.#unsubscribe = sources.map((source) =>
			source.subscribe((change) => this.#onChange(source, change)),
		);
		this.#available = this.#availableIds();
		this.#load(true);
		this.#refollow();
		this.#publish();
	}

	/** Whether the section shows its items, which loads them. */
	setShown(shown: boolean): void {
		if (this.#disposed || shown === this.#shown) return;
		this.#shown = shown;
		if (!shown) return;
		if (!this.#pinned) this.#refollow();
		else if (this.#pages.size > 0 || !this.#takeUp()) this.#fill();
		this.#refresh();
	}

	/** What the overlay's active tab is of now. */
	follow(following: TimelineFollowing): void {
		if (this.#disposed) return;
		this.#following = following;
		this.#refollow();
		this.#publish();
	}

	/** Pins the timeline shown. */
	pinCurrent(): void {
		if (this.#pinned) return;
		this.#pinned = true;
		this.#memory.pinned = this.#target;
		this.#publish();
	}

	/** Shows a target's timeline and pins it. */
	pin(target: TimelineTarget): void {
		this.#pinned = true;
		this.#memory.pinned = target;
		this.#setTarget(target);
		this.#publish();
	}

	/** Follows the active tab again. */
	unpin(): void {
		if (!this.#pinned) return;
		this.#pinned = false;
		this.#memory.pinned = null;
		this.#refollow();
		this.#publish();
	}

	/** Loads everything again, as the person asks. */
	reload(): void {
		this.#load(true);
		this.#publish();
	}

	/** Writes the relative times again, soon, as focus arrives. */
	refreshSoon(): void {
		this.#refreshTimer ??= setTimeout(() => this.#refresh(), REFRESH_DELAY_MS);
	}

	setExcluded(excluded: ReadonlySet<string>): void {
		this.#excluded = excluded;
		for (const id of excluded) this.#cancel(id);
		this.#refresh();
		const missing = [...this.#available].filter(
			(id) => !excluded.has(id) && !this.#pages.has(id) && !this.#pending.has(id),
		);
		if (missing.length > 0) this.#load(true, missing);
		this.#fill();
		this.#publish();
	}

	/** Loads what follows the rows, as its row comes into sight. */
	loadMore(): void {
		const last = this.#rows.at(-1);
		if (last?.kind !== 'more' || last.loading || this.#pending.size > 0) return;
		this.#setRows([...this.#rows.slice(0, -1), { ...last, loading: true }]);
		this.#maximum = this.#count + PAGE_SIZE;
		this.#load(false);
		this.#publish();
	}

	/** Names a row in place, or ends that with null. */
	edit(key: string | null): void {
		if (key === this.#editing) return;
		this.#editing = key;
		if (key === null && this.#pendingRefresh) this.#refresh();
		this.#publish();
	}

	/** Ends its subscriptions and loads, after which it ignores what it is told. */
	dispose(): void {
		if (!this.#disposed) this.#keep();
		this.#disposed = true;
		for (const unsubscribe of this.#unsubscribe) unsubscribe();
		this.#unsubscribe = [];
		this.#cancelAll();
		if (this.#refreshTimer !== null) clearTimeout(this.#refreshTimer);
		this.#refreshTimer = null;
		this.#listeners.clear();
		this.tree.dispose();
	}

	#availableIds(): ReadonlySet<string> {
		return new Set(this.#sources.filter((source) => source.available()).map(({ id }) => id));
	}

	#onChange(source: TimelineSource, change: TimelineChange): void {
		if (change.kind === 'availability') {
			this.#onAvailability();
			return;
		}
		const { resource } = change;
		const target = this.#target;
		if (resource !== null && (target?.kind !== 'file' || target.resource.key !== resource.key)) {
			return;
		}
		const pages = this.#pages.get(source.id);
		if (pages === undefined) {
			// What a request in flight read may be what changed.
			if (this.#shown && this.#pending.has(source.id)) this.#loadSource(source.id, true);
			return;
		}
		if (this.#shown) this.#reload(source.id, pages);
		else {
			this.#cancel(source.id);
			pages.stale = true;
		}
		this.#publish();
	}

	#onAvailability(): void {
		const before = this.#available;
		this.#available = this.#availableIds();
		const removed = [...before].filter((id) => !this.#available.has(id));
		const added = [...this.#available].filter((id) => !before.has(id));
		for (const id of removed) {
			this.#cancel(id);
			this.#pages.delete(id);
		}
		if (removed.length > 0) this.#refresh();
		if (this.#following.kind === 'none') this.#refollow();
		const missing = added.filter((id) => !this.#pending.has(id));
		if (missing.length > 0) this.#load(true, missing);
		this.#publish();
	}

	/** Shows the timeline of the active tab, unless one is pinned or the section hides. */
	#refollow(): void {
		if (this.#pinned || !this.#shown) return;
		const following = this.#following;
		if (following.kind === 'keep') {
			if (this.#target === null) this.#refresh();
			else this.#fill();
			return;
		}
		const workspace = this.#sources.some((source) => source.workspace && source.available());
		const target = followedTimelineTarget(following, workspace);
		if (target !== null && sameTimelineTarget(target, this.#target)) this.#fill();
		else this.#setTarget(target);
	}

	#setTarget(target: TimelineTarget | null): void {
		this.#keep();
		this.#target = target;
		this.#clear(true);
		if (!this.#shown || !this.#takeUp()) this.#load(true);
	}

	/** Keeps what was read of the target for the way back to it. */
	#keep(): void {
		if (this.#target === null || this.#count === 0) return;
		this.#left.keep(this.#target, {
			maximum: this.#maximum,
			pages: new Map(this.#pages),
			view: this.tree.viewState(),
		});
	}

	/**
	 * Shows what was read of the target as it was left, where the list was, and loads it again behind
	 * that; false where nothing was.
	 */
	#takeUp(): boolean {
		const left = this.#target === null ? null : this.#left.take(this.#target);
		if (left === null) return false;
		for (const [id, pages] of left.pages) {
			if (!this.#available.has(id)) continue;
			pages.stale = true;
			this.#pages.set(id, pages);
		}
		this.#maximum = left.maximum;
		this.#fill();
		this.#refresh();
		void this.tree.restoreViewState(left.view);
		return true;
	}

	/** Loads the sources whose items are missing or stale. */
	#fill(): void {
		if (!this.#shown || this.#target === null) return;
		for (const id of this.#available) {
			const pages = this.#pages.get(id);
			if (pages === undefined) {
				if (!this.#pending.has(id)) this.#loadSource(id, true);
			} else if (pages.stale) this.#reload(id, pages);
		}
		this.#publish();
	}

	#clear(cancelPending: boolean): void {
		this.#count = 0;
		this.#maximum = PAGE_SIZE;
		this.#pages.clear();
		if (!cancelPending) return;
		this.#cancelAll();
		if (this.#shown) return;
		this.#setRows([]);
		this.#empty = true;
	}

	#load(reset: boolean, ids?: readonly string[]): void {
		if (ids === undefined) {
			if (reset) this.#clear(true);
			if (this.#empty && this.#target !== null) this.#message = 'loading';
		}
		if (this.#target === null) {
			this.#clear(false);
			this.#refresh();
			return;
		}
		if (!this.#shown) return;
		let requested = false;
		for (const id of ids ?? this.#available) requested = this.#loadSource(id, reset) || requested;
		if (!requested) this.#refresh();
		else if (this.#empty) this.#message = 'loading';
	}

	/** Asks a source for its next items, or with `reset` its first ones; false where it has none. */
	#loadSource(id: string, reset: boolean, limit = PAGE_SIZE): boolean {
		const source = this.#sources.find((each) => each.id === id);
		const target = this.#target;
		if (source === undefined || target === null) return false;
		if (!this.#available.has(id) || this.#excluded.has(id)) return false;
		const pages = this.#pages.get(id);
		if (!reset && pages !== undefined && pages.items.length > 0 && pages.next === null)
			return false;
		const pending = this.#pending.get(id);
		const next = reset ? null : (pending?.load ?? pages?.next ?? null);
		const load = next ?? source.load(target);
		if (load === null) return false;
		this.#cancel(id);
		const asked = pending?.limit ?? 0;
		const request: TimelineRequest = {
			controller: new AbortController(),
			// What the request before was to add comes too, or as much as it was to bring again.
			limit: pending?.renews === true ? Math.max(limit, asked) : limit + asked,
			load,
			renews: reset && pages !== undefined,
		};
		this.#pending.set(id, request);
		void this.#run(id, request);
		return true;
	}

	/**
	 * Asks a source for its first items again, at least as many as it has shown, which stay until the
	 * answer takes their place.
	 */
	#reload(id: string, pages: TimelinePages): void {
		pages.stale = !this.#loadSource(id, true, Math.max(pages.items.length, PAGE_SIZE));
	}

	#cancel(id: string): void {
		const pending = this.#pending.get(id);
		if (pending === undefined) return;
		pending.controller.abort();
		this.#pending.delete(id);
		const pages = this.#pages.get(id);
		if (pending.renews && pages !== undefined) pages.stale = true;
	}

	#cancelAll(): void {
		for (const { controller } of this.#pending.values()) controller.abort();
		this.#pending.clear();
	}

	async #run(id: string, request: TimelineRequest): Promise<void> {
		let page: TimelinePage | null = null;
		try {
			page = await request.load(request.limit, request.controller.signal);
		} catch {
			// What fails to load leaves the source without items.
		}
		if (this.#pending.get(id) !== request) return;
		this.#pending.delete(id);
		if (page === null) {
			// What it had before a change goes, and nothing shows as loading any more.
			if (request.renews) this.#pages.delete(id);
			this.#pendingRefresh = true;
			if (this.#pending.size === 0) this.#refresh();
			this.#publish();
			return;
		}
		const pages = request.renews ? undefined : this.#pages.get(id);
		if (pages === undefined) this.#pages.set(id, new TimelinePages(page));
		const updated = pages === undefined || pages.add(page);
		if (updated) this.#pendingRefresh = true;
		// With items in sight, another source's are awaited a little.
		if (updated && this.#count > 0 && this.#pending.size > 0) this.refreshSoon();
		else if (updated || this.#pending.size === 0) this.#refresh();
		this.#publish();
	}

	/** Shows what has loaded, unless the section hides or a row holds a name being typed. */
	#refresh(): void {
		if (this.#refreshTimer !== null) clearTimeout(this.#refreshTimer);
		this.#refreshTimer = null;
		if (!this.#shown) return;
		if (this.#editing !== null) {
			this.#pendingRefresh = true;
			return;
		}
		const { count, rows } = timelineRows({
			excluded: this.#excluded,
			loading: [...this.#pending.values()].some(({ renews }) => !renews),
			maximum: this.#maximum,
			now: Date.now(),
			pages: this.#target === null ? new Map() : this.#pages,
		});
		this.#count = count;
		this.#empty = count === 0;
		this.#message = this.#empty ? this.#emptyMessage() : null;
		this.#pendingRefresh = false;
		this.#setRows(rows);
		this.#publish();
	}

	#setRows(rows: readonly TimelineRow[]): void {
		this.#rows = rows;
		void this.tree.refresh(null);
	}

	#emptyMessage(): TimelineMessage {
		if (this.#target === null) return 'no-target';
		if (this.#pending.size > 0) return 'loading';
		const excluded = this.#excluded;
		if ([...this.#available].every((id) => excluded.has(id))) return 'all-filtered';
		if (this.#target.kind !== 'workspace' && !excluded.has(LOCAL_HISTORY_SOURCE_ID)) {
			return 'no-local-history';
		}
		return excluded.size > 0 ? 'no-filtered' : 'no-information';
	}

	#snapshot(): TimelineState {
		return {
			editing: this.#editing,
			excluded: this.#excluded,
			loading: this.#pending.size > 0,
			message: this.#message,
			pinned: this.#pinned,
			sources: this.#sources.filter(({ id }) => this.#available.has(id)),
			target: this.#target,
		};
	}

	#publish(): void {
		this.#state = this.#snapshot();
		for (const listener of this.#listeners) listener();
	}
}
