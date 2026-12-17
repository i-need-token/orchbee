/**
 * A Workspace's Areas as the Workbench contract decodes them, and what reading them needs. The
 * semantic contract owns their schema and validation; `crates/workbench-protocol` owns the model.
 */
import type { z } from 'zod';

// The identities a layout names, branded as the semantic contract's schemas brand them.
type WorkbenchTerminalContextId = string & z.$brand<'WorkbenchTerminalContextId'>;
type WorkbenchAreaId = string & z.$brand<'WorkbenchAreaId'>;
type WorkbenchAreaSplitId = string & z.$brand<'WorkbenchAreaSplitId'>;
type WorkbenchAreaSlotId = string & z.$brand<'WorkbenchAreaSlotId'>;

/** An Area of Tabs, which its Terminal Context names. */
interface WorkbenchTabsArea {
	readonly kind: 'tabs';
	readonly terminalContextId: WorkbenchTerminalContextId;
}

/**
 * A floating Area of Tabs, with whether a command opened it for every window to show: a window it
 * appears in while that window runs shows it as a window, where one a person floated elsewhere starts
 * as picture in picture.
 */
interface WorkbenchFloatingTabsArea extends WorkbenchTabsArea {
	readonly raised?: boolean | undefined;
}

/** A Workspace's one File Bar. */
interface WorkbenchFileBarArea {
	readonly areaId: WorkbenchAreaId;
	readonly kind: 'file-bar';
}

/** A floating File Bar, with the layout edge it goes back to; absent means the right. */
interface WorkbenchFloatingFileBarArea extends WorkbenchFileBarArea {
	readonly side?: 'left' | 'right' | undefined;
}

interface WorkbenchAreaSlot {
	readonly node: WorkbenchAreaNode;
	readonly slotId: WorkbenchAreaSlotId;
}

interface WorkbenchAreaSplit {
	readonly children: readonly [WorkbenchAreaSlot, WorkbenchAreaSlot];
	readonly kind: 'split';
	readonly orientation: 'horizontal' | 'vertical';
	/** The first child's share; a window gives the File Bar the width it keeps for it instead. */
	readonly ratio?: number | undefined;
	readonly splitId: WorkbenchAreaSplitId;
}

export type WorkbenchAreaNode = WorkbenchAreaSplit | WorkbenchFileBarArea | WorkbenchTabsArea;

/**
 * A Workspace's Areas: its split tree and its floating Areas, oldest first. Every Terminal Context of
 * the Workspace and its File Bar appear once, and the tree holds an Area of Tabs.
 */
export interface WorkbenchWorkspaceLayout {
	readonly floating?:
		| readonly (WorkbenchFloatingFileBarArea | WorkbenchFloatingTabsArea)[]
		| undefined;
	readonly root: WorkbenchAreaNode;
}

/** The Areas of Tabs in a split tree, left to right and top to bottom. */
export function dockedTerminalContexts(node: WorkbenchAreaNode): WorkbenchTerminalContextId[] {
	switch (node.kind) {
		case 'tabs':
			return [node.terminalContextId];
		case 'file-bar':
			return [];
		case 'split':
			return [
				...dockedTerminalContexts(node.children[0].node),
				...dockedTerminalContexts(node.children[1].node),
			];
	}
}

/**
 * A Workspace's Areas of Tabs: its split tree's, then its floating ones. Without a layout it shows
 * the one its Workspace names.
 */
export function workspaceTerminalContexts(workspace: {
	readonly layout?: WorkbenchWorkspaceLayout | undefined;
	readonly terminalContextId: WorkbenchTerminalContextId;
}): readonly WorkbenchTerminalContextId[] {
	const layout = workspace.layout;
	if (layout === undefined) return [workspace.terminalContextId];
	return [
		...dockedTerminalContexts(layout.root),
		...(layout.floating ?? []).flatMap((area) =>
			area.kind === 'tabs' ? [area.terminalContextId] : [],
		),
	];
}
