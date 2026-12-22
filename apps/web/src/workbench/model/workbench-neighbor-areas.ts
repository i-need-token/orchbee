import type { WorkbenchWorkspace } from '../../project-workspace';
import type { PanelFocusDirection } from '../components/workbench-panel-workspace/model/resolveDirectionalPanelFocus';
import { WORKBENCH_AREA_SIDES } from '../utils/workbench-area-sides';
import type { WorkbenchAreaSide } from './workbench-area-drag';
import { dockedAreaBeside, readWorkbenchDockedLayout } from './workbench-docked-layout';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/** An Area of Tabs as a menu names it: by the Tab it shows. */
export interface WorkbenchNamedArea {
	readonly terminalContextId: string;
	/** The title of that Tab; null while the Area holds none. */
	readonly title: string | null;
}

/** A docked Area of Tabs beside another one. */
export interface WorkbenchNeighborArea extends WorkbenchNamedArea {
	readonly side: WorkbenchAreaSide;
}

const FOCUS_DIRECTIONS: Readonly<Record<WorkbenchAreaSide, PanelFocusDirection>> = {
	above: 'up',
	below: 'down',
	left: 'left',
	right: 'right',
};

/** An Area of Tabs, named by the Tab it shows. */
export function nameWorkbenchArea(
	runtime: WorkbenchProjectWorkspaceRuntime,
	terminalContextId: string,
): WorkbenchNamedArea {
	const tabs = runtime.getTerminalContext(terminalContextId)?.tabModel.getSnapshot();
	const shown = tabs?.tabs.find(({ id }) => id === tabs.activeTabId) ?? tabs?.tabs[0];
	return { terminalContextId, title: shown?.title ?? null };
}

/**
 * The docked Areas of Tabs beside one of a Workspace's, at most one on each side: the one the keys go
 * to in that direction, with none hidden, so every window's menus name the same.
 */
export function listWorkbenchNeighborAreas(
	runtime: WorkbenchProjectWorkspaceRuntime,
	workspace: WorkbenchWorkspace,
	terminalContextId: string,
): readonly WorkbenchNeighborArea[] {
	const layout = readWorkbenchDockedLayout(workspace);
	return WORKBENCH_AREA_SIDES.flatMap((side) => {
		const beside = dockedAreaBeside(layout, new Set(), terminalContextId, FOCUS_DIRECTIONS[side]);
		return beside === null ? [] : [{ ...nameWorkbenchArea(runtime, beside), side }];
	});
}
