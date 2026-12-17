import { FILE_BAR_WIDTH } from '../../file-bar';
import {
	listDockedAreaContexts,
	type WorkbenchDockedArea,
	type WorkbenchWorkspace,
} from '../../project-workspace';
import type { PanelFocusDirection } from '../components/workbench-panel-workspace/model/resolveDirectionalPanelFocus';
import type { WorkbenchLayoutStop } from './resolveWorkbenchAreaFocusTarget';

type WorkbenchDockedSplit = Extract<WorkbenchDockedArea, { readonly kind: 'split' }>;

/** One Area of a layout: an Area of Tabs or the File Bar. */
type WorkbenchDockedLeaf = Exclude<WorkbenchDockedArea, { readonly kind: 'split' }>;

/** A side of a docked Area, where another one moves beside it. */
type WorkbenchDockedSide = 'above' | 'below' | 'left' | 'right';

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
export const WORKBENCH_LAYOUT_PLACE: WorkbenchDockedAreaPlace = {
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
export function splitPlaces(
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

/** `node` with `leaf` on `side` of the Area `beside`, which gives it half its place. */
function withLeafBeside(
	node: WorkbenchDockedArea,
	beside: WorkbenchDockedLeaf,
	leaf: WorkbenchDockedLeaf,
	side: WorkbenchDockedSide,
): WorkbenchDockedArea | null {
	if (isLeaf(node, beside)) {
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

/** The least room an Area of Tabs takes, as the terminal area always kept beside the File Bar. */
export const WORKBENCH_AREA_MINIMUM = { height: 240, width: 481 } as const;

/** A divider between two Areas. */
const AREA_DIVIDER_SIZE = 1;

/**
 * The least room a part of the layout takes, a File Bar and the Areas of Tabs this window leaves out
 * of it left out; null where nothing in it is left.
 */
export function minimumDockedSize(
	node: WorkbenchDockedArea,
	hidden: ReadonlySet<string> = new Set(),
): { readonly height: number; readonly width: number } | null {
	switch (node.kind) {
		case 'tabs':
			return hidden.has(node.terminalContextId) ? null : WORKBENCH_AREA_MINIMUM;
		case 'file-bar':
			return null;
		case 'split': {
			const first = minimumDockedSize(node.first, hidden);
			const second = minimumDockedSize(node.second, hidden);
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

/**
 * Where each Area of Tabs of a part of the layout stands in its room, by the layout's shares of what
 * the `divider` between two parts leaves.
 */
function placeDockedAreas(
	node: WorkbenchDockedArea,
	rect: DockedRect,
	into: Map<string, DockedRect>,
	divider = 0,
) {
	if (node.kind === 'tabs') into.set(node.terminalContextId, rect);
	if (node.kind !== 'split') return;
	if (node.orientation === 'horizontal') {
		const width = (rect.width - divider) * node.ratio;
		placeDockedAreas(node.first, { ...rect, width }, into, divider);
		placeDockedAreas(
			node.second,
			{ ...rect, width: rect.width - divider - width, x: rect.x + width + divider },
			into,
			divider,
		);
		return;
	}
	const height = (rect.height - divider) * node.ratio;
	placeDockedAreas(node.first, { ...rect, height }, into, divider);
	placeDockedAreas(
		node.second,
		{ ...rect, height: rect.height - divider - height, y: rect.y + height + divider },
		into,
		divider,
	);
}

/**
 * The least width a part of the layout takes for each Area of Tabs a window shows of it to keep its
 * least width at the layout's shares, the File Bar left out; null where nothing in it is left.
 */
function leastDockedWidth(node: WorkbenchDockedArea, hidden: ReadonlySet<string>): number | null {
	switch (node.kind) {
		case 'tabs':
			return hidden.has(node.terminalContextId) ? null : WORKBENCH_AREA_MINIMUM.width;
		case 'file-bar':
			return null;
		case 'split': {
			const first = leastDockedWidth(node.first, hidden);
			const second = leastDockedWidth(node.second, hidden);
			if (first === null || second === null) return first ?? second;
			if (node.orientation === 'vertical') return Math.max(first, second);
			return Math.ceil(Math.max(first / node.ratio, second / (1 - node.ratio)) + AREA_DIVIDER_SIZE);
		}
	}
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
	/** The least width at which each Area shown there keeps its own at the layout's shares. */
	readonly neighborMinimumWidth: number;
	/** Its side of the two, which it opens from when it steps aside. */
	readonly side: 'left' | 'right';
	readonly split: WorkbenchDockedSplit;
}

/**
 * The split between the File Bar and the Areas of Tabs a window shows beside it: the one that holds
 * it, or the next one out while the window leaves out every Area there, whose room it takes. Null
 * where it stands above or below them.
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
	const neighbor = first === 'areas' ? node.first : node.second;
	return {
		neighbor,
		neighborMinimumWidth: leastDockedWidth(neighbor, hidden) ?? WORKBENCH_AREA_MINIMUM.width,
		side: first === 'areas' ? 'right' : 'left',
		split: node,
	};
}

/**
 * The edges of the layout the docked File Bar reaches in a window: its own part's, and those beyond a
 * part beside it while the window leaves out every Area there. Null where `node` does not hold it.
 */
export function findFileBarPlace(
	node: WorkbenchDockedArea,
	hidden: ReadonlySet<string>,
	place: WorkbenchDockedAreaPlace = WORKBENCH_LAYOUT_PLACE,
): WorkbenchDockedAreaPlace | null {
	switch (node.kind) {
		case 'tabs':
			return null;
		case 'file-bar':
			return place;
		case 'split': {
			const [first, second] = splitPlaces(place, node.orientation);
			const alone = (other: WorkbenchDockedArea) => shownPart(other, hidden) === 'nothing';
			return (
				findFileBarPlace(node.first, hidden, alone(node.second) ? place : first) ??
				findFileBarPlace(node.second, hidden, alone(node.first) ? place : second)
			);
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

/** The third of a layout, across and down, that a docked Area of Tabs' center falls in. */
type WorkbenchAreaCell =
	| 'bottom'
	| 'bottomLeft'
	| 'bottomRight'
	| 'left'
	| 'middle'
	| 'right'
	| 'top'
	| 'topLeft'
	| 'topRight';

/** Where a menu or list says a docked Area of Tabs sits, to tell it from others it names alike. */
export interface WorkbenchAreaPlace {
	readonly cell: WorkbenchAreaCell;
	/**
	 * Its place from 1 in reading order, top to bottom, then left to right, among those still alike in
	 * that cell; null where the cell tells it apart.
	 */
	readonly order: number | null;
}

type AreaCellRow = readonly [WorkbenchAreaCell, WorkbenchAreaCell, WorkbenchAreaCell];

/** The cells by row, then column. */
const AREA_CELLS: readonly [AreaCellRow, AreaCellRow, AreaCellRow] = [
	['topLeft', 'top', 'topRight'],
	['left', 'middle', 'right'],
	['bottomLeft', 'bottom', 'bottomRight'],
];

/** Which third of the layout a share of it falls in; one on a boundary counts as the middle. */
function layoutThird(share: number): 0 | 1 | 2 {
	if (share < 1 / 3 - SHARE_TOLERANCE) return 0;
	return share > 2 / 3 + SHARE_TOLERANCE ? 2 : 1;
}

/**
 * Tells apart the docked Areas of Tabs a menu or list names alike, each named by the words its row
 * reads: every one whose words another shares gets the cell its center falls in, by the layout's
 * shares with the File Bar left out, so a folded Area has its place too and every window says the
 * same; those still alike also get their reading order. The rest, and an Area outside the layout,
 * get none.
 */
export function placeDockedAreasAlike(
	layout: WorkbenchDockedArea,
	named: readonly { readonly name: string; readonly terminalContextId: string }[],
): ReadonlyMap<string, WorkbenchAreaPlace> {
	const rooms = new Map<string, DockedRect>();
	const shown = shownDockedLayout(layout, new Set());
	if (shown !== null) placeDockedAreas(shown, { height: 1, width: 1, x: 0, y: 0 }, rooms);
	const alike = new Map<
		string,
		{ readonly id: string; readonly x: number; readonly y: number }[]
	>();
	for (const { name, terminalContextId } of named) {
		const room = rooms.get(terminalContextId);
		if (room === undefined) continue;
		const centre = {
			id: terminalContextId,
			x: room.x + room.width / 2,
			y: room.y + room.height / 2,
		};
		alike.set(name, [...(alike.get(name) ?? []), centre]);
	}
	const places = new Map<string, WorkbenchAreaPlace>();
	for (const centres of alike.values()) {
		if (centres.length < 2) continue;
		const cells = new Map<WorkbenchAreaCell, typeof centres>();
		for (const centre of centres) {
			const cell = AREA_CELLS[layoutThird(centre.y)][layoutThird(centre.x)];
			cells.set(cell, [...(cells.get(cell) ?? []), centre]);
		}
		for (const [cell, inCell] of cells) {
			const read = [...inCell].sort((one, other) =>
				Math.abs(one.y - other.y) > SHARE_TOLERANCE ? one.y - other.y : one.x - other.x,
			);
			for (const [index, { id }] of read.entries()) {
				places.set(id, { cell, order: read.length < 2 ? null : index + 1 });
			}
		}
	}
	return places;
}

/** Where each Area of Tabs a window shows of a layout stands in its room, the rest left out. */
function placeShownAreas(
	layout: WorkbenchDockedArea,
	room: { readonly height: number; readonly width: number },
	folded: ReadonlySet<string>,
): ReadonlyMap<string, DockedRect> {
	const places = new Map<string, DockedRect>();
	const shown = shownDockedLayout(layout, folded);
	if (shown !== null) {
		placeDockedAreas(shown, { ...room, x: 0, y: 0 }, places, AREA_DIVIDER_SIZE);
	}
	return places;
}

/**
 * The docked Areas of Tabs a window folds to fit the room it has for them without the File Bar. The
 * Areas shrink by the layout's shares, which stay as they are; while one is narrower or lower than
 * its least size, the one farthest from the kept Area folds, its room going to its neighbor. The kept
 * Area, the one the keys act on, never folds; without one the first is kept.
 */
function foldDockedAreas(
	layout: WorkbenchDockedArea,
	room: { readonly height: number; readonly width: number },
	kept: string | null,
): ReadonlySet<string> {
	const folded = new Set<string>();
	const areas = listDockedAreaContexts(layout);
	const keptId = kept !== null && areas.includes(kept) ? kept : areas[0];
	for (;;) {
		const places = placeShownAreas(layout, room, folded);
		const keptPlace = keptId === undefined ? undefined : places.get(keptId);
		if (
			keptPlace === undefined ||
			[...places.values()].every(
				(place) =>
					place.width >= WORKBENCH_AREA_MINIMUM.width &&
					place.height >= WORKBENCH_AREA_MINIMUM.height,
			)
		) {
			return folded;
		}
		const centre = (place: DockedRect) => ({
			x: place.x + place.width / 2,
			y: place.y + place.height / 2,
		});
		const origin = centre(keptPlace);
		let farthest: { readonly distance: number; readonly id: string } | null = null;
		for (const [id, place] of places) {
			if (id === keptId) continue;
			const { x, y } = centre(place);
			const distance = Math.hypot(x - origin.x, y - origin.y);
			if (farthest === null || distance > farthest.distance) farthest = { distance, id };
		}
		// The kept Area alone keeps the whole room, whatever its size.
		if (farthest === null) return folded;
		folded.add(farthest.id);
	}
}

/** What a window shows of a docked layout in the room it has. */
export interface WorkbenchDockedArrangement {
	/** Whether the File Bar docks where the layout holds it; else it steps aside. */
	readonly fileBarDocks: boolean;
	/** The docked Areas of Tabs the window folds. */
	readonly folded: ReadonlySet<string>;
}

/**
 * Fits a docked layout into a window's room. The File Bar gives way before an Area of Tabs folds, so
 * the Areas fold only as far as they must without it. It docks wherever those left keep their least
 * width beside it at its narrowest, so it also comes back once a fold made the room. The room, the
 * layout and the kept Area alone decide, so a window shows the same at one width, however it came to
 * it. Above or below the Areas it takes none of their width and always docks.
 */
export function arrangeDockedAreas(
	layout: WorkbenchDockedArea,
	room: { readonly height: number; readonly width: number },
	kept: string | null,
): WorkbenchDockedArrangement {
	// A room not measured yet takes the whole layout.
	if (room.width <= 0 || room.height <= 0) return { fileBarDocks: true, folded: new Set() };
	const folded = foldDockedAreas(layout, room, kept);
	const beside = findFileBarSplit(layout, folded);
	if (beside === null) return { fileBarDocks: true, folded };
	// Docked, it shares the room its neighbor has without it.
	const places = placeShownAreas(layout, room, folded);
	const shared = listDockedAreaContexts(beside.neighbor).flatMap((id) => places.get(id) ?? []);
	const start = Math.min(...shared.map(({ x }) => x));
	const end = Math.max(...shared.map(({ width, x }) => x + width));
	const width = end - start - AREA_DIVIDER_SIZE - beside.neighborMinimumWidth;
	return { fileBarDocks: width >= FILE_BAR_WIDTH.minimum, folded };
}
