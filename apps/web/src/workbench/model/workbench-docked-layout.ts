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
