import type { WorkbenchActionMenuEntry } from './workbench-action-menu';

/** A level of the Session whose machine Change machine changes, where remote nodes run. */
export type WorkbenchMachineLevel =
	| {
			readonly kind: 'workspace';
			readonly workspaceId: string;
			/** It opens a linked worktree, which stays with its repository. */
			readonly worktree: boolean;
	  }
	| { readonly kind: 'tab'; readonly tabId: string; readonly terminalContextId: string }
	| {
			readonly kind: 'terminal';
			/** Its Panel's main terminal, whose machine is the Panel's. */
			readonly main: boolean;
			readonly panelId: string;
			readonly presentationId: string;
			readonly tabId: string;
			readonly terminalContextId: string;
	  }
	| {
			readonly contentId: string;
			readonly kind: 'page';
			/** Where the page runs now, which the Session's machine levels do not hold. */
			readonly machine: string;
	  };

/** A machine chosen for a level: `local` for this computer, else a saved machine, by the name its row shows. */
export interface WorkbenchMachineChoice {
	readonly level: WorkbenchMachineLevel;
	readonly machine: string;
	readonly name: string;
}

/** The Change machine entry of `level`'s menu, or none while the Session does not hold the level. */
export type WorkbenchMachineMenu = (
	level: WorkbenchMachineLevel,
) => WorkbenchActionMenuEntry | undefined;
