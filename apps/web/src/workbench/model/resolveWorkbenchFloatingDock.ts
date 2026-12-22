import { listWorkspaceDockedContexts, type WorkbenchWorkspace } from '../../project-workspace';
import type { WorkbenchAreaDestination } from '../types/workbench-authority';
import {
	readWorkbenchDockedLayout,
	returnDockedArea,
	type WorkbenchDockedAreaReturn,
} from './workbench-docked-layout';
import { nameWorkbenchArea } from './workbench-neighbor-areas';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/** Where the docked Areas this window floated whole stood, by their Terminal Contexts. */
export type WorkbenchFloatedAreas = ReadonlyMap<string, WorkbenchDockedAreaReturn>;

/** Where the floating window's Tabs go in the layout, all together. */
type WorkbenchFloatingDock =
	/** Into the layout's Area of Tabs as it is. */
	| { readonly kind: 'join'; readonly place: 'layout'; readonly terminalContextId: string }
	/** As an Area of their own: back where this window floated it from, or on the layout's right. */
	| {
			readonly destination: WorkbenchAreaDestination;
			readonly kind: 'own-area';
			readonly place: 'back' | 'right';
			/** The share its split gives its first part once it is there; null for the authority's own. */
			readonly ratio: number | null;
	  };

/**
 * Where a Workspace's floating window docks. It stays an Area of its own, so that floating it again
 * gives the same Tabs back: where it stood before this window floated it, while an Area it stood
 * beside is still docked, else on the right, beside what the person works in, with half the room of a
 * layout's only Area. A layout without a Tab, or one this window shows a single Area of, takes the
 * Tabs as it is.
 */
export function resolveWorkbenchFloatingDock(
	runtime: WorkbenchProjectWorkspaceRuntime,
	workspace: WorkbenchWorkspace,
	{
		floatedAreas,
		showsOneArea,
	}: { readonly floatedAreas: WorkbenchFloatedAreas; readonly showsOneArea: boolean },
): WorkbenchFloatingDock {
	const first = workspace.terminalContextId;
	const docked = listWorkspaceDockedContexts(workspace);
	const alone = docked.length === 1;
	if (showsOneArea || (alone && nameWorkbenchArea(runtime, first).title === null)) {
		return { kind: 'join', place: 'layout', terminalContextId: first };
	}
	const stood = floatedAreas.get(workspace.floatingTerminalContextId ?? '');
	const back =
		stood === undefined ? null : returnDockedArea(readWorkbenchDockedLayout(workspace), stood);
	if (stood !== undefined && back !== null) {
		return { destination: back, kind: 'own-area', place: 'back', ratio: stood.ratio };
	}
	return {
		destination: alone
			? { direction: 'right', kind: 'edge', target: { kind: 'tabs', terminalContextId: first } }
			: { kind: 'layout' },
		kind: 'own-area',
		place: 'right',
		ratio: null,
	};
}
