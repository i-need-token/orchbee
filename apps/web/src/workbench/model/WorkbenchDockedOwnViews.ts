import {
	NO_OWN_VIEWS,
	NO_ROW_ORDER,
	sameRowIds,
	sameRowOwnViews,
	type WorkbenchOwnViewRowSource,
	type WorkbenchOwnViewRowState,
	type WorkbenchRowOwnView,
} from './workbench-own-view-row';

/** A view this Client alone holds in the row of a docked Area, as the list it comes from names it. */
export interface WorkbenchDockedOwnView {
	/** The docked Area whose row holds it, by its terminal context. */
	readonly areaId: string;
	readonly id: string;
	readonly title: string;
}

/** A docked Area's row, with what was in front in it, the latest first: null for a Tab of the Area. */
interface DockedRow extends WorkbenchOwnViewRowState {
	readonly areaId: string;
	readonly recent: readonly (string | null)[];
}

const NO_ROWS: ReadonlyMap<string, DockedRow> = new Map();

function blankRow(areaId: string): DockedRow {
	return { areaId, front: 'area', ownViews: NO_OWN_VIEWS, recent: [], rowOrder: NO_ROW_ORDER };
}

function sameRow(first: DockedRow, second: DockedRow): boolean {
	return (
		first.front === second.front &&
		sameRowOwnViews(first.ownViews, second.ownViews) &&
		sameRowIds(first.rowOrder.kept, second.rowOrder.kept) &&
		sameRowIds(first.rowOrder.proposed, second.rowOrder.proposed)
	);
}

/** The row with what is in front in it now first among what was. */
function withFront(row: DockedRow): DockedRow {
	const inFront = row.front === 'area' ? null : row.ownViews.shownId;
	return { ...row, recent: [inFront, ...row.recent.filter((each) => each !== inFront)] };
}

/**
 * The row as it calls its views once they are `held`: one that takes the place of another, as the
 * file a new one was saved as does, is that view.
 */
function renamed(row: DockedRow, held: readonly WorkbenchDockedOwnView[]): DockedRow {
	const { ownViews, recent, rowOrder } = row;
	const now = new Set(held.map(({ id }) => id));
	const known = new Set(ownViews.tabs.map(({ id }) => id));
	const gone = ownViews.tabs.filter(({ id }) => !now.has(id));
	const come = held.filter(({ id }) => !known.has(id));
	const from = gone[0]?.id;
	const to = come[0]?.id;
	if (from === undefined || to === undefined || gone.length > 1 || come.length > 1) return row;
	const nameNow = <Id extends string | null>(id: Id): Id | string => (id === from ? to : id);
	return {
		...row,
		ownViews: {
			shownId: nameNow(ownViews.shownId),
			tabs: ownViews.tabs.map((tab) => (tab.id === from ? { ...tab, id: to } : tab)),
		},
		recent: recent.map(nameNow),
		rowOrder: {
			kept: rowOrder.kept.map(nameNow),
			proposed: rowOrder.proposed?.map(nameNow) ?? null,
		},
	};
}

/**
 * The row once it holds the views `held`: those it had keep their order and their pins, one that
 * joins stands last and comes in front, and one that leaves in front gives way to what was in front
 * before it, be that a Tab of the Area.
 */
function followed(before: DockedRow, held: readonly WorkbenchDockedOwnView[]): DockedRow {
	const row = renamed(before, held);
	const titles = new Map(held.map(({ id, title }) => [id, title]));
	const known = new Set(row.ownViews.tabs.map(({ id }) => id));
	const kept = row.ownViews.tabs.flatMap((tab): WorkbenchRowOwnView[] => {
		const title = titles.get(tab.id);
		return title === undefined ? [] : [{ ...tab, title }];
	});
	const joined = held
		.filter(({ id }) => !known.has(id))
		.map(({ id, title }): WorkbenchRowOwnView => ({ id, pinned: false, title }));
	const tabs = [...kept, ...joined];
	const last = joined.at(-1);
	if (last !== undefined)
		return { ...row, front: 'own-views', ownViews: { shownId: last.id, tabs } };
	const { shownId } = row.ownViews;
	if (shownId === null || titles.has(shownId)) return { ...row, ownViews: { shownId, tabs } };
	const earlier = row.recent.find((each) => each === null || titles.has(each)) ?? null;
	return {
		...row,
		front: earlier === null ? 'area' : row.front,
		ownViews: { shownId: earlier, tabs },
	};
}

/**
 * The views this Client alone holds in the rows of docked Areas of Tabs, such as a new file made from
 * a row's menu: which stand in each row and where among its Area's Tabs, which of them are pinned, and
 * whether one of them or a Tab of the Area is in front. The list they come from says which there are
 * and what they are called; the rows keep the rest, for as long as this Client runs. A view that joins
 * a row comes in front in it, and one that leaves in front gives way to what was in front before it.
 */
export class WorkbenchDockedOwnViews {
	private readonly listeners = new Set<() => void>();
	private rows: ReadonlyMap<string, DockedRow> = NO_ROWS;
	private readonly sources = new Map<string, WorkbenchOwnViewRowSource>();

	/** The rows that hold views, by their Areas. */
	public readonly getSnapshot = (): ReadonlyMap<string, WorkbenchOwnViewRowState> => this.rows;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	/** An Area's row where it holds views; null for a row of the Area's Tabs alone. */
	public readonly of = (areaId: string): WorkbenchOwnViewRowState | null =>
		this.rows.get(areaId) ?? null;

	/** The view in front in an Area's row; null where a Tab of the Area is. */
	public readonly shownIn = (areaId: string): string | null => {
		const row = this.rows.get(areaId);
		return row === undefined || row.front === 'area' ? null : row.ownViews.shownId;
	};

	/** The Area whose row holds a view; null for one that no docked row holds. */
	public readonly holderOf = (tabId: string): string | null => {
		for (const [areaId, { ownViews }] of this.rows) {
			if (ownViews.tabs.some(({ id }) => id === tabId)) return areaId;
		}
		return null;
	};

	/** Follows which views the docked rows hold and what they are called. */
	public readonly follow = (views: readonly WorkbenchDockedOwnView[]): void => {
		const held = new Map<string, WorkbenchDockedOwnView[]>();
		for (const view of views) held.set(view.areaId, [...(held.get(view.areaId) ?? []), view]);
		let changed = held.size !== this.rows.size;
		const rows = new Map<string, DockedRow>();
		for (const [areaId, inRow] of held) {
			const before = this.rows.get(areaId);
			const row = followed(before ?? blankRow(areaId), inRow);
			if (before !== undefined && sameRow(before, row)) {
				rows.set(areaId, before);
				continue;
			}
			rows.set(areaId, withFront(row));
			changed = true;
		}
		if (!changed) return;
		this.rows = rows;
		this.notify();
	};

	/** Puts an Area's Tabs in front of the views in its row. */
	public readonly showArea = (areaId: string): void => {
		this.change(areaId, (row) => ({ ...row, front: 'area' }));
	};

	/** Puts a view in front in the row that holds it. */
	public readonly showView = (tabId: string): void => {
		const areaId = this.holderOf(tabId);
		if (areaId === null) return;
		this.change(areaId, (row) => ({
			...row,
			front: 'own-views',
			ownViews: { ...row.ownViews, shownId: tabId },
		}));
	};

	/** An Area's row as the one row of its Tabs keeps it, the same for as long as the Area is there. */
	public readonly rowOf = (areaId: string): WorkbenchOwnViewRowSource => {
		const held = this.sources.get(areaId);
		if (held !== undefined) return held;
		const blank = blankRow(areaId);
		const source: WorkbenchOwnViewRowSource = {
			keepOrder: (ids) => {
				this.change(areaId, (row) => ({ ...row, rowOrder: { kept: ids, proposed: null } }));
			},
			own: {
				order: (ids) => {
					this.change(areaId, (row) => {
						const place = (id: string): number => {
							const index = ids.indexOf(id);
							return index < 0 ? ids.length : index;
						};
						const tabs = [...row.ownViews.tabs].sort(
							(first, second) => place(first.id) - place(second.id),
						);
						return { ...row, ownViews: { ...row.ownViews, tabs } };
					});
				},
				pin: (ids, pinned) => {
					this.change(areaId, (row) => ({
						...row,
						ownViews: {
							...row.ownViews,
							tabs: row.ownViews.tabs.map((tab) =>
								ids.includes(tab.id) ? { ...tab, pinned } : tab,
							),
						},
					}));
				},
			},
			proposeOrder: (ids) => {
				this.change(areaId, (row) => ({ ...row, rowOrder: { ...row.rowOrder, proposed: ids } }));
			},
			read: () => this.rows.get(areaId) ?? blank,
			showArea: () => {
				this.showArea(areaId);
			},
			subscribe: this.subscribe,
		};
		this.sources.set(areaId, source);
		return source;
	};

	/** Forgets the rows of Areas that are gone, whose views the list they come from places anew. */
	public readonly retain = (areaIds: ReadonlySet<string>): void => {
		for (const areaId of this.sources.keys()) {
			if (!areaIds.has(areaId)) this.sources.delete(areaId);
		}
	};

	/** Changes the row of an Area that holds views. */
	private change(areaId: string, change: (row: DockedRow) => DockedRow): void {
		const before = this.rows.get(areaId);
		if (before === undefined) return;
		const row = change(before);
		if (sameRow(before, row)) return;
		this.rows = new Map(this.rows).set(areaId, withFront(row));
		this.notify();
	}

	private notify(): void {
		for (const listener of this.listeners) listener();
	}
}
