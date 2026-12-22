import {
	listDockedAreaContexts,
	type WorkbenchDockedArea,
	type WorkbenchWorkspace,
} from '../../project-workspace';
import type { PanelFocusDirection } from '../components/workbench-panel-workspace/model/resolveDirectionalPanelFocus';
import type { WorkbenchAreaDestination } from '../types/workbench-authority';
import type { WorkbenchLayoutStop } from './resolveWorkbenchAreaFocusTarget';

type WorkbenchDockedSplit = Extract<WorkbenchDockedArea, { readonly kind: 'split' }>;

/** One Area of a layout: an Area of Tabs or the File Bar. */
type WorkbenchDockedLeaf = Exclude<WorkbenchDockedArea, { readonly kind: 'split' }>;

/** A side of a docked Area, where another one moves beside it. */
type WorkbenchDockedSide = 'above' | 'below' | 'left' | 'right';

const DOCKED_SIDES: readonly WorkbenchDockedSide[] = ['right', 'below', 'left', 'above'];

/** Names the split of a Workspace the authority lays out in no Areas, which no command reaches. */
const IMPLICIT_SPLIT_ID = 'implicit';

/** Which edges of the layout a docked Area reaches. */
export interface WorkbenchDockedAreaPlace {
	/** The layout's end, where the File Bar button and a desktop window's caption buttons stand. */
	readonly end: boolean;
	/** The layout's start, where the sidebar button stands while the sidebar is not docked. */
	readonly start: boolean;
	/** The window's top, where the Area's top row is part of the window's title bar. */
	readonly top: boolean;
}

/** The whole layout reaches every edge. */
const WORKBENCH_LAYOUT_PLACE: WorkbenchDockedAreaPlace = {
	end: true,
	start: true,
	top: true,
};

/** The layout of a Workspace without one of its own: its Area of Tabs with the File Bar on its right. */
export function implicitWorkbenchDockedLayout(terminalContextId: string): WorkbenchDockedArea {
	return {
		first: { kind: 'tabs', terminalContextId },
		kind: 'split',
		orientation: 'horizontal',
		ratio: 0.5,
		second: { kind: 'file-bar' },
		splitId: IMPLICIT_SPLIT_ID,
	};
}

/** A Workspace's docked layout, or the implicit one where the authority lays it out in no Areas. */
export function readWorkbenchDockedLayout(workspace: WorkbenchWorkspace): WorkbenchDockedArea {
	return workspace.layout ?? implicitWorkbenchDockedLayout(workspace.terminalContextId);
}

/**
 * A Workspace's docked layout in its order, first part before second, as the region cycle visits
 * it: each docked Area of Tabs, and the File Bar where the layout holds it.
 */
export function listWorkbenchLayoutStops(
	workspace: WorkbenchWorkspace,
): readonly WorkbenchLayoutStop[] {
	const stops: WorkbenchLayoutStop[] = [];
	const visit = (node: WorkbenchDockedArea): void => {
		switch (node.kind) {
			case 'tabs':
				stops.push({ kind: 'docked', terminalContextId: node.terminalContextId });
				return;
			case 'file-bar':
				stops.push({ kind: 'file-bar' });
				return;
			case 'split':
				visit(node.first);
				visit(node.second);
		}
	};
	visit(readWorkbenchDockedLayout(workspace));
	return stops;
}

/**
 * A layout as this window draws it: a File Bar at either end of it stands on the side this window
 * keeps for it, which it chooses on this device as it always has.
 */
export function placeWorkbenchFileBar(
	root: WorkbenchDockedArea,
	side: 'left' | 'right',
): WorkbenchDockedArea {
	const edge = fileBarEdge(root);
	if (root.kind !== 'split' || edge === null || edge === side) return root;
	return { ...root, first: root.second, ratio: 1 - root.ratio, second: root.first };
}

/** The end of the layout the File Bar stands at, beside the rest; null where it stands elsewhere. */
export function fileBarEdge(root: WorkbenchDockedArea): 'left' | 'right' | null {
	if (root.kind !== 'split' || root.orientation !== 'horizontal') return null;
	if (root.first.kind === 'file-bar') return 'left';
	return root.second.kind === 'file-bar' ? 'right' : null;
}

/** Whether a split holds the File Bar as one of its two parts. */
export function holdsFileBar(split: WorkbenchDockedSplit): boolean {
	return split.first.kind === 'file-bar' || split.second.kind === 'file-bar';
}

/** The edges each part of a split reaches. */
function splitPlaces(
	place: WorkbenchDockedAreaPlace,
	orientation: WorkbenchDockedSplit['orientation'],
): readonly [WorkbenchDockedAreaPlace, WorkbenchDockedAreaPlace] {
	return orientation === 'horizontal'
		? [
				{ ...place, end: false },
				{ ...place, start: false },
			]
		: [place, { ...place, top: false }];
}

/** Whether a part of a layout shows anything; its neighbor takes its room while it does not. */
export function showsDockedArea(
	node: WorkbenchDockedArea,
	hiddenAreas: ReadonlySet<string>,
	fileBarShown: boolean,
): boolean {
	switch (node.kind) {
		case 'tabs':
			return !hiddenAreas.has(node.terminalContextId);
		case 'file-bar':
			return fileBarShown;
		case 'split':
			return (
				showsDockedArea(node.first, hiddenAreas, fileBarShown) ||
				showsDockedArea(node.second, hiddenAreas, fileBarShown)
			);
	}
}

/** The Areas of Tabs of a layout that show, in its order, each with the edges it reaches there. */
export function listDockedAreaPlaces(
	layout: WorkbenchDockedArea,
	hiddenAreas: ReadonlySet<string>,
	fileBarShown: boolean,
): readonly { readonly place: WorkbenchDockedAreaPlace; readonly terminalContextId: string }[] {
	const places: { place: WorkbenchDockedAreaPlace; terminalContextId: string }[] = [];
	const visit = (node: WorkbenchDockedArea, place: WorkbenchDockedAreaPlace): void => {
		if (node.kind === 'tabs') {
			const { terminalContextId } = node;
			if (!hiddenAreas.has(terminalContextId)) places.push({ place, terminalContextId });
		} else if (node.kind === 'split') {
			const [first, second] = splitPlaces(place, node.orientation);
			visit(node.first, showsDockedArea(node.second, hiddenAreas, fileBarShown) ? first : place);
			visit(node.second, showsDockedArea(node.first, hiddenAreas, fileBarShown) ? second : place);
		}
	};
	visit(layout, WORKBENCH_LAYOUT_PLACE);
	return places;
}

type DockedEdge = 'bottom' | 'left' | 'right' | 'top';

/** The Areas of Tabs of a part of the layout that reach its edge. */
function edgeAreas(node: WorkbenchDockedArea, edge: DockedEdge): readonly string[] {
	switch (node.kind) {
		case 'tabs':
			return [node.terminalContextId];
		case 'file-bar':
			return [];
		case 'split': {
			const along = node.orientation === 'horizontal' ? ['left', 'right'] : ['top', 'bottom'];
			if (!along.includes(edge)) {
				return [...edgeAreas(node.first, edge), ...edgeAreas(node.second, edge)];
			}
			// Along the split's axis, the part at that end reaches the edge, else the other beyond it.
			const near = edge === 'left' || edge === 'top' ? node.first : node.second;
			const far = near === node.first ? node.second : node.first;
			const reached = edgeAreas(near, edge);
			return reached.length === 0 ? edgeAreas(far, edge) : reached;
		}
	}
}

/**
 * The Areas of Tabs that share an edge with one Area of the layout, on any side: for each side, the
 * nearest split that has the Area on its other side holds them, at the edge they face.
 */
export function neighborDockedAreas(
	layout: WorkbenchDockedArea,
	terminalContextId: string,
): readonly string[] {
	const neighbors: string[] = [];
	const sides = new Set<DockedEdge>();
	const visit = (node: WorkbenchDockedArea): boolean => {
		if (node.kind === 'tabs') return node.terminalContextId === terminalContextId;
		if (node.kind === 'file-bar') return false;
		const inFirst = visit(node.first);
		if (!inFirst && !visit(node.second)) return false;
		const horizontal = node.orientation === 'horizontal';
		let side: DockedEdge = horizontal ? 'left' : 'top';
		if (inFirst) side = horizontal ? 'right' : 'bottom';
		if (!sides.has(side)) {
			sides.add(side);
			const facing: Record<DockedEdge, DockedEdge> = {
				bottom: 'top',
				left: 'right',
				right: 'left',
				top: 'bottom',
			};
			neighbors.push(...edgeAreas(inFirst ? node.second : node.first, facing[side]));
		}
		return true;
	};
	visit(layout);
	return neighbors;
}

/** Whether a part of a layout is the Area `leaf`. */
function isLeaf(node: WorkbenchDockedArea, leaf: WorkbenchDockedLeaf): boolean {
	switch (node.kind) {
		case 'split':
			return false;
		case 'file-bar':
			return leaf.kind === 'file-bar';
		case 'tabs':
			return leaf.kind === 'tabs' && leaf.terminalContextId === node.terminalContextId;
	}
}

/** `node` without the Area `leaf` below it, the other part of its split taking the split's place. */
function withoutLeaf(
	node: WorkbenchDockedArea,
	leaf: WorkbenchDockedLeaf,
): WorkbenchDockedArea | null {
	if (node.kind !== 'split') return null;
	if (isLeaf(node.first, leaf)) return node.second;
	if (isLeaf(node.second, leaf)) return node.first;
	const first = withoutLeaf(node.first, leaf);
	if (first !== null) return { ...node, first };
	const second = withoutLeaf(node.second, leaf);
	return second === null ? null : { ...node, second };
}

/** `leaf` on `side` of `node`, which gives it half its place. */
function leafBeside(
	node: WorkbenchDockedArea,
	leaf: WorkbenchDockedLeaf,
	side: WorkbenchDockedSide,
): WorkbenchDockedSplit {
	const before = side === 'left' || side === 'above';
	return {
		first: before ? leaf : node,
		kind: 'split',
		orientation: side === 'left' || side === 'right' ? 'horizontal' : 'vertical',
		ratio: 0.5,
		second: before ? node : leaf,
		splitId: '',
	};
}

/** `node` with `leaf` on `side` of the Area `beside`, which gives it half its place. */
function withLeafBeside(
	node: WorkbenchDockedArea,
	beside: WorkbenchDockedLeaf,
	leaf: WorkbenchDockedLeaf,
	side: WorkbenchDockedSide,
): WorkbenchDockedArea | null {
	if (isLeaf(node, beside)) return leafBeside(node, leaf, side);
	if (node.kind !== 'split') return null;
	const first = withLeafBeside(node.first, beside, leaf, side);
	if (first !== null) return { ...node, first };
	const second = withLeafBeside(node.second, beside, leaf, side);
	return second === null ? null : { ...node, second };
}

/** Whether two layouts set the same Areas in the same splits, whatever their shares. */
function arrangedAs(node: WorkbenchDockedArea, other: WorkbenchDockedArea): boolean {
	if (node.kind !== 'split' || other.kind !== 'split') {
		return other.kind !== 'split' && isLeaf(node, other);
	}
	return (
		node.orientation === other.orientation &&
		arrangedAs(node.first, other.first) &&
		arrangedAs(node.second, other.second)
	);
}

/**
 * Whether moving the docked Area `moved` to `side` of the docked Area `target` changes `layout`, as
 * the Session decides: an Area onto its own edge, a layout of one Area, and a move that leaves every
 * Area where it stood change nothing.
 */
export function movesDockedArea(
	layout: WorkbenchDockedArea,
	moved: WorkbenchDockedLeaf,
	target: WorkbenchDockedLeaf,
	side: WorkbenchDockedSide,
): boolean {
	if (isLeaf(target, moved)) return false;
	const rest = withoutLeaf(layout, moved);
	const after = rest === null ? null : withLeafBeside(rest, target, moved, side);
	return after !== null && !arrangedAs(after, layout);
}

/** A layout as a person sees it: splits along one axis, one in the other, read as one row or column. */
function describeArrangement(node: WorkbenchDockedArea): string {
	if (node.kind === 'file-bar') return 'file-bar';
	if (node.kind === 'tabs') return node.terminalContextId;
	const parts = (part: WorkbenchDockedArea): readonly string[] =>
		part.kind === 'split' && part.orientation === node.orientation
			? [...parts(part.first), ...parts(part.second)]
			: [describeArrangement(part)];
	return `${node.orientation}(${parts(node).join()})`;
}

/** The split that holds the Area of Tabs `terminalContextId` as one of its two parts. */
export function findDockedAreaSplit(
	node: WorkbenchDockedArea,
	terminalContextId: string,
): WorkbenchDockedSplit | null {
	if (node.kind !== 'split') return null;
	const holds = [node.first, node.second].some(
		(part) => part.kind === 'tabs' && part.terminalContextId === terminalContextId,
	);
	return holds
		? node
		: (findDockedAreaSplit(node.first, terminalContextId) ??
				findDockedAreaSplit(node.second, terminalContextId));
}

/** Where a docked Area stood, for its way back. */
export interface WorkbenchDockedAreaReturn {
	readonly destination: Extract<WorkbenchAreaDestination, { readonly kind: 'edge' }>;
	/** The share its split gave its first part; null where the way back makes another split. */
	readonly ratio: number | null;
}

/**
 * The move that puts the docked Area of Tabs `terminalContextId` back where it stands now once it has
 * left `layout`: beside another Area, the ones its room goes to first, or along an edge of the whole.
 * Null where no single move does.
 */
export function findDockedAreaReturn(
	layout: WorkbenchDockedArea,
	terminalContextId: string,
): WorkbenchDockedAreaReturn | null {
	const leaf = { kind: 'tabs', terminalContextId } as const;
	const rest = withoutLeaf(layout, leaf);
	const split = findDockedAreaSplit(layout, terminalContextId);
	if (rest === null || split === null) return null;
	const stands = describeArrangement(layout);
	const sibling = isLeaf(split.first, leaf) ? split.second : split.first;
	const targets = new Set([...listDockedAreaContexts(sibling), ...listDockedAreaContexts(rest)]);
	for (const id of targets) {
		const target = { kind: 'tabs', terminalContextId: id } as const;
		for (const direction of DOCKED_SIDES) {
			const back = withLeafBeside(rest, target, leaf, direction);
			if (back === null || describeArrangement(back) !== stands) continue;
			return {
				destination: { direction, kind: 'edge', target },
				ratio: isLeaf(sibling, target) ? split.ratio : null,
			};
		}
	}
	for (const direction of DOCKED_SIDES) {
		if (describeArrangement(leafBeside(rest, leaf, direction)) !== stands) continue;
		return {
			destination: { direction, kind: 'edge' },
			ratio: split === layout ? split.ratio : null,
		};
	}
	return null;
}

/**
 * The side of the whole layout the File Bar docks along, as a full-height column, when dropped on
 * the `side` edge of the docked Area of Tabs `terminalContextId`: that side where the edge is the
 * layout's own left or right edge as this window draws it, the File Bar and the Areas it keeps out
 * of view left out, as Move File Bar Left or Right moves it; null where it goes beside that Area.
 */
export function fileBarLayoutEdge(
	layout: WorkbenchDockedArea,
	terminalContextId: string,
	side: WorkbenchDockedSide,
	hidden: ReadonlySet<string>,
): 'left' | 'right' | null {
	if (side !== 'left' && side !== 'right') return null;
	const shown = shownDockedLayout(layout, hidden);
	return shown !== null && edgeAreas(shown, side).includes(terminalContextId) ? side : null;
}

/** The least room a divider leaves an Area of Tabs, as VS Code's leaves an editor group. */
const AREA_MINIMUM = { height: 70, width: 220 } as const;

/** A divider between two Areas. */
const AREA_DIVIDER_SIZE = 1;

/**
 * What the terminal area keeps beside the docked File Bar: about 60 columns, which the Sidebar steps
 * aside to keep and the TUI hides its sidebar to keep.
 */
export const TERMINAL_AREA_MINIMUM_WIDTH = 481;

/**
 * The least room a divider leaves a part of the layout, where a docked File Bar keeps
 * `fileBarMinimumWidth`; null for a part that shows nothing, a File Bar this window does not dock.
 */
export function minimumDockedSize(
	node: WorkbenchDockedArea,
	fileBarMinimumWidth: number | null = null,
): { readonly height: number; readonly width: number } | null {
	switch (node.kind) {
		case 'tabs':
			return AREA_MINIMUM;
		case 'file-bar':
			return fileBarMinimumWidth === null
				? null
				: { height: AREA_MINIMUM.height, width: fileBarMinimumWidth };
		case 'split': {
			const first = minimumDockedSize(node.first, fileBarMinimumWidth);
			const second = minimumDockedSize(node.second, fileBarMinimumWidth);
			if (first === null || second === null) return first ?? second;
			return node.orientation === 'horizontal'
				? {
						height: Math.max(first.height, second.height),
						width: first.width + AREA_DIVIDER_SIZE + second.width,
					}
				: {
						height: first.height + AREA_DIVIDER_SIZE + second.height,
						width: Math.max(first.width, second.width),
					};
		}
	}
}

interface DockedRect {
	readonly height: number;
	readonly width: number;
	readonly x: number;
	readonly y: number;
}

/** Where each Area of Tabs of a part of the layout stands in its room, by the layout's shares. */
function placeDockedAreas(
	node: WorkbenchDockedArea,
	rect: DockedRect,
	into: Map<string, DockedRect>,
) {
	if (node.kind === 'tabs') into.set(node.terminalContextId, rect);
	if (node.kind !== 'split') return;
	if (node.orientation === 'horizontal') {
		const width = rect.width * node.ratio;
		placeDockedAreas(node.first, { ...rect, width }, into);
		placeDockedAreas(node.second, { ...rect, width: rect.width - width, x: rect.x + width }, into);
		return;
	}
	const height = rect.height * node.ratio;
	placeDockedAreas(node.first, { ...rect, height }, into);
	placeDockedAreas(
		node.second,
		{ ...rect, height: rect.height - height, y: rect.y + height },
		into,
	);
}

/** What a part of the layout shows in a window: Areas of Tabs, the File Bar without any, or neither. */
function shownPart(
	node: WorkbenchDockedArea,
	hidden: ReadonlySet<string>,
): 'areas' | 'file-bar' | 'nothing' {
	switch (node.kind) {
		case 'tabs':
			return hidden.has(node.terminalContextId) ? 'nothing' : 'areas';
		case 'file-bar':
			return 'file-bar';
		case 'split': {
			const first = shownPart(node.first, hidden);
			const second = shownPart(node.second, hidden);
			if (first === 'areas' || second === 'areas') return 'areas';
			return first === 'nothing' ? second : first;
		}
	}
}

/** The File Bar side by side with the Areas of Tabs a window shows, where it keeps its own width. */
interface WorkbenchFileBarSplit {
	/** The part of the layout beside it. */
	readonly neighbor: WorkbenchDockedArea;
	/** Its side of the two, which it opens from when it steps aside. */
	readonly side: 'left' | 'right';
	readonly split: WorkbenchDockedSplit;
}

/**
 * The split between the File Bar and the Areas of Tabs a window shows beside it: the one that holds
 * it, or the next one out while a maximized Area there covers every Area beside it. Null where it
 * stands above or below them.
 */
export function findFileBarSplit(
	node: WorkbenchDockedArea,
	hidden: ReadonlySet<string>,
): WorkbenchFileBarSplit | null {
	if (node.kind !== 'split') return null;
	const first = shownPart(node.first, hidden);
	const second = shownPart(node.second, hidden);
	const between =
		(first === 'areas' && second === 'file-bar') || (first === 'file-bar' && second === 'areas');
	if (!between) {
		return findFileBarSplit(node.first, hidden) ?? findFileBarSplit(node.second, hidden);
	}
	if (node.orientation === 'vertical') return null;
	return first === 'areas'
		? { neighbor: node.first, side: 'right', split: node }
		: { neighbor: node.second, side: 'left', split: node };
}

const NOTHING_HIDDEN: ReadonlySet<string> = new Set();

/**
 * The least width the Areas beside the docked File Bar keep, which it narrows for: at the layout's end,
 * beside all of them, at least the terminal area's own, and between Areas what a divider leaves them.
 * Null where it stands above or below them.
 */
export function minimumWidthBesideFileBar(root: WorkbenchDockedArea): number | null {
	const beside = findFileBarSplit(root, NOTHING_HIDDEN);
	if (beside === null) return null;
	const width = minimumDockedSize(beside.neighbor)?.width ?? 0;
	return beside.split === root ? Math.max(TERMINAL_AREA_MINIMUM_WIDTH, width) : width;
}

/** The edges of the layout the docked File Bar reaches; null where `node` does not hold it. */
export function findFileBarPlace(
	node: WorkbenchDockedArea,
	place: WorkbenchDockedAreaPlace = WORKBENCH_LAYOUT_PLACE,
): WorkbenchDockedAreaPlace | null {
	switch (node.kind) {
		case 'tabs':
			return null;
		case 'file-bar':
			return place;
		case 'split': {
			const [first, second] = splitPlaces(place, node.orientation);
			return findFileBarPlace(node.first, first) ?? findFileBarPlace(node.second, second);
		}
	}
}

/** A part of the layout without the File Bar and the Areas of Tabs left out; null where none is left. */
function shownDockedLayout(
	node: WorkbenchDockedArea,
	hidden: ReadonlySet<string>,
): WorkbenchDockedArea | null {
	switch (node.kind) {
		case 'tabs':
			return hidden.has(node.terminalContextId) ? null : node;
		case 'file-bar':
			return null;
		case 'split': {
			const first = shownDockedLayout(node.first, hidden);
			const second = shownDockedLayout(node.second, hidden);
			if (first === null || second === null) return first ?? second;
			return { ...node, first, second };
		}
	}
}

/** Shares of the layout closer than this stand at one place. */
const SHARE_TOLERANCE = 1e-9;

/** How far a place stands past an Area's edge on a side, and how much of that edge it shares. */
function besideMeasure(
	from: DockedRect,
	place: DockedRect,
	side: PanelFocusDirection,
): { readonly gap: number; readonly shared: number } {
	const shared = (start: number, end: number, otherStart: number, otherEnd: number) =>
		Math.min(end, otherEnd) - Math.max(start, otherStart);
	const across =
		side === 'left' || side === 'right'
			? shared(from.y, from.y + from.height, place.y, place.y + place.height)
			: shared(from.x, from.x + from.width, place.x, place.x + place.width);
	switch (side) {
		case 'down':
			return { gap: place.y - (from.y + from.height), shared: across };
		case 'left':
			return { gap: from.x - (place.x + place.width), shared: across };
		case 'right':
			return { gap: place.x - (from.x + from.width), shared: across };
		case 'up':
			return { gap: from.y - (place.y + place.height), shared: across };
	}
}

/**
 * The Area of Tabs beside one on a side of the layout as a window shows it, without the File Bar and
 * the Areas it leaves out: of those past that edge that share some of it, the nearest, then the one
 * sharing the most, as the TUI chooses. Null where none stands there or the Area has no place in it.
 */
export function dockedAreaBeside(
	layout: WorkbenchDockedArea,
	hidden: ReadonlySet<string>,
	terminalContextId: string,
	side: PanelFocusDirection,
): string | null {
	const shown = shownDockedLayout(layout, hidden);
	if (shown === null) return null;
	const places = new Map<string, DockedRect>();
	placeDockedAreas(shown, { height: 1, width: 1, x: 0, y: 0 }, places);
	const from = places.get(terminalContextId);
	if (from === undefined) return null;
	let beside: { readonly gap: number; readonly id: string; readonly shared: number } | null = null;
	for (const [id, place] of places) {
		if (id === terminalContextId) continue;
		const { gap, shared } = besideMeasure(from, place, side);
		if (gap < -SHARE_TOLERANCE || shared <= SHARE_TOLERANCE) continue;
		if (
			beside === null ||
			gap < beside.gap - SHARE_TOLERANCE ||
			(gap <= beside.gap + SHARE_TOLERANCE && shared > beside.shared)
		) {
			beside = { gap, id, shared };
		}
	}
	return beside?.id ?? null;
}
