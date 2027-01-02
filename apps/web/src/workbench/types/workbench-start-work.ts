import type { WorkbenchSidebarWorkspaceCreation } from '../components/workbench-sidebar/types/workbench-sidebar-types';

/** What the rows that start work do besides opening a branch. */
export interface StartWorkCommands {
	readonly createWorkspace: (input?: WorkbenchSidebarWorkspaceCreation) => void;
	/** Asks for the name of a new Project. */
	readonly newProject: () => void;
	/** The key that makes a Workspace at once. */
	readonly newWorkspaceShortcutLabel: string | undefined;
	/** Asks for a folder and opens it in a Workspace. */
	readonly openFolder: () => void;
}
