import type { WorkbenchDockedArea, WorkbenchWorkspace } from '../../project-workspace';

type WorkbenchDockedSplit = Extract<WorkbenchDockedArea, { readonly kind: 'split' }>;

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
 * A layout as this window draws it: a File Bar at either end of it stands on the side this window
 * keeps for it, which it chooses on this device as it always has.
 */
export function placeWorkbenchFileBar(
	root: WorkbenchDockedArea,
	fileBarSide: 'left' | 'right',
): WorkbenchDockedArea {
	const edge = fileBarEdge(root);
	if (root.kind !== 'split' || edge === null || edge === fileBarSide) return root;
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

/** The least room an Area of Tabs takes, as the terminal area always kept beside the File Bar. */
export const WORKBENCH_AREA_MINIMUM = { height: 240, width: 481 } as const;

/** A divider between two Areas. */
const AREA_DIVIDER_SIZE = 1;

/** The least room a part of the layout takes, a File Bar in it left out; null for a File Bar alone. */
export function minimumDockedSize(
	node: WorkbenchDockedArea,
): { readonly height: number; readonly width: number } | null {
	switch (node.kind) {
		case 'tabs':
			return WORKBENCH_AREA_MINIMUM;
		case 'file-bar':
			return null;
		case 'split': {
			const first = minimumDockedSize(node.first);
			const second = minimumDockedSize(node.second);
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
