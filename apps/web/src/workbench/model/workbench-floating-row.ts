/** A view this Client alone holds in a floating window, such as a new file's text, as a Tab. */
export interface WorkbenchFloatingOwnView {
	readonly id: string;
	readonly pinned: boolean;
	readonly title: string;
}

/** The views this Client alone holds in a floating window. */
export interface WorkbenchFloatingOwnViews {
	/** The one that shows while they are in front; null for none. */
	readonly shownId: string | null;
	/** In their own order, which the window's row keeps, the pinned ones first. */
	readonly tabs: readonly WorkbenchFloatingOwnView[];
}

/**
 * Where the own views stand among the Area's Tabs in a floating window's row. The Area's Session
 * holds only its own Tabs, so this Client keeps the order of both together, for as long as it runs.
 */
export interface WorkbenchFloatingRowOrder {
	/** The Tabs the row held last, in its order. */
	readonly kept: readonly string[];
	/**
	 * The order of a change the Area's Session was asked for, which holds once the Area's Tabs stand in
	 * it; null while none is on its way.
	 */
	readonly proposed: readonly string[] | null;
}

/** A Tab as a row places it: the pinned ones come first, and a group's stand together. */
interface PlacedTab {
	readonly group: string | null;
	readonly id: string;
	readonly pinned: boolean;
}

export const NO_OWN_VIEWS: WorkbenchFloatingOwnViews = { shownId: null, tabs: [] };
export const NO_ROW_ORDER: WorkbenchFloatingRowOrder = { kept: [], proposed: null };

/** Which Tabs stand where, whatever they are called. */
export function arrangementOf(tabs: readonly PlacedTab[]): string {
	return JSON.stringify(tabs.map(({ group, id, pinned }) => [id, pinned, group]));
}

/** Whether the Area's Tabs stand in `order` as they do in their Area. */
function holdsArea(order: readonly string[], areaTabs: readonly PlacedTab[]): boolean {
	const ids = new Set(areaTabs.map(({ id }) => id));
	const inOrder = order.filter((id) => ids.has(id));
	return (
		inOrder.length === areaTabs.length && areaTabs.every(({ id }, index) => id === inOrder[index])
	);
}

/** The boundary after the Tab at `index`, or after its whole group. */
function boundaryAfter(tabs: readonly PlacedTab[], index: number): number {
	const group = tabs[index]?.group ?? null;
	let boundary = index + 1;
	while (group !== null && tabs[boundary]?.group === group) boundary += 1;
	return boundary;
}

/**
 * The boundary among the Area's Tabs that each own view stands at: after the one that `order` has
 * nearest before it. A view new to the order stands behind the own view before it, or at the end
 * where no view the order knows comes after it.
 */
function ownBoundaries(
	areaTabs: readonly PlacedTab[],
	ownIds: readonly string[],
	order: readonly string[],
): readonly number[] {
	const areaIndex = new Map(areaTabs.map(({ id }, index) => [id, index]));
	const known = new Map<string, number>();
	const own = new Set(ownIds);
	let boundary = 0;
	for (const id of order) {
		const index = areaIndex.get(id);
		if (index !== undefined) boundary = boundaryAfter(areaTabs, index);
		else if (own.has(id)) known.set(id, boundary);
	}
	const boundaries = ownIds.map((id) => known.get(id));
	const lastKnown = boundaries.map((at) => at !== undefined).lastIndexOf(true);
	let previous = boundaries.find((at) => at !== undefined) ?? 0;
	return boundaries.map((at, index) => {
		previous = index > lastKnown ? areaTabs.length : Math.max(previous, at ?? previous);
		return previous;
	});
}

/** The ids of the row's Tabs that are pinned, or of those that are not. */
function orderSegment(
	areaTabs: readonly PlacedTab[],
	ownViews: readonly WorkbenchFloatingOwnView[],
	order: readonly string[],
	pinned: boolean,
): readonly string[] {
	const inArea = areaTabs.filter((tab) => tab.pinned === pinned);
	const ownIds = ownViews.filter((view) => view.pinned === pinned).map(({ id }) => id);
	const boundaries = ownBoundaries(inArea, ownIds, order);
	const ownAt = (boundary: number) => ownIds.filter((_id, index) => boundaries[index] === boundary);
	return [...ownAt(0), ...inArea.flatMap(({ id }, index) => [id, ...ownAt(index + 1)])];
}

/**
 * The ids of a floating window's row in its order: its Area's Tabs as their Session orders them, and
 * the own views in their order among them, each behind the Tab it stood behind last and never inside
 * a group. New ones of either kind come last. The pinned of both lead.
 */
export function orderFloatingRow(
	areaTabs: readonly PlacedTab[],
	ownViews: readonly WorkbenchFloatingOwnView[],
	{ kept, proposed }: WorkbenchFloatingRowOrder,
): readonly string[] {
	const order = proposed !== null && holdsArea(proposed, areaTabs) ? proposed : kept;
	return [
		...orderSegment(areaTabs, ownViews, order, true),
		...orderSegment(areaTabs, ownViews, order, false),
	];
}

/** How many of the Area's Tabs stand before a boundary of the row. */
export function areaBoundaryAt(
	row: readonly PlacedTab[],
	ownIds: ReadonlySet<string>,
	boundary: number,
): number {
	return row.slice(0, boundary).filter(({ id }) => !ownIds.has(id)).length;
}

/**
 * The boundary of the row at which a Tab stands that joins its Area at the boundary `areaIndex`: right
 * before the Area's Tab after it, else at the end of the Tabs pinned as it is.
 */
export function rowBoundaryOf(
	row: readonly PlacedTab[],
	ownIds: ReadonlySet<string>,
	areaIndex: number,
	pinned: boolean,
): number {
	const next = row.filter(({ id }) => !ownIds.has(id))[areaIndex];
	if (next !== undefined && next.pinned === pinned) {
		return row.findIndex(({ id }) => id === next.id);
	}
	return pinned ? row.filter((tab) => tab.pinned).length : row.length;
}
