import type { WorkbenchSidebarWorkspaceCreation } from '../components/workbench-sidebar/types/workbench-sidebar-types';

/** What the rows that start work do besides opening a branch. */
export interface StartWorkCommands {
	readonly createWorkspace: (input?: WorkbenchSidebarWorkspaceCreation) => void;
	/** Whether a Project can start in a folder made for it. */
	readonly newFolderAvailable: boolean;
	/** Starts a Project from a folder a person selects, or makes for it. */
	readonly newProject: (folder: 'existing' | 'new') => void;
	/** The key for a new terminal, which makes the Workspace around it while there is none. */
	readonly newTerminalShortcutLabel: string | undefined;
	/** The key that makes another Workspace in the same folder at once. */
	readonly newWorkspaceShortcutLabel: string | undefined;
}
