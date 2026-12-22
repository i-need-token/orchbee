import type { WorkbenchWorkspace } from '../../project-workspace';
import { getDisplayedTerminal } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import { workspacePanels } from './workbench-file-content-places';

/** A terminal and the folder it stands in. */
export interface StandingTerminal {
	readonly folder: string;
	/** Its Presentation. */
	readonly terminal: string;
}

interface StandingTerminalsPlace {
	/** The machine that runs a terminal, given by its Presentation. */
	readonly machineOf: (terminal: string) => string;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	readonly terminalDirectory: WorkbenchAuthority['terminalDirectory'];
	readonly workspace: WorkbenchWorkspace;
}

/**
 * The terminals that a Workspace's Panels show on one machine, each with the folder it stands in now;
 * one that does not tell its folder is left out.
 */
export async function standingTerminals(
	{ machineOf, runtime, terminalDirectory, workspace }: StandingTerminalsPlace,
	machine: string,
): Promise<readonly StandingTerminal[]> {
	const standing = await Promise.all(
		workspacePanels(runtime, workspace).map(async ({ panel }): Promise<StandingTerminal | null> => {
			const terminal = getDisplayedTerminal(panel)?.presentationId;
			if (terminal === undefined || machineOf(terminal) !== machine) return null;
			const folder = await terminalDirectory?.(workspace.id, {
				panelId: panel.id,
				presentationId: terminal,
			}).catch(() => null);
			return folder === undefined || folder === null ? null : { folder, terminal };
		}),
	);
	return standing.filter((each) => each !== null);
}
